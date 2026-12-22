// ─── The layers of the map shown ─────────────────────────────────────────────
//
// What the LAYERS pane and its keys do to a layer. Each can be undone
// (map_history.ts). A selection that floats over the map is put down before
// any of them is called: it belongs to the layer it was lifted from.

import { fitName } from './fit_name.js';
import { status } from './helpers.js';
import {
    ensureLayerVis,
    insertLayer,
    isLayerVisible,
    isObjectLayer,
    layerSpec,
    mapCommit,
    mapHist,
    shiftLayer,
} from './map_history.js';
import { TOOL_OBJ, TOOL_PEN } from './map_tiles.js';
import { st } from './state.js';
import { record } from './stroke_history.js';

/** The longest name a layer has, in characters. */
export const LAYER_NAME_MAX = 31;

/** Whether the map has room for another layer. */
export function layerRoom(): boolean {
    return map.layers().length < sys.limit('max_map_layers');
}

/** Choose a layer; the object tool goes with the kind of layer. */
export function chooseLayer(idx: number): void {
    if (idx === st.mapLayer) return;
    st.mapLayer = idx;
    st.mapObjSel = -1;
    // Nothing is drawn on from one layer to another
    st.mapObjDrag = null;
    st.mapRectAnchor = null;
    if (st.mapTool === TOOL_OBJ && !isObjectLayer(idx)) st.mapTool = TOOL_PEN;
}

/** Show a layer or hide it. This is not part of the map, and not undone. */
export function showLayer(idx: number, shown: boolean): void {
    ensureLayerVis(map.layers().length);
    st.mapLayerVis[idx] = shown;
}

/** A name no layer has: `stem 2`, `stem 3`, and so on, or the stem itself. */
function freeName(stem: string): string {
    const taken = map.layers();
    let name = stem.slice(0, LAYER_NAME_MAX);
    for (let count = 2; taken.includes(name); count++) {
        const end = ` ${count}`;
        name = stem.slice(0, LAYER_NAME_MAX - end.length) + end;
    }
    return name;
}

/** Add an empty layer over the others, and choose it. */
export function newLayer(objects: boolean): void {
    if (!layerRoom()) {
        status(`A map has at most ${sys.limit('max_map_layers')} layers`);
        return;
    }
    const name = freeName(objects ? 'Objects' : `Layer ${map.layers().length + 1}`);
    const idx = objects ? map.addObjectLayer(name) : map.addLayer(name);
    if (idx < 0) {
        status('There is no room for a layer: the maps are too large');
        return;
    }
    record(mapHist, { type: 'addLayer', idx, name });
    mapCommit();
    ensureLayerVis(idx);
    st.mapLayerVis[idx] = true;
    chooseLayer(idx);
    if (objects) st.mapTool = TOOL_OBJ;
    status(`Added ${name}`);
}

/** Make a second layer of the one chosen, over it, and choose it. */
export function duplicateLayer(): void {
    const spec = layerSpec(st.mapLayer);
    const at = st.mapLayer + 1;

    if (!spec) return;
    if (!layerRoom()) {
        status(`A map has at most ${sys.limit('max_map_layers')} layers`);
        return;
    }
    spec.name = freeName(spec.name);
    const shown = isLayerVisible(st.mapLayer);
    if (insertLayer(at, spec) < 0) {
        status('There is no room for a layer: the maps are too large');
        return;
    }
    record(mapHist, { type: 'addLayer', idx: at, name: spec.name });
    mapCommit();
    ensureLayerVis(at);
    st.mapLayerVis.splice(at, 0, shown);
    chooseLayer(at);
    status(`Added ${spec.name}`);
}

/** Delete the layer chosen, with what is on it. A map keeps one layer. */
export function deleteLayer(): void {
    const at = st.mapLayer;
    const spec = layerSpec(at);
    const count = map.layers().length;

    if (!spec || count < 2) return;
    const vis = isLayerVisible(at);
    map.removeLayer(at);
    record(mapHist, { type: 'removeLayer', idx: at, name: spec.name, spec, vis });
    mapCommit();
    if (at < st.mapLayerVis.length) st.mapLayerVis.splice(at, 1);
    st.mapLayer = -1;
    chooseLayer(Math.min(at, count - 2));
    status(`Deleted ${spec.name}`);
}

/** Put a layer at another place in the stack: index `to` once it is taken out. */
export function moveLayer(from: number, to: number): void {
    const count = map.layers().length;
    if (from === to || to < 0 || to >= count) return;
    shiftLayer(from, to);
    record(mapHist, { type: 'moveLayer', from: to, to: from });
    mapCommit();
}

/** Give the layer chosen another name; says what is wrong with it, or ''. */
export function renameLayer(text: string): string {
    const name = fitName(text.trim(), LAYER_NAME_MAX);
    const was = map.layers()[st.mapLayer];

    if (name === '') return 'Give it a name';
    if (name === was) return '';
    map.renameLayer(st.mapLayer, name);
    record(mapHist, { type: 'renameLayer', idx: st.mapLayer, name: was });
    mapCommit();
    status(`${was} is now ${name}`);
    return '';
}
