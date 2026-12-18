// ─── Colours as numbers ──────────────────────────────────────────────────────
//
// A colour is 0xRRGGBB, or a hue (0 to 360) with how strong and how bright it
// is (0 to 1 each). Nothing here knows the editor, so that it can be tested by
// itself (tests/js/test_color_math.js).

/** A colour by its hue, its strength and its brightness. */
export interface Hsv {
    h: number;
    s: number;
    v: number;
}

/** The red, the green and the blue of a colour, 0 to 255 each. */
export function partsOf(rgb: number): [number, number, number] {
    return [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
}

/** The colour with a red, a green and a blue. */
export function ofParts(red: number, green: number, blue: number): number {
    return (red << 16) | (green << 8) | blue;
}

/** The colour nearest to a hue, a strength and a brightness. */
export function hsvToRgb({ h, s, v }: Hsv): number {
    // How much of each is left out, by how far the hue is from it
    const part = (from: number): number => {
        const at = (from + h / 60) % 6;
        return Math.round(255 * (v - v * s * Math.max(0, Math.min(at, 4 - at, 1))));
    };
    return ofParts(part(5), part(3), part(1));
}

/**
 * The hue, the strength and the brightness of a colour. A grey has no hue of
 * its own and black no strength: those are then `was`'s, so that a colour taken
 * through grey or black comes back as it was.
 */
export function rgbToHsv(rgb: number, was: Hsv = { h: 0, s: 0, v: 0 }): Hsv {
    const [red, green, blue] = partsOf(rgb);
    const most = Math.max(red, green, blue);
    const range = most - Math.min(red, green, blue);

    if (most === 0) return { ...was, v: 0 };
    if (range === 0) return { h: was.h, s: 0, v: most / 255 };
    let turn: number;
    if (most === red) turn = (green - blue) / range;
    else if (most === green) turn = 2 + (blue - red) / range;
    else turn = 4 + (red - green) / range;
    return { h: ((turn + 6) % 6) * 60, s: range / most, v: most / 255 };
}
