// The game kept between plays, in four of the cart's 64 names, with the best time in a
// fifth, whether the music is off in a sixth, and how loud the sounds and the music are in
// two more. The game is written each time the apprentice comes into a room, so CONTINUE
// starts at the door of the last one.

export interface Saved {
    /** Where the apprentice stands: a map, and a pixel of it. */
    map: string;
    x: number;
    y: number;
    /** Flames of health left. */
    health: number;
    /** Whether it is the dead hour. */
    dead: boolean;
    /**
     * What is held, a bit for each: bit 0 is the spade, bits 1 to 3 the grave goods won,
     * bit 4 the bell hammer.
     */
    tools: number;
    /**
     * The world's flags, as things.ts writes them: the lost names found, the flames and
     * keys taken, the locks opened, the graves filled, the creatures that fell.
     */
    flags: string;
    /** Seconds on the clock. */
    clock: number;
}

const KEY_PLACE = 'stands';
/** Where the apprentice stood in a game kept when a tile was 8 pixels, not 12. */
const KEY_PLACE_BEFORE = 'place';
const GROWN = 1.5;
const KEY_TOOLS = 'tools';
const KEY_WORLD = 'world';
const KEY_CLOCK = 'clock';
const KEY_BEST = 'best';
const KEY_MUSIC = 'music';
/** How loud each is, after its name: `sound volume` and `music volume`. */
const KEY_VOLUME = ' volume';
/** Kept across games, as the best time is: whether the keeper has ever been freed. */
const KEY_KEEPER = 'keeper';

const HOURS = ['waking', 'dead'];

export function hasSave(): boolean {
    return cart.has(KEY_PLACE) || cart.has(KEY_PLACE_BEFORE);
}

export function writeSave(saved: Saved): void {
    const hour = HOURS[saved.dead ? 1 : 0];
    const place = [saved.map, math.flr(saved.x), math.flr(saved.y), saved.health, hour];
    cart.save(KEY_PLACE, place.join(' '));
    cart.delete(KEY_PLACE_BEFORE);
    cart.save(KEY_TOOLS, saved.tools.toString(16));
    cart.save(KEY_WORLD, saved.flags);
    cart.save(KEY_CLOCK, saved.clock.toFixed(1));
}

/** The game that was kept, or null when there is none that can be read. */
export function readSave(): Saved | null {
    const now = cart.load(KEY_PLACE);
    const grown = now === null || now === undefined ? GROWN : 1;
    const place = (now ?? cart.load(KEY_PLACE_BEFORE) ?? '').split(' ');
    const x = Number(place[1]) * grown;
    const y = Number(place[2]) * grown;
    const health = Number(place[3]);
    if (place.length !== 5 || place[0] === '' || isNaN(x) || isNaN(y) || isNaN(health)) {
        return null;
    }
    if (!HOURS.includes(place[4])) return null;

    return {
        map: place[0],
        x,
        y,
        health,
        dead: place[4] === HOURS[1],
        tools: parseInt(cart.load(KEY_TOOLS) ?? '0', 16) || 0,
        flags: cart.load(KEY_WORLD) ?? '0',
        clock: Number(cart.load(KEY_CLOCK) ?? '0') || 0,
    };
}

export function clearSave(): void {
    for (const key of [KEY_PLACE, KEY_PLACE_BEFORE, KEY_TOOLS, KEY_WORLD, KEY_CLOCK])
        cart.delete(key);
}

/** The best time the night has been ended in, in seconds, or 0 when it never has been. */
export function readBest(): number {
    return Number(cart.load(KEY_BEST) ?? '0') || 0;
}

/** Keep a time if it is the best yet. Returns whether it was. */
export function keepBest(seconds: number): boolean {
    const best = readBest();
    if (best > 0 && seconds >= best) return false;
    cart.save(KEY_BEST, seconds.toFixed(1));
    return true;
}

/** Whether the keeper has been freed in any game. */
export function readKeeperFound(): boolean {
    return cart.load(KEY_KEEPER) === 'found';
}

export function keepKeeperFound(): void {
    cart.save(KEY_KEEPER, 'found');
}

/** Whether the music plays: it does until it is turned off. */
export function readMusic(): boolean {
    return cart.load(KEY_MUSIC) !== 'off';
}

export function keepMusic(on: boolean): void {
    cart.save(KEY_MUSIC, on ? 'on' : 'off');
}

/** How loud the sounds or the music were left, from 0 to `most`, as they are until changed. */
export function readVolume(of: 'sound' | 'music', most: number): number {
    const kept = Number(cart.load(of + KEY_VOLUME) ?? most);
    return Number.isInteger(kept) ? math.clamp(kept, 0, most) : most;
}

export function keepVolume(of: 'sound' | 'music', level: number): void {
    cart.save(of + KEY_VOLUME, String(level));
}
