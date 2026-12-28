// The game's own lettering, cut like its name on the title: for names, headings and numbers that
// matter. All else is in the engine's smallest font, which is in use whenever these are not.

import * as C from './colours';

const SMALL = 'cinder';
const LARGE = 'cinder large';

function inFont<T>(font: string, use: () => T): T {
    gfx.font(font);
    const result = use();
    gfx.font('xs');
    return result;
}

/** Draw a heading, with a line of shade under each letter. Its capitals are 9 pixels high. */
export function heading(text: string, x: number, y: number, col: number): void {
    inFont(SMALL, () => {
        gfx.print(text, x, y + 1, C.BLACK);
        gfx.print(text, x, y, col);
    });
}

export function headingWidth(text: string): number {
    return inFont(SMALL, () => gfx.textWidth(text));
}

/** Draw a line twice as large, with its middle at `x`. */
export function largeHeading(text: string, x: number, y: number, col: number): void {
    inFont(LARGE, () => {
        const left = math.flr(x - gfx.textWidth(text) / 2);
        gfx.print(text, left, y + 2, C.BLACK);
        gfx.print(text, left, y, col);
    });
}
