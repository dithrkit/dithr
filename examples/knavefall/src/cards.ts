// The cards. A card is one number: its suit times 16, plus its value. So a deck is a list of numbers,
// which is quick to copy and to compare. 0 is no card.

export const CLUBS = 1;
export const SPADES = 2;
export const DIAMONDS = 3;
export const HEARTS = 4;

export const JACK = 11;
export const QUEEN = 12;
export const KING = 13;
export const ACE = 14;

/** The highest weapon and potion: the red court and the red aces are not in the dungeon. */
const RED_MOST = 10;

export const cardOf = (suit: number, value: number): number => suit * 16 + value;
export const suitOf = (card: number): number => card >> 4;
export const valueOf = (card: number): number => card & 15;

export const isMonster = (card: number): boolean => card > 0 && suitOf(card) <= SPADES;
export const isWeapon = (card: number): boolean => suitOf(card) === DIAMONDS;
export const isPotion = (card: number): boolean => suitOf(card) === HEARTS;

/** The dungeon's cards in order, with monsters up to a value. All of them is 44 cards. */
export function dungeonCards(most = ACE): number[] {
    const cards: number[] = [];
    for (let value = 2; value <= most; value++) {
        cards.push(cardOf(CLUBS, value), cardOf(SPADES, value));
    }
    for (let value = 2; value <= RED_MOST; value++) {
        cards.push(cardOf(DIAMONDS, value), cardOf(HEARTS, value));
    }
    return cards;
}

/**
 * Random numbers of the game's own, 0 to 1. `math.rnd` is for sparks and dust: if both took from the
 * same row of numbers, a spark more would deal other cards. (This is mulberry32.)
 */
export function numbersFrom(seed: number): () => number {
    let at = seed | 0;
    return () => {
        at = (at + 0x6d2b79f5) | 0;
        let mixed = Math.imul(at ^ (at >>> 15), 1 | at);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

/** The same things in another order. */
export function shuffled<T>(things: readonly T[], next: () => number): T[] {
    const mixed = [...things];
    for (let i = mixed.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
    }
    return mixed;
}
