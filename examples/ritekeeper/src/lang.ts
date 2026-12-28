// The language the game is in: the one the player chose, or else the first of the system's that the
// game has. docs/localization.md explains it.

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
