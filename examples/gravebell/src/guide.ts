// What is to be done next, for whoever has lost the thread. The keeper's ledger, a page of the
// pause box, says it in words, and the villagers speak of the same place from behind their
// shutters. Nothing of this is kept: it is worked out from what is in hand and what is done.

import { text } from './lang';
import { player } from './player';
import { flagSet, graveFilled } from './things';

/** The three creatures, in the order of their graves. */
export const CREATURES = ['werewolf', 'vampire', 'banshee'];
/** The flag of the briar over the tower's door, which the lantern burns away. */
export const TOWER_BRIAR = 57;

/** Where the night leads next: to the first creature, in that order, whose grave is open. */
export type Goal = 'barrow' | 'manor' | 'tower';
const GOALS: Goal[] = ['barrow', 'manor', 'tower'];

/** One of the three graves: open, open with its grave good in hand, or filled. */
export type Grave = 'open' | 'held' | 'filled';

/** The state of each grave, in order. `goods` has a bit for each grave good that was won. */
export function gravesNow(goods: number): Grave[] {
    return CREATURES.map((creature, i) => {
        if (graveFilled(creature)) return 'filled';
        return (goods & (1 << i)) !== 0 ? 'held' : 'open';
    });
}

/** Where the night leads next, or null once all three graves are filled. */
export function goalNow(): Goal | null {
    return GOALS.find((_, i) => !graveFilled(CREATURES[i])) ?? null;
}

/** The ledger's last line: what is to be done next, and where. */
export function nextStep(goods: number): string {
    const { next } = text;
    if (!player.hasSpade) return next.spade;
    const held = gravesNow(goods).indexOf('held');
    if (held >= 0) return next.bury[held];

    switch (goalNow()) {
        case 'barrow':
            return player.hasHammer ? next.werewolf : next.hammer;
        case 'manor':
            return player.hasLantern ? next.mourne : next.mere;
        case 'tower':
            return flagSet(TOWER_BRIAR) ? next.banshee : next.briar;
        default:
            return next.done;
    }
}
