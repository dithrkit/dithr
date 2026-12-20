// The controls of a touch screen: a d-pad of eight steps with a rest in its middle, and
// buttons for what the keys do. They are drawn by the game into the places the layout
// gives them, as large as those places allow, up to about a fingertip.

import * as C from './colours';

export interface PadCell {
    rect: DithrRect;
    dx: number;
    dy: number;
}

export interface Button {
    id: string;
    label: string;
    enabled: boolean;
    rect: DithrRect;
}

/** A button's id, its label, and whether it can be pressed. */
export type ButtonSpec = [string, string, boolean];

export const PLAY_BUTTONS: ButtonSpec[] = [
    ['explore', 'EXPLORE', true],
    ['stairs', 'STAIRS', true],
    ['items', 'ITEMS', true],
    ['menu', 'MENU', false],
];

/** While a staff is aimed. */
export const AIM_BUTTONS: ButtonSpec[] = [
    ['fire', 'FIRE', true],
    ['next', 'NEXT', true],
    ['cancel', 'CANCEL', true],
    ['none', '', false],
];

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

/** The buttons, two to a row at the foot of their place. */
export function buttonRects(r: DithrRect, specs: ButtonSpec[]): Button[] {
    const gap = 4;
    const h = math.clamp(math.flr((r.h - gap) / 2), 18, 34);
    const w = math.flr((r.w - gap) / 2);
    const y0 = r.y + r.h - h * 2 - gap;
    return specs.map(([id, label, enabled], n) => ({
        id,
        label,
        enabled,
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
            const label = 'REST';
            gfx.print(label, math.flr(cx - gfx.textWidth(label) / 2), math.flr(cy - 3), C.STONE);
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

export function drawButtons(r: DithrRect, pressed: string, specs: ButtonSpec[]): void {
    for (const b of buttonRects(r, specs)) {
        if (b.label === '') continue;
        const q = b.rect;
        const down = pressed === b.id;
        const fill = !b.enabled ? C.BLACK : down ? C.ORANGE_RED : C.DARK_RED;
        const edge = !b.enabled ? C.DARK_SLATE : C.ORANGE;
        gfx.rectfill(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, fill);
        gfx.rect(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, edge);
        const col = b.enabled ? C.PALE_YELLOW : C.SLATE;
        const tx = math.flr(q.x + q.w / 2 - gfx.textWidth(b.label) / 2);
        gfx.print(b.label, tx, math.flr(q.y + q.h / 2 - 3), col);
    }
}
