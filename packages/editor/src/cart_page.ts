// ─── The cart's page of the settings ─────────────────────────────────────────
//
// SETTINGS has two pages: the editor's (settings_screen.ts) and this one, a
// form for what cart.json says about the game. Each value is written into
// cart.json as it is changed, and nothing else in the file is touched
// (cart_form.ts, json_edit.ts). A text is written when Enter is pressed in
// its field, or the keys go elsewhere, and before the game is played or the
// window closes; Esc puts back what it was.
//
// cart.json is a file of the project like any other, so the page gives way to
// the code tab: while the file is open there with edits that are not saved,
// the form waits for them to be saved.

import { saveOpenFile } from './buffer.js';
import {
    Field,
    NumberSpec,
    SPECS,
    TextSpec,
    numberOf,
    textOf,
    tooLong,
    withValue,
} from './cart_form.js';
import { readText, writeStamp } from './fileio.js';
import { status } from './helpers.js';
import { goToPlace } from './problems.js';
import { cartIn } from './project.js';
import { rewriteFile, unsavedCode } from './save.js';
import * as kit from './uikit/index.js';

const CART_FILE = 'cart.json';

/** The gap between the panes, and round them. */
const GAP = 4;
/** The space between two rows of a pane. */
const ROW_GAP = 5;
const ROW_H = kit.size.ctrl + ROW_GAP;
/** How wide the names of the rows are. */
const LABEL_W = 100;
/** The left column, of the room there is: the right one is for the lists. */
const LEFT_PART = 0.42;
/** How often the file is looked at again while the page shows, in frames. */
const LOOK_EVERY = 30;

/** The panes of the page, and what is in each. */
const PANES: { title: string; fields: Field[] }[] = [
    { title: 'ABOUT', fields: ['title', 'author', 'version', 'id', 'description'] },
    { title: 'TIMING', fields: ['fps', 'ups'] },
];

/** A field narrower than its row: the characters it has room for. */
const NARROW: Partial<Record<Field, number>> = { version: 24 };

/** What cart.json holds, or null while it does not read as one. */
let cart: unknown = null;
/** The editor's writes, and the frame, when it was last read. */
let readStamp = -1;
let readFrame = -1;
/** The text being typed into a field, not written yet. */
let typed: { field: Field; text: string } | null = null;

/** The press of a field's control. */
export function cartFieldId(field: Field): string {
    return `cart:${field}`;
}

/** Read cart.json again. */
function look(): void {
    cart = cartIn(readText(CART_FILE));
    readStamp = writeStamp();
    readFrame = sys.frame();
}

/** Read cart.json again when the editor wrote a file, and now and then for what others wrote. */
function lookIfStale(): void {
    const frame = sys.frame();

    if (readStamp !== writeStamp() || frame < readFrame || frame - readFrame >= LOOK_EVERY) look();
}

/** Write a value of the page into cart.json; false, with what stopped it said, when not written. */
function put(field: Field, value: string | number): boolean {
    const wrote = rewriteFile(CART_FILE, (text) => withValue(text, field, value));

    look();
    if (wrote) status(`${SPECS[field].label}: ${value === '' ? 'none' : value}, in cart.json`);
    return wrote;
}

/**
 * Write the text that is being typed, if there is one: the page is closing,
 * or the keys have left its field.
 */
export function settleCartPage(): void {
    const was = typed;

    typed = null;
    if (!was) return;
    // A text with nothing in it is the one the game would have without it
    const text = was.text.trim() || SPECS[was.field].unset.toString();
    if (text !== textOf(cart, was.field)) put(was.field, text);
}

/** A text of the cart, in a field. */
function drawText(field: Field, spec: TextSpec, rect: DithrRect, disabled: boolean): void {
    const chars = NARROW[field];
    const wide = chars ? Math.min(rect.w, chars * kit.charW() + 10) : rect.w;
    const mine = typed?.field === field;
    const text = mine && typed ? typed.text : textOf(cart, field);
    // One the file has longer than the game keeps is not cut here: it is said
    const long = tooLong(field, text);
    const res = kit.textField(cartFieldId(field), { ...rect, w: wide }, text, {
        max: spec.max,
        allow: spec.allow,
        hint: 'none',
        warn: long ? 'too long' : undefined,
        name: spec.label,
        tip: long ? `${spec.tip}\nThe game keeps the first ${spec.max} bytes of it` : spec.tip,
        disabled,
    });

    if (res.cancelled) {
        if (mine) typed = null;
        return;
    }
    if (res.changed) {
        // Another field's text is written before this one is begun
        if (!mine) settleCartPage();
        typed = { field, text: res.text };
    }
    if (typed?.field === field && (res.entered || !res.focused)) settleCartPage();
}

/** A number of the cart, in a stepper. */
function drawNumber(field: Field, spec: NumberSpec, rect: DithrRect, disabled: boolean): void {
    const value = numberOf(cart, field);
    const wide = kit.stepperW(String(spec.max).length);
    const res = kit.stepper(cartFieldId(field), { ...rect, w: wide }, value, {
        min: spec.min,
        max: spec.max,
        name: spec.label,
        tip: `${spec.tip}: ${spec.min} to ${spec.max}`,
        disabled,
    });
    const after = rect.x + wide + 2 * kit.size.gap;

    kit.label({ ...rect, x: after, w: rect.x + rect.w - after }, spec.unit, { kind: 'dim' });
    if (res.changed && res.value !== value) put(field, res.value);
}

/** A pane of the form at the top of `rect`; gives how tall it is. */
function drawPane(title: string, fields: Field[], rect: DithrRect, disabled: boolean): number {
    const tall = kit.size.title + fields.length * ROW_H - ROW_GAP + kit.size.inner;
    const { body } = kit.pane(`cart:pane:${title}`, { ...rect, h: tall }, title);

    fields.forEach((field, at) => {
        const spec = SPECS[field];
        const row = { x: body.x, y: body.y + at * ROW_H, w: body.w, h: kit.size.ctrl };
        const room = kit.formRow(row, spec.label, LABEL_W);

        if (spec.kind === 'text') drawText(field, spec, room, disabled);
        else drawNumber(field, spec, room, disabled);
    });
    return tall;
}

/**
 * The line over the form while cart.json is open on the code tab with edits
 * that are not saved, with the button that saves them; gives how tall it is.
 */
function drawWaiting(open: number, rect: DithrRect, disabled: boolean): number {
    const tall = kit.size.ctrl + 2 * kit.size.inner;
    const label = 'SAVE CART.JSON';
    const wide = kit.buttonW(label);
    const row = {
        x: rect.x + kit.size.inner,
        y: rect.y + kit.size.inner,
        w: rect.w - 2 * kit.size.inner,
        h: kit.size.ctrl,
    };

    kit.fill({ ...rect, h: tall }, kit.theme.panel);
    kit.fill({ x: rect.x, y: rect.y, w: 2, h: tall }, kit.theme.warning);
    kit.label(
        { ...row, w: row.w - wide - kit.size.group },
        'cart.json is open on the CODE tab with edits that are not saved',
        { kind: 'warning' },
    );
    const save = kit.button('cart:save', { ...row, x: row.x + row.w - wide, w: wide }, label, {
        tip: 'Save those edits, so that the form can change the file',
        disabled,
    });
    if (save.pressed && saveOpenFile(open)) look();
    return tall;
}

/**
 * Draw the cart's page in `area`, under the bar of the settings, and take its
 * presses. `close` shuts the settings, for what goes to another tab.
 */
export function drawCartPage(area: DithrRect, disabled: boolean, close: () => void): void {
    lookIfStale();
    if (cart === null) {
        const fix = kit.emptyState('cart:broken', area, 'cart.json does not read as JSON', {
            detail: 'Put it right on the CODE tab: PROBLEMS says where it stops.',
            button: 'OPEN CART.JSON',
            tone: 'error',
            disabled,
        });
        if (fix.pressed) {
            close();
            goToPlace({ file: CART_FILE } as DevMessage);
        }
        return;
    }

    const open = unsavedCode(CART_FILE);
    const left = Math.floor((area.w - GAP) * LEFT_PART);
    let top = area.y;

    if (open >= 0) top += drawWaiting(open, { ...area, y: top }, disabled) + GAP;
    for (const pane of PANES) {
        const rect = { x: area.x, y: top, w: left, h: area.y + area.h - top };

        top += drawPane(pane.title, pane.fields, rect, disabled || open >= 0) + GAP;
    }
}
