// ─── The cart's page of the settings ─────────────────────────────────────────
//
// SETTINGS has two pages: the editor's (settings_screen.ts) and this one, a
// form for what cart.json says about the game. Each value is written into
// cart.json as it is changed, and nothing else in the file is touched
// (cart_form.ts, json_edit.ts). A text is written when Enter is pressed in
// its field, or the keys go elsewhere, and before the game is played or the
// window closes; Esc puts back what it was.
//
// The game's size is the one value that what is drawn for the game depends on,
// so the page keeps what it was when it is changed: a line under the form
// says so, with the button that puts it back. A game that plays has the size
// it started with, and the line has the button that starts it again.
//
// cart.json is a file of the project like any other, so the page gives way to
// the code tab: while the file is open there with edits that are not saved,
// the form waits for them to be saved.

import { saveOpenFile } from './buffer.js';
import {
    Change,
    ChoiceSpec,
    Field,
    FlagSpec,
    MAX_WINDOW,
    MIN_SIDE,
    NumberSpec,
    SPECS,
    TextSpec,
    choiceOf,
    flagOf,
    numberOf,
    screenOf,
    sideMax,
    textOf,
    tooLong,
    withValues,
} from './cart_form.js';
import { readText, writeStamp } from './fileio.js';
import { gameRuns, play } from './game.js';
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
/** ... and the least it is, which the widest of its rows needs. */
const LEFT_MIN = 392;
/** The whole scales of the game that the window is set to by a button. */
const WINDOW_SCALES = [3, 4];
/** How often the file is looked at again while the page shows, in frames. */
const LOOK_EVERY = 30;

/**
 * A row of a pane: a value of the cart in the control of its kind, or one of
 * the rows that are drawn by themselves.
 */
type Row = Field | 'gameSize' | 'window' | 'scaleNote';

/** The panes of the page, and what is in each. */
const PANES: { title: string; rows: Row[] }[] = [
    { title: 'ABOUT', rows: ['title', 'author', 'version', 'id', 'description'] },
    {
        title: 'SCREEN',
        rows: ['gameSize', 'window', 'scaleMode', 'scaleNote', 'fullscreen', 'pauseKey', 'vsync'],
    },
    { title: 'TIMING', rows: ['fps', 'ups'] },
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
/** The two sides of the game. */
interface Size {
    width: number;
    height: number;
}

/** The game's size before the page changed it, while it is not that again; else null. */
let sizeWas: Size | null = null;
/** The size the game that plays was started with; null when none was started. */
let playedSize: Size | null = null;

/** Whether two sizes are the same. */
function sameSize(one: Size, other: Size): boolean {
    return one.width === other.width && one.height === other.height;
}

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

/**
 * Write values of the page into cart.json, all of them or none; `said` is
 * what the bar then says of them. False, with what stopped it said, when
 * not written.
 */
function putAll(changes: Change[], said: string): boolean {
    const wrote = rewriteFile(CART_FILE, (text) => withValues(text, changes));

    look();
    if (!wrote) return false;
    status(`${said}, in cart.json`);
    return true;
}

/** Write a value of the page into cart.json. */
function put(field: Field, value: string | number | boolean, shown = String(value)): boolean {
    return putAll([[field, value]], `${SPECS[field].label}: ${shown === '' ? 'none' : shown}`);
}

/** A size as text. */
function sizeText(width: number, height: number): string {
    return `${width}x${height}`;
}

/**
 * Give the game a size. Both sides are written: where the file has a size
 * that is not allowed, the game has neither of its sides.
 */
function putGameSize(width: number, height: number): void {
    const was = screenOf(cart);

    if (
        !putAll(
            [
                ['width', width],
                ['height', height],
            ],
            `Game size: ${sizeText(width, height)}`,
        )
    ) {
        return;
    }
    // Kept until the game is that size again, by the page or by another hand (drawCartPage)
    if (sizeWas === null) sizeWas = { width: was.width, height: was.height };
}

/** A game is being started: it has the size cart.json gives now. */
export function gameStartsNow(): void {
    const { width, height } = screenOf(cartIn(readText(CART_FILE)));

    playedSize = { width, height };
}

/** Give the game's window a size: both sides, as one the file leaves out follows the other. */
function putWindow(width: number, height: number): void {
    putAll(
        [
            ['windowWidth', width],
            ['windowHeight', height],
        ],
        `Window: ${sizeText(width, height)}`,
    );
}

/** The page is opened: what it kept of the visit before is dropped. */
export function openCartPage(): void {
    typed = null;
    sizeWas = null;
    look();
}

/**
 * Write the text that is being typed, if there is one: the page is closing,
 * or the keys have left its field.
 */
export function settleCartPage(): void {
    const was = typed;

    typed = null;
    if (!was) return;
    const spec = SPECS[was.field];
    // A text with nothing in it is the one the game would have without it
    const text = was.text.trim() || (spec.kind === 'text' ? spec.unset : '');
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

/** A switch of the cart: ON and OFF side by side. */
function drawFlag(field: Field, spec: FlagSpec, rect: DithrRect, disabled: boolean): void {
    const options = ['ON', 'OFF'];
    const wide = kit.choiceW(options);
    const isOn = flagOf(cart, field);
    const res = kit.choice(cartFieldId(field), { ...rect, w: wide }, options, isOn ? 0 : 1, {
        name: spec.label,
        tip: spec.tip,
        disabled,
    });
    const after = rect.x + wide + 2 * kit.size.gap;

    kit.label({ ...rect, x: after, w: rect.x + rect.w - after }, spec.note, { kind: 'dim' });
    if (res.changed) put(field, res.value === 0, options[res.value]);
}

/** One of a few values of the cart, side by side. */
function drawChoice(field: Field, spec: ChoiceSpec, rect: DithrRect, disabled: boolean): void {
    const options = spec.values.map((value) => value.toUpperCase());
    const res = kit.choice(cartFieldId(field), rect, options, choiceOf(cart, field), {
        name: spec.label,
        tips: spec.notes,
        disabled,
    });

    if (res.changed) put(field, spec.values[res.value], options[res.value]);
}

/** Two steppers side by side with an x between them, for a size; gives where they end. */
function drawSides(
    fields: [Field, Field],
    limits: [min: number, max: number][],
    rect: DithrRect,
    disabled: boolean,
    set: (width: number, height: number) => void,
): number {
    const sides = fields.map((field) => numberOf(cart, field));
    const digits = Math.max(...limits.map(([, max]) => String(max).length));
    const wide = kit.stepperW(digits);
    const between = kit.charW() + 2 * kit.size.gap;
    let left = rect.x;

    fields.forEach((field, at) => {
        const spec = SPECS[field];
        const [min, max] = limits[at];
        const res = kit.stepper(cartFieldId(field), { ...rect, x: left, w: wide }, sides[at], {
            min,
            max,
            big: 8,
            name: spec.label,
            tip: `${spec.tip}: ${min} to ${max}`,
            disabled,
        });

        if (res.changed && res.value !== sides[at]) {
            sides[at] = res.value;
            set(sides[0], sides[1]);
        }
        left += wide;
        if (at === 0) {
            kit.label({ ...rect, x: left, w: between }, 'x', { kind: 'dim', align: 'center' });
            left += between;
        }
    });
    return left;
}

/** The game's size: its two sides, of which only one may be long. */
function drawGameSize(rect: DithrRect, disabled: boolean): void {
    const { width, height } = screenOf(cart);
    const after =
        drawSides(
            ['width', 'height'],
            [
                [MIN_SIDE, sideMax(height)],
                [MIN_SIDE, sideMax(width)],
            ],
            rect,
            disabled,
            putGameSize,
        ) +
        2 * kit.size.gap;

    kit.label({ ...rect, x: after, w: rect.x + rect.w - after }, 'pixels', { kind: 'dim' });
}

/** The window's size, and the buttons that make it a whole scale of the game. */
function drawWindow(rect: DithrRect, disabled: boolean): void {
    const screen = screenOf(cart);
    const limits: [number, number][] = [
        [1, MAX_WINDOW],
        [1, MAX_WINDOW],
    ];
    let left =
        drawSides(['windowWidth', 'windowHeight'], limits, rect, disabled, putWindow) +
        2 * kit.size.gap;

    for (const scale of WINDOW_SCALES) {
        const label = `${scale}X`;
        const wide = kit.buttonW(label);
        const width = screen.width * scale;
        const height = screen.height * scale;
        const isIt = screen.windowWidth === width && screen.windowHeight === height;
        const res = kit.button(`cart:window:${scale}`, { ...rect, x: left, w: wide }, label, {
            on: isIt,
            tip: `${scale} times the game's size: ${sizeText(width, height)}`,
            disabled,
        });

        if (res.pressed && !isIt) putWindow(width, height);
        left += wide + 1;
    }
}

/** A row of a pane, in `rect`. */
function drawRow(row: Row, rect: DithrRect, disabled: boolean): void {
    if (row === 'gameSize') {
        drawGameSize(kit.formRow(rect, 'Game size', LABEL_W), disabled);
    } else if (row === 'window') {
        drawWindow(kit.formRow(rect, 'Window', LABEL_W), disabled);
    } else if (row === 'scaleNote') {
        // What the way chosen in the row over it does
        const note = SPECS.scaleMode.notes[choiceOf(cart, 'scaleMode')];
        kit.label(kit.formRow(rect, '', LABEL_W), note, { kind: 'dim' });
    } else {
        const spec = SPECS[row];
        const room = kit.formRow(rect, spec.label, LABEL_W);

        if (spec.kind === 'text') drawText(row, spec, room, disabled);
        else if (spec.kind === 'number') drawNumber(row, spec, room, disabled);
        else if (spec.kind === 'flag') drawFlag(row, spec, room, disabled);
        else drawChoice(row, spec, room, disabled);
    }
}

/** A pane of the form at the top of `rect`; gives how tall it is. */
function drawPane(title: string, rows: Row[], rect: DithrRect, disabled: boolean): number {
    const tall = kit.size.title + rows.length * ROW_H - ROW_GAP + kit.size.inner;
    const { body } = kit.pane(`cart:pane:${title}`, { ...rect, h: tall }, title);

    rows.forEach((row, at) => {
        drawRow(row, { x: body.x, y: body.y + at * ROW_H, w: body.w, h: kit.size.ctrl }, disabled);
    });
    return tall;
}

/** A line of the page that says something is so, with a bar at its left; gives its row. */
function drawNotice(rect: DithrRect): DithrRect {
    kit.fill(rect, kit.theme.panel);
    kit.fill({ x: rect.x, y: rect.y, w: 2, h: rect.h }, kit.theme.warning);
    return {
        x: rect.x + kit.size.inner,
        y: rect.y + kit.size.inner,
        w: rect.w - 2 * kit.size.inner,
        h: kit.size.ctrl,
    };
}

/** How tall a notice is. */
const NOTICE_H = kit.size.ctrl + 2 * kit.size.inner;

/** What the line under the form said when it was last drawn, and in which frame. */
let noticed = { frame: -1, text: '' };

/** What the line under the form says, with the labels of its buttons; '' when there is none. */
export function cartNotice(): string {
    return sys.frame() - noticed.frame <= 1 ? noticed.text : '';
}

/**
 * The line under the form about the game's size. `was` is what it was before
 * the page changed it, with the button that puts it back; `played` is the
 * size of the game that plays, when that is not the file's, with the button
 * that starts it again.
 */
function drawSizeChanged(was: Size | null, played: Size | null, rect: DithrRect, off: boolean) {
    const row = drawNotice({ ...rect, h: NOTICE_H });
    const undo = 'UNDO';
    const again = 'RESTART THE GAME';
    const text = was
        ? `The game was ${sizeText(was.width, was.height)}`
        : played
          ? `The game that plays is ${sizeText(played.width, played.height)}`
          : '';
    let right = row.x + row.w;
    let back = false;
    let restart = false;

    if (was) {
        right -= kit.buttonW(undo);
        back = kit.button('cart:size:undo', { ...row, x: right, w: kit.buttonW(undo) }, undo, {
            tip: `Make the game ${sizeText(was.width, was.height)} again`,
            disabled: off,
        }).pressed;
        right -= kit.size.gap;
    }
    if (played) {
        right -= kit.buttonW(again);
        restart = kit.button(
            'cart:size:restart',
            { ...row, x: right, w: kit.buttonW(again) },
            again,
            { tip: 'The game that plays has the size it started with', disabled: off },
        ).pressed;
        right -= kit.size.gap;
    }
    kit.label({ ...row, w: right - kit.size.gap - row.x }, text, { kind: 'warning' });
    noticed = {
        frame: sys.frame(),
        text: [text, ...(was ? [undo] : []), ...(played ? [again] : [])].join('|'),
    };
    if (back && was) putGameSize(was.width, was.height);
    // What the page keeps stays: the game may not start, and says why
    else if (restart) play();
}

/**
 * The line over the form while cart.json is open on the code tab with edits
 * that are not saved, with the button that saves them; gives how tall it is.
 */
function drawWaiting(open: number, rect: DithrRect, disabled: boolean): number {
    const tall = NOTICE_H;
    const label = 'SAVE CART.JSON';
    const wide = kit.buttonW(label);
    const row = drawNotice({ ...rect, h: tall });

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
    const off = disabled || open >= 0;
    const left = Math.max(Math.floor((area.w - GAP) * LEFT_PART), Math.min(area.w, LEFT_MIN));
    let top = area.y;

    if (open >= 0) top += drawWaiting(open, { ...area, y: top }, disabled) + GAP;
    for (const pane of PANES) {
        const rect = { x: area.x, y: top, w: left, h: area.y + area.h - top };

        top += drawPane(pane.title, pane.rows, rect, off) + GAP;
    }
    const now = screenOf(cart);
    const stale = gameRuns() && playedSize && !sameSize(playedSize, now) ? playedSize : null;

    if (sizeWas && sameSize(sizeWas, now)) sizeWas = null;
    if (sizeWas || stale) {
        drawSizeChanged(sizeWas, stale, { x: area.x, y: top, w: left, h: NOTICE_H }, off);
    }
}
