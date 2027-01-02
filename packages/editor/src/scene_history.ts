// ─── The scene's undo history ────────────────────────────────────────────────
//
// What can be undone on the scene shown: blocks put in cells, a part's size, name
// and places, parts and objects that come and go, what an object is, and the sky. The
// cells are those of a part, by its own numbers, so that a part that stands in
// many places is edited in all of them at once.
//
// What is changed in a pane or by a drag is seen at once, and is one step once
// the mouse and the keys are done with it: that is the edit that goes on.

import { pushAsset } from './live.js';
import { dropTyped, nameTyped, objectsChanged, takeName } from './object_form.js';
import { readPiece, samePiece, writePiece } from './scene_piece.js';
import type { Piece } from './scene_piece.js';
import type { Vec } from './scene_view.js';
import { st } from './state.js';
import type { SceneSelection } from './state.js';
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

/** What a part is called, where it stands, and what it turns about. */
export interface Stand {
    name: string;
    places: DevScenePlace[];
    pivot: DevScenePivot;
}

/** A part that was named, moved or turned. */
interface StandOp {
    part: number;
    stand: Stand;
    other: Stand;
}

/** A part that came or went: all of it, as dev.scenePartText has it, or null where it is not there. */
interface PartOp {
    part: number;
    text: string | null;
    other: string | null;
    /** It was hidden here, which the text does not say. */
    hidden: boolean;
}

/** All that an object is, but its place in the list. */
export type ObjectSpec = Omit<DithrSceneObject, 'id'>;

/** An object that came, went or changed; null where it is not there. */
interface ObjectOp {
    object: number;
    spec: ObjectSpec | null;
    other: ObjectSpec | null;
}

/** Blocks in a box of a part, and what was selected with them. */
interface BoxOp {
    part: number;
    low: Vec;
    piece: Piece;
    other: Piece;
    selected: SceneSelection | null;
    otherSelected: SceneSelection | null;
}

/** The light of the sky and the sun. */
interface SkyOp {
    sky: DevSceneSky;
    other: DevSceneSky;
}

/** Loose faces of a part, from a number on: those it had or is to have, and those in place of them. */
interface FacesOp {
    part: number;
    face: number;
    faces: Int32Array;
    other: Int32Array;
}

export type SceneOp = CellOp | SizeOp | StandOp | PartOp | ObjectOp | BoxOp | SkyOp | FacesOp;

/** The most the history keeps in all, in cells. */
const MOST_CELLS = 100000;

/** How many characters of a part that is kept weigh as much as a cell, and how many cells of a box. */
const CELL_CHARS = 32;
const CELL_BOXED = 32;

/** How many numbers a loose face has. */
const FACE_NUMBERS = 22;

export const sceneHist: StrokeHistory<SceneOp> = createHistory<SceneOp>(100, MOST_CELLS, (op) => {
    if ('text' in op) return 1 + (op.text ?? op.other ?? '').length / CELL_CHARS;
    if (!('piece' in op)) return 1;
    const sizes = [op.piece, op.other].map(({ cells, halves }) => cells.length + halves.length);
    return 1 + (sizes[0] + sizes[1]) / CELL_BOXED;
});

/** The edit that goes on: whose it is, and what that was before it. */
let edit:
    | { part: number; was: Stand }
    | { object: number; was: ObjectSpec }
    | { wasSky: DevSceneSky }
    | null = null;

/** How many times the history was cleared: a stroke of another number is of a scene that is gone. */
let cleared = 0;

export function historyNumber(): number {
    return cleared;
}

/** How many times blocks, parts or what was done to them changed: of another number, they are not as they were. */
let edits = 0;

export function editNumber(): number {
    return edits;
}

/** How many times loose faces came or went, or parts: of another number, those that are kept are others. */
let recounts = 0;

export function facesNumber(): number {
    return recounts;
}

/** Forget what was done: the scene is another, or was loaded again. */
export function clearSceneHistory(): void {
    cleared++;
    edits++;
    recounts++;
    sceneHist.undoStack.length = 0;
    sceneHist.redoStack.length = 0;
    sceneHist.pending = [];
    edit = null;
    dropTyped();
    objectsChanged();
    st.sceneObject = -1;
    st.sceneSelected = null;
    st.sceneFlat = null;
    st.scenePlace = 0;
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

/** Take back the blocks changed since the last step back: a drag puts others there. */
export function takeBack(): void {
    const ops = sceneHist.pending;
    sceneHist.pending = [];
    for (let at = ops.length - 1; at >= 0; at--) applySceneOp(ops[at]);
}

/** Take back what goes on, a stroke or an edit. What was undone before it can still be made again. */
export function dropPending(): void {
    const now = edit;
    edit = null;
    dropTyped();
    if (now) {
        if ('wasSky' in now) dev.setSceneSky(now.wasSky);
        else if ('part' in now) setStand(now.part, now.was);
        else scene.setObject(now.object, now.was);
        objectsChanged();
        sceneChanged();
    }
    if (sceneHist.pending.length === 0) return;
    takeBack();
    sceneChanged();
}

/**
 * End what goes on, a stroke or an edit, as before the scene is saved or the tab is left. A name
 * that is being typed for a property is taken first.
 */
export function settleScene(): void {
    const typing = nameTyped() && scene.objects()[st.sceneObject];
    const props = typing && takeName(objectKey(), typing.props);
    if (props) editObject({ props });
    const done = edit;
    edit = null;
    if (!done) {
        // A stroke at most
    } else if ('wasSky' in done) {
        const now = dev.sceneSky();
        if (now && JSON.stringify(now) !== JSON.stringify(done.wasSky)) {
            record(sceneHist, { sky: done.wasSky, other: now });
        }
    } else if ('part' in done) {
        const now = standOf(done.part);
        if (now && JSON.stringify(now) !== JSON.stringify(done.was)) {
            record(sceneHist, { part: done.part, stand: done.was, other: now });
        }
    } else {
        const now = specOf(done.object);
        if (now && JSON.stringify(now) !== JSON.stringify(done.was)) {
            record(sceneHist, { object: done.object, spec: done.was, other: now });
        }
    }
    if (sceneHist.pending.length > 0) sceneCommit();
}

// ─── Parts ───────────────────────────────────────────────────────────────────

/** Name a part, and say where it stands and what it turns about; false if it cannot be so. */
function setStand(part: number, { name, places, pivot }: Stand): boolean {
    return dev.setScenePart(part, name, places, pivot);
}

/** What a part is called, where it stands and what it turns about, or null without such a part. */
export function standOf(part: number): Stand | null {
    const now = dev.sceneParts()[part];
    return now ? { name: now.name, places: now.places, pivot: now.pivot } : null;
}

/** Name a part, or say where it stands or what it turns about, as a part of the edit that goes on; false if it cannot be so. */
export function editPart(part: number, to: Partial<Stand>): boolean {
    const was = standOf(part);
    if (!was) return false;
    const now = { ...was, ...to };
    if (JSON.stringify(now) === JSON.stringify(was)) return true;
    if (edit && !('part' in edit && edit.part === part)) settleScene();
    if (!setStand(part, now)) return false;
    edit ??= { part, was };
    sceneChanged();
    return true;
}

/** Note that a part came or went, as a step of its own: `text` is all of it. */
export function notePart(part: number, text: string, came: boolean, hidden = false): void {
    edits++;
    recounts++;
    record(sceneHist, { part, text: came ? null : text, other: came ? text : null, hidden });
    sceneCommit();
}

// ─── Objects ─────────────────────────────────────────────────────────────────

/** All that an object is, or null without such an object. */
export function specOf(id: number): ObjectSpec | null {
    const now = scene.objects()[id];
    if (!now) return null;
    const { id: _, ...spec } = now;
    return spec;
}

/** What names the object chosen to the OBJECT pane: the text typed in it is that object's. */
export function objectKey(): string {
    return `scene:${cleared}:${st.sceneObject}`;
}

/** Change the object chosen, as a part of the edit that goes on; false if it cannot be so. */
export function editObject(to: Partial<ObjectSpec>): boolean {
    const id = st.sceneObject;
    if (edit && !('object' in edit && edit.object === id)) settleScene();
    const was = specOf(id);
    if (!was || !scene.setObject(id, to)) return false;
    edit ??= { object: id, was };
    if (to.type !== undefined || to.props !== undefined) objectsChanged();
    sceneChanged();
    return true;
}

/** Change the light of the sky or the sun, as a part of the edit that goes on; false if it cannot be so. */
export function editSky(to: Partial<DevSceneSky>): boolean {
    if (edit && !('wasSky' in edit)) settleScene();
    const wasSky = dev.sceneSky();
    if (!wasSky || !dev.setSceneSky(to)) return false;
    edit ??= { wasSky };
    sceneChanged();
    return true;
}

/** Note that an object came or went, as a step of its own. */
export function noteObject(object: number, spec: ObjectSpec, came: boolean): void {
    record(sceneHist, { object, spec: came ? null : spec, other: came ? spec : null });
    sceneCommit();
}

/** Put an object in the list, take it out, or change it. */
function applyObject({ object, spec, other }: ObjectOp): void {
    if (spec === null) dev.removeSceneObject(object);
    else {
        if (other === null) dev.addSceneObject(object);
        scene.setObject(object, spec);
    }
    st.sceneObject = spec === null ? -1 : object;
    dropTyped();
    objectsChanged();
}

/** Put blocks in a cell, as a part of the stroke that goes on; false if it has them, or cannot. */
export function putBlocks(cell: DevSceneCell, blocks: number[]): boolean {
    const { part, x, y, z } = cell;
    if (cell.blocks.join() === blocks.join()) return false;
    if (!dev.setSceneCell(part, x, y, z, blocks)) return false;
    edits++;
    record(sceneHist, { part, x, y, z, blocks: cell.blocks, other: blocks });
    // From now on, not from the end of the stroke: a change on disk meanwhile is asked about
    st.sceneDirty = true;
    return true;
}

/**
 * Put a piece in a part in place of what is there, as a part of the stroke that goes on. `was` is
 * what was selected before, as st.sceneSelected is what is from now on. false if it cannot be there.
 */
export function changeBox(part: number, low: Vec, now: Piece, was: SceneSelection | null): boolean {
    const old = readPiece(part, { low, size: now.size });
    if (!old) return false;
    edits++;
    if (samePiece(old, now)) return true;
    if (!writePiece(part, low, now)) return false;
    record(sceneHist, {
        part,
        low,
        piece: old,
        other: now,
        selected: was,
        otherSelected: st.sceneSelected,
    });
    st.sceneDirty = true;
    return true;
}

/**
 * Put loose faces in a part in place of `less` of those it has from `face` on, as a part of the
 * stroke that goes on. false if they cannot be there.
 */
export function changeFaces(part: number, face: number, less: number, now: Int32Array): boolean {
    const was = dev.sceneFaces(part, face, less);
    if (!was || !dev.setSceneFaces(part, face, less, now)) return false;
    edits++;
    if (was.length !== now.length) recounts++;
    record(sceneHist, { part, face, faces: was, other: now });
    st.sceneDirty = true;
    return true;
}

/** Note that a part has another size, as a step of its own. */
export function noteSize(part: number, was: number[], now: number[]): void {
    edits++;
    record(sceneHist, { part, size: was, other: now });
    sceneCommit();
}

/** Take a step back, or make it again: gives the one that does the opposite. */
export function applySceneOp(op: SceneOp): SceneOp {
    edits++;
    if ('faces' in op) {
        if (op.faces.length !== op.other.length) recounts++;
        dev.setSceneFaces(op.part, op.face, op.other.length / FACE_NUMBERS, op.faces);
        st.scenePart = op.part;
        return { ...op, faces: op.other, other: op.faces };
    }
    if ('piece' in op) {
        writePiece(op.part, op.low, op.piece);
        st.sceneSelected = op.selected;
        const { part, place } = op.selected ?? { part: op.part, place: 0 };
        if (part !== st.scenePart || op.selected) st.scenePlace = place;
        st.scenePart = part;
        return {
            ...op,
            piece: op.other,
            other: op.piece,
            selected: op.otherSelected,
            otherSelected: op.selected,
        };
    }
    if ('sky' in op) {
        dev.setSceneSky(op.sky);
        // It is shown while no object is chosen
        st.sceneObject = -1;
        return { sky: op.other, other: op.sky };
    }
    if ('size' in op) {
        const [w, h, d] = op.size;
        // What was made larger is empty there again by now, so nothing is lost
        dev.resizeScenePart(op.part, w, h, d, true);
        return { part: op.part, size: op.other, other: op.size };
    }
    if ('object' in op) {
        applyObject(op);
        return { object: op.object, spec: op.other, other: op.spec };
    }
    if ('stand' in op) {
        setStand(op.part, op.stand);
        st.scenePart = op.part;
        return { part: op.part, stand: op.other, other: op.stand };
    }
    if ('text' in op) {
        recounts++;
        if (op.text === null) dev.removeScenePart(op.part);
        else {
            dev.addScenePart(op.text, op.part);
            st.scenePart = op.part;
            if (op.hidden) scene.show(dev.sceneParts()[op.part]?.name ?? '', false);
        }
        return { ...op, text: op.other, other: op.text };
    }
    dev.setSceneCell(op.part, op.x, op.y, op.z, op.blocks);
    return { ...op, blocks: op.other, other: op.blocks };
}
