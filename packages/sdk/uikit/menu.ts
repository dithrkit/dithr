// ─── uikit: the menu ─────────────────────────────────────────────────────────
//
// A short list of things to do, opened by a button or a right press. It
// lies over everything: it is drawn in end(), and while it is open nothing
// under it is pressed. A press on a line picks it; a press anywhere else, or
// Esc, closes it. Up and Down move along its lines and Enter picks.

import { type ButtonOpts, button } from './button.js';
import {
    appeared,
    control,
    covered,
    declareKey,
    drawLater,
    enterLayer,
    leaveLayer,
    pointerIn,
    unclipped,
    asParts,
    focusShown,
    layerTurn,
} from './core.js';
import { MARK_W, WARNING_MARK } from './tabs.js';
import { drawingOnOn, drawRuns, edge, fill, print, textMid, textW } from './text.js';
import { plainOver, size, theme } from './theme.js';

/** A line of a menu, or `'line'` for a rule between two groups of them. */
export type MenuItem =
    | 'line'
    | {
          label: string;
          /** It is a switch: ticked when true, room left for the tick when false. */
          tick?: boolean;
          /** A square of a colour before its label: what the line stands for. An outline when hollow. */
          swatch?: { ink: number; hollow?: boolean };
          /** Its key as text, shown at its right. */
          key?: string;
          /** What its key does, in the list of keys, where its label does not say it. */
          does?: string;
          /** It cannot be picked. */
          disabled?: boolean;
          /** Something is wrong with what it stands for: a warning mark after its label. */
          warning?: boolean;
      };

/** What a menu gives back. */
export interface MenuResult {
    /** The line picked this frame, as its place in the items, or null. */
    picked: number | null;
    /** The menu is done, with a line picked or with none: stop calling it. */
    closed: boolean;
}

/** How tall a rule of a menu is. A line is as tall as a button. */
const RULE_H = 5;

/** The room for a tick, and between a label and its key. */
const TICK_W = 12;

/** The side of a line's square of colour, and its room. */
const SWATCH = 5;
const SWATCH_W = 9;
const KEY_GAP = 12;

/** The line the keys are on, and where the pointer was, to tell when it moves. */
let keyAt = -1;
let lastX = -1;
let lastY = -1;

/** The menu that a menu button has open. */
let openId: string | null = null;

/** Whether line `at` of a menu can be picked. */
function canPick(items: MenuItem[], at: number): boolean {
    const item = items[at];
    return item !== undefined && item !== 'line' && !item.disabled;
}

/** The next line that can be picked from `from`, going `step`, or `from` when there is none. */
function nextLine(items: MenuItem[], from: number, step: number): number {
    let at = from;
    for (let tries = 0; tries < items.length; tries++) {
        at = (at + step + items.length) % items.length;
        if (canPick(items, at)) return at;
    }
    return from;
}

/**
 * A menu, open for as long as it is called. It opens under `anchor`, the
 * rect of the button it belongs to, or over it when there is no room under;
 * give a rect of no size at the pointer for a right press. The press of line
 * `n` is `<id>:<n>`.
 */
export function menu(id: string, anchor: DithrRect, items: MenuItem[]): MenuResult {
    const fresh = appeared(id);
    const ticks = items.some((item) => item !== 'line' && item.tick !== undefined);
    const swatches = items.some((item) => item !== 'line' && item.swatch !== undefined);
    let labelW = 0;
    let keyW = 0;
    let tall = 2;
    for (const item of items) {
        tall += item === 'line' ? RULE_H : size.ctrl;
        if (item === 'line') continue;
        labelW = Math.max(labelW, textW(item.label) + (item.warning ? size.gap + MARK_W : 0));
        keyW = Math.max(keyW, textW(item.key ?? ''));
    }
    const marks = (ticks ? TICK_W : 0) + (swatches ? SWATCH_W : 0);
    const wide = 2 + 2 * size.pad + marks + labelW + (keyW ? KEY_GAP + keyW : 0);
    const under = anchor.y + anchor.h + 1;
    const box = {
        x: Math.max(0, anchor.x + wide <= sys.width() ? anchor.x : anchor.x + anchor.w - wide),
        y: under + tall <= sys.height() ? under : Math.max(0, anchor.y - tall - 1),
        w: wide,
        h: tall,
    };
    const rows: DithrRect[] = [];
    let picked: number | null = null;
    let closed = false;
    let top = box.y + 1;

    if (fresh) keyAt = -1;
    // With a key or a gamepad it starts on its first line
    const starts = keyAt < 0 && focusShown();
    if (starts) keyAt = nextLine(items, -1, 1);
    const prior = enterLayer(true);
    const parts = asParts(true);
    unclipped(() => {
        const moved = mouse.x() !== lastX || mouse.y() !== lastY;
        items.forEach((item, at) => {
            const row = {
                x: box.x + 1,
                y: top,
                w: box.w - 2,
                h: item === 'line' ? RULE_H : size.ctrl,
            };
            rows.push(row);
            top += row.h;
            if (item === 'line') return;
            const res = control(`${id}:${at}`, row, { disabled: item.disabled });
            if (res.pressed) picked = at;
            // The pointer takes the keys' line when it moves, not while it rests
            if (res.hover && moved && !item.disabled) keyAt = at;
        });
        const turn = layerTurn();
        if (turn !== null) {
            if (turn.dy > 0 && !starts) keyAt = nextLine(items, keyAt, 1);
            if (turn.dy < 0 && !starts) keyAt = nextLine(items, Math.max(0, keyAt), -1);
            if (turn.confirm && !starts && canPick(items, keyAt)) picked = keyAt;
            if (turn.back && !fresh) closed = true;
            turn.confirm = false;
            turn.back = false;
        } else if (!fresh) {
            if (key.btnr(key.DOWN)) keyAt = nextLine(items, keyAt, 1);
            if (key.btnr(key.UP)) {
                const up = nextLine(items, keyAt < 0 ? 0 : keyAt, -1);
                if (canPick(items, up)) keyAt = up;
            }
            if (key.btnp(key.ENTER) && canPick(items, keyAt)) picked = keyAt;
            if (key.btnp(key.ESCAPE)) closed = true;
        }
        // A press that is not on the menu closes it, and does nothing else
        if (!fresh && (mouse.btnp(mouse.LEFT) || mouse.btnp(mouse.RIGHT)) && !pointerIn(box)) {
            closed = true;
        }
    });
    asParts(parts);
    leaveLayer(prior);
    lastX = mouse.x();
    lastY = mouse.y();

    const lit = keyAt;
    drawLater(() => {
        fill({ x: box.x + 2, y: box.y + 2, w: box.w, h: box.h }, theme.shadow);
        fill(box, theme.raised);
        edge(box, theme.edgeStrong);
        items.forEach((item, at) => {
            const row = rows[at];
            if (row === undefined) return;
            const midY = textMid(row.y, row.h);
            let left = row.x + size.pad;
            if (item === 'line') {
                gfx.line(row.x, row.y + 2, row.x + row.w - 1, row.y + 2, theme.edgeStrong);
                return;
            }
            const col = item.disabled ? theme.textOff : theme.text;
            // In a theme with no colour for it, the line the keys are on is drawn as one that is on
            const inverse = at === lit && plainOver();
            const was = drawingOnOn(inverse);
            if (at === lit) fill(row, inverse ? theme.on : theme.over);
            if (item.tick) {
                const mid = row.y + (row.h >> 1);
                const mark = inverse ? theme.onText : theme.ok;
                gfx.line(left + 1, mid, left + 2, mid + 1, mark);
                gfx.line(left + 2, mid + 1, left + 6, mid - 3, mark);
            }
            if (ticks) left += TICK_W;
            if (item.swatch) {
                const square = {
                    x: left,
                    y: row.y + ((row.h - SWATCH) >> 1),
                    w: SWATCH,
                    h: SWATCH,
                };
                if (item.swatch.hollow) edge(square, item.swatch.ink);
                else fill(square, item.swatch.ink);
            }
            if (swatches) left += SWATCH_W;
            print(item.label, left, midY, col);
            if (item.warning) {
                const markX = left + textW(item.label) + size.gap;
                drawRuns(WARNING_MARK, markX, row.y + ((row.h - MARK_W) >> 1), theme.warning);
            }
            if (item.key) {
                const keyX = row.x + row.w - size.pad - textW(item.key);
                print(item.key, keyX, midY, item.disabled ? theme.textOff : theme.textDim);
            }
            drawingOnOn(was);
        });
    });
    return { picked, closed: closed || picked !== null };
}

/**
 * A button that opens a menu under itself: the three dots of a pane, a
 * funnel's filters. The kit keeps whether it is open. The press of line `n`
 * is `<id>:menu:<n>`.
 */
export function menuButton(
    id: string,
    rect: DithrRect,
    label: string,
    items: MenuItem[],
    opts: ButtonOpts = {},
): { picked: number | null; open: boolean } {
    let picked: number | null = null;

    // What its lines do has keys that work with the menu shut
    for (const item of items)
        if (item !== 'line') declareKey(item.does ?? item.label, item.key ?? '');
    // A button that was not on screen, or cannot be pressed, has no menu open
    if ((appeared(id) || opts.disabled || covered()) && openId === id) openId = null;
    if (button(id, rect, label, { ...opts, on: opts.on || openId === id }).pressed) openId = id;
    if (openId === id) {
        const res = menu(`${id}:menu`, rect, items);
        picked = res.picked;
        if (res.closed) openId = null;
    }
    return { picked, open: openId === id };
}
