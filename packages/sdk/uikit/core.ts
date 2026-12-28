// ─── uikit: a frame of controls ──────────────────────────────────────────────
//
// begin(), then one call for each control, then end(). A control is given an
// id, a rect and its value. It asks the mouse about its rect, draws itself
// and gives back what happened; it keeps nothing of the caller's. So call the
// controls where drawing is done, in `_draw`. end() draws what lies on top of
// them all: the menus, then the tip.
//
// A pop-up or a menu lies over the controls under it. A press belongs to the
// first rect asked about, and those controls are asked first, so the kit
// keeps them from it: every control is on a layer, the screen on 0, each
// pop-up one higher, a menu on top, and a control under the highest layer of
// the frame before is told nothing.
//
// The kit keeps little between frames: which control has the keys, what is
// being typed into it, how long the pointer has rested on a control, and how
// far each scroll area has been scrolled.
//
// With begin({ nav: true }) one control always has the focus, and the arrows
// or a gamepad move it: every control tells stop() where it is, end() moves
// the focus to the nearest one, and a control that has it is pressed by the
// confirm button. A control uses what it needs of the frame's turn, as a
// slider does Left and Right, and end() moves by what is left. Having the
// focus is not typing then: a field is typed into once it has been pressed.

import { type NavArea, type NavStop, type NavTurn, dropHeld, nearest, readNav } from './nav.js';
import { size, theme } from './theme.js';
import { edge, fill, print, textW, wrapText } from './text.js';

/** What every control takes besides its own options. */
export interface ControlOpts {
    /** What the control does, for its tip. It wraps; `\n` starts a new line. */
    tip?: string | undefined;
    /** Its key as text, `B` or `Ctrl+S`: shown in its tip and listed by keys(). */
    key?: string | undefined;
    /** A second key that does the same: shown after the first in its tip, and listed with it. */
    key2?: string | undefined;
    /**
     * What its key does, in the list of keys, where its name does not say it. With `''`
     * the key is not listed.
     */
    does?: string | undefined;
    /** Its name in its tip and in the list of keys, when its label is not one. */
    name?: string | undefined;
    /** It cannot be used: it is drawn dim and takes no press. */
    disabled?: boolean | undefined;
}

/** A key that a control on screen declared, and what it does. */
export interface KeyEntry {
    name: string;
    key: string;
}

/** The tip on screen: whose it is, its lines and its box. */
export interface TipShown {
    id: string;
    lines: string[];
    box: DithrRect;
}

/** What a tip is made from. */
interface TipSource {
    id: string;
    rect: DithrRect;
    title: string;
    body: string;
}

/** Frames the pointer rests on a control before its tip shows: half a second at 60 a second. */
export const TIP_FRAMES = 30;

/** What the id of a tip of text begins with, and then where it is. */
const TEXT_TIP = 'tip@';

/** The control under the pointer this frame. */
let hot: TipSource | null = null;
/** The control that has the keys, as it was asked about this frame. */
let keyed: TipSource | null = null;
/** The control whose tip is waited for, and for how many frames. */
let restId: string | null = null;
let restFrames = 0;
/** The control that has the keys, and whether it was given them this frame. */
let focusId: string | null = null;
let focusNew = false;
/** The control a button went down on this frame. */
let pressedId: string | null = null;
/** The pointer is over text that can be typed into, or chooses some of it. */
let textUnder = false;
/** The keys declared this frame, and in the last whole frame. */
let declared: KeyEntry[] = [];
let lastDeclared: KeyEntry[] = [];
/** The tip as end() last drew it. */
let tip: TipShown | null = null;
/** Whether the control that has the keys takes text: every key is then its own. */
let focusText = false;

/** The layer of a menu: above every pop-up. */
const MENU_LAYER = 1000;
/** The layer of the controls being asked about now, and how many pop-ups this frame has. */
let layer = 0;
let popups = 0;
/** The highest layer of this frame, and of the frame before. */
let topLayer = 0;
let blockLayer = 0;
/** Drawing put off to end(), to lie over the controls. */
let later: (() => void)[] = [];
/** Whether something the kit does not draw lies over the controls asked about now. */
let under = false;
/** The control that has the keys is under such a cover: it keeps them, and has no tip. */
let keyedUnder = false;
/** The rects that drawing and presses are cut to, the innermost last. */
let clips: DithrRect[] = [];
/** A rect that this frame's tip keeps clear of, or null. */
let avoid: DithrRect | null = null;
/** The ids told to appeared() this frame, and in the frame before. */
let live = new Set<string>();
let lastLive = new Set<string>();

/** What a frame of controls takes. */
export interface BeginOpts {
    /**
     * The arrows and a gamepad move from control to control, and a button
     * presses the one that has the focus. For a game's menus.
     */
    nav?: boolean | undefined;
}

/** Whether this frame moves the focus with the keys and a gamepad. */
let navOn = false;
/** Whether this is the first frame of a menu: what opened it is still pressed, and does nothing in it. */
let opening = false;
/** What is left of this frame's keys and buttons. */
let turn: NavTurn = { dx: 0, dy: 0, confirm: false, back: false };
/** The places the focus can be, in the order they were drawn. */
let stops: NavStop[] = [];
/** Whether the controls asked about now are parts of one that is a stop itself. */
let inParts = false;
/** The scroll area being drawn. */
let area: NavArea | null = null;
/** Whether the focus shows: a key or a button was used last, not the mouse or a finger. */
let ringOn = true;
/** Whether the pointer counts for what is lit: it moved since a key or a button was used. */
let pointing = true;
let pointerX = 0;
let pointerY = 0;
/** The layer the focus was on, and the control it was on in each layer. */
let navLayer = 0;
const homes = new Map<number, string>();
/** The control last brought into view. */
let shownId: string | null = null;
/** The control out of view that a key or a button was last spent on, to scroll to it. */
let soughtId: string | null = null;
/** The layer where nothing has the focus until a direction is pressed. */
let unfocused = -1;
/** The game's frame of the last begin(): a menu that was away starts anew. */
let navFrame = -2;
/** Whether setFocus was called since the last end(), and whether it changed the control. */
let focusAsked = false;
let focusChanged = false;
/** The game's frame of the last end() that moved the focus. */
let movedAt = -1;

/** Whether the caller has this frame's Up and Down. */
let arrowsTaken = false;

/**
 * Say that Up and Down are the caller's this frame, as with Alt they may be:
 * the list that has the keys leaves them alone, and they do not move the
 * focus. Call it before the controls.
 */
export function takeArrows(): void {
    arrowsTaken = true;
    turn.dy = 0;
}

/** Whether Up and Down are the caller's this frame. */
export function arrowsGone(): boolean {
    return arrowsTaken;
}

/** Whether the caller has this frame's Left and Right. */
let sidesTaken = false;

/**
 * Say that Left and Right are the caller's this frame: the field that has the
 * keys leaves its caret where it is, and they do not move the focus. Call it
 * before the controls.
 */
export function takeSideArrows(): void {
    sidesTaken = true;
    turn.dx = 0;
}

/** Whether Left and Right are the caller's this frame. */
export function sideArrowsGone(): boolean {
    return sidesTaken;
}

/** Whether the last menu moved with the keys and a gamepad is no longer drawn. */
function menuGone(): boolean {
    return navOn && !focusAsked && sys.frame() - navFrame > 1;
}

/** Read the keys and the buttons that move through the controls. */
function beginNav(): void {
    const now = sys.frame();
    const first = now - navFrame > 1 || now < navFrame;
    const wasTyping = typing();

    navFrame = now;
    opening = first;
    if (first) {
        // The menu was not on screen: it opens as new
        if (!focusAsked) focusId = null;
        if (focusId === null) focusText = false;
        homes.clear();
        navLayer = 0;
        shownId = null;
        soughtId = null;
        // The focus shows, unless the mouse or a finger opened the menu
        ringOn = !mouse.btn(mouse.LEFT);
        blockLayer = 0;
        lastLive = new Set();
    }
    // One given the keys since the last frame is not pressed by the button that did it
    focusNew = focusChanged && focusId !== null;

    turn = readNav(first, wasTyping);
    const goes = turn.dx !== 0 || turn.dy !== 0;
    if (mouse.x() !== pointerX || mouse.y() !== pointerY) pointing = true;
    pointerX = mouse.x();
    pointerY = mouse.y();
    if (goes || turn.confirm || turn.back) {
        pointing = false;
        if (wasTyping) {
            // Any button of a gamepad ends the typing, and does nothing else
            focusText = false;
            turn = { dx: 0, dy: 0, confirm: false, back: false };
        } else if (!ringOn) {
            // The first press shows where the focus is
            turn = { ...turn, dx: 0, dy: 0, confirm: false };
            shownId = null;
        }
        ringOn = true;
    }
    if (mouse.btnp(mouse.LEFT) || mouse.btnp(mouse.RIGHT)) {
        ringOn = false;
        pointing = true;
        // An action can be a mouse button or a touch: that is a press where the pointer is
        turn.confirm = false;
    }
    if (arrowsTaken) turn.dy = 0;
    if (sidesTaken) turn.dx = 0;
}

/** Start a frame of controls. */
export function begin(opts: BeginOpts = {}): void {
    hot = null;
    keyed = null;
    pressedId = null;
    textUnder = false;
    focusNew = false;
    declared = [];
    layer = 0;
    popups = 0;
    topLayer = 0;
    later = [];
    live = new Set();
    avoid = null;
    under = false;
    keyedUnder = false;
    while (clips.length > 0) clipPop();
    navOn = opts.nav === true;
    opening = false;
    stops = [];
    inParts = false;
    area = null;
    unfocused = -1;
    if (navOn) beginNav();
}

/** Take in that the pointer is over text that can be typed into, or chooses some of it. */
export function noteText(): void {
    textUnder = true;
}

/**
 * Whether the pointer is over a field that takes text, or chooses text in one,
 * among those asked about so far this frame: for a pointer that shows it.
 */
export function overText(): boolean {
    return textUnder;
}

/** Whether the keys and a gamepad move the focus this frame. */
export function navigating(): boolean {
    return navOn;
}

/**
 * Whether Back was pressed with no pop-up and no menu open to close: leave
 * the screen, or go on with the game. Ask between begin({ nav: true }) and end().
 */
export function back(): boolean {
    return navOn && turn.back && !overlayOpen();
}

/** Whether end() moved the focus in this frame: ask right after it, to play a sound for it. */
export function focusMoved(): boolean {
    return movedAt === sys.frame();
}

/** What is left of the frame's turn for the pop-up or the menu being drawn, or null. */
export function layerTurn(): NavTurn | null {
    return navOn && !blocked() ? turn : null;
}

/** Leave the focus on no control until a direction is pressed: no answer of a question is safe. */
export function startUnfocused(): void {
    unfocused = layer;
}

/**
 * Say that the controls from here on are parts of one that is a stop itself,
 * until asParts gets what it gave. A slider's pips are not stops of their own.
 */
export function asParts(on: boolean): boolean {
    const was = inParts;
    inParts = on;
    return was;
}

/** Say which scroll area the controls from here on are in. Gives the one before. */
export function inArea(next: NavArea | null): NavArea | null {
    const was = area;
    area = next;
    return was;
}

/** Whether to show that a control has the focus. */
export function ringed(id: string): boolean {
    return focusId === id && (!navOn || ringOn || focusText);
}

/** Whether a key or a gamepad moves the focus, and was used last. */
export function focusShown(): boolean {
    return navOn && ringOn;
}

/** Whether a control that has the focus is lit for it, as the pointer lights one. */
export function focusLit(id: string): boolean {
    return navOn && ringed(id);
}

/** Whether a control that takes text has the keys to type with. */
export function takesText(id: string): boolean {
    return focusId === id && (!navOn || focusText);
}

/**
 * Whether a control was given the keys in this frame of a menu: the key that
 * did it is not text for it.
 */
export function justGiven(id: string): boolean {
    return navOn && focusNew && focusId === id;
}

/** Whether the pointer lights nothing: a key or a button was used since it moved. */
export function pointerRests(): boolean {
    return navOn && !pointing;
}

/** End the typing in a control: the keys leave it, or with nav the focus stays, on `id`. */
export function endTyping(id: string): void {
    setFocus(navOn ? id : null);
}

/** Draw the focus around a control of several parts. */
export function ringAround(id: string, rect: DithrRect): void {
    if (focusLit(id)) {
        edge({ x: rect.x - 1, y: rect.y - 1, w: rect.w + 2, h: rect.h + 2 }, theme.focus);
    }
}

/**
 * Say that the focus can be on a control. control() does it for one that is
 * its own; a control of several parts calls this and then asks about them
 * between asParts. When it has the focus it is given what is left of the
 * frame's turn, and sets back what it uses; or null.
 */
export function stop(
    id: string,
    rect: DithrRect,
    opts: ControlOpts = {},
    label = '',
): NavTurn | null {
    if (!navOn || inParts) return null;
    if (under) {
        if (id === focusId) keyedUnder = true;
        return null;
    }
    const part = visible(rect);
    const seen = part.w > 0 && part.h > 0;
    const disabled = opts.disabled === true;
    stops.push({ id, rect, layer, disabled, area, seen });
    if (blocked() || id !== focusId) return null;
    if (seen) {
        soughtId = null;
    } else if (area !== null && soughtId !== id && !focusNew) {
        // Scrolled out of view: a key or a button brings it back, and does no more
        if (turn.dx !== 0 || turn.dy !== 0 || turn.confirm) {
            soughtId = id;
            shownId = null;
            turn.dx = 0;
            turn.dy = 0;
            turn.confirm = false;
        }
    }
    keyed = tipOf(id, rect, opts, label);
    return disabled || focusNew || focusText ? null : turn;
}

/** Whether the controls asked about now lie under a pop-up, a menu or a cover, and so get nothing. */
export function blocked(): boolean {
    return under || layer < blockLayer;
}

/**
 * Say that the controls from here on lie under something the caller draws
 * over them, until cover(false) or the end of the frame: they are told
 * nothing of the mouse, and the one that has the keys keeps them.
 */
export function cover(on: boolean): void {
    under = on;
}

/** Whether the caller said that something of its own lies over the controls asked about now. */
export function covered(): boolean {
    return under;
}

/** Whether a pop-up or a menu is open. */
export function overlayOpen(): boolean {
    return !menuGone() && (blockLayer > 0 || topLayer > 0);
}

/**
 * Start the controls of a pop-up, or of a menu: they lie over those before
 * them. Gives the layer to hand back to leaveLayer.
 */
export function enterLayer(isMenu: boolean): number {
    const prior = layer;
    layer = isMenu ? MENU_LAYER : ++popups;
    topLayer = Math.max(topLayer, layer);
    return prior;
}

/** End the controls of a pop-up or a menu. */
export function leaveLayer(prior: number): void {
    layer = prior;
}

/** Put drawing off to end(), where it lies over every control. */
export function drawLater(draw: () => void): void {
    later.push(draw);
}

/**
 * Whether `id` is new this frame: it was not told to this function in the
 * frame before. A pop-up knows by it that it has just opened.
 */
export function appeared(id: string): boolean {
    live.add(id);
    return !lastLive.has(id);
}

/** The part of a rect that the clips in force leave to be seen. */
export function visible(rect: DithrRect): DithrRect {
    const clip = clips[clips.length - 1];
    if (clip === undefined) return rect;
    const left = Math.max(rect.x, clip.x);
    const top = Math.max(rect.y, clip.y);
    return {
        x: left,
        y: top,
        w: Math.max(0, Math.min(rect.x + rect.w, clip.x + clip.w) - left),
        h: Math.max(0, Math.min(rect.y + rect.h, clip.y + clip.h) - top),
    };
}

/** Cut drawing to the innermost clip, or to the whole screen when there is none. */
function applyClip(): void {
    const clip = clips[clips.length - 1];
    if (clip === undefined) gfx.clip();
    else gfx.clip(clip.x, clip.y, clip.w, clip.h);
}

/**
 * Cut drawing and presses to a rect, inside the clips in force, until
 * clipPop. The kit sets the drawing clip itself: the one a ui group sets is
 * that of the game's screen, whichever layer is drawn on. A clip the caller
 * had set with gfx.clip is gone when the last of the kit's ends.
 */
export function clipPush(rect: DithrRect): void {
    const cut = visible(rect);
    clips.push(cut);
    ui.groupPush(cut);
    applyClip();
}

/** End the innermost clip. */
export function clipPop(): void {
    if (clips.pop() === undefined) return;
    ui.groupPop();
    applyClip();
}

/** Run `fn` with no clip in force: a menu opened inside a scroll area is not cut to it. */
export function unclipped<T>(fn: () => T): T {
    const saved = clips;
    if (saved.length === 0) return fn();
    clips = [];
    for (let at = 0; at < saved.length; at++) ui.groupPop();
    applyClip();
    try {
        return fn();
    } finally {
        for (const rect of saved) ui.groupPush(rect);
        clips = saved;
        applyClip();
    }
}

/** Whether the pointer is on the part of a rect that shows, with no pop-up or menu over it. */
export function pointerIn(rect: DithrRect): boolean {
    const part = visible(rect);
    const px = mouse.x();
    const py = mouse.y();
    if (blocked()) return false;
    return px >= part.x && py >= part.y && px < part.x + part.w && py < part.y + part.h;
}

/** What a control under a pop-up or a menu is told: nothing. */
function nothing(rect: DithrRect): DithrUiPress {
    return {
        hover: false,
        held: false,
        pressed: false,
        released: false,
        clicked: false,
        x: mouse.x() - rect.x,
        y: mouse.y() - rect.y,
        dragX: 0,
        dragY: 0,
        clicks: 0,
    };
}

/** A tip's first line: the control's name and its key. */
function tipTitle(name: string, key: string): string {
    if (!key) return name;
    return name ? `${name} · ${key}` : key;
}

/**
 * What the tip of a control is made from. In a menu that is worked with a pad or
 * the keys the focus rests on every control, so there one that has nothing to add
 * to its label has no tip.
 */
function tipOf(id: string, rect: DithrRect, opts: ControlOpts, label: string): TipSource {
    const key = keyText(opts);
    const body = opts.tip ?? '';
    const adds = !navOn || !label || key || body || opts.name;
    return { id, rect, title: adds ? tipTitle(opts.name ?? label, key) : '', body };
}

/** The key, or the two keys, of a control or of a line of a menu, as text. */
function keyText(opts: Pick<ControlOpts, 'key' | 'key2'>): string {
    return [opts.key, opts.key2].filter(Boolean).join(' · ');
}

/** Take a key into the list of keys(), for what is not a control: the lines of a menu that is shut. */
export function declareKey(name: string, key: string): void {
    if (name && key) declared.push({ name, key });
}

/**
 * Ask the mouse about a control's rect, and take in its tip and its key.
 * Every control that can be pressed calls this once a frame; `label` is its
 * name unless the options give one. A disabled control is still asked about,
 * so that it has a tip and nothing under it is pressed through it. A control
 * under a pop-up, a menu or a cover is not asked about: only its key is taken in.
 */
export function control(
    id: string,
    rect: DithrRect,
    opts: ControlOpts = {},
    label = '',
): DithrUiPress {
    const name = opts.name ?? label;
    const itsKeys = keyText(opts);
    const source = tipOf(id, rect, opts, label);
    declareKey(opts.does ?? name, itsKeys);
    const given = stop(id, rect, opts, label);
    if (blocked()) {
        if (under && id === focusId) {
            keyed = source;
            keyedUnder = true;
        }
        return nothing(rect);
    }
    if (opening) return nothing(rect);
    const res = ui.press(id, rect);
    if (navOn && !pointing) res.hover = false;
    // One with no tip, as a list, leaves the tip of text on it: a name cut in a row
    const bare = !source.title && !source.body && hot?.id.startsWith(TEXT_TIP);
    if (res.hover && !bare) hot = source;
    if (id === focusId) keyed = source;
    if (opts.disabled) {
        return { ...res, held: false, pressed: false, released: false, clicked: false, clicks: 0 };
    }
    if (res.pressed) pressedId = id;
    if (given?.confirm) {
        given.confirm = false;
        return { ...res, pressed: true, clicked: true, clicks: 1 };
    }
    return res;
}

/**
 * Give text that is not a control a tip: shown when the pointer rests in
 * `rect`, `text` over the lines of `body`. A control under the pointer keeps its own.
 */
export function tipOver(rect: DithrRect, text: string, body = ''): void {
    if (hot !== null || pointerRests() || !pointerIn(rect)) return;
    hot = { id: `${TEXT_TIP}${rect.x},${rect.y}`, rect, title: text, body };
}

/** The id of the control that has the keys, or null. */
export function focus(): string | null {
    return menuGone() ? null : focusId;
}

/**
 * Give a control the keys, or with null take them from the one that has
 * them. `text` says that it takes text, as a field does. Call it once, not in
 * every frame: the key that gave a control the keys does not also press it.
 */
export function setFocus(id: string | null, text = false): void {
    focusAsked = true;
    if (id !== focusId) focusChanged = true;
    focusId = id;
    focusNew = id !== null;
    focusText = id !== null && text;
}

/**
 * Whether a control has the keys, or a pop-up or a menu is open. While that
 * is so, the keys it uses are its own: the arrows, Enter, Esc. The caller
 * leaves its shortcuts on those alone. With nav a control has them as long as
 * the menu is drawn.
 */
export function hasKeys(): boolean {
    return focus() !== null || overlayOpen();
}

/** Whether text is being typed into a control: every key is then its own. */
export function typing(): boolean {
    return focus() !== null && focusText;
}

/** The id of the control under the pointer, among those asked about so far this frame. */
export function hovered(): string | null {
    return hot === null ? null : hot.id;
}

/** The keys that the controls of the last whole frame declared, each once. */
export function keys(): KeyEntry[] {
    return eachOnce(lastDeclared);
}

/** The keys declared so far this frame, each once, in the order the controls were drawn. */
export function keysSoFar(): KeyEntry[] {
    return eachOnce(declared);
}

/** The entries with none twice. */
function eachOnce(entries: KeyEntry[]): KeyEntry[] {
    const seen = new Set<string>();
    return entries.filter((entry) => {
        const both = `${entry.name}\n${entry.key}`;
        if (seen.has(both)) return false;
        seen.add(both);
        return true;
    });
}

/**
 * Keep this frame's tip clear of a rect: something drawn over the controls
 * that the kit does not draw, as the editor's game is. A tip that would lie
 * on it goes above its control, or beside it.
 */
export function tipAvoid(rect: DithrRect | null): void {
    avoid = rect;
}

/** Whether two rects share a pixel. */
function meets(a: DithrRect, b: DithrRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The tip on screen, or null. */
export function tipShown(): TipShown | null {
    return tip;
}

/** Draw a tip under its control, or above it at the foot of the screen. */
function drawTip(source: TipSource): TipShown {
    const body = source.body ? wrapText(source.body, size.tipChars) : [];
    const lines = source.title ? [source.title, ...body] : body;
    const boxW = Math.max(...lines.map(textW)) + 8;
    const boxH = lines.length * size.line + 3;
    const below = source.rect.y + source.rect.h + 3;
    const box = {
        x: Math.max(1, Math.min(source.rect.x, sys.width() - boxW - 3)),
        y: below + boxH + 2 <= sys.height() ? below : source.rect.y - boxH - 3,
        w: boxW,
        h: boxH,
    };
    if (avoid !== null && meets(box, avoid)) {
        // Above its control; or beside it, as high as clears the rect
        const above = { ...box, y: source.rect.y - boxH - 3 };
        const right = source.rect.x + source.rect.w + 3;
        const beside = {
            ...box,
            x: right + boxW + 3 <= sys.width() ? right : source.rect.x - boxW - 3,
            y: Math.max(1, Math.min(source.rect.y, avoid.y - boxH - 3)),
        };
        if (above.y >= 1 && !meets(above, avoid)) box.y = above.y;
        else if (beside.x >= 1 && !meets(beside, avoid)) {
            box.x = beside.x;
            box.y = beside.y;
        }
    }
    // Its shadow, then the tip
    fill({ x: box.x + 2, y: box.y + 2, w: box.w, h: box.h }, theme.shadow);
    fill(box, theme.tipBack);
    lines.forEach((line, row) => {
        const first = row === 0 && source.title !== '';
        print(line, box.x + 4, box.y + 3 + row * size.line, first ? theme.tipText : theme.tipText);
    });
    return { id: source.id, lines, box };
}

/** Move the focus by what is left of the frame's turn, and see that a control has it. */
function endNav(): void {
    if (focusText) {
        if (keyed === null && !focusNew) {
            // The one typed into is gone
            focusId = null;
            focusText = false;
        } else if (!focusNew && mouse.btnp(mouse.LEFT) && pressedId !== focusId) {
            focusText = false;
        }
        if (focusText) {
            // Where the focus goes back to when what it is in closes
            if (topLayer < MENU_LAYER) navLayer = topLayer;
            if (stops.some((one) => one.id === focusId && one.layer === topLayer)) {
                homes.set(topLayer, focusId ?? '');
            }
            return;
        }
    }
    // A menu moves along its lines itself, and the focus stays on what opened it
    if (topLayer >= MENU_LAYER || keyedUnder) return;

    const here = stops.filter((one) => one.layer === topLayer);
    let at = here.find((one) => one.id === focusId);
    if (topLayer !== navLayer) {
        // A pop-up opened, or closed: the focus goes back to where it was under it
        for (const home of [...homes.keys()]) if (home > topLayer) homes.delete(home);
        if (at === undefined && !(focusNew && focusId !== null)) {
            focusId = homes.get(topLayer) ?? null;
            at = here.find((one) => one.id === focusId);
        }
        navLayer = topLayer;
    }
    const goes = turn.dx !== 0 || turn.dy !== 0;
    if (at === undefined) {
        // One named by the game may only be drawn in the next frame
        if (focusNew && focusId !== null) return;
        const none = unfocused === topLayer;
        // The first of them, as on a screen that has just opened
        if (!none || goes) at = here.find((one) => !one.disabled);
        if (none && at !== undefined) movedAt = sys.frame();
    } else if (goes) {
        const next = nearest(here, at, turn.dx, turn.dy);
        if (next !== null) {
            at = next;
            movedAt = sys.frame();
        }
    }
    focusId = at === undefined ? null : at.id;
    if (focusId === null) homes.delete(topLayer);
    else homes.set(topLayer, focusId);
    if (at !== undefined && shownId !== at.id) at.area?.show(at.rect);
    shownId = focusId;
}

/**
 * End a frame of controls: draw what was put off, then the tip of the control
 * the pointer has rested on, or of the one that has had the keys as long.
 */
export function end(): void {
    const down = mouse.btn(mouse.LEFT) || mouse.btn(mouse.RIGHT) || mouse.btn(mouse.MIDDLE);

    while (clips.length > 0) clipPop();
    for (const draw of later) draw();
    later = [];
    if (navOn && topLayer !== blockLayer) dropHeld();
    blockLayer = topLayer;
    lastLive = live;

    // The keys leave a control that is gone, and one that a press passed by.
    // One given them this frame may have been asked about before it had them
    if (navOn) {
        endNav();
    } else {
        if (focusId !== null && keyed === null && !focusNew) focusId = null;
        if (focusId !== null && !focusNew && mouse.btnp(mouse.LEFT) && pressedId !== focusId) {
            focusId = null;
        }
    }
    focusAsked = false;
    focusChanged = false;
    if (focusId === null) focusText = false;

    const shows = focusId !== null && !keyedUnder && (!navOn || ringOn);
    const source = hot ?? (shows ? keyed : null);
    if (source === null || down || source.id !== restId) restFrames = 0;
    else restFrames++;
    restId = source === null ? null : source.id;
    tip = null;
    if (source !== null && restFrames >= TIP_FRAMES && (source.title || source.body)) {
        tip = drawTip(source);
    }
    lastDeclared = declared;
    arrowsTaken = false;
    sidesTaken = false;
}
