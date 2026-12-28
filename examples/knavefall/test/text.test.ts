import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ACE } from '../src/cards';
import { de } from '../src/text/de';
import { en } from '../src/text/en';
import { es } from '../src/text/es';
import { fr } from '../src/text/fr';
import { pt } from '../src/text/pt';

/** The highest weapon. */
const WEAPON_MOST = 10;

for (const text of [en, fr, de, es, pt]) {
    test(`every monster and weapon has its sentences: ${text.language}`, () => {
        for (let value = 2; value <= ACE; value++) {
            const name = text.monster(value);
            const sentences = [
                text.diedLine(value),
                text.boughtOut(value),
                text.dayFell(value, 1),
                text.fellMost(value, 3),
            ];
            for (const sentence of sentences) {
                // It may begin with the name, in a capital
                assert.ok(sentence.toLowerCase().includes(name.toLowerCase()), sentence);
            }
        }
        const swaps = new Set<string>();
        for (let value = 2; value <= WEAPON_MOST; value++) {
            assert.ok(text.swap(value).toLowerCase().includes(text.weapon(value).toLowerCase()));
            swaps.add(text.swap(value));
        }
        assert.equal(swaps.size, WEAPON_MOST - 1);
    });
}
