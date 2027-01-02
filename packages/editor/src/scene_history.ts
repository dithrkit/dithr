// ─── The scene's undo history ────────────────────────────────────────────────
//
// What can be undone on the scene shown: blocks put in cells, and the size of a
// part. The cells are those of a part, by its own numbers, so that a part that
// stands in many places is edited in all of them at once.

import { pushAsset } from './live.js';
import { st } from './state.js';
import { commit, createHistory, record } from './stroke_history.js';
import type { StrokeHistory } from './stroke_history.js';

/** A cell that changed: the blocks it had or is to have, and those it is given in place of them. */
interface CellOp {
    part: number;
    x: number;
    y: number;
    z: number;
    /** One block, or the eight half-size cubes. */
    blocks: number[];
    other: number[];
}

/** A part that was given another size. */
interface SizeOp {
    part: number;
    size: number[];
    other: number[];
}

export type SceneOp = CellOp | SizeOp;

/** The most the history keeps in all, in cells. */
const MOST_CELLS = 100000;

export const sceneHist: StrokeHistory<SceneOp> = createHistory<SceneOp>(100, MOST_CELLS);

/** How many times the history was cleared: a stroke of another number is of a scene that is gone. */
let cleared = 0;

export function historyNumber(): number {
    return cleared;
}

/** Forget what was done: the scene is another, or was loaded again. */
export function clearSceneHistory(): void {
    cleared++;
    sceneHist.undoStack.length = 0;
    sceneHist.redoStack.length = 0;
    sceneHist.pending = [];
}

/** The stroke is over: it is one step back from now on, and the game gets it. */
export function sceneCommit(): void {
    commit(sceneHist);
    sceneChanged();
}

/** The scene has edits: they are to be saved, and the game that plays gets them. */
export function sceneChanged(): void {
    st.sceneDirty = true;
    pushAsset('scene');
}

/** Take back what the stroke that goes on did. What was undone before it can still be made again. */
export function dropPending(): void {
    const ops = sceneHist.pending;
    sceneHist.pending = [];
    if (ops.length === 0) return;
    for (let at = ops.length - 1; at >= 0; at--) applySceneOp(ops[at]);
    sceneChanged();
}

/** End a stroke that goes on, as before the scene is saved or the tab is left. */
export function settleScene(): void {
    if (sceneHist.pending.length > 0) sceneCommit();
}

/** Put blocks in a cell, as a part of the stroke that goes on; false if it has them, or cannot. */
export function putBlocks(cell: DevSceneCell, blocks: number[]): boolean {
    const { part, x, y, z } = cell;
    if (cell.blocks.join() === blocks.join()) return false;
    if (!dev.setSceneCell(part, x, y, z, blocks)) return false;
    record(sceneHist, { part, x, y, z, blocks: cell.blocks, other: blocks });
    // From now on, not from the end of the stroke: a change on disk meanwhile is asked about
    st.sceneDirty = true;
    return true;
}

/** Note that a part has another size, as a step of its own. */
export function noteSize(part: number, was: number[], now: number[]): void {
    record(sceneHist, { part, size: was, other: now });
    sceneCommit();
}

/** Take a step back, or make it again: gives the one that does the opposite. */
export function applySceneOp(op: SceneOp): SceneOp {
    if ('size' in op) {
        const [w, h, d] = op.size;
        // What was made larger is empty there again by now, so nothing is lost
        dev.resizeScenePart(op.part, w, h, d, true);
        return { part: op.part, size: op.other, other: op.size };
    }
    dev.setSceneCell(op.part, op.x, op.y, op.z, op.blocks);
    return { ...op, blocks: op.other, other: op.blocks };
}
