// ─── The API HELP column ─────────────────────────────────────────────────────
//
// At the right of the code: what the function of the API that the caret is on
// does, or the one whose brackets it is in, with its arguments and their types
// and the one being typed lit. While the list of names is open it is the one
// chosen there. Under it are the functions that go with it, and every part of
// the API; a press on one shows that, until the caret comes to another. The
// field at the top looks through all of it.
//
// The caret is followed once it rests, not at each key. api_page.ts says what
// is on a page, and an arrow at the head folds the column away to a strip.

import { ApiBlock, ApiLink, ApiPlace, apiPage, findInApi, inApi, placeText } from './api_page.js';
import { callsHere } from './call_hint.js';
import { typedAt } from './complete.js';
import { chosenName, madeHere } from './complete_list.js';
import { wordEnd } from './helpers.js';
import { FOLD_ICON, UNFOLD_ICON } from './side.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The field that looks through the API. */
const FIELD = 'api:search';

/** How many frames after it last moved the caret is looked at. */
const WAIT = 6;

/** Around the lines of a call. */
const CODE_PAD = 3;

/** Between two blocks of a page, and over a heading. */
const GAP = 4;
const HEADING_GAP = 8;

/** What the column shows: a place, and the argument of it that the caret is at, or -1. */
let place: ApiPlace | null = null;
let now = -1;

/** What is looked for, the places it is in, and the one chosen. */
let query = '';
let found: ApiPlace[] = [];
let at = 0;

/** The file, the text and the caret that were looked at, and the frames until they are. */
let seen = '';
let wait = 0;

/** A block with its lines made for the column's width, and where it is on the page. */
interface Laid {
    block: ApiBlock;
    y: number;
    h: number;
    lines: { text: string; lit: boolean }[];
    /** The boxes of its links, from the page's corner. */
    boxes: DithrRect[];
}

/** The page shown, laid out, and what it was laid out for. */
let laid: Laid[] = [];
let laidH = 0;
let laidFor = '';

/** Whether the column's field has the keys. */
export function apiFocused(): boolean {
    return kit.focus() === FIELD;
}

/** What the column shows, for the tests. */
export function apiShown(): { place: string; now: number; found: string[] } {
    return { place: place ? placeText(place) : '', now, found: found.map(placeText) };
}

/** Show a place from its start. */
function goTo(to: ApiPlace, arg = -1): void {
    if (place?.part !== to.part || place.name !== to.name) kit.scrollTo('api:page', 0);
    place = to;
    now = arg;
}

/** The place in the API that the caret is at, and the argument; null when it is at none. */
function placeHere(): { to: ApiPlace; arg: number } | null {
    const line = st.buf[st.cy] ?? '';
    const end = wordEnd(line, st.cx);
    const { start, prefix, dotted, part } = typedAt(line, end);

    if (prefix) {
        // `gfx` of `gfx.spr`, or a function that the engine calls
        const whole = !dotted && line[end] === '.' && !/[.#]$/.test(line.slice(0, start));
        const to = whole ? { part: prefix, name: '' } : { part, name: prefix };
        const own = whole || part ? to.part : '';
        if ((whole || part || !dotted) && inApi(to) && !(own && madeHere(own))) {
            return { to, arg: -1 };
        }
    }
    for (const { part: of, name, arg } of callsHere()) {
        if (of && inApi({ part: of, name }) && !madeHere(of))
            return { to: { part: of, name }, arg };
    }
    return null;
}

/** Leave the search: the page is shown again. */
function endSearch(): void {
    query = '';
    found = [];
}

/** Show what the code is at. A search left in the field gives way to it, but not one being typed. */
function goToCode(to: ApiPlace, arg = -1): void {
    goTo(to, arg);
    if (!apiFocused()) endSearch();
}

/** The place of the name chosen in the completion list; null without one. */
function placeChosen(): ApiPlace | null {
    const chosen = chosenName();
    if (!chosen || chosen.part) return chosen;
    // `gfx` alone is a part of the API, unless the file has one of its own
    const whole = { part: chosen.name, name: '' };
    return inApi(whole) && !madeHere(chosen.name) ? whole : chosen;
}

/** Go to what the caret is at once it rests, or at once to the name chosen in the list. */
function follow(): void {
    const chosen = placeChosen();
    const stamp = `${st.fname}:${st._bufVersion}:${st.cy}:${st.cx}`;

    if (chosen) {
        const key = `${chosen.part}.${chosen.name}`;
        if (key !== seen && inApi(chosen)) goToCode(chosen);
        seen = key;
        return;
    }
    if (stamp !== seen) {
        seen = stamp;
        wait = WAIT;
    }
    if (wait === 0 || --wait > 0 || st.openFiles.length === 0) return;
    const here = placeHere();
    if (here) goToCode(here.to, here.arg);
}

/** Lay out links one after the other, going on to the next row at the width's end. */
function chipBoxes(links: ApiLink[], wide: number): DithrRect[] {
    const high = kit.size.line;
    let x = 0;
    let y = 0;
    return links.map(({ text }) => {
        const w = kit.textW(text) + 2 * kit.size.pad - 2;
        if (x > 0 && x + w > wide) {
            x = 0;
            y += high + 2;
        }
        const box = { x, y, w, h: high };
        x += w + 2;
        return box;
    });
}

/** The lines of a block in a column of `chars` characters. */
function linesOf(block: ApiBlock, chars: number): Laid['lines'] {
    switch (block.kind) {
        case 'code':
            return block.lines.flatMap((line, row) => {
                // What does not fit goes on under it, further in
                const inset = row > 0 && line.startsWith('  ') ? 2 : 0;
                const pieces = kit.wrapText(line.trim(), chars - inset - 2);
                return pieces.map((piece, part) => ({
                    text: ' '.repeat(inset + (part > 0 ? 2 : 0)) + piece,
                    lit: row === block.now,
                }));
            });
        case 'rows':
        case 'chips':
            return [];
        case 'note':
            return kit
                .wrapText(block.text, chars - 2)
                .map((text) => ({ text: `  ${text}`, lit: false }));
        default:
            return kit.wrapText(block.text, chars).map((text) => ({ text, lit: false }));
    }
}

/** Lay out the page for a width of `wide` pixels, unless it is the one laid out. */
function layPage(wide: number): void {
    const key = `${place ? placeText(place) : ''}:${place?.part}:${now}:${wide}:${kit.charW()}`;
    const { line } = kit.size;
    let y = 0;

    if (key === laidFor) return;
    laidFor = key;
    laid = apiPage(place, now).map((block, index) => {
        const lines = linesOf(block, Math.floor(wide / kit.charW()));
        const links = block.kind === 'rows' || block.kind === 'chips' ? block.links : [];
        const boxes =
            block.kind === 'chips'
                ? chipBoxes(links, wide)
                : links.map((_, row) => ({ x: 0, y: row * line, w: wide, h: line }));
        const foot = boxes.length ? boxes[boxes.length - 1] : null;
        const h = foot
            ? foot.y + foot.h
            : lines.length * line + (block.kind === 'code' ? 2 * CODE_PAD : 0);
        // A field's description is right under it, and a group under its heading
        const close = block.kind === 'note' || block.kind === 'field' || foot !== null;
        if (index > 0) y += block.kind === 'heading' ? HEADING_GAP : close ? 0 : GAP;
        const top = y;
        y += h;
        return { block, y: top, h, lines, boxes };
    });
    laidH = y + kit.size.inner;
}

/** Draw a block with its corner at x, y, `wide` pixels across. Gives the link pressed, or null. */
function drawBlock(
    { block, lines, boxes, h }: Laid,
    index: number,
    x: number,
    y: number,
    wide: number,
    disabled: boolean,
): ApiPlace | null {
    const { theme, size } = kit;
    let pressed: ApiPlace | null = null;

    if (block.kind === 'rows' || block.kind === 'chips') {
        const row = block.kind === 'rows';
        block.links.forEach(({ text, place: to, on }, link) => {
            const box = boxes[link];
            const face = { x: x + box.x, y: y + box.y, w: box.w, h: box.h };
            const res = kit.control(`api:${index}:${link}`, face, { disabled });
            // A row lies on the pane, and a chip stands on it
            const back = on ? theme.on : res.hover ? theme.hover : row ? -1 : theme.raised;
            // A row is lit to the edges of the column
            const lit = row ? { ...face, x: face.x - size.inner, w: face.w + size.inner } : face;
            if (back >= 0) kit.fill(lit, back);
            kit.print(
                text,
                face.x + (row ? 0 : size.pad - 1),
                kit.textMid(face.y, face.h),
                on ? theme.onText : theme.text,
            );
            if (res.pressed) pressed = to;
        });
        return pressed;
    }
    const code = block.kind === 'code';
    const dim = block.kind === 'heading' || block.kind === 'note';
    if (code) kit.fill({ x, y, w: wide, h }, theme.back);
    lines.forEach(({ text, lit }, row) => {
        const top = y + row * size.line + (code ? CODE_PAD : 0);
        if (lit) kit.fill({ x, y: top, w: wide, h: size.line }, theme.on);
        kit.print(
            text,
            x + (code ? kit.charW() : 0),
            kit.textMid(top, size.line),
            lit ? theme.onText : dim ? theme.textDim : theme.text,
        );
    });
    return null;
}

/** Draw the page shown in `rect`, and take its presses. */
function drawPage(rect: DithrRect, disabled: boolean): void {
    // Room for the bar, whether it shows or not: the lines do not change when it comes
    const wide = rect.w - 2 * kit.size.inner - kit.size.bar;
    let pressed: ApiPlace | null = null;

    layPage(wide);
    kit.scrollArea('api:page', rect, laidH, (inner) => {
        laid.forEach((one, index) => {
            const y = inner.y + one.y;
            if (y + one.h <= rect.y || y >= rect.y + rect.h) return;
            const to = drawBlock(one, index, inner.x + kit.size.inner, y, wide, disabled);
            if (to) pressed = to;
        });
    });
    if (pressed) goTo(pressed);
}

/** Draw what was found in `rect`, and take a press on one. Gives the place pressed, or null. */
function drawFound(rect: DithrRect, disabled: boolean): ApiPlace | null {
    if (found.length === 0) {
        const room = rect.w - 2 * kit.size.inner - kit.textW('Nothing for ""');
        kit.emptyState('api:none', rect, `Nothing for "${kit.cutText(query, room)}"`);
        return null;
    }
    const res = kit.list(
        'api:list',
        rect,
        found.length,
        at,
        (index, box, state) => {
            kit.print(
                kit.cutText(placeText(found[index]), box.w - 2 * kit.size.inner),
                box.x + kit.size.inner,
                kit.textMid(box.y, box.h),
                state.chosen ? kit.theme.onText : kit.theme.text,
            );
        },
        { disabled, name: 'Found in the API' },
    );
    // A press is not a wish for the keys
    if (kit.focus() === 'api:list') kit.setFocus(null);
    return res.pressed === null ? null : found[res.pressed];
}

/** Draw the column in `rect`, and take its presses and its keys. */
export function drawApiPane(rect: DithrRect, disabled: boolean): void {
    const head = kit.pane('api', rect, 'API HELP', {
        after: [{ id: 'fold', icon: UNFOLD_ICON, name: 'Hide', disabled }],
    });
    const { body } = head;
    const field = { x: body.x, y: body.y, w: body.w, h: kit.size.ctrl };
    const top = field.y + field.h + kit.size.inner;
    const rest = { x: rect.x, y: top, w: rect.w, h: rect.y + rect.h - top };

    if (head.pressed === 'fold') {
        if (apiFocused()) kit.setFocus(null);
        st.apiShut = true;
        return;
    }
    // Under the help, the settings or a question the field takes no key
    if (disabled && apiFocused()) kit.setFocus(null);
    if (!disabled && !kit.blocked() && apiFocused()) {
        const step = Number(key.btnr(key.DOWN)) - Number(key.btnr(key.UP));
        if (found.length > 0) at = (at + step + found.length) % found.length;
    }
    const typed = kit.textField(FIELD, field, query, { hint: 'Search', keepKeys: true, disabled });
    const text = typed.cancelled ? '' : typed.text;
    if (text !== query) {
        query = text;
        found = findInApi(query);
        at = 0;
        kit.scrollTo('api:list', 0);
    }
    follow();
    if (!query.trim()) {
        drawPage(rest, disabled);
        return;
    }
    const pressed = drawFound(rest, disabled);
    const to = pressed ?? (typed.entered ? found[at] : undefined);
    if (to) {
        goTo(to);
        endSearch();
        kit.setFocus(null);
    }
}

/** Draw the strip the column is when folded away, in `rect`. */
export function drawApiShut(rect: DithrRect, disabled: boolean): void {
    const box = {
        x: rect.x,
        y: rect.y + ((kit.size.title - kit.size.ctrl) >> 1),
        w: rect.w,
        h: kit.size.ctrl,
    };

    kit.fill(rect, kit.theme.panel);
    const { pressed } = kit.button('api:unfold', box, '', {
        icon: FOLD_ICON,
        name: 'API help',
        disabled,
    });
    if (pressed) st.apiShut = false;
}
