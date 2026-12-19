// ─── Lines, circles and rectangles ───────────────────────────────────────────
//
// The pixels of the shapes that the canvases draw, the sprite's and the
// letter's. Each calls `plot` for every pixel; some more than once.

type Plot = (x: number, y: number) => void;

/** A line from one pixel to another, both with it. */
export function plotLine(x0: number, y0: number, x1: number, y1: number, plot: Plot): void {
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
        plot(x0, y0);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) {
            err -= dy;
            x0 += sx;
        }
        if (e2 < dx) {
            err += dx;
            y0 += sy;
        }
    }
}

/** A circle round a pixel, or with `filled` all that is in it. */
export function plotCircle(cx: number, cy: number, r: number, filled: boolean, plot: Plot): void {
    if (r <= 0) {
        plot(cx, cy);
        return;
    }
    let x = r;
    let y = 0;
    let d = 1 - r;
    const pair = (half: number, row: number): void => {
        if (filled) {
            for (let at = cx - half; at <= cx + half; at++) plot(at, row);
        } else {
            plot(cx + half, row);
            plot(cx - half, row);
        }
    };
    while (x >= y) {
        pair(x, cy + y);
        pair(x, cy - y);
        pair(y, cy + x);
        pair(y, cy - x);
        y++;
        if (d <= 0) {
            d += 2 * y + 1;
        } else {
            x--;
            d += 2 * (y - x) + 1;
        }
    }
}

/** A rectangle between two corners, or with `filled` all that is in it. */
export function plotRect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    filled: boolean,
    plot: Plot,
): void {
    const left = Math.min(x0, x1);
    const top = Math.min(y0, y1);
    const right = Math.max(x0, x1);
    const foot = Math.max(y0, y1);
    for (let y = top; y <= foot; y++) {
        for (let x = left; x <= right; x++) {
            if (filled || x === left || x === right || y === top || y === foot) plot(x, y);
        }
    }
}
