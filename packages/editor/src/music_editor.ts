// ─── Music Editor ────────────────────────────────────────────────────────────
//
// Pattern-based music sequencer. 64 patterns, each with 4 channel slots
// that reference SFX indices (0-63). Patterns play sequentially and can
// have flow flags: loop-start, loop-back, stop.
//
// The patterns are kept in the engine's music player too (mus.set), which
// plays them with mus.play, exactly as the game will.

import { readText, writeText } from './fileio.js';
import { command } from './commands.js';
import { drawStatus } from './hint.js';
import { files } from './project.js';
import { st } from './state.js';
import {
    CW,
    FG,
    BG,
    PANELBG,
    SEPC,
    GUTFG,
    FOOTBG,
    FOOTFG,
    TAB_SFX,
    UI_DARK_PURPLE,
    UI_GREEN,
    UI_BLACK,
    UI_ORANGE,
    UI_RED,
    UI_BLUE,
    UI_PINK,
    UI_YELLOW,
    UI_DARK_BLUE,
    UI_RAISED,
    UI_SHADE,
    CH,
    textMid,
} from './config.js';
import { clamp, modKey, status } from './helpers.js';
import { clearUnloaded, markUnloaded, refuseSave } from './unloaded.js';
import { tabLayout, bodyRect, fillRect, cellList, cellSpan, scrollCells } from './layout.js';
import { printPrompt, promptField } from './prompt.js';
import {
    ICONS,
    TOOL_BTN,
    drawStepper,
    drawToolbar,
    stepperW,
    updateStepper,
    updateToolbar,
} from './toolbar.js';
import type { Toolbar } from './toolbar.js';
import { pushAsset } from './live.js';

// ─── Layout ──────────────────────────────────────────────────────────────────

// Sizes in the editor's font
const toolbarH = (): number => TOOL_BTN + 4;
const rowH = (): number => CH + 4;
const colW = (): number => CW * 8; // a channel's column
const labelW = (): number => CW * 7 + 1; // the pattern number and name before the channels
const NUM_CHANNELS = 4;
const NUM_PATTERNS = 64;

// Toolbar on top, then the pattern grid: a channel header row above the
// pattern rows, which show whole rows and scroll.
function musShell() {
    return tabLayout('music', () => ({
        dir: 'col',
        children: [
            { id: 'toolbar', h: toolbarH() },
            {
                id: 'grid',
                dir: 'col',
                grow: 1,
                children: [
                    { id: 'header', h: rowH() },
                    { ...cellList('rows', 'col', NUM_PATTERNS, rowH()), basis: 0, grow: 1 },
                ],
            },
        ],
    }));
}

// Flow flag constants
const FLAG_NONE = 0;
const FLAG_LOOP_START = 1;
const FLAG_LOOP_BACK = 2;
const FLAG_NAMES = ['', '\u25B6', '\u25C0', '\u25A0']; // ▶ ◀ ■
const FLAG_COLORS = [UI_BLACK, UI_GREEN, UI_ORANGE, UI_RED]; // none, loop start/end, stop

// Colors
const SEL_COL = UI_DARK_PURPLE;
const PLAY_COL = UI_GREEN;
const CH_COLS = [UI_BLUE, UI_PINK, UI_ORANGE, UI_YELLOW]; // one per channel

// Per-pattern names (editor-only, stored in music.json)
export const musNames = new Array(64).fill('');

// ─── Data ────────────────────────────────────────────────────────────────────

function ensurePatterns() {
    if (st.musPatterns) return;
    st.musPatterns = [];
    for (let i = 0; i < 64; i++) {
        st.musPatterns.push({ ch: [-1, -1, -1, -1], flags: FLAG_NONE });
    }
}

function patternHasData(p: { ch: number[] }) {
    return p.ch[0] >= 0 || p.ch[1] >= 0 || p.ch[2] >= 0 || p.ch[3] >= 0;
}

/** Play an SFX on a channel only if the SFX slot contains data. */
function safeSynthPlay(sfxIdx: number, channel: number) {
    const data = synth.get(sfxIdx);
    if (!data) return false;
    synth.play(sfxIdx, channel);
    return true;
}

// ─── Undo / Redo ─────────────────────────────────────────────────────────────

const MAX_MUS_UNDO = 50;

function clonePatterns() {
    const out = [];
    for (let i = 0; i < 64; i++) {
        const p = st.musPatterns[i];
        // The name goes with its row, as rows can be inserted and deleted
        out.push({ ch: [p.ch[0], p.ch[1], p.ch[2], p.ch[3]], flags: p.flags, nm: musNames[i] });
    }
    return out;
}

/** Make a snapshot the patterns and names. */
function restorePatterns(snap: { ch: number[]; flags: number; nm?: string }[]) {
    st.musPatterns = snap;
    for (let i = 0; i < 64; i++) musNames[i] = snap[i].nm ?? '';
}

function pushMusUndo() {
    if (!st.musUndoStack) st.musUndoStack = [];
    if (!st.musRedoStack) st.musRedoStack = [];
    st.musUndoStack.push(clonePatterns());
    if (st.musUndoStack.length > MAX_MUS_UNDO) st.musUndoStack.shift();
    st.musRedoStack = [];
}

function musUndo() {
    if (!st.musUndoStack || st.musUndoStack.length === 0) {
        status('Nothing to undo');
        return;
    }
    if (!st.musRedoStack) st.musRedoStack = [];
    st.musRedoStack.push(clonePatterns());
    restorePatterns(st.musUndoStack.pop());
    st.musDirty = true;
    status('Undo');
}

function musRedo() {
    if (!st.musRedoStack || st.musRedoStack.length === 0) {
        status('Nothing to redo');
        return;
    }
    if (!st.musUndoStack) st.musUndoStack = [];
    st.musUndoStack.push(clonePatterns());
    restorePatterns(st.musRedoStack.pop());
    st.musDirty = true;
    status('Redo');
}

// ─── Save / Load ─────────────────────────────────────────────────────────────

/**
 * Save the patterns. quiet: say so only if it fails, as autosave does. path:
 * write a copy there instead.
 */
export function saveMusToDisk(quiet = false, path = files.music): boolean {
    if (refuseSave(path)) return false;
    ensurePatterns();
    const all = [];
    for (let i = 0; i < 64; i++) {
        const p = st.musPatterns[i];
        if (!patternHasData(p) && p.flags === 0 && !musNames[i]) continue;
        const entry: any = { i, ch: [p.ch[0], p.ch[1], p.ch[2], p.ch[3]], f: p.flags };
        if (musNames[i]) entry.nm = musNames[i];
        all.push(entry);
    }
    const json = JSON.stringify(all);
    const ok = writeText(path, json);
    if (ok && path === files.music) st.musDirty = false;
    if (!quiet || !ok) status(ok ? 'Music saved' : 'Music save failed');
    return ok;
}

/**
 * Load the patterns from disk: during _init, and again when the file changes
 * on disk, which replaces every pattern (replace).
 */
export function loadMusFromDisk(replace = false): boolean {
    clearUnloaded(files.music);
    const json = readText(files.music);
    if (json === undefined) return false;
    let all;
    try {
        // An empty file holds no patterns, and nothing to lose
        all = json.trim() === '' ? [] : JSON.parse(json);
    } catch {
        all = null;
    }
    if (!Array.isArray(all)) {
        // A file that is there but is not a list of patterns is not saved over
        markUnloaded(files.music);
        status(`Bad ${files.music}: the editor will not save over it`, 8);
        return false;
    }
    ensurePatterns();
    if (replace) {
        for (let i = 0; i < NUM_PATTERNS; i++) {
            st.musPatterns[i] = { ch: [-1, -1, -1, -1], flags: FLAG_NONE };
            musNames[i] = '';
        }
    }
    for (let si = 0; si < all.length; si++) {
        const e = all[si];
        if (e && Number.isInteger(e.i) && e.i >= 0 && e.i < NUM_PATTERNS) {
            const ch = Array.isArray(e.ch) ? e.ch : [];
            st.musPatterns[e.i].ch = [0, 1, 2, 3].map((c) => cleanSlot(ch[c]));
            st.musPatterns[e.i].flags =
                Number.isInteger(e.f) && e.f >= FLAG_NONE && e.f < FLAG_NAMES.length
                    ? e.f
                    : FLAG_NONE;
            if (typeof e.nm === 'string' && e.nm) musNames[e.i] = e.nm;
        }
    }
    return true;
}

/** A channel's SFX from music.json: a slot 0..63, or -1 for none. */
function cleanSlot(v: unknown): number {
    return Number.isInteger(v) && (v as number) >= -1 && (v as number) < 64 ? (v as number) : -1;
}

// ─── The engine's music player ───────────────────────────────────────────────

/** Each pattern as last given to the engine, to send only what changed. */
let synced: string[] | null = null;

/**
 * Give the engine's music player the patterns that changed since the last
 * call, and push them into the game. Call every frame: every edit, undo and
 * load changes st.musPatterns, and this catches them all.
 */
export function syncMusic() {
    ensurePatterns();
    const first = synced === null;
    const done = synced ?? [];
    let changed = false;
    for (let i = 0; i < NUM_PATTERNS; i++) {
        const p = st.musPatterns[i];
        const key = `${p.ch.join(',')}/${p.flags}`;
        if (done[i] === key) continue;
        done[i] = key;
        if (!mus.set(i, { sfx: p.ch.slice(0, NUM_CHANNELS), flags: p.flags })) {
            status(`Pattern ${i} could not be played`);
            continue;
        }
        changed = true;
    }
    synced = done;
    // The game starts with the editor's music: only later edits are pushed
    if (changed && !first) pushAsset('music');
}

/** Give the engine the channels' mute settings. */
function applyMute() {
    for (let c = 0; c < NUM_CHANNELS; c++) mus.mute(c, st.musMute[c]);
}

/** Follow the engine's player: which pattern plays, and since when. */
function followPlayer() {
    const cur = mus.current();
    // A pattern that loops onto itself starts again once its time is up
    const dur = cur >= 0 ? patternDuration(cur) : 0;
    const again = cur === st.musPlayRow && dur > 0 && sys.time() - st.musPlayStart >= dur;
    if (cur >= 0 && (!st.musPlaying || cur !== st.musPlayRow || again)) {
        st.musPlayRow = cur;
        st.musPlayStart = sys.time();
        ensurePlayRowVisible();
    }
    st.musPlaying = cur >= 0;
}

/** Play the music from a pattern on: the one chosen, or another tab's. */
export function startMusic(from = st.musSel) {
    // The SFX tab's sound would play on over it, on a channel the music may use
    if (st.sfxPlaying) synth.stop(0);
    st.sfxPlaying = false;
    syncMusic();
    applyMute();
    if (!mus.play(from)) {
        status('Pattern empty');
        return;
    }
    followPlayer();
    status(`Playing pattern ${from}`);
}

export function stopMusic() {
    mus.stop();
    st.musPlaying = false;
    status('Stopped');
}

/** How long a pattern plays: speed / 4 seconds of its slowest SFX, as the engine times it. */
function patternDuration(row: number) {
    const pat = st.musPatterns[row];
    let maxDur = 0;
    for (let c = 0; c < NUM_CHANNELS; c++) {
        if (pat.ch[c] >= 0) {
            const data = synth.get(pat.ch[c]);
            if (data) {
                const dur = (data.speed || 16) / 4;
                if (dur > maxDur) maxDur = dur;
            }
        }
    }
    return maxDur;
}

// ─── Update ──────────────────────────────────────────────────────────────────

export function updateMusicEditor(_dt: number) {
    ensurePatterns();
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    followPlayer();

    // Space: play/stop
    if (key.btnp(key.SPACE)) {
        if (st.musPlaying) stopMusic();
        else startMusic();
        return;
    }

    // ── Pattern rename mode ──
    if (st.musRenaming) {
        const name = promptField('musName', st.musRenameTxt, { max: 8 });

        st.musRenameTxt = name.text;
        if (name.cancelled) {
            st.musRenaming = false;
        } else if (name.submitted) {
            musNames[st.musSel] = st.musRenameTxt;
            st.musRenaming = false;
            st.musDirty = true;
        }
        return;
    }

    // ── Save to disk (Ctrl+S) ──
    if ((ctrl && key.btnp(key.S)) || command('save')) {
        saveMusToDisk();
        return;
    }

    // ── Undo (Ctrl+Z) ──
    if ((ctrl && !shift && key.btnp(key.Z)) || command('undo')) {
        musUndo();
        return;
    }

    // ── Redo (Ctrl+Y or Ctrl+Shift+Z) ──
    if ((ctrl && (key.btnp(key.Y) || (shift && key.btnp(key.Z)))) || command('redo')) {
        musRedo();
        return;
    }

    // ── Copy pattern (Ctrl+C) ──
    if (ctrl && key.btnp(key.C)) {
        const p = st.musPatterns[st.musSel];
        st.musClipboard = { ch: [p.ch[0], p.ch[1], p.ch[2], p.ch[3]], flags: p.flags };
        status(`Copied pattern ${st.musSel}`);
        return;
    }

    // ── Paste pattern (Ctrl+V) ──
    if (ctrl && key.btnp(key.V)) {
        if (st.musClipboard) {
            pushMusUndo();
            const p = st.musPatterns[st.musSel];
            p.ch = [
                st.musClipboard.ch[0],
                st.musClipboard.ch[1],
                st.musClipboard.ch[2],
                st.musClipboard.ch[3],
            ];
            p.flags = st.musClipboard.flags;
            st.musDirty = true;
            status(`Pasted to pattern ${st.musSel}`);
        } else {
            status('Nothing to paste');
        }
        return;
    }

    // Navigation
    if (key.btnp(key.UP)) {
        if (ctrl) st.musSel = clamp(st.musSel - 8, 0, 63);
        else st.musSel = clamp(st.musSel - 1, 0, 63);
        ensureMusVisible();
        return;
    }
    if (key.btnp(key.DOWN)) {
        if (ctrl) st.musSel = clamp(st.musSel + 8, 0, 63);
        else st.musSel = clamp(st.musSel + 1, 0, 63);
        ensureMusVisible();
        return;
    }
    if (key.btnp(key.LEFT)) {
        st.musCol = clamp(st.musCol - 1, 0, NUM_CHANNELS - 1);
        return;
    }
    if (key.btnp(key.RIGHT)) {
        st.musCol = clamp(st.musCol + 1, 0, NUM_CHANNELS - 1);
        return;
    }

    // Delete: clear channel slot (Ctrl+Shift+Delete deletes the row, below)
    if ((key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) && !(ctrl && shift)) {
        pushMusUndo();
        st.musPatterns[st.musSel].ch[st.musCol] = -1;
        st.musDirty = true;
        return;
    }

    // +/-: increment/decrement SFX index
    if (key.btnp(key.EQUALS)) {
        stepCellSfx(1);
        return;
    }
    if (key.btnp(key.MINUS)) {
        stepCellSfx(-1);
        return;
    }

    // Number keys: quick SFX assignment (0-9 set tens digit, then units)
    for (let i = 0; i <= 9; i++) {
        const k = i === 0 ? key.NUM0 : key.NUM1 + (i - 1);
        if (key.btnp(k)) {
            pushMusUndo();
            let cur = st.musPatterns[st.musSel].ch[st.musCol];
            if (cur < 0) cur = 0;
            // Shift current value left and add digit: e.g. 1 -> 12 -> 23
            let next = (cur % 10) * 10 + i;
            if (next > 63) next = i;
            st.musPatterns[st.musSel].ch[st.musCol] = next;
            st.musDirty = true;
            status(`CH${st.musCol} \u2192 SFX ${next < 10 ? '0' : ''}${next}`);
            return;
        }
    }

    // F key: cycle flow flags
    if (key.btnp(key.F)) {
        pushMusUndo();
        const pat = st.musPatterns[st.musSel];
        if (ctrl || shift) {
            // Ctrl+F or Shift+F: clear flag
            pat.flags = FLAG_NONE;
            status('Flag cleared');
        } else {
            pat.flags = (pat.flags + 1) % 4;
            const names = ['none', 'loop start', 'loop back', 'stop'];
            status(`Flag: ${names[pat.flags]}`);
        }
        st.musDirty = true;
        return;
    }

    // Enter: preview the SFX in the selected channel slot
    if (key.btnp(key.ENTER)) {
        const sfxIdx = st.musPatterns[st.musSel].ch[st.musCol];
        if (sfxIdx >= 0) {
            // Stop the music and every voice, then play just this SFX on channel 0
            if (st.musPlaying) stopMusic();
            for (let c = 0; c < NUM_CHANNELS; c++) synth.stop(c);
            safeSynthPlay(sfxIdx, 0);
            status(`Preview SFX ${sfxIdx < 10 ? '0' : ''}${sfxIdx}`);
        }
        return;
    }

    // M key: toggle mute on current channel
    if (key.btnp(key.M)) {
        st.musMute[st.musCol] = !st.musMute[st.musCol];
        applyMute();
        status(`CH${st.musCol}${st.musMute[st.musCol] ? ' muted' : ' unmuted'}`);
        return;
    }

    // S key: solo current channel (mute all others, or unsolo to unmute all)
    if (key.btnp(key.S)) {
        let allOthersMuted = true;
        for (let c = 0; c < NUM_CHANNELS; c++) {
            if (c !== st.musCol && !st.musMute[c]) {
                allOthersMuted = false;
                break;
            }
        }
        if (allOthersMuted && !st.musMute[st.musCol]) {
            // Unsolo: unmute all
            for (let c = 0; c < NUM_CHANNELS; c++) st.musMute[c] = false;
            applyMute();
            status('All channels unmuted');
        } else {
            // Solo: mute all others, unmute this
            for (let c = 0; c < NUM_CHANNELS; c++) st.musMute[c] = c !== st.musCol;
            applyMute();
            status(`Solo CH${st.musCol}`);
        }
        return;
    }

    // Tab: jump to SFX editor for the selected channel's SFX
    if (key.btnp(key.TAB)) {
        const sfxIdx = st.musPatterns[st.musSel].ch[st.musCol];
        if (sfxIdx >= 0) {
            st.sfxSel = sfxIdx;
            st.activeTab = TAB_SFX;
            status(`SFX ${sfxIdx < 10 ? '0' : ''}${sfxIdx}`);
        }
        return;
    }

    // Ctrl+Shift+I: insert pattern row (shift rows down)
    if (ctrl && shift && key.btnp(key.I)) {
        pushMusUndo();
        for (let i = 63; i > st.musSel; i--) {
            const src = st.musPatterns[i - 1];
            st.musPatterns[i] = {
                ch: [src.ch[0], src.ch[1], src.ch[2], src.ch[3]],
                flags: src.flags,
            };
        }
        st.musPatterns[st.musSel] = { ch: [-1, -1, -1, -1], flags: FLAG_NONE };
        // Names go with their rows
        musNames.splice(st.musSel, 0, '');
        musNames.length = NUM_PATTERNS;
        st.musDirty = true;
        status(`Inserted row at ${st.musSel}`);
        return;
    }

    // Ctrl+Shift+Delete: delete pattern row (shift rows up)
    if (ctrl && shift && (key.btnp(key.DELETE) || key.btnp(key.BACKSPACE))) {
        pushMusUndo();
        for (let i = st.musSel; i < 63; i++) {
            const src = st.musPatterns[i + 1];
            st.musPatterns[i] = {
                ch: [src.ch[0], src.ch[1], src.ch[2], src.ch[3]],
                flags: src.flags,
            };
        }
        st.musPatterns[63] = { ch: [-1, -1, -1, -1], flags: FLAG_NONE };
        musNames.splice(st.musSel, 1);
        musNames.push('');
        st.musDirty = true;
        status(`Deleted row ${st.musSel}`);
        return;
    }

    // N key: rename pattern
    if (!ctrl && key.btnp(key.N)) {
        st.musRenaming = true;
        st.musRenameTxt = musNames[st.musSel] || '';
        return;
    }

    // Mouse
    handleMusMouse();
}

/** The sound of the cell chosen goes up or down by `delta`; an empty cell takes sound 0 going up. */
function stepCellSfx(delta: number): void {
    const cur = st.musPatterns[st.musSel].ch[st.musCol];
    // An empty cell has nothing below it
    if (cur < 0 && delta < 0) return;
    const next = clamp(cur < 0 ? delta - 1 : cur + delta, 0, 63);
    if (next === cur) return;
    pushMusUndo();
    st.musPatterns[st.musSel].ch[st.musCol] = next;
    st.musDirty = true;
}

/** What the tips of the cell's sound buttons say. */
const CELL_TIPS = { less: 'Sound before (-)', more: 'Next sound (=)' };

/** The Play button of the toolbar: Stop while the music plays. */
function playBar(): Toolbar {
    return [
        {
            id: 'play',
            icon: st.musPlaying ? ICONS.stop : ICONS.play,
            tip: st.musPlaying ? 'Stop (Space)' : 'Play (Space)',
        },
    ];
}

/** Where the toolbar's buttons are: Play at its right end, the cell's sound before it. */
function toolbarSpots(toolbar: DithrRect): { y: number; playX: number; stepX: number } {
    const playX = toolbar.x + toolbar.w - TOOL_BTN - 4;
    return { y: toolbar.y + 2, playX, stepX: playX - CW - stepperW(2) };
}

function handleMusMouse() {
    const mx = mouse.x();

    const { rows, toolbar } = musShell();
    // The toolbar: the sound of the cell chosen, and Play or Stop
    const spots = toolbarSpots(toolbar);
    const tipY = toolbar.y + toolbar.h + 1;
    const step = updateStepper('musSfx', spots.stepX, spots.y, 2, CELL_TIPS, tipY);
    if (step !== 0) {
        stepCellSfx(step);
        return;
    }
    if (updateToolbar('musPlay', playBar(), spots.playX, spots.y, tipY)) {
        if (st.musPlaying) stopMusic();
        else startMusic();
        return;
    }
    const line = ui.cell(rows, rows.w, rowH(), { firstRow: st.musScrollY, count: 64 });
    if (ui.press('musRows', rows).pressed) {
        // The label column selects the row only; a channel column selects both
        const col = Math.floor((mx - labelW()) / colW());
        if (line && mx >= labelW() && col < NUM_CHANNELS) {
            st.musSel = line.row;
            st.musCol = col;
        } else if (line && mx < labelW()) {
            st.musSel = line.row;
        }
        return;
    }

    // Scroll
    st.musScrollY = scrollCells('musRows', rows, 'col', rowH(), st.musScrollY, bodyRect());
}

function ensureMusVisible() {
    const visRows = cellSpan(musShell().rows, 'col', rowH()).vis;
    if (st.musSel < st.musScrollY) st.musScrollY = st.musSel;
    if (st.musSel >= st.musScrollY + visRows) st.musScrollY = st.musSel - visRows + 1;
}

function ensurePlayRowVisible() {
    const visRows = cellSpan(musShell().rows, 'col', rowH()).vis;
    if (st.musPlayRow < st.musScrollY) st.musScrollY = st.musPlayRow;
    if (st.musPlayRow >= st.musScrollY + visRows) st.musScrollY = st.musPlayRow - visRows + 1;
}

// ─── Draw ────────────────────────────────────────────────────────────────────

export function drawMusicEditor() {
    ensurePatterns();

    // Toolbar
    const { toolbar, grid, header, rows, footer } = musShell();
    const right = grid.x + grid.w - 1;
    const tbY = toolbar.y;
    const tbBottom = tbY + toolbar.h - 1;
    const tbTextY = textMid(tbY, toolbar.h);
    fillRect(toolbar, FOOTBG);
    gfx.line(toolbar.x, tbBottom, right, tbBottom, SEPC);
    let tbLabel = 'MUSIC PATTERNS';
    if (st.musRenaming) {
        tbLabel = 'NAME: ';
        printPrompt('musName', st.musRenameTxt, 4 + tbLabel.length * CW, tbTextY, UI_GREEN);
    } else if (musNames[st.musSel]) {
        tbLabel = `PAT ${st.musSel < 10 ? '0' : ''}${st.musSel}: ${musNames[st.musSel]}`;
    }
    gfx.print(tbLabel, 4, tbTextY, st.musRenaming ? UI_GREEN : FG);
    // The sound of the cell chosen between its two buttons, and Play or Stop
    const spots = toolbarSpots(toolbar);
    const cellSfx = st.musPatterns[st.musSel].ch[st.musCol];
    gfx.print('SFX', spots.stepX - CW * 4, tbTextY, GUTFG);
    drawStepper(
        'musSfx',
        spots.stepX,
        spots.y,
        2,
        cellSfx < 0 ? '--' : `${cellSfx < 10 ? '0' : ''}${cellSfx}`,
    );
    drawToolbar('musPlay', playBar(), spots.playX, spots.y, () => st.musPlaying);

    // Background
    fillRect(grid, BG);

    // Channel headers
    fillRect(header, PANELBG);
    const headTextY = textMid(header.y, header.h);
    gfx.print('PAT', 4, headTextY, GUTFG);
    for (let c = 0; c < NUM_CHANNELS; c++) {
        const cx = labelW() + c * colW();
        const isSelCol = c === st.musCol;
        const muted = st.musMute[c];
        // Check if this channel is soloed (only this one unmuted)
        let soloed = !muted;
        if (soloed) {
            for (let o = 0; o < NUM_CHANNELS; o++) {
                if (o !== c && !st.musMute[o]) {
                    soloed = false;
                    break;
                }
            }
        }
        gfx.print(`CH${c}`, cx + CW * 2, headTextY, muted ? UI_SHADE : isSelCol ? FG : CH_COLS[c]);
        if (soloed) gfx.print('S', cx + colW() - CW * 2 - 2, headTextY, UI_GREEN);
        else if (muted) gfx.print('M', cx + colW() - CW * 2 - 2, headTextY, UI_RED);
    }
    // Flag column header
    gfx.print('FLG', labelW() + NUM_CHANNELS * colW() + 4, headTextY, GUTFG);

    // Pattern rows
    const visRows = cellSpan(rows, 'col', rowH()).vis;
    const dataY = rows.y;

    for (let i = 0; i < visRows; i++) {
        const row = i + st.musScrollY;
        if (row >= 64) break;
        const yy = dataY + i * rowH();
        const pat = st.musPatterns[row];
        const isSel = row === st.musSel;
        const isPlay = st.musPlaying && row === st.musPlayRow;

        // Row background
        if (isPlay) {
            gfx.rectfill(rows.x, yy, right, yy + rowH() - 2, UI_DARK_BLUE);
            // Progress bar: filled portion of pattern duration
            const dur = patternDuration(st.musPlayRow);
            if (dur > 0) {
                const frac = Math.min((sys.time() - st.musPlayStart) / dur, 1);
                const pw = Math.floor(frac * (rows.w - 1));
                gfx.rectfill(0, yy + rowH() - 2, pw, yy + rowH() - 2, PLAY_COL);
            }
        } else if (isSel) {
            gfx.rectfill(rows.x, yy, right, yy + rowH() - 2, UI_SHADE);
        }

        // Pattern number + name
        const label = (row < 10 ? '0' : '') + row;
        const hasData = patternHasData(pat);
        const rowTextY = textMid(yy, rowH() - 1);
        gfx.print(label, 4, rowTextY, isSel ? FG : hasData ? GUTFG : UI_SHADE);
        if (musNames[row]) {
            gfx.print(
                musNames[row].slice(0, 3),
                4 + CW * 3 - 1,
                rowTextY,
                isSel ? GUTFG : UI_RAISED,
            );
        }

        // Channel slots
        for (let c = 0; c < NUM_CHANNELS; c++) {
            const cx = labelW() + c * colW();
            const sfxIdx = pat.ch[c];
            const isCell = isSel && c === st.musCol;

            if (isCell) {
                gfx.rectfill(cx, yy, cx + colW() - 2, yy + rowH() - 2, SEL_COL);
            }

            if (sfxIdx >= 0) {
                const txt = (sfxIdx < 10 ? '0' : '') + sfxIdx;
                gfx.print(txt, cx + CW * 2, rowTextY, isCell ? FG : CH_COLS[c]);
            } else {
                gfx.print('--', cx + CW * 2, rowTextY, isCell ? GUTFG : UI_SHADE);
            }
        }

        // Flow flag
        if (pat.flags > 0) {
            const fx = labelW() + NUM_CHANNELS * colW() + 8;
            gfx.print(FLAG_NAMES[pat.flags], fx, rowTextY, FLAG_COLORS[pat.flags]);
        }

        // Row separator
        gfx.line(rows.x, yy + rowH() - 1, right, yy + rowH() - 1, UI_SHADE);
    }

    // ── Loop bracket visualization ──
    // Draw a vertical bar connecting loop-start to loop-back flags
    const flagX = labelW() + NUM_CHANNELS * colW() + 4;
    const bracketX = flagX + CW * 3 + 2;
    for (let i = 0; i < visRows; i++) {
        const row = i + st.musScrollY;
        if (row >= 64) break;
        if (st.musPatterns[row].flags !== FLAG_LOOP_BACK) continue;
        // Find matching loop-start above
        let startRow = -1;
        for (let j = row - 1; j >= 0; j--) {
            if (st.musPatterns[j].flags === FLAG_LOOP_START) {
                startRow = j;
                break;
            }
        }
        if (startRow < 0) continue;
        let si = startRow - st.musScrollY;
        let ei = row - st.musScrollY;
        if (si < 0) si = 0;
        if (ei >= visRows) ei = visRows - 1;
        const y0 = dataY + si * rowH() + 2;
        const y1 = dataY + ei * rowH() + rowH() - 4;
        gfx.line(bracketX, y0, bracketX, y1, UI_GREEN);
        gfx.line(bracketX - 2, y0, bracketX, y0, UI_GREEN);
        gfx.line(bracketX - 2, y1, bracketX, y1, UI_GREEN);
    }

    // Column separators
    for (let c = 0; c <= NUM_CHANNELS; c++) {
        const cx = labelW() + c * colW();
        gfx.line(cx, grid.y, cx, grid.y + grid.h - 1, SEPC);
    }

    // Footer
    const fy = footer.y;
    fillRect(footer, FOOTBG);
    gfx.line(footer.x, fy, footer.x + footer.w - 1, fy, SEPC);
    const ty = textMid(fy, footer.h);
    gfx.print(`PAT:${st.musSel < 10 ? '0' : ''}${st.musSel}`, 4, ty, FOOTFG);
    gfx.print(`CH:${st.musCol}`, 4 + CW * 10, ty, FOOTFG);
    const sfxIdx = st.musPatterns[st.musSel].ch[st.musCol];
    if (sfxIdx >= 0) {
        gfx.print(`SFX:${sfxIdx < 10 ? '0' : ''}${sfxIdx}`, 4 + CW * 17, ty, FOOTFG);
    }
    if (st.musPlaying) {
        gfx.print('\u25B6 PLAYING', 4 + CW * 27, ty, PLAY_COL);
    }
    drawStatus(footer, FG);
}
