// ─── The view of the scene ───────────────────────────────────────────────────
//
// The camera goes round a point of the scene: it is turned about it, moved with
// it, and goes nearer to it. Each scene keeps its own while the editor runs.
// The engine draws the scene and says what is under the pointer, as it does for
// a game; the grid and the outlines are lines in the scene, hidden by what is
// in front of them.

import { FG, GRIDC } from './config.js';
import { clamp } from './helpers.js';
import { beginContent, endContent } from './layout.js';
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

/** The height of the grid, within the part chosen. */
export function gridLevel(): number {
    const part = partChosen();
    if (!part) return 0;
    return clamp(st.sceneLevel, part.bottom, Math.max(part.bottom, part.top - 1));
}

/** The camera that shows every part, turned as `like` is. */
function fitted(like: { yaw: number; pitch: number }): Camera {
    const { view } = sceneShell();
    const parts = sceneParts().filter((part) => !part.hidden);
    const edge = (least: boolean, of: (part: DevScenePart) => number, none: number): number =>
        parts.length === 0 ? none : (least ? Math.min : Math.max)(...parts.map(of));
    const low = [
        edge(true, (part) => part.left, 0),
        edge(true, (part) => part.bottom, 0),
        edge(true, (part) => part.back, 0),
    ];
    const high = [
        edge(false, (part) => part.right, 8),
        edge(false, (part) => part.top, 4),
        edge(false, (part) => part.front, 8),
    ];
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

/** Where the camera is. */
function eyeOf(cam: Camera): Vec {
    const { ahead } = ways(cam);
    return [cam.x - ahead[0] * cam.dist, cam.y - ahead[1] * cam.dist, cam.z - ahead[2] * cam.dist];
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
    scene.look(x, y, z, cam.yaw, cam.pitch, ZOOM);
    dev.sceneView(view.x, view.y, view.w, view.h);
}

// ─── What is under the pointer ───────────────────────────────────────────────

/** A face under a pixel, of a block or a loose one. */
export interface Face {
    hit: DithrSceneHit;
    /** The part it is of, by its number. */
    part: number;
    /** The cell of its block; null for a loose face. */
    cell: DevSceneCell | null;
    /** The lowest corner of the block, and its side: 1, or a half. */
    low: Vec;
    size: number;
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
    return { hit, part, cell, low, size };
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
    axis: number;
    plane: number;
    part: number;
}

/** Whether a cell of the scene is in a part's box, by its lowest corner. */
function reaches(part: number, low: Vec): boolean {
    return dev.sceneCell(low[0] + 0.5, low[1] + 0.5, low[2] + 0.5, part) !== null;
}

/** Where the grid is under a pixel, if that is nearer than `face`: a place to stand a block on. */
function gridSpot(px: number, py: number, face: Face | null): Spot | null {
    const part = partChosen();
    if (!st.sceneGrid || !part || part.hidden) return null;
    const level = gridLevel();
    // From below it is a ceiling, and nothing stands on that
    if (eyeOf(camera())[1] <= level) return null;
    const at = pointOn(px, py, 1, level);
    if (!at) return null;
    const low: Vec = [Math.floor(at[0]), level, Math.floor(at[2])];
    if (!reaches(st.scenePart, low)) return null;
    if (face) {
        const eye = eyeOf(camera());
        const far = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
        // On the ground itself the face is the one meant
        if (far > face.hit.dist - 0.01) return null;
    }
    return { low, axis: 1, plane: level, part: st.scenePart };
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
    if (!face.cell) return 'A loose face: nothing stands on it';
    const { axis, to } = axisOf(face.hit.side);
    const low = face.low.map(Math.floor) as Vec;
    const plane = [face.hit.x, face.hit.y, face.hit.z][axis];
    low[axis] += to;
    if (reaches(face.part, low)) return { low, axis, plane, part: face.part };
    const other = sceneParts().findIndex((part, at) => !part.hidden && reaches(at, low));
    if (other >= 0) return { low, axis, plane, part: other };
    return `Past the edge of ${face.hit.part}: SIZE makes it larger`;
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

let shadesFor = '';
let behind = 0;

/** Have the light in the project's palette, and a color behind the scene. */
function setShades(): void {
    const colors = dev.palette();
    const key = `${st.sceneLight}:${colors.join()}`;
    if (key === shadesFor) return;
    shadesFor = key;
    if (st.sceneLight) gfx.makeShades([0xffffff], LIGHT_LEVELS, LIGHT_BRIGHT);
    else gfx.shades();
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
function drawBox(low: Vec, high: Vec, col: number): void {
    const corner = (at: number): Vec => [
        (at & 1 ? high : low)[0],
        (at & 2 ? high : low)[1],
        (at & 4 ? high : low)[2],
    ];
    for (const [from, to] of EDGES) dev.sceneLine(...corner(from), ...corner(to), col);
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
    const corners = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    corners.forEach((from, idx) => dev.sceneLine(...from, ...corners[(idx + 1) % 4], col));
}

/** Draw the grid at its level, as far as the part chosen goes, and the edges of that part's box. */
function drawGrid(): void {
    const part = partChosen();
    if (!part) return;
    const { left, right, back, front, bottom, top } = part;
    const level = gridLevel();
    for (let x = left; x <= right; x++) dev.sceneLine(x, level, back, x, level, front, GRIDC);
    for (let z = back; z <= front; z++) dev.sceneLine(left, level, z, right, level, z, GRIDC);
    drawBox([left, bottom, back], [right, top, front], kit.theme.edge);
    const around: Vec[] = [
        [left, level, back],
        [right, level, back],
        [right, level, front],
        [left, level, front],
    ];
    around.forEach((from, idx) => {
        dev.sceneLine(...from, ...around[(idx + 1) % 4], kit.theme.textDim);
    });
}

/** What the pointer is on, for the tools: where a block goes, or a face. */
export interface Pointed {
    spot: Spot | null;
    face: Face | null;
    /** What a press does is to take it away. */
    takes: boolean;
}

/** Draw the scene, the grid over it, and round what the pointer is on. */
export function drawSceneView(view: DithrRect, pointed: Pointed): void {
    aimCamera();
    dev.layer('content');
    setShades();
    dev.layer('ui');
    beginContent(view, behind);
    scene.draw();
    endContent();

    gfx.clip(view.x, view.y, view.w, view.h);
    if (st.sceneGrid) drawGrid();
    const { spot, face, takes } = pointed;
    if (spot) {
        const [x, y, z] = spot.low;
        drawBox(spot.low, [x + 1, y + 1, z + 1], FG);
    } else if (face) {
        const [x, y, z] = face.low;
        const { size } = face;
        if (takes) drawBox(face.low, [x + size, y + size, z + size], kit.theme.error);
        else if (face.cell) drawSide(face, FG);
    }
    gfx.clip();
}
