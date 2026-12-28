// ─── A new font ──────────────────────────────────────────────────────────────
//
// The pop-up that makes a font: its name, and what it starts from. That is
// nothing, or a copy of one of dithr's own fonts in one of its sizes, shown as
// it is.

import { UI_FONT } from './config.js';
import { makeFont } from './font_data.js';
import type { BuiltIn } from './font_data.js';
import { FONT_NAME_MAX } from './fonts.js';
import { st } from './state.js';
import { askWith } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

const POP_W = 380;
const LABEL_W = 48;
/** The room that shows the font, for two lines of the largest. */
const SHOWN_H = 48;
const NAME_ID = 'fontNew:name';

/** What a font starts from, and the sizes of each. */
const STARTS = ['NOTHING', 'MAVEE', 'MAVEE MONO'];
const FAMILIES: DithrFontFamily[] = ['mavee', 'mavee mono'];
const SIZES: DithrFontSize[][] = [
    ['sm', 'md', 'lg', 'xl'],
    ['xs', 'sm', 'md', 'lg', 'xl'],
];

interface Making {
    name: string;
    /** 0 for nothing, else one more than its place in FAMILIES. */
    start: number;
    size: DithrFontSize;
    /** What stopped the last try, or ''. */
    error: string;
    /** The name has the keys to start with: they are given until it has them. */
    fresh: boolean;
}

let making: Making | null = null;

/** The font that the new one is to be a copy of, or null. */
function sourceOf({ start, size }: Making): BuiltIn | null {
    return start === 0 ? null : { size, family: FAMILIES[start - 1] };
}

/** What the pop-up has, or null when it is not open. For tests. */
export function shownNewFont(): { name: string; from: BuiltIn | null; error: string } | null {
    return making && { name: making.name, from: sourceOf(making), error: making.error };
}

/** Open the pop-up. */
export function askNewFont(): void {
    making = { name: '', start: 0, size: 'md', error: '', fresh: true };
    askWith(drawMaking, () => {
        making = null;
    });
}

/** Show what the font starts from: the text of TRY IT, or that there is nothing yet. */
function drawShown(rect: DithrRect, from: BuiltIn | null): void {
    kit.fill(rect, kit.theme.back);
    if (!from) {
        const text = 'No letters yet, in 10 rows. You can change the height';
        kit.label(rect, text, { kind: 'dim', align: 'center' });
        return;
    }
    kit.clipPush(rect);
    gfx.font(from.size, from.family);
    const high = gfx.textHeight('A');
    const top = rect.y + Math.max(3, Math.floor((rect.h - 2 * high) / 2));
    // As the font will have it: with a box for a letter past ASCII
    dev.standIns(false);
    gfx.print(st.fontTry, rect.x + 5, top, kit.theme.text);
    dev.standIns(true);
    gfx.print('ABC abc 0123456789 !?&', rect.x + 5, top + high, kit.theme.text);
    gfx.font(UI_FONT);
    kit.clipPop();
}

/** Draw the pop-up; true once it is answered. */
function drawMaking(): boolean {
    const ask = making;
    if (!ask) return true;
    const high = kit.size.ctrl;
    const rowH = high + kit.size.gap;
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('fontNew:keys')) ask.fresh = true;
    let done = !ask.fresh && key.btnp(key.ENTER);
    let quit = false;

    if (ask.fresh) {
        if (kit.focus() === NAME_ID) ask.fresh = false;
        kit.setFocus(NAME_ID, true);
    }
    const inside = 2 + 3 * rowH + SHOWN_H + kit.size.group + high;
    const res = kit.popup(
        'fontNew',
        'NEW FONT',
        POP_W,
        inside + kit.size.title + kit.size.inner + 1,
        (body) => {
            let top = body.y + 2;
            const row = (text: string): DithrRect => {
                const rect = kit.formRow({ ...body, y: top, h: high }, text, LABEL_W);
                top += rowH;
                return rect;
            };
            const field = kit.textField(NAME_ID, row('Name'), ask.name, {
                max: FONT_NAME_MAX,
                hint: 'what your code calls it',
                invalid: ask.error !== '',
                keepKeys: true,
            });
            if (field.changed) ask.error = '';
            ask.name = field.text;
            if (field.cancelled) quit = true;

            const start = kit.choice('fontNew:start', row('From'), STARTS, ask.start, {
                name: 'What it starts from',
                tips: [
                    'You draw every letter',
                    'A copy of it: every letter has its own width',
                    'A copy of it: every letter is as wide as the others',
                ],
            });
            ask.start = start.value;
            const sizes = SIZES[Math.max(0, ask.start - 1)];
            if (!sizes.includes(ask.size)) [ask.size] = sizes;
            const names = sizes.map((size) => size.toUpperCase());
            const size = kit.choice('fontNew:size', row('Size'), names, sizes.indexOf(ask.size), {
                name: 'Size of the copy',
                tip: ask.start === 0 ? 'Of a copy. Height, in FONT, sets that of yours' : '',
                disabled: ask.start === 0,
            });
            ask.size = sizes[size.value];
            drawShown({ ...body, y: top, h: SHOWN_H }, sourceOf(ask));
            const foot = kit.popupFoot('fontNew', body, 'MAKE', { error: ask.error });
            done ||= foot.done;
            quit ||= foot.quit;
        },
    );
    if (res.closed || quit) return true;
    if (!done) return false;
    ask.error = makeFont(ask.name, sourceOf(ask));
    return ask.error === '';
}
