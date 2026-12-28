// Looks for a deck with a way out for each day, and prints the days that don't take their first one, for
// daily.ts. A day costs about 30 ms: npm run days -- 1 3650

import { daySeed, deckOf } from '../src/daily';
import { solveDeck } from './solver';

/** A quick look finds most ways, and a long one the rest. */
const WIDTHS = [30, 200];

const [first, last] = process.argv.slice(2).map(Number);
const others: string[] = [];
for (let day = first; day <= last; day++) {
    let deck = 0;
    while (!WIDTHS.some((width) => solveDeck(deckOf(daySeed(day, deck)), width))) deck++;
    if (deck) others.push(`${day}: ${deck}`);
}
console.log(others.join(', '));
