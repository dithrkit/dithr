// The game kept between plays, in four of the cart's 64 names. It is written each time
// the apprentice comes into a room, so CONTINUE starts at the door of the last one.

export interface Saved {
    /** Where the apprentice stands: a map, and a pixel of it. */
    map: string;
    x: number;
    y: number;
    /** The tools in hand, a bit for each: bit 0 is the spade. */
    tools: number;
    /** The lost names found, a bit for each. */
    names: number;
    /** Whether it is the dead hour. */
    dead: boolean;
    /** Seconds on the clock. */
    clock: number;
}

const KEY_PLACE = 'place';
const KEY_TOOLS = 'tools';
const KEY_WORLD = 'world';
const KEY_CLOCK = 'clock';

/** The bit of `world` that says it is the dead hour, above the bits of the names. */
const BIT_DEAD = 1 << 15;

export function hasSave(): boolean {
    return cart.has(KEY_PLACE);
}

export function writeSave(saved: Saved): void {
    cart.save(KEY_PLACE, `${saved.map} ${math.flr(saved.x)} ${math.flr(saved.y)}`);
    cart.save(KEY_TOOLS, saved.tools.toString(16));
    cart.save(KEY_WORLD, (saved.names | (saved.dead ? BIT_DEAD : 0)).toString(16));
    cart.save(KEY_CLOCK, saved.clock.toFixed(1));
}

/** The game that was kept, or null when there is none that can be read. */
export function readSave(): Saved | null {
    const place = (cart.load(KEY_PLACE) ?? '').split(' ');
    const x = Number(place[1]);
    const y = Number(place[2]);
    if (place.length !== 3 || place[0] === '' || isNaN(x) || isNaN(y)) return null;

    const worldBits = parseInt(cart.load(KEY_WORLD) ?? '0', 16) || 0;
    return {
        map: place[0],
        x,
        y,
        tools: parseInt(cart.load(KEY_TOOLS) ?? '0', 16) || 0,
        names: worldBits & (BIT_DEAD - 1),
        dead: (worldBits & BIT_DEAD) !== 0,
        clock: Number(cart.load(KEY_CLOCK) ?? '0') || 0,
    };
}

export function clearSave(): void {
    for (const key of [KEY_PLACE, KEY_TOOLS, KEY_WORLD, KEY_CLOCK]) cart.delete(key);
}
