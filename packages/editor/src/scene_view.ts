// ─── The view of the scene ───────────────────────────────────────────────────
//
// The camera goes round a point of the scene: it is turned about it, moved with
// it, and goes nearer to it. Each scene keeps its own while the editor runs.
// The engine draws the scene and says what is under the pointer, as it does for
// a game; the grid and the outlines are lines in the scene, hidden by what is
// in front of them.

import { FG, GRIDC } from './config.js';
import { clamp } from './helpers.js';
import { gameShades } from './game_shades.js';
import { beginContent, endContent } from './layout.js';
import { ALL_FLAGS, flagInks } from './map_flags.js';
import { TOOL_FLAT, TOOL_OBJECT, TOOL_PART, TOOL_SELECT, blockSize } from './scene_blocks.js';
import { sceneFile } from './scene_files.js';
import { sceneShell } from './scene_layout.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** A point of the scene, or a way in it: x, y, z. */
export type Vec = [number, number, number];

/** The camera: the point it goes round, how it is turned, and how far it is from that. */
export interface Camera {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    dist: number;
}

/** How near the picture is: as `zoom` of scene.look. */
const ZOOM = 1.2;

/** ...and from the eyes of somebody who walks in it: more of it is seen at once. */
export const WALK_ZOOM = 1;

/** How high the eyes of somebody are, in parts of how tall they are. */
const EYES = 0.9;

/** The furthest the camera is from somebody who has walked. */
const BEHIND_DIST = 12;

/** How much of the view a scene that is fitted takes, across or up. */
const FILLED = 0.9;

/** How a scene is seen first: from the front, a little to the right, and from above. */
const FIRST_YAW = 0.5;
const FIRST_PITCH = -0.6;

/** The steepest the camera looks down and up. */
const MOST_DOWN = -1.55;
const MOST_UP = 1.3;

const MIN_DIST = 1.5;
const MAX_DIST = 250;

/** Radians a pixel of a drag turns the camera. */
const TURN_PER_PX = 0.008;

/** The levels of light in the view, and how strong the last is: lamps are brighter than paint. */
const LIGHT_LEVELS = 16;
const LIGHT_BRIGHT = 1.4;

/** What is behind the scene, as near to this as the project's palette has. */
const BEHIND = [44, 50, 66];

const cameras = new Map<string, Camera>();

/** The parts of the scene shown, read once a frame. */
let partsAt = -1;
let partsRead: DevScenePart[] = [];

export function sceneParts(): DevScenePart[] {
    if (partsAt !== sys.frame()) {
        partsAt = sys.frame();
        partsRead = dev.sceneParts();
    }
    return partsRead;
}

/** The parts are not as they were read this frame. */
export function partsChanged(): void {
    partsAt = -1;
}

/** The part chosen; null in a scene that has none. */
export function partChosen(): DevScenePart | null {
    const parts = sceneParts();
    st.scenePart = clamp(st.scenePart, 0, Math.max(0, parts.length - 1));
    return parts[st.scenePart] ?? null;
}

/** A box in the scene, by its sides. */
type Box = Pick<DevScenePart, 'left' | 'right' | 'bottom' | 'top' | 'back' | 'front'>;

/** The box round all the parts that show; null when none does. */
function wholeBox(): Box | null {
    const parts = sceneParts().filter((part) => !part.hidden);
    if (parts.length === 0) return null;
    return {
        left: Math.min(...parts.map((part) => part.left)),
        right: Math.max(...parts.map((part) => part.right)),
        bottom: Math.min(...parts.map((part) => part.bottom)),
        top: Math.max(...parts.map((part) => part.top)),
        back: Math.min(...parts.map((part) => part.back)),
        front: Math.max(...parts.map((part) => part.front)),
    };
}

/** Whether what the tool works on goes anywhere in the scene, and not only in the cells of a part. */
function movesThings(): boolean {
    return [TOOL_PART, TOOL_OBJECT, TOOL_FLAT].includes(st.sceneTool);
}

/**
 * The box the grid lies in: that of the part chosen, as blocks go only inside that. What a tool
 * moves about the scene goes everywhere in it. null for no grid.
 */
export function gridBox(): Box | null {
    if (movesThings()) return wholeBox();
    const part = partChosen();
    return part?.hidden ? null : part;
}

/**
 * The levels the grid may lie at, the lowest and the highest; null for no grid. While what is above
 * is hidden they are those of the whole scene: another part chosen hides and shows nothing.
 */
export function levelRange(): [number, number] | null {
    const box = st.sceneCut ? wholeBox() : gridBox();
    if (!box) return null;
    const low = Math.floor(box.bottom);
    return [low, Math.max(low, Math.ceil(box.top) - 1)];
}

/** The height of the grid. */
export function gridLevel(): number {
    const range = levelRange();
    return range ? clamp(st.sceneLevel, ...range) : 0;
}

/** The height that the scene is hidden from, or null: at the highest level it all shows. */
function cutHeight(): number | null {
    const range = st.sceneCut && !st.sceneWalker ? levelRange() : null;
    const level = gridLevel();
    return range && level < range[1] ? level + 1 : null;
}

/** Whether what stands at a height is hidden, as it is above the level. */
export function isAbove(y: number): boolean {
    const cut = cutHeight();
    return cut !== null && y >= cut;
}

/** Why nothing is placed there. */
export const ABOVE = 'That is above the level, and hidden: PageUp goes up to it';

/** Have what stands at a height show. */
export function levelTo(y: number): void {
    if (isAbove(y)) st.sceneLevel = Math.floor(y);
}

/** The camera that shows every part, turned as `like` is. */
function fitted(like: { yaw: number; pitch: number }): Camera {
    const { view } = sceneShell();
    const all = wholeBox() ?? { left: 0, right: 8, bottom: 0, top: 4, back: 0, front: 8 };
    const low = [all.left, all.bottom, all.back];
    const high = [all.right, all.top, all.front];
    const cam: Camera = {
        x: (low[0] + high[0]) / 2,
        y: (low[1] + high[1]) / 2,
        z: (low[2] + high[2]) / 2,
        yaw: like.yaw,
        pitch: like.pitch,
        dist: 0,
    };
    // As far as the corner needs that would be nearest to the edge of the view, or past it
    const { ahead, right, up } = ways(cam);
    const half = [(high[0] - low[0]) / 2, (high[1] - low[1]) / 2, (high[2] - low[2]) / 2];
    const wide = view.w > 0 ? view.h / view.w : 1;
    for (let corner = 0; corner < 8; corner++) {
        const off = half.map((side, axis) => ((corner >> axis) & 1 ? side : -side));
        const along = (way: Vec): number => way[0] * off[0] + way[1] * off[1] + way[2] * off[2];
        const aside = Math.max(Math.abs(along(right)) * wide, Math.abs(along(up)));
        cam.dist = Math.max(cam.dist, (aside * 2 * ZOOM) / FILLED - along(ahead));
    }
    cam.dist = clamp(cam.dist, MIN_DIST, MAX_DIST);
    return cam;
}

/** The camera of the scene shown. */
export function camera(): Camera {
    const file = sceneFile();
    let cam = cameras.get(file);
    if (!cam) {
        cam = fitted({ yaw: FIRST_YAW, pitch: FIRST_PITCH });
        cameras.set(file, cam);
    }
    return cam;
}

/** Forget where the camera was in a scene's file: that is gone. */
export function forgetCamera(path: string): void {
    cameras.delete(path);
}

/** Show all of the scene, from the side it is seen from now. */
export function fitScene(): void {
    cameras.set(sceneFile(), fitted(camera()));
}

/** Put the camera back to how a scene is seen first. */
export function resetCamera(): void {
    cameras.set(sceneFile(), fitted({ yaw: FIRST_YAW, pitch: FIRST_PITCH }));
}

/** Which way the camera looks, and what is right and up in its picture. */
function ways(cam: Camera): { ahead: Vec; right: Vec; up: Vec } {
    const sinYaw = Math.sin(cam.yaw);
    const cosYaw = Math.cos(cam.yaw);
    const sinPitch = Math.sin(cam.pitch);
    const cosPitch = Math.cos(cam.pitch);
    return {
        ahead: [-sinYaw * cosPitch, sinPitch, -cosYaw * cosPitch],
        right: [cosYaw, 0, -sinYaw],
        up: [sinYaw * sinPitch, cosPitch, cosYaw * sinPitch],
    };
}

/** Where the camera is: the eyes of who walks through the scene, or else that of `cam`. */
function eyeOf(cam: Camera): Vec {
    const who = st.sceneWalker;
    if (who) return [who.at[0], who.shown + st.walkTall * EYES, who.at[2]];
    const { ahead } = ways(cam);
    return [cam.x - ahead[0] * cam.dist, cam.y - ahead[1] * cam.dist, cam.z - ahead[2] * cam.dist];
}

/** Where the scene is seen from. */
export function eye(): Vec {
    return eyeOf(camera());
}

/** Turn the camera about its point, by pixels of a drag. */
export function turnCamera(dx: number, dy: number): void {
    const cam = camera();
    cam.yaw = (cam.yaw - dx * TURN_PER_PX) % (2 * Math.PI);
    cam.pitch = clamp(cam.pitch - dy * TURN_PER_PX, MOST_DOWN, MOST_UP);
}

/** Move the camera and its point with the picture, by pixels of a drag. */
export function panCamera(dx: number, dy: number): void {
    const cam = camera();
    const { view } = sceneShell();
    const { right, up } = ways(cam);
    const scale = cam.dist / (ZOOM * Math.max(1, view.h));
    moveTo(cam, [
        cam.x + (up[0] * dy - right[0] * dx) * scale,
        cam.y + (up[1] * dy - right[1] * dx) * scale,
        cam.z + (up[2] * dy - right[2] * dx) * scale,
    ]);
}

/** Move over the ground, by parts of what the view shows: to the right, and ahead. */
export function glideCamera(right: number, ahead: number): void {
    const cam = camera();
    const by = cam.dist * 0.02;
    const sinYaw = Math.sin(cam.yaw);
    const cosYaw = Math.cos(cam.yaw);
    moveTo(cam, [
        cam.x + (cosYaw * right - sinYaw * ahead) * by,
        cam.y,
        cam.z + (-sinYaw * right - cosYaw * ahead) * by,
    ]);
}

/** Put the camera's point somewhere, not far past the largest scene. */
function moveTo(cam: Camera, [x, y, z]: Vec): void {
    cam.x = clamp(x, -32, 96);
    cam.y = clamp(y, -32, 64);
    cam.z = clamp(z, -32, 96);
}

/** Have a point in the middle of the view, from the side it is seen from now. */
export function lookTo(at: Vec): void {
    moveTo(camera(), at);
}

/** Have a point in the middle of the view, seen from behind somebody who looks that way, and near. */
export function goBehind(at: Vec, yaw: number): void {
    const cam = camera();
    moveTo(cam, at);
    cam.yaw = yaw;
    cam.dist = Math.min(cam.dist, BEHIND_DIST);
}

/** How far a point is from the camera. */
export function distanceTo(at: Vec): number {
    const eye = eyeOf(camera());
    return Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
}

/** The axis over the ground that the camera looks along most, 0 or 2. */
export function lookAxis(): number {
    const { yaw } = camera();
    return Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)) ? 0 : 2;
}

/** Go nearer, or further with steps below 0. */
export function zoomCamera(steps: number): void {
    const cam = camera();
    cam.dist = clamp(cam.dist * Math.pow(0.88, steps), MIN_DIST, MAX_DIST);
}

/** Have the engine look from the camera, in the middle of the view. */
export function aimCamera(): void {
    const cam = camera();
    const { view } = sceneShell();
    const [x, y, z] = eyeOf(cam);
    const who = st.sceneWalker;
    if (who) scene.look(x, y, z, who.yaw, who.pitch, WALK_ZOOM);
    else scene.look(x, y, z, cam.yaw, cam.pitch, ZOOM);
    dev.sceneView(view.x, view.y, view.w, view.h);
    dev.sceneCut(cutHeight());
}

// ─── What is under the pointer ───────────────────────────────────────────────

/** A face under a pixel, of a block or a loose one. */
export interface Face {
    hit: DithrSceneHit;
    /** The part it is of, by its number. */
    part: number;
    /** The cell of its block; null for a loose face. */
    cell: DevSceneCell | null;
    /** Which loose face it is; null for one of a block. */
    flat: DevSceneFace | null;
    /** The lowest corner of the block, and its side: 1, or a half. */
    low: Vec;
    size: number;
}

/** Points of a cell, by its middle: one in each of its half-size cubes. */
export function pointsOf([x, y, z]: Vec): Vec[] {
    const sides = [-0.25, 0.25];
    return sides.flatMap((dy) =>
        sides.flatMap((dz) => sides.map((dx): Vec => [x + dx, y + dy, z + dz])),
    );
}

/** The axis that a side is at the end of, 0 to 2, and which end: 1 or -1. */
export function axisOf(side: number): { axis: number; to: number } {
    if (side === scene.RIGHT) return { axis: 0, to: 1 };
    if (side === scene.LEFT) return { axis: 0, to: -1 };
    if (side === scene.TOP) return { axis: 1, to: 1 };
    if (side === scene.BOTTOM) return { axis: 1, to: -1 };
    if (side === scene.FRONT) return { axis: 2, to: 1 };
    return { axis: 2, to: -1 };
}

/** The face under a pixel, or null. Call after aimCamera. */
export function faceAt(px: number, py: number): Face | null {
    const hit = scene.pick(px, py);
    if (!hit) return null;
    const part = sceneParts().findIndex((one) => one.name === hit.part);
    const loose = hit.side < 0;
    const cell = loose ? null : dev.sceneCell(hit.cx, hit.cy, hit.cz, part);
    const size = cell && cell.half >= 0 ? 0.5 : 1;
    const low = [hit.cx, hit.cy, hit.cz].map((at) => Math.floor(at / size) * size) as Vec;
    return { hit, part, cell, flat: loose ? dev.sceneFaceAt(px, py) : null, low, size };
}

/** How far along the way a pixel looks it meets a flat place: where `axis` is `value`; null if it does not. */
function alongTo(px: number, py: number, axis: number, value: number): number | null {
    const way = dev.sceneWay(px, py);
    if (!way || Math.abs(way[axis]) < 1e-6) return null;
    const along = (value - eyeOf(camera())[axis]) / way[axis];
    return along > 0 ? along : null;
}

/** Where the way a pixel looks meets a flat place, or null. */
export function pointOn(px: number, py: number, axis: number, value: number): Vec | null {
    const along = alongTo(px, py, axis, value);
    const way = dev.sceneWay(px, py);
    if (along === null || !way) return null;
    const eye = eyeOf(camera());
    const at = eye.map((from, idx) => from + way[idx] * along) as Vec;
    at[axis] = value;
    return at;
}

/** Where a block goes: the cell, the axis it stands on, and where the face is that it stands on. */
export interface Spot {
    low: Vec;
    /** How large it is: 1, or a half. */
    size: number;
    axis: number;
    plane: number;
    part: number;
    /** It is on the grid, and not at a block. */
    onGrid: boolean;
}

/** Whether a cell of the scene, or a half-size one, is in a part's box, by its lowest corner. */
function reaches(part: number, low: Vec, size: number): boolean {
    const half = size / 2;
    return dev.sceneCell(low[0] + half, low[1] + half, low[2] + half, part) !== null;
}

/** Where the grid is under a pixel, if that is nearer than `face`: a place to stand a block on. */
export function gridSpot(px: number, py: number, face: Face | null): Spot | null {
    const box = gridBox();
    if (!st.sceneGrid || !box) return null;
    const level = gridLevel();
    // From below it is a ceiling, and nothing stands on that
    if (eyeOf(camera())[1] <= level) return null;
    const at = pointOn(px, py, 1, level);
    if (!at) return null;
    const size = blockSize();
    const low: Vec = [Math.floor(at[0] / size) * size, level, Math.floor(at[2] / size) * size];
    if (at[0] < box.left || at[0] >= box.right) return null;
    if (at[2] < box.back || at[2] >= box.front) return null;
    // A part is not all of its box: it may stand in several places, and have loose faces past its cells
    if (!movesThings() && !reaches(st.scenePart, low, size)) return null;
    if (face) {
        // On the ground itself the face is the one meant, but to select cells over another part's
        const over = st.sceneTool === TOOL_SELECT && face.part !== st.scenePart;
        if (distanceTo(at) > face.hit.dist + (over ? 0.01 : -0.01)) return null;
    }
    return { low, size, axis: 1, plane: level, part: st.scenePart, onGrid: true };
}

/** The place for something of a size next to a side of a block: a half-size one is where it is pressed. */
export function nextTo({ hit, low, size }: Face, want: number): Vec {
    const { axis, to } = axisOf(hit.side);
    if (want === 1) {
        const at = low.map(Math.floor) as Vec;
        at[axis] += to;
        return at;
    }
    return [hit.x, hit.y, hit.z].map((value, way) => {
        if (way === axis) return to > 0 ? low[way] + size : low[way] - want;
        return clamp(Math.floor(value / want) * want, low[way], low[way] + size - want);
    }) as Vec;
}

/**
 * Where a block goes for a press on a pixel: on the grid, or next to the side of
 * the block there, in its part or, past its edge, in another that reaches
 * there. A text says why there is no such place, or is '' for nothing there.
 */
export function spotAt(px: number, py: number): Spot | string {
    const face = faceAt(px, py);
    const onGrid = gridSpot(px, py, face);
    if (onGrid) return onGrid;
    if (!face) return '';
    if (!face.cell) return 'A flat tile: no block stands on it';
    const { axis } = axisOf(face.hit.side);
    const size = blockSize();
    const low = nextTo(face, size);
    const plane = [face.hit.x, face.hit.y, face.hit.z][axis];
    const spot = { low, size, axis, plane, part: face.part, onGrid: false };
    if (reaches(face.part, low, size)) return spot;
    const other = sceneParts().findIndex((part, at) => !part.hidden && reaches(at, low, size));
    if (other >= 0) return { ...spot, part: other };
    return `Past the edge of ${face.hit.part}: SIZE makes it larger`;
}

/** The cell a press on a pixel selects: that of the block there, or the one on the grid. null for nothing there. */
export function cellAt(px: number, py: number): Spot | null {
    const face = faceAt(px, py);
    const onGrid = gridSpot(px, py, face);
    if (onGrid || !face?.cell) return onGrid;
    const { axis } = axisOf(face.hit.side);
    const plane = [face.hit.x, face.hit.y, face.hit.z][axis];
    const low = face.low.map(Math.floor) as Vec;
    return { low, size: 1, axis, plane, part: face.part, onGrid: false };
}

/**
 * Where something stands for a press on a pixel, by the lowest corner of its
 * cell: on the grid, or on or next to what is there. Unlike a block it may be past
 * the edge of every part. A text says why it cannot be there, or is '' for nothing there.
 */
export function standAt(px: number, py: number): Vec | string {
    const face = faceAt(px, py);
    const onGrid = gridSpot(px, py, face);
    if (onGrid) return onGrid.low;
    if (!face) return '';
    const { x, y, z } = face.hit;
    const low = face.cell ? nextTo(face, 1) : ([x, y, z].map(Math.floor) as Vec);
    return isAbove(low[1]) ? ABOVE : low;
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

let shadesFor = '';
let behind = 0;

/** Have light in the project's palette, the game's own once it has run, and a color behind the scene. */
function setShades(): void {
    const colors = dev.palette();
    const own = gameShades(colors);
    const key = `${st.sceneLight}:${own?.taken}:${colors.join()}`;
    if (key === shadesFor) return;
    shadesFor = key;
    if (!st.sceneLight) gfx.shades();
    else if (own) gfx.shades(own.table, own.levels, own.tints, own.dither);
    else gfx.makeShades([0xffffff], LIGHT_LEVELS, LIGHT_BRIGHT);
    let best = Infinity;
    colors.forEach((color, idx) => {
        const off =
            Math.pow(((color >> 16) & 255) - BEHIND[0], 2) +
            Math.pow(((color >> 8) & 255) - BEHIND[1], 2) +
            Math.pow((color & 255) - BEHIND[2], 2);
        if (off >= best) return;
        best = off;
        behind = idx;
    });
}

/** The corners of a box, each with a 1 for a far side: 1 is x, 2 is y, 4 is z. */
const EDGES = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
];

/** Draw the edges of a box. */
export function drawBox(low: Vec, high: Vec, col: number): void {
    const corner = (at: number): Vec => [
        (at & 1 ? high : low)[0],
        (at & 2 ? high : low)[1],
        (at & 4 ? high : low)[2],
    ];
    for (const [from, to] of EDGES) dev.sceneLine(...corner(from), ...corner(to), col);
}

/** Draw lines round some corners. */
export function drawOutline(corners: readonly Vec[], col: number): void {
    corners.forEach((from, idx) => {
        dev.sceneLine(...from, ...corners[(idx + 1) % corners.length], col);
    });
}

/** Draw the four edges of a side of a block. */
function drawSide({ low, size, hit }: Face, col: number): void {
    const { axis, to } = axisOf(hit.side);
    const one = (axis + 1) % 3;
    const two = (axis + 2) % 3;
    const at = [...low] as Vec;
    if (to > 0) at[axis] += size;
    const corner = (across: number, along: number): Vec => {
        const out = [...at] as Vec;
        out[one] += across * size;
        out[two] += along * size;
        return out;
    };
    drawOutline([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], col);
}

/** Draw the grid at its level, and the edges of its box. */
function drawGrid(): void {
    const box = gridBox();
    if (!box) return;
    const { bottom, top } = box;
    const [left, back] = [Math.floor(box.left), Math.floor(box.back)];
    const [right, front] = [Math.ceil(box.right), Math.ceil(box.front)];
    const level = gridLevel();
    drawBox([left, bottom, back], [right, top, front], kit.theme.edge);
    // The level is one of the whole scene while what is above is hidden
    if (level < Math.floor(bottom) || level >= Math.ceil(top)) return;
    for (let x = left; x <= right; x++) dev.sceneLine(x, level, back, x, level, front, GRIDC);
    for (let z = back; z <= front; z++) dev.sceneLine(left, level, z, right, level, z, GRIDC);
    const around: Vec[] = [
        [left, level, back],
        [right, level, back],
        [right, level, front],
        [left, level, front],
    ];
    drawOutline(around, kit.theme.textDim);
}

/** What the pointer is on, for the tools: where a block goes, or a face. */
export interface Pointed {
    spot: Spot | null;
    face: Face | null;
    /** What a press does is to take it away. */
    takes: boolean;
    /** The outlines of a flat tile: of the one it is on, or of one to come. */
    outlines?: Vec[][];
}

/**
 * Draw the scene, the grid over it, and round what the pointer is on. `marks` draws what else
 * a tool shows there.
 */
export function drawSceneView(view: DithrRect, pointed: Pointed, marks?: () => void): void {
    aimCamera();
    dev.layer('content');
    setShades();
    dev.layer('ui');
    beginContent(view, behind);
    scene.draw();
    endContent();

    gfx.clip(view.x, view.y, view.w, view.h);
    if (st.sceneFlags) dev.sceneMarks(st.mapFlagMask & ALL_FLAGS, flagInks());
    if (st.sceneGrid && !st.sceneWalker) drawGrid();
    const { spot, face, takes, outlines } = pointed;
    if (outlines) {
        for (const corners of outlines) drawOutline(corners, takes ? kit.theme.error : FG);
    } else if (spot) {
        const [x, y, z] = spot.low;
        const { size } = spot;
        drawBox(spot.low, [x + size, y + size, z + size], FG);
    } else if (face) {
        const [x, y, z] = face.low;
        const { size } = face;
        if (takes) drawBox(face.low, [x + size, y + size, z + size], kit.theme.error);
        else if (face.cell) drawSide(face, FG);
    }
    marks?.();
    gfx.clip();
}
