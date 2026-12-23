// ─── The Music tab's layout ──────────────────────────────────────────────────
//
// SONG at the left, which folds away, the pattern's bar over the board with
// its four lanes, and SOUNDS over PATTERN at the right. The rects here are
// the panes; each pane draws its own title. What is on the board is placed by
// musBoard, and what is in SONG by songGrid.
//
// On a narrow screen one of the side columns is folded away to a strip
// (fold.ts). The screen is never less than 480 high, but the panel can be
// dragged up over most of it. PATTERN has no room then, and a lane's head loses its
// lines from the last one up.

import { TAB_H, TAB_MUSIC } from './config.js';
import { foldKey } from './fold.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { NUM_CHANNELS, NUM_ENDS } from './music_song.js';
import { GAP, sideNodes } from './pane_layout.js';
import { columnW, defineColumns, widthKey } from './pane_width.js';
import * as kit from '../../sdk/uikit/index.js';

/** The widths of the two side columns, and the most they are dragged to. */
const SONG_W = 224;
const RIGHT_W = 188;
const SIDE_MAX_W = 360;

/** The bar over the board: the pattern's number and name, and the buttons that play it. */
const HEAD_H = 18;

/** The PATTERN pane's height: the name, what comes after it, and how long it is. */
const PATTERN_H =
    kit.size.title +
    kit.size.ctrl +
    kit.size.inner +
    (NUM_ENDS + 1) * kit.size.line +
    kit.size.inner +
    2 * kit.size.line +
    kit.size.inner;

/** The least SOUNDS is tall before PATTERN goes. */
const MIN_LIST_H = 84;

/**
 * The Music tab's rects: the panes `songPane`, `soundsPane` and `patternPane`,
 * the `head` and the `board`. SONG folded away is the strip `leftShut`, and
 * the other two `rightShut`.
 */
export function musShell(): Shell {
    const room = bodyRect().h - 2 * GAP;
    const noPattern = room - GAP - PATTERN_H < MIN_LIST_H;

    const key = `music:${foldKey(TAB_MUSIC)}:${widthKey(TAB_MUSIC)}:${noPattern}`;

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
                    ...sideNodes(TAB_MUSIC, 'left', {
                        id: 'songPane',
                        w: columnW(TAB_MUSIC, 'left'),
                    }),
                    {
                        dir: 'col',
                        basis: 0,
                        grow: 1,
                        children: [
                            { id: 'head', h: HEAD_H },
                            { id: 'board', basis: 0, grow: 1 },
                        ],
                    },
                    ...sideNodes(TAB_MUSIC, 'right', {
                        dir: 'col',
                        w: columnW(TAB_MUSIC, 'right'),
                        gap: GAP,
                        children: [
                            { id: 'soundsPane', basis: 0, grow: 1 },
                            { id: 'patternPane', h: PATTERN_H, hidden: noPattern },
                        ],
                    }),
                ],
            },
            footNode(),
        ],
    }));
}

defineColumns(TAB_MUSIC, {
    left: { id: () => 'song', start: () => SONG_W, min: () => SONG_W, max: SIDE_MAX_W },
    right: { id: () => 'pattern', start: () => RIGHT_W, min: () => RIGHT_W, max: SIDE_MAX_W },
    rect: (side) => musShell()[side === 'left' ? 'songPane' : 'rightCol'],
});

/** The width of a channel's cell in SONG, and of the loops' brackets after them. */
export const CELL_W = 24;
const BRACKET_W = 10;

/** Where things are in SONG. */
export interface SongGrid {
    /** The line of headings over the list. */
    heads: DithrRect;
    list: DithrRect;
    /** The four cells of every row, as tall as the list. */
    cells: DithrRect;
    /** Where the brackets of the loops go. */
    bracketX: number;
}

/** Place what is in the SONG pane. */
export function songGrid(pane: DithrRect): SongGrid {
    const { inner, line, title, bar } = kit.size;
    const body = {
        x: pane.x + inner,
        y: pane.y + title,
        w: pane.w - 2 * inner,
        h: pane.h - title - inner,
    };
    const list = { ...body, y: body.y + line, h: Math.max(body.h - line, 0) };
    const bracketX = body.x + body.w - bar - BRACKET_W;
    const wide = NUM_CHANNELS * CELL_W;
    return {
        heads: { ...body, h: line },
        list,
        cells: { x: bracketX - wide, y: list.y, w: wide, h: list.h },
        bracketX,
    };
}

/** The head of a lane: its channel, its sound, and the buttons. */
const LANE_HEAD_W = 144;
const RULER_H = 16;
const LANE_GAP = 4;

/** Where things are on the board: the ruler, and for each channel its head and its lane. */
export interface MusBoard {
    ruler: DithrRect;
    heads: DithrRect[];
    lanes: DithrRect[];
}

/** Place the parts of the board. */
export function musBoard(board: DithrRect): MusBoard {
    const x = board.x + LANE_HEAD_W;
    const wide = board.w - LANE_HEAD_W - GAP;
    const top = board.y + RULER_H + GAP;
    const room = board.y + board.h - GAP - top - (NUM_CHANNELS - 1) * LANE_GAP;
    const high = Math.max(Math.floor(room / NUM_CHANNELS), 1);
    const heads: DithrRect[] = [];
    const lanes: DithrRect[] = [];

    for (let channel = 0; channel < NUM_CHANNELS; channel++) {
        const y = top + channel * (high + LANE_GAP);
        heads.push({ x: board.x + GAP, y, w: LANE_HEAD_W - 2 * GAP, h: high });
        lanes.push({ x, y, w: wide, h: high });
    }
    return { ruler: { x, y: board.y + GAP, w: wide, h: RULER_H - 2 }, heads, lanes };
}
