// The room camera. The view holds still on one room, a screen of the map, and slides to
// the next when the apprentice walks off an edge. Where the screen is less wide than a room, on
// a phone held upright, it follows the apprentice across the room, and leans toward its creature. The engine keeps a map's room size and
// the editor draws its guides; what a room does is all here.

import { stage } from './screen';
import { TILE } from './sprites';
import { spriteAt, world } from './world';

/** Seconds a slide to the next room takes. */
const SLIDE_TIME = 0.45;
/** How far the apprentice is carried into the new room during a slide, in pixels. */
export const SLIDE_STEP = 9;
/** How fast the view leans: the share of the way there it goes in a second, more or less. */
const LEAN_SPEED = 4;
/** How near the edge of the screen a lean leaves the apprentice, in pixels. */
const LEAN_EDGE = 48;

/** Something of a room that the view may not show, where the screen is less wide than the room. */
export interface Sighted {
    /** Its middle, in pixels of the map. */
    x: number;
    y: number;
    /** Whether the view leans toward it. */
    leans: boolean;
    /** Whether it is striking, or about to. */
    strikes: boolean;
}

interface View {
    /** The room in view, or the one a slide is going to. */
    rx: number;
    ry: number;
    /** The top-left corner of what is shown, in pixels of the map. */
    x: number;
    y: number;
    /** From 0 to 1 while sliding, and 1 at rest. */
    slide: number;
    fromX: number;
    fromY: number;
}

export const view: View = { rx: 0, ry: 0, x: 0, y: 0, slide: 1, fromX: 0, fromY: 0 };
/** What the view follows across a room, and how far it leans from it, in pixels. */
let followed = 0;
let lean = 0;

/** A room's size in pixels. */
export function roomPixelW(): number {
    return world.roomW * TILE;
}
export function roomPixelH(): number {
    return world.roomH * TILE;
}

/** Which columns of the room in view have anything in them, and which room that was found for. */
let span = { from: 0, to: 0 };
let spanOf = '';

/** Find what of the room in view is not empty, across: a hut is less wide than its room. */
function findSpan(): void {
    const room = `${world.name} ${view.rx} ${view.ry}`;
    if (room === spanOf) return;
    spanOf = room;
    const left = view.rx * world.roomW;
    const top = view.ry * world.roomH;
    const some = (cx: number): boolean => {
        for (let cy = top; cy < top + world.roomH; cy++) {
            if (spriteAt(cx, cy, world.ground) >= 0) return true;
            if (spriteAt(cx, cy, world.props) >= 0) return true;
        }
        return false;
    };
    let from = left;
    let to = left + world.roomW;
    while (from < to && !some(from)) from++;
    while (to > from && !some(to - 1)) to--;
    span = { from: from * TILE, to: to * TILE };
}

/**
 * Where the view of a room begins, across: at its left where all of it shows. On a screen less wide
 * it is round what is followed, or round what there is in the room if that fits.
 */
function viewX(): number {
    const left = view.rx * roomPixelW();
    const most = roomPixelW() - stage.w;
    if (most <= 0) return left;
    findSpan();
    const { from, to } = span;
    const half = math.flr(stage.w / 2);
    const x =
        to - from <= stage.w
            ? math.flr((from + to) / 2) - half
            : math.clamp(math.flr(followed) + Math.round(lean) - half, from, to - stage.w);
    return math.clamp(x, left, left + most);
}

/**
 * Follow a pixel of the map, across, and lean toward another, so that both show if they can.
 * Give null to lean back. Without `dt` it is done at once.
 */
export function followAcross(px: number, toward: number | null, dt = Infinity): void {
    if (sliding()) return;
    followed = px;
    const most = Math.max(0, stage.w / 2 - LEAN_EDGE);
    const to = toward === null ? 0 : math.clamp((toward - px) / 2, -most, most);
    lean += (to - lean) * Math.min(1, dt * LEAN_SPEED);
    view.x = viewX();
}

/** Fit the view to a stage that has another size, as when a phone was turned. */
export function refitView(): void {
    if (!sliding()) view.x = viewX();
}

/** Where a pixel of the map is on the stage. */
export function onScreen(x: number, y: number): { x: number; y: number } {
    return { x: math.flr(x) - math.flr(view.x), y: math.flr(y) - math.flr(view.y) + stage.hud };
}

/** Show the room that holds a pixel of the map, at once. */
export function showRoomAt(px: number, py: number): void {
    view.rx = math.flr(px / roomPixelW());
    view.ry = math.flr(py / roomPixelH());
    followed = px;
    lean = 0;
    view.x = viewX();
    view.y = view.ry * roomPixelH();
    view.slide = 1;
}

export function sliding(): boolean {
    return view.slide < 1;
}

/**
 * Start a slide if a pixel of the map, the apprentice's middle, has left the room in view.
 * Returns the way the view goes, or null when it stays.
 */
export function leaveRoom(px: number, py: number): { dx: number; dy: number } | null {
    const rx = math.flr(px / roomPixelW());
    const ry = math.flr(py / roomPixelH());
    if (rx === view.rx && ry === view.ry) return null;

    const way = { dx: Math.sign(rx - view.rx), dy: Math.sign(ry - view.ry) };
    // One room at a time, and across rather than up or down when a corner is cut
    if (way.dx !== 0) way.dy = 0;
    view.fromX = view.x;
    view.fromY = view.y;
    view.rx += way.dx;
    view.ry += way.dy;
    view.slide = 0;
    followed = px;
    lean = 0;
    return way;
}

/** Move a slide on. Returns how much of it this frame covered, from 0 to 1. */
export function updateView(dt: number): number {
    if (view.slide >= 1) return 0;
    const before = view.slide;
    view.slide = Math.min(1, view.slide + dt / SLIDE_TIME);

    // Ease in and out
    const t = view.slide * view.slide * (3 - 2 * view.slide);
    view.x = view.fromX + (viewX() - view.fromX) * t;
    view.y = view.fromY + (view.ry * roomPixelH() - view.fromY) * t;
    return view.slide - before;
}

/** The rectangle of the room in view, in pixels of the map. */
export function roomRect(): DithrRect {
    return {
        x: view.rx * roomPixelW(),
        y: view.ry * roomPixelH(),
        w: roomPixelW(),
        h: roomPixelH(),
    };
}

/** Draw a tile layer where the view is: only the cells that show. A map without it draws nothing. */
export function drawLayer(layer: number): void {
    if (layer < 0) return;
    const cx = math.flr(view.x / TILE);
    const cy = math.flr(view.y / TILE);
    map.draw(cx, cy, cx * TILE, cy * TILE, world.roomW + 1, world.roomH + 1, layer);
}
