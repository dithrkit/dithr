// ─── The SFX tab's layout ────────────────────────────────────────────────────
//
// SOUNDS over KEYS at the left, the tool rail, the sound's bar over the board
// with its notes, and BRUSH over SOUND at the right. The rects here are the
// panes; each pane draws its own title. What is on the board, a column for
// each note, is placed by sfxBoard.
//
// On a narrow screen one of the side columns is folded away to a strip
// (fold.ts). The screen is never less than 480 high, but the panel can be
// dragged up over most of it. What has no room then is left out: KEYS, SOUND, and on
// the board the volumes, then the pitches.

import { TAB_H, TAB_SFX } from './config.js';
import { foldKey } from './fold.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { GAP, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import { railW } from './rail.js';
import { NUM_NOTES } from './sfx_notes.js';
import * as kit from '../../sdk/uikit/index.js';

/** The widths of the two side columns, and the most they are dragged to. */
const SIDE_W = 156;
const RIGHT_W = 212;
const SIDE_MAX_W = 340;

/** The buttons of the rail, as many as SFX_TOOLS and railSwitches() of sfx_editor.ts have. */
const RAIL_TOOLS = 3;
const RAIL_SWITCHES = 2;

/** The height of a key of the piano. */
export const PIANO_H = 38;

/** The KEYS pane's height: the piano, and the octave under it. */
const KEYS_H = kit.size.title + PIANO_H + kit.size.gap + kit.size.ctrl + kit.size.inner;

/** How many waves and how many effects are under each other in BRUSH, in two columns. */
export const WAVE_ROWS = 8;
export const FX_ROWS = 4;

/** The BRUSH pane's height: the waves, the volume and the effects, each under its heading. */
const BRUSH_H =
    kit.size.title + (WAVE_ROWS + FX_ROWS + 2) * kit.size.line + 2 * kit.size.inner + 38;

/** The least SOUNDS is tall before KEYS goes, and the least SOUND is shown with. */
const MIN_LIST_H = 84;
const MIN_SOUND_H = 100;

/** The bar over the board: the sound's number and name, and the buttons that play it. */
const HEAD_H = 18;

/**
 * The SFX tab's rects: the panes `soundsPane`, `keysPane`, `brushPane` and
 * `soundPane`, the `rail`, the `head` and the `board`. A pane with no room
 * has no height, and a side folded away is the strip `leftShut` or `rightShut`.
 */
export function sfxShell(): Shell {
    const room = bodyRect().h - 2 * GAP;
    const noKeys = room - GAP - KEYS_H < MIN_LIST_H;
    const noSound = room - GAP - BRUSH_H < MIN_SOUND_H;
    const rail = railW(room, RAIL_TOOLS, RAIL_SWITCHES);

    const key = `sfx:${foldKey(TAB_SFX)}:${widthKey(TAB_SFX)}:${noKeys}:${noSound}:${rail}`;

    return screenLayout(key, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            {
                dir: 'row',
                basis: 0,
                grow: 1,
                pad: GAP,
                gap: GAP,
                children: [
                    ...sideNodes(TAB_SFX, 'left', {
                        dir: 'col',
                        w: columnW(TAB_SFX, 'left'),
                        gap: GAP,
                        children: [
                            { id: 'soundsPane', basis: 0, grow: 1 },
                            { id: 'keysPane', h: KEYS_H, hidden: noKeys },
                        ],
                    }),
                    { id: 'rail', w: rail },
                    {
                        dir: 'col',
                        basis: 0,
                        grow: 1,
                        children: [
                            { id: 'head', h: HEAD_H },
                            { id: 'board', basis: 0, grow: 1 },
                        ],
                    },
                    ...sideNodes(TAB_SFX, 'right', {
                        dir: 'col',
                        w: columnW(TAB_SFX, 'right'),
                        gap: GAP,
                        children: [
                            noSound
                                ? { id: 'brushPane', basis: 0, grow: 1 }
                                : { id: 'brushPane', h: BRUSH_H },
                            { id: 'soundPane', basis: 0, grow: 1, hidden: noSound },
                        ],
                    }),
                ],
            },
            footNode(),
        ],
    }));
}

defineColumns(TAB_SFX, {
    left: { id: () => 'sounds', start: () => SIDE_W, min: () => SIDE_W, max: SIDE_MAX_W },
    right: { id: () => 'brush', start: () => RIGHT_W, min: () => RIGHT_W, max: SIDE_MAX_W },
    rect: (side) => sfxShell()[side === 'left' ? 'leftCol' : 'rightCol'],
});

/** The rows of the notes' values, from the top: the note, its octave, its wave, volume and effect. */
export const ROW_NOTE = 0;
export const ROW_OCT = 1;
export const ROW_WAVE = 2;
export const ROW_VOL = 3;
export const ROW_FX = 4;
export const NUM_ROWS = 5;

/** A row of the board: the loop, the numbers, and each row of values. */
export const ROW_H = 12;

/** Left of the notes: the rows' labels and the octaves'. */
const LABEL_W = 38;

/** Between the values, the pitches and the volumes. */
const PART_GAP = 6;

/** The least the pitches are drawn with, and the least they keep beside the volumes. */
const MIN_PITCH_H = 40;
const MIN_PITCH_OVER_VOL = 90;
const VOL_H = 43;

/** Where things are on the board; `colW` is the width of a note's column. */
export interface SfxBoard {
    colW: number;
    loop: DithrRect;
    numbers: DithrRect;
    rows: DithrRect;
    /** No height when there is no room for them. */
    pitches: DithrRect;
    volumes: DithrRect;
}

/** Place the parts of the board, each as wide as the 32 notes. */
export function sfxBoard(board: DithrRect): SfxBoard {
    const colW = Math.floor((board.w - LABEL_W - GAP) / NUM_NOTES);
    let top = board.y + GAP;
    const part = (h: number, gap = 0): DithrRect => {
        const rect = { x: board.x + LABEL_W, y: top, w: colW * NUM_NOTES, h };
        top += h + gap;
        return rect;
    };
    const loop = part(ROW_H);
    const numbers = part(ROW_H);
    const rows = part(NUM_ROWS * ROW_H, PART_GAP);
    const left = board.y + board.h - PART_GAP - top;
    const withVol = left - PART_GAP - VOL_H >= MIN_PITCH_OVER_VOL;
    const pitchH = withVol ? left - PART_GAP - VOL_H : left;
    const pitches = part(pitchH >= MIN_PITCH_H ? pitchH : 0, PART_GAP);
    const volumes = part(withVol ? VOL_H : 0);
    return { colW, loop, numbers, rows, pitches, volumes };
}
