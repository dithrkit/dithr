// ─── The objects of a scene ──────────────────────────────────────────────────
//
// What the Object tool and the OBJECT pane do to them, and how they are marked
// in the view: each has a box, as large as its picture, or a small one round the
// point where it is when it has none. Those that give light are lamps.

import { fitName, numberedName } from './fit_name.js';
import { clamp, status } from './helpers.js';
import { editObject, noteObject, settleScene, specOf } from './scene_history.js';
import type { ObjectSpec } from './scene_history.js';
import { beginMove } from './scene_move.js';
import { distanceTo, drawBox, isAbove, levelTo, lookAxis, lookTo, pointOn } from './scene_view.js';
import type { Vec } from './scene_view.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The longest name and type an object has, in bytes. */
export const OBJECT_TEXT_MAX = 63;

/** The most objects a scene has, and the most of them that give light: as CONSOLE_MAX_SCENE_OBJECTS. */
const MOST_OBJECTS = 1024;
const NO_LIGHTS = 'At most 128 objects can give light';

/** How far apart the places are that a drag puts an object in, in cells. */
const STEP = 0.5;

/** The box of an object with no picture: how large. */
const POINT_SIZE = 0.5;

/** How far behind a face an object is still seen, in cells: a lamp may be just inside a wall. */
const BEHIND = 1;

/** The most boxes and names that are drawn, of the objects nearest. */
const MOST_BOXES = 200;
const MOST_NAMES = 40;

/** How much light a lamp gives to start with. */
export const FIRST_LIGHT = 200;

/** Of a picture's height, where its light is when nothing says. */
const LIGHT_AT = 0.75;

/** The objects, read once a frame. */
let readAt = -1;
let read: DithrSceneObject[] = [];

export function sceneObjects(): DithrSceneObject[] {
    if (readAt !== sys.frame()) {
        readAt = sys.frame();
        read = scene.objects();
    }
    return read;
}

/** The objects are not as they were read this frame. */
export function objectsRead(): void {
    readAt = -1;
}

/** The object chosen, or null. */
export function objectChosen(): DithrSceneObject | null {
    return sceneObjects()[st.sceneObject] ?? null;
}

/** A number as an object's file has it: without what is lost when the engine keeps it in less. */
export function shortNumber(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Where the light of an object with such a picture is, unless it says. */
function usualLight(tile: number, high: number): number {
    return tile > 0 ? high * LIGHT_AT : 0;
}

/** Change the object chosen. Its light stays where the lamp in its picture is, if it was there. */
export function changeObject(to: Partial<ObjectSpec>): void {
    const now = objectChosen();
    if (!now) return;
    const all = { ...to };
    if (to.name !== undefined) all.name = fitName(to.name, OBJECT_TEXT_MAX);
    if (to.type !== undefined) all.type = fitName(to.type, OBJECT_TEXT_MAX);
    if (to.lightY === undefined && (to.tile !== undefined || to.h !== undefined)) {
        if (now.lightY === usualLight(now.tile, now.h)) {
            all.lightY = usualLight(to.tile ?? now.tile, to.h ?? now.h);
        }
    }
    if (!editObject(all)) {
        status(to.light ? NO_LIGHTS : 'An object cannot be that');
    }
    objectsRead();
}

/** Choose an object, or none with -1. */
export function chooseObject(id: number): void {
    settleScene();
    objectsRead();
    st.sceneObject = id;
}

/** Add an object where the foot of its picture is to be: a copy of `like`, or one with nothing. */
export function addObject([x, y, z]: Vec, like: ObjectSpec | null): void {
    settleScene();
    objectsRead();
    const id = dev.addSceneObject();
    if (id < 0) {
        status(`A scene has at most ${MOST_OBJECTS} objects`);
        return;
    }
    const taken = sceneObjects().map((obj) => obj.name);
    const name = numberedName(like?.name || 'obj', taken, OBJECT_TEXT_MAX, 1);
    if (!scene.setObject(id, { ...(like ?? {}), name, x, y, z })) {
        // A lamp too many
        dev.removeSceneObject(id);
        status(NO_LIGHTS);
        return;
    }
    const spec = specOf(id);
    if (spec) noteObject(id, spec, true);
    objectsRead();
    st.sceneObject = id;
    status(`Added ${name}`);
}

/** Delete the object chosen. */
export function deleteObject(): void {
    settleScene();
    const id = st.sceneObject;
    const spec = specOf(id);
    if (!spec) return;
    dev.removeSceneObject(id);
    noteObject(id, spec, false);
    objectsRead();
    st.sceneObject = -1;
    status(`Deleted ${spec.name || 'an object'}`);
}

// ─── In the view ─────────────────────────────────────────────────────────────

/** The box an object is marked with. */
function boxOf({ x, y, z, tile, w, h }: DithrSceneObject): { low: Vec; high: Vec } {
    const wide = (tile > 0 ? w : POINT_SIZE) / 2;
    const foot = tile > 0 ? y : y - POINT_SIZE / 2;
    return {
        low: [x - wide, foot, z - wide],
        high: [x + wide, foot + (tile > 0 ? h : POINT_SIZE), z + wide],
    };
}

/** Where an object shows on the screen; null behind the camera. */
function rectOf(obj: DithrSceneObject): DithrRect | null {
    const { low, high } = boxOf(obj);
    const foot = scene.project(obj.x, low[1], obj.z);
    const head = scene.project(obj.x, high[1], obj.z);
    if (!foot || !head) return null;
    const wide = (high[0] - low[0]) * foot.scale;
    // From above a picture is as tall as from the side, since it turns to the camera
    const tall = Math.max((high[1] - low[1]) * foot.scale, foot.y - head.y);
    return { x: foot.x - wide / 2, y: foot.y - tall, w: wide, h: tall };
}

/** Whether what is at a pixel hides an object. */
function hidden(obj: DithrSceneObject, px: number, py: number): boolean {
    const face = scene.pick(Math.round(px), Math.round(py));
    return face !== undefined && face.dist < distanceTo([obj.x, obj.y, obj.z]) - BEHIND;
}

/** The object under a pixel, by its id: the nearest that nothing hides, or -1. */
export function objectUnder(px: number, py: number): number {
    let best = -1;
    let least = Infinity;
    for (const obj of sceneObjects()) {
        const rect = isAbove(obj.y) ? null : rectOf(obj);
        if (!rect || px < rect.x - 2 || px > rect.x + rect.w + 2) continue;
        if (py < rect.y - 2 || py > rect.y + rect.h + 2) continue;
        const far = distanceTo([obj.x, obj.y, obj.z]);
        if (far >= least || hidden(obj, px, py)) continue;
        least = far;
        best = obj.id;
    }
    return best;
}

/** A press of the Object tool: the one there is chosen, and a drag moves it. None is with no one there. */
export function takeObject(px: number, py: number, up: boolean): void {
    chooseObject(objectUnder(px, py));
    const obj = objectChosen();
    if (!obj) return;
    const was: Vec = [obj.x, obj.y, obj.z];
    // By the height it is taken at, so that it stays under the pointer
    const side = lookAxis();
    const height = pointOn(px, py, side, was[side])?.[1] ?? was[1];
    beginMove([px, py], [was[0], height, was[2]], was, STEP, up, (to) => {
        const now = objectChosen();
        // One that is further out in its file stays so, but for the way it is dragged
        const [x, y, z] = to.map((at, axis) => (at === was[axis] ? at : clamp(at, -64, 128)));
        if (now && (now.x !== x || now.y !== y || now.z !== z)) changeObject({ x, y, z });
    });
}

/** Have an object in sight, as when it is chosen in the list. */
export function showObject(id: number, view: DithrRect): void {
    const obj = sceneObjects()[id];
    if (!obj) return;
    levelTo(obj.y);
    const at = scene.project(obj.x, obj.y, obj.z);
    const inside =
        at && at.x > view.x && at.x < view.x + view.w && at.y > view.y && at.y < view.y + view.h;
    if (!inside) lookTo([obj.x, obj.y, obj.z]);
}

/** Whether any of a rect is in the view. */
function seen(rect: DithrRect, view: DithrRect): boolean {
    return (
        rect.x < view.x + view.w &&
        rect.x + rect.w > view.x &&
        rect.y < view.y + view.h &&
        rect.y + rect.h > view.y
    );
}

/** Draw the boxes of the objects, and the names of those that nothing hides. */
export function drawObjectMarks(view: DithrRect, under: number): void {
    const colOf = (id: number): number =>
        id === st.sceneObject ? kit.theme.mark1 : id === under ? kit.theme.text : kit.theme.mark5;
    const near = sceneObjects()
        .filter((obj) => obj.id === st.sceneObject || !isAbove(obj.y))
        .map((obj) => ({ obj, far: distanceTo([obj.x, obj.y, obj.z]) }))
        .sort((a, b) => a.far - b.far)
        .slice(0, MOST_BOXES)
        .flatMap(({ obj }) => {
            const rect = rectOf(obj);
            return rect && seen(rect, view) ? [{ obj, rect }] : [];
        });
    for (const { obj } of near) {
        const { low, high } = boxOf(obj);
        drawBox(low, high, colOf(obj.id));
    }
    const named = near.filter(({ obj }) => obj.name !== '').slice(0, MOST_NAMES);
    // The nearest last, over the others
    for (const { obj, rect } of named.reverse()) {
        const marked = obj.id === st.sceneObject || obj.id === under;
        if (!marked && hidden(obj, rect.x + rect.w / 2, rect.y + rect.h / 2)) continue;
        const text = kit.cutText(obj.name, 16 * kit.charW());
        const wide = kit.textW(text) + 4;
        const box = {
            x: Math.round(rect.x + (rect.w - wide) / 2),
            y: Math.round(rect.y) - kit.size.line,
            w: wide,
            h: kit.size.line - 2,
        };
        kit.fill(box, kit.theme.back);
        kit.label({ ...box, x: box.x + 2, w: wide }, text, { col: colOf(obj.id) });
    }
}
