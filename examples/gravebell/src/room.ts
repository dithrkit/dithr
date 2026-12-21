// The room camera. The view holds still on one room, a screen of the map, and slides to
// the next when the apprentice walks off an edge. The engine keeps a map's room size and
// the editor draws its guides; what a room does is all here.

import { TILE } from './sprites';
import { world } from './world';

/** Seconds a slide to the next room takes. */
const SLIDE_TIME = 0.45;
/** How far the apprentice is carried into the new room during a slide, in pixels. */
export const SLIDE_STEP = 6;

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

/** A room's size in pixels. */
export function roomPixelW(): number {
    return world.roomW * TILE;
}
export function roomPixelH(): number {
    return world.roomH * TILE;
}

/** Show the room that holds a pixel of the map, at once. */
export function showRoomAt(px: number, py: number): void {
    view.rx = math.flr(px / roomPixelW());
    view.ry = math.flr(py / roomPixelH());
    view.x = view.rx * roomPixelW();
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
    return way;
}

/** Move a slide on. Returns how much of it this frame covered, from 0 to 1. */
export function updateView(dt: number): number {
    if (view.slide >= 1) return 0;
    const before = view.slide;
    view.slide = Math.min(1, view.slide + dt / SLIDE_TIME);

    // Ease in and out
    const t = view.slide * view.slide * (3 - 2 * view.slide);
    view.x = view.fromX + (view.rx * roomPixelW() - view.fromX) * t;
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
