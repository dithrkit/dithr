// What was done in a dungeon, a letter for each action. With the seed that is all a save needs, as the
// rules lead from there to the same place again.

import type { Action } from './rules';

/** a for avoid, then the four places bare and the four armed. */
const LETTERS = 'abcdefghi';

export const letterOf = (action: Action): string =>
    action.type === 'avoid' ? 'a' : LETTERS[1 + action.place + (action.armed ? 4 : 0)];

export function actionOf(letter: string): Action {
    const n = LETTERS.indexOf(letter) - 1;
    return n < 0 ? { type: 'avoid' } : { type: 'take', place: n % 4, armed: n >= 4 };
}
