// ─── uikit: text ─────────────────────────────────────────────────────────────
//
// The engine's fonts hold the ASCII characters. The kit adds two marks of its
// own, each one character wide: `…` for text that was cut, and `·` between a
// name and its key.

import { caps, theme } from './theme.js';

/** Whether what is drawn now lies on a fill of `on`, as a chosen row of a list does. */
let onFill = false;

/**
 * Say whether what is drawn next lies on a fill of `on`. While it does, text
 * and marks drawn in text, textDim or textOff are drawn in onText, the colour
 * a theme makes to be read on `on`. Gives what was said before.
 */
export function drawingOnOn(on: boolean): boolean {
    const was = onFill;
    onFill = on;
    return was;
}

/** The colour to draw text in: on a fill of `on`, the text colours are onText. */
export function ink(col: number): number {
    if (!onFill) return col;
    return col === theme.text || col === theme.textDim || col === theme.textOff
        ? theme.onText
        : col;
}

/** A character's advance in the font in use: the fonts are fixed-width. */
export function charW(): number {
    return gfx.textWidth('0');
}

/** The width of a line of text. */
export function textW(text: string): number {
    return text.length * charW();
}

/** The y to print a line at so that its capitals are centred in a row at `y`, `h` tall. */
export function textMid(y: number, h: number): number {
    return y + Math.floor((h - caps.h) / 2) - caps.top;
}

/** Print a line of text, drawing the kit's own marks. */
export function print(text: string, x: number, y: number, colour: number): void {
    const col = ink(colour);
    const adv = charW();
    let from = 0;
    for (let at = 0; at <= text.length; at++) {
        const mark = text[at];
        if (at < text.length && mark !== '…' && mark !== '·') continue;
        if (at > from) gfx.print(text.slice(from, at), x + from * adv, y, col);
        from = at + 1;
        if (mark === '…') {
            // Three dots on the line the letters stand on
            const base = y + caps.top + caps.h - 1;
            for (let dot = 0; dot < 3; dot++) gfx.pset(x + at * adv + dot * 2, base, col);
        } else if (mark === '·') {
            // A dot at half the height of a capital
            const mid = y + caps.top + Math.floor(caps.h / 2) - 1;
            const left = x + at * adv + Math.floor(adv / 2) - 1;
            gfx.rectfill(left, mid, left + 1, mid + 1, col);
        }
    }
}

/** Text cut to `w` pixels: as it is when it fits, or its start and `…`. */
export function cutText(text: string, w: number): string {
    const fits = Math.floor(w / charW());
    if (text.length <= fits) return text;
    if (fits <= 0) return '';
    return `${text.slice(0, fits - 1).trimEnd()}…`;
}

/** Text wrapped at spaces into lines of at most `chars` characters. */
export function wrapText(text: string, chars: number): string[] {
    const lines: string[] = [];
    for (const para of text.split('\n')) {
        let line = '';
        for (const word of para.split(' ')) {
            if (line && line.length + 1 + word.length > chars) {
                lines.push(line);
                line = word;
            } else {
                line = line ? `${line} ${word}` : word;
            }
            // A word longer than a line is broken
            while (line.length > chars) {
                lines.push(line.slice(0, chars));
                line = line.slice(chars);
            }
        }
        lines.push(line);
    }
    return lines;
}

/** Fill a rect with a colour. */
export function fill(rect: DithrRect, col: number): void {
    if (rect.w > 0 && rect.h > 0) {
        gfx.rectfill(rect.x, rect.y, rect.x + rect.w - 1, rect.y + rect.h - 1, col);
    }
}

/** Draw the one-pixel edge of a rect. */
export function edge(rect: DithrRect, col: number): void {
    if (rect.w > 0 && rect.h > 0) {
        gfx.rect(rect.x, rect.y, rect.x + rect.w - 1, rect.y + rect.h - 1, col);
    }
}

/** Draw a picture of one colour from its rows of lit pixels, [x, y, length], at a corner. */
export function drawRuns(runs: number[][], x: number, y: number, colour: number): void {
    const col = ink(colour);
    for (const [runX = 0, runY = 0, len = 0] of runs) {
        gfx.line(x + runX, y + runY, x + runX + len - 1, y + runY, col);
    }
}
