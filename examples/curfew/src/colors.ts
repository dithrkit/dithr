// The palette, by ramps from dark to light, and the table with which the scene is lit
const ramp = (first: number): number[] => [0, 1, 2, 3, 4, 5].map((i) => first + i);
export const SKY = ramp(1);
export const STONE = ramp(7);
export const ROOF = ramp(25);
export const WATER = ramp(31);
export const FIRE = ramp(37);
export const PLASTER = ramp(55);

const LEVELS = 20;
// How much red, green and blue each tint lets through: moonlight, none, and lamplight
const TINTS = [
    [0.86, 0.92, 1.18],
    [1.02, 0.97, 0.94],
    [1.22, 0.98, 0.66],
];

/** For each tint, each level of light and each color: the color of the palette that is nearest. */
export function setShades(): void {
    const colors = (sys.readFile('palette.hex') ?? '')
        .trim()
        .split(/\s+/)
        .map((hex) => parseInt(hex, 16))
        .map((rgb) => [rgb >> 16, (rgb >> 8) & 255, rgb & 255]);
    const table = new Uint8Array(TINTS.length * LEVELS * 256);
    TINTS.forEach((tint, t) => {
        for (let level = 0; level < LEVELS; level++) {
            const bright = (level + 0.5) / 14;
            for (let c = 1; c < colors.length; c++) {
                const [r, g, b] = colors[c].map((v, i) => Math.min(255, v * bright * tint[i]));
                let best = 1;
                let least = Infinity;
                for (let i = 1; i < colors.length; i++) {
                    const dr = colors[i][0] - r;
                    const dg = colors[i][1] - g;
                    const db = colors[i][2] - b;
                    const off = dr * dr * 0.9 + dg * dg * 1.4 + db * db * 0.7;
                    if (off < least) {
                        least = off;
                        best = i;
                    }
                }
                table[(t * LEVELS + level) * 256 + c] = best;
            }
        }
    });
    gfx.shades(table, LEVELS, TINTS.length);
}
