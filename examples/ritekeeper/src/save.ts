// What is kept between runs: the best one, the settings, and the keys to walk with. Each is a name of
// the cart's own save. What can't be read, as from another version of the game, counts as not there.

/** How a run went. */
export interface Result {
    won: boolean;
    /** Seconds. */
    time: number;
    level: number;
    kills: number;
}

/** The loudest the sounds and the music can be set to. */
export const VOLUME_MOST = 6;

/** What the player can set. */
export const settings = {
    sound: VOLUME_MOST,
    music: VOLUME_MOST,
    /** Whether the picture shakes, and whether numbers show what a hit did. */
    shake: true,
    numbers: true,
};

const KEY_BEST = 'best';
const KEY_SETTINGS = 'settings';
const KEY_KEYS = 'keys';

function readObject(name: string): Record<string, unknown> {
    try {
        const kept: unknown = JSON.parse(cart.load(name) ?? '{}');
        return typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

export function readSettings(): void {
    const { sound, music, shake, numbers } = readObject(KEY_SETTINGS);
    const volume = (kept: unknown): number =>
        Number.isInteger(kept) ? math.clamp(kept as number, 0, VOLUME_MOST) : VOLUME_MOST;
    settings.sound = volume(sound);
    settings.music = volume(music);
    settings.shake = shake !== false;
    settings.numbers = numbers !== false;
}

export function keepSettings(): void {
    cart.save(KEY_SETTINGS, JSON.stringify(settings));
}

/** The best run so far, or undefined before the first one. */
export function readBest(): Result | undefined {
    const { won, time, level, kills } = readObject(KEY_BEST);
    if (typeof time !== 'number' || typeof level !== 'number' || typeof kills !== 'number') {
        return undefined;
    }
    return { won: won === true, time, level, kills };
}

/** Keep a run if it is the best yet, and return whether it was. */
export function keepBest(run: Result): boolean {
    const best = readBest();
    if (best && !isBetter(run, best)) return false;
    cart.save(KEY_BEST, JSON.stringify(run));
    return true;
}

/** To shut the seal is best, and the sooner the better. Else it counts how long the keeper held out. */
function isBetter(run: Result, best: Result): boolean {
    if (run.won !== best.won) return run.won;
    return run.won ? run.time < best.time : run.time > best.time;
}

/** The key codes that the player chose, by the action each is for. */
export function readKeys(): Record<string, unknown> {
    return readObject(KEY_KEYS);
}

export function keepKeys(codes: Record<string, number>): void {
    cart.save(KEY_KEYS, JSON.stringify(codes));
}
