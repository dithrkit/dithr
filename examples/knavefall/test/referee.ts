// The first rules of Scoundrel once more, written on their own from the rules sheet of 2011 and not
// from src/rules.ts, to check that both say the same. Throws at a move that isn't allowed.

import type { Action } from '../src/rules';

export function referee(cards: readonly number[], actions: readonly Action[]): number {
    const dungeon = cards.map((card) => ({ suit: 'csdh'[(card >> 4) - 1], value: card & 15 }));
    type Card = (typeof dungeon)[number];
    const table: (Card | null)[] = [null, null, null, null];
    const pile: Card[] = [];
    let life = 20;
    let blade: Card | null = null;
    let last: Card | null = null;
    let faced = 0;
    let potions = 0;
    let ran = false;
    let lastCard: Card | null = null;
    const fill = (): void => {
        for (let i = 0; i < 4; i++) if (!table[i] && dungeon.length) table[i] = dungeon.shift()!;
        faced = 0;
        potions = 0;
    };
    fill();
    for (const action of actions) {
        const full = table.every(Boolean);
        if (action.type === 'avoid') {
            if (!full || ran || faced) throw new Error('may not avoid');
            for (let i = 0; i < 4; i++) {
                dungeon.push(table[i]!);
                table[i] = null;
            }
            ran = true;
            fill();
            continue;
        }
        const card = table[action.place];
        if (!card) throw new Error('no card');
        table[action.place] = null;
        lastCard = card;
        faced++;
        if (card.suit === 'd') {
            if (blade) pile.push(blade);
            blade = card;
            last = null;
        } else if (card.suit === 'h') {
            if (potions++ === 0) life = Math.min(20, life + card.value);
        } else if (action.armed) {
            if (!blade || (last && card.value >= last.value)) throw new Error('blade too dull');
            life -= Math.max(0, card.value - blade.value);
            last = card;
        } else {
            life -= card.value;
        }
        if (card !== blade) pile.push(card);
        if (life <= 0) return -1;
        const stay = table.filter(Boolean).length;
        // Three of four are faced; with fewer than four at the start of a room, all of them
        if (faced === 3 && stay === 1 && dungeon.length + stay > 0) {
            ran = false;
            fill();
        }
    }
    if (dungeon.length || table.some(Boolean)) throw new Error('not through');
    if (new Set(pile).size + (blade ? 1 : 0) !== cards.length) throw new Error('cards lost');
    return life === 20 && lastCard?.suit === 'h' ? 20 + lastCard.value : life;
}
