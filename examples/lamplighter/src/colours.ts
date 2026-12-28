// The colours of the rock and the ground, which change from one cavern to the next. The palette's
// first bank has them as they look close to a light, and the next two as they look further away
// (see darkness.ts), so a change of colour is made in all three.

// The ground's five colours, then those of the rock's top and of its face, from palette index 2
const FIRST = 2;
const GROUND = [
    0x38292b, 0x5a4540, 0x614b43, 0x755b49, 0x917355, 0x1e1622, 0x2a1f2f, 0x3f3044, 0x6e5558,
    0x271b25, 0x46303a, 0x6b463f, 0x99684a, 0xcf9a62,
];
const BANK = 64;

/** How much of its red, green and blue a cavern's ground keeps. */
export type Tint = readonly [number, number, number];

/** Give the ground and the rock another tint. `[1, 1, 1]` is as palette.hex has them. */
export function tintGround(tint: Tint): void {
    GROUND.forEach((rgb, i) => {
        const r = ((rgb >> 16) & 255) * tint[0];
        const g = ((rgb >> 8) & 255) * tint[1];
        const b = (rgb & 255) * tint[2];
        gfx.palSet(FIRST + i, pack(r, g, b));
        // Further from the light, blue lasts longest and the rest turns grey
        gfx.palSet(FIRST + i + BANK, pack(r * 0.6 + 2, g * 0.6 + 3, b * 0.76 + 9));
        const grey = r * 0.3 + g * 0.55 + b * 0.15;
        const dim = pack(
            r * 0.13 + grey * 0.15 + 5,
            g * 0.13 + grey * 0.16 + 5,
            b * 0.2 + grey * 0.25 + 12,
        );
        gfx.palSet(FIRST + i + BANK * 2, dim);
    });
}

function pack(r: number, g: number, b: number): number {
    const byte = (v: number): number => math.clamp(math.round(v), 0, 255);
    return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}
