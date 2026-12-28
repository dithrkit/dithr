// The controls of a touch screen: a d-pad of eight steps with a rest in its middle, and
// buttons for what the keys do. They are drawn by the game into the places the layout
// gives them, as large as those places allow, up to about a fingertip.

import * as C from './colours';
import { text } from './lang';
import { print } from './letters';

export interface PadCell {
    rect: DithrRect;
    dx: number;
    dy: number;
}

/** What the buttons do. Their labels are in the texts, by the same names. */
export type ButtonId = 'explore' | 'stairs' | 'items' | 'map' | 'fire' | 'next' | 'cancel';

export interface Button {
    id: ButtonId;
    rect: DithrRect;
}

export const PLAY_BUTTONS: ButtonId[] = ['explore', 'stairs', 'items', 'map'];

/** While a staff is aimed. */
export const AIM_BUTTONS: ButtonId[] = ['fire', 'next', 'cancel'];

const BUTTON_GAP = 4;

/** The nine cells of the d-pad, at the foot of its place, where a thumb rests. */
export function padCells(r: DithrRect): PadCell[] {
    const cell = math.clamp(math.flr(Math.min(r.w, r.h) / 3), 20, 44);
    const x0 = r.x + math.flr((r.w - cell * 3) / 2);
    const y0 = r.y + r.h - cell * 3;
    const cells: PadCell[] = [];
    for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
            cells.push({
                rect: ui.rect(x0 + i * cell, y0 + j * cell, cell, cell),
                dx: i - 1,
                dy: j - 1,
            });
        }
    }
    return cells;
}

/** How wide the places of the pad and the buttons have to be for the labels, in any language. */
export function controlsWidth(): number {
    const labels = [...PLAY_BUTTONS, ...AIM_BUTTONS].map((id) => text.buttons[id]);
    const longest = Math.max(...labels.map((label) => gfx.textWidth(label)));
    const pad = 3 * (gfx.textWidth(text.buttons.rest) + 4);
    return Math.max(pad, 2 * (longest + 5) + BUTTON_GAP);
}

/** The buttons, two to a row at the foot of their place. */
export function buttonRects(r: DithrRect, ids: ButtonId[]): Button[] {
    const gap = BUTTON_GAP;
    const h = math.clamp(math.flr((r.h - gap) / 2), 18, 34);
    const w = math.flr((r.w - gap) / 2);
    const y0 = r.y + r.h - h * 2 - gap;
    return ids.map((id, n) => ({
        id,
        rect: ui.rect(r.x + (n % 2) * (w + gap), y0 + math.flr(n / 2) * (h + gap), w, h),
    }));
}

export function hit(r: DithrRect, x: number, y: number): boolean {
    return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

export function drawPad(r: DithrRect, held: PadCell | null): void {
    for (const c of padCells(r)) {
        const b = c.rect;
        const down = held !== null && held.dx === c.dx && held.dy === c.dy;
        const x0 = b.x + 1;
        const y0 = b.y + 1;
        const x1 = b.x + b.w - 2;
        const y1 = b.y + b.h - 2;
        gfx.rectfill(x0, y0, x1, y1, down ? C.SLATE : C.NIGHT);
        gfx.rect(x0, y0, x1, y1, down ? C.LIGHT_STONE : C.DARK_SLATE);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        if (c.dx === 0 && c.dy === 0) {
            // Rest: a turn passes
            const label = text.buttons.rest;
            print(label, math.flr(cx - gfx.textWidth(label) / 2), math.flr(cy - 3), C.STONE);
            continue;
        }
        arrow(cx, cy, c.dx, c.dy, Math.max(4, b.w / 6), down ? C.WHITE : C.LIGHT_STONE);
    }
}

function arrow(cx: number, cy: number, dx: number, dy: number, s: number, col: number): void {
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    // A shaft, then a narrow head at its forward end
    const tipX = cx + ux * s;
    const tipY = cy + uy * s;
    const neckX = cx + ux * s * 0.1;
    const neckY = cy + uy * s * 0.1;
    const tailX = cx - ux * s;
    const tailY = cy - uy * s;
    const wide = s * 0.6;
    for (const o of [-0.7, 0, 0.7]) {
        gfx.line(
            math.round(tailX - uy * o),
            math.round(tailY + ux * o),
            math.round(neckX - uy * o),
            math.round(neckY + ux * o),
            col,
        );
    }
    gfx.trifill(
        math.round(tipX),
        math.round(tipY),
        math.round(neckX - uy * wide),
        math.round(neckY + ux * wide),
        math.round(neckX + uy * wide),
        math.round(neckY - ux * wide),
        col,
    );
}

export function drawButtons(r: DithrRect, pressed: string, ids: ButtonId[]): void {
    for (const b of buttonRects(r, ids)) {
        const q = b.rect;
        const down = pressed === b.id;
        gfx.rectfill(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, down ? C.ORANGE_RED : C.DARK_RED);
        gfx.rect(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, C.ORANGE);
        const label = text.buttons[b.id];
        const tx = math.flr(q.x + q.w / 2 - gfx.textWidth(label) / 2);
        print(label, tx, math.flr(q.y + q.h / 2 - 3), C.PALE_YELLOW);
    }
}
