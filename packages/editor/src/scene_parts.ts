// ─── The parts of a scene ────────────────────────────────────────────────────
//
// What the Part tool, the PART pane and the buttons of PARTS do: make a part,
// copy it, take it away, and say where it stands. A part may stand in many
// places; one of them is chosen, and that is the one that is moved and turned.

import { numberedName } from './fit_name.js';
import { clamp, status } from './helpers.js';
import { SCENE_NAME_MAX, SCENE_SIZE_MAX } from './scene_files.js';
import { editPart, notePart, settleScene } from './scene_history.js';
import { beginMove } from './scene_move.js';
import { camera, drawBox, gridLevel, partChosen, partsChanged, sceneParts } from './scene_view.js';
import type { Face, Vec } from './scene_view.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** Why a part cannot have a place or a size. */
export const NO_ROOM = `There is no room for it: a scene is at most ${SCENE_SIZE_MAX.join(' x ')}`;

/** The place chosen of the part chosen, by its number; -1 when that part stands nowhere. */
export function placeChosen(): number {
    const count = partChosen()?.places.length ?? 0;
    st.scenePlace = clamp(st.scenePlace, 0, Math.max(0, count - 1));
    return count > 0 ? st.scenePlace : -1;
}

/** How many cells a part is across, up and deep where it is turned so. */
export function sizeAt(part: DevScenePart, turn: number): Vec {
    return turn % 2 === 1 ? [part.d, part.h, part.w] : [part.w, part.h, part.d];
}

/** A place as near to the one asked for as the scene has room for. */
function inScene(part: DevScenePart, [x, y, z, turn]: DevScenePlace): DevScenePlace {
    const size = sizeAt(part, turn);
    const fit = (at: number, axis: number): number =>
        clamp(Math.round(at), 0, SCENE_SIZE_MAX[axis] - size[axis]);
    return [fit(x, 0), fit(y, 1), fit(z, 2), turn];
}

/** Put the part chosen somewhere else, in the place chosen. */
export function putPlace(to: DevScenePlace): void {
    const part = partChosen();
    const at = placeChosen();
    if (!part || at < 0) return;
    const places = part.places.map((place, idx) => (idx === at ? inScene(part, to) : place));
    if (!editPart(st.scenePart, { places })) status(NO_ROOM);
    partsChanged();
}

/** Turn it a number of quarters to the left, about its middle as near as the cells allow. */
export function turnPlace(quarters: number): void {
    const part = partChosen();
    const place = part?.places[placeChosen()];
    if (!part || !place) return;
    const [x, y, z, was] = place;
    const turn = (was + quarters) & 3;
    const from = sizeAt(part, was);
    const to = sizeAt(part, turn);
    const half = (axis: number): number => Math.trunc((from[axis] - to[axis]) / 2);
    putPlace([x + half(0), y, z + half(2), turn]);
}

/** Have the part chosen stand in one more place, which is then the one chosen. */
export function addPlace(to: DevScenePlace): void {
    const part = partChosen();
    if (!part) return;
    settleScene();
    if (!editPart(st.scenePart, { places: [...part.places, inScene(part, to)] })) {
        status(NO_ROOM);
        return;
    }
    settleScene();
    partsChanged();
    st.scenePlace = part.places.length;
    status(`${part.name} stands in ${part.places.length + 1} places`);
}

/** Take the place chosen from the part: it stands in one less. */
export function removePlace(): void {
    const part = partChosen();
    const at = placeChosen();
    if (!part || part.places.length < 2) return;
    settleScene();
    editPart(st.scenePart, { places: part.places.filter((_, idx) => idx !== at) });
    settleScene();
    partsChanged();
}

/** What a part turns about in its own cells: x and z from its corner. */
export function pivotOf({ pivot, w, d }: DevScenePart): [number, number] {
    return [pivot[0] ?? w / 2, pivot[1] ?? d / 2];
}

/** Have the part chosen turn about something else; null is its middle. */
export function putPivot(pivot: DevScenePivot): void {
    if (editPart(st.scenePart, { pivot })) partsChanged();
}

/** Where a part that stands in a place has a point of its own cells, over the ground. */
export function inPlace(
    part: DevScenePart,
    [px, , pz, turn]: DevScenePlace,
    at: [number, number],
): number[] {
    let [x, z] = at;
    for (let done = 0; done < turn; done++) [x, z] = [z, sizeAt(part, done)[0] - x];
    return [px + x, pz + z];
}

/** The point of its own cells that a part has at a point over the ground: what inPlace is given. */
export function fromPlace(
    part: DevScenePart,
    [px, , pz, turn]: DevScenePlace,
    at: [number, number],
): number[] {
    let [x, z] = [at[0] - px, at[1] - pz];
    for (let left = turn - 1; left >= 0; left--) [x, z] = [sizeAt(part, left)[0] - z, x];
    return [x, z];
}

/** A place next to one, for what is made from it: to its right, or its left, where there is room. */
export function besidePlace(part: DevScenePart, [x, y, z, turn]: DevScenePlace): DevScenePlace {
    const [wide] = sizeAt(part, turn);
    const right = x + 2 * wide <= SCENE_SIZE_MAX[0];
    return [right ? x + wide : Math.max(0, x - wide), y, z, turn];
}

/** A name that no part has: of the kind `name`, with a number after it. */
export function freePartName(name: string): string {
    return numberedName(
        name,
        sceneParts().map((part) => part.name),
        SCENE_NAME_MAX,
        2,
    );
}

/** Why a part cannot have a name, or ''. `at` is its number, -1 for one that is not made yet. */
export function partNameProblem(name: string, at: number): string {
    if (name === '') return 'Give it a name';
    if (encodeURIComponent(name).replace(/%../g, 'x').length > SCENE_NAME_MAX) {
        return 'That name is too long';
    }
    return sceneParts().some((part, idx) => idx !== at && part.name === name)
        ? `There is a part ${name}`
        : '';
}

/** Choose a part, and the first of its places. */
export function choosePart(at: number): void {
    settleScene();
    if (at !== st.scenePart) st.scenePlace = 0;
    st.scenePart = at;
}

/** Choose the part just added, and note it in the history. */
function added(at: number): void {
    const text = dev.scenePartText(at);
    if (text !== null) notePart(at, text, true);
    partsChanged();
    choosePart(at);
}

/** Make an empty part on the grid, in the middle of what is seen. Says what stopped it, or ''. */
export function newPart(text: string, size: readonly number[]): string {
    const name = text.trim();
    const why = partNameProblem(name, -1);
    if (why) return why;
    settleScene();
    const cam = camera();
    const fit = (at: number, axis: number): number =>
        clamp(Math.round(at), 0, SCENE_SIZE_MAX[axis] - size[axis]);
    const at = [fit(cam.x - size[0] / 2, 0), fit(gridLevel(), 1), fit(cam.z - size[2] / 2, 2)];
    const made = dev.addScenePart(JSON.stringify({ name, size, at: [at] }));
    if (made < 0) return 'The scene has no room for a part of that size';
    added(made);
    status(`Made ${name}: blocks go inside it`);
    return '';
}

/** The text of a part with other places: a copy of one that stands in many is to stand in one. */
function withPlaces(text: string, places: DevScenePlace[]): string {
    // Each is on a line of its own, which no text in the part can be: a new line in that is written \n
    return text
        .replace(/,\n *"at": [^\n]*\](?=,?\n)/, '')
        .replace(/\n *"size": \[[^\]\n]*\]/, (size) => `${size}, "at": ${JSON.stringify(places)}`);
}

/** Make another part like the one chosen, next to it. */
export function copyPart(): void {
    settleScene();
    const part = partChosen();
    const text = dev.scenePartText(st.scenePart);
    if (!part || text === null) return;
    const name = freePartName(part.name);
    const place = part.places[placeChosen()];
    const at = place ? [besidePlace(part, place)] : [];
    const made = dev.addScenePart(withPlaces(text, at), st.scenePart + 1, name);
    if (made < 0) {
        status('The scene has no room for another part of that size');
        return;
    }
    added(made);
    st.scenePlace = 0;
    status(`Made ${name}`);
}

/** Take the part chosen out of the scene. */
export function deletePart(): void {
    settleScene();
    const part = partChosen();
    const text = dev.scenePartText(st.scenePart);
    if (!part || text === null) return;
    const at = st.scenePart;
    dev.removeScenePart(at);
    notePart(at, text, false, part.hidden);
    partsChanged();
    st.scenePlace = 0;
    status(`Deleted ${part.name}`);
}

// ─── The Part tool ───────────────────────────────────────────────────────────

/** The mark of what a part turns about: how far it goes over the part, and aside. */
const PIVOT_OVER = 0.5;
const PIVOT_ARM = 0.25;

/** The box a part takes up where it stands: that of its cells, and with one place its loose faces too. */
function boxAt(part: DevScenePart, [x, y, z, turn]: DevScenePlace): { low: Vec; high: Vec } {
    if (part.places.length === 1) {
        return {
            low: [part.left, part.bottom, part.back],
            high: [part.right, part.top, part.front],
        };
    }
    const size = sizeAt(part, turn);
    return { low: [x, y, z], high: [x + size[0], y + size[1], z + size[2]] };
}

/** The place of a part that a point of the scene is in, or is nearest to; where two are, `first`. */
export function nearestPlace(part: DevScenePart, at: Vec, first: number): number {
    const offTo = (place: DevScenePlace): number => {
        const { low, high } = boxAt(part, place);
        return at.reduce(
            (sum, value, axis) =>
                sum + Math.max(0, low[axis] - value) + Math.max(0, value - high[axis]),
            0,
        );
    };
    let best = first;
    part.places.forEach((place, idx) => {
        if (offTo(place) < offTo(part.places[best])) best = idx;
    });
    return best;
}

/** Which of its places a part has a face in. */
function placeOf({ hit, part, flat }: Face): number {
    const what = sceneParts()[part];
    if (flat || !what) return flat?.place ?? 0;
    return nearestPlace(what, [hit.cx, hit.cy, hit.cz], 0);
}

/** A press of the Part tool on a face: its part is the one chosen, and a drag moves it. */
export function takePart(face: Face, px: number, py: number, up: boolean): void {
    choosePart(face.part);
    st.scenePlace = placeOf(face);
    const place = partChosen()?.places[placeChosen()];
    if (!place) return;
    const [x, y, z, turn] = place;
    const { hit } = face;
    beginMove([px, py], [hit.x, hit.y, hit.z], [x, y, z], 1, up, (to) => putPlace([...to, turn]));
}

/** A Shift+press: the part chosen stands there too, with its middle on that cell. */
export function standPart([x, y, z]: Vec): void {
    const part = partChosen();
    if (!part) return;
    const turn = part.places[placeChosen()]?.[3] ?? 0;
    const size = sizeAt(part, turn);
    addPlace([x - Math.floor(size[0] / 2), y, z - Math.floor(size[2] / 2), turn]);
}

/** Draw the boxes of the part chosen, and of the one under the pointer. */
export function drawPartMarks(under: Face | null): void {
    const box = (part: DevScenePart, place: DevScenePlace | undefined, col: number): void => {
        if (!place) return;
        const { low, high } = boxAt(part, place);
        drawBox(low, high, col);
    };
    const over = under && sceneParts()[under.part];
    if (under && over) box(over, over.places[placeOf(under)], kit.theme.text);
    const part = partChosen();
    if (!part || part.hidden) return;
    const at = placeChosen();
    part.places.forEach((place, idx) => {
        if (idx !== at) box(part, place, kit.theme.mark5);
    });
    const place = part.places[at];
    if (!place) return;
    box(part, place, kit.theme.mark1);
    // What it turns about: an upright line, with a cross where it stands
    const [x, z] = inPlace(part, place, pivotOf(part));
    const low = place[1];
    const col = kit.theme.warning;
    dev.sceneLine(x, low, z, x, low + part.h + PIVOT_OVER, z, col);
    for (const y of [low, low + part.h]) {
        dev.sceneLine(x - PIVOT_ARM, y, z, x + PIVOT_ARM, y, z, col);
        dev.sceneLine(x, y, z - PIVOT_ARM, x, y, z + PIVOT_ARM, col);
    }
}
