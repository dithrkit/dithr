// ─── The properties of a map's object ────────────────────────────────────────
//
// What an object has besides its name, type, place and size: `props`, values
// by name, which the game reads as `obj.props.speed`. The OBJECT pane shows
// each as a name and a value, both text. A value is a number, true or false
// when its text is one, and text otherwise; text that would be read as one of
// those is written in double quotes. A value that is a list or has values of
// its own, as a map.json written by hand may have, is shown and kept as it is.
//
// This file is the arithmetic: the text of a value and back, a name changed
// in its place, and the names and types the cart's other objects use.

/** A value the form edits. */
export type PropValue = string | number | boolean;

/** The properties of an object. */
export type Props = Record<string, unknown>;

/** An object, as far as this file reads one. */
export interface PropsOwner {
    type?: string;
    props?: Props | null;
    /** How many objects this one stands for (shapesOf); one when left out. */
    count?: number;
}

/** The longest name of a property, and the longest text of a value. */
export const PROP_NAME_MAX = 31;
export const PROP_TEXT_MAX = 255;

/** The most properties the form adds to an object. */
export const PROPS_MAX = 32;

/** The text of a number, as it is typed, or as a very large or small one is written. */
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Whether the form edits a value: one that is text, a number, true or false. */
export function isPlain(value: unknown): value is PropValue {
    return (
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value))
    );
}

/** The value a text stands for. */
export function parseValue(text: string): PropValue {
    if (text === 'true') return true;
    if (text === 'false') return false;
    // A number too large to hold is the text it was typed as
    if (NUMBER.test(text) && Number.isFinite(Number(text))) return Number(text);
    if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
        try {
            const inner: unknown = JSON.parse(text);
            if (typeof inner === 'string') return inner;
        } catch {
            // Text with quotes at its ends, then
        }
    }
    return text;
}

/** The text that stands for a value: what `parseValue` reads back as it. */
export function valueText(value: unknown): string {
    if (typeof value === 'string')
        return parseValue(value) === value ? value : JSON.stringify(value);
    if (isPlain(value)) return String(value);
    return JSON.stringify(value) ?? '';
}

/** The properties with another value for one of them, or with one more. */
export function withValue(props: Props, name: string, value: unknown): Props {
    return { ...props, [name]: value };
}

/**
 * The properties without one of them. Made from pairs, as `renamed` is: a
 * name such as `__proto__` is a property like any other that way, and is not
 * one when it is set with `=`.
 */
export function without(props: Props, name: string): Props {
    return Object.fromEntries(Object.entries(props).filter(([key]) => key !== name));
}

/**
 * Why a property cannot have a name, or '' when it can: `from` is the name it
 * has now.
 */
export function nameProblem(props: Props, from: string, to: string): string {
    if (to === '') return 'A property needs a name';
    if (to !== from && Object.prototype.hasOwnProperty.call(props, to)) {
        return `The object has a property named ${to}`;
    }
    return '';
}

/** The properties with another name for one of them, in the place it had. */
export function renamed(props: Props, from: string, to: string): Props {
    return Object.fromEntries(
        Object.entries(props).map(([key, value]) => [key === from ? to : key, value]),
    );
}

/** A name that no property of the object has: `prop`, `prop_2`, and so on. */
export function freeName(props: Props): string {
    let name = 'prop';
    for (let count = 2; Object.prototype.hasOwnProperty.call(props, name); count++) {
        name = `prop_${count}`;
    }
    return name;
}

/**
 * The objects, one for each type and set of property names and kinds, with how many
 * there are of it: what knownTypes, knownNames and startValue need, in far less than the
 * objects themselves, as a cart may hold hundreds of thousands. Values are kept only
 * as their kind (0, false or no text). Pass `into` to add to the shapes of more objects.
 */
export function shapesOf(
    objects: readonly PropsOwner[],
    into: Map<string, PropsOwner> = new Map(),
): Map<string, PropsOwner> {
    for (const obj of objects) {
        const props: Props = {};
        let key = obj.type ?? '';
        for (const [name, value] of Object.entries(obj.props ?? {})) {
            const kind = isPlain(value) ? typeof value : 'other';
            key += `\u0000${name}\u0000${kind}`;
            props[name] =
                kind === 'number' ? 0 : kind === 'boolean' ? false : kind === 'string' ? '' : null;
        }
        const known = into.get(key);
        if (known) known.count = (known.count ?? 1) + (obj.count ?? 1);
        else into.set(key, { type: obj.type ?? '', props, count: obj.count ?? 1 });
    }
    return into;
}

/** Names by how many of the objects have each, the most used first, and by letter among equals. */
function byUse(counts: Map<string, number>): string[] {
    return [...counts.keys()].sort(
        (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || (a < b ? -1 : a > b ? 1 : 0),
    );
}

/** The types the objects have, the most used first. */
export function knownTypes(objects: readonly PropsOwner[]): string[] {
    const counts = new Map<string, number>();
    for (const obj of objects) {
        if (obj.type) counts.set(obj.type, (counts.get(obj.type) ?? 0) + (obj.count ?? 1));
    }
    return byUse(counts);
}

/**
 * The names of properties that the objects have and `has` does not: those of
 * objects of type `type` first, then the others; in each the most used first.
 */
export function knownNames(objects: readonly PropsOwner[], type: string, has: Props): string[] {
    const same = new Map<string, number>();
    const other = new Map<string, number>();

    for (const obj of objects) {
        const into = type !== '' && obj.type === type ? same : other;
        for (const name of Object.keys(obj.props ?? {})) {
            if (!Object.prototype.hasOwnProperty.call(has, name)) {
                into.set(name, (into.get(name) ?? 0) + (obj.count ?? 1));
            }
        }
    }
    for (const name of same.keys()) other.delete(name);
    return [...byUse(same), ...byUse(other)];
}

/**
 * The value a new property of a name starts with: of the kind the objects
 * that have it use the most (0, false, or no text), and no text when none has.
 */
export function startValue(objects: readonly PropsOwner[], name: string): PropValue {
    const kinds = new Map<string, number>();
    for (const obj of objects) {
        const value = obj.props?.[name];
        if (isPlain(value)) {
            kinds.set(typeof value, (kinds.get(typeof value) ?? 0) + (obj.count ?? 1));
        }
    }
    const kind = byUse(kinds)[0];
    return kind === 'number' ? 0 : kind === 'boolean' ? false : '';
}

/** Whether two sets of properties are the same, values and order. */
export function sameProps(a: unknown, b: unknown): boolean {
    return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}
