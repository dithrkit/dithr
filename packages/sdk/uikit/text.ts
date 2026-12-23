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

/** The advance of a digit in the font in use, and of every character where they are all as wide. */
export function charW(): number {
    // The width of one alone leaves out the space after it, as xs has
    return gfx.textWidth('00') - gfx.textWidth('0');
}

/** Whether every character of the font in use is as wide: not so in `mavee`. */
function evenW(): boolean {
    return gfx.textWidth('i') === gfx.textWidth('W');
}

/** The width of a line of text. The kit's own marks are as wide as a digit. */
export function textW(text: string): number {
    if (evenW()) return text.length * charW();
    const plain = text.replace(/[…·]/g, '');
    return gfx.textWidth(plain) + (text.length - plain.length) * charW();
}

/** The y to print a line at so that its capitals are centred in a row at `y`, `h` tall. */
export function textMid(y: number, h: number): number {
    const at = caps();
    return y + Math.floor((h - at.h) / 2) - at.top;
}

/** Print a line of text, drawing the kit's own marks. */
export function print(text: string, x: number, y: number, colour: number): void {
    const col = ink(colour);
    let from = 0;
    let left = x;
    for (let at = 0; at <= text.length; at++) {
        const mark = text[at];
        if (at < text.length && mark !== '…' && mark !== '·') continue;
        if (at > from) {
            const part = text.slice(from, at);
            gfx.print(part, left, y, col);
            if (at < text.length) left += textW(part);
        }
        from = at + 1;
        if (at === text.length) break;
        const { top, h } = caps();
        if (mark === '…') {
            // Three dots on the line the letters stand on
            const base = y + top + h - 1;
            for (let dot = 0; dot < 3; dot++) gfx.pset(left + dot * 2, base, col);
        } else if (mark === '·') {
            // A dot at half the height of a capital
            const mid = y + top + Math.floor(h / 2) - 1;
            const dotX = left + Math.floor(charW() / 2) - 1;
            gfx.rectfill(dotX, mid, dotX + 1, mid + 1, col);
        }
        left += charW();
    }
}

/** Text cut to `w` pixels: as it is when it fits, or its start and `…`. */
export function cutText(text: string, w: number): string {
    if (!evenW()) {
        if (textW(text) <= w) return text;
        for (let upto = text.length - 1; upto >= 0; upto--) {
            const cut = `${text.slice(0, upto).trimEnd()}…`;
            if (textW(cut) <= w) return cut;
        }
        return '';
    }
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
