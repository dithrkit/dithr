// ─── The objects of an object layer ──────────────────────────────────────────
//
// What the object tool and the OBJECT pane do to them. A change is seen on the
// map at once; it is one step of the history once the mouse and the keys are
// done with it (settleObject).

import { fitName } from './fit_name.js';
import { status, tileH, tileW } from './helpers.js';
import { pushAsset } from './live.js';
import { mapCommit, mapHist, objectSpec } from './map_history.js';
import { mapShell } from './map_layout.js';
import { dropTyped, nameTyped, objectsChanged, takeName } from './object_form.js';
import { sameProps } from './object_props.js';
import type { Props } from './object_props.js';
import { tileSizeH, tileSizeW, viewHasPointer } from './map_view.js';
import { st } from './state.js';
import { record } from './stroke_history.js';

/** The longest name and type an object has, in characters and in bytes. */
export const OBJECT_TEXT_MAX = 63;

/** The fields of an object that are edited. */
export type ObjectFields = Partial<
    Record<'name' | 'type', string> & Record<'x' | 'y' | 'w' | 'h', number> & { props: Props }
>;

/** The change that goes on: the object, and what its fields were before it. */
let edit: { layer: number; idx: number; was: Record<string, unknown> } | null = null;

/** The object chosen, or null. */
export function chosenObject(): any {
    return (st.mapObjSel >= 0 && map.layerObjects(st.mapLayer)[st.mapObjSel]) || null;
}

/** Change fields of the object chosen. */
export function editObject(fields: ObjectFields): void {
    const now = chosenObject();
    if (!now) return;
    edit ??= { layer: st.mapLayer, idx: st.mapObjSel, was: {} };
    for (const name of Object.keys(fields)) {
        if (!(name in edit.was)) edit.was[name] = now[name];
    }
    const kept = { ...fields };
    if (kept.name !== undefined) kept.name = fitName(kept.name, OBJECT_TEXT_MAX);
    if (kept.type !== undefined) kept.type = fitName(kept.type, OBJECT_TEXT_MAX);
    map.setObject(st.mapLayer, st.mapObjSel, kept);
    // What the cart's objects use, which the pane offers, may be something else now
    if (kept.type !== undefined || kept.props !== undefined) objectsChanged();
    st.mapDirty = true;
    pushAsset('map');
}

/** What names the object chosen to the OBJECT pane: the text typed in it is that object's. */
export function objectKey(): string {
    return `${map.current()}:${st.mapLayer}:${st.mapObjSel}`;
}

/**
 * Put the change that went on into the history, if it changed anything. A
 * name being typed for a property is taken first: what comes next, an undo,
 * a save or another tab, comes after it.
 */
export function settleObject(): void {
    if (nameTyped()) {
        const chosen = chosenObject();
        const props = chosen && takeName(objectKey(), chosen.props ?? {});
        if (props) editObject({ props });
    }
    const done = edit;
    edit = null;
    const now: any = done && map.layerObjects(done.layer)[done.idx];
    if (!done || !now) return;
    // Not the same object after a change of them: the same when they say the same
    const same = (name: string) =>
        name === 'props' ? sameProps(done.was.props, now.props) : done.was[name] === now[name];
    if (Object.keys(done.was).every(same)) return;
    record(mapHist, { type: 'editObj', layer: done.layer, idx: done.idx, was: done.was });
    mapCommit();
}

/** Forget the change that goes on, as the history was dropped. */
export function dropObjectEdit(): void {
    edit = null;
    dropTyped();
}

/** Choose an object of the layer, or none with -1. */
function choose(idx: number): void {
    settleObject();
    st.mapObjSel = idx;
}

/** A name that no object of the layer has. */
function freeName(): string {
    const taken = map.layerObjects(st.mapLayer).map((obj) => obj.name);
    let count = 0;
    while (taken.includes(`obj_${count}`)) count++;
    return `obj_${count}`;
}

/** Add an object to the layer and choose it. */
function addObject(obj: any): void {
    settleObject();
    const idx = map.addObject(st.mapLayer, obj);
    if (idx < 0) {
        status('The layer has as many objects as it can');
        return;
    }
    record(mapHist, { type: 'addObj', layer: st.mapLayer, idx, obj });
    mapCommit();
    st.mapObjSel = idx;
    status(`Added ${obj.name || 'an object'}`);
}

/** Delete the object chosen. */
export function deleteObject(): void {
    settleObject();
    const idx = st.mapObjSel;
    // Every field and the props: undo puts the object back as it was
    const obj = objectSpec(st.mapLayer, idx);
    if (!obj) return;
    map.removeObject(st.mapLayer, idx);
    record(mapHist, { type: 'removeObj', layer: st.mapLayer, idx, obj });
    mapCommit();
    st.mapObjSel = -1;
    st.mapObjDrag = null;
    status(`Deleted ${obj.name || 'an object'}`);
}

/** The tile that the press was over last: the object drawn ends there. */
let drawnTo = { x: 0, y: 0 };

/** The object at a place of the map, in pixels: the last drawn of them, or -1. */
function objectAt(x: number, y: number): number {
    const objs = map.layerObjects(st.mapLayer);
    for (let idx = objs.length - 1; idx >= 0; idx--) {
        const obj = objs[idx];
        const wide = obj.w > 0 ? obj.w : tileW();
        const tall = obj.h > 0 ? obj.h : tileH();
        if (x >= obj.x && x < obj.x + wide && y >= obj.y && y < obj.y + tall) return idx;
    }
    return -1;
}

/**
 * The object tool. A press chooses an object and a drag moves it, or sizes it
 * by its lower right corner. A drag from an empty place draws a new one. With
 * Shift a press puts a copy of the one chosen there, or a new one when none is.
 */
export function objectTool(held: boolean, pressed: boolean): void {
    const tw = tileW();
    const th = tileH();
    const { view } = mapShell();
    const drag = st.mapObjDrag;

    if (!held) {
        const from = st.mapRectAnchor;
        const to = drawnTo;
        st.mapRectAnchor = null;
        if (drag) {
            st.mapObjDrag = null;
            settleObject();
        } else if (from && (from.x !== to.x || from.y !== to.y)) {
            const toX = Math.max(0, Math.min(to.x, map.width() - 1));
            const toY = Math.max(0, Math.min(to.y, map.height() - 1));
            addObject({
                name: freeName(),
                type: '',
                x: Math.min(from.x, toX) * tw,
                y: Math.min(from.y, toY) * th,
                w: (Math.abs(toX - from.x) + 1) * tw,
                h: (Math.abs(toY - from.y) + 1) * th,
            });
        }
        return;
    }
    if (!viewHasPointer()) return;
    // The pointer in pixels of the map, and in its tiles
    const px = ((mouse.x() - view.x) * tw) / tileSizeW() + st.mapCamX * tw;
    const py = ((mouse.y() - view.y) * th) / tileSizeH() + st.mapCamY * th;
    const col = Math.floor(px / tw);
    const row = Math.floor(py / th);
    drawnTo = { x: col, y: row };
    if (!pressed) {
        if (!drag || !chosenObject()) return;
        if (drag.resize) {
            editObject({
                w: Math.max(tw, Math.round(drag.w + px - drag.x)),
                h: Math.max(th, Math.round(drag.h + py - drag.y)),
            });
        } else {
            editObject({ x: Math.round(px - drag.x), y: Math.round(py - drag.y) });
        }
        return;
    }

    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
    const hit = objectAt(px, py);
    if (shift && (hit < 0 || st.mapObjSel >= 0)) {
        const copy = objectSpec(st.mapLayer, st.mapObjSel);
        const at = { x: col * tw, y: row * th };
        addObject({
            ...(copy ?? { name: freeName(), type: '', w: tw * 2, h: th * 2 }),
            ...at,
        });
        return;
    }
    choose(hit);
    const obj = chosenObject();
    if (!obj) {
        if (col < map.width() && row < map.height()) st.mapRectAnchor = { x: col, y: row };
        return;
    }
    const w = obj.w > 0 ? obj.w : tw;
    const h = obj.h > 0 ? obj.h : th;
    const atCorner = Math.abs(px - (obj.x + w)) < tw * 0.6 && Math.abs(py - (obj.y + h)) < th * 0.6;
    st.mapObjDrag = atCorner
        ? { resize: true, x: px, y: py, w, h }
        : { resize: false, x: px - obj.x, y: py - obj.y, w, h };
}
