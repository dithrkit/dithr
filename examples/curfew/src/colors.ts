// The palette, by ramps from dark to light, and the colors of the light
const ramp = (first: number): number[] => [0, 1, 2, 3, 4, 5].map((i) => first + i);
export const SKY = ramp(1);
export const STONE = ramp(7);
export const ROOF = ramp(25);
export const WATER = ramp(31);
export const FIRE = ramp(37);
export const PLASTER = ramp(55);

/** The light of the scene, in 20 levels: moonlight, light with hardly a color, and lamplight. */
export const setShades = (): Uint8Array => gfx.makeShades([0xb4c0f7, 0xd5cbc4, 0xffcd8a], 20, 1.75);
