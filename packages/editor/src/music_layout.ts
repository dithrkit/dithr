// ─── The Music tab's layout ──────────────────────────────────────────────────
//
// SONG at the left, which folds away, the pattern's bar over the board with
// its four lanes, and SOUNDS over PATTERN at the right. The rects here are
// the panes; each pane draws its own title. What is on the board is placed by
// musBoard, and what is in SONG by songGrid.
//
// The screen is never smaller than 960 by 500, but the panel can be dragged
// up over most of it. PATTERN has no room then, and a lane's head loses its
// lines from the last one up.

import { SIDE_SHUT_W, TAB_H } from './config.js';
import { bodyRect, footNode, screenLayout } from './layout.js';
import type { Shell } from './layout.js';
import { NUM_CHANNELS, NUM_ENDS } from './music_song.js';
import { GAP } from './pane_layout.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The widths of the two side columns. */
const SONG_W = 194;
const RIGHT_W = 188;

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
 * the `head` and the `board`. SONG folded away is the strip `songShut`.
 */
export function musShell(): Shell {
    const room = bodyRect().h - 2 * GAP;
    const shut = st.musSongShut;
    const noPattern = room - GAP - PATTERN_H < MIN_LIST_H;

    return screenLayout(`music:${shut}:${noPattern}`, () => ({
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
                    { id: 'songShut', w: SIDE_SHUT_W, hidden: !shut },
                    { id: 'songPane', w: SONG_W, hidden: shut },
                    {
                        dir: 'col',
                        basis: 0,
                        grow: 1,
                        children: [
                            { id: 'head', h: HEAD_H },
                            { id: 'board', basis: 0, grow: 1 },
                        ],
                    },
                    {
                        dir: 'col',
                        w: RIGHT_W,
                        gap: GAP,
                        children: [
                            { id: 'soundsPane', basis: 0, grow: 1 },
                            { id: 'patternPane', h: PATTERN_H, hidden: noPattern },
                        ],
                    },
                ],
            },
            footNode(),
        ],
    }));
}

/** The width of a channel's cell in SONG, and of the loops' brackets after them. */
export const CELL_W = 18;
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
const LANE_HEAD_W = 136;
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
