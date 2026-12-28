// What is kept between dungeons: the settings, how it went so far, and the dungeon that is open. Each is
// a name of the cart's own save. What can't be read counts as not there.

export const VOLUME_MOST = 6;

export const settings = { sound: VOLUME_MOST, music: 4, shake: true };

export const record = {
    played: 0,
    won: 0,
    /** Won in a row, now. */
    streak: 0,
    /** The best score, if there is one. */
    best: undefined as number | undefined,
};

function readObject(name: string): Record<string, unknown> {
    try {
        const kept: unknown = JSON.parse(cart.load(name) ?? '{}');
        return typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

const whole = (kept: unknown, least: number, most: number, other: number): number =>
    Number.isInteger(kept) ? math.clamp(kept as number, least, most) : other;

export function readAll(): void {
    const { sound, music, shake } = readObject('settings');
    settings.sound = whole(sound, 0, VOLUME_MOST, settings.sound);
    settings.music = whole(music, 0, VOLUME_MOST, settings.music);
    settings.shake = shake !== false;
    const { played, won, streak, best } = readObject('record');
    record.played = whole(played, 0, 1e6, 0);
    record.won = whole(won, 0, record.played, 0);
    record.streak = whole(streak, 0, record.won, 0);
    record.best = Number.isInteger(best) ? (best as number) : undefined;
}

export function keepSettings(): void {
    cart.save('settings', JSON.stringify(settings));
}

/** Write down how a dungeon went. Gives back whether it is the best score so far. */
export function keepResult(won: boolean, score?: number): boolean {
    record.played++;
    if (won) record.won++;
    record.streak = won ? record.streak + 1 : 0;
    const isBest = score !== undefined && (record.best === undefined || score > record.best);
    if (isBest) record.best = score;
    cart.save('record', JSON.stringify(record));
    return isBest;
}

/**
 * The open dungeon is kept as its seed and what was done in it, a letter each. The rules lead from
 * there to the same place again.
 */
export function keepOpen(seed: number, done: string): void {
    cart.save('open', `${seed} ${done}`);
}

export function readOpen(): { seed: number; done: string } | undefined {
    const [, seed, done] = /^(\d+) (\w*)$/.exec(cart.load('open') ?? '') ?? [];
    return seed === undefined ? undefined : { seed: Number(seed), done };
}

export function dropOpen(): void {
    cart.delete('open');
}
