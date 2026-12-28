// The dungeon that is open: its seed, all that was done in it, and the state that this leads to.

import { dungeonCards, numbersFrom, shuffled } from './cards';
import { openDungeon, play, scoreOf, type Action, type Happening, type State } from './rules';
import { dropOpen, keepOpen, keepResult } from './save';

const SEED_MOST = 1e9;
/** What an action is in the save: a for avoid, then the four places bare and the four armed. */
const LETTERS = 'abcdefghi';

export const game = {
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

const letterOf = (action: Action): string =>
    action.type === 'avoid' ? 'a' : LETTERS[1 + action.place + (action.armed ? 4 : 0)];

function actionOf(letter: string): Action {
    const n = LETTERS.indexOf(letter) - 1;
    return n < 0 ? { type: 'avoid' } : { type: 'take', place: n % 4, armed: n >= 4 };
}

function begin(seed: number): void {
    game.seed = seed;
    game.state = openDungeon(shuffled(dungeonCards(), numbersFrom(seed)));
    game.before = [];
    game.done = '';
    game.showedNew = true;
    game.lastCard = 0;
}

function step(action: Action): Happening[] {
    const { state, happened } = play(game.state, action);
    if (!happened.length) return happened;
    game.before.push(game.state);
    if (action.type === 'take') game.lastCard = game.state.room[action.place];
    game.done += letterOf(action);
    game.state = state;
    game.showedNew = happened.some((one) => one.type === 'dealt' && one.places.length > 0);
    return happened;
}

export function startDungeon(): void {
    begin(math.rndInt(SEED_MOST));
    keepOpen(game.seed, game.done);
}

/** Open a dungeon from the save, and go to where it was left. */
export function goOn(seed: number, done: string): void {
    begin(seed);
    for (const letter of done) step(actionOf(letter));
}

/** Do something in the dungeon. Gives back what happened, which is nothing if it isn't allowed. */
export function act(action: Action): Happening[] {
    const happened = step(action);
    if (!happened.length) return happened;
    if (game.state.over) {
        const won = game.state.over === 'won';
        game.score = scoreOf(game.state);
        game.isBest = keepResult(won, game.score);
        dropOpen();
    } else {
        keepOpen(game.seed, game.done);
    }
    return happened;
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
    keepOpen(game.seed, game.done);
    return true;
}

/** Leave the dungeon for good. It counts as lost, but without a score. */
export function giveUp(): void {
    keepResult(false);
    dropOpen();
}
