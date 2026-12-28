// The language the game is in: the one the player chose, or else the first of the system's that the
// game has. docs/localization.md explains it. The maps have the names of their texts, which are
// looked up here.

import { onTouch } from './controls';
import { de } from './text/de';
import { en } from './text/en';
import { es } from './text/es';
import { fr } from './text/fr';
import { pt } from './text/pt';

const TEXTS = { en, fr, de, es, pt };
type Lang = keyof typeof TEXTS;
const LANGS = Object.keys(TEXTS) as Lang[];
const LANG_KEY = 'lang';

let current: Lang = 'en';
/** The texts of the language in use. Read it where a text is drawn, as the player can change it. */
export let text = en;

function use(lang: Lang): void {
    current = lang;
    text = TEXTS[lang];
}

export function startLang(): void {
    for (const tag of [cart.load(LANG_KEY) ?? '', ...sys.locales()]) {
        const lang = LANGS.find((name) => name === tag.split('-')[0]);
        if (lang) return use(lang);
    }
    use('en');
}

/** Go to the next language, or with -1 to the one before, and keep it for the next game. */
export function stepLang(by: number): void {
    use(LANGS[(LANGS.indexOf(current) + by + LANGS.length) % LANGS.length]);
    cart.save(LANG_KEY, current);
}

/** The key that swings the spade, for the middle of a sentence. On a touch screen it is a button. */
export function swingKey(): string {
    return onTouch() ? 'Z' : text.swingKey;
}

/** The same as a sign, where there is no room for a word. */
export function swingSign(): string {
    return onTouch() ? 'Z' : text.swingSign;
}

type Things = typeof en.things;

/** What a thing on a map says, or '' when it says nothing. `name` is what the map has for the text. */
export function thingSays(name: string): string {
    if (!(name in text.things)) return '';
    const says = text.things[name as keyof Things];
    return typeof says === 'string' ? says : says(swingKey());
}

/** The name on a plate under soft earth. */
export function plateSays(name: string): string {
    return name in text.plates ? text.plates[name as keyof typeof en.plates] : '';
}

/** What someone behind a shutter says, by where the night leads next. */
export function villagerSays(name: string, goal: 'barrow' | 'manor' | 'tower' | null): string {
    if (!(name in text.villagers)) return '';
    const says = text.villagers[name as keyof typeof en.villagers];
    return text.spoken(goal === 'manor' ? says.manor : goal === 'tower' ? says.tower : says.first);
}
