// ─── Selected blocks ─────────────────────────────────────────────────────────
//
// The Select tool takes a box of cells of one part, where that stands in one of
// its places. What is in it is moved, turned, copied, filled, painted or
// taken away in one go, and each of those is one step back.
//
// Blocks that are moved lie over what is there: as long as they are the ones selected
// and nothing else is changed, moving them on brings that back.

import { clamp, status, statusError } from './helpers.js';
import { KIND_HALF, TOOL_SELECT, shapeKind, tileInHand, withTiles } from './scene_blocks.js';
import { changeBox, editNumber, historyNumber, settleScene, takeBack } from './scene_history.js';
import { beginMove } from './scene_move.js';
import { fromPlace, inPlace, placeChosen, sizeAt } from './scene_parts.js';
import {
    around,
    blocksIn,
    filled,
    laidOver,
    layOver,
    readPiece,
    turnedPiece,
    withBlocks,
} from './scene_piece.js';
import type { CellBox, Piece } from './scene_piece.js';
import { cellAt, drawBox, partsChanged, pointOn, pointsOf, sceneParts } from './scene_view.js';
import type { Spot, Vec } from './scene_view.js';
import { isEmptySprite } from './sheet_strip.js';
import { st } from './state.js';
import type { SceneSelection } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

const NO_KIND = 'The scene has no room for another kind of block';

/** The selected blocks as they are moved about, over the part without them. */
interface Held {
    part: number;
    /** The edit that laid them: after another one they are blocks as all others. */
    edit: number;
    /** The whole part before they were taken or pasted, and where it is empty without them. */
    base: Piece;
    hole: CellBox | null;
    piece: Piece;
    /** Where they lie now. */
    at: CellBox | null;
}

let held: Held | null = null;

/** What was copied: as it stands in the scene, with what each of its blocks is like. */
let copied: { piece: Piece; kinds: Map<number, DevSceneBlock> } | null = null;

/** The box that is dragged out: from a cell, or with Shift from what was selected. */
let begun: {
    from: CellBox;
    spot: Spot;
    /** It began on a block, and goes on to those under the pointer. */
    follows: boolean;
} | null = null;

/** What was selected, and in hand, before the press that goes on. */
let before: { selected: SceneSelection | null; held: Held | null; history: number } | null = null;

// ─── What is selected ────────────────────────────────────────────────────────

/** The blocks selected, or null: also when another part is chosen, or theirs is gone, hidden or smaller. */
export function selection(): SceneSelection | null {
    const now = st.sceneSelected;
    if (!now) return null;
    const part = sceneParts()[now.part];
    const fits =
        part &&
        now.part === st.scenePart &&
        part.name === now.name &&
        !part.hidden &&
        now.place < part.places.length &&
        [part.w, part.h, part.d].every((size, axis) => now.low[axis] + now.size[axis] <= size);
    if (!fits) st.sceneSelected = null;
    return st.sceneSelected;
}

/** Whether something was copied. */
export function hasCopied(): boolean {
    return copied !== null;
}

/** The box round two corners over the ground that may be the wrong way round. */
function boxOf(one: number[], two: number[], y: number, high: number): CellBox {
    return {
        low: [Math.min(one[0], two[0]), y, Math.min(one[1], two[1])],
        size: [Math.abs(one[0] - two[0]), high, Math.abs(one[1] - two[1])],
    };
}

/** Where a box of a part's cells is in the scene, where the part stands in a place. */
function toScene(part: DevScenePart, place: DevScenePlace, { low, size }: CellBox): CellBox {
    const one = inPlace(part, place, [low[0], low[2]]);
    const two = inPlace(part, place, [low[0] + size[0], low[2] + size[2]]);
    return boxOf(one, two, place[1] + low[1], size[1]);
}

/** Which cells of a part a box of the scene is. */
function toCells(part: DevScenePart, place: DevScenePlace, { low, size }: CellBox): CellBox {
    const one = fromPlace(part, place, [low[0], low[2]]);
    const two = fromPlace(part, place, [low[0] + size[0], low[2] + size[2]]);
    return boxOf(one, two, low[1] - place[1], size[1]);
}

/** The box a part has in the scene in one of its places. */
function partBox(part: DevScenePart, [x, y, z, turn]: DevScenePlace): CellBox {
    return { low: [x, y, z], size: sizeAt(part, turn) };
}

/** What is selected, in the scene: its box, and how far it can go. */
export function selectedBox(): { box: CellBox; room: CellBox } | null {
    const now = selection();
    const part = now && sceneParts()[now.part];
    if (!now || !part) return null;
    const place = part.places[now.place];
    return { box: toScene(part, place, now), room: partBox(part, place) };
}

/** Select a box of the scene, as much of it as is in the part. */
function select(at: number, place: number, { low, size }: CellBox): void {
    const part = sceneParts()[at];
    if (!part) return;
    const room = partBox(part, part.places[place]);
    const from = low.map((value, axis) =>
        clamp(value, room.low[axis], room.low[axis] + room.size[axis] - 1),
    ) as Vec;
    const to = low.map((value, axis) =>
        clamp(value + size[axis], from[axis] + 1, room.low[axis] + room.size[axis]),
    );
    const box = { low: from, size: to.map((value, axis) => value - from[axis]) as Vec };
    st.sceneSelected = {
        part: at,
        name: part.name,
        place,
        ...toCells(part, part.places[place], box),
    };
    st.scenePart = at;
    st.scenePlace = place;
}

/** Select another box of the same part: a size that was typed. */
export function selectBox(box: CellBox): void {
    const now = selection();
    if (!now) return;
    // A move that was typed before it is a step of its own
    settleScene();
    select(now.part, now.place, box);
}

/** Select all of the part chosen, where it stands in the place chosen. */
export function selectAll(): void {
    const part = sceneParts()[st.scenePart];
    const place = placeChosen();
    if (!part || part.hidden || place < 0) return;
    select(st.scenePart, place, partBox(part, part.places[place]));
    st.sceneTool = TOOL_SELECT;
    status(`Selected all of ${part.name}`);
}

/** Select nothing: what was moved stays where it is. */
export function dropSelection(): void {
    st.sceneSelected = null;
    held = null;
}

// ─── What is done to it ──────────────────────────────────────────────────────

/** Put other blocks in a box of a part, as a part of the edit that goes on, with `to` selected from then on. */
function change(part: number, box: CellBox, now: Piece, to: SceneSelection | null): boolean {
    const was = st.sceneSelected;
    st.sceneSelected = to;
    if (changeBox(part, box.low, now, was)) return true;
    st.sceneSelected = was;
    statusError('There is no room for so many small cubes');
    return false;
}

/** Whether two boxes are the same. */
function sameBox(one: CellBox, two: CellBox): boolean {
    return one.low.join() === two.low.join() && one.size.join() === two.size.join();
}

/** Take the blocks selected in hand, to move or turn them. */
function hold(now: SceneSelection): Held | null {
    const same = held?.edit === editNumber() && held.part === now.part;
    if (same && held?.at && sameBox(held.at, now)) return held;
    const part = sceneParts()[now.part];
    const base = part && readPiece(now.part, { low: [0, 0, 0], size: [part.w, part.h, part.d] });
    const piece = readPiece(now.part, now);
    const at = { low: now.low, size: now.size };
    held = base && piece && { part: now.part, edit: editNumber(), base, hole: at, piece, at };
    return held;
}

/** Lay what is in hand from a cell on; false if it cannot be there. */
function lay(now: Held, piece: Piece, to: SceneSelection): boolean {
    const { box, now: blocks } = laidOver(now.base, now.hole, piece, to.low, now.at);
    if (!change(to.part, box, blocks, to)) return false;
    held = {
        ...now,
        piece,
        at: { low: to.low, size: to.size },
        edit: editNumber(),
    };
    return true;
}

/** Move the blocks selected to a place in the scene, as near as their part has room for. */
export function moveSelected(to: Vec): void {
    const now = selection();
    const part = now && sceneParts()[now.part];
    if (!now || !part) return;
    const place = part.places[now.place];
    const { size } = toScene(part, place, now);
    const room = partBox(part, place);
    const low = to.map((at, axis) =>
        clamp(Math.round(at), room.low[axis], room.low[axis] + room.size[axis] - size[axis]),
    ) as Vec;
    const next = { ...now, ...toCells(part, place, { low, size }) };
    if (next.low.join() === now.low.join()) return;
    const hand = hold(now);
    if (!hand) return;
    // From where the drag began: all of it is one step back
    takeBack();
    const start = st.sceneSelected;
    if (start && start.low.join() === next.low.join()) {
        held = { ...hand, at: { low: start.low, size: start.size }, edit: editNumber() };
        return;
    }
    lay({ ...hand, at: start && { low: start.low, size: start.size } }, hand.piece, next);
}

/** Turn the blocks selected a quarter to the left, about their middle as near as the cells allow. */
export function turnSelected(): void {
    settleScene();
    const now = selection();
    const part = now && sceneParts()[now.part];
    if (!now || !part) return;
    const most = [part.w, part.h, part.d];
    const size: Vec = [now.size[2], now.size[1], now.size[0]];
    if (size.some((side, axis) => side > most[axis])) {
        status(`${part.name} has no room for it turned: SIZE makes the part larger`);
        return;
    }
    const low = now.low.map((at, axis) =>
        clamp(at + Math.trunc((now.size[axis] - size[axis]) / 2), 0, most[axis] - size[axis]),
    ) as Vec;
    const hand = hold(now);
    const piece = hand && turnedPiece(hand.piece, 1);
    if (hand && piece) lay(hand, piece, { ...now, low, size });
    else statusError(NO_KIND);
    settleScene();
}

/** Put other blocks in the cells selected, as one step back. */
function changeSelected(make: (now: SceneSelection, was: Piece) => Piece | null): boolean {
    settleScene();
    const now = selection();
    const was = now && readPiece(now.part, now);
    if (!now || !was) return false;
    const made = make(now, was);
    if (!made) statusError(NO_KIND);
    const done = made !== null && change(now.part, now, made, now);
    settleScene();
    return done;
}

/** How a part is turned in the place where its blocks are selected. */
function turnOf({ part, place }: SceneSelection): number {
    return sceneParts()[part]?.places[place]?.[3] ?? 0;
}

/** Take the blocks selected away. */
export function clearSelected(): void {
    let count = 0;
    const done = changeSelected(({ size }, was) => {
        count = blocksIn(was);
        return filled(size, [0]);
    });
    if (done) status(count > 0 ? 'Took the blocks away' : 'There are no blocks in it');
}

/** Whether the tiles that are drawn with have nothing to see. Says so: nobody would find it again. */
export function handEmpty(tiles: readonly number[] = st.sceneTiles): boolean {
    if (!tiles.every((tile) => tile === 0 || isEmptySprite(tile - 1))) return false;
    status(`Tile ${tileInHand() - 1} is empty: choose one on the sheet that is drawn`);
    return true;
}

/** Fill the cells selected with the block that is drawn with, but those where another part has one. */
export function fillSelected(): void {
    if (handEmpty()) return;
    let kept = 0;
    const done = changeSelected((now, was) => {
        const block = dev.sceneBlock(st.sceneShape, st.sceneTiles, turnOf(now));
        if (block === 0) return null;
        const small = shapeKind() === KIND_HALF;
        const made = filled(now.size, small ? new Array<number>(8).fill(block) : [block]);
        kept = keepOthers(now, was, made);
        return made;
    });
    if (!done) return;
    status(kept > 0 ? 'Filled it, but where another part has blocks' : 'Filled it');
}

/** Leave what is in the cells where another part has a block. Gives how many those are. */
function keepOthers(now: SceneSelection, was: Piece, made: Piece): number {
    const part = sceneParts()[now.part];
    if (!part || sceneParts().length < 2) return 0;
    const place = part.places[now.place];
    const [w, , d] = now.size;
    const old = { ...was, cells: new Uint16Array(was.cells.length) };
    let kept = 0;
    made.cells.forEach((_, at) => {
        const x = now.low[0] + (at % w) + 0.5;
        const z = now.low[2] + (Math.floor(at / w) % d) + 0.5;
        const y = now.low[1] + Math.floor(at / (w * d)) + 0.5;
        const [sceneX, sceneZ] = inPlace(part, place, [x, z]);
        // That may be small cubes only, in any corner of it
        const taken = pointsOf([sceneX, place[1] + y, sceneZ]).some((point) => {
            const there = dev.sceneCell(...point);
            return there?.part !== now.part && there?.blocks[Math.max(0, there.half)];
        });
        if (!taken) return;
        made.cells[at] = 0;
        old.cells[at] = was.cells[at];
        kept++;
    });
    if (kept > 0) layOver(made, old, [0, 0, 0]);
    return kept;
}

/** Give the blocks selected the tiles that are drawn with, on the sides chosen. They keep their shapes. */
export function paintSelected(): void {
    // Only those of the sides chosen are used
    if (handEmpty(withTiles([0, 0, 0, 0, 0, 0]))) return;
    const done = changeSelected((now, was) => {
        const turn = turnOf(now);
        return withBlocks(was, (block) => {
            const look = dev.sceneBlockAt(block, turn);
            return look ? dev.sceneBlock(look.shape, withTiles(look.tiles), turn) : 0;
        });
    });
    if (done) status('Painted the blocks');
}

// ─── Copies ──────────────────────────────────────────────────────────────────

/** Keep a copy of the blocks selected; false if there are none. */
export function copySelected(): boolean {
    settleScene();
    const now = selection();
    const was = now && readPiece(now.part, now);
    if (!now || !was || blocksIn(was) === 0) {
        status(now ? 'There are no blocks in it' : 'Nothing is selected');
        return false;
    }
    // As it stands in the scene, for a part that is turned another way
    const piece = turnedPiece(was, turnOf(now));
    if (!piece) {
        statusError(NO_KIND);
        return false;
    }
    const kinds = new Map<number, DevSceneBlock>();
    withBlocks(piece, (block) => {
        const look = dev.sceneBlockAt(block);
        if (look) kinds.set(block, look);
        return block;
    });
    copied = { piece, kinds };
    status(`Copied ${piece.size.join(' x ')}`);
    return true;
}

/** Copy the blocks selected, and take them away. */
export function cutSelected(): void {
    if (!copySelected()) return;
    clearSelected();
    status('Cut the blocks: paste puts them somewhere else');
}

/** Put what was copied where a block would go. It is then selected, to move it on from there. */
export function pasteAt(spot: Spot | string): void {
    if (!copied) return;
    settleScene();
    const at = typeof spot === 'string' ? st.scenePart : spot.part;
    const part = sceneParts()[at];
    if (!part || part.hidden || part.places.length === 0) {
        status('Choose a part that shows first: blocks go inside one');
        return;
    }
    const where = typeof spot === 'string' ? null : spot.low;
    const placeNum = where ? placeWith(at, where) : Math.max(0, placeChosen());
    const place = part.places[placeNum];
    const room = partBox(part, place);
    const { size } = copied.piece;
    if (size.some((side, axis) => side > room.size[axis])) {
        status(`It is ${size.join(' x ')}, too large for ${part.name}: SIZE makes that larger`);
        return;
    }
    // Its middle where the pointer is, and with nothing there in the middle of the part
    const low = room.low.map((start, axis) => {
        const spare = room.size[axis] - size[axis];
        const half = axis === 1 ? 0 : Math.floor(size[axis] / 2);
        const middle = axis === 1 ? start : start + Math.floor(spare / 2);
        return clamp(where ? where[axis] - half : middle, start, start + spare);
    }) as Vec;
    const { kinds } = copied;
    const inScene = withBlocks(copied.piece, (block) => {
        const look = kinds.get(block);
        return look ? dev.sceneBlock(look.shape, look.tiles) : 0;
    });
    const piece = inScene && turnedPiece(inScene, 4 - place[3]);
    const base = readPiece(at, { low: [0, 0, 0], size: [part.w, part.h, part.d] });
    if (!piece || !base) {
        statusError(NO_KIND);
        return;
    }
    const to = {
        part: at,
        name: part.name,
        place: placeNum,
        ...toCells(part, place, { low, size }),
    };
    st.scenePart = at;
    st.scenePlace = placeNum;
    const done = lay({ part: at, edit: 0, base, hole: null, piece, at: null }, piece, to);
    settleScene();
    if (!done) return;
    st.sceneTool = TOOL_SELECT;
    partsChanged();
    status(`Pasted ${size.join(' x ')}`);
}

// ─── The mouse ───────────────────────────────────────────────────────────────

/** Whether a cell of the scene is in a box. */
function isIn({ low, size }: CellBox, cell: Vec): boolean {
    return cell.every((at, axis) => at >= low[axis] && at < low[axis] + size[axis]);
}

/** Which of its places a part has a cell of the scene in: the one chosen, if that has it. */
function placeWith(at: number, cell: Vec): number {
    const part = sceneParts()[at];
    const has = (place: DevScenePlace | undefined): boolean =>
        part !== undefined && place !== undefined && isIn(partBox(part, place), cell);
    if (at === st.scenePart && has(part?.places[st.scenePlace])) return st.scenePlace;
    return Math.max(0, part?.places.findIndex(has) ?? 0);
}

/** Whether a box goes on being dragged out. */
export function selecting(): boolean {
    return begun !== null;
}

/** A press of the Select tool: it takes what is selected, to move it, or begins another box. */
export function pressSelect(px: number, py: number, shift: boolean, up: boolean): void {
    const spot = cellAt(px, py);
    const now = selection();
    const shown = selectedBox();
    before = {
        selected: now,
        held: held?.edit === editNumber() ? held : null,
        history: historyNumber(),
    };
    if (!spot) {
        before = null;
        if (!shift) dropSelection();
        return;
    }
    const mine = now !== null && shown !== null && spot.part === now.part;
    if (mine && !shift && isIn(shown.box, spot.low)) {
        const at = pointOn(px, py, spot.axis, spot.plane);
        if (at) beginMove([px, py], at, shown.box.low, 1, up, moveSelected);
        else before = null;
        return;
    }
    const cell: CellBox = { low: spot.low, size: [1, 1, 1] };
    const grows = mine && shift && isIn(shown.room, spot.low);
    begun = { from: grows ? shown.box : cell, spot, follows: !spot.onGrid };
    select(
        spot.part,
        grows ? now.place : placeWith(spot.part, spot.low),
        grows ? around(shown.box, cell) : cell,
    );
}

/** Go on with the box: to the block under the pointer, or else in the layer it began in. */
export function goSelect(px: number, py: number): void {
    const now = selection();
    const shown = selectedBox();
    if (!begun || !now || !shown) {
        begun = null;
        return;
    }
    const { from, spot, follows } = begun;
    const over = follows ? cellAt(px, py) : null;
    let cell = over && over.part === now.part && isIn(shown.room, over.low) ? over.low : null;
    if (!cell) {
        const at = pointOn(px, py, spot.axis, spot.plane);
        if (!at) return;
        cell = at.map((value, axis) =>
            axis === spot.axis
                ? spot.low[axis]
                : clamp(
                      Math.floor(value),
                      shown.room.low[axis],
                      shown.room.low[axis] + shown.room.size[axis] - 1,
                  ),
        ) as Vec;
    }
    select(now.part, now.place, around(from, { low: cell, size: [1, 1, 1] }));
}

/** The press is over: what it selected stays. */
export function endSelect(): void {
    begun = null;
    before = null;
}

/** Give up the press that goes on, whose blocks are back: what was selected before it is again. */
export function dropSelect(): void {
    begun = null;
    if (!before) return;
    // The scene was loaded again under it: that was of one that is gone
    if (before.history === historyNumber()) {
        held = before.held && { ...before.held, edit: editNumber() };
        st.sceneSelected = before.selected;
    }
    before = null;
}

/** Draw the box of what is selected. */
export function drawSelected(): void {
    const shown = selectedBox();
    if (!shown) return;
    const { low, size } = shown.box;
    drawBox(low, low.map((at, axis) => at + size[axis]) as Vec, kit.theme.mark1);
}
