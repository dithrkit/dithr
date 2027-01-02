// ─── Where a flat tile goes ──────────────────────────────────────────────────
//
// The corners of the faces a flat tile is made of, by what was pressed and how it
// is to stand there: against the side of a block, on the edge of a cell,
// upright in its middle, or two that cross, as a plant has. All in the scene's
// own cells; scene_flats.ts puts them in a part.

import type { Vec } from './scene_view.js';

/** How a flat tile stands, in the order of the pane's buttons. */
export const FLAT_AGAINST = 0;
export const FLAT_EDGE = 1;
export const FLAT_UPRIGHT = 2;
export const FLAT_CROSS = 3;

/** How a flat tile is placed: how it stands, how it is turned in eighths, and how many cells it is large. */
export interface FlatLook {
    kind: number;
    turn: number;
    w: number;
    h: number;
}

/** What was pressed: the grid, or a side of something. */
export interface FlatSpot {
    /** The lowest corner of the cell in front of it. */
    low: Vec;
    /** The axis its front is along, and which way: 1 or -1. */
    axis: number;
    to: number;
    /** The point that was pressed, and what its front looks along: not the axis on a slope. */
    at: Vec;
    normal: Vec;
    /** The edge of the cell nearest to that: the axis across it, and 0 or 1 for the end. */
    edge: { axis: number; end: number };
    /** Where it is seen from. */
    eye: Vec;
    /** The place of the part chosen that it is at, or nearest to. */
    place: number;
}

/** Four corners, clockwise from the top left of the picture. */
export type Corners = [Vec, Vec, Vec, Vec];

/** What is to the right and up on a side, as seen from its front. */
function frameOf(axis: number, to: number): { right: Vec; up: Vec } {
    if (axis === 1) return { right: [1, 0, 0], up: [0, 0, -to] };
    return { right: axis === 0 ? [0, 0, -to] : [to, 0, 0], up: [0, 1, 0] };
}

/** Which way a tile that stands upright goes to its right, by how it is turned: as far as the cell's edge. */
const ACROSS = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
];

/** The edge of a cell that a point is nearest to. */
export function edgeBy(low: Vec, at: Vec): FlatSpot['edge'] {
    let best = { axis: 0, end: 0 };
    let least = Infinity;
    for (const axis of [0, 2]) {
        for (const end of [0, 1]) {
            const off = Math.abs(at[axis] - low[axis] - end);
            if (off >= least) continue;
            least = off;
            best = { axis, end };
        }
    }
    return best;
}

/** Whether what was pressed is a slope, or a wall that is not along a side of its cell. */
export function slants({ normal, axis }: FlatSpot): boolean {
    return Math.abs(normal[axis]) < 0.99;
}

/** Where what was pressed is along its axis, at a point over its cells: another place on a slope. */
function planeAt({ at, normal, axis }: FlatSpot, point: Vec): number {
    let value = at[axis];
    for (let way = 0; way < 3; way++) {
        if (way !== axis) value -= (normal[way] * (point[way] - at[way])) / normal[axis];
    }
    return value;
}

/** How high the ground is that something stands on in the middle of the cell. */
function groundAt(spot: FlatSpot): number {
    const { low, axis, to } = spot;
    if (axis !== 1 || to < 0) return low[1];
    return planeAt(spot, [low[0] + 0.5, low[1], low[2] + 0.5]);
}

/** A rectangle of a size on a side of a cell: its lower left corner is that of the cell. */
function onSide(low: Vec, axis: number, to: number, w: number, h: number): Corners {
    const { right, up } = frameOf(axis, to);
    const start = low.map((at, way) => (right[way] + up[way] < 0 ? at + 1 : at));
    const corner = (across: number, high: number): Vec =>
        start.map((at, way) => at + right[way] * across + up[way] * high) as Vec;
    return [corner(0, h), corner(w, h), corner(w, 0), corner(0, 0)];
}

/** One that stands upright in the middle of the cell. */
function upright(spot: FlatSpot, turn: number, w: number, h: number): Corners {
    const [x, z] = [spot.low[0] + 0.5, spot.low[2] + 0.5];
    const foot = groundAt(spot);
    const [dx, dz] = ACROSS[turn & 7].map((way) => (way * w) / 2);
    return [
        [x - dx, foot + h, z - dz],
        [x + dx, foot + h, z + dz],
        [x + dx, foot, z + dz],
        [x - dx, foot, z - dz],
    ];
}

/** The faces of a flat tile at a spot: one, or two that cross. */
export function flatShape(spot: FlatSpot, { kind, turn, w, h }: FlatLook): Corners[] {
    const { low, axis, to, edge, eye } = spot;
    if (kind === FLAT_UPRIGHT) return [upright(spot, turn, w, h)];
    if (kind === FLAT_CROSS) {
        const first = turn & 1 ? 0 : 1;
        return [upright(spot, first, w, h), upright(spot, first + 6, w, h)];
    }
    if (kind === FLAT_EDGE) {
        const side = [low[0], groundAt(spot), low[2]] as Vec;
        side[edge.axis] += edge.end;
        // Its front is to who places it
        const front = eye[edge.axis] >= side[edge.axis] ? 1 : -1;
        return [onSide(side, edge.axis, front, w, h)];
    }
    const quarter = (turn >> 1) & 3;
    const [wide, tall] = quarter & 1 ? [h, w] : [w, h];
    const around = onSide(low, axis, to, wide, tall);
    for (const corner of around) corner[axis] = planeAt(spot, corner);
    // The top left of the picture is a corner on, for each quarter to the left
    return [[0, 1, 2, 3].map((at) => around[(at - quarter + 4) & 3]) as Corners];
}

/** How many cells it is from one such tile to the next along each axis, in a row that a drag makes. */
export function flatSteps({ axis, to, edge }: FlatSpot, look: FlatLook): Vec {
    const { kind, turn, w, h } = look;
    if (kind === FLAT_UPRIGHT || kind === FLAT_CROSS) return [w, h, w];
    const swapped = kind === FLAT_AGAINST && (turn & 2) !== 0;
    const [wide, tall] = swapped ? [h, w] : [w, h];
    const { right, up } = kind === FLAT_EDGE ? frameOf(edge.axis, 1) : frameOf(axis, to);
    return right.map((way, at) => Math.abs(way) * wide + Math.abs(up[at]) * tall || 1) as Vec;
}
