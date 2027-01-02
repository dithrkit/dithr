// ─── The properties of an object, in the OBJECT pane ─────────────────────────
//
// Under the object's name, type, place and size: a row for each of its
// properties, with a field for its name, one for its value and a cross that
// takes it away; and + NEW under them, which offers the names that the cart's
// other objects use, those of the same type first. object_props.ts has what a
// value's text means.
//
// A value is the object's at every key. A name is taken when its field is
// left or Enter is pressed, since half a name may be another property's; and
// before anything else is done to the object (takeName), since a press of a
// button comes while the field still has the keys.

import { status } from './helpers.js';
import {
    PROPS_MAX,
    PROP_NAME_MAX,
    PROP_TEXT_MAX,
    freeName,
    isPlain,
    knownNames,
    knownTypes,
    nameProblem,
    parseValue,
    renamed,
    shapesOf,
    startValue,
    valueText,
    withValue,
    without,
} from './object_props.js';
import type { Props, PropsOwner } from './object_props.js';
import * as kit from '../../sdk/uikit/index.js';

/** The scroll area the rows are in. */
const AREA = 'mapObjProps';

/** The most names + NEW offers, and the most types the list beside Type has. */
const OFFER_MAX = 12;

/** How many frames what the cart's objects use is kept before it is read again. */
const KNOWN_FRAMES = 30;

/** Of the room a row's two fields have, the part that is the name's. */
const NAME_PART = 0.4;

/** The arrow of the list of types. */
const DOWN_ICON: kit.Icon = [
    [3, 5, 7],
    [4, 6, 5],
    [5, 7, 3],
    [6, 8, 1],
];

/**
 * The text typed into a field of a row, while the field has the keys: a
 * value's text is not always the text of the value it stands for (`1.` is 1),
 * and a name is not the property's until it is taken. `name` is the name the
 * row's property had: when the row has another, as after an undo, the text
 * was not typed for it.
 */
let draft: {
    owner: string;
    row: number;
    name: string;
    field: 'name' | 'value';
    text: string;
} | null = null;

/**
 * The field that takes the keys when it is next drawn, with its text chosen:
 * that of a row just made, which is not there in the frame that makes it,
 * and a menu that shuts gives the keys back to what had them.
 */
let wants: { owner: string; id: string } | null = null;

/** Every object of the cart's maps and of the scene shown, as last read, and the frame it was read in. */
let known: { at: number; list: PropsOwner[] } | null = null;

/** Every object of the cart's maps and of the scene shown. Read again every half second, not every frame. */
function cartObjects(): readonly PropsOwner[] {
    const frame = sys.frame();

    if (!known || frame < known.at || frame - known.at >= KNOWN_FRAMES) {
        // As shapes with counts: a cart at its limits holds more objects than the heap
        const shapes = new Map<string, PropsOwner>();
        map.list().forEach((name, slot) => {
            if (name) shapesOf(map.objects(undefined, slot), shapes);
        });
        // Of the 3D scenes, those of the one that is shown
        shapesOf(scene.objects(), shapes);
        known = { at: frame, list: [...shapes.values()] };
    }
    return known.list;
}

/** Read the cart's objects again before they are next asked for. */
export function objectsChanged(): void {
    known = null;
}

/**
 * The properties with the name that is being typed as the name of its
 * property, or null when no name is being typed for `owner`, or the one typed
 * changes nothing. A name that cannot be one says why in the status line.
 * The text typed is done with either way.
 */
export function takeName(owner: string, props: Props): Props | null {
    const typed = draft;

    if (typed?.field !== 'name' || typed.owner !== owner) return null;
    draft = null;
    if (Object.keys(props)[typed.row] !== typed.name) return null;
    const why = nameProblem(props, typed.name, typed.text);
    if (why) {
        status(why);
        return null;
    }
    return typed.text === typed.name ? null : renamed(props, typed.name, typed.text);
}

/** Whether a name is being typed for a property. */
export function nameTyped(): boolean {
    return draft?.field === 'name';
}

/** Forget what is being typed: the map is another now. */
export function dropTyped(): void {
    draft = null;
    wants = null;
}

/** How tall the rows of `count` properties are, with their heading and + NEW. */
export function propsHeight(count: number): number {
    return kit.size.line + count * (kit.size.ctrl + kit.size.gap) + kit.size.ctrl;
}

/**
 * The list of the types the cart's objects have, as a button at the right
 * end of `rect`, the row of the Type field. Gives the rect left for the
 * field, and the type picked or null.
 */
export function typeList(
    rect: DithrRect,
    type: string,
    disabled: boolean,
): { field: DithrRect; picked: string | null } {
    const types = knownTypes(cartObjects())
        .filter((each) => each !== type)
        .slice(0, OFFER_MAX);
    const wide = kit.size.ctrl;

    if (types.length === 0) return { field: rect, picked: null };
    const res = kit.menuButton(
        'mapObjTypes',
        { x: rect.x + rect.w - wide, y: rect.y, w: wide, h: rect.h },
        '',
        types.map((label) => ({ label })),
        { icon: DOWN_ICON, name: 'Types', tip: 'The types of the other objects', disabled },
    );
    return {
        field: { ...rect, w: rect.w - wide - kit.size.gap },
        picked: res.picked === null ? null : types[res.picked],
    };
}

/**
 * Draw the properties of an object in `rect`, and take the presses and the
 * typing. `owner` names the object, so that what is being typed is not taken
 * for another's. Gives the properties as they are to be now, or null when
 * nothing changed.
 */
export function drawProps(
    rect: DithrRect,
    owner: string,
    obj: PropsOwner,
    disabled: boolean,
): Props | null {
    const props: Props = obj.props ?? {};
    const names = Object.keys(props);
    const high = kit.size.ctrl;
    const step = high + kit.size.gap;
    // The properties as they are to be: each change of this frame is made to the last
    let now = props;
    // How many rows above the one being drawn were deleted in this frame
    let removed = 0;
    // The row whose field takes the keys once it is there, and the field
    let focus: { row: number; field: 'name' | 'value' } | null = null;

    if (draft && (draft.owner !== owner || names[draft.row] !== draft.name)) draft = null;
    if (wants) {
        if (wants.owner === owner && !disabled) kit.setFocus(wants.id, true);
        wants = null;
    }
    const typed = (row: number, field: 'name' | 'value') =>
        draft && draft.row === row && draft.field === field ? draft.text : null;
    // The name being typed is taken before another change is made
    const settle = () => {
        now = takeName(owner, now) ?? now;
    };
    // One more property: of a name the cart's objects use, or of a new one to type over
    const add = (offered: string | null) => {
        settle();
        const name = offered ?? freeName(now);
        const at = Object.keys(now).indexOf(name);
        if (at >= 0) {
            // The name just typed is the one picked
            focus = { row: at, field: 'value' };
            return;
        }
        focus = { row: Object.keys(now).length, field: offered === null ? 'name' : 'value' };
        now = withValue(now, name, startValue(cartObjects(), name));
    };

    kit.scrollArea(AREA, rect, propsHeight(names.length), (inner) => {
        const fields = inner.w - high - 2 * kit.size.gap;
        const nameW = Math.floor(fields * NAME_PART);
        const valueAt = inner.x + nameW + kit.size.gap;
        let top = inner.y;

        kit.label({ x: inner.x, y: top, w: inner.w, h: kit.size.line }, 'Properties', {
            kind: 'heading',
        });
        top += kit.size.line;
        names.forEach((name, row) => {
            const value = props[name];
            const id = `mapObjProp:${row}`;
            // The name the row's property has by now
            const key = () => Object.keys(now)[row - removed];
            const nameText = typed(row, 'name') ?? name;
            const named = kit.textField(
                `${id}:name`,
                { x: inner.x, y: top, w: nameW, h: high },
                nameText,
                {
                    max: PROP_NAME_MAX,
                    hint: 'name',
                    invalid: nameProblem(props, name, nameText) !== '',
                    name: 'Name',
                    tip: 'What the game reads it by, as in obj.props.speed',
                    disabled,
                },
            );
            if (named.cancelled) {
                draft = null;
            } else if (named.focused && !named.entered) {
                if (named.changed || typed(row, 'name') !== null) {
                    draft = { owner, row, name, field: 'name', text: named.text };
                }
            } else if (typed(row, 'name') !== null || named.changed) {
                // Enter, or the keys went elsewhere: the name is the property's, if it can be
                draft = { owner, row, name, field: 'name', text: named.text };
                settle();
            }

            const valueRect = { x: valueAt, y: top, w: fields - nameW, h: high };
            if (!isPlain(value)) {
                // A list, or values of its own: as map.json has it
                kit.label(
                    { ...valueRect, x: valueRect.x + 4, w: valueRect.w - 4 },
                    valueText(value),
                    { kind: 'dim' },
                );
                kit.tipOver(valueRect, 'Kept as it is', 'Change it in the file');
            } else {
                // A value put back by an undo is not the one being typed
                if (typed(row, 'value') !== null && parseValue(draft?.text ?? '') !== value) {
                    draft = null;
                }
                const text = typed(row, 'value') ?? valueText(value);
                const res = kit.textField(`${id}:value`, valueRect, text, {
                    max: PROP_TEXT_MAX,
                    hint: 'value',
                    name: 'Value',
                    tip: 'A number, true, false, or text. Text such as 5 or true goes in "double quotes"',
                    disabled,
                });
                if (res.changed || res.cancelled) {
                    const to = parseValue(res.text);
                    settle();
                    if (to !== value) now = withValue(now, key(), to);
                }
                if (res.focused && !res.entered && !res.cancelled) {
                    if (res.changed) {
                        draft = { owner, row, name: key(), field: 'value', text: res.text };
                    }
                } else if (typed(row, 'value') !== null) {
                    draft = null;
                }
            }

            const gone = kit.button(
                `${id}:delete`,
                { x: inner.x + inner.w - high, y: top, w: high, h: high },
                '',
                { icon: kit.CROSS_ICON, name: `Delete ${name}`, disabled },
            );
            if (gone.pressed) {
                // A name being typed for the row that goes is not taken
                if (draft?.row === row) draft = null;
                settle();
                now = without(now, key());
                removed++;
                draft = null;
                kit.setFocus(null);
            }
            top += step;
        });

        // + NEW, under the rows: the names the cart's objects use, and one to type over
        const full = names.length >= PROPS_MAX;
        const offered = knownNames(cartObjects(), obj.type ?? '', props).slice(0, OFFER_MAX);
        const box = { x: inner.x, y: top, w: kit.buttonW('+ NEW'), h: high };
        const opts = {
            tip: full ? `An object has at most ${PROPS_MAX} properties here` : 'Add a property',
            disabled: disabled || full,
        };
        if (offered.length === 0) {
            if (kit.button('mapObjPropNew', box, '+ NEW', opts).pressed) add(null);
        } else {
            const res = kit.menuButton(
                'mapObjPropNew',
                box,
                '+ NEW',
                [...offered.map((label) => ({ label })), 'line', { label: 'New name' }],
                opts,
            );
            if (res.picked !== null) add(res.picked < offered.length ? offered[res.picked] : null);
        }
    });
    if (focus !== null) {
        const { row, field } = focus as { row: number; field: 'name' | 'value' };
        // The new row is the last: in sight, with its text chosen to type over
        kit.scrollTo(AREA, propsHeight(row + 1));
        wants = { owner, id: `mapObjProp:${row}:${field}` };
        draft = null;
    }
    return now === props ? null : now;
}
