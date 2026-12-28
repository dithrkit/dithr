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
// BUTTONS has the names the game asks for and what presses each
// (cart_buttons.ts). A new binding is not chosen from a list: the page waits
// for a key, a button or a stick of a pad, or a button of the mouse, and takes
// the first that is pressed.
//
// WEB PAGE has when the bar under the game shows on its web page, and the
// page itself: the built-in one until CUSTOMIZE gives the project a copy of
// it to change, web/shell.html, and after that the file cart.json names. Its
// icon is dithr's until CHOOSE names one of the project's pictures
// (cart_web.ts).
//
// EXPORT makes what `dithrkit export` makes, a row for each thing (the cart
// file, the cartridge picture, the web page, the desktop program), and says
// on the row how it went. The work is `dithrkit dev`'s, which the editor asks
// (cart_export.ts): in an editor it did not start, the pane says so.
//
// cart.json is a file of the project like any other, so the page gives way to
// the code tab: while the file is open there with edits that are not saved,
// the form waits for them to be saved.

import { saveOpenFile } from './buffer.js';
import {
    AXIS_NAMES,
    GameButton,
    KEY_NAMES,
    MAX_BINDINGS,
    MAX_BUTTONS,
    MOUSE_NAMES,
    NAME_MAX,
    PAD_NAMES,
    bindingText,
    buttonsOf,
    flow,
    knownBinding,
    nameProblem,
    namesOf,
    newName,
    withBinding,
    withButton,
    withButtonNamed,
    withoutBinding,
    withoutButton,
} from './cart_buttons.js';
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
import {
    EXPORT_ROWS,
    FILE_MANAGER,
    canExport,
    canShow,
    canTry,
    checkExports,
    exportState,
    exporting,
    showExport,
    startExport,
    tryExport,
} from './cart_export.js';
import {
    ICON_MAX,
    ICON_MIN,
    SHELL_FILE,
    TOOLBAR_LABELS,
    TOOLBAR_NOTES,
    iconFault,
    iconOf,
    shellOf,
    toolbarOf,
    withIcon,
    withShell,
    withToolbar,
    withoutIcon,
    withoutShell,
} from './cart_web.js';
import {
    fileExists,
    fileThere,
    normalPath,
    readText,
    removeText,
    writeError,
    writeStamp,
    writeText,
} from './fileio.js';
import { filesStamp, projectFiles } from './files_pane.js';
import { gameRuns, play } from './game.js';
import { status, statusError } from './helpers.js';
import { asOnDisk, canHold } from './label_art.js';
import { goToPlace } from './problems.js';
import { cartIn } from './project.js';
import { rewriteFile, unsavedCode } from './save.js';
import { SHELL_HTML } from './shell_text.js';
import * as kit from '../../sdk/uikit/index.js';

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
/** The right column: the least it is beside the left one, before it goes under it. */
const RIGHT_MIN = 300;
/** The name of a button of the game: how wide its field is. */
const NAME_W = 100;
/** Between two bindings of a button. */
const CHIP_GAP = 3;
/** How far a stick is pushed before it is taken for a binding. */
const STICK_PUSH = 0.6;
/** The pop-up that waits for a binding. */
const CAPTURE_W = 280;
const CAPTURE_H = 104;
/** How wide the names of the rows of WEB PAGE are. */
const WEB_LABEL_W = 52;
/** The longest path of a page that is typed. */
const SHELL_MAX = 127;
/** What a picture has to be to be the icon, and how many of them CHOOSE lists. */
const ICON_NEEDS = `square PNG, ${ICON_MIN} to ${ICON_MAX} pixels a side`;
const ICON_TIP = "The game's icon in the browser's tab and on a home screen";
const ICONS_MAX = 20;
/** Where a cart keeps no file, whatever it is. */
const NO_FOLDER = 'wrong folder';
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
        rows: ['gameSize', 'window', 'scaleMode', 'scaleNote', 'fullscreen', 'vsync', 'bootScreen'],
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
/** The text being typed into a field, not written yet, and what writes it. */
let typed: { id: string; text: string; write: (text: string) => void } | null = null;
/** The button of the game whose next binding is waited for; null when none is. */
let capturing: string | null = null;
/** How far the sticks were pushed in the frame before: one is taken as it is first pushed. */
let pushed: boolean[] = [];
/** The button of the game that is asked about before it is deleted; null when none is. */
let deleting: string | null = null;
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

/** The last path asked about, and whether the project has a file there. */
let shellAsked: { path: string; there: boolean } | null = null;

/** Whether the project has a file at a path, for the page of the web export. */
function shellThere(path: string): boolean {
    // Asked again when the file is read again, not in every frame: it is read to find out
    if (shellAsked?.path !== path) shellAsked = { path, there: fileExists(path) };
    return shellAsked.there;
}

/** The last path asked about for the icon, and what is wrong with it. */
let iconAsked: { path: string; fault: string } | null = null;

/** What keeps a file from being the web export's icon, or '' when nothing does. */
function findIconFault(named: string): string {
    const path = normalPath(named);

    // The export takes a path from cart.json only
    if (/^(?:[/\\]|[a-z]:)/i.test(named)) return 'not found';
    if (!/\.png$/i.test(path)) return 'not a PNG';
    if (!canHold(path)) return NO_FOLDER;
    // macOS and Windows find it all the same, but the export doesn't
    if (asOnDisk(path) !== path) return 'wrong case';
    const png = dev.pngInfo(path);
    if (png) return iconFault(png);
    return fileThere(path) ? 'not a PNG' : 'not found';
}

/** What findIconFault says of a path, asked once for each reading of cart.json. */
function iconFaultAt(path: string): string {
    if (iconAsked?.path !== path) iconAsked = { path, fault: findIconFault(path) };
    return iconAsked.fault;
}

/** Read cart.json again. */
function look(): void {
    cart = cartIn(readText(CART_FILE));
    shellAsked = null;
    iconAsked = null;
    readStamp = writeStamp();
    readFrame = sys.frame();
}

/** Read cart.json again when the editor wrote a file, and now and then for what others wrote. */
function lookIfStale(): void {
    const frame = sys.frame();

    if (readStamp !== writeStamp() || frame < readFrame || frame - readFrame >= LOOK_EVERY) look();
}

/**
 * Change cart.json: `change` gets its text and gives the new one, or null
 * for one it cannot change. `said` is what the bar then says. False, with
 * what stopped it said, when not written.
 */
function edit(change: (text: string) => string | null, said: string): boolean {
    const wrote = rewriteFile(CART_FILE, change);

    // When it was not what the page showed or not what can be changed, it shows now
    look();
    if (!wrote) return false;
    status(`${said}, in cart.json`);
    return true;
}

/** Write values of the page into cart.json, all of them or none. */
function putAll(changes: Change[], said: string): boolean {
    return edit((text) => withValues(text, changes), said);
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
    capturing = null;
    deleting = null;
    look();
    checkExports();
}

/** Whether the page waits for a binding, or asks: Esc is then its own. */
export function cartPageAsks(): boolean {
    return capturing !== null || deleting !== null;
}

/** Whether the page waits for a binding: a key is then one, whatever else it does. */
export function cartPageWaits(): boolean {
    return capturing !== null;
}

/**
 * Write the text that is being typed, if there is one: the page is closing,
 * or the keys have left its field.
 */
export function settleCartPage(): void {
    const was = typed;

    typed = null;
    was?.write(was.text);
}

/** What a field of the page shows: the text being typed into it, or the one it is given. */
function textNow(id: string, given: string): string {
    return typed?.id === id ? typed.text : given;
}

/**
 * A text field of the page. What is typed into it is kept by the page, and
 * `write` gets it when Enter is pressed or the keys go elsewhere; Esc drops it.
 */
function typedField(
    id: string,
    rect: DithrRect,
    given: string,
    opts: kit.FieldOpts,
    write: (text: string) => void,
): void {
    const mine = typed?.id === id;
    const res = kit.textField(id, rect, textNow(id, given), opts);

    if (res.cancelled) {
        if (mine) typed = null;
        return;
    }
    if (res.changed) {
        // Another field's text is written before this one is begun
        if (!mine) settleCartPage();
        typed = { id, text: res.text, write };
    }
    if (typed?.id === id && (res.entered || !res.focused)) settleCartPage();
}

/** A text of the cart, in a field. */
function drawText(field: Field, spec: TextSpec, rect: DithrRect, disabled: boolean): void {
    const chars = NARROW[field];
    const wide = chars ? Math.min(rect.w, chars * kit.charW() + 10) : rect.w;
    const id = cartFieldId(field);
    // One the file has longer than the game keeps is not cut here: it is said
    const long = tooLong(field, textNow(id, textOf(cart, field)));

    typedField(
        id,
        { ...rect, w: wide },
        textOf(cart, field),
        {
            max: spec.max,
            allow: spec.allow,
            hint: 'none',
            warn: long ? 'too long' : undefined,
            name: spec.label,
            tip: long ? `${spec.tip}\nThe game keeps the first ${spec.max} bytes of it` : spec.tip,
            disabled,
        },
        (raw) => {
            // A text with nothing in it is the one the game would have without it
            const text = raw.trim() || spec.unset;

            if (text !== textOf(cart, field)) put(field, text);
        },
    );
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

/** How tall a pane of so many rows is. */
function paneH(rows: Row[]): number {
    return kit.size.title + rows.length * ROW_H - ROW_GAP + kit.size.inner;
}

/** A pane of the form at the top of `rect`; gives how tall it is. */
function drawPane(title: string, rows: Row[], rect: DithrRect, disabled: boolean): number {
    const tall = paneH(rows);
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

// ─── BUTTONS ─────────────────────────────────────────────────────────────────

/** The press of a part of a button's row: its name, `add`, `delete`, or a binding's cross. */
function buttonId(at: number, part: string): string {
    return `cart:btn:${at}:${part}`;
}

/** How wide a binding is drawn: its text, and the cross that takes it out. */
function chipW(binding: string): number {
    return kit.size.pad + kit.textW(bindingText(binding)) + 2 + kit.size.ctrl;
}

/** How wide the button is that adds a binding. */
const ADD_W = kit.size.ctrl + 2;

/** Where the bindings of a button go, and the button that adds one after them, in `room`. */
function chipFlow(button: GameButton, room: number) {
    return flow([...button.bindings.map(chipW), ADD_W], room, CHIP_GAP);
}

/** The room the bindings have in a row as wide as `wide`: beside the name, and the cross at its end. */
function chipRoom(wide: number): number {
    return wide - NAME_W - 2 * kit.size.gap - kit.size.ctrl;
}

/** How tall the row of a button is: a line for as many bindings as fit, and more for the rest. */
function buttonRowH(button: GameButton, wide: number): number {
    return chipFlow(button, chipRoom(wide)).lines * ROW_H;
}

/** Give a button of the game another name, where it is in the file. */
function renameButton(button: GameButton, raw: string, others: string[]): void {
    const name = raw.trim();
    const wrong = nameProblem(name, others);

    if (name === button.name) return;
    if (wrong) {
        status(wrong, 4);
        return;
    }
    edit((text) => withButtonNamed(text, button.name, name), `${button.name} is now ${name}`);
}

/** The row of a button of the game: its name, what presses it, and the cross that deletes it. */
function drawButtonRow(all: GameButton[], at: number, rect: DithrRect, off: boolean): void {
    const button = all[at];
    // Every other name of the list, of a member that is no button too
    const others = namesOf(cart).filter((name) => name !== button.name);
    const nameId = buttonId(at, 'name');
    const typedName = textNow(nameId, button.name).trim();
    const left = rect.x + NAME_W + kit.size.gap;
    const places = chipFlow(button, chipRoom(rect.w)).places;
    const full = button.bindings.length >= MAX_BINDINGS;
    const cross = {
        x: rect.x + rect.w - kit.size.ctrl,
        y: rect.y,
        w: kit.size.ctrl,
        h: kit.size.ctrl,
    };

    typedField(
        nameId,
        { x: rect.x, y: rect.y, w: NAME_W, h: kit.size.ctrl },
        button.name,
        {
            max: NAME_MAX,
            invalid: typedName !== button.name && nameProblem(typedName, others) !== '',
            name: 'Name',
            tip: `What the game asks for: input.btn('${button.name}')`,
            disabled: off,
        },
        (raw) => renameButton(button, raw, others),
    );
    button.bindings.forEach((binding, idx) => {
        const place = places[idx];
        const chip = {
            x: left + place.x,
            y: rect.y + place.line * ROW_H,
            w: chipW(binding),
            h: kit.size.ctrl,
        };
        const text = {
            ...chip,
            x: chip.x + kit.size.pad,
            w: chip.w - kit.size.pad - kit.size.ctrl,
        };
        const known = knownBinding(binding);

        kit.fill(chip, kit.theme.raised);
        kit.label(text, bindingText(binding), { kind: known ? 'plain' : 'warning' });
        if (!known) {
            kit.tipOver(
                text,
                binding,
                'The engine does not know this one, and takes no notice of it',
            );
        }
        const out = kit.button(
            buttonId(at, `${idx}:remove`),
            { ...chip, x: chip.x + chip.w - kit.size.ctrl, w: kit.size.ctrl },
            '',
            {
                icon: kit.CROSS_ICON,
                name: 'Delete',
                tip: `${bindingText(binding)} no longer presses ${button.name}`,
                disabled: off,
            },
        );
        if (out.pressed) {
            edit(
                (file) => withoutBinding(file, button.name, idx, binding),
                `${button.name}: ${bindingText(binding)} deleted`,
            );
        }
    });
    const last = places[places.length - 1];
    const add = kit.button(
        buttonId(at, 'add'),
        { x: left + last.x, y: rect.y + last.line * ROW_H, w: ADD_W, h: kit.size.ctrl },
        '+',
        {
            name: 'Add',
            tip: full
                ? `A button has ${MAX_BINDINGS} at the most`
                : `Add what presses ${button.name}: a key, a button or a stick of a pad, a button of the mouse`,
            disabled: off || full,
        },
    );
    if (add.pressed) {
        // A name being typed in the row is written first: the button is then called that
        settleCartPage();
        kit.setFocus(null);
        capturing = buttonsOf(cart)[at]?.name ?? null;
        pushed = [];
    }
    const gone = kit.button(buttonId(at, 'delete'), cross, '', {
        icon: kit.CROSS_ICON,
        kind: 'danger',
        name: 'Delete',
        tip: `Delete ${button.name}`,
        disabled: off,
    });
    if (gone.pressed) {
        settleCartPage();
        const now = buttonsOf(cart)[at];

        // One that nothing presses is not asked about
        if (now && now.bindings.length > 0) deleting = now.name;
        else if (now) edit((text) => withoutButton(text, now.name), `${now.name} deleted`);
    }
}

/** How tall the BUTTONS pane is in a column as wide as `wide`. */
function buttonsPaneH(wide: number): number {
    const all = buttonsOf(cart);
    const inside = wide - 2 * kit.size.inner;
    const rows = all.reduce((sum, button) => sum + buttonRowH(button, inside), 0);

    // The rows, or two lines that say there are none, and + NEW under them
    return (
        kit.size.title +
        (all.length > 0 ? rows : 2 * kit.size.line + ROW_GAP) +
        kit.size.ctrl +
        kit.size.inner
    );
}

/** The BUTTONS pane, at the top of `rect`; gives how tall it is. */
function drawButtons(rect: DithrRect, off: boolean): number {
    const all = buttonsOf(cart);
    const tall = buttonsPaneH(rect.w);
    const full = all.length >= MAX_BUTTONS;
    const { body } = kit.pane('cart:pane:BUTTONS', { ...rect, h: tall }, 'BUTTONS');
    const label = '+ NEW';
    let top = body.y;

    if (all.length === 0) {
        kit.label({ ...body, h: kit.size.line }, 'No buttons yet', { kind: 'dim' });
        kit.label(
            { ...body, y: body.y + kit.size.line, h: kit.size.line },
            "A button is a name the game asks for, as in input.btn('jump'), and what presses it",
            { kind: 'dim' },
        );
    }
    all.forEach((button, at) => {
        drawButtonRow(all, at, { x: body.x, y: top, w: body.w, h: kit.size.ctrl }, off);
        top += buttonRowH(button, body.w);
    });
    // + NEW is under the list, as in every pane that lists what the project has
    if (all.length === 0) top += 2 * kit.size.line + ROW_GAP;
    const add = kit.button(
        'cart:btn:new',
        { x: body.x, y: top, w: kit.buttonW(label), h: kit.size.ctrl },
        label,
        {
            name: 'New button',
            tip: full
                ? `A game has at most ${MAX_BUTTONS} buttons`
                : 'Add a button for the game to ask for',
            disabled: off || full,
        },
    );
    if (add.pressed) {
        // A name being typed is written first, and may be the one this would have had
        settleCartPage();
        const name = newName(namesOf(cart));

        // Its name is the first thing to give it: the field has the keys, with all of it chosen
        if (edit((text) => withButton(text, name), `New button: ${name}`)) {
            kit.setFocus(buttonId(buttonsOf(cart).length - 1, 'name'), true);
        }
    }
    return tall;
}

/** The binding pressed in this frame, if one is: a key but Esc, then a pad, then a stick. */
function bindingPressed(): string | null {
    let found: string | null = null;

    KEY_NAMES.forEach((name, at) => {
        if (found === null && name !== 'ESCAPE' && key.btnp(at + 1)) found = `KEY_${name}`;
    });
    for (let index = 0; index < pad.count(); index++) {
        PAD_NAMES.forEach((name, code) => {
            if (found === null && pad.btnp(code, index)) found = `PAD_${name}`;
        });
        AXIS_NAMES.forEach((name, axis) => {
            const slot = index * AXIS_NAMES.length + axis;
            const now = Math.abs(pad.axis(axis, index)) > STICK_PUSH;

            // A stick that was pushed already as the wait began is not taken
            if (found === null && now && pushed[slot] === false) found = `PAD_AXIS_${name}`;
            pushed[slot] = now;
        });
    }
    return found;
}

// ─── WEB PAGE ────────────────────────────────────────────────────────────────

/** What the WEB PAGE pane showed when it was last drawn: the toolbar lit, the page, and its mark. */
let webShown = '';

/** What the WEB PAGE pane last showed, as `ON|web/shell.html|not found`. */
export function cartWebShown(): string {
    return webShown;
}

/** What the Icon row last showed: the path, and what is wrong with it, as `art.png|not square`. */
let iconShown = '';

/** What the Icon row last showed. */
export function cartIconShown(): string {
    return iconShown;
}

/** How tall the WEB PAGE pane is: the toolbar, what it does, the page, and the icon. */
function webPaneH(): number {
    return kit.size.title + 4 * ROW_H - ROW_GAP + kit.size.inner;
}

/** Give the project a page of its own: a copy of the built-in one, or the one it has there. */
function customizePage(): void {
    // One that cannot be read is there too
    const had = fileThere(SHELL_FILE);

    // Not for a cart.json that cannot name it
    if (withShell(readText(CART_FILE) ?? '', SHELL_FILE) === null) {
        statusError('Could not change cart.json as it is now');
        return;
    }
    // One that is there is not written over: it is the project's
    if (!had && !writeText(SHELL_FILE, SHELL_HTML)) {
        statusError(`Could not write ${SHELL_FILE}: ${writeError()}`);
        return;
    }
    if (!edit((text) => withShell(text, SHELL_FILE), `Page: ${SHELL_FILE}`)) {
        // Nothing is left half done: the copy just made goes, and the bar says what stopped it
        if (!had) removeText(SHELL_FILE);
        return;
    }
    status(
        had
            ? `The page is ${SHELL_FILE}, which the project had`
            : `${SHELL_FILE} is a copy of the built-in page: change it on the CODE tab`,
        5,
    );
}

/** Name the page the project's own page is, as typed: none is the built-in one. */
function putShell(raw: string): void {
    const path = raw.trim().replace(/\\/g, '/');

    if (path === (shellOf(cart) ?? '')) return;
    if (path === '') edit(withoutShell, 'Page: built-in');
    else edit((text) => withShell(text, path), `Page: ${path}`);
}

/** The Page row: the built-in page and CUSTOMIZE, or the path of the project's own and DEFAULT. */
function drawPage(page: DithrRect, shownBar: string, off: boolean): void {
    const shell = shellOf(cart);

    if (shell === null) {
        const text = 'Built-in';
        const label = 'CUSTOMIZE';
        const after = page.x + kit.textW(text) + 2 * kit.size.gap;

        kit.label(page, text);
        const own = kit.button(
            'cart:shell:customize',
            { ...page, x: after, w: kit.buttonW(label) },
            label,
            {
                tip: `Give the project its own copy of the page to change: ${SHELL_FILE}`,
                disabled: off,
            },
        );
        webShown = `${shownBar}|${text}`;
        if (own.pressed) {
            settleCartPage();
            customizePage();
        }
        return;
    }
    const label = 'DEFAULT';
    const wide = kit.buttonW(label);
    const id = 'cart:shell';
    // What is typed is looked for as it would be written; what the file has, as it has it
    const sought = typed?.id === id ? typed.text.trim().replace(/\\/g, '/') : shell;
    const missing = sought !== '' && !shellThere(sought);

    typedField(
        id,
        { ...page, w: page.w - wide - kit.size.gap },
        shell,
        {
            max: SHELL_MAX,
            invalid: missing,
            warn: missing ? 'not found' : undefined,
            name: 'Page',
            tip: missing
                ? 'The project has no such file: the web export fails'
                : 'The page the web export is made with, a file of the project',
            disabled: off,
        },
        putShell,
    );
    const back = kit.button(
        'cart:shell:default',
        { ...page, x: page.x + page.w - wide, w: wide },
        label,
        {
            tip: 'Use the built-in page again: the file is kept',
            disabled: off,
        },
    );
    webShown = `${shownBar}|${textNow(id, shell)}${missing ? '|not found' : ''}`;
    if (back.pressed) {
        // A path being typed is dropped with the path; another field's text is written
        if (typed?.id === id) typed = null;
        else settleCartPage();
        kit.setFocus(null);
        edit(withoutShell, 'Page: built-in');
    }
}

/** Name the icon, as typed or chosen: none is dithr's own. */
function putIcon(raw: string): void {
    const path = normalPath(raw.trim());

    if (path === (iconOf(cart) ?? '')) return;
    if (path === '') edit(withoutIcon, "Icon: dithr's own");
    else edit((text) => withIcon(text, path), `Icon: ${path}`);
}

/** What iconPaths found, and the reading of the project's files it is from. */
let icons: { stamp: number; paths: string[] } | null = null;

/** The project's pictures that can be the icon. */
function iconPaths(): string[] {
    const files = projectFiles();
    const stamp = filesStamp();

    if (icons?.stamp !== stamp) {
        const fits = (path: string): boolean => {
            const png = canHold(path) ? dev.pngInfo(path) : null;
            return png !== null && iconFault(png) === '';
        };
        icons = { stamp, paths: files.filter(fits) };
    }
    return icons.paths;
}

/** The Icon row: the path of the picture, CHOOSE, and DEFAULT when there is a path. */
function drawIcon(rect: DithrRect, off: boolean): void {
    const id = 'cart:icon';
    const icon = iconOf(cart);
    const chooseW = kit.buttonW('CHOOSE');
    const backW = icon === null ? 0 : kit.buttonW('DEFAULT') + kit.size.gap;
    const wide = rect.w - chooseW - kit.size.gap - backW;
    // What is typed is looked for as it would be written; what the file has, as it has it
    const sought = typed?.id === id ? normalPath(typed.text.trim()) : (icon ?? '');
    const fault = sought === '' ? '' : iconFaultAt(sought);
    const needs = `The web export fails: it needs a ${ICON_NEEDS}`;
    const where =
        'The web export fails: a cart has nothing of build/, node_modules/ or dot folders';
    const wrong = fault === NO_FOLDER ? where : needs;

    typedField(
        id,
        { ...rect, w: wide },
        icon ?? '',
        {
            max: SHELL_MAX,
            hint: "Dithr's own",
            invalid: fault !== '',
            warn: fault === '' ? undefined : fault,
            name: 'Icon',
            tip: fault === '' ? ICON_TIP : wrong,
            disabled: off,
        },
        putIcon,
    );
    iconShown = `${textNow(id, icon ?? '')}${fault === '' ? '' : `|${fault}`}`;

    const paths = iconPaths();
    const none = paths.length === 0;
    const more = paths.length - ICONS_MAX;
    const lines: kit.MenuItem[] = paths
        .slice(0, ICONS_MAX)
        .map((path) => ({ label: path, tick: path === icon }));

    if (more > 0) lines.push({ label: `${more} more: type the path`, disabled: true });
    const left = rect.x + wide + kit.size.gap;
    const { picked } = kit.menuButton(
        'cart:icon:choose',
        { ...rect, x: left, w: chooseW },
        'CHOOSE',
        lines,
        { tip: none ? `The project has no ${ICON_NEEDS}` : ICON_TIP, disabled: off || none },
    );
    const back =
        icon !== null &&
        kit.button(
            'cart:icon:default',
            { ...rect, x: left + chooseW + kit.size.gap, w: backW - kit.size.gap },
            'DEFAULT',
            { tip: "Use dithr's icon again: the file is kept", disabled: off },
        ).pressed;

    if (picked === null && !back) return;
    // A path being typed is dropped; another field's text is written
    if (typed?.id === id) typed = null;
    else settleCartPage();
    kit.setFocus(null);
    putIcon(picked === null ? '' : paths[picked]);
}

/** The WEB PAGE pane, at the top of `rect`; gives how tall it is. */
function drawWeb(rect: DithrRect, off: boolean): number {
    const tall = webPaneH();
    const { body } = kit.pane('cart:pane:WEB PAGE', { ...rect, h: tall }, 'WEB PAGE');
    const row = (at: number, label: string): DithrRect =>
        kit.formRow(
            { x: body.x, y: body.y + at * ROW_H, w: body.w, h: kit.size.ctrl },
            label,
            WEB_LABEL_W,
        );
    const which = toolbarOf(cart);
    const bar = row(0, 'Toolbar');
    const chosen = kit.choice(
        'cart:toolbar',
        { ...bar, w: kit.choiceW(TOOLBAR_LABELS) },
        TOOLBAR_LABELS,
        which,
        {
            name: 'Toolbar',
            tip: 'The bar under the game on its web page: FULLSCREEN and the "Made with Dithr" link',
            disabled: off,
        },
    );

    // What the one chosen does. A value the export refuses has none lit, and no line
    if (which >= 0) kit.label(row(1, ''), TOOLBAR_NOTES[which], { kind: 'dim' });
    if (chosen.changed) {
        edit((text) => withToolbar(text, chosen.value), `Toolbar: ${TOOLBAR_LABELS[chosen.value]}`);
    }

    drawPage(row(2, 'Page'), which < 0 ? 'none' : TOOLBAR_LABELS[which], off);
    drawIcon(row(3, 'Icon'), off);
    return tall;
}

// ─── EXPORT ──────────────────────────────────────────────────────────────────

/** How wide the names of the rows of EXPORT are. */
const EXPORT_LABEL_W = 64;
/** What the pane says in place of exporting, in an editor that dithrkit dev did not start. */
const NO_EXPORT = 'Start the editor with dithrkit dev to export from here';

/** What the EXPORT pane showed when it was last drawn: each row as `cart:idle:build/`. */
let exportShown = '';

/** What the EXPORT pane last showed, a row after a row with `|` between. */
export function cartExportShown(): string {
    return exportShown;
}

/** How tall the EXPORT pane is: its rows, under a line when nothing can be exported. */
function exportPaneH(): number {
    const lines = EXPORT_ROWS.length + (canExport() ? 0 : 1);

    return kit.size.title + lines * ROW_H - ROW_GAP + kit.size.inner;
}

/** The EXPORT pane, at the top of `rect`; gives how tall it is. */
function drawExport(rect: DithrRect, off: boolean): number {
    const tall = exportPaneH();
    const { body } = kit.pane('cart:pane:EXPORT', { ...rect, h: tall }, 'EXPORT');
    const able = canExport();
    const wide = kit.buttonW('EXPORT');
    const said: string[] = [];
    let top = body.y;

    if (!able) {
        kit.label({ x: body.x, y: top, w: body.w, h: kit.size.ctrl }, NO_EXPORT, {
            kind: 'warning',
        });
        said.push(NO_EXPORT);
        top += ROW_H;
    }
    for (const row of EXPORT_ROWS) {
        const line = kit.formRow(
            { x: body.x, y: top, w: body.w, h: kit.size.ctrl },
            row.label,
            EXPORT_LABEL_W,
        );
        const state = exportState(row);
        const note = { ...line, x: line.x + wide + 2 * kit.size.gap };
        const pressed = kit.button(`cart:export:${row.target}`, { ...line, w: wide }, 'EXPORT', {
            name: `Export: ${row.label}`,
            tip: row.tip,
            disabled: off || !able || exporting() || state.phase === 'needs',
        }).pressed;

        // What was written can be looked at: SHOW, at the end of its row
        let end = line.x + line.w;

        if (canShow(row)) {
            const showW = kit.buttonW('SHOW');
            const show = kit.button(
                `cart:export:show:${row.target}`,
                { ...line, x: end - showW, w: showW },
                'SHOW',
                {
                    name: `Show: ${row.label}`,
                    tip: `Show ${state.dir}/ in ${FILE_MANAGER}`,
                    disabled: off,
                },
            );

            end -= showW + kit.size.gap;
            if (show.pressed) showExport(row);
        }
        // And the web page played: TRY, before it
        if (canTry(row)) {
            const tryW = kit.buttonW('TRY');
            const tried = kit.button(
                `cart:export:try:${row.target}`,
                { ...line, x: end - tryW, w: tryW },
                'TRY',
                {
                    name: `Try: ${row.label}`,
                    tip: 'Open the page in the browser, served from this machine until the editor closes',
                    disabled: off,
                },
            );

            end -= tryW + kit.size.gap;
            if (tried.pressed) tryExport(row);
        }
        note.w = end - note.x;
        if (state.phase === 'done') kit.label(note, state.text, { col: kit.theme.ok });
        else if (state.phase === 'failed') kit.label(note, state.text, { kind: 'error' });
        else if (state.phase === 'needs') kit.label(note, state.text, { kind: 'warning' });
        else kit.label(note, state.text, { kind: state.phase === 'idle' ? 'dim' : 'plain' });
        said.push(`${row.target}:${state.phase}:${state.text}`);
        if (pressed) {
            // The export is made from the files: a text being typed is written first
            settleCartPage();
            startExport(row);
        }
        top += ROW_H;
    }
    exportShown = said.join('|');
    return tall;
}

/** The frame a question was last open over the wait for a binding. */
let askedOver = -2;

/**
 * The pop-up that waits for what is to press a button of the game, and takes
 * it. With `off`, a question of the editor's is open over it: the keys are
 * that one's, in the frame that answers it too.
 */
function drawCapture(name: string, off: boolean): void {
    const frame = sys.frame();
    const quiet = off || frame < askedOver || frame - askedOver <= 1;
    const fresh = kit.appeared('cart:capture') || quiet;
    const title = `WHAT PRESSES ${name.toUpperCase()}?`;
    let taken: string | null = null;
    let quit = false;

    const res = kit.popup(
        'cart:capture',
        kit.cutText(title, CAPTURE_W - 40),
        CAPTURE_W,
        CAPTURE_H,
        (body) => {
            const box = {
                x: body.x,
                y: body.y + 2 * kit.size.line,
                w: body.w,
                h: 2 * kit.size.line,
            };
            const cancel = 'CANCEL';
            const wide = kit.buttonW(cancel);

            kit.label(
                { ...body, h: kit.size.line },
                'Press a key, or a button or a stick of a pad',
                {
                    align: 'center',
                },
            );
            // The mouse has its buttons pressed here, where a press means nothing else
            kit.fill(box, kit.theme.back);
            kit.edge(box, kit.theme.edge);
            const over = kit.control('cart:capture:mouse', box);
            kit.label(box, 'or press a button of the mouse here', { kind: 'dim', align: 'center' });
            if (over.hover && !fresh) {
                MOUSE_NAMES.forEach((button, code) => {
                    if (taken === null && mouse.btnp(code)) taken = `MOUSE_${button}`;
                });
            }
            quit = kit.button(
                'cart:capture:cancel',
                {
                    x: body.x + body.w - wide,
                    y: body.y + body.h - kit.size.ctrl,
                    w: wide,
                    h: kit.size.ctrl,
                },
                cancel,
                { key: 'Esc', disabled: off },
            ).pressed;
        },
    );

    if (off) askedOver = frame;
    // The frame it opens in has the press that opened it
    if (!fresh && taken === null && !quit && !res.closed) taken = bindingPressed();
    else bindingPressed();
    if (quiet) return;
    if (quit || res.closed) {
        capturing = null;
        return;
    }
    if (taken === null) return;
    capturing = null;
    const binding: string = taken;
    const has = buttonsOf(cart).find((button) => button.name === name);

    if (has?.bindings.includes(binding)) {
        status(`${bindingText(binding)} presses ${name} already`);
        return;
    }
    edit((text) => withBinding(text, name, binding), `${name}: ${bindingText(binding)} added`);
}

/** The question before a button of the game that has bindings is deleted. */
function drawDeleting(name: string): void {
    const count = buttonsOf(cart).find((button) => button.name === name)?.bindings.length ?? 0;
    const answer = kit.ask(
        'cart:delete',
        `Delete the button ${name}, with the ${count === 1 ? 'one thing that presses' : `${count} things that press`} it?`,
        ['CANCEL', { label: 'DELETE', kind: 'danger' }],
    );

    if (answer === null) return;
    deleting = null;
    if (answer === 1) edit((text) => withoutButton(text, name), `${name} deleted`);
}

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
        // Nothing of the form shows: nor does what it asked
        capturing = null;
        deleting = null;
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
    const now = screenOf(cart);
    const stale = gameRuns() && playedSize && !sameSize(playedSize, now) ? playedSize : null;
    const waitH = open >= 0 ? NOTICE_H + GAP : 0;
    // Two columns where both have room, else the right one under the left
    const beside = area.w >= LEFT_MIN + GAP + RIGHT_MIN;
    const left = beside
        ? Math.max(Math.floor((area.w - GAP) * LEFT_PART), LEFT_MIN)
        : area.w - kit.size.bar;
    const right = beside ? area.w - left - GAP - kit.size.bar : left;
    const panesH = PANES.reduce((sum, pane) => sum + paneH(pane.rows) + GAP, 0);

    if (sizeWas && sameSize(sizeWas, now)) sizeWas = null;
    const leftH = panesH + (sizeWas || stale ? NOTICE_H + GAP : 0);
    const rightH = buttonsPaneH(right) + GAP + webPaneH() + GAP + exportPaneH() + GAP;
    const allH = waitH + (beside ? Math.max(leftH, rightH) : leftH + rightH) - GAP;

    kit.scrollArea('cart:page', area, allH, (inner) => {
        let top = inner.y;

        if (open >= 0) top += drawWaiting(open, { ...inner, y: top }, disabled) + GAP;
        const columnTop = top;
        for (const pane of PANES) {
            top +=
                drawPane(pane.title, pane.rows, { x: inner.x, y: top, w: left, h: 0 }, off) + GAP;
        }
        if (sizeWas || stale) {
            drawSizeChanged(sizeWas, stale, { x: inner.x, y: top, w: left, h: NOTICE_H }, off);
            top += NOTICE_H + GAP;
        }
        const side = beside
            ? { x: inner.x + left + GAP, y: columnTop, w: right, h: 0 }
            : { x: inner.x, y: top, w: right, h: 0 };

        side.y += drawButtons(side, off) + GAP;
        side.y += drawWeb(side, off) + GAP;
        drawExport(side, off);
    });
    if (capturing !== null) drawCapture(capturing, disabled);
    else if (deleting !== null) drawDeleting(deleting);
}
