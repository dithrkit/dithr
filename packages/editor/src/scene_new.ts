// ─── The sizes of a scene ────────────────────────────────────────────────────
//
// The pop-ups that ask for three sizes: of a new scene or part, with its name,
// and of the part chosen.

import { status } from './helpers.js';
import { TOOL_BLOCK, TOOL_FLAT, TOOL_PART } from './scene_blocks.js';
import {
    NEW_SCENE_SIZE,
    SCENE_NAME_MAX,
    SCENE_SIZE_MAX,
    newScene,
    newSceneName,
} from './scene_files.js';
import { clearSceneHistory, noteSize, sceneChanged, settleScene } from './scene_history.js';
import { NO_ROOM, freePartName, newPart } from './scene_parts.js';
import { partChosen, partsChanged } from './scene_view.js';
import { st } from './state.js';
import { askSure, askWith } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

/** The size of a new part until another is given. */
const NEW_PART_SIZE = [6, 4, 6];

const POP_W = 330;
const LABEL_W = 48;
const NAME_ID = 'sceneNew:name';

/** The steppers of a size, and the letters before them. */
const SIDES = [
    { id: 'w', letter: 'W', name: 'Cells to the right' },
    { id: 'h', letter: 'H', name: 'Cells up' },
    { id: 'd', letter: 'D', name: 'Cells to the front' },
];
const LETTER_W = 10;

interface Asking {
    title: string;
    go: string;
    /** The name, for a new one; null where none is asked for. */
    name: string | null;
    size: number[];
    note: string;
    /** What stopped the last try, or ''. */
    error: string;
    /** The first field has the keys to start with: they are given until it has them. */
    fresh: boolean;
    run: (name: string, size: number[]) => string;
}

let asking: Asking | null = null;
/** What is to be asked next, once this is answered. */
let after: (() => void) | null = null;

/** What the pop-up has, or null when it is not open. For tests. */
export function shownSizes(): { name: string | null; size: number[]; error: string } | null {
    return asking && { name: asking.name, size: asking.size, error: asking.error };
}

function ask(what: Omit<Asking, 'error' | 'fresh'>): void {
    asking = { ...what, error: '', fresh: true };
    askWith(drawAsking, () => {
        asking = null;
        const next = after;
        after = null;
        next?.();
    });
}

/** Ask for a new scene's name and size. */
export function askNewScene(): void {
    ask({
        title: 'NEW SCENE',
        go: 'CREATE',
        name: newSceneName(),
        size: [...NEW_SCENE_SIZE],
        note: 'It gets a file of its own in the project',
        run: newScene,
    });
}

/** Give the part chosen another size; says what stopped it, or ''. */
function resizePart(size: number[]): string {
    const part = partChosen();
    if (!part) return 'There is no part';
    const at = st.scenePart;
    const was = [part.w, part.h, part.d];
    const [w, h, d] = size;
    if (was.join() === size.join()) return '';
    settleScene();
    const lost = dev.resizeScenePart(at, w, h, d);
    if (lost < 0) return NO_ROOM;
    partsChanged();
    if (lost === 0) {
        noteSize(at, was, size);
        status(`${part.name} is ${size.join(' x ')} cells`);
        return '';
    }
    const blocks = lost === 1 ? 'A block is' : `${lost} blocks are`;
    after = () => {
        askSure(
            `${blocks} past the new edge of ${part.name}, and would be gone for good.`,
            () => {
                if (dev.resizeScenePart(at, w, h, d, true) !== 0) return;
                partsChanged();
                // The steps before it are of blocks that are no more
                clearSceneHistory();
                sceneChanged();
            },
            'CUT OFF',
        );
    };
    return '';
}

/** Ask for a new part's name and size. */
export function askNewPart(): void {
    ask({
        title: 'NEW PART',
        go: 'CREATE',
        name: freePartName('part_0'),
        size: [...NEW_PART_SIZE],
        note: 'It stands on the grid, in the middle of the view',
        run: (name, size) => {
            const why = newPart(name, size);
            // To be filled, unless it is to be moved first
            if (!why && ![TOOL_PART, TOOL_FLAT].includes(st.sceneTool)) st.sceneTool = TOOL_BLOCK;
            return why;
        },
    });
}

/** Ask for the size of the part chosen. */
export function askPartSize(): void {
    const part = partChosen();
    if (!part) return;
    ask({
        title: `SIZE OF ${part.name}`,
        go: 'APPLY',
        name: null,
        size: [part.w, part.h, part.d],
        note: 'It grows to the right, up and to the front',
        run: (_, size) => resizePart(size),
    });
}

/** Draw the pop-up; true once it is answered. */
function drawAsking(): boolean {
    const now = asking;
    if (!now) return true;
    const high = kit.size.ctrl;
    const rowH = high + kit.size.gap;
    const rows = now.name === null ? 1 : 2;
    const first = now.name === null ? 'sceneNew:w:value' : NAME_ID;
    // It opens, or it is back after a question that lay over it
    if (kit.appeared('sceneNew:keys')) now.fresh = true;
    let done = !now.fresh && key.btnp(key.ENTER);
    let quit = false;

    if (now.fresh) {
        if (kit.focus() === first) now.fresh = false;
        kit.setFocus(first, true);
    } else if (key.btnp(key.TAB)) {
        const ids = [
            ...(now.name === null ? [] : [NAME_ID]),
            ...SIDES.map(({ id }) => `sceneNew:${id}:value`),
        ];
        const back = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);
        const at = ids.indexOf(kit.focus() ?? '') + (back ? -1 : 1);
        kit.setFocus(ids[(at + ids.length) % ids.length], true);
    }
    const inside = 2 + rows * rowH + kit.size.line + 2 + high + 4;
    const res = kit.popup(
        'sceneNew',
        now.title,
        POP_W,
        inside + kit.size.title + kit.size.inner + 1,
        (body) => {
            let top = body.y + 2;
            const row = (text: string): DithrRect => {
                const rect = kit.formRow({ ...body, y: top, h: high }, text, LABEL_W);
                top += rowH;
                return rect;
            };
            if (now.name !== null) {
                const field = kit.textField(NAME_ID, row('Name'), now.name, {
                    max: SCENE_NAME_MAX,
                    hint: 'what your code finds it by',
                    invalid: now.error !== '',
                    keepKeys: true,
                });
                if (field.changed) now.error = '';
                now.name = field.text;
                if (field.cancelled) quit = true;
            }
            const line = row('Size');
            const wide = kit.stepperW(2);
            SIDES.forEach(({ id, letter, name }, at) => {
                const x = line.x + at * (LETTER_W + wide + kit.size.group);
                kit.label({ ...line, x, w: LETTER_W }, letter, { kind: 'dim' });
                const res = kit.stepper(
                    `sceneNew:${id}`,
                    { ...line, x: x + LETTER_W, w: wide },
                    now.size[at],
                    { min: 1, max: SCENE_SIZE_MAX[at], name },
                );
                if (res.changed) now.error = '';
                now.size[at] = res.value;
            });
            kit.label({ ...body, y: top, h: kit.size.line }, now.note, { kind: 'dim' });
            const foot = kit.popupFoot('sceneNew', body, now.go, { error: now.error });
            done ||= foot.done;
            quit ||= foot.quit;
        },
    );
    if (res.closed || quit) return true;
    if (!done) return false;
    now.error = now.run(now.name ?? '', [...now.size]);
    return now.error === '';
}
