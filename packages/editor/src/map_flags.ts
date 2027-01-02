// ─── Flags shown on the map ──────────────────────────────────────────────────
//
// A switch of the rail marks the tiles whose sprite has a flag: each flag has
// a colour, and a tile with several is divided among them. A line at the foot
// of the view says which flags are shown and in which colour, and a press on
// it opens the list of all 16, to show some and not others. The 3D tab has the
// same switch, colours and line, and the engine marks the blocks (dev.sceneMarks).

import { FLAGS, flagLabel } from './flags.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Every flag shown. */
export const ALL_FLAGS = (1 << FLAGS) - 1;

/** The colours: flags 8 to 15 have those of 0 to 7, and are drawn hollow. */
const INKS = [
    kit.theme.mark4,
    kit.theme.mark2,
    kit.theme.mark5,
    kit.theme.mark6,
    kit.theme.mark1,
    kit.theme.textDim,
    kit.theme.error,
    kit.theme.text,
];

/** What a tile of flags 0 to 7 is filled with: a pixel in eight, so that the tile still shows. */
const DOTS = 0x0401;

/** The narrowest part of a tile that a flag is given. */
const BAND_MIN = 2;

/** The colour of a flag. */
export function flagInk(flag: number): number {
    return INKS[flag % INKS.length];
}

/** The colours of all 16. */
export function flagInks(): number[] {
    return Array.from({ length: FLAGS }, (_, flag) => flagInk(flag));
}

/** Whether a flag is one of the second eight: its square and its tiles have an edge and nothing in it. */
export function flagHollow(flag: number): boolean {
    return flag >= INKS.length;
}

/** The flags of `mask` that `shown` lets through, the lowest first. */
export function flagsIn(mask: number, shown: number): number[] {
    const list: number[] = [];
    const both = mask & shown & ALL_FLAGS;
    for (let flag = 0; flag < FLAGS; flag++) {
        if ((both >> flag) & 1) list.push(flag);
    }
    return list;
}

/**
 * How a tile `wide` pixels across is divided among `count` flags: where each
 * part begins and how wide it is. A tile too narrow for all of them shows the
 * first that fit.
 */
export function flagBands(wide: number, count: number): { x: number; w: number }[] {
    const parts = Math.max(1, Math.min(count, Math.floor(wide / BAND_MIN)));
    const bands: { x: number; w: number }[] = [];
    for (let at = 0; at < parts; at++) {
        const from = Math.floor((at * wide) / parts);
        bands.push({ x: from, w: Math.floor(((at + 1) * wide) / parts) - from });
    }
    return bands;
}

/** Mark one tile at x, y on the screen, `wide` by `tall`, that has several flags: each has a part of it. */
function markShared(x: number, y: number, wide: number, tall: number, flags: number[]): void {
    const bands = flagBands(wide, flags.length);
    for (let at = 0; at < bands.length; at++) {
        const flag = flags[at];
        const ink = flagInk(flag);
        const left = x + bands[at].x;
        const right = left + bands[at].w - 1;
        if (!flagHollow(flag)) {
            gfx.fillp(DOTS);
            gfx.rectfill(left, y, right, y + tall - 1, ink);
            gfx.fillp(0);
        }
        gfx.line(left, y, right, y, ink);
        gfx.line(left, y + tall - 1, right, y + tall - 1, ink);
        if (at === 0) gfx.line(x, y, x, y + tall - 1, ink);
        if (at === bands.length - 1) gfx.line(x + wide - 1, y, x + wide - 1, y + tall - 1, ink);
    }
}

/**
 * Mark the tiles in view that have a flag which is shown. `layers` are the
 * tile layers drawn; a cell has the flags of its tile on each of them. The
 * view begins at `left`, `top` on the screen and shows `cols` by `rows` cells
 * of `wide` by `tall` pixels. The tiles of `float`, a selection that is being
 * moved, lie over the map's: where it has one, the cell has that tile's flags.
 *
 * It is drawn every frame for every cell in view, so most tiles, which have
 * one flag, cost one call for their edge, and the dots of a row of them are
 * one call for the row.
 */
export function drawFlagMarks(
    layers: number[],
    left: number,
    top: number,
    cols: number,
    rows: number,
    wide: number,
    tall: number,
    float: { x: number; y: number; w: number; h: number; tiles: Int32Array } | null = null,
): void {
    const shown = st.mapFlagMask & ALL_FLAGS;
    const camX = st.mapCamX;
    const camY = st.mapCamY;
    // A sprite's flags are asked for once a frame, not once a cell
    const masks: number[] = [];
    // The rows of dots: where one begins and ends on the screen, its top, and its colour
    const dots: number[] = [];
    const flagsOf = (tile: number): number => {
        let own = masks[tile];
        if (own === undefined) {
            own = gfx.fget(tile - 1);
            masks[tile] = own;
        }
        return own;
    };

    if (!st.mapFlags || shown === 0) return;
    for (let row = 0; row < rows; row++) {
        const y = top + row * tall;
        let runFlag = -1;
        let runFrom = 0;
        for (let col = 0; col <= cols; col++) {
            let hit = 0;
            if (col < cols) {
                const fx = float ? camX + col - float.x : -1;
                const fy = float ? camY + row - float.y : -1;
                const lifted =
                    float && fx >= 0 && fy >= 0 && fx < float.w && fy < float.h
                        ? float.tiles[fy * float.w + fx]
                        : 0;
                if (lifted > 0) {
                    hit = flagsOf(lifted);
                } else {
                    for (let at = 0; at < layers.length; at++) {
                        const tile = map.get(camX + col, camY + row, layers[at]);
                        // Outside a layer there is no number at all
                        if (tile > 0) hit |= flagsOf(tile);
                    }
                }
                hit &= shown;
            }
            // One flag, as most tiles have, or several
            const lone = hit !== 0 && (hit & (hit - 1)) === 0 ? 31 - Math.clz32(hit) : -1;
            const dotted = lone >= 0 && !flagHollow(lone) ? lone : -1;
            const x = left + col * wide;
            if (dotted !== runFlag) {
                if (runFlag >= 0) dots.push(runFrom, x - 1, y, flagInk(runFlag));
                runFlag = dotted;
                runFrom = x;
            }
            if (lone >= 0) gfx.rect(x, y, x + wide - 1, y + tall - 1, flagInk(lone));
            else if (hit !== 0) markShared(x, y, wide, tall, flagsIn(hit, ALL_FLAGS));
        }
    }
    if (dots.length === 0) return;
    gfx.fillp(DOTS);
    for (let at = 0; at < dots.length; at += 4) {
        gfx.rectfill(dots[at], dots[at + 2], dots[at + 1], dots[at + 2] + tall - 1, dots[at + 3]);
    }
    gfx.fillp(0);
}

// ─── The line at the foot of the view, and the list it opens ────────────────

/** The side of a flag's square, and the room between two flags of the line. */
const SQUARE = 5;
const BETWEEN = 8;

/** Whether the list of flags is open. */
let listOpen = false;

/** Draw the square of a flag's colour: hollow for the second eight. */
function drawSquare(x: number, y: number, flag: number): void {
    const rect = { x, y, w: SQUARE, h: SQUARE };
    if (flagHollow(flag)) kit.edge(rect, flagInk(flag));
    else kit.fill(rect, flagInk(flag));
}

/** What the line says: the flags it names, and its text where it names none. */
function lineText(): { flags: number[]; text: string } {
    const shown = st.mapFlagMask & ALL_FLAGS;
    if (shown === ALL_FLAGS) return { flags: [], text: 'All flags' };
    if (shown === 0) return { flags: [], text: 'No flags' };
    return { flags: flagsIn(shown, ALL_FLAGS), text: '' };
}

/** The room for the count of the flags that the line leaves out. */
function moreW(): number {
    return kit.textW('+00') + BETWEEN;
}

/**
 * The flags of the line that fit in `room` pixels, and how many are left out.
 * The first is always there: its name is cut where it is too long.
 */
function fitted(flags: number[], room: number): { flags: number[]; more: number; w: number } {
    const took: number[] = [];
    let wide = 0;
    for (const flag of flags) {
        const own = SQUARE + 3 + kit.textW(flagLabel(flag)) + (took.length > 0 ? BETWEEN : 0);
        const rest = flags.length - took.length - 1;
        if (wide + own + (rest > 0 ? moreW() : 0) > room && took.length > 0) break;
        took.push(flag);
        wide += own;
    }
    const more = flags.length - took.length;
    return { flags: took, more, w: wide + (more > 0 ? moreW() : 0) };
}

/**
 * Where the line is: over the lower left corner of the view, as wide as what
 * it says and no wider than `room`. It has no size while flags are not shown, as `on` says.
 */
export function flagLine(view: DithrRect, room: number, on = st.mapFlags): DithrRect {
    const tall = kit.size.ctrl + 4;
    if (!on || room <= 0) return { x: view.x, y: view.y + view.h, w: 0, h: 0 };
    const { flags, text } = lineText();
    const inside = text ? kit.textW(text) : fitted(flags, room - 2 * kit.size.inner).w;
    return {
        x: view.x,
        y: view.y + view.h - tall,
        w: Math.min(room, inside + 2 * kit.size.inner),
        h: tall,
    };
}

/** The lines of the list: all the flags as one, then each. */
function listItems(): kit.MenuItem[] {
    const shown = st.mapFlagMask & ALL_FLAGS;
    const items: kit.MenuItem[] = [{ label: 'All flags', tick: shown === ALL_FLAGS }, 'line'];
    for (let flag = 0; flag < FLAGS; flag++) {
        items.push({
            label: flagLabel(flag),
            tick: ((shown >> flag) & 1) === 1,
            swatch: { ink: flagInk(flag), hollow: flagHollow(flag) },
        });
    }
    return items;
}

/**
 * Draw the line of the flags shown over the corner of `view`, in at most
 * `room` pixels (see flagLine), and its list while that is open: a press on a
 * flag shows it or not, and the list stays.
 */
export function drawFlagLine(
    view: DithrRect,
    room: number,
    disabled: boolean,
    on = st.mapFlags,
): void {
    const rect = flagLine(view, room, on);
    if (rect.w <= 0) {
        listOpen = false;
        return;
    }
    // A list left open when the line went away, as on another tab, is not open when it is back
    if (kit.appeared('mapFlagLine')) listOpen = false;
    const { flags, text } = lineText();
    const res = kit.control('mapFlagLine', rect, {
        name: 'Flags shown',
        tip: 'Choose the flags to show',
        disabled,
    });
    const midY = kit.textMid(rect.y, rect.h);
    let left = rect.x + kit.size.inner;

    kit.fill(rect, (res.hover && !disabled) || listOpen ? kit.theme.over : kit.theme.panel);
    if (text) {
        kit.print(text, left, midY, kit.theme.text);
    } else {
        const fit = fitted(flags, room - 2 * kit.size.inner);
        const end = rect.x + rect.w - kit.size.inner - (fit.more > 0 ? moreW() : 0);
        fit.flags.forEach((flag, at) => {
            if (at > 0) left += BETWEEN;
            drawSquare(left, rect.y + ((rect.h - SQUARE) >> 1), flag);
            left += SQUARE + 3;
            const name = kit.cutText(flagLabel(flag), end - left);
            kit.print(name, left, midY, kit.theme.text);
            left += kit.textW(name);
        });
        if (fit.more > 0) kit.print(`+${fit.more}`, left + BETWEEN, midY, kit.theme.textDim);
    }

    if (disabled) listOpen = false;
    else if (res.pressed) listOpen = true;
    if (!listOpen) return;
    const list = kit.menu('mapFlagList', rect, listItems());
    if (list.picked === 0) {
        st.mapFlagMask = (st.mapFlagMask & ALL_FLAGS) === ALL_FLAGS ? 0 : ALL_FLAGS;
    } else if (list.picked !== null) {
        st.mapFlagMask = (st.mapFlagMask ^ (1 << (list.picked - 2))) & ALL_FLAGS;
    } else if (list.closed) {
        listOpen = false;
    }
}
