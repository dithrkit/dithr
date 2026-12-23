// ─── Contrast ────────────────────────────────────────────────────────────────
//
// How readable a theme's text is: the contrast of each colour text is drawn
// in against each colour it is drawn on, as WCAG reckons it, from 1 (the
// same) to 21 (black and white). Text asks for 4.5. Only text is checked:
// a mark, a state or a disabled control's text may be fainter.

import type { Role } from '../../sdk/uikit/index.js';
import type { ThemeColours } from './themes.js';

/** The contrast text asks for. */
export const TEXT_CONTRAST = 4.5;

/** Each colour of text, and the surfaces it is drawn on. */
export const TEXT_PAIRS: [Role, Role][] = [
    ...(['back', 'panel', 'raised', 'over', 'held', 'bar'] as Role[]).map((under): [Role, Role] => [
        'text',
        under,
    ]),
    ...(['back', 'panel', 'raised', 'bar'] as Role[]).map((under): [Role, Role] => [
        'textDim',
        under,
    ]),
    ['onText', 'on'],
    ['tipText', 'tipBack'],
    ...(['codeKeyword', 'codeString', 'codeNumber', 'codeComment'] as Role[]).map(
        (code): [Role, Role] => [code, 'back'],
    ),
];

/** One channel of a colour, 0 to 255, as light reaches the eye. */
function linear(channel: number): number {
    const part = channel / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
}

/** How bright a colour 0xrrggbb is, from 0 (black) to 1 (white). */
export function luminance(rgb: number): number {
    return (
        0.2126 * linear((rgb >> 16) & 255) +
        0.7152 * linear((rgb >> 8) & 255) +
        0.0722 * linear(rgb & 255)
    );
}

/** The contrast of two colours, from 1 to 21, whichever is the brighter. */
export function contrast(one: number, two: number): number {
    const [light, dark] = [luminance(one), luminance(two)].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05);
}

/** A colour of text on a surface with too little contrast. */
export interface Faint {
    text: Role;
    under: Role;
    ratio: number;
}

/** The faintest text of a theme under TEXT_CONTRAST, or null when all of it is readable. */
export function faintestText(colours: ThemeColours): Faint | null {
    let worst: Faint | null = null;
    for (const [text, under] of TEXT_PAIRS) {
        const ratio = contrast(colours[text], colours[under]);
        if (ratio < TEXT_CONTRAST && (worst === null || ratio < worst.ratio)) {
            worst = { text, under, ratio };
        }
    }
    return worst;
}

/** What a theme's warning says of its faintest text: `textDim on bar is 3.2 to 1. 4.5 is asked for.` */
export function faintText(faint: Faint): string {
    // Down, so that a ratio just under 4.5 does not read as 4.5
    const ratio = (Math.floor(faint.ratio * 10) / 10).toFixed(1);
    return `${faint.text} on ${faint.under} is ${ratio} to 1. ${TEXT_CONTRAST} is asked for.`;
}
