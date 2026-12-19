// ─── What a tab asks ─────────────────────────────────────────────────────────
//
// The pop-ups of the panes: a name, a number, a map's name and size, and
// whether to delete or to clear something; and those that draw themselves, as
// the colour picker does. What is to be done with the answer comes with the
// question. One is open at a time, over the tab that asks; showing another tab
// drops it.

import { mapSizeMax } from './map_files.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** What is asked: for a name or a number, with a size or without, or before a delete. */
interface FormAsk {
    title: string;
    go: string;
    /** What the field is for, when it is not a name. */
    label?: string;
    /** It takes a number. */
    numeric?: boolean;
    name: string;
    /** The longest name, in characters. */
    max: number;
    /** A map's size in tiles, when that is asked for too. */
    size?: { w: number; h: number };
    /**
     * Whether the game starts on the map, when that is asked for too. The first
     * map is where it starts when no other is: that cannot be turned off there.
     */
    starts?: { on: boolean; first: boolean };
    /** A line under the fields, or ''. */
    note: string;
    /** What stopped the last try, or ''. */
    error: string;
    /** The field that the keys go to as the pop-up opens, until it has them. */
    start: boolean;
    run: (name: string, w: number, h: number, starts: boolean) => string;
}
type TabAsk =
    | { form: FormAsk }
    | { sure: string; go: string; run: () => void }
    | { draw: () => boolean; ended: () => void };

let open: TabAsk | null = null;

/** The tab that asks. */
let askedOn = -1;

function openAsk(ask: TabAsk): void {
    endAsk();
    open = ask;
    askedOn = st.activeTab;
    // The sprite canvas hides the pointer while it is over it
    mouse.show();
}

/** Close what is open, if anything is. */
function endAsk(): void {
    const ask = open;

    open = null;
    if (ask && 'ended' in ask) ask.ended();
}

/** The pop-up's width, and the label of its rows. */
const POP_W = 290;
const LABEL_W = 48;

/** The fields, in the order Tab goes through them: the controls that have the keys. */
const NAME_ID = 'tabAsk:name';
const WIDE_ID = 'tabAsk:w';
const TALL_ID = 'tabAsk:h';
const START_ID = 'tabAsk:start';

/** Whether the tab shown is asking something: the keys are the question's. */
export function tabAskOpen(): boolean {
    if (askedOn !== st.activeTab) endAsk();
    return open !== null;
}

/** What the pop-up's fields hold, and what is wrong with them; null when none is open. For tests. */
export function shownForm(): {
    name: string;
    w: number;
    h: number;
    error: string;
    starts?: boolean;
} | null {
    if (!open || !('form' in open)) return null;
    const { name, size, error, starts } = open.form;
    return { name, w: size?.w ?? 0, h: size?.h ?? 0, error, starts: starts?.on };
}

/**
 * A question of the editor's own comes first. What is asked about a map, a
 * layer or a sound is dropped, since the answer to that one may change them; a
 * number typed and a colour mixed are still there after it.
 */
export function dropTabAsk(): void {
    if (open && !('draw' in open) && !('form' in open && open.form.numeric)) endAsk();
}

/** Ask for a name; `run` does it and says what stopped it, or ''. */
export function askName(
    title: string,
    name: string,
    max: number,
    run: (name: string) => string,
): void {
    openAsk({
        form: { title, go: 'RENAME', name, max, note: '', error: '', start: true, run },
    });
}

/**
 * Ask for a number; `range` says which there are. `run` takes it and says what
 * stopped it, or ''. Enter with none typed closes the pop-up.
 */
export function askNumber(
    title: string,
    label: string,
    range: string,
    run: (value: number) => string,
): void {
    openAsk({
        form: {
            title,
            go: 'GO',
            label,
            numeric: true,
            name: '',
            max: 6,
            note: range,
            error: '',
            start: true,
            run: (text) => (text === '' ? '' : run(Number(text))),
        },
    });
}

/**
 * Open a pop-up that draws itself: `draw` is called for as long as it is open,
 * and gives true once it is answered. `ended` is called when it closes, that
 * way or another.
 */
export function askWith(draw: () => boolean, ended: () => void): void {
    openAsk({ draw, ended });
}

/** Ask for a map's name and size, and whether the game starts on it. */
export function askMap(form: Omit<FormAsk, 'error' | 'start'>): void {
    openAsk({ form: { ...form, error: '', start: true } });
}

/** Ask before something is deleted or cleared, as the button `go` says; `run` does it. */
export function askSure(text: string, run: () => void, go = 'DELETE'): void {
    openAsk({ sure: text, go, run });
}

/**
 * Answer the pop-up that is open with a name and a size, as typing them and Enter do; says what
 * stopped it, or ''. Tests call it too: their keys type no capitals.
 */
export function answerForm(name: string, w = 0, h = 0): string {
    if (!open || !('form' in open)) return 'Nothing is asked for';
    const { form } = open;
    form.name = name;
    if (form.size) form.size = { w, h };
    form.error = form.run(name, w, h, form.starts?.on === true);
    if (form.error === '') {
        open = null;
        kit.setFocus(null);
    }
    return form.error;
}

/** Give the keys to the next field, or the one before. */
function nextField(form: FormAsk, step: number): void {
    const ids = form.size ? [NAME_ID, `${WIDE_ID}:value`, `${TALL_ID}:value`] : [NAME_ID];
    const at = ids.indexOf(kit.focus() ?? '');
    kit.setFocus(ids[at < 0 ? 0 : (at + step + ids.length) % ids.length], true);
}

/** Draw the pop-up with its fields, and take its answer. */
function drawForm(form: FormAsk): void {
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('tabAsk:form')) form.start = true;
    const high = kit.size.ctrl;
    const rowH = high + kit.size.gap;
    const rows = 1 + (form.size ? 2 : 0) + (form.starts ? 1 : 0);
    const inside = 2 + rows * rowH + (form.note ? kit.size.line + 2 : 0) + high + 4;
    const enter = !kit.overlayOpen() || form.start ? false : key.btnp(key.ENTER);
    let done = enter;
    let quit = false;

    // The name has the keys first. A menu the pop-up was opened from may take
    // them as it shuts: they are given until a frame has ended with them
    if (form.start) {
        if (kit.focus() === NAME_ID) form.start = false;
        kit.setFocus(NAME_ID, true);
    } else if (key.btnp(key.TAB)) {
        nextField(form, key.btn(key.LSHIFT) || key.btn(key.RSHIFT) ? -1 : 1);
    }
    const res = kit.popup(
        'tabAsk',
        form.title,
        POP_W,
        inside + kit.size.title + kit.size.inner + 1,
        (body) => {
            let top = body.y + 2;
            const row = (text: string): DithrRect => {
                const rect = kit.formRow({ ...body, y: top, h: high }, text, LABEL_W);
                top += rowH;
                return rect;
            };
            const field = kit.textField(NAME_ID, row(form.label ?? 'Name'), form.name, {
                max: form.max,
                numeric: form.numeric,
                invalid: form.error !== '',
                keepKeys: true,
            });
            if (field.changed) form.error = '';
            form.name = field.text;
            if (field.cancelled) quit = true;
            if (form.size) {
                const { size } = form;
                const side = (id: string, text: string, value: number): number => {
                    const rect = row(text);
                    const box = { ...rect, w: kit.stepperW(4, 'tiles') };
                    const next = kit.stepper(id, box, value, {
                        min: 1,
                        max: mapSizeMax(),
                        unit: 'tiles',
                        name: text,
                    });
                    if (next.changed) form.error = '';
                    return next.value;
                };
                form.size = {
                    w: side(WIDE_ID, 'Width', size.w),
                    h: side(TALL_ID, 'Height', size.h),
                };
            }
            if (form.starts) {
                const { starts } = form;
                const rect = row('Start');
                const fixed = starts.on && starts.first;
                const next = kit.choice(START_ID, rect, ['ON', 'OFF'], starts.on ? 0 : 1, {
                    name: 'Start',
                    tip: fixed
                        ? 'The first map is the start until another one is'
                        : 'Whether the game starts on this map',
                    disabled: fixed,
                });
                const textX = rect.x + kit.choiceW(['ON', 'OFF']) + kit.size.pad;
                if (next.changed) form.error = '';
                starts.on = next.value === 0;
                kit.label(
                    { ...rect, x: textX, w: rect.x + rect.w - textX },
                    'the game starts on this map',
                    { kind: 'dim' },
                );
            }
            if (form.note) {
                kit.label({ ...body, y: top, h: kit.size.line }, form.note, { kind: 'dim' });
            }
            const foot = kit.popupFoot('tabAsk', body, form.go, { error: form.error });
            if (foot.quit) quit = true;
            if (foot.done) done = true;
        },
    );
    if (res.closed || quit) {
        open = null;
        kit.setFocus(null);
        return;
    }
    if (done) answerForm(form.name, form.size?.w, form.size?.h);
}

/** Draw the question that is open, over the tab, and take its answer. */
export function drawTabAsk(): void {
    const ask = open;

    if (!ask) return;
    if ('form' in ask) {
        drawForm(ask.form);
        return;
    }
    if ('draw' in ask) {
        if (!ask.draw()) return;
        endAsk();
        kit.setFocus(null);
        return;
    }
    const answer = kit.ask('tabSure', ask.sure, ['CANCEL', { label: ask.go, kind: 'danger' }]);
    if (answer === null) return;
    open = null;
    if (answer === 1) ask.run();
}
