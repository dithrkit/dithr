// ─── The panes of the Music tab ──────────────────────────────────────────────
//
// SONG, the bar over the board, the heads of the lanes, and PATTERN: what
// they show, and the presses on them. What a press asks for is given back,
// for music_editor.ts to do once everything is drawn. The presses on SONG's
// cells are music_editor.ts's own, as both mouse buttons have them.

import { TAB_MUSIC } from './config.js';
import { MOD_NAME } from './helpers.js';
import { musNames, patterns } from './music_data.js';
import { CELL_W, songGrid } from './music_layout.js';
import type { SongGrid } from './music_layout.js';
import { patternSeconds } from './music_play.js';
import {
    END_LOOP_BACK,
    END_STOP,
    NUM_PATTERNS,
    hasSound,
    isSolo,
    loopTarget,
    songRows,
    songRuns,
} from './music_song.js';
import type { SongRow, SongRun } from './music_song.js';
import { CHANNEL_COLORS, soundText, speedText } from './music_view.js';
import { columnPane } from './fold_pane.js';
import { paneRow } from './pane_layout.js';
import { SOUND_NAME_MAX, SOUND_NAME_SHOWN, getSfx, sfxNumber } from './sfx_data.js';
import { hasLoop, noteNumber } from './sfx_notes.js';
import type { SfxData } from './sfx_notes.js';
import { LOOP_MARK } from './sfx_view.js';
import { nameClash } from './sound_names.js';
import { st } from './state.js';
import { ICONS } from './icons.js';
import * as kit from '../../sdk/uikit/index.js';
import { usesOf } from './uses_page.js';

// ─── SONG ────────────────────────────────────────────────────────────────────

/** What a press on SONG asks for: a pattern to choose, or to name the one chosen. */
export interface SongAsk {
    choose?: number;
    opened?: boolean;
}

/** The list of SONG: its scroll says which pattern is under a press on the cells. */
export const SONG_LIST = 'musSong';

/** What a run does, as its heading says it. */
function runText(run: SongRun): string {
    const name = musNames[run.from] || sfxNumber(run.from);

    if (run.back < 0) return `${name}: plays once`;
    if (run.back >= run.from && run.back <= run.to) return `${name}: plays round and round`;
    return `${name}: goes on at ${sfxNumber(run.back)}`;
}

/** Draw the heading over a run. */
function drawRunRow(run: SongRun, at: DithrRect): void {
    if (run.back >= 0) kit.drawRuns(LOOP_MARK, at.x + 2, at.y + 2, kit.theme.ok);
    else kit.fill({ x: at.x + 3, y: at.y + 3, w: 5, h: 5 }, kit.theme.mark4);
    kit.label({ x: at.x + 13, y: at.y, w: at.w - 13, h: at.h }, runText(run), { kind: 'dim' });
}

/** Draw a pattern's row: its number, its name, and the sound of each channel. */
function drawPatternRow(row: number, at: DithrRect, chosen: boolean, grid: SongGrid): void {
    const pattern = patterns()[row];
    const playing = st.musPlaying && st.musPlayRow === row;
    const full = hasSound(pattern) || musNames[row] !== '';
    const { onText, textDim, textOff } = kit.theme;
    const nameX = at.x + 2 + kit.textW('000 ');
    const numberCol = playing ? kit.theme.ok : chosen ? onText : full ? textDim : textOff;

    kit.label({ x: at.x + 2, y: at.y, w: nameX - at.x - 2, h: at.h }, sfxNumber(row), {
        col: numberCol,
    });
    kit.label({ x: nameX, y: at.y, w: grid.cells.x - nameX - 2, h: at.h }, musNames[row], {
        // A name more than once is no warning here, as a song has its chorus again: PATTERN tells
        col: chosen ? onText : undefined,
    });
    pattern.ch.forEach((sound, channel) => {
        const cell = { x: grid.cells.x + channel * CELL_W, y: at.y, w: CELL_W, h: at.h };
        const here = chosen && channel === st.musCol;
        const muted = st.musMute[channel];
        if (here) kit.fill({ ...cell, w: CELL_W - 2 }, kit.theme.held);
        const text = sound < 0 ? '···' : sfxNumber(sound);
        const col = sound < 0 || muted ? (chosen ? textDim : textOff) : CHANNEL_COLORS[channel];
        kit.label(cell, text, { col: here ? onText : col, align: 'center' });
    });
    if (pattern.flags === END_STOP && hasSound(pattern)) {
        kit.fill({ x: grid.bracketX + 3, y: at.y + 3, w: 5, h: 5 }, kit.theme.mark4);
    }
}

/** Draw the brackets: from the pattern each loop starts at to the one that goes back to it. */
function drawBrackets(grid: SongGrid, rows: SongRow[]): void {
    const line = kit.size.line;
    const scroll = kit.scrollPos(SONG_LIST);
    const rowY = (pattern: number) =>
        grid.list.y + rows.findIndex((row) => row.at === pattern && !row.run) * line - scroll;

    kit.clipPush(grid.list);
    for (const { from, to, back } of songRuns(patterns())) {
        if (back < from || back > to) continue;
        const top = rowY(back) + 2;
        const foot = rowY(to) + line - 3;
        const x = grid.bracketX + 6;
        gfx.line(x, top, x, foot, kit.theme.ok);
        gfx.line(x - 4, top, x, top, kit.theme.ok);
        gfx.line(x - 4, foot, x, foot, kit.theme.ok);
    }
    kit.clipPop();
}

/** SONG's rows as they were when a press began to fill cells, or null. */
let held: SongRow[] | null = null;

/** Keep SONG's rows where they are while a press goes on, whatever it changes. */
export function holdRows(hold: boolean): void {
    held = hold ? (held ?? songRows(patterns())) : null;
}

/** Draw SONG: every pattern with the sounds of its channels, and which patterns follow each other. */
export function drawSongPane(rect: DithrRect, disabled: boolean): SongAsk {
    const rows = held ?? songRows(patterns());
    const grid = songGrid(rect);
    const ask: SongAsk = {};
    columnPane('musSongPane', rect, 'SONG', { tab: TAB_MUSIC, side: 'left' }, { disabled });

    const used = patterns().filter(hasSound).length;
    const note = { x: rect.x + 34, y: rect.y, w: rect.w - 56, h: kit.size.title };
    kit.label(note, `${used} of ${NUM_PATTERNS}`, { kind: 'dim', align: 'right' });
    kit.label({ ...grid.heads, x: grid.heads.x + 2 }, '#   Name', { kind: 'dim' });
    CHANNEL_COLORS.forEach((col, channel) => {
        const at = { ...grid.heads, x: grid.cells.x + channel * CELL_W, w: CELL_W };
        kit.label(at, `${channel}`, {
            col: st.musMute[channel] ? kit.theme.textOff : col,
            align: 'center',
        });
    });
    const list = kit.list(
        SONG_LIST,
        grid.list,
        rows.length,
        rows.findIndex((row) => row.at === st.musSel && !row.run),
        (row, at, state) => {
            const { at: pattern, run } = rows[row];
            if (run) drawRunRow(run, at);
            else drawPatternRow(pattern, at, state.chosen, grid);
        },
        { disabled },
    );
    drawBrackets(grid, rows);
    if (list.changed) ask.choose = rows[list.chosen].at;
    if (list.opened) ask.opened = true;
    // The arrows are the tab's, not the list's
    if (kit.focus() === SONG_LIST) kit.setFocus(null);
    return ask;
}

/** The pattern whose row is under a y of SONG, or -1 for a heading or none. */
export function patternAtY(grid: SongGrid, y: number): number {
    const rows = held ?? songRows(patterns());
    const row = rows[Math.floor((y - grid.list.y + kit.scrollPos(SONG_LIST)) / kit.size.line)];
    return row && !row.run ? row.at : -1;
}

// ─── The bar over the board ──────────────────────────────────────────────────

/** What a press on the bar asks for. */
export interface MusHeadAsk {
    choose?: number;
    play?: boolean;
    round?: boolean;
    follow?: boolean;
}

/** Draw the bar: the pattern's number and name, what plays it, and whether the choice goes along. */
export function drawMusHead(rect: DithrRect, disabled: boolean): MusHeadAsk {
    const ask: MusHeadAsk = {};
    const playing = st.musPlaying;
    let x = rect.x;
    const place = (w: number, gap = kit.size.group): DithrRect => {
        const at = { x, y: rect.y, w, h: kit.size.ctrl };
        x += w + gap;
        return at;
    };

    const number = kit.stepper('musIndex', place(kit.stepperW(3)), st.musSel, {
        min: 0,
        max: NUM_PATTERNS - 1,
        name: 'Pattern',
        key: 'Up and Down',
        does: 'The pattern before · after',
        disabled,
    });
    if (number.changed) ask.choose = number.value;
    const name = musNames[st.musSel];
    kit.label(place(kit.textW('0'.repeat(SOUND_NAME_SHOWN))), name || 'no name', {
        kind: name ? 'plain' : 'dim',
    });
    const playOpts: kit.ButtonOpts = {
        icon: playing ? ICONS.stop : ICONS.play,
        key: 'Space',
        does: 'Play the music, or stop it',
    };
    const play = kit.button(
        'musPlay',
        place(kit.buttonW('PLAY', playOpts), kit.size.gap),
        playing ? 'STOP' : 'PLAY',
        {
            ...playOpts,
            kind: 'accent',
            name: playing ? 'Stop the music' : 'Play the music from this pattern on',
            disabled,
        },
    );
    if (play.pressed) ask.play = true;
    const roundOpts: kit.ButtonOpts = { icon: ICONS.repeat, key: 'Shift+Space' };
    const round = kit.button('musRound', place(kit.buttonW('PATTERN', roundOpts)), 'PATTERN', {
        ...roundOpts,
        on: playing && st.musRound,
        name: 'Play this pattern alone',
        tip: 'Round and round, whatever comes after it',
        disabled,
    });
    if (round.pressed) ask.round = true;
    kit.label(place(kit.textW('Follow'), kit.size.gap), 'Follow', { kind: 'dim' });
    const follow = kit.choice(
        'musFollow',
        place(kit.choiceW(['ON', 'OFF'])),
        ['ON', 'OFF'],
        st.musFollow ? 0 : 1,
        { name: 'Follow', tip: 'Show the pattern that plays', disabled },
    );
    if (follow.changed) ask.follow = follow.value === 0;
    return ask;
}

// ─── The heads of the lanes ──────────────────────────────────────────────────

/** What a press on the head of a lane asks for, of its channel. */
export interface LaneAsk {
    channel: number;
    what: 'choose' | 'mute' | 'solo' | 'edit' | 'hear' | 'clear';
}

/** Draw the lines of a lane's head that say how its sound goes, as many as there is room for. */
function drawSoundLines(head: DithrRect, top: number, data: SfxData): void {
    const line = kit.size.line;

    if (top + line > head.y + head.h) return;
    kit.label({ ...head, y: top, h: line }, speedText(data), { kind: 'dim' });
    if (!hasLoop(data) || top + 2 * line > head.y + head.h) return;
    kit.drawRuns(LOOP_MARK, head.x, top + line + 2, kit.theme.ok);
    const text = `loops ${noteNumber(data.loopStart)} to ${noteNumber(data.loopEnd)}`;
    kit.label({ x: head.x + 10, y: top + line, w: head.w - 10, h: line }, text, {
        col: kit.theme.ok,
    });
}

/** Draw the head of each lane: the channel, its sound, MUTE and SOLO, and a menu. */
export function drawLaneHeads(heads: DithrRect[], disabled: boolean): LaneAsk | null {
    const { ch } = patterns()[st.musSel];
    const high = kit.size.ctrl;
    let ask: LaneAsk | null = null;

    heads.forEach((head, channel) => {
        const sound = ch[channel];
        const muted = st.musMute[channel];
        const solo = isSolo(st.musMute, channel);
        const rowH = Math.min(head.h, high);
        const tag = kit.textW('CH0 ');

        if (head.h >= high && sound >= 0) {
            const dots = { x: head.x + head.w - high, y: head.y, w: high, h: high };
            const { picked } = kit.menuButton(
                `musLane:${channel}:more`,
                dots,
                '',
                [
                    {
                        label: 'Edit in SFX',
                        key: `${MOD_NAME}+E`,
                        does: "The cell's sound on the SFX tab",
                    },
                    { label: 'Hear it', key: 'Enter', does: "Hear the cell's sound" },
                    'line',
                    { label: 'Clear', key: 'Delete', does: 'No sound in the cell' },
                ],
                { icon: kit.DOTS_ICON, name: 'More', disabled },
            );
            if (picked === 0) ask = { channel, what: 'edit' };
            if (picked === 1) ask = { channel, what: 'hear' };
            if (picked === 3) ask = { channel, what: 'clear' };
        }
        kit.label({ x: head.x, y: head.y, w: tag, h: rowH }, `CH${channel}`, {
            col: muted ? kit.theme.textOff : CHANNEL_COLORS[channel],
        });
        kit.label(
            { x: head.x + tag, y: head.y, w: head.w - tag - high - 2, h: rowH },
            sound < 0 ? 'empty' : soundText(sound),
            sound < 0 ? { col: kit.theme.textOff } : {},
        );
        const buttonsY = head.y + high + 2;
        if (buttonsY + high <= head.y + head.h) {
            const wide = kit.buttonW('MUTE');
            const muteAt = { x: head.x, y: buttonsY, w: wide, h: high };
            const mute = kit.button(`musMute:${channel}`, muteAt, 'MUTE', {
                on: muted,
                key: 'M',
                does: 'Silence the channel, or hear it again',
                name: muted ? 'Hear the channel again' : 'Silence the channel',
                disabled,
            });
            const soloAt = { ...muteAt, x: head.x + wide + kit.size.gap };
            const alone = kit.button(`musSolo:${channel}`, soloAt, 'SOLO', {
                on: solo,
                key: 'S',
                does: 'Hear the channel alone, or with the others',
                name: solo ? 'Hear every channel' : 'Hear this channel alone',
                disabled,
            });
            if (mute.pressed) ask = { channel, what: 'mute' };
            if (alone.pressed) ask = { channel, what: 'solo' };
            if (sound >= 0) drawSoundLines(head, buttonsY + high + 3, getSfx(sound));
        }
        // The rest of the head chooses the channel
        if (kit.control(`musLane:${channel}`, head, { disabled }).pressed) {
            ask ??= { channel, what: 'choose' };
        }
    });
    return ask;
}

// ─── PATTERN ─────────────────────────────────────────────────────────────────

/** The field of the pattern's name: F2 and a double press in SONG give it the keys. */
export const MUS_NAME_FIELD = 'musName';

/** What a press on PATTERN, or the typing in it, asks for. */
export interface PatternAsk {
    name?: string;
    end?: number;
    picked?: 'insert' | 'duplicate' | 'remove' | 'clear';
}

const LABEL_W = 40;

/** A ring, seven by seven, and the dot in the one that is so. */
const RING: kit.Icon = [
    [2, 0, 3],
    [1, 1, 1],
    [5, 1, 1],
    [0, 2, 1],
    [6, 2, 1],
    [0, 3, 1],
    [6, 3, 1],
    [0, 4, 1],
    [6, 4, 1],
    [1, 5, 1],
    [5, 5, 1],
    [2, 6, 3],
];
const DOT: kit.Icon = [2, 3, 4].map((y) => [2, y, 3]);

/** What can come after the pattern chosen, as the engine's flags number it. */
function endTexts(): string[] {
    const next = st.musSel + 1;
    const last = next >= NUM_PATTERNS;
    const goesOn = last
        ? 'stops: it is the last one'
        : `goes on to ${sfxNumber(next)}${hasSound(patterns()[next]) ? '' : ' (empty)'}`;
    const back = sfxNumber(loopTarget(patterns(), st.musSel));
    return [goesOn, 'starts a loop, goes on', `back to the loop, at ${back}`, 'stops the music'];
}

/** How long the pattern is, in two lines: it lasts as long as its slowest sound. */
function lengthTexts(): [string, string] {
    const seconds = patternSeconds(st.musSel);
    const { ch } = patterns()[st.musSel];

    if (seconds === 0) return ['No sounds yet', ''];
    const speeds = ch.map((sound) => (sound < 0 ? 0 : getSfx(sound).speed));
    const slowest = ch[speeds.indexOf(Math.max(...speeds))];
    return [`${seconds.toFixed(2).replace(/0$/, '')} s, as its slowest sound:`, soundText(slowest)];
}

/** Draw PATTERN: the pattern's name, what comes after it, and how long it is. */
export function drawPatternPane(rect: DithrRect, disabled: boolean): PatternAsk {
    const ask: PatternAsk = {};
    const pane = kit.pane('musPattern', rect, `PATTERN ${sfxNumber(st.musSel)}`, {
        disabled,
        menu: [
            { label: 'Insert one here', key: `${MOD_NAME}+Shift+I`, does: 'Insert a pattern here' },
            { label: 'Duplicate', key: `${MOD_NAME}+D`, does: 'Duplicate the pattern' },
            { label: 'Delete' },
            'line',
            { label: 'Clear…', key: `${MOD_NAME}+Shift+Del`, does: 'Clear the pattern' },
        ],
    });
    if (pane.picked === 0) ask.picked = 'insert';
    if (pane.picked === 1) ask.picked = 'duplicate';
    if (pane.picked === 2) ask.picked = 'remove';
    if (pane.picked === 4) ask.picked = 'clear';
    const { body } = pane;
    const line = kit.size.line;
    const nameAt = kit.formRow(paneRow(body, body.y), 'Name', LABEL_W);
    // Beside the name, where the pattern is used
    const usesW = kit.buttonW('USES');
    nameAt.w -= usesW + kit.size.gap;
    const uses = kit.button(
        'musUses',
        { ...nameAt, x: nameAt.x + nameAt.w + kit.size.gap, w: usesW },
        'USES',
        { name: 'Where the pattern is used', tip: 'The lines of the code that play it', disabled },
    );
    if (uses.pressed) usesOf({ kind: 'pattern', index: st.musSel, w: 1, h: 1 });
    const clash = nameClash('music', st.musSel);
    const name = kit.textField(MUS_NAME_FIELD, nameAt, musNames[st.musSel], {
        max: SOUND_NAME_MAX,
        warn: clash ? `also ${sfxNumber(clash.other)}` : undefined,
        tip: clash?.text,
        hint: 'no name',
        name: 'Name of the pattern',
        key: 'F2',
        does: 'Name the pattern',
        disabled,
    });
    if (name.changed) ask.name = name.text;

    let top = body.y + kit.size.ctrl + kit.size.inner;
    const { flags } = patterns()[st.musSel];
    kit.heading({ ...body, y: top, h: line }, 'When it ends');
    top += line;
    endTexts().forEach((text, end) => {
        const at = { x: body.x, y: top, w: body.w, h: line };
        const res = kit.control(`musEnd:${end}`, at, {
            name: text,
            tip: end === END_LOOP_BACK ? 'To the nearest pattern above that starts one' : undefined,
            key: 'F',
            does: 'The next ending',
            disabled,
        });
        const on = end === flags;
        if (res.hover || on) kit.fill(at, on ? kit.theme.raised : kit.theme.over);
        kit.drawRuns(RING, at.x + 3, at.y + 2, on ? kit.theme.ok : kit.theme.textDim);
        if (on) kit.drawRuns(DOT, at.x + 3, at.y + 2, kit.theme.ok);
        kit.label({ ...at, x: at.x + 14, w: at.w - 14 }, text, on ? {} : { kind: 'dim' });
        if (res.pressed && !on) ask.end = end;
        top += line;
    });
    top += kit.size.inner;
    for (const text of lengthTexts()) {
        kit.label({ ...body, y: top, h: line }, text, { kind: 'dim' });
        top += line;
    }
    return ask;
}
