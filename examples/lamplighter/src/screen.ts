// The screen's size, and texts on it. The game fills whatever it is on ("expand" in cart.json): a
// window, a phone held sideways, or one held upright, which is narrow and has its own places for
// the title and the status strip. So nothing is placed by a fixed number, only from the edges or
// the middle.

export const screen = {
    w: 480,
    h: 270,
    /** Whether it has no room for what goes side by side, as on a phone held upright. */
    narrow: false,
    /** How high the status strip is: it has two rows on a narrow screen. */
    hud: 20,
};

const COL_INK = 1;
/** From one line of a text to the next. */
export const LINE = 13;
// The fonts have this many rows over a plain capital's, for its accent
const ACCENT_ROWS = 2;

/** Read the screen's size. Returns whether it is another one, as when a phone was turned. */
export function updateScreen(): boolean {
    const w = sys.width();
    const h = sys.height();
    if (w === screen.w && h === screen.h) return false;
    screen.w = w;
    screen.h = h;
    screen.narrow = w < 480;
    screen.hud = screen.narrow ? 36 : 20;
    return true;
}

/** Print with the top of a plain capital where dithr's own fonts have it. */
export function print(line: string, x: number, y: number, colour: number): void {
    gfx.print(line, x, y - ACCENT_ROWS, colour);
}

export function printCentred(line: string, y: number, colour: number): void {
    const x = math.flr((screen.w - gfx.textWidth(line)) / 2);
    print(line, x + 1, y + 1, COL_INK);
    print(line, x, y, colour);
}

/** Print the lines of a text in the middle, the first at `y`. Returns where the next one would be. */
export function printLines(lines: string[], y: number, colour: number, step = LINE): number {
    lines.forEach((line, i) => printCentred(line, y + i * step, colour));
    return y + lines.length * step;
}

/**
 * The lines of a text in the font in use, with `margin` pixels left at each side of the screen. They
 * are about as long as each other, so that no word is left alone on the last one.
 */
export function wrap(text: string, margin = 8): string[] {
    let most = screen.w - margin * 2;
    let lines = split(text, most);
    const count = lines.length;
    while (count > 1) {
        most -= 6;
        const shorter = split(text, most);
        if (shorter.length > count || widest(shorter) > most) break;
        lines = shorter;
    }
    return lines;
}

/** How wide the widest of some lines is. */
export function widest(lines: string[]): number {
    return Math.max(...lines.map((line) => gfx.textWidth(line)));
}

function split(text: string, most: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const longer = line === '' ? word : `${line} ${word}`;
        if (line !== '' && gfx.textWidth(longer) > most) {
            lines.push(line);
            line = word;
        } else {
            line = longer;
        }
    }
    lines.push(line);
    return lines;
}
