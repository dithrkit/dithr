// ─── uikit: a frame of controls ──────────────────────────────────────────────
//
// begin(), then one call for each control, then end(). A control is given an
// id, a rect and its value. It asks the mouse about its rect, draws itself
// and gives back what happened; it keeps nothing of the caller's. So call the
// controls where drawing is done, in `_draw`. end() draws what lies on top of
// them all: the tip.
//
// The kit keeps little between frames: which control has the keys, what is
// being typed into it, and how long the pointer has rested on a control.

import { size, theme } from './theme.js';
import { charW, fill, print, wrapText } from './text.js';

/** What every control takes besides its own options. */
export interface ControlOpts {
    /** What the control does, for its tip. It wraps; `\n` starts a new line. */
    tip?: string;
    /** Its key as text, `B` or `Ctrl+S`: shown in its tip and listed by keys(). */
    key?: string;
    /** Its name in its tip and in the list of keys, when its label is not one. */
    name?: string;
    /** It cannot be used: it is drawn dim and takes no press. */
    disabled?: boolean;
}

/** A key that a control on screen declared. */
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

/** Start a frame of controls. */
export function begin(): void {
    hot = null;
    keyed = null;
    pressedId = null;
    focusNew = false;
    declared = [];
}

/** A tip's first line: the control's name and its key. */
function tipTitle(name: string, key: string | undefined): string {
    if (!key) return name;
    return name ? `${name} · ${key}` : key;
}

/**
 * Ask the mouse about a control's rect, and take in its tip and its key.
 * Every control that can be pressed calls this once a frame; `label` is its
 * name unless the options give one. A disabled control is still asked about,
 * so that it has a tip and nothing under it is pressed through it.
 */
export function control(
    id: string,
    rect: DithrRect,
    opts: ControlOpts = {},
    label = '',
): DithrUiPress {
    const res = ui.press(id, rect);
    const name = opts.name ?? label;
    const source = { id, rect, title: tipTitle(name, opts.key), body: opts.tip ?? '' };
    if (opts.key && name) declared.push({ name, key: opts.key });
    if (res.hover) hot = source;
    if (id === focusId) keyed = source;
    if (opts.disabled) {
        return { ...res, held: false, pressed: false, released: false, clicked: false, clicks: 0 };
    }
    if (res.pressed) pressedId = id;
    return res;
}

/**
 * Give text that is not a control a tip: shown when the pointer rests in
 * `rect`. A control under the pointer keeps its own.
 */
export function tipOver(rect: DithrRect, text: string): void {
    const px = mouse.x();
    const py = mouse.y();
    if (hot !== null || px < rect.x || py < rect.y) return;
    if (px >= rect.x + rect.w || py >= rect.y + rect.h) return;
    hot = { id: `tip@${rect.x},${rect.y}`, rect, title: text, body: '' };
}

/** The id of the control that has the keys, or null. */
export function focus(): string | null {
    return focusId;
}

/** Give a control the keys, or with null take them from the one that has them. */
export function setFocus(id: string | null): void {
    focusId = id;
    focusNew = id !== null;
}

/**
 * Whether a control has the keys. While one has, the keys pressed are its
 * own: the caller leaves its shortcuts alone.
 */
export function hasKeys(): boolean {
    return focusId !== null;
}

/** The id of the control under the pointer, among those asked about so far this frame. */
export function hovered(): string | null {
    return hot === null ? null : hot.id;
}

/** The keys that the controls of the last whole frame declared, each once. */
export function keys(): KeyEntry[] {
    const seen = new Set<string>();
    return lastDeclared.filter((entry) => {
        const both = `${entry.name}\n${entry.key}`;
        if (seen.has(both)) return false;
        seen.add(both);
        return true;
    });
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
    // Its shadow, then the tip
    fill({ x: box.x + 2, y: box.y + 2, w: box.w, h: box.h }, theme.back);
    fill(box, theme.tipBack);
    lines.forEach((line, row) => {
        const first = row === 0 && source.title !== '';
        print(line, box.x + 4, box.y + 3 + row * size.line, first ? theme.tipText : theme.tipDim);
    });
    return { id: source.id, lines, box };
}

/**
 * End a frame of controls: draw the tip of the control the pointer has
 * rested on, or of the one that has had the keys as long.
 */
export function end(): void {
    const down = mouse.btn(mouse.LEFT) || mouse.btn(mouse.RIGHT) || mouse.btn(mouse.MIDDLE);
    // The keys leave a control that is gone, and one that a press passed by.
    // One given them this frame may have been asked about before it had them
    if (focusId !== null && keyed === null && !focusNew) focusId = null;
    if (focusId !== null && !focusNew && mouse.btnp(mouse.LEFT) && pressedId !== focusId) {
        focusId = null;
    }

    const source = hot ?? (focusId !== null ? keyed : null);
    if (source === null || down || source.id !== restId) restFrames = 0;
    else restFrames++;
    restId = source === null ? null : source.id;
    tip = null;
    if (source !== null && restFrames >= TIP_FRAMES && (source.title || source.body)) {
        tip = drawTip(source);
    }
    lastDeclared = declared;
}
