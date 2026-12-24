// The name of the game, in letters cut for it. Each letter is rows of bits, the leftmost pixel
// the highest bit, and a bell hangs where the bar of the A would be.
//
// The letters are art, not code: CC BY-NC 4.0, see examples/LICENSE.md.

import { BELL_SHADES, LETTER_SHADES } from './shades';
import { COL_NIGHT, COL_WHITE } from './sprites';

const LETTERS: Record<string, { w: number; rows: number[] }> = {
    G: {
        w: 26,
        rows: [
            0x3ffe0, 0x7fff0, 0xffff8, 0x1fe3fc, 0x3fc07e, 0x7f803e, 0x7f003e, 0xfe003e, 0xfe001e,
            0xfe001e, 0x1fe000e, 0x1fe0000, 0x1fc0000, 0x1fc0000, 0x1fc0000, 0x1fc0000, 0x1fc0000,
            0x1fc03ff, 0x1fc00ff, 0x1fc007e, 0x1fe007e, 0x1fe007e, 0xfe007e, 0xfe007e, 0xfe00fe,
            0x7f00fe, 0x7f80fe, 0x3fc0fe, 0x1fe0fe, 0xffffc, 0x7fff8, 0x3fff0, 0x0, 0x0,
        ],
    },
    R: {
        w: 27,
        rows: [
            0x7ffff00, 0x3ffff80, 0x1ffffc0, 0xfe0fe0, 0xfe07f0, 0xfe03f0, 0xfe03f0, 0xfe03f0,
            0xfe03f0, 0xfe03f0, 0xfe03f0, 0xfe03f0, 0xfe07f0, 0xfe0fe0, 0xffffc0, 0xffff80,
            0xffff00, 0xfffe00, 0xfffe00, 0xfeff00, 0xfeff00, 0xfe7f80, 0xfe3fc0, 0xfe3fc0,
            0xfe1fe0, 0xfe1fe0, 0xfe0ff0, 0xfe0ff8, 0xfe07fc, 0x1ff03fc, 0x3ff83fe, 0x7ffc1ff, 0x0,
            0x0,
        ],
    },
    A: {
        w: 29,
        rows: [
            0x1f800, 0x3f800, 0x3f800, 0x3fc00, 0x7fc00, 0x7fc00, 0x7fe00, 0xffe00, 0xffe00,
            0xfff00, 0xfff00, 0x1e7f00, 0x1e7f80, 0x1e7f80, 0x3c3f80, 0x3c7fc0, 0x3c3fc0, 0x783fc0,
            0x783fe0, 0x783fe0, 0xf83fe0, 0xf01ff0, 0xf01ff0, 0xf01ff0, 0x1e01ff8, 0x1e00ff8,
            0x1e00ff8, 0x3c00ffc, 0x3c00ffc, 0x1fc00ffc, 0x1fc007fe, 0x1fe00fff, 0x0, 0x0,
        ],
    },
    V: {
        w: 28,
        rows: [
            0xfff01ff, 0x7fe00ff, 0x3ff007e, 0x3ff003c, 0x1ff007c, 0x1ff0038, 0x1ff8078, 0xff80f8,
            0xff80f0, 0x7f80f0, 0x7fc1f0, 0x7fc1e0, 0x3fc0e0, 0x3fc3e0, 0x3fe3c0, 0x1fe3c0,
            0x1fe7c0, 0xfe780, 0xff780, 0xfff80, 0x7ff00, 0x7ff00, 0x7ff00, 0x3fe00, 0x3fe00,
            0x1fe00, 0x1fc00, 0x1fc00, 0xfc00, 0xf800, 0xf800, 0x7800, 0x6000, 0x2000,
        ],
    },
    E: {
        w: 24,
        rows: [
            0xfffff8, 0x7ffff8, 0x3ffff8, 0x1fc3f8, 0x1fc01c, 0x1fc00c, 0x1fc004, 0x1fc000,
            0x1fc000, 0x1fc000, 0x1fc000, 0x1fc040, 0x1fc0c0, 0x1fc1c0, 0x1fffc0, 0x1fffc0,
            0x1fffc0, 0x1fc1c0, 0x1fc0c0, 0x1fc040, 0x1fc000, 0x1fc000, 0x1fc000, 0x1fc000,
            0x1fc002, 0x1fc004, 0x1fc00c, 0x1fc01c, 0x1fc3fc, 0x3ffffc, 0x7ffff8, 0xfffff8, 0x0,
            0x0,
        ],
    },
    B: {
        w: 25,
        rows: [
            0x1ffff00, 0xffff80, 0x7fffc0, 0x3f8fe0, 0x3f87f0, 0x3f83f0, 0x3f83f0, 0x3f83f0,
            0x3f83f0, 0x3f83f0, 0x3f83f0, 0x3f87f0, 0x3f8fe0, 0x3fffc0, 0x3fffe0, 0x3ffff0,
            0x3ffff8, 0x3f81fc, 0x3f80fe, 0x3f807e, 0x3f807e, 0x1f807e, 0x3f807e, 0x3f807e,
            0x3f807e, 0x3f807e, 0x3f807e, 0x3f80fe, 0x3f81fc, 0x7ffff8, 0xfffff0, 0x1ffffe0, 0x0,
            0x0,
        ],
    },
    L: {
        w: 23,
        rows: [
            0x7ffc00, 0x3ff800, 0x1ff000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000,
            0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000,
            0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe000, 0xfe002, 0xfe006, 0xfe00c, 0xfe01c,
            0xfe03c, 0xfe3fc, 0x1ffffc, 0x3ffff8, 0x7ffff8, 0x0, 0x0,
        ],
    },
};

const NAME = 'GRAVEBELL';
/** From one letter to the next. The V stands closer to the A, as their sides slope alike. */
const GAP = 2;
const A_TO_V = -5;
/** How tall the letters are. */
export const LOGO_H = 34;

/** A stretch of a letter's row: where it starts from the left of the name, its row and length. */
interface Run {
    x: number;
    y: number;
    w: number;
}

let runs: Run[] | null = null;
let width = 0;
let bellX = 0;

/** Cut the letters into runs, once: a run is drawn as one line. */
function cutLetters(): Run[] {
    const cut: Run[] = [];
    let x = 0;
    for (let at = 0; at < NAME.length; at++) {
        const { w, rows } = LETTERS[NAME[at]];
        if (NAME[at] === 'A') bellX = x + 12;
        rows.forEach((bits, y) => {
            let start = -1;
            for (let i = 0; i <= w; i++) {
                const on = i < w && math.flr(bits / 2 ** (w - 1 - i)) % 2 === 1;
                if (on && start < 0) start = i;
                if (on || start < 0) continue;
                cut.push({ x: x + start, y, w: i - start });
                start = -1;
            }
        });
        x += w + (NAME[at] === 'A' ? A_TO_V : GAP);
    }
    width = x - GAP;
    return cut;
}

/** Draw the name with its middle at `mid` and its top at `top`. The bell swings with `now`. */
export function drawLogo(mid: number, top: number, now: number): void {
    runs ??= cutLetters();
    const left = mid - math.flr(width / 2);
    for (const run of runs) {
        const x = left + run.x;
        const y = top + run.y;
        gfx.rectfill(x + 1, y + 1, x + run.w + 1, y + 2, COL_NIGHT);
    }
    for (const run of runs) {
        const x = left + run.x;
        const y = top + run.y;
        const shade = math.flr((run.y * LETTER_SHADES.length) / LOGO_H);
        gfx.line(x, y, x + run.w - 1, y, LETTER_SHADES[shade]);
        // The light is from the left
        gfx.pset(x, y, COL_WHITE);
    }
    drawBell(left + bellX, top + 15, Math.sin(now * 2.2));
}

/** Half the width of the bell's rows, from its crown to its rim. */
const BELL = [1, 2, 3, 3, 3, 4, 4, 5, 6];

function drawBell(x: number, y: number, swing: number): void {
    const [dark, plain, lit] = BELL_SHADES;
    gfx.line(x, y - 5, x, y, dark);
    BELL.forEach((half, row) => {
        const mid = x + Math.round((swing * row) / 5);
        gfx.line(mid - half, y + row, mid + half, y + row, plain);
        gfx.line(mid - half, y + row, mid - math.flr(half / 3), y + row, lit);
        gfx.pset(mid + half, y + row, dark);
    });
    const tongue = x + Math.round(swing * 2.6);
    gfx.rectfill(tongue, y + BELL.length, tongue + 1, y + BELL.length + 1, dark);
}
