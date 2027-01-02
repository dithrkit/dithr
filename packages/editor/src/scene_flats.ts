// ─── Flat tiles ──────────────────────────────────────────────────────────────
//
// What the Flat tool does: stand a tile on the ground or hang it on a wall, one
// or several cells large, and choose one that is there to move it, turn it or
// take it away. A flat tile is a loose face of a part, or two of them that cross
// in their middle and are one here. They are 22 numbers each (dev.d.ts), with
// the corners in sixteenths of a cell from the part's own corner.

import { status, tileH, tileW } from './helpers.js';
import {
    FLAT_CROSS,
    FLAT_EDGE,
    FLAT_UPRIGHT,
    edgeBy,
    flatShape,
    flatSteps,
    slants,
} from './scene_flat_shape.js';
import type { Corners, FlatLook, FlatSpot } from './scene_flat_shape.js';
import { changeFaces, editNumber, facesNumber, settleScene, takeBack } from './scene_history.js';
import { beginMove } from './scene_move.js';
import { fromPlace, inPlace, nearestPlace, placeChosen } from './scene_parts.js';
import {
    ABOVE,
    axisOf,
    eye,
    faceAt,
    gridSpot,
    isAbove,
    nextTo,
    partChosen,
    pointOn,
    sceneParts,
} from './scene_view.js';
import type { Face, Vec } from './scene_view.js';
import { isEmptySprite, sheetCols } from './sheet_strip.js';
import { st } from './state.js';

/** The numbers of a face, and where those of its corners begin: x, y, z, u, v for each. */
const NUMBERS = 22;
const CORNERS = 2;
const PER_CORNER = 5;

/** The steps that corners are in, to a cell. */
const STEPS = 16;

/** How far apart the places are that a drag puts a flat tile in, in cells. */
const DRAG_STEP = 0.5;

/** A flat tile that is there: its part, which of that's places it is seen at, and its faces. */
export interface Flat {
    part: number;
    place: number;
    faces: number[];
}

// ─── The faces of a part ─────────────────────────────────────────────────────

let read: { part: number; edit: number; faces: Int32Array } | null = null;

/** All the loose faces of a part, as they are now. */
function facesOf(part: number): Int32Array {
    if (!read || read.part !== part || read.edit !== editNumber()) {
        read = { part, edit: editNumber(), faces: dev.sceneFaces(part) ?? new Int32Array(0) };
    }
    return read.faces;
}

/** The numbers of one of them. */
function rowOf(part: number, face: number): Int32Array {
    return facesOf(part).slice(face * NUMBERS, (face + 1) * NUMBERS);
}

/** Where a number of a corner is in a face: 0 to 2 are x, y, z. */
function numberAt(corner: number, which: number): number {
    return CORNERS + corner * PER_CORNER + which;
}

/** Four times the middle of a face along an axis. */
function middleSum(faces: Int32Array, from: number, axis: number): number {
    let sum = 0;
    for (let corner = 0; corner < 4; corner++) sum += faces[from + numberAt(corner, axis)];
    return sum;
}

/** The flat tile a face is of: with those that cross it in its middle and have its picture. */
function flatOf({ part, place, face }: DevSceneFace): Flat {
    const faces = facesOf(part);
    const from = face * NUMBERS;
    const middle = [0, 1, 2].map((axis) => middleSum(faces, from, axis));
    const mine: number[] = [];
    for (let at = 0; at < faces.length; at += NUMBERS) {
        if (faces[at] !== faces[from]) continue;
        if (middle.every((sum, axis) => middleSum(faces, at, axis) === sum)) {
            mine.push(at / NUMBERS);
        }
    }
    return { part, place, faces: mine };
}

/** The flat tile under the pointer, by the face there; null for a block. */
export function flatAt(face: Face | null): Flat | null {
    return face?.flat ? flatOf(face.flat) : null;
}

/** The corners of a flat tile in the scene, to draw lines between. */
export function outlinesOf({ part, place, faces }: Flat): Vec[][] {
    const what = sceneParts()[part];
    const where = what?.places[place];
    if (!where) return [];
    return faces.map((face) => {
        const row = rowOf(part, face);
        return [0, 1, 2, 3].map((corner): Vec => {
            const [x, y, z] = [0, 1, 2].map((axis) => row[numberAt(corner, axis)] / STEPS);
            const [sceneX, sceneZ] = inPlace(what, where, [x, z]);
            return [sceneX, where[1] + y, sceneZ];
        });
    });
}

// ─── The one chosen ──────────────────────────────────────────────────────────

/** Whether a flat tile that is there, or was, lies under a pixel: also where its picture is empty. */
export function coversPixel(corners: Vec[], px: number, py: number): boolean {
    const way = dev.sceneWay(px, py);
    if (!way) return false;
    const from = eye();
    const [a, b, c, d] = corners.map((corner) => corner.map((at, axis) => at - from[axis]));
    // The way a pixel looks is on the same side of all four planes through the eye and an edge
    const sides = [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
    ].map(
        ([one, two]) =>
            way[0] * (one[1] * two[2] - one[2] * two[1]) +
            way[1] * (one[2] * two[0] - one[0] * two[2]) +
            way[2] * (one[0] * two[1] - one[1] * two[0]),
    );
    return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

/**
 * The flat tile chosen, or null. Once others came or went its faces have other numbers. What is
 * drawn with is like it, also after a step back or another tool changed it.
 */
export function flatChosen(): Flat | null {
    const now = st.sceneFlat;
    if (!now) return null;
    if (now.count !== facesNumber() || !sceneParts()[now.part]?.places[now.place]) {
        st.sceneFlat = null;
        return null;
    }
    if (now.edit !== editNumber()) {
        now.edit = editNumber();
        takeFlat(now);
    }
    return now;
}

/** Choose a flat tile, which is then also the one that is placed next; or none. */
export function chooseFlat(flat: Flat | null): void {
    settleScene();
    st.sceneFlat = flat && { ...flat, count: facesNumber(), edit: editNumber() };
    if (!flat) return;
    st.scenePart = flat.part;
    st.scenePlace = flat.place;
    takeFlat(flat);
}

/** Draw with a flat tile that is there: its tile, how large it is, and the sides it shows from. */
export function takeFlat({ part, faces }: Flat): void {
    const row = rowOf(part, faces[0]);
    const large = (which: number, side: number): number => {
        const ends = [0, 1, 2, 3].map((corner) => row[numberAt(corner, which)]);
        return Math.max(1, Math.round(Math.max(...ends) / side));
    };
    st.sceneFlatTile = { tile: row[0], w: large(3, tileW()), h: large(4, tileH()) };
    st.sceneFlatBoth = row[1] === 2;
}

/** Give the faces of the one chosen other numbers, as a part of the edit that goes on. */
function changeChosen(change: (row: Int32Array) => void): void {
    const now = flatChosen();
    if (!now) return;
    const rows = now.faces.map((face) => {
        const row = rowOf(now.part, face);
        change(row);
        return row;
    });
    // In place of what the edit did before: from how it was it is one change, or none
    takeBack();
    const done = now.faces.every((face, at) => {
        if (rowOf(now.part, face).join() === rows[at].join()) return true;
        return changeFaces(now.part, face, 1, rows[at]);
    });
    if (!done) {
        takeBack();
        status('A flat tile cannot be that far from its part');
    }
}

/** The middle of the foot of the one chosen, in the scene; null for none. */
export function flatPlace(): Vec | null {
    const now = flatChosen();
    if (!now) return null;
    const corners = outlinesOf(now).flat();
    const ends = (axis: number): number[] => corners.map((corner) => corner[axis]);
    const middle = (axis: number): number =>
        (Math.min(...ends(axis)) + Math.max(...ends(axis))) / 2;
    return [middle(0), Math.min(...ends(1)), middle(2)];
}

/** Move the one chosen, by the middle of its foot. */
export function moveFlat(to: Vec): void {
    const now = flatChosen();
    const was = flatPlace();
    const what = now && sceneParts()[now.part];
    const where = now && what?.places[now.place];
    if (!was || !what || !where) return;
    const [toX, toZ] = fromPlace(what, where, [to[0], to[2]]);
    const [wasX, wasZ] = fromPlace(what, where, [was[0], was[2]]);
    const by = [toX - wasX, to[1] - was[1], toZ - wasZ].map((way) => Math.round(way * STEPS));
    if (by.every((way) => way === 0)) return;
    changeChosen((row) => {
        for (let corner = 0; corner < 4; corner++) {
            by.forEach((way, axis) => (row[numberAt(corner, axis)] += way));
        }
    });
}

/** What the last turn was about: its middle is not always on a step, and four turns are none. */
let turned = { part: -1, face: -1, edit: -1, less: 0, sum: 0 };

/** Turn the one chosen a quarter to the left about its middle. */
export function turnFlat(): void {
    const now = flatChosen();
    if (!now) return;
    settleScene();
    const { part, faces } = now;
    const [face] = faces;
    if (turned.part !== part || turned.face !== face || turned.edit !== editNumber()) {
        const row = rowOf(part, face);
        const [midX, midZ] = [0, 2].map((axis) => middleSum(row, 0, axis) / 4);
        turned = {
            part,
            face,
            edit: 0,
            less: Math.round(midX - midZ),
            sum: Math.round(midX + midZ),
        };
    }
    changeChosen((one) => {
        for (let corner = 0; corner < 4; corner++) {
            const [x, z] = [one[numberAt(corner, 0)], one[numberAt(corner, 2)]];
            one[numberAt(corner, 0)] = turned.less + z;
            one[numberAt(corner, 2)] = turned.sum - x;
        }
    });
    settleScene();
    turned.edit = editNumber();
}

/** Say whether flat tiles show from behind: the one chosen, and those that are placed. */
export function showFlatBehind(both: boolean): void {
    st.sceneFlatBoth = both;
    changeChosen((row) => {
        row[1] = both ? 2 : 1;
    });
    settleScene();
}

/** Take a flat tile away, as a part of the stroke that goes on. */
export function eraseFlat({ part, faces }: Flat): void {
    // From the last on: those after one that goes have a number less
    for (const face of [...faces].reverse()) changeFaces(part, face, 1, new Int32Array(0));
}

/** Take the one chosen away. */
export function deleteFlat(): void {
    const now = flatChosen();
    if (!now) return;
    settleScene();
    eraseFlat(now);
    settleScene();
    status('Deleted the flat tile');
}

/** Give a flat tile the tile that sides are painted with, as a part of the stroke that goes on. */
export function paintFlat({ part, faces }: Flat): void {
    for (const face of faces) {
        const row = rowOf(part, face);
        if (row[0] === st.sceneTile) continue;
        row[0] = st.sceneTile;
        changeFaces(part, face, 1, row);
    }
}

// ─── Placing ─────────────────────────────────────────────────────────────────

/** How the next one is placed. */
function look(): FlatLook {
    const { w, h } = st.sceneFlatTile;
    return { kind: st.sceneFlatKind, turn: st.sceneFlatTurn, w, h };
}

/** Turn the next one: in eighths where it stands upright, and in quarters against a side. */
export function turnNextFlat(): string {
    if (st.sceneFlatKind === FLAT_EDGE) return 'It goes on the edge that the pointer is nearest to';
    const step = st.sceneFlatKind === FLAT_UPRIGHT || st.sceneFlatKind === FLAT_CROSS ? 1 : 2;
    st.sceneFlatTurn = ((st.sceneFlatTurn & ~(step - 1)) + step) & 7;
    return '';
}

/** The place of the part chosen that a press is meant for: the one it is at, or nearest to. */
function placeAt(face: Face | null, [x, y, z]: Vec): number {
    const part = partChosen();
    if (!part || part.places.length === 0) return 0;
    if (face?.part === st.scenePart) {
        if (face.flat) return face.flat.place;
        return nearestPlace(part, [face.hit.cx, face.hit.cy, face.hit.cz], placeChosen());
    }
    return nearestPlace(part, [x + 0.5, y + 0.5, z + 0.5], placeChosen());
}

/** Where a flat tile goes for a press on a pixel. A text says why it cannot be there, or is '' for nothing there. */
export function flatSpot(px: number, py: number): FlatSpot | string {
    const face = faceAt(px, py);
    const grid = gridSpot(px, py, face);
    const from = eye();
    if (grid) {
        const at = pointOn(px, py, 1, grid.plane) ?? grid.low;
        const edge = edgeBy(grid.low, at);
        const place = placeAt(null, grid.low);
        return { low: grid.low, axis: 1, to: 1, at, normal: [0, 1, 0], edge, eye: from, place };
    }
    if (!face) return '';
    const { hit } = face;
    const at: Vec = [hit.x, hit.y, hit.z];
    const normal: Vec = [hit.nx, hit.ny, hit.nz];
    let { axis, to } = axisOf(hit.side);
    let low: Vec;
    if (face.cell) low = nextTo(face, 1);
    else {
        // On another flat tile: on the side it is most like
        const sizes = normal.map(Math.abs);
        axis = sizes.indexOf(Math.max(...sizes));
        to = normal[axis] < 0 ? -1 : 1;
        low = at.map((value, way) => Math.floor(value + normal[way] * 0.01)) as Vec;
    }
    if (isAbove(low[1])) return ABOVE;
    return {
        low,
        axis,
        to,
        at,
        normal,
        edge: edgeBy(low, at),
        eye: from,
        place: placeAt(face, low),
    };
}

/** The corners the next one has at a spot, to draw lines between. */
export function nextOutlines(spot: FlatSpot): Vec[][] {
    return flatShape(spot, look());
}

/** Why no flat tile can be placed, or ''. */
export function flatTrouble(): string {
    const part = partChosen();
    if (!part) return 'Make a part first: flat tiles are in one too';
    if (part.hidden) return `${part.name} is hidden: its dot in PARTS shows it`;
    if (part.places.length === 0) return `${part.name} stands nowhere yet`;
    const { tile, w, h } = st.sceneFlatTile;
    const cells = Array.from({ length: w * h }, (_, at) => {
        return tile - 1 + (at % w) + Math.floor(at / w) * sheetCols();
    });
    // Nobody would find it again
    return cells.every(isEmptySprite)
        ? `Tile ${tile - 1} is empty: choose one on the sheet that is drawn`
        : '';
}

/** The numbers of a face in the part chosen, by its corners in the scene. */
function rowFor(part: DevScenePart, place: DevScenePlace, corners: Corners): Int32Array {
    const { tile, w, h } = st.sceneFlatTile;
    const [u, v] = [w * tileW(), h * tileH()];
    const picture = [
        [0, 0],
        [u, 0],
        [u, v],
        [0, v],
    ];
    const row = [tile, st.sceneFlatBoth ? 2 : 1];
    corners.forEach(([x, y, z], corner) => {
        const [partX, partZ] = fromPlace(part, place, [x, z]);
        const at = [partX, y - place[1], partZ].map((value) => Math.round(value * STEPS));
        row.push(...at, ...picture[corner]);
    });
    return Int32Array.from(row);
}

/** The face of a part that has the same four corners, whichever is its first; -1 for none. */
function sameCorners(part: number, row: Int32Array): number {
    const faces = facesOf(part);
    const sums = [0, 1, 2].map((axis) => middleSum(row, 0, axis));
    const has = (from: number, corner: number): boolean =>
        [0, 1, 2, 3].some((other) =>
            [0, 1, 2].every(
                (axis) => faces[from + numberAt(other, axis)] === row[numberAt(corner, axis)],
            ),
        );
    for (let at = 0; at < faces.length; at += NUMBERS) {
        if (sums.some((sum, axis) => middleSum(faces, at, axis) !== sum)) continue;
        if ([0, 1, 2, 3].every((corner) => has(at, corner))) return at / NUMBERS;
    }
    return -1;
}

/**
 * Place a flat tile, as a part of the stroke that goes on, a number of cells from where that
 * began: as a row of them fits together. One that is there already gets the picture.
 */
export function placeFlat(spot: FlatSpot, off: Vec): void {
    const how = look();
    const steps = flatSteps(spot, how);
    if (off.some((by, axis) => by % steps[axis] !== 0)) return;
    if (slants(spot) && off.some((by) => by !== 0)) return;
    const part = partChosen();
    const place = part?.places[spot.place];
    if (!part || !place) return;
    const add = (at: Vec): Vec => at.map((value, axis) => value + off[axis]) as Vec;
    const there = { ...spot, low: add(spot.low), at: add(spot.at) };
    const more: number[] = [];
    for (const corners of flatShape(there, how)) {
        const row = rowFor(part, place, corners);
        const same = sameCorners(st.scenePart, row);
        if (same < 0) more.push(...row);
        else if (rowOf(st.scenePart, same).join() !== row.join()) {
            changeFaces(st.scenePart, same, 1, row);
        }
    }
    if (more.length === 0) return;
    // Both of two that cross, or none
    const count = facesOf(st.scenePart).length / NUMBERS;
    if (!changeFaces(st.scenePart, count, 0, Int32Array.from(more))) {
        status(`A flat tile cannot be there: it is too far from ${part.name}, or one too many`);
    }
}

/** Pixels round the pointer that are as good as the one it is on: leaves and bars are thin. */
const ROUND = [
    [0, 0],
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
];

/** The flat tile the Flat tool means by a pixel, and the point of it there. */
export interface FlatHit {
    flat: Flat;
    at: Vec;
}

/** Whether the grid lies over a flat tile at a pixel, and that stands on a lower level. */
function belowGrid(px: number, py: number, face: Face, flat: Flat): boolean {
    const grid = gridSpot(px, py, face);
    if (!grid) return false;
    const foot = Math.min(...outlinesOf(flat).flatMap((corners) => corners.map((at) => at[1])));
    // Water that was lowered a little is still of the level
    return foot < grid.plane - 0.5;
}

/**
 * The flat tile that is there for a press on a pixel: one that shows there, or else the one that
 * stands already where the press would place another. One on a level below the grid is so only
 * `through` that, as blocks are.
 */
export function flatUnder(px: number, py: number, through = false): FlatHit | null {
    for (const [dx, dy] of ROUND) {
        const face = faceAt(px + dx, py + dy);
        const flat = flatAt(face);
        if (!face || !flat || (!through && belowGrid(px + dx, py + dy, face, flat))) continue;
        return { flat, at: [face.hit.x, face.hit.y, face.hit.z] };
    }
    const part = partChosen();
    const spot = part?.hidden ? '' : flatSpot(px, py);
    if (!part || typeof spot === 'string') return null;
    const place = part.places[spot.place];
    if (!place) return null;
    const [corners] = flatShape(spot, look());
    const face = sameCorners(st.scenePart, rowFor(part, place, corners));
    if (face < 0) return null;
    return { flat: flatOf({ part: st.scenePart, place: spot.place, face }), at: spot.at };
}

/** Take a flat tile under a pixel, to move it by a drag. */
export function grabFlat({ flat, at }: FlatHit, px: number, py: number, up: boolean): void {
    chooseFlat(flat);
    const was = flatPlace();
    if (was) beginMove([px, py], at, was, DRAG_STEP, up, moveFlat);
}
