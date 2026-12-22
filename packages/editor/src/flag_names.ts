// ─── The names of the flags ──────────────────────────────────────────────────
//
// The pop-up that names the sprites' 16 flags, in two columns. The names are
// in cart.json, with the project's other settings for its sprites. Tab and the
// arrow keys up and down go from name to name; Enter keeps them all, and Esc
// leaves them as they were.

import { FLAGS } from './flags.js';
import { setFlagNames } from './json_edit.js';
import { FLAG_NAME_MAX, files, flagNamesIn } from './project.js';
import { rewriteFile } from './save.js';
import { askWith } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

const POP_W = 600;
const COLS = 2;
const ROWS = FLAGS / COLS;
/** The box with a flag's number, and what is between the columns. */
const NUMBER_W = 22;
const COL_GAP = 16;

interface Naming {
    names: string[];
    /** The names as they were when it opened. */
    was: string[];
    /** What stopped the last try, or ''. */
    error: string;
    /** The first name has the keys to start with: they are given until it has them. */
    start: boolean;
}

let naming: Naming | null = null;

const fieldId = (flag: number): string => `flagNames:${flag}`;

/** How code asks for the flag whose name has the keys: the pop-up's note. */
function noteText(): string {
    const at = kit.focus();
    let flag = 0;
    for (let idx = 0; idx < FLAGS; idx++) if (at === fieldId(idx)) flag = idx;
    return `Code tests flag ${flag} by its number: gfx.fget(n, ${flag}), or map.flag(cx, cy, ${flag}) on a map`;
}

/** What the pop-up has, or null when it is not open. For tests. */
export function shownFlagNames(): { names: string[]; error: string; note: string } | null {
    return naming && { names: naming.names, error: naming.error, note: noteText() };
}

/** Open the pop-up. */
export function askFlagNames(): void {
    const names = Array.from({ length: FLAGS }, (_, flag) => files.flagNames[flag] ?? '');
    naming = { names, was: [...names], error: '', start: true };
    askWith(drawNaming, () => {
        naming = null;
    });
}

/** Put the names in cart.json: those changed here, over what it has now. */
function keepNames(ask: Naming): string {
    const typed = ask.names.map((name) => name.trim());
    if (typed.every((name, flag) => name === ask.was[flag])) return '';
    let next = typed;
    const edit = (text: string): string | null => {
        const now = flagNamesIn(text);
        next = typed.map((name, flag) => (name === ask.was[flag] ? (now[flag] ?? '') : name));
        return setFlagNames(text, next);
    };
    if (!rewriteFile('cart.json', edit)) return 'cart.json could not be written';
    files.flagNames = next;
    return '';
}

/** How far a key pressed this frame goes through the names. */
function keyStep(): number {
    if (key.btnp(key.TAB)) return key.btn(key.LSHIFT) || key.btn(key.RSHIFT) ? -1 : 1;
    if (key.btnr(key.UP)) return -1;
    if (key.btnr(key.DOWN)) return 1;
    return 0;
}

/** Draw the pop-up; true once it is answered. */
function drawNaming(): boolean {
    const ask = naming;
    if (!ask) return true;
    const high = kit.size.ctrl;
    const rowH = high + kit.size.gap;
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('flagNames:keys')) ask.start = true;
    let done = !ask.start && key.btnp(key.ENTER);
    let quit = false;

    if (ask.start) {
        if (kit.focus() === fieldId(0)) ask.start = false;
        kit.setFocus(fieldId(0), true);
    } else {
        const step = keyStep();
        if (step !== 0) {
            const at = ask.names.findIndex((_, flag) => kit.focus() === fieldId(flag));
            const next = at < 0 ? 0 : (at + step + FLAGS) % FLAGS;
            kit.setFocus(fieldId(next), true);
        }
    }

    const inside = 2 + ROWS * rowH + kit.size.line + 2 + high;
    const res = kit.popup(
        'flagNames',
        'FLAG NAMES',
        POP_W,
        inside + kit.size.title + kit.size.inner + 1,
        (body) => {
            const colW = Math.floor((body.w - COL_GAP) / COLS);
            for (let flag = 0; flag < FLAGS; flag++) {
                const left = body.x + Math.floor(flag / ROWS) * (colW + COL_GAP);
                const top = body.y + 2 + (flag % ROWS) * rowH;
                const box = { x: left, y: top, w: NUMBER_W, h: high };
                const room = {
                    ...box,
                    x: left + NUMBER_W + kit.size.gap,
                    w: colW - NUMBER_W - kit.size.gap,
                };
                const field = kit.textField(fieldId(flag), room, ask.names[flag], {
                    hint: 'no name',
                    max: FLAG_NAME_MAX,
                    keepKeys: true,
                });
                kit.fill(box, field.focused ? kit.theme.on : kit.theme.raised);
                kit.label(box, `${flag}`, {
                    align: 'center',
                    col: field.focused ? kit.theme.onText : kit.theme.text,
                });
                if (field.changed) ask.error = '';
                ask.names[flag] = field.text;
                if (field.cancelled) quit = true;
            }
            const note = { ...body, y: body.y + 2 + ROWS * rowH, h: kit.size.line };
            kit.label(note, noteText(), { kind: 'dim' });
            const foot = kit.popupFoot('flagNames', body, 'OK', { error: ask.error });
            done ||= foot.done;
            quit ||= foot.quit;
        },
    );
    if (res.closed || quit) return true;
    if (!done) return false;
    ask.error = keepNames(ask);
    return ask.error === '';
}
