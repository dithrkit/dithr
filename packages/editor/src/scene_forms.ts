// ─── The PART, OBJECT, SELECT and FLAT panes ─────────────────────────────────
//
// They lie in the place of BLOCK while the Part, the Object, the Select or the Flat tool is
// chosen.
// Each change is made as it is drawn, and seen in the view at once.

import { MOD_NAME, status } from './helpers.js';
import { ICONS } from './icons.js';
import { drawProps, propsHeight, typeList } from './object_form.js';
import { paneRow } from './pane_layout.js';
import { FLAT_EDGE } from './scene_flat_shape.js';
import { flatPlace, moveFlat, showFlatBehind, turnFlat, turnNextFlat } from './scene_flats.js';
import { dropPending, editPart, objectKey } from './scene_history.js';
import {
    FIRST_LIGHT,
    OBJECT_TEXT_MAX,
    changeObject,
    objectChosen,
    objectsRead,
    shortNumber,
} from './scene_objects.js';
import { LABEL_W, drawBlockRows, drawWell, footRow, tileText } from './scene_panes.js';
import {
    partNameProblem,
    pivotOf,
    placeChosen,
    putPivot,
    putPlace,
    turnPlace,
} from './scene_parts.js';
import { SCENE_NAME_MAX, SCENE_SIZE_MAX } from './scene_files.js';
import { hasCopied, moveSelected, selectBox, selectedBox } from './scene_select.js';
import { partChosen, partsChanged } from './scene_view.js';
import type { Vec } from './scene_view.js';
import { st } from './state.js';
import * as kit from '../../sdk/uikit/index.js';

/** The letter before each of the steppers of a place. */
const LETTER_W = 9;
const AXES = [
    { letter: 'X', name: 'To the right' },
    { letter: 'Y', name: 'Up' },
    { letter: 'Z', name: 'To the front' },
];
const SIZES = [
    { letter: 'W', name: 'Width' },
    { letter: 'H', name: 'Height' },
    { letter: 'D', name: 'Depth' },
];

/** The furthest a point is from the scene's corner here, or from a part's. */
const FAR = 128;

/** The next half of a cell up or down from a place, and steps of halves after that. */
function toHalf(value: number, steps: number): number {
    const halves = value * 2;
    return (steps > 0 ? Math.floor(halves) + steps : Math.ceil(halves) + steps) / 2;
}

/** Lines of text, for a pane with nothing chosen. */
function drawLines(body: DithrRect, lines: string[]): void {
    lines.forEach((line, at) => {
        const rect = { ...body, y: body.y + at * kit.size.line, h: kit.size.line };
        kit.label(rect, line, { kind: 'dim' });
    });
}

/** Three steppers in a row; gives the axis that changed and its number, or null. */
function drawPlace(
    id: string,
    row: DithrRect,
    values: readonly number[],
    opts: (axis: number) => Pick<kit.StepperOpts, 'min' | 'max' | 'move' | 'grain'>,
    disabled: boolean,
    axes = AXES,
): { axis: number; value: number } | null {
    const each = Math.floor((row.w - 2 * kit.size.gap) / 3);
    let changed: { axis: number; value: number } | null = null;
    axes.forEach(({ letter, name }, axis) => {
        const x = row.x + axis * (each + kit.size.gap);
        kit.label({ ...row, x, w: LETTER_W }, letter, { kind: 'dim' });
        const res = kit.stepper(
            `${id}${letter}`,
            { ...row, x: x + LETTER_W, w: each - LETTER_W },
            values[axis],
            { ...opts(axis), name, tip: 'In cells', live: true, disabled },
        );
        if (res.changed) changed = { axis, value: res.value };
    });
    return changed;
}

// ─── PART ────────────────────────────────────────────────────────────────────

/** The name typed for a part, while its field has the keys: half of one may be another's. */
let draft: { part: number; text: string; was: string } | null = null;

/** What scene.move turns the part about: a door about its hinge. */
function drawPivot(line: DithrRect, part: DevScenePart, disabled: boolean): void {
    const each = Math.floor((line.w - 2 * kit.size.gap) / 3);
    const now = pivotOf(part).map(shortNumber);
    const sides = [
        { id: 'scenePivotX', letter: 'X', name: 'To the right' },
        { id: 'scenePivotZ', letter: 'Z', name: 'To the front' },
    ];
    sides.forEach(({ id, letter, name }, at) => {
        const x = line.x + at * (each + kit.size.gap);
        kit.label({ ...line, x, w: LETTER_W }, letter, { kind: 'dim' });
        const box = { ...line, x: x + LETTER_W, w: each - LETTER_W };
        const res = kit.stepper(id, box, now[at], {
            min: -FAR,
            max: FAR,
            move: toHalf,
            grain: 0.01,
            name,
            tip: 'scene.move turns the part about this, in cells from its corner: a door at its hinge',
            live: true,
            disabled,
        });
        if (!res.changed) return;
        // Esc takes back what was typed: the middle is no number of its own
        if (key.btnp(key.ESCAPE)) {
            dropPending();
            partsChanged();
            return;
        }
        const [x0, z0] = part.pivot;
        putPivot(at === 0 ? [res.value, z0] : [x0, res.value]);
    });
    const middle = kit.button(
        'scenePivotMiddle',
        { ...line, x: line.x + 2 * (each + kit.size.gap), w: kit.buttonW('MIDDLE') },
        'MIDDLE',
        {
            name: 'Turn about its middle',
            tip: 'Also once it has another size',
            disabled: disabled || part.pivot.every((value) => value === null),
        },
    );
    if (middle.pressed) putPivot([null, null]);
}

/** What a press on PART asks for. */
export type PartAsk = 'copy' | 'delete' | 'place' | 'unplace';

/** Draw PART: what the part chosen is called, and where it stands. */
export function drawPartPane(rect: DithrRect, disabled: boolean): PartAsk | null {
    const { body } = kit.pane('scenePart', rect, 'PART');
    const part = partChosen();
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    let top = body.y;
    let ask: PartAsk | null = null;
    const row = (label: string): DithrRect => {
        const line = kit.formRow(paneRow(body, top), label, LABEL_W);
        top += step;
        return line;
    };

    if (!part) {
        drawLines(body, ['The scene has no part. + NEW under', 'PARTS makes one.']);
        return null;
    }
    const at = st.scenePart;
    if (draft && draft.part !== at) draft = null;
    const text = draft?.text ?? part.name;
    const why = partNameProblem(text, at);
    const field = kit.textField('scenePartName', row('Name'), text, {
        max: SCENE_NAME_MAX,
        hint: 'what scene.move finds it by',
        invalid: why !== '',
        disabled,
    });
    if (field.changed) {
        const was = draft?.was ?? part.name;
        draft = { part: at, text: field.text, was };
        const problem = partNameProblem(field.text, at);
        if (problem) status(problem);
        // With none that it can have it is called what it was, not half of what is typed
        if (editPart(at, { name: problem ? was : field.text })) partsChanged();
    }
    if (!field.focused || field.entered || field.cancelled) draft = null;

    const which = placeChosen();
    const place = part.places[which];
    const line = row('Place');
    if (place) {
        const [x, y, z, turn] = place;
        const to = drawPlace(
            'scenePart',
            line,
            [x, y, z],
            (axis) => ({ min: 0, max: SCENE_SIZE_MAX[axis] - 1 }),
            disabled,
        );
        if (to) {
            const next = [x, y, z];
            next[to.axis] = to.value;
            putPlace([next[0], next[1], next[2], turn]);
        }
    } else kit.label(line, 'nowhere', { kind: 'dim' });

    const turned = row('Turned');
    const turns = kit.choice('scenePartTurn', turned, ['0', '90', '180', '270'], place?.[3] ?? 0, {
        name: 'Turned to the left',
        key: 'R',
        tip: 'In degrees. R turns it a quarter more',
        disabled: disabled || !place,
    });
    if (turns.changed && place) turnPlace(turns.value - place[3]);

    const count = part.places.length;
    const stands = row('Stands');
    const wide = kit.stepperW(2);
    const now = kit.stepper('scenePartAt', { ...stands, w: wide }, count > 0 ? which + 1 : 0, {
        min: Math.min(1, count),
        max: count,
        name: 'Which of its places is moved',
        disabled: disabled || count < 2,
    });
    if (now.changed) st.scenePlace = now.value - 1;
    const note = `of ${count}`;
    const noteX = stands.x + wide + kit.size.gap;
    kit.label({ ...stands, x: noteX, w: kit.textW(note) }, note, { kind: 'dim' });
    const moreX = noteX + kit.textW(note) + kit.size.group;
    const moreW = kit.buttonW('+ PLACE');
    const more = kit.button('scenePartMore', { ...stands, x: moreX, w: moreW }, '+ PLACE', {
        name: 'Another place',
        tip: 'The same part once more: what you change in one changes in all. Or press with Shift where it goes',
        disabled,
    });
    if (more.pressed) ask = 'place';
    const less = kit.button(
        'scenePartLess',
        { ...stands, x: moreX + moreW + kit.size.gap, w: high },
        '',
        {
            icon: kit.CROSS_ICON,
            name: 'Take it from this place',
            disabled: disabled || count < 2,
        },
    );
    if (less.pressed) ask = 'unplace';

    const foot = footRow(body);
    // In a tab too low for it, what it turns about is left out
    if (top + high <= foot.y) drawPivot(row('Pivot'), part, disabled);
    const goneW = kit.buttonW('DELETE');
    const gone = kit.button('scenePartDelete', { ...foot, w: goneW }, 'DELETE', {
        kind: 'danger',
        name: 'Delete the part',
        key: 'Delete',
        tip: 'With all its blocks, wherever it stands',
        disabled,
    });
    if (gone.pressed) ask = 'delete';
    const copyAt = { ...foot, x: foot.x + goneW + kit.size.gap, w: kit.buttonW('DUPLICATE') };
    const copy = kit.button('scenePartCopy', copyAt, 'DUPLICATE', {
        name: 'Another part like it',
        tip: 'With blocks of its own',
        disabled,
    });
    if (copy.pressed) ask = 'copy';
    return ask;
}

// ─── SELECT ──────────────────────────────────────────────────────────────────

/** What a press on SELECT asks for. */
export type SelectAsk = 'fill' | 'paint' | 'turn' | 'copy' | 'paste' | 'clear';

/** Buttons beside each other; gives the one pressed. */
function drawButtons(
    row: DithrRect,
    buttons: { ask: SelectAsk; label: string; opts: kit.ButtonOpts }[],
): SelectAsk | null {
    let asked: SelectAsk | null = null;
    let { x } = row;
    for (const { ask, label, opts } of buttons) {
        const w = kit.buttonW(label);
        if (kit.button(`sceneSelect:${ask}`, { ...row, x, w }, label, opts).pressed) asked = ask;
        x += w + kit.size.gap;
    }
    return asked;
}

/** Draw SELECT: where the blocks selected are and what can be done to them, over the block that fills them. */
export function drawSelectPane(rect: DithrRect, disabled: boolean): SelectAsk | null {
    const { body } = kit.pane('sceneSelect', rect, 'SELECT');
    const step = kit.size.ctrl + kit.size.gap;
    const shown = selectedBox();
    const off = disabled || !shown;
    const foot = footRow(body);

    if (shown) {
        const { box, room } = shown;
        const end = (axis: number): number => room.low[axis] + room.size[axis];
        const at = kit.formRow(paneRow(body, body.y), 'Place', LABEL_W);
        const to = drawPlace(
            'sceneSelect',
            at,
            box.low,
            (axis) => ({ min: room.low[axis], max: end(axis) - box.size[axis] }),
            disabled,
        );
        if (to) {
            moveSelected(box.low.map((was, axis) => (axis === to.axis ? to.value : was)) as Vec);
        }
        const size = drawPlace(
            'sceneSelect',
            kit.formRow(paneRow(body, body.y + step), 'Size', LABEL_W),
            box.size,
            (axis) => ({ min: 1, max: end(axis) - box.low[axis] }),
            disabled,
            SIZES,
        );
        if (size) {
            const now = box.size.map((was, axis) => (axis === size.axis ? size.value : was));
            selectBox({ low: box.low, size: now as Vec });
        }
    } else drawLines(body, ['Drag over blocks, or over the grid,', 'to select what is there.']);

    const mod = MOD_NAME;
    const work = drawButtons(paneRow(body, body.y + 2 * step), [
        {
            ask: 'fill',
            label: 'FILL',
            opts: {
                name: 'Fill it',
                key: 'F',
                tip: 'Every cell gets the block you draw with',
                disabled: off,
            },
        },
        {
            ask: 'paint',
            label: 'PAINT',
            opts: {
                name: 'Paint the blocks',
                tip: 'With the tiles you draw with, on the sides that Paint says. They keep their shapes',
                disabled: off,
            },
        },
        {
            ask: 'turn',
            label: 'TURN',
            opts: {
                name: 'Turn the blocks',
                key: 'R',
                tip: 'A quarter to the left',
                disabled: off,
            },
        },
    ]);
    // In a tab too low for it, the block is chosen with the Block tool
    const top = body.y + 3 * step;
    if (top + 4 * step <= foot.y + 1) drawBlockRows(body, top, disabled);
    const keep = drawButtons(foot, [
        {
            ask: 'copy',
            label: 'COPY',
            opts: {
                name: 'Copy the blocks',
                key: `${mod}+C`,
                tip: `${mod}+X takes them away too`,
                disabled: off,
            },
        },
        {
            ask: 'paste',
            label: 'PASTE',
            opts: {
                name: 'Put the copy in the scene',
                key: `${mod}+V`,
                tip: 'In the middle of the view. With the key, where the pointer is',
                disabled: disabled || !hasCopied(),
            },
        },
        {
            ask: 'clear',
            label: 'DELETE',
            opts: {
                kind: 'danger',
                name: 'Take the blocks away',
                key: 'Delete',
                disabled: off,
            },
        },
    ]);
    return work ?? keep;
}

// ─── OBJECT ──────────────────────────────────────────────────────────────────

/** The largest picture of an object, in tiles. */
const MOST_TILES = 16;

/** The most light an object gives and the tint of it here, and how far it shines. */
const MOST_LIGHT = 999;
const MOST_REACH = 64;

/** Change the object chosen. With Esc what was typed is taken back, to more digits than are shown. */
function change(to: Parameters<typeof changeObject>[0]): void {
    if (key.btnp(key.ESCAPE)) {
        dropPending();
        objectsRead();
    } else changeObject(to);
}

/** Draw OBJECT: what the object chosen is. True when it is to be deleted. */
export function drawObjectPane(rect: DithrRect, disabled: boolean): boolean {
    const { body } = kit.pane('sceneObject', rect, 'OBJECT');
    const obj = objectChosen();
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    let top = body.y;

    if (!obj) return false;
    const row = (label: string): DithrRect => {
        const line = kit.formRow(paneRow(body, top), label, LABEL_W);
        top += step;
        return line;
    };
    const name = kit.textField('sceneObjName', row('Name'), obj.name, {
        max: OBJECT_TEXT_MAX,
        hint: 'what scene.object finds it by',
        disabled,
    });
    if (name.changed) change({ name: name.text });
    const types = typeList(row('Type'), obj.type, disabled);
    const type = kit.textField('sceneObjType', types.field, obj.type, {
        max: OBJECT_TEXT_MAX,
        hint: 'a kind, such as door',
        disabled,
    });
    if (types.picked !== null) change({ type: types.picked });
    else if (type.changed) change({ type: type.text });

    const at = [obj.x, obj.y, obj.z].map(shortNumber);
    const to = drawPlace(
        'sceneObj',
        row('Place'),
        at,
        () => ({ min: -FAR, max: FAR, move: toHalf, grain: 0.01 }),
        disabled,
    );
    if (to) change({ [['x', 'y', 'z'][to.axis]]: to.value });

    drawPicture(row('Tile'), obj, disabled);
    const foot = { ...footRow(body), w: kit.buttonW('DELETE') };
    // In a tab too low for them, its light and its properties are left out
    const lit = top + 2 * step <= foot.y;
    if (lit) drawLamp(row('Light'), row(''), obj, disabled);
    const propsRect = { x: body.x, y: top, w: body.w, h: foot.y - kit.size.gap - top };
    if (propsRect.h >= propsHeight(0)) {
        const props = drawProps(propsRect, objectKey(), obj, disabled);
        if (props) change({ props });
    } else {
        const noteX = foot.x + foot.w + kit.size.group;
        const note = lit ? 'Taller, it shows properties' : 'Taller, it shows light and properties';
        kit.label({ ...foot, x: noteX, w: body.x + body.w - noteX }, note, { kind: 'dim' });
    }
    return kit.button('sceneObjDelete', foot, 'DELETE', {
        kind: 'danger',
        name: 'Delete the object',
        key: 'Delete',
        disabled,
    }).pressed;
}

/** A letter or a word, and a stepper after it. */
export function numberAt(
    id: string,
    box: DithrRect,
    label: string,
    value: number,
    opts: kit.StepperOpts,
): number | null {
    const labelW = kit.textW(label) + 4;
    kit.label({ ...box, w: labelW }, label, { kind: 'dim' });
    const res = kit.stepper(id, { ...box, x: box.x + labelW, w: box.w - labelW }, value, {
        ...opts,
        live: true,
    });
    return res.changed ? res.value : null;
}

/** The tile of an object's picture, and how many of them it is across and up. */
function drawPicture(line: DithrRect, obj: DithrSceneObject, disabled: boolean): void {
    const high = kit.size.ctrl;
    const none = obj.tile === 0;
    drawWell(line.x, line.y, obj.tile, false);
    kit.tipOver(
        { ...line, w: high },
        tileText(obj.tile),
        'Press a tile on the sheet, or drag over some',
    );
    if (none) {
        const textX = line.x + high + kit.size.gap;
        kit.label({ ...line, x: textX, w: line.w - high }, 'none: choose it on the sheet', {
            kind: 'dim',
        });
        return;
    }
    const wide = kit.stepperW(2) + kit.textW('W') + 4;
    const side = (id: string, x: number, label: string, value: number, tip: string) =>
        numberAt(id, { ...line, x, w: wide }, label, value, {
            min: 1,
            max: MOST_TILES,
            name: tip,
            tip: 'Each is as large as a cell',
            disabled,
        });
    const first = line.x + high + kit.size.group;
    const w = side('sceneObjW', first, 'W', obj.w, 'Tiles across');
    const h = side('sceneObjH', first + wide + kit.size.group, 'H', obj.h, 'Tiles up');
    if (w !== null) change({ w });
    if (h !== null) change({ h });
    const gone = { ...line, x: first + 2 * (wide + kit.size.group), w: high };
    const clear = kit.button('sceneObjNoTile', gone, '', {
        icon: kit.CROSS_ICON,
        name: 'No picture',
        tip: 'For a place your code finds, or a light with no lamp',
        disabled,
    });
    if (clear.pressed) change({ tile: 0, w: 1, h: 1 });
}

/** The light an object gives: how much, how far, of what tint and how high up. */
function drawLamp(one: DithrRect, two: DithrRect, obj: DithrSceneObject, disabled: boolean): void {
    const half = Math.floor((one.w - kit.size.group) / 2);
    const right = one.x + half + kit.size.group;
    const dark = disabled || obj.light === 0;
    // From none it goes to what lights a room, and not through what nobody would see
    const light = kit.stepper('sceneObjLight', { ...one, w: half }, shortNumber(obj.light), {
        min: 0,
        max: MOST_LIGHT,
        move: (value, steps) => (value === 0 && steps > 0 ? FIRST_LIGHT : value + 10 * steps),
        name: 'How much light it gives',
        tip: '0 is none. 255 is full light, and more reaches further',
        live: true,
        disabled,
    });
    const reach = numberAt(
        'sceneObjReach',
        { ...one, x: right, w: half },
        'Reach',
        shortNumber(obj.reach),
        {
            min: 0,
            max: MOST_REACH,
            grain: 0.1,
            name: 'How far it shines',
            tip: 'In cells',
            disabled: dark,
        },
    );
    const tint = numberAt('sceneObjTint', { ...two, w: half }, 'Tint', shortNumber(obj.tint), {
        min: 0,
        max: MOST_LIGHT,
        move: (value, steps) => value + 5 * steps,
        name: 'The tint of its light',
        tip: '0 is the first color of gfx.makeShades, and 255 the last',
        disabled: dark,
    });
    const lift = numberAt(
        'sceneObjLift',
        { ...two, x: right, w: half },
        'High',
        shortNumber(obj.lightY),
        {
            min: -FAR,
            max: FAR,
            move: toHalf,
            grain: 0.01,
            name: 'How high its light is',
            tip: 'In cells, from where the object stands',
            disabled: dark,
        },
    );
    if (light.changed) change({ light: light.value });
    if (reach !== null) change({ reach });
    if (tint !== null) change({ tint });
    if (lift !== null) change({ lightY: lift });
}

// ─── FLAT ────────────────────────────────────────────────────────────────────

/** How a flat tile stands, and what that is for. */
const STANDS = [
    { icon: ICONS.against, name: 'Against a side', text: 'against the side that you press' },
    { icon: ICONS.edge, name: 'On an edge', text: 'on the edge of the cell: a fence' },
    { icon: ICONS.upright, name: 'Upright', text: 'upright in its cell: a sign' },
    { icon: ICONS.crossed, name: 'Crossed', text: 'two that cross: a plant' },
];

/** What a press on FLAT asks for. */
export type FlatAsk = 'edit' | 'delete';

/** What shows a flat tile's place, as its numbers are in the file: to a sixteenth. */
const FINE = 1 / 16;

/** Draw FLAT, in the place of BLOCK with the Flat tool: how the next one stands, or the one chosen. */
export function drawFlatPane(rect: DithrRect, disabled: boolean): FlatAsk | null {
    const at = flatPlace();
    const { body } = kit.pane('sceneFlat', rect, at ? 'FLAT TILE' : 'FLAT');
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    const row = (line: number): DithrRect => paneRow(body, body.y + line * step);
    let ask: FlatAsk | null = null;

    if (at) {
        const opts = { min: -FAR, max: FAR, step: FINE, grain: FINE };
        const place = drawPlace(
            'sceneFlat',
            kit.formRow(row(0), 'Place', LABEL_W),
            at.map(shortNumber),
            () => opts,
            disabled,
        );
        if (place) {
            // Esc takes back what was typed
            if (key.btnp(key.ESCAPE)) dropPending();
            else moveFlat(at.map((was, axis) => (axis === place.axis ? place.value : was)) as Vec);
        }
        const line = kit.formRow(row(1), 'Do', LABEL_W);
        const turn = kit.button('sceneFlatTurn', { ...line, w: kit.buttonW('TURN') }, 'TURN', {
            name: 'Turn it',
            key: 'R',
            tip: 'A quarter to the left',
            disabled,
        });
        if (turn.pressed) turnFlat();
        const gone = kit.button(
            'sceneFlatDelete',
            {
                ...line,
                x: line.x + kit.buttonW('TURN') + kit.size.gap,
                w: kit.buttonW('DELETE'),
            },
            'DELETE',
            { name: 'Take it away', key: 'Delete', disabled },
        );
        if (gone.pressed) ask = 'delete';
    } else {
        const line = kit.formRow(row(0), 'Stands', LABEL_W);
        let left = line.x;
        STANDS.forEach(({ icon, name, text }, kind) => {
            const box = { x: left, y: line.y, w: high + 4, h: high };
            const opts = { icon, name, tip: text, on: kind === st.sceneFlatKind, disabled };
            if (kit.button(`sceneStand:${kind}`, box, '', opts).pressed) st.sceneFlatKind = kind;
            left += box.w + 2;
        });
        const turnW = kit.buttonW('TURN');
        const box = { x: left + kit.size.gap, y: line.y, w: turnW, h: high };
        const turn = kit.button('sceneFlatTurn', box, 'TURN', {
            name: 'Turn the next one',
            key: 'R',
            tip: 'The outline in the view shows how it stands',
            disabled: disabled || st.sceneFlatKind === FLAT_EDGE,
        });
        if (turn.pressed) turnNextFlat();
        kit.label({ ...row(1), x: line.x, w: line.w }, STANDS[st.sceneFlatKind].text, {
            kind: 'dim',
        });
    }

    const sides = kit.choice(
        'sceneFlatSides',
        kit.formRow(row(2), 'Shows', LABEL_W),
        ['FROM BOTH SIDES', 'IN FRONT'],
        st.sceneFlatBoth ? 0 : 1,
        {
            name: 'The sides it shows from',
            tip: 'In front only, it is not there from behind',
            disabled,
        },
    );
    if (sides.changed) showFlatBehind(sides.value === 0);

    const { tile, w, h } = st.sceneFlatTile;
    const line = kit.formRow(row(3), 'Tile', LABEL_W);
    drawWell(line.x, line.y, tile, false);
    const textX = line.x + high + 4;
    const large = w * h > 1 ? `, ${w} x ${h}` : '';
    kit.label({ ...line, x: textX, w: body.x + body.w - textX }, tileText(tile) + large);

    const edit = 'EDIT IN SPRITES';
    const sprites = kit.button('sceneEditTile', { ...footRow(body), w: kit.buttonW(edit) }, edit, {
        name: 'Edit the tile',
        key: `${MOD_NAME}+E`,
        does: 'The tile on the Sprites tab',
        disabled: disabled || tile === 0,
    });
    return sprites.pressed ? 'edit' : ask;
}
