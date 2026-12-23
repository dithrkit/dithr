// ─── Music Editor ────────────────────────────────────────────────────────────
//
// The song: 256 patterns, each with a sound for every one of the four
// channels and what comes after it. This module has the keys, the presses on
// SONG's cells and on the lanes, and does what the panes ask for. The panes
// are music_panes.ts, the lanes music_view.ts, the patterns and their history
// music_data.ts, and the playing music_play.ts.

import { stepButtons, twoButtons, dropButtons } from './buttons.js';
import { command } from './commands.js';
import { TAB_MUSIC, TAB_SFX } from './config.js';
import { clamp, modKey, status } from './helpers.js';
import { drawFooterText, hintOver } from './hint.js';
import { fillRect, inRect } from './layout.js';
import { setShut } from './fold.js';
import { drawFolded } from './fold_pane.js';
import {
    editSong,
    musNames,
    patterns,
    redoSong,
    revertSong,
    saveMusToDisk,
    settleSong,
    strokeSong,
    undoSong,
} from './music_data.js';
import { musBoard, musShell, songGrid } from './music_layout.js';
import {
    MUS_NAME_FIELD,
    drawLaneHeads,
    drawMusHead,
    drawPatternPane,
    drawSongPane,
    holdRows,
    patternAtY,
} from './music_panes.js';
import type { LaneAsk, PatternAsk } from './music_panes.js';
import { applyMute, choosePattern, followPlayer, startMusic, stopMusic } from './music_play.js';
import {
    END_NEXT,
    NUM_CHANNELS,
    NUM_ENDS,
    NUM_PATTERNS,
    clonePattern,
    emptyPattern,
    freePattern,
    insertPattern,
    isBlank,
    removePattern,
    soloOn,
    typeSound,
} from './music_song.js';
import { drawLanes, shortText, soundText } from './music_view.js';
import { chooseSfx, settleSfx, sfxNames, sfxNumber } from './sfx_data.js';
import { NUM_SFX } from './sfx_notes.js';
import { toggleSound } from './sfx_play.js';
import { showTab } from './shell.js';
import { drawSounds } from './sounds_list.js';
import { tellClash } from './sound_names.js';
import { st } from './state.js';
import { askSure } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

/**
 * Whether the keys are a control's: a name or a number is typed into a pane,
 * or a menu is open. The press that ends that puts no sound anywhere.
 */
let busy = false;

/** The left and the right button on SONG's cells, and on the lanes. */
const cellButtons = twoButtons();
const laneButtons = twoButtons();

/** A press on a cell that goes on: it fills the column with a sound as it is drawn along. */
let fill: { channel: number; sound: number; last: number } | null = null;

/** The cell that a sound's number is typed into, what is in it so far, and when the last digit came. */
let typed: { row: number; channel: number; sound: number; at: number } | null = null;

/** How long after a digit the next one starts a new number, in seconds. */
const TYPING_PAUSE = 1.5;

// ─── What is done ────────────────────────────────────────────────────────────

/** `pattern 04`, with its name when it has one. */
function patternText(at: number): string {
    return `${sfxNumber(at)} ${musNames[at]}`.trim();
}

/** The sound of the cell chosen, or -1. */
function cellSound(): number {
    return patterns()[st.musSel].ch[st.musCol];
}

/** Put a sound in the cell chosen, or take it out with -1. */
function setCell(sound: number): void {
    const channel = st.musCol;

    if (cellSound() === sound) return;
    editSong((song) => (song.patterns[st.musSel].ch[channel] = sound));
    status(`CH${channel}: ${sound < 0 ? 'no sound' : soundText(sound)}`);
}

/** Type a digit of a sound's number into the cell chosen: after the ones just typed, or the first. */
function typeDigit(digit: number): void {
    const now = cellSound();
    const goesOn = typed?.sound === now && sys.time() - typed.at < TYPING_PAUSE;
    const sound = typeSound(goesOn ? now : -1, digit);

    setCell(sound);
    typed = { row: st.musSel, channel: st.musCol, sound, at: sys.time() };
}

/** The sound of the cell goes up or down by one; an empty cell takes sound 0 going up. */
function stepCell(by: number): void {
    const now = cellSound();

    // An empty cell has nothing below it
    if (now < 0 && by < 0) return;
    setCell(clamp(now + by, 0, NUM_SFX - 1));
}

/** Choose the sound that a press puts in a cell: the one of the SFX tab too. */
function chooseSound(sound: number): void {
    if (sound === st.sfxSel) return;
    settleSfx();
    chooseSfx(sound);
}

/** Show a sound on the SFX tab. */
function editSound(sound: number): void {
    if (sound < 0) return;
    chooseSound(sound);
    showTab(TAB_SFX);
}

/** Choose what comes after the pattern. */
function setEnd(end: number): void {
    const texts = ['goes on', 'starts a loop', 'goes back to the loop', 'stops the music'];

    editSong((song) => (song.patterns[st.musSel].flags = end));
    status(`When it ends, it ${texts[end]}`);
}

function muteChannel(channel: number): void {
    st.musMute[channel] = !st.musMute[channel];
    applyMute();
    status(`CH${channel} ${st.musMute[channel] ? 'is silent' : 'is heard again'}`);
}

function soloChannel(channel: number): void {
    st.musMute = soloOn(st.musMute, channel);
    applyMute();
    status(st.musMute.includes(true) ? `CH${channel} alone` : 'Every channel is heard');
}

function copyPattern(): void {
    st.musClipboard = clonePattern(patterns()[st.musSel]);
    status(`Copied pattern ${sfxNumber(st.musSel)}`);
}

function pastePattern(): void {
    const copied = st.musClipboard;

    if (!copied) {
        status('Nothing to paste');
        return;
    }
    editSong((song) => (song.patterns[st.musSel] = clonePattern(copied)));
    status(`Pasted to pattern ${sfxNumber(st.musSel)}`);
}

function insertHere(): void {
    const at = st.musSel;
    let done = false;

    editSong((song) => (done = insertPattern(song, at)));
    status(
        done
            ? `Pattern ${sfxNumber(at)} is new: those after it moved down`
            : `No room: pattern ${NUM_PATTERNS - 1} is in use`,
    );
}

function takeOut(): void {
    const at = st.musSel;

    editSong((song) => removePattern(song, at));
    status(`Deleted pattern ${sfxNumber(at)}: those after it moved up`);
}

/** Copy the pattern to the next empty one, which is chosen. */
function duplicate(): void {
    const from = st.musSel;
    const to = freePattern({ patterns: patterns(), names: musNames }, from);

    if (to < 0) {
        status('No empty pattern to copy it to');
        return;
    }
    editSong((song) => (song.patterns[to] = clonePattern(song.patterns[from])));
    choosePattern(to);
    status(`Copied pattern ${sfxNumber(from)} to ${sfxNumber(to)}`);
}

/** Ask, then empty the pattern, its name and what comes after it too. */
function askClear(): void {
    const at = st.musSel;

    if (isBlank(patterns()[at]) && !musNames[at]) {
        status(`Pattern ${sfxNumber(at)} is empty already`);
        return;
    }
    askSure(
        `Clear pattern ${patternText(at)}?`,
        () => {
            editSong((song) => {
                song.patterns[at] = emptyPattern();
                song.names[at] = '';
            });
            status(`Cleared pattern ${sfxNumber(at)}`);
        },
        'CLEAR',
    );
}

/** Play the pattern chosen round and round, or stop it when it is. */
function playRound(): void {
    if (st.musPlaying && st.musRound && st.musPlayRow === st.musSel) stopMusic();
    else startMusic(st.musSel, true);
}

/** Take back a change or make it again, and show where it was. */
function step(history: () => number): void {
    const at = history();
    if (at >= 0) choosePattern(at);
}

// ─── What the panes ask for ──────────────────────────────────────────────────

function doLane({ channel, what }: LaneAsk): void {
    const sound = patterns()[st.musSel].ch[channel];

    st.musCol = channel;
    if (what === 'mute') muteChannel(channel);
    else if (what === 'solo') soloChannel(channel);
    else if (what === 'edit') editSound(sound);
    else if (what === 'hear') toggleSound(sound);
    else if (what === 'clear') setCell(-1);
}

/** Do what PATTERN asks. A name being typed is one step back. */
function doPattern({ name, end, picked }: PatternAsk): void {
    if (name !== undefined) {
        strokeSong((song) => (song.names[st.musSel] = name));
        tellClash('music', st.musSel);
    }
    if (end !== undefined) setEnd(end);
    if (picked === 'insert') insertHere();
    if (picked === 'duplicate') duplicate();
    if (picked === 'remove') takeOut();
    if (picked === 'clear') askClear();
}

// ─── The keys ────────────────────────────────────────────────────────────────

/** The keys with Ctrl held. */
function chordKeys(shift: boolean): void {
    if (key.btnp(key.S) && !shift) saveMusToDisk();
    else if (key.btnp(key.Z)) step(shift ? redoSong : undoSong);
    else if (key.btnp(key.Y)) step(redoSong);
    else if (key.btnp(key.C)) copyPattern();
    else if (key.btnp(key.V)) pastePattern();
    else if (key.btnp(key.D)) duplicate();
    else if (key.btnp(key.I) && shift) insertHere();
    else if ((key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) && shift) askClear();
    else if (key.btnp(key.F)) setEnd(END_NEXT);
    else if (key.btnp(key.E) && !shift) editSound(cellSound());
    // The sound that a click puts in, as on the SFX tab
    else if (key.btnr(key.UP)) chooseSound(clamp(st.sfxSel - 1, 0, NUM_SFX - 1));
    else if (key.btnr(key.DOWN)) chooseSound(clamp(st.sfxSel + 1, 0, NUM_SFX - 1));
}

/** Give the pattern's name the keys, from the next frame on, or say that PATTERN has no room. */
function namePattern(): void {
    setShut(TAB_MUSIC, 'right', false);
    if (musShell().patternPane.h > 0) kit.setFocus(MUS_NAME_FIELD, true);
    else status('No room for PATTERN: make the panel lower');
}

/** The keys alone, or with Shift. */
function plainKeys(shift: boolean): void {
    if (key.btnp(key.SPACE)) {
        if (shift) playRound();
        else if (st.musPlaying) stopMusic();
        else startMusic();
        return;
    }
    if (key.btnp(key.F2)) {
        namePattern();
        return;
    }
    if (key.btnr(key.UP)) choosePattern(st.musSel - 1);
    if (key.btnr(key.DOWN)) choosePattern(st.musSel + 1);
    if (key.btnr(key.LEFT)) st.musCol = Math.max(st.musCol - 1, 0);
    if (key.btnr(key.RIGHT)) st.musCol = Math.min(st.musCol + 1, NUM_CHANNELS - 1);
    if (key.btnr(key.PAGEUP)) choosePattern(st.musSel - 8);
    if (key.btnr(key.PAGEDOWN)) choosePattern(st.musSel + 8);
    if (key.btnp(key.HOME)) choosePattern(0);
    if (key.btnp(key.END)) choosePattern(NUM_PATTERNS - 1);

    if (key.btnp(key.DELETE) || key.btnp(key.BACKSPACE)) setCell(-1);
    if (key.btnr(key.EQUALS)) stepCell(1);
    if (key.btnr(key.MINUS)) stepCell(-1);
    // Another cell was chosen: the next digit there, or back here, starts a number
    if (typed && (typed.row !== st.musSel || typed.channel !== st.musCol)) typed = null;
    for (let digit = 0; digit <= 9; digit++) {
        const code = digit === 0 ? key.NUM0 : key.NUM1 + (digit - 1);
        if (key.btnp(code)) typeDigit(digit);
    }
    if (key.btnp(key.F)) {
        setEnd(shift ? END_NEXT : (patterns()[st.musSel].flags + 1) % NUM_ENDS);
    }
    if (key.btnp(key.M)) muteChannel(st.musCol);
    if (key.btnp(key.S)) soloChannel(st.musCol);
    if (key.btnp(key.ENTER) && cellSound() >= 0) toggleSound(cellSound());
}

// ─── The mouse on the cells and on the lanes ─────────────────────────────────

/** Take the sound of a cell up, to put it elsewhere. */
function pickUp(sound: number): void {
    if (sound < 0) {
        status('No sound to pick up');
        return;
    }
    chooseSound(sound);
    status(`Picked up ${soundText(sound)}`);
}

/** The presses on SONG's cells: the sound chosen goes into those a press is drawn along. */
function cellPresses(songPane: DithrRect, alt: boolean): void {
    const grid = songGrid(songPane);
    const left = ui.press('musCells', grid.cells);
    const right = ui.press('musCells', grid.cells, mouse.RIGHT);
    const wasHeld = cellButtons.hold;
    const press = stepButtons(cellButtons, left, right, alt);
    const at = patternAtY(grid, clamp(mouse.y(), grid.list.y, grid.list.y + grid.list.h - 1));

    if (cellButtons.hold && !wasHeld && at >= 0) {
        const { pick, right: clears } = cellButtons.hold;
        const { w } = grid.cells;
        const channel = clamp(
            Math.floor(((mouse.x() - grid.cells.x) * NUM_CHANNELS) / w),
            0,
            NUM_CHANNELS - 1,
        );
        st.musCol = channel;
        choosePattern(at);
        if (pick) pickUp(cellSound());
        else {
            // It can begin in the frame that ends the press before
            settleSong();
            // What it puts in can take a run's heading away: the rows stay under the pointer
            holdRows(true);
            fill = { channel, sound: clears ? -1 : st.sfxSel, last: at };
        }
    }
    if (!press.held) fill = null;
    if (!fill || at < 0) return;
    const { channel, sound, last } = fill;
    // Those passed over too, however fast the pointer goes
    strokeSong((song) => {
        for (let row = Math.min(last, at); row <= Math.max(last, at); row++) {
            song.patterns[row].ch[channel] = sound;
        }
    });
    fill.last = at;
    if (at !== last) choosePattern(at);
}

/** The presses on the lanes: each puts the sound chosen in one, or clears it. */
function lanePresses(lanes: DithrRect[], alt: boolean): void {
    const [first] = lanes;
    const last = lanes[lanes.length - 1];
    const area = { ...first, h: last.y + last.h - first.y };
    const left = ui.press('musLanes', area);
    const right = ui.press('musLanes', area, mouse.RIGHT);
    const wasHeld = laneButtons.hold;

    stepButtons(laneButtons, left, right, alt);
    if (!laneButtons.hold || wasHeld) return;
    const channel = lanes.findIndex((lane) => inRect(lane, mouse.x(), mouse.y()));
    if (channel < 0) return;
    st.musCol = channel;
    if (laneButtons.hold.pick) pickUp(cellSound());
    else setCell(laneButtons.hold.right ? -1 : st.sfxSel);
}

// ─── Update ──────────────────────────────────────────────────────────────────

/** Follow the music that plays, and with Follow on show its pattern: under the help too. */
export function watchMusic(): void {
    // Once neither the mouse nor the keys are changing the song, the change is one step back
    if (!fill && !kit.typing()) settleSong();
    if (!fill) holdRows(false);
    followPlayer();
    // The name being typed is the chosen pattern's: it stays chosen
    const taken = kit.typing() || kit.overlayOpen() || fill !== null;
    if (st.musPlaying && st.musFollow && !taken) st.musSel = st.musPlayRow;
}

export function updateMusicEditor(): void {
    const shell = musShell();
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const alt = key.btn(key.LALT) || key.btn(key.RALT);

    busy = kit.typing() || kit.overlayOpen();
    watchMusic();

    // A press that goes on is not taken back under itself
    if (command('undo') && !fill) step(undoSong);
    if (command('redo') && !fill) step(redoSong);

    const { lanes } = musBoard(shell.board);
    if (shell.songPane.w > 0) {
        hintOver(songGrid(shell.songPane).cells, 'Drag down: fill  Alt+click: pick up');
    }
    for (const lane of lanes) hintOver(lane, `${lanesText()}  Alt+click: pick the sound up`);
    hintOver(shell.soundsPane, 'Click: the sound to put in  Double-click: edit');

    if (busy) {
        dropButtons(cellButtons);
        dropButtons(laneButtons);
        fill = null;
        return;
    }
    // A song that a new width folded away has no press to end
    if (shell.songPane.w === 0) {
        dropButtons(cellButtons);
        fill = null;
    }
    if (key.btnp(key.ESCAPE) && fill) {
        // The press that goes on is given up, with what it put in
        dropButtons(cellButtons);
        fill = null;
        revertSong();
    } else if (!fill) {
        if (modKey()) chordKeys(shift);
        else if (!alt) plainKeys(shift);
    }
    if (shell.songPane.w > 0) cellPresses(shell.songPane, alt);
    lanePresses(lanes, alt);
}

// ─── Draw ────────────────────────────────────────────────────────────────────

/** What the two buttons do on a channel's lane, as a hint. */
function lanesText(): string {
    // A run of spaces in the name would part a hint's items
    const name = shortText(st.sfxSel, sfxNames[st.sfxSel]).replace(/\s+/g, ' ');
    return `Click: put ${name}  Right-click: clear`;
}

/** The status bar: the pattern, the channel and its sound. */
function drawFooter(footer: DithrRect): void {
    const sound = cellSound();
    const text = [
        shortText(st.musSel, musNames[st.musSel]),
        `CH${st.musCol}`,
        sound < 0 ? 'no sound' : shortText(sound, sfxNames[sound]),
    ].join(' · ');

    drawFooterText(footer, text);
}

/** Draw SOUNDS, with the button that opens the one chosen on the SFX tab. */
function drawSoundsPane(rect: DithrRect, covered: boolean): void {
    const high = kit.size.ctrl;
    const sounds = drawSounds('musSounds', rect, {
        list: 'musSoundList',
        tab: TAB_MUSIC,
        side: 'right',
        hear: true,
        foot: high + kit.size.gap,
        disabled: covered,
    });
    const label = `EDIT ${sfxNumber(st.sfxSel)} IN SFX`;
    const at = {
        x: rect.x + kit.size.inner,
        y: rect.y + rect.h - kit.size.inner - high,
        w: kit.buttonW(label),
        h: high,
    };
    const edit = kit.button('musEditSound', at, label, {
        name: 'Show the sound on the SFX tab',
        disabled: covered,
    });

    if (sounds.hear !== undefined) toggleSound(sounds.hear);
    if (sounds.choose !== undefined) chooseSound(sounds.choose);
    if (sounds.opened || edit.pressed) editSound(st.sfxSel);
}

/**
 * Draw the Music tab. `covered` is true while something lies over it: its
 * controls are then drawn and take no press.
 */
export function drawMusicEditor(covered: boolean): void {
    const shell = musShell();
    const board = musBoard(shell.board);

    fillRect(shell.board, kit.theme.panel);
    drawLanes(board);

    // The panes; what they ask for is done after the drawing
    const song = shell.songPane.w > 0 ? drawSongPane(shell.songPane, covered) : {};
    drawFolded(shell.leftShut, { tab: TAB_MUSIC, side: 'left' }, { disabled: covered });
    drawFolded(shell.rightShut, { tab: TAB_MUSIC, side: 'right' }, { disabled: covered });
    const head = drawMusHead(shell.head, covered);
    const lane = drawLaneHeads(board.heads, covered);
    const pattern = shell.patternPane.h > 0 ? drawPatternPane(shell.patternPane, covered) : {};
    drawFooter(shell.footer);
    if (shell.soundsPane.h > 0) drawSoundsPane(shell.soundsPane, covered);

    // Of the pattern shown: before another is chosen
    doPattern(pattern);
    if (lane) doLane(lane);
    if (head.play) {
        if (st.musPlaying) stopMusic();
        else startMusic();
    }
    if (head.round) playRound();
    if (head.follow !== undefined) st.musFollow = head.follow;
    if (head.choose !== undefined) choosePattern(head.choose);
    if (song.choose !== undefined) choosePattern(song.choose);
    if (song.opened) namePattern();
}
