// ─── uikit: moving with the keys and a gamepad ───────────────────────────────
//
// What begin({ nav: true }) reads each frame, and which control lies in a
// direction. core.ts keeps the focus; this file knows nothing of it.

/** The actions of the game that move through its menus, by their names in `input`. */
export interface NavActions {
    up?: string | undefined;
    down?: string | undefined;
    left?: string | undefined;
    right?: string | undefined;
    /** Presses the control that has the focus. */
    confirm?: string | undefined;
    /** Closes the pop-up or the menu on top, or makes back() true. */
    back?: string | undefined;
}

/** What was asked for this frame. What a control uses, it sets back to 0 or false. */
export interface NavTurn {
    /** -1 is left and 1 right; up is -1 in `dy` and down 1. One of the two is 0. */
    dx: number;
    dy: number;
    confirm: boolean;
    back: boolean;
}

/** A place the focus can be: a control, or several that count as one. */
export interface NavStop {
    id: string;
    rect: DithrRect;
    layer: number;
    disabled: boolean;
    /** The scroll area it is in, and whether any of it shows there. */
    area: NavArea | null;
    seen: boolean;
}

/** A scroll area, as the focus sees it. */
export interface NavArea {
    id: string;
    /** Scroll so that a rect of what it holds shows. */
    show: (rect: DithrRect) => void;
}

/** Frames a direction is held before it repeats, and between its repeats. */
const WAIT = 24;
const EVERY = 6;

/** How far a stick is pushed before it is a direction, and how far back until it is none. */
const PUSHED = 0.5;
const KEPT = 0.35;

/** How much further it goes up or down than sideways, or the other way, before it turns. */
const TURNS = 0.1;

/** How many gamepads there can be. */
const PADS = 4;

let actions: NavActions = {};

/** The direction held, and for how many frames. One held since before the menu waits to be let go. */
let heldX = 0;
let heldY = 0;
let heldFor = 0;
let stale = false;

/** The direction the stick has, and whether the last frame's keys were typing. */
let stickX = 0;
let stickY = 0;
let wasPadOnly = false;

/**
 * Use the game's own actions in its menus, in place of the kit's keys and
 * buttons: `navInput({ confirm: 'swing', back: 'tool' })`. One that is left
 * out has the kit's again. A menu then follows what input.map changes.
 */
export function navInput(names: NavActions): void {
    actions = { ...names };
}

/** Whether `test` is true of one of the gamepads. */
function anyPad(test: (index: number) => boolean): boolean {
    for (let index = 0; index < PADS; index++) {
        if (pad.connected(index) && test(index)) return true;
    }
    return false;
}

/** Whether a direction is held, on the keys or a gamepad's buttons. */
function wayHeld(
    action: string | undefined,
    code: number,
    button: number,
    padOnly: boolean,
): boolean {
    if (action !== undefined && !padOnly) return input.btn(action) || input.btnp(action);
    if (!padOnly && (key.btn(code) || key.btnp(code))) return true;
    return anyPad((index) => pad.btn(button, index) || pad.btnp(button, index));
}

/** Read the direction of the sticks: the way that one is pushed furthest, up or down when even. */
function readStick(): void {
    let nextX = 0;
    let nextY = 0;
    anyPad((index) => {
        const x = pad.axis(pad.LX, index);
        const y = pad.axis(pad.LY, index);
        const wayX = Math.sign(x);
        const wayY = Math.sign(y);
        const isX = Math.abs(x) > (stickX !== 0 && wayX === stickX ? KEPT : PUSHED);
        const isY = Math.abs(y) > (stickY !== 0 && wayY === stickY ? KEPT : PUSHED);
        // One held near a slant keeps the way it has
        const lean = stickX !== 0 ? TURNS : stickY !== 0 ? -TURNS : 0;
        const sideways = isX && (!isY || Math.abs(x) + lean > Math.abs(y));
        if (sideways) nextX = wayX;
        else if (isY) nextY = wayY;
        return isX || isY;
    });
    stickX = nextX;
    stickY = nextY;
}

/** What is held now does nothing more until it is let go: a pop-up or a menu opened or closed. */
export function dropHeld(): void {
    stale = heldX !== 0 || heldY !== 0;
}

/** Whether a button was pressed this frame. */
function hit(
    action: string | undefined,
    codes: number[],
    button: number,
    padOnly: boolean,
): boolean {
    if (action !== undefined && !padOnly) return input.btnp(action);
    if (!padOnly && codes.some((code) => key.btnp(code))) return true;
    return anyPad((index) => pad.btnp(button, index));
}

/**
 * Read this frame's keys and buttons. With `padOnly` the keys are typing and
 * only the gamepads are read, for any of their buttons. `first` is the first frame of a menu: what
 * opened it is still pressed then, and does nothing in it.
 */
export function readNav(first: boolean, padOnly: boolean): NavTurn {
    const lt = wayHeld(actions.left, key.LEFT, pad.LEFT, padOnly);
    const rt = wayHeld(actions.right, key.RIGHT, pad.RIGHT, padOnly);
    const up = wayHeld(actions.up, key.UP, pad.UP, padOnly);
    const dn = wayHeld(actions.down, key.DOWN, pad.DOWN, padOnly);
    let dy = Number(dn) - Number(up);
    // Two held at once go up or down
    let dx = dy === 0 ? Number(rt) - Number(lt) : 0;
    const turn: NavTurn = { dx: 0, dy: 0, confirm: false, back: false };
    const typed = wasPadOnly && !padOnly;

    wasPadOnly = padOnly;
    readStick();
    if (dx === 0 && dy === 0) {
        // A way that the game has an action for is not the stick's
        const sideOf = stickX < 0 ? actions.left : actions.right;
        const wayOf = stickY < 0 ? actions.up : actions.down;
        if (padOnly || sideOf === undefined) dx = stickX;
        if (padOnly || wayOf === undefined) dy = stickY;
    }
    // What was held as a menu opened, or as the typing in a field ended, waits to be let go
    if (first || typed) {
        stale = dx !== 0 || dy !== 0;
        heldX = dx;
        heldY = dy;
        if (first) return turn;
    }
    if (dx !== heldX || dy !== heldY) {
        heldX = dx;
        heldY = dy;
        heldFor = 0;
        stale = false;
        turn.dx = dx;
        turn.dy = dy;
    } else if (!stale && (dx !== 0 || dy !== 0)) {
        heldFor++;
        if (heldFor >= WAIT && (heldFor - WAIT) % EVERY === 0) {
            turn.dx = dx;
            turn.dy = dy;
        }
    }
    turn.confirm = hit(actions.confirm, [key.ENTER, key.SPACE, key.Z], pad.A, padOnly);
    turn.back = hit(actions.back, [key.ESCAPE, key.BACKSPACE, key.X], pad.B, padOnly);
    if (padOnly && !turn.confirm) {
        const others = [pad.X, pad.Y, pad.L1, pad.R1, pad.L2, pad.R2, pad.START, pad.SELECT];
        turn.confirm = others.some((button) => anyPad((index) => pad.btnp(button, index)));
    }
    return turn;
}

/** How far apart two stretches of a line are: 0 when they share a part of it. */
function apart(from: number, fromLen: number, to: number, toLen: number): number {
    return Math.max(0, to - (from + fromLen), from - (to + toLen));
}

/**
 * How far `to` is from `from` going (dx, dy), with the way to the side
 * counted twice, or null when it does not lie that way.
 */
function distance(from: DithrRect, to: DithrRect, dx: number, dy: number): number | null {
    const ahead =
        dx > 0
            ? to.x - (from.x + from.w)
            : dx < 0
              ? from.x - (to.x + to.w)
              : dy > 0
                ? to.y - (from.y + from.h)
                : from.y - (to.y + to.h);
    const slack = dx !== 0 ? Math.min(from.w, to.w) : Math.min(from.h, to.h);
    const aside = dx !== 0 ? apart(from.y, from.h, to.y, to.h) : apart(from.x, from.w, to.x, to.w);

    // Two that overlap a little still lie one after the other
    if (ahead <= -slack / 2) return null;
    return Math.max(0, ahead) + 2 * aside;
}

/**
 * The nearest stop to `from` in a direction, or null. Those in the same
 * scroll area come first, also ones scrolled out of view; of the others only
 * those that show count.
 */
export function nearest(stops: NavStop[], from: NavStop, dx: number, dy: number): NavStop | null {
    const search = (inArea: boolean): NavStop | null => {
        let best: NavStop | null = null;
        let least = Infinity;
        for (const to of stops) {
            const same = from.area !== null && to.area !== null && from.area.id === to.area.id;
            if (to.id === from.id || to.disabled || same !== inArea) continue;
            if (!same && !to.seen) continue;
            const far = distance(from.rect, to.rect, dx, dy);
            if (far !== null && far < least) {
                best = to;
                least = far;
            }
        }
        return best;
    };
    return search(true) ?? search(false);
}
