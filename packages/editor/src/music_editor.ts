// ─── Music Editor ────────────────────────────────────────────────────────────
//
// Pattern-based music sequencer. 64 patterns, each with 4 channel slots
// that reference SFX indices (0-63). Patterns play sequentially and can
// have flow flags: loop-start, loop-back, stop.
//
// All 4 channels play simultaneously via the C synth voice pool.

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
} from './config.js';
import { clamp, modKey, status } from './helpers.js';
import { tabLayout, screenRect, fillRect, cellList, cellSpan, scrollCells } from './layout.js';
import { printPrompt, promptField } from './prompt.js';

// ─── Layout ──────────────────────────────────────────────────────────────────

const FOOT_H = 14;
const TOOLBAR_H = 14;
const ROW_H = 12;
const COL_W = 40;
const LABEL_W = 36;
const NUM_CHANNELS = 4;
const NUM_PATTERNS = 64;

// Toolbar on top, then the pattern grid: a channel header row above the
// pattern rows, which show whole rows and scroll.
function musShell() {
    return tabLayout('music', FOOT_H, () => ({
        dir: 'col',
        children: [
            { id: 'toolbar', h: TOOLBAR_H },
            {
                id: 'grid',
                dir: 'col',
                grow: 1,
                children: [
                    { id: 'header', h: ROW_H },
                    { ...cellList('rows', 'col', NUM_PATTERNS, ROW_H), basis: 0, grow: 1 },
                ],
            },
        ],
    }));
}

// Flow flag constants
const FLAG_NONE = 0;
const FLAG_LOOP_START = 1;
const FLAG_LOOP_BACK = 2;
const FLAG_STOP = 3;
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
        out.push({ ch: [p.ch[0], p.ch[1], p.ch[2], p.ch[3]], flags: p.flags });
    }
    return out;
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
    st.musPatterns = st.musUndoStack.pop();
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
    st.musPatterns = st.musRedoStack.pop();
    st.musDirty = true;
    status('Redo');
}

// ─── Save / Load ─────────────────────────────────────────────────────────────

export function saveMusToDisk() {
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
    const ok = sys.writeFile(files.music, json);
    if (ok) st.musDirty = false;
    status(ok ? 'Music saved' : 'Music save failed');
}

export function loadMusFromDisk() {
    const json = sys.readFile(files.music);
    if (!json) return;
    let all;
    try {
        all = JSON.parse(json);
    } catch {
        status(`Bad ${files.music}`);
        return;
    }
    if (!all || !all.length) return;
    ensurePatterns();
    for (let si = 0; si < all.length; si++) {
        const e = all[si];
        if (e.i >= 0 && e.i < 64) {
            st.musPatterns[e.i].ch = [e.ch[0], e.ch[1], e.ch[2], e.ch[3]];
            st.musPatterns[e.i].flags = e.f || 0;
            if (e.nm) musNames[e.i] = e.nm;
        }
    }
}

// ─── Playback ────────────────────────────────────────────────────────────────

function startMusic() {
    ensurePatterns();
    const pat = st.musPatterns[st.musSel];
    let anyPlaying = false;
    for (let c = 0; c < NUM_CHANNELS; c++) {
        synth.stop(c);
        if (pat.ch[c] >= 0 && !st.musMute[c]) {
            if (safeSynthPlay(pat.ch[c], c)) anyPlaying = true;
        }
    }
    if (!anyPlaying) {
        status('Pattern empty');
        return;
    }
    st.musPlaying = true;
    st.musPlayRow = st.musSel;
    st.musPlayStart = sys.time();
    status(`Playing pattern ${st.musSel}`);
}

function stopMusic() {
    for (let c = 0; c < NUM_CHANNELS; c++) {
        synth.stop(c);
    }
    st.musPlaying = false;
    status('Stopped');
}

function patternDuration(row: number) {
    // Longest SFX duration across all channels: speed / 4 seconds
    // (32 notes × speed × (44100/128) samples/note / 44100 Hz)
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

function playPattern(row: number) {
    // Start playing a pattern's channels and update play state
    const pat = st.musPatterns[row];
    if (!patternHasData(pat)) {
        stopMusic();
        return;
    }
    for (let c = 0; c < NUM_CHANNELS; c++) {
        synth.stop(c);
        if (pat.ch[c] >= 0 && !st.musMute[c]) {
            safeSynthPlay(pat.ch[c], c);
        }
    }
    st.musPlayRow = row;
    st.musPlayStart = sys.time();
    ensurePlayRowVisible();
}

function advancePattern() {
    // Check the CURRENT pattern's flags (what to do after it finishes)
    const cur = st.musPlayRow;
    const curPat = st.musPatterns[cur];

    if (curPat.flags === FLAG_STOP) {
        stopMusic();
        return;
    }

    let next;
    if (curPat.flags === FLAG_LOOP_BACK) {
        // Find the nearest loop-start above
        next = 0; // default to top if no loop-start found
        for (let i = cur - 1; i >= 0; i--) {
            if (st.musPatterns[i].flags === FLAG_LOOP_START) {
                next = i;
                break;
            }
        }
    } else {
        next = cur + 1;
    }

    if (next >= 64) {
        stopMusic();
        return;
    }

    playPattern(next);
}

// ─── Update ──────────────────────────────────────────────────────────────────

export function updateMusicEditor(_dt: number) {
    ensurePatterns();
    const ctrl = modKey();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    // Track playback advancement (time-based)
    if (st.musPlaying) {
        const dur = patternDuration(st.musPlayRow);
        if (dur > 0 && sys.time() - st.musPlayStart >= dur) {
            advancePattern();
        }
    }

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
    if (ctrl && key.btnp(key.S)) {
        saveMusToDisk();
        return;
    }

    // ── Undo (Ctrl+Z) ──
    if (ctrl && !shift && key.btnp(key.Z)) {
        musUndo();
        return;
    }

    // ── Redo (Ctrl+Y or Ctrl+Shift+Z) ──
    if (ctrl && (key.btnp(key.Y) || (shift && key.btnp(key.Z)))) {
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

    // Delete: clear channel slot
    if (key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) {
        pushMusUndo();
        st.musPatterns[st.musSel].ch[st.musCol] = -1;
        st.musDirty = true;
        return;
    }

    // +/-: increment/decrement SFX index
    if (key.btnp(key.EQUALS)) {
        pushMusUndo();
        const cur = st.musPatterns[st.musSel].ch[st.musCol];
        st.musPatterns[st.musSel].ch[st.musCol] = clamp(cur + 1, 0, 63);
        st.musDirty = true;
        return;
    }
    if (key.btnp(key.MINUS)) {
        pushMusUndo();
        const cur = st.musPatterns[st.musSel].ch[st.musCol];
        if (cur < 0) {
            // Already empty — clear the undo push and do nothing
            st.musUndoStack.pop();
            return;
        }
        st.musPatterns[st.musSel].ch[st.musCol] = clamp(cur - 1, 0, 63);
        st.musDirty = true;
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
            // Stop all voices, then play just this SFX on channel 0
            for (let c = 0; c < NUM_CHANNELS; c++) synth.stop(c);
            safeSynthPlay(sfxIdx, 0);
            status(`Preview SFX ${sfxIdx < 10 ? '0' : ''}${sfxIdx}`);
        }
        return;
    }

    // M key: toggle mute on current channel
    if (key.btnp(key.M)) {
        st.musMute[st.musCol] = !st.musMute[st.musCol];
        if (st.musPlaying) {
            if (st.musMute[st.musCol]) {
                synth.stop(st.musCol);
            } else {
                const pat = st.musPatterns[st.musPlayRow];
                if (pat.ch[st.musCol] >= 0) safeSynthPlay(pat.ch[st.musCol], st.musCol);
            }
        }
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
            for (let c = 0; c < NUM_CHANNELS; c++) {
                st.musMute[c] = false;
                if (st.musPlaying) {
                    const pat = st.musPatterns[st.musPlayRow];
                    if (pat.ch[c] >= 0) safeSynthPlay(pat.ch[c], c);
                }
            }
            status('All channels unmuted');
        } else {
            // Solo: mute all others, unmute this
            for (let c = 0; c < NUM_CHANNELS; c++) {
                if (c === st.musCol) {
                    st.musMute[c] = false;
                    if (st.musPlaying) {
                        const pat = st.musPatterns[st.musPlayRow];
                        if (pat.ch[c] >= 0) safeSynthPlay(pat.ch[c], c);
                    }
                } else {
                    st.musMute[c] = true;
                    if (st.musPlaying) synth.stop(c);
                }
            }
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

function handleMusMouse() {
    const mx = mouse.x();

    const { rows } = musShell();
    const line = ui.cell(rows, rows.w, ROW_H, { firstRow: st.musScrollY, count: 64 });
    if (ui.press('musRows', rows).pressed) {
        // The label column selects the row only; a channel column selects both
        const col = Math.floor((mx - LABEL_W) / COL_W);
        if (line && mx >= LABEL_W && col < NUM_CHANNELS) {
            st.musSel = line.row;
            st.musCol = col;
        } else if (line && mx < LABEL_W) {
            st.musSel = line.row;
        }
        return;
    }

    // Scroll
    st.musScrollY = scrollCells('musRows', rows, 'col', ROW_H, st.musScrollY, screenRect());
}

function ensureMusVisible() {
    const visRows = cellSpan(musShell().rows, 'col', ROW_H).vis;
    if (st.musSel < st.musScrollY) st.musScrollY = st.musSel;
    if (st.musSel >= st.musScrollY + visRows) st.musScrollY = st.musSel - visRows + 1;
}

function ensurePlayRowVisible() {
    const visRows = cellSpan(musShell().rows, 'col', ROW_H).vis;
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
    fillRect(toolbar, FOOTBG);
    gfx.line(toolbar.x, tbBottom, right, tbBottom, SEPC);
    let tbLabel = 'MUSIC PATTERNS';
    if (st.musRenaming) {
        tbLabel = 'NAME: ';
        printPrompt('musName', st.musRenameTxt, 4 + tbLabel.length * CW, tbY + 3, UI_GREEN);
    } else if (musNames[st.musSel]) {
        tbLabel = `PAT ${st.musSel < 10 ? '0' : ''}${st.musSel}: ${musNames[st.musSel]}`;
    }
    gfx.print(tbLabel, 4, tbY + 3, st.musRenaming ? UI_GREEN : FG);
    if (st.musPlaying) {
        gfx.print('\u25A0 STOP', right + 1 - 40, tbY + 3, UI_RED);
    } else {
        gfx.print('\u25B6 PLAY', right + 1 - 40, tbY + 3, PLAY_COL);
    }

    // Background
    fillRect(grid, BG);

    // Channel headers
    fillRect(header, PANELBG);
    gfx.print('PAT', 4, header.y + 2, GUTFG);
    for (let c = 0; c < NUM_CHANNELS; c++) {
        const cx = LABEL_W + c * COL_W;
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
        gfx.print(`CH${c}`, cx + 8, header.y + 2, muted ? UI_SHADE : isSelCol ? FG : CH_COLS[c]);
        if (soloed) gfx.print('S', cx + COL_W - 12, header.y + 2, UI_GREEN);
        else if (muted) gfx.print('M', cx + COL_W - 12, header.y + 2, UI_RED);
    }
    // Flag column header
    gfx.print('FLG', LABEL_W + NUM_CHANNELS * COL_W + 4, header.y + 2, GUTFG);

    // Pattern rows
    const visRows = cellSpan(rows, 'col', ROW_H).vis;
    const dataY = rows.y;

    for (let i = 0; i < visRows; i++) {
        const row = i + st.musScrollY;
        if (row >= 64) break;
        const yy = dataY + i * ROW_H;
        const pat = st.musPatterns[row];
        const isSel = row === st.musSel;
        const isPlay = st.musPlaying && row === st.musPlayRow;

        // Row background
        if (isPlay) {
            gfx.rectfill(rows.x, yy, right, yy + ROW_H - 2, UI_DARK_BLUE);
            // Progress bar: filled portion of pattern duration
            const dur = patternDuration(st.musPlayRow);
            if (dur > 0) {
                const frac = Math.min((sys.time() - st.musPlayStart) / dur, 1);
                const pw = Math.floor(frac * (rows.w - 1));
                gfx.rectfill(0, yy + ROW_H - 2, pw, yy + ROW_H - 2, PLAY_COL);
            }
        } else if (isSel) {
            gfx.rectfill(rows.x, yy, right, yy + ROW_H - 2, UI_SHADE);
        }

        // Pattern number + name
        const label = (row < 10 ? '0' : '') + row;
        const hasData = patternHasData(pat);
        gfx.print(label, 4, yy + 2, isSel ? FG : hasData ? GUTFG : UI_SHADE);
        if (musNames[row]) {
            gfx.print(musNames[row].slice(0, 3), 18, yy + 2, isSel ? GUTFG : UI_RAISED);
        }

        // Channel slots
        for (let c = 0; c < NUM_CHANNELS; c++) {
            const cx = LABEL_W + c * COL_W;
            const sfxIdx = pat.ch[c];
            const isCell = isSel && c === st.musCol;

            if (isCell) {
                gfx.rectfill(cx, yy, cx + COL_W - 2, yy + ROW_H - 2, SEL_COL);
            }

            if (sfxIdx >= 0) {
                const txt = (sfxIdx < 10 ? '0' : '') + sfxIdx;
                gfx.print(txt, cx + 10, yy + 2, isCell ? FG : CH_COLS[c]);
            } else {
                gfx.print('--', cx + 10, yy + 2, isCell ? GUTFG : UI_SHADE);
            }
        }

        // Flow flag
        if (pat.flags > 0) {
            const fx = LABEL_W + NUM_CHANNELS * COL_W + 8;
            gfx.print(FLAG_NAMES[pat.flags], fx, yy + 2, FLAG_COLORS[pat.flags]);
        }

        // Row separator
        gfx.line(rows.x, yy + ROW_H - 1, right, yy + ROW_H - 1, UI_SHADE);
    }

    // ── Loop bracket visualization ──
    // Draw a vertical bar connecting loop-start to loop-back flags
    const flagX = LABEL_W + NUM_CHANNELS * COL_W + 4;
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
        const y0 = dataY + si * ROW_H + 2;
        const y1 = dataY + ei * ROW_H + ROW_H - 4;
        gfx.line(bracketX, y0, bracketX, y1, UI_GREEN);
        gfx.line(bracketX - 2, y0, bracketX, y0, UI_GREEN);
        gfx.line(bracketX - 2, y1, bracketX, y1, UI_GREEN);
    }

    // Column separators
    for (let c = 0; c <= NUM_CHANNELS; c++) {
        const cx = LABEL_W + c * COL_W;
        gfx.line(cx, grid.y, cx, grid.y + grid.h - 1, SEPC);
    }

    // Footer
    const fy = footer.y;
    fillRect(footer, FOOTBG);
    gfx.line(footer.x, fy, footer.x + footer.w - 1, fy, SEPC);
    const ty = fy + 3;
    gfx.print(`PAT:${st.musSel < 10 ? '0' : ''}${st.musSel}`, 4, ty, FOOTFG);
    gfx.print(`CH:${st.musCol}`, 56, ty, FOOTFG);
    const sfxIdx = st.musPatterns[st.musSel].ch[st.musCol];
    if (sfxIdx >= 0) {
        gfx.print(`SFX:${sfxIdx < 10 ? '0' : ''}${sfxIdx}`, 88, ty, FOOTFG);
    }
    if (st.musPlaying) {
        gfx.print('\u25B6 PLAYING', 140, ty, PLAY_COL);
    }
    if (st.msg) {
        const msgW = st.msg.length * CW;
        gfx.print(st.msg, footer.x + footer.w - msgW - 4, ty, FG);
    }
}
