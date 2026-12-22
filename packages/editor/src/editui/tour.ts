// ─── The help tour ───────────────────────────────────────────────────────────
//
// A walk through the parts of a screen, one at a time. The screen dims but for
// the part the walk is at, which has a bright edge, and a card beside it says
// what the part is, how to read it and its keys. Every other part has a
// number: a press on the part, or on its number, goes to it. Nothing in the
// walk needs a mouse that hovers, so it works by touch too.
//
// It is drawn over what it explains, so call it after that, and cover what it
// lies on (kit.cover): only the tour's own buttons are to take a press.

import * as kit from '../../../sdk/uikit/index.js';

/** A part of the screen, and its card. */
export interface TourStep {
    title: string;
    /** Where the part is. One with no size is to be left out by the caller. */
    rect: DithrRect;
    text: string;
    /** Its keys, or what the mouse does, each with what it is for. */
    keys: [keys: string, what: string][];
    /** The part is too narrow or too low for its number, which goes under it, or before it. */
    badge?: 'below' | 'before';
}

/** What became of the tour this frame. */
export interface TourResult {
    /** The step it is at now. */
    index: number;
    /** Where it was left, with CLOSE. */
    closed: boolean;
    /** It was walked to its end, and closed there. */
    done: boolean;
    /** ALL KEYS was pressed. */
    list: boolean;
}

/** The tour as it was last drawn, for the tests. */
export interface TourShown {
    index: number;
    steps: TourStep[];
    card: DithrRect;
    /** Where the number of each step is; null for the lit one, and where none has room. */
    badges: (DithrRect | null)[];
}

/** Characters in a line of the card, and the most that a line's keys take before they wrap. */
const CARD_CHARS = 41;
const KEY_CHARS = 14;
/** Between the keys and what they do, in characters. */
const KEY_GAP = 2;

/** Between the card's edge and what is in it, and between its parts. */
const PAD = 8;
const PART = 5;

/** Between the card and the part it is of, and the edge of the screen. */
const APART = 6;
const MARGIN = 4;

/** How thick the edge of the lit part is. */
const EDGE = 2;

/** The pattern that dims: three pixels of four. */
const DIM = 0xf5fa;

/** A number's disc: its side, and its rows. */
const DISC = 11;
const DISC_RUNS: number[][] = [5, 7, 9, 11, 11, 11, 11, 11, 9, 7, 5].map((len, y) => [
    (DISC - len) / 2,
    y,
    len,
]);

const NEXT_ICON: kit.Icon = [
    [0, 0, 1],
    [0, 1, 2],
    [0, 2, 3],
    [0, 3, 4],
    [0, 4, 3],
    [0, 5, 2],
    [0, 6, 1],
];
const BACK_ICON: kit.Icon = NEXT_ICON.map(([, y, len]) => [4 - len, y, len]);
const ICON_W = 4;

let shown: TourShown | null = null;

/** The tour as it was last drawn. */
export function tourShown(): TourShown | null {
    return shown;
}

/** Whether two rects share a pixel. */
function meets(a: DithrRect, b: DithrRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The pixels two rects share. */
function shared(a: DithrRect, b: DithrRect): number {
    const wide = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const tall = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return Math.max(0, wide) * Math.max(0, tall);
}

/** A rect moved to be inside another. */
function keepIn(rect: DithrRect, room: DithrRect): DithrRect {
    return {
        ...rect,
        x: Math.max(room.x, Math.min(rect.x, room.x + room.w - rect.w)),
        y: Math.max(room.y, Math.min(rect.y, room.y + room.h - rect.h)),
    };
}

/**
 * Where a card `w` by `h` goes: beside the lit part, or over or under it. On a
 * part that leaves no room around it, in its right corner, under its title:
 * what is in a part starts at its left.
 */
function placeCard(lit: DithrRect, w: number, h: number, screen: DithrRect): DithrRect {
    const room = {
        x: screen.x + MARGIN,
        y: screen.y + MARGIN,
        w: screen.w - 2 * MARGIN,
        h: screen.h - 2 * MARGIN,
    };
    const spots = [
        { x: lit.x + lit.w + APART, y: lit.y },
        { x: lit.x - APART - w, y: lit.y },
        { x: lit.x, y: lit.y + lit.h + APART },
        { x: lit.x, y: lit.y - APART - h },
    ].map((at) => keepIn({ ...at, w, h }, room));
    const clear = spots.find((spot) => !meets(spot, lit));
    if (clear) return clear;
    const inside = {
        x: lit.x + lit.w - 3 * PAD - w,
        y: lit.y + kit.size.title + PAD,
        w,
        h,
    };
    if (shared(inside, lit) === w * h) return inside;
    // Where it hides the least of it
    return spots.reduce((best, spot) => (shared(spot, lit) < shared(best, lit) ? spot : best));
}

/** Where a step's number goes: a corner of its part, clear of the card and of the numbers before. */
function placeBadge(step: TourStep, taken: DithrRect[]): DithrRect | null {
    const { rect } = step;
    const right = rect.x + rect.w - DISC - 3;
    const middle = rect.x + ((rect.w - DISC) >> 1);
    const top = rect.y + ((Math.min(rect.h, kit.size.title) - DISC) >> 1);
    const foot = rect.y + rect.h - DISC - 3;
    const narrow = rect.w < 2 * DISC;
    const spots = [
        { x: narrow ? middle : right, y: top },
        { x: narrow ? middle : right, y: foot },
        { x: narrow ? middle : rect.x + 3, y: foot },
    ];
    if (step.badge === 'below') spots.unshift({ x: middle, y: rect.y + rect.h + 3 });
    if (step.badge === 'before') spots.unshift({ x: rect.x - DISC - 3, y: top });
    for (const spot of spots) {
        const box = { ...spot, w: DISC, h: DISC };
        if (!taken.some((other) => meets(box, other))) return box;
    }
    return null;
}

/** The bright edge of a part: around it, where the window has room for that. */
function frameOf(rect: DithrRect): DithrRect {
    const x = Math.max(rect.x - EDGE, 0);
    const y = Math.max(rect.y - EDGE, 0);
    return {
        x,
        y,
        w: Math.min(rect.x + rect.w + EDGE, sys.width()) - x,
        h: Math.min(rect.y + rect.h + EDGE, sys.height()) - y,
    };
}

/** Dim the screen but for the lit part. */
function dim(screen: DithrRect, lit: DithrRect): void {
    const right = screen.x + screen.w;
    const foot = screen.y + screen.h;
    const litTop = Math.min(Math.max(lit.y, screen.y), foot);
    const litFoot = Math.min(Math.max(lit.y + lit.h, litTop), foot);

    gfx.fillp(DIM);
    kit.fill({ ...screen, h: litTop - screen.y }, kit.theme.back);
    kit.fill({ x: screen.x, y: litTop, w: lit.x - screen.x, h: litFoot - litTop }, kit.theme.back);
    kit.fill(
        { x: lit.x + lit.w, y: litTop, w: right - lit.x - lit.w, h: litFoot - litTop },
        kit.theme.back,
    );
    kit.fill({ ...screen, y: litFoot, h: foot - litFoot }, kit.theme.back);
    gfx.fillp(0);
}

/** A button on the card: black, or white with a thin edge. */
function cardButton(
    id: string,
    right: number | null,
    left: number,
    y: number,
    label: string,
    opts: { icon?: 'back' | 'next'; dark?: boolean; disabled?: boolean; key?: string } = {},
): { rect: DithrRect; pressed: boolean } {
    const { theme, size } = kit;
    const iconW = opts.icon ? ICON_W + size.gap : 0;
    const w = 2 * size.pad + iconW + kit.textW(label) - 1;
    const rect = { x: right === null ? left : right - w, y, w, h: size.ctrl };
    const res = kit.control(id, rect, { key: opts.key, disabled: opts.disabled }, label);
    const lit = (res.hover || res.held) && !opts.disabled;
    let back = lit ? theme.textDim : theme.tipBack;
    let col = opts.disabled ? theme.textDim : theme.tipText;
    if (opts.dark) {
        back = lit ? theme.held : theme.tipText;
        col = theme.tipBack;
    }
    kit.fill(rect, back);
    if (!opts.dark) kit.edge(rect, opts.disabled ? theme.textDim : theme.textOff);
    const iconY = rect.y + ((rect.h - 7) >> 1);
    let x = rect.x + size.pad;
    if (opts.icon === 'back') {
        kit.drawRuns(BACK_ICON, x, iconY, col);
        x += iconW;
    }
    kit.print(label, x, kit.textMid(rect.y, rect.h), col);
    if (opts.icon === 'next') {
        kit.drawRuns(NEXT_ICON, x + kit.textW(label) + size.gap - 1, iconY, col);
    }
    return { rect, pressed: res.pressed };
}

/** Text in bold, in the size the interface is drawn in. */
function printBold(text: string, x: number, y: number, col: number): void {
    gfx.font('sm', 'mavee mono', 'bold');
    kit.print(text, x, y, col);
    gfx.font('sm');
}

/** The card's text and keys, wrapped, and its size. */
function measure(step: TourStep): {
    lines: string[];
    rows: { keys: string[]; what: string[]; tall: number }[];
    w: number;
    h: number;
} {
    const { line, ctrl } = kit.size;
    const lines = kit.wrapText(step.text, CARD_CHARS);
    const rows = step.keys.map(([keys, what]) => {
        const left = kit.wrapText(keys, KEY_CHARS);
        const right = kit.wrapText(what, CARD_CHARS - KEY_CHARS - KEY_GAP);
        return { keys: left, what: right, tall: Math.max(left.length, right.length) };
    });
    const keyLines = rows.reduce((sum, row) => sum + row.tall, 0);
    return {
        lines,
        rows,
        w: CARD_CHARS * kit.charW() + 2 * PAD,
        h: 2 * PAD + (1 + lines.length + keyLines) * line + 4 * PART + 1 + ctrl,
    };
}

/**
 * The tour, at step `index` of `steps`, over `screen`. It has the keys Left
 * and Right; Esc, and K for the list, are the caller's. The presses are
 * `<id>:back`, `<id>:next`, `<id>:keys`, `<id>:close`, and `<id>:step:<n>`
 * for a part.
 */
export function tour(id: string, screen: DithrRect, steps: TourStep[], index: number): TourResult {
    const { theme, size } = kit;
    const step = steps[index];
    const last = index === steps.length - 1;
    const { lines, rows, w, h } = measure(step);
    const card = placeCard(step.rect, w, h, screen);
    const result = { index, closed: false, done: false, list: false };
    const taken = [card];
    const badges = steps.map((other, at) => {
        const box = at === index ? null : placeBadge(other, taken);
        if (box) taken.push(box);
        return box;
    });
    shown = { index, steps, card, badges };

    const frame = frameOf(step.rect);
    dim(screen, frame);
    kit.edge(frame, theme.focus);
    kit.edge({ x: frame.x + 1, y: frame.y + 1, w: frame.w - 2, h: frame.h - 2 }, theme.focus);

    // ── The card ──
    const left = card.x + PAD;
    const right = card.x + card.w - PAD;
    const count = `${index + 1} of ${steps.length}`;
    let y = card.y + PAD;
    kit.fill({ ...card, x: card.x + 3, y: card.y + 3 }, theme.back);
    kit.fill(card, theme.tipBack);
    printBold(`${index + 1} · ${step.title}`, left, y, theme.tipText);
    kit.print(count, right - kit.textW(count), y, theme.textOff);
    y += size.line + PART;
    for (const text of lines) {
        kit.print(text, left, y, theme.tipText);
        y += size.line;
    }
    y += PART;
    kit.fill({ x: left, y, w: card.w - 2 * PAD, h: 1 }, theme.textDim);
    y += 1 + PART;
    const whatX = left + (KEY_CHARS + KEY_GAP) * kit.charW();
    for (const row of rows) {
        row.keys.forEach((text, at) => printBold(text, left, y + at * size.line, theme.tipText));
        row.what.forEach((text, at) => kit.print(text, whatX, y + at * size.line, theme.tipText));
        y += row.tall * size.line;
    }
    y += PART;
    const back = cardButton(`${id}:back`, null, left, y, 'BACK', {
        icon: 'back',
        key: 'Left',
        disabled: index === 0,
    });
    const next = cardButton(
        `${id}:next`,
        null,
        back.rect.x + back.rect.w + size.gap,
        y,
        last ? 'DONE' : 'NEXT',
        last ? { dark: true } : { dark: true, icon: 'next', key: 'Right' },
    );
    const close = cardButton(`${id}:close`, right, 0, y, 'CLOSE', { key: 'Esc' });
    const list = cardButton(`${id}:keys`, close.rect.x - size.gap, 0, y, 'ALL KEYS', { key: 'K' });
    // A press beside its buttons is not for the part under it
    kit.control(`${id}:card`, card);

    // ── The parts: the smaller first, as one may lie on another ──
    const hits = steps.map((_, at) => at);
    const area = (at: number) => steps[at].rect.w * steps[at].rect.h;
    const over = new Set<number>();
    for (const at of hits) {
        const box = badges[at];
        if (!box) continue;
        const res = kit.control(`${id}:badge:${at}`, box);
        if (res.hover) over.add(at);
        if (res.pressed) result.index = at;
    }
    for (const at of hits.sort((a, b) => area(a) - area(b))) {
        const res = kit.control(`${id}:step:${at}`, steps[at].rect);
        if (res.hover) over.add(at);
        if (res.pressed) result.index = at;
    }
    badges.forEach((box, at) => {
        if (!box) return;
        kit.drawRuns(DISC_RUNS, box.x, box.y, over.has(at) ? theme.focus : theme.tipBack);
        kit.print(`${at + 1}`, box.x + 3, kit.textMid(box.y, DISC), theme.tipText);
    });

    // Under a question the keys are the question's
    const keys = !kit.blocked();
    if (back.pressed || (keys && key.btnp(key.LEFT) && index > 0)) result.index = index - 1;
    else if (next.pressed && last) result.done = true;
    else if (next.pressed || (keys && key.btnp(key.RIGHT) && !last)) result.index = index + 1;
    result.closed = close.pressed;
    result.list = list.pressed;
    return result;
}
