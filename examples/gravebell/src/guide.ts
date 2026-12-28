// What is to be done next, for whoever has lost the thread. The keeper's ledger, a page of the
// pause box, says it in words, and the villagers speak of the same place from behind their
// shutters. Nothing of this is kept: it is worked out from what is in hand and what is done.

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

/** What to do with each grave good once it is in hand. */
const TO_BURY = [
    'You have the fang. It goes back to Aldous Fenn, in the grave on the left of the three. They are in the lower graveyard, just north of the hut.',
    'You have the signet ring. It goes back to Lord Mourne, in the middle grave of the three. They are in the lower graveyard, just north of the hut.',
    'You have the silver comb. It goes back to Isolde Vane, in the grave on the right of the three. They are in the lower graveyard, just north of the hut.',
];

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
    if (!player.hasSpade) return 'Your spade stands by the door of the hut. Take it before you go.';
    const held = gravesNow(goods).indexOf('held');
    if (held >= 0) return TO_BURY[held];

    switch (goalNow()) {
        case 'barrow':
            return player.hasHammer
                ? 'The Werewolf dens in the Barrow, at the west end of the village road, behind a great lock. The great key to it lies among the old kings.'
                : "The keeper's bell hammer lies with the old kings, in the Barrow. From the bell in the square, follow the road west to its end.";
        case 'manor':
            return player.hasLantern
                ? 'Lord Mourne waits in the hall of his manor, behind a great lock. He cannot abide a lit room, and you carry a flame.'
                : 'Lord Mourne is home in his manor, out on the mere to the east. The stones across stand dry only in the dead hour: ring the bell in the square to turn it.';
        case 'tower':
            return flagSet(TOWER_BRIAR)
                ? 'The Banshee sings at the top of the bell tower. Some of its stairs stand in the waking hour, and some in the dead hour. Its bells turn the one to the other.'
                : 'The Banshee sings in the bell tower, on the hill north of the square. Black briar has closed its door, and your lantern burns briar.';
        default:
            return 'All three graves are filled.';
    }
}
