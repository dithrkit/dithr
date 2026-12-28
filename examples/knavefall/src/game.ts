// The dungeon that is open: its seed, all that was done in it, and the state that this leads to.

import { isMonster, valueOf } from './cards';
import { dayOf, daySeed, deckOf } from './daily';
import { actionOf, letterOf } from './letters';
import { openDungeon, play, scoreOf, type Action, type Happening, type State } from './rules';
import { dropOpen, keepOpen, keepResult, readOpen, type Mode } from './save';

const SEED_MOST = 1e9;
const MONSTERS = 26;

export const game = {
    mode: 'classic' as Mode,
    /** The day of a daily dungeon. */
    day: 0,
    seed: 0,
    state: openDungeon([]),
    /** The states before, for undo, and the letters of what was done. */
    before: [] as State[],
    done: '',
    /** Whether the last thing done showed a new card. There is no way back past that. */
    showedNew: true,
    /** Set at the end. */
    score: 0,
    isBest: false,
    /** The card that was faced last. */
    lastCard: 0,
};

function begin(mode: Mode, number: number): void {
    game.mode = mode;
    game.day = mode === 'daily' ? number : 0;
    game.seed = mode === 'daily' ? daySeed(number) : number;
    game.state = openDungeon(deckOf(game.seed));
    game.before = [];
    game.done = '';
    game.showedNew = true;
    game.isBest = false;
    game.lastCard = 0;
}

/** Keep the dungeon as it is now. */
const keep = (): void =>
    keepOpen(game.mode, game.mode === 'daily' ? game.day : game.seed, game.done);

function step(action: Action): Happening[] {
    const { state, happened } = play(game.state, action);
    if (!happened.length) return happened;
    game.before.push(game.state);
    if (action.type === 'take') game.lastCard = game.state.room[action.place];
    game.done += letterOf(action);
    game.state = state;
    game.score = scoreOf(state);
    game.showedNew = happened.some((one) => one.type === 'dealt' && one.places.length > 0);
    return happened;
}

export function startDungeon(): void {
    begin('classic', math.rndInt(SEED_MOST));
    keep();
}

/** Open a dungeon again, by its seed or its day, and go to where it was left. */
export function goOn(mode: Mode, number: number, done: string): void {
    begin(mode, number);
    for (const letter of done) step(actionOf(letter));
}

export const today = (): number => dayOf(new Date());

/** What was done in today's dungeon, or nothing if it wasn't begun. */
export function doneToday(): string | undefined {
    const open = readOpen('daily');
    return open?.number === today() ? open.done : undefined;
}

/** How a daily dungeon stands: whether it is over, and its score. */
export function standOf(day: number, done: string): { over: State['over']; score: number } {
    let state = openDungeon(deckOf(daySeed(day)));
    for (const letter of done) state = play(state, actionOf(letter)).state;
    return { over: state.over, score: scoreOf(state) };
}

/** Today's dungeon: a new one, or the one that was left, or what came of it. */
export function openDaily(): void {
    goOn('daily', today(), doneToday() ?? '');
    keep();
}

/** Do something in the dungeon. Gives back what happened, which is nothing if it isn't allowed. */
export function act(action: Action): Happening[] {
    const happened = step(action);
    if (!happened.length) return happened;
    if (game.state.over) {
        const won = game.state.over === 'won';
        const fellTo = won ? undefined : valueOf(game.lastCard);
        const day = game.mode === 'daily' ? game.day : undefined;
        game.isBest = keepResult(game.mode, {
            won,
            score: game.score,
            slain: slain(),
            fellTo,
            day,
        });
    }
    // The end of a daily dungeon can be looked at for the rest of the day
    if (game.state.over && game.mode === 'classic') dropOpen('classic');
    else keep();
    return happened;
}

/** The monsters that were faced and lost. */
function slain(): number {
    const { deck, room, over } = game.state;
    const left = [...deck, ...room].filter(isMonster).length;
    return MONSTERS - left - (over === 'died' ? 1 : 0);
}

export const canUndo = (): boolean => game.before.length > 0 && !game.showedNew && !game.state.over;

/**
 * Take back the last card. All four cards of a room are seen from the start, so nothing is learned
 * this way. It stops where a new room was dealt.
 */
export function undo(): boolean {
    if (!canUndo()) return false;
    const before = game.before.pop();
    if (!before) return false;
    game.state = before;
    game.done = game.done.slice(0, -1);
    game.showedNew = !before.touched;
    keep();
    return true;
}

/** Leave the dungeon for good. It counts as lost, but without a score. */
export function giveUp(): void {
    keepResult(game.mode, { won: false, slain: slain() });
    dropOpen(game.mode);
}
