// How a run goes: its time, and what the keeper has won so far.

/** Seconds until all runes are lit, and the boss comes. */
export const RUN_TIME = 600;
/** What the first level costs in orbs. Each next one costs so much more, and more for each level there was. */
const FIRST_LEVEL = 16;
const NEXT_LEVEL = 6;
const EACH_LEVEL = 0.8;

/**
 * The run. `picks` is how many upgrades the player may still choose for new levels, and `gifts` how many
 * from chests.
 */
export const run = { time: 0, kills: 0, level: 1, orbs: 0, need: FIRST_LEVEL, picks: 0, gifts: 0 };

export function resetRun(): void {
    run.time = 0;
    run.kills = 0;
    run.level = 1;
    run.orbs = 0;
    run.need = FIRST_LEVEL;
    run.picks = 0;
    run.gifts = 0;
}

/** Count orbs towards the next level. */
export function takeOrbs(worth: number): void {
    run.orbs += worth;
    while (run.orbs >= run.need) {
        run.orbs -= run.need;
        run.need += NEXT_LEVEL + math.flr(run.level * EACH_LEVEL);
        run.level++;
        run.picks++;
    }
}

/** A time as minutes and seconds. */
export function clockText(seconds: number): string {
    const sec = math.flr(seconds);
    return `${math.flr(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
