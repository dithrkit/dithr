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

import { size, theme } from './theme.js';
import { charW, fill, print, wrapText } from './text.js';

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

/** Whether the caller has this frame's Up and Down. */
let arrowsTaken = false;

/**
 * Say that Up and Down are the caller's this frame, as with Alt they may be:
 * the list that has the keys leaves them alone. Call it before the controls.
 */
export function takeArrows(): void {
    arrowsTaken = true;
}

/** Whether Up and Down are the caller's this frame. */
export function arrowsGone(): boolean {
    return arrowsTaken;
}

/** Whether the caller has this frame's Left and Right. */
let sidesTaken = false;

/**
 * Say that Left and Right are the caller's this frame: the field that has the
 * keys leaves its caret where it is. Call it before the controls.
 */
export function takeSideArrows(): void {
    sidesTaken = true;
}

/** Whether Left and Right are the caller's this frame. */
export function sideArrowsGone(): boolean {
    return sidesTaken;
}

/** Start a frame of controls. */
export function begin(): void {
    hot = null;
    keyed = null;
    pressedId = null;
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
    return blockLayer > 0 || topLayer > 0;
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
    const source = { id, rect, title: tipTitle(name, itsKeys), body: opts.tip ?? '' };
    declareKey(opts.does ?? name, itsKeys);
    if (blocked()) {
        if (under && id === focusId) {
            keyed = source;
            keyedUnder = true;
        }
        return nothing(rect);
    }
    const res = ui.press(id, rect);
    // One with no tip, as a list, leaves the tip of text on it: a name cut in a row
    const bare = !source.title && !source.body && hot?.id.startsWith(TEXT_TIP);
    if (res.hover && !bare) hot = source;
    if (id === focusId) keyed = source;
    if (opts.disabled) {
        return { ...res, held: false, pressed: false, released: false, clicked: false, clicks: 0 };
    }
    if (res.pressed) pressedId = id;
    return res;
}

/**
 * Give text that is not a control a tip: shown when the pointer rests in
 * `rect`, `text` over the lines of `body`. A control under the pointer keeps its own.
 */
export function tipOver(rect: DithrRect, text: string, body = ''): void {
    if (hot !== null || !pointerIn(rect)) return;
    hot = { id: `${TEXT_TIP}${rect.x},${rect.y}`, rect, title: text, body };
}

/** The id of the control that has the keys, or null. */
export function focus(): string | null {
    return focusId;
}

/**
 * Give a control the keys, or with null take them from the one that has
 * them. `text` says that it takes text, as a field does.
 */
export function setFocus(id: string | null, text = false): void {
    focusId = id;
    focusNew = id !== null;
    focusText = id !== null && text;
}

/**
 * Whether a control has the keys, or a pop-up or a menu is open. While that
 * is so, the keys it uses are its own: the arrows, Enter, Esc. The caller
 * leaves its shortcuts on those alone.
 */
export function hasKeys(): boolean {
    return focusId !== null || overlayOpen();
}

/** Whether text is being typed into a control: every key is then its own. */
export function typing(): boolean {
    return focusId !== null && focusText;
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
    const adv = charW();
    const boxW = Math.max(...lines.map((line) => line.length)) * adv + 8;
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

/**
 * End a frame of controls: draw what was put off, then the tip of the control
 * the pointer has rested on, or of the one that has had the keys as long.
 */
export function end(): void {
    const down = mouse.btn(mouse.LEFT) || mouse.btn(mouse.RIGHT) || mouse.btn(mouse.MIDDLE);

    while (clips.length > 0) clipPop();
    for (const draw of later) draw();
    later = [];
    blockLayer = topLayer;
    lastLive = live;

    // The keys leave a control that is gone, and one that a press passed by.
    // One given them this frame may have been asked about before it had them
    if (focusId !== null && keyed === null && !focusNew) focusId = null;
    if (focusId !== null && !focusNew && mouse.btnp(mouse.LEFT) && pressedId !== focusId) {
        focusId = null;
    }
    if (focusId === null) focusText = false;

    const source = hot ?? (focusId !== null && !keyedUnder ? keyed : null);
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
