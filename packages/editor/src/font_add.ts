// ─── More letters for a font ─────────────────────────────────────────────────
//
// The pop-up that adds letters past ASCII to a font: typed or pasted, those of
// an alphabet, or those in the game's code. They are in LETTERS then, in gray
// until they are drawn.

import { chosenFont, editFont } from './font_data.js';
import { drawStandIn } from './font_panes.js';
import { missingLetters } from './font_used.js';
import { lettersIn, pastAscii, textOf, withMore } from './fonts.js';
import { st } from './state.js';
import { askWith } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

const POP_W = 420;
const LABEL_W = 60;
const FIELD_ID = 'fontAdd:text';

/** The most that the field holds: of a pasted text it has the letters, each once. */
const TEXT_MAX = 8192;

/** A letter's place in the list of those to add, and its rows. */
const CELL_W = 20;
const CELL_H = 17;
const ROWS = 5;

/** The characters from one code to another. */
function range(from: number, to: number): string {
    return String.fromCodePoint(...Array.from({ length: to - from + 1 }, (_, at) => from + at));
}

/** An alphabet that a button adds. */
interface Alphabet {
    name: string;
    tip: string;
    chars: string;
}

const ALPHABETS: Alphabet[] = [
    {
        name: 'WEST',
        tip: 'French, German, Spanish and others of Western Europe',
        chars: `¡¿«»${range(0xc0, 0xd6)}${range(0xd8, 0xf6)}${range(0xf8, 0xff)}ŒœŸ`,
    },
    {
        name: 'EAST',
        tip: 'Polish, Czech, Hungarian, Turkish, Romanian and others',
        // Those they share with the West, and the rest without the ones that are two letters in
        // one, or not used any more
        chars: `ÁÂÄÇÉÍÎÓÔÕÖÚÛÜÝáâäçéíîóôõöúûüý${range(0x100, 0x131)}${range(0x134, 0x137)}${range(0x139, 0x13e)}${range(0x141, 0x148)}${range(0x14a, 0x17e)}ȘșȚț`,
    },
    {
        name: 'GREEK',
        tip: 'With its accents',
        chars: `Ά${range(0x388, 0x38a)}Ό${range(0x38e, 0x3a1)}${range(0x3a3, 0x3ce)}`,
    },
    {
        name: 'CYRILLIC',
        tip: 'Russian, Ukrainian, Bulgarian, Serbian',
        chars: `${range(0x400, 0x45f)}Ґґ`,
    },
    {
        name: 'KANA',
        tip: 'Hiragana and katakana',
        chars: `、。「」${range(0x3041, 0x3094)}${range(0x30a1, 0x30f6)}・ー`,
    },
];

interface Adding {
    /** What is typed, and the letters in it, in the order of their codes. */
    text: string;
    letters: string[];
    /** The field is still to get the keys. */
    fresh: boolean;
}
let adding: Adding | null = null;

/** What the pop-up has, for a test. */
export function shownAdd(): Readonly<Adding> | null {
    return adding;
}

/** Open the pop-up. */
export function askAdd(): void {
    adding = { text: '', letters: [], fresh: true };
    askWith(drawAdding, () => {
        adding = null;
    });
}

/** Draw the letters that are to be added, as many as there is room for. */
function drawNew(rect: DithrRect, chars: string[]): void {
    const cols = Math.floor((rect.w - 6) / CELL_W);
    const most = cols * ROWS;
    // The last three places are for how many more there are
    const shown = chars.length > most ? chars.slice(0, most - 3) : chars;
    const cell = (at: number, w: number): DithrRect => ({
        x: rect.x + 3 + (at % cols) * CELL_W,
        y: rect.y + 2 + Math.floor(at / cols) * CELL_H,
        w,
        h: CELL_H,
    });

    kit.fill(rect, kit.theme.back);
    shown.forEach((char, at) => drawStandIn(cell(at, CELL_W), char, kit.theme.text));
    if (shown.length < chars.length) {
        const more = `+${chars.length - shown.length}`;
        kit.label(cell(shown.length, 3 * CELL_W), more, { kind: 'dim' });
    }
}

/** What ADD does, in a line under the letters; `most` is how many a font can have. */
function noteOf(given: number, fresh: number, most: number): string {
    if (given === 0) return 'They are gray in LETTERS until you draw them';
    const already = given > fresh ? `, ${given - fresh} that it has` : '';
    return fresh > most ? `${fresh} new: there is room for ${most}` : `${fresh} new${already}`;
}

/** Draw the pop-up; true once it is answered. */
function drawAdding(): boolean {
    const ask = adding;
    const font = chosenFont();
    if (!ask || !font) return true;
    const high = kit.size.ctrl;
    const rowH = high + kit.size.gap;
    const has = new Set(pastAscii(font));
    const room = sys.limit('maxFontLetters') - has.size;
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('fontAdd:keys')) ask.fresh = true;
    let done = !ask.fresh && key.btnp(key.ENTER);
    let quit = false;
    let fresh: string[] = [];

    if (ask.fresh) {
        if (kit.focus() === FIELD_ID) ask.fresh = false;
        kit.setFocus(FIELD_ID, true);
    }
    const shownH = ROWS * CELL_H + 4;
    const inside = 2 + 3 * rowH + shownH + kit.size.line + kit.size.group + high;
    const res = kit.popup(
        'fontAdd',
        `ADD LETTERS TO ${font.name}`,
        POP_W,
        inside + kit.size.title + kit.size.inner + 1,
        (body) => {
            let top = body.y + 2;
            const row = (text: string): DithrRect => {
                const rect = kit.formRow({ ...body, y: top, h: high }, text, LABEL_W);
                top += rowH;
                return rect;
            };
            const field = kit.textField(FIELD_ID, row('Letters'), ask.text, {
                max: TEXT_MAX,
                hint: 'type them, or paste any text that has them',
                paste: (all) => textOf(lettersIn(all)),
                keepKeys: true,
            });
            let { text } = field;
            const add = (chars: readonly string[]): void => {
                text += textOf(chars.filter((char) => !text.includes(char)));
            };
            if (field.cancelled) quit = true;
            const line = row('Alphabet');
            let { x } = line;
            for (const { name, tip, chars } of ALPHABETS) {
                const w = kit.buttonW(name);
                const opts = { name: `Add ${name}`, tip };
                if (kit.button(`fontAdd:${name}`, { ...line, x, w }, name, opts).pressed) {
                    add([...chars]);
                }
                x += w + 3;
            }
            const missing = missingLetters(font);
            const label = missing.length > 0 ? `THE ${missing.length} IT USES` : 'NONE MISSING';
            const game = { ...row('Your game'), w: kit.buttonW(label) };
            const uses = kit.button('fontAdd:game', game, label, {
                name: 'Add what your game uses',
                tip: 'The letters in the texts of your code that the font lacks',
                disabled: missing.length === 0,
            });
            if (uses.pressed) add(missing);
            if (text !== ask.text) {
                ask.text = text;
                ask.letters = lettersIn(text);
            }
            fresh = ask.letters.filter((char) => !has.has(char));
            drawNew({ ...body, y: top, h: shownH }, fresh);
            top += shownH + 1;
            const note = noteOf(ask.letters.length, fresh.length, room);
            kit.label({ ...body, y: top, h: kit.size.line }, note, { kind: 'dim' });
            const foot = kit.popupFoot('fontAdd', body, 'ADD', {
                disabled: fresh.length === 0 || fresh.length > room,
            });
            done ||= foot.done;
            quit ||= foot.quit;
        },
    );
    if (res.closed || quit) return true;
    if (!done || fresh.length === 0 || fresh.length > room) return false;
    editFont((now) => withMore(now, fresh.join('')));
    [st.fontChar] = fresh;
    return true;
}
