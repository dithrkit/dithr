// ─── The block and the tile that the 3D tab draws with ───────────────────────
//
// A block has a shape and a tile on each of its six sides. They are chosen on
// the sheet: for all sides at once, or for the top, the sides and the underside
// one by one. A tile is numbered as in the scene's file, one more than its
// sprite, and 0 is none.

import { st } from './state.js';

export const TOOL_BLOCK = 0;
export const TOOL_TILE = 1;
export const TOOL_ERASE = 2;
export const TOOL_PART = 3;
export const TOOL_OBJECT = 4;
export const TOOL_SELECT = 5;
export const TOOL_FLAT = 6;

/** The sides that a press on the sheet gives its tile to. */
export const SIDES_ALL = 0;
export const SIDES_TOP = 1;
export const SIDES_AROUND = 2;
export const SIDES_UNDER = 3;

/** The sides of a block in the order of its tiles: right, left, top, bottom, front, back. */
const TOP = 2;
const UNDER = 3;
const AROUND = [0, 1, 4, 5];

/** The kinds of shape, and the shapes of each in the order a quarter turn to the left goes through them. */
export const SHAPE_TURNS = [[0], [1, 4, 2, 3], [5, 7, 8, 6], [0]];

/** The kind that is a cube half as large: eight of them fill a cell. */
export const KIND_HALF = 3;

/** What each shape is, for the pane. */
const SHAPE_TEXT = [
    'a whole block',
    'high on its right',
    'high on its left',
    'high in front',
    'high at the back',
    'cut off at the right front',
    'cut off at the left front',
    'cut off at the right back',
    'cut off at the left back',
];

/** The kind of shape that is drawn with: its place in SHAPE_TURNS. */
export function shapeKind(): number {
    if (st.sceneHalf) return KIND_HALF;
    return Math.max(
        0,
        SHAPE_TURNS.findIndex((turns) => turns.includes(st.sceneShape)),
    );
}

/** The shape that is drawn with, in words. */
export function shapeText(): string {
    return st.sceneHalf ? 'half as wide, high and deep' : (SHAPE_TEXT[st.sceneShape] ?? '');
}

/** Draw with another kind of shape, turned as it was last. */
export function chooseKind(kind: number): void {
    if (kind === shapeKind()) return;
    // Both kinds that turn have four, so the turn is kept from one to the other
    const turn = SHAPE_TURNS[shapeKind()].indexOf(st.sceneShape);
    const turns = SHAPE_TURNS[kind];
    if (!turns) return;
    st.sceneHalf = kind === KIND_HALF;
    st.sceneShape = turns[turn % turns.length];
}

/** How large what is placed is: 1, or a half. */
export function blockSize(): number {
    return st.sceneTool === TOOL_BLOCK && st.sceneHalf ? 0.5 : 1;
}

/** Whether the shape is another once it is turned. */
export function shapeTurns(): boolean {
    return SHAPE_TURNS[shapeKind()].length > 1;
}

/** Turn the shape a quarter to the left; false for a cube, which is the same from every side. */
export function turnShape(): boolean {
    const turns = SHAPE_TURNS[shapeKind()];
    if (turns.length < 2) return false;
    st.sceneShape = turns[(turns.indexOf(st.sceneShape) + 1) % turns.length];
    return true;
}

/** The places in a block's tiles that a choice of sides stands for. */
function placesOf(sides: number): number[] {
    if (sides === SIDES_TOP) return [TOP];
    if (sides === SIDES_UNDER) return [UNDER];
    return sides === SIDES_AROUND ? AROUND : [...AROUND, TOP, UNDER];
}

/** The tile on the top, around, or under the block that is drawn with. */
export function tileOf(sides: number): number {
    return st.sceneTiles[placesOf(sides)[0]];
}

/** The tile the next press on the sheet replaces. */
export function tileInHand(): number {
    return st.sceneTool === TOOL_TILE ? st.sceneTile : tileOf(st.sceneSides);
}

/** Take a tile to draw with: for the sides chosen, or for the one that is painted. */
export function takeTile(tile: number): void {
    if (st.sceneTool === TOOL_TILE) {
        st.sceneTile = tile;
        return;
    }
    const places = placesOf(st.sceneSides);
    st.sceneTiles = st.sceneTiles.map((was, at) => (places.includes(at) ? tile : was));
}

/** The tiles of a block with those that are drawn with on the sides chosen. */
export function withTiles(tiles: readonly number[]): number[] {
    const places = placesOf(st.sceneSides);
    return tiles.map((tile, at) => (places.includes(at) ? st.sceneTiles[at] : tile));
}

/** Draw with a block as it is in the scene, or with a half-size cube. */
export function takeBlock({ shape, tiles }: DevSceneBlock, half: boolean): void {
    st.sceneHalf = half;
    st.sceneShape = shape;
    st.sceneTiles = [...tiles];
}
