// ─── The map's undo history ──────────────────────────────────────────────────
//
// What can be undone on the map shown, as ops: tiles set, the map's size, its
// layers added, removed, moved and renamed, its objects added, removed and
// edited. applyMapOp takes an op back and gives the one that does it again.

import { clamp, tileH, tileW } from './helpers.js';
import { pushAsset } from './live.js';
import { objectsChanged } from './object_form.js';
import { st } from './state.js';
import { commit, createHistory, record } from './stroke_history.js';
import type { StrokeHistory } from './stroke_history.js';

/** A step of the history; its `type` says of what, and none is a tile. */
export interface MapOp {
    [key: string]: any;
}

/**
 * The most the undo history keeps in all, in tile edits; an edit is an object of
 * about 100 bytes, so this is some 10 MB of the 64 MB heap. The newest stroke
 * is kept even if it is over: filling a big layer can still be undone.
 */
const MAP_HIST_MAX_WEIGHT = 100000;

/** How many tiles of a layer kept whole, four bytes each, take the memory of one tile edit. */
const TILES_PER_EDIT = 25;

/** What an undo step weighs: a tile edit is one, a layer kept whole is by its size. */
function mapOpWeight(op: MapOp): number {
    let total = 1;
    for (const kept of op.layers ?? []) if (kept) total += kept.tiles.length / TILES_PER_EDIT;
    for (const kept of [op, op.spec]) if (kept?.tiles) total += kept.tiles.length / TILES_PER_EDIT;
    return total;
}

export const mapHist: StrokeHistory<MapOp> = createHistory<MapOp>(
    100,
    MAP_HIST_MAX_WEIGHT,
    mapOpWeight,
);

/** Commit wrapper that also marks dirty state. */
export function mapCommit() {
    commit(mapHist);
    st.mapDirty = true;
    pushAsset('map');
}

/** Check if current layer is an object layer. */
export function isObjectLayer(idx: number) {
    return map.layerType(idx) === 'objectgroup';
}

/** Ensure mapLayerVis array has enough slots. */
export function ensureLayerVis(count: number) {
    while (st.mapLayerVis.length < count) st.mapLayerVis.push(true);
}

/** Check if layer is visible. */
export function isLayerVisible(idx: number) {
    if (idx >= st.mapLayerVis.length) return true;
    return st.mapLayerVis[idx];
}

/** A layer as the history keeps it: its kind, name and contents. */
export interface LayerSpec {
    name: string;
    /** The tiles, null for an object layer; rows are `w` long, as a layer can be of another width than the map. */
    tiles: Int32Array | null;
    w: number;
    objects: any[];
}

export function layerSpec(idx: number): LayerSpec | null {
    const name = map.layers()[idx];
    if (name === undefined) return null;
    const kept = dev.layerTiles(idx);
    return {
        name,
        tiles: kept?.tiles ?? null,
        w: kept?.w ?? map.width(),
        objects: kept ? [] : map.layerObjects(idx).map(specOf),
    };
}

/** Add a layer made from a spec after the last; its index, or -1. */
function appendLayer(spec: LayerSpec): number {
    const idx = spec.tiles ? map.addLayer(spec.name) : map.addObjectLayer(spec.name);
    if (idx < 0) return idx;
    if (spec.tiles) dev.setLayerTiles(idx, spec.tiles, spec.w);
    else for (const obj of spec.objects) map.addObject(idx, obj);
    return idx;
}

/** Put a layer made from a spec at index `at`; that index, or -1 when there is no room for it. */
export function insertLayer(at: number, spec: LayerSpec): number {
    const last = appendLayer(spec);
    if (last < 0) return -1;
    const idx = Math.min(at, last);
    dev.moveLayer(last, idx);
    return idx;
}

/** A copy of an object with every field and its props, as the history keeps it. */
export function objectSpec(layer: number, idx: number): any {
    const o = map.layerObjects(layer)[idx];
    return o ? specOf(o) : null;
}

/** objectSpec of an object already read: a layer's are read once, not once for each. */
function specOf(o: DithrMapObject): any {
    const copy = JSON.parse(JSON.stringify(o));
    delete copy.idx;
    return copy;
}

/**
 * Put an object back at index `at` of a layer. The map can only add objects at
 * the end, so the ones after it are taken off and added again behind it.
 */
function insertObject(layer: number, at: number, obj: any): number {
    const all = map.layerObjects(layer);
    const count = all.length;
    const start = Math.min(at, count);
    const after = all.slice(start).map(specOf);
    for (let i = count - 1; i >= start; i--) map.removeObject(layer, i);
    const idx = map.addObject(layer, obj);
    for (const o of after) map.addObject(layer, o);
    return idx;
}

/** The map's size and every tile layer's tiles (null for an object layer), for the history. */
export function snapshotTiles(): MapOp {
    // With each its width: a layer's rows are as long as it is wide, which may not be the map's width
    const layers = map.layers().map((_, idx) => dev.layerTiles(idx));
    return { type: 'resize', w: map.width(), h: map.height(), layers };
}

/** Where the objects of each layer are, for the history. */
export function objectPlaces(): { x: number; y: number }[][] {
    return map.layers().map((_, li) => {
        return isObjectLayer(li) ? map.layerObjects(li).map(({ x, y }) => ({ x, y })) : [];
    });
}

/** Move every object of the map, the tiles selected and the view by so many tiles. */
export function shiftMap(x: number, y: number): void {
    for (let li = 0; li < map.layers().length; li++) {
        if (!isObjectLayer(li)) continue;
        map.layerObjects(li).forEach((obj, at) => {
            map.setObject(li, at, { x: obj.x + x * tileW(), y: obj.y + y * tileH() });
        });
    }
    const sel = st.mapSelRect;
    if (sel) {
        st.mapSelRect = { x0: sel.x0 + x, y0: sel.y0 + y, x1: sel.x1 + x, y1: sel.y1 + y };
    }
    st.mapCamX += x;
    st.mapCamY += y;
}

/** Put a layer at index `to`; it stays shown or hidden, and chosen. */
export function shiftLayer(from: number, to: number): void {
    if (from === to || !dev.moveLayer(from, to)) return;
    ensureLayerVis(map.layers().length);
    const chosen = st.mapLayer;
    const [vis] = st.mapLayerVis.splice(from, 1);
    st.mapLayerVis.splice(to, 0, vis);
    if (chosen === from) st.mapLayer = to;
    else if (from < chosen && to >= chosen) st.mapLayer = chosen - 1;
    else if (from > chosen && to <= chosen) st.mapLayer = chosen + 1;
    st.mapObjSel = -1;
}

/** Apply a single undo/redo op — handles tile ops and layer structural ops. */
export function applyMapOp(op: MapOp): MapOp {
    if (op.type === 'resize') {
        const now = snapshotTiles();
        map.resize(op.w, op.h);
        for (let li = 0; li < op.layers.length; li++) {
            const kept = op.layers[li];
            if (kept) dev.setLayerTiles(li, kept.tiles, kept.w);
        }
        if (op.shift) {
            now.shift = { x: -op.shift.x, y: -op.shift.y };
            now.places = objectPlaces();
            shiftMap(op.shift.x, op.shift.y);
            // Just where they were: what is added and taken away again can differ by a rounding
            const places: ReturnType<typeof objectPlaces> = op.places ?? [];
            places.forEach((layer, li) => {
                layer.forEach((place, at) => map.setObject(li, at, place));
            });
        }
        st.mapCamX = clamp(st.mapCamX, 0, Math.max(0, map.width() - 1));
        st.mapCamY = clamp(st.mapCamY, 0, Math.max(0, map.height() - 1));
        return now;
    }
    if (op.type === 'rooms') {
        const now = dev.roomSize();
        dev.setRoomSize(op.w, op.h);
        return { type: 'rooms', ...now };
    }
    if (op.type === 'tiles') {
        const now = dev.layerTiles(op.layer);
        dev.setLayerTiles(op.layer, op.tiles, op.w);
        return { type: 'tiles', layer: op.layer, ...now };
    }
    if (op.type === 'addLayer') {
        const { idx } = op;
        const spec = layerSpec(idx);
        const vis = isLayerVisible(idx);
        map.removeLayer(idx);
        if (idx < st.mapLayerVis.length) st.mapLayerVis.splice(idx, 1);
        // The layer chosen stays so; for the one that goes, it is the one under it
        if (idx <= st.mapLayer) st.mapLayer = Math.max(0, st.mapLayer - 1);
        st.mapObjSel = -1;
        return { type: 'removeLayer', idx, name: spec?.name ?? 'Layer', spec, vis };
    }
    if (op.type === 'removeLayer') {
        const newIdx = op.spec ? insertLayer(op.idx, op.spec) : map.addLayer(op.name);
        if (newIdx >= 0) {
            // The layer is shown or hidden as it was, and the ones above keep theirs
            ensureLayerVis(newIdx);
            st.mapLayerVis.splice(newIdx, 0, op.vis ?? true);
            ensureLayerVis(map.layers().length);
            st.mapLayer = newIdx;
        }
        return { type: 'addLayer', idx: newIdx >= 0 ? newIdx : 0, name: op.name };
    }
    if (op.type === 'renameLayer') {
        const name = map.layers()[op.idx] ?? '';
        map.renameLayer(op.idx, op.name);
        return { type: 'renameLayer', idx: op.idx, name };
    }
    if (op.type === 'moveLayer') {
        shiftLayer(op.from, op.to);
        return { type: 'moveLayer', from: op.to, to: op.from };
    }
    if (op.type === 'addObj') {
        // The whole object as it is now, so undoing the removal brings all of it back
        const obj = objectSpec(op.layer, op.idx) ?? op.obj;
        map.removeObject(op.layer, op.idx);
        st.mapObjSel = -1;
        return { type: 'removeObj', layer: op.layer, idx: op.idx, obj };
    }
    if (op.type === 'removeObj') {
        const idx = insertObject(op.layer, op.idx, op.obj);
        st.mapObjSel = idx;
        return { type: 'addObj', layer: op.layer, idx: idx >= 0 ? idx : 0, obj: op.obj };
    }
    if (op.type === 'editObj') {
        const now: any = map.layerObjects(op.layer)[op.idx] ?? {};
        const was: Record<string, unknown> = {};
        for (const name of Object.keys(op.was)) was[name] = now[name];
        map.setObject(op.layer, op.idx, op.was);
        objectsChanged();
        return { type: 'editObj', layer: op.layer, idx: op.idx, was };
    }
    map.set(op.x, op.y, op.prev, op.layer);
    return { x: op.x, y: op.y, layer: op.layer, prev: op.next, next: op.prev };
}

/** The most tiles a stroke keeps one by one; past it, it keeps the layer as it was. */
export const STROKE_EDITS_MAX = 20000;

/** Record a tile layer as it is now, every tile of it, before more than a few are set. */
export function recordLayer(layer: number): void {
    const kept = dev.layerTiles(layer);
    if (kept) record(mapHist, { type: 'tiles', layer, ...kept });
}

/**
 * Record a tile of the layer about to be set. A stroke that goes over a great
 * many, as a fill of a large map does, keeps the whole layer instead: a
 * million edits would fill the heap.
 */
export function recordTile(x: number, y: number, layer: number, prev: number, next: number): void {
    const { pending } = mapHist;
    if (pending[0]?.type === 'tiles' && pending[0].layer === layer) return;
    record(mapHist, { x, y, layer, prev, next });
    if (pending.length !== STROKE_EDITS_MAX) return;
    if (pending.some((op) => op.type !== undefined || op.layer !== layer)) return;
    const kept = dev.layerTiles(layer);
    if (!kept) return;
    for (let i = pending.length - 1; i >= 0; i--) {
        const op = pending[i];
        kept.tiles[op.y * kept.w + op.x] = op.prev;
    }
    // The same list: a selection that is lifted knows its stroke by it
    pending.length = 0;
    pending.push({ type: 'tiles', layer, ...kept });
}

/** Undo the stroke being drawn, which is not yet in the history. */
export function revertStroke() {
    const { pending } = mapHist;
    if (pending.length === 0) return;
    mapHist.pending = [];
    for (let i = pending.length - 1; i >= 0; i--) applyMapOp(pending[i]);
    pushAsset('map');
}
