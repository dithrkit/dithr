// The title and what can be done from it, and the pause. The pages are written on the scroll that also
// ends a run, with the SDK's own controls (`uikit`) in ink. The arrows or WASD, a pad, the mouse and a
// finger all work them. They are called in `_draw`, and give back what was chosen.

import * as uikit from '@dithrkit/sdk/uikit';
import { shakeView, view } from './arena';
import { anyKey, changeKey, onTouch, ownKeyName, WAYS, type Way } from './controls';
import { outlined } from './effects';
import { beginKit, followMouse } from './follow';
import { centred } from './hud';
import { stepLang, text } from './lang';
import { largeLetters, noteLetters, pageLetters, plainLetters, riteLetters } from './letters';
import { drawScroll, SCROLL_H, SCROLL_W, write, writeLines } from './parchment';
import { run } from './run';
import { keepSettings, readBest, settings, VOLUME_MOST } from './save';
import {
    COL_BLACK,
    COL_NAME,
    COL_NAME_DARK,
    COL_CREAM,
    COL_EMBER,
    COL_INK,
    COL_PALE,
    COL_PAPER_DARK,
    COL_PAPER_EDGE,
    PAPERS,
} from './sheet';
import { play, setVolumes } from './sound';
import { choicesY, drawBurningSeal, drawLogo, drawMark } from './title';

/** How tall a control is, and taller for a finger. */
const CONTROL_H = 18;
const TOUCH_H = 20;
/** Where the first row of a page is, below its name. */
const ROWS_Y = 28;
/** How far in from the edges of the paper the rows are, and how wide a name before a control is at least. */
const MARGIN = 30;
const NAME_W = 58;
const WAY_W = 45;

/** The page that is open. On the title there can be none. */
type Page = 'pause' | 'settings' | 'keys' | 'leave';
let page: Page | undefined;
/** The page to go back to from the settings, and the frame in which the pause began. */
let from: Page | undefined;
let pausedAt = 0;
/** Seconds the scroll takes to open, and since it began to. */
const OPENS = 0.2;
let openAt = 0;
/** The way whose key is being changed, and whether the last one pressed had another use. */
let asking: Way | undefined;
let refused = false;

/** Give the controls the colours of ink and paper. */
export function initMenus(): void {
    uikit.setTheme({
        back: COL_PAPER_DARK,
        panel: PAPERS[2],
        raised: COL_PAPER_DARK,
        over: PAPERS[3],
        held: COL_PAPER_EDGE,
        // Dark enough for small text on the paper and on a button: more than 4.5 to 1
        text: COL_BLACK,
        textDim: COL_INK,
        focus: COL_EMBER,
        ok: COL_EMBER,
        error: COL_EMBER,
        on: COL_EMBER,
        onText: COL_CREAM,
        shadow: COL_INK,
    });
}

/** Begin a frame of controls: larger ones for a finger. The caller calls `endControls` after them. */
export function beginControls(nav = true): void {
    // Not while one is pressed, which was drawn in the other size
    if (!mouse.btn(mouse.LEFT)) uikit.setSizes({ ctrl: onTouch() ? TOUCH_H : CONTROL_H, gap: 3 });
    riteLetters();
    beginKit(nav);
}

export function endControls(): void {
    uikit.end();
    plainLetters();
    if (uikit.focusMoved()) play('move');
}

/** A button that is heard. */
export function pressed(id: string, rect: DithrRect, label: string): boolean {
    const press = uikit.button(id, rect, label);
    followMouse(id, press.hover);
    if (press.pressed) play('choose');
    return press.pressed;
}

function open(next: Page | undefined, focus: string): void {
    if (!page) openAt = sys.time();
    page = next;
    asking = undefined;
    uikit.setFocus(focus);
}

/** Open the pause. */
export function openPause(): void {
    pausedAt = sys.frame();
    page = undefined;
    open('pause', 'resume');
    play('pause');
}

export function openTitle(): void {
    page = undefined;
    uikit.setFocus('play');
}

/** What can be chosen on the title. A web page has nothing to quit to. */
const CHOICES = ['play', 'settings', 'quit'] as const;
const CHOICE_W = 116;
/** From one to the next where they are below each other. */
const CHOICE_H = 26;

/** Draw the title and what can be chosen, or the page that is open. Gives whether to begin. */
export function drawTitle(clock: number): boolean {
    drawBurningSeal(clock);
    if (page) {
        drawPage();
        return false;
    }
    drawLogo(clock);

    const choices = CHOICES.filter((id) => id !== 'quit' || sys.platform() !== 'web');
    let chosen = '';
    beginControls();
    largeLetters();
    const { ctrl } = uikit.size;
    // Below each other in a window that is too narrow
    const inRow = choices.length * CHOICE_W <= view.w;
    choices.forEach((id, i) => {
        const name = text[id];
        const across = inRow ? (i - (choices.length - 1) / 2) * CHOICE_W : 0;
        const mid = math.flr(view.w / 2 + across);
        const y = choicesY() + (inRow ? 0 : i * CHOICE_H);
        const rect = { x: mid - CHOICE_W / 2 + 2, y: y - ctrl / 2, w: CHOICE_W - 4, h: ctrl };
        const press = uikit.control(id, rect, {}, name);
        if (press.pressed) chosen = id;
        followMouse(id, press.hover);
        const lit = uikit.focus() === id;
        const half = math.flr(gfx.textWidth(name) / 2);
        // In one light colour, to be read easily: 8 to 1 against the black, and 15 to 1 when lit
        outlined(name, mid - half, y - 11, lit ? COL_NAME : COL_NAME_DARK);
        if (lit) {
            drawMark(mid - half - 11, y + 7, clock);
            drawMark(mid + half + 11, y + 7, clock + 0.4);
        }
    });
    endControls();

    if (chosen === 'settings') {
        play('choose');
        from = undefined;
        open('settings', 'sound');
    }
    if (chosen === 'quit') sys.quit();
    return chosen === 'play';
}

/** Seconds that the first run says how to walk. */
const HOW_TO = 7;

/** Say how to play at the start of a run, until there was one. */
export function drawHowTo(): void {
    if (run.time > HOW_TO || readBest()) return;
    const how = onTouch() ? text.walkTouch : text.walkKeys;
    const lines = [how, text.byItself];
    const both = lines.join(' ');
    noteLetters();
    if (gfx.textWidth(both) < view.w - 8) centred(both, view.h - 22, COL_PALE);
    else lines.forEach((line, i) => centred(line, view.h - 34 + i * 12, COL_PALE));
    plainLetters();
}

/** Draw the pause. Gives what was chosen, or undefined. */
export function drawPause(): 'resume' | 'leave' | undefined {
    // The press that opened it doesn't close it
    if (page === 'pause' && sys.frame() !== pausedAt && input.btnp('pause')) return 'resume';
    return drawPage();
}

/** Draw the page that is open, on the scroll. */
function drawPage(): 'resume' | 'leave' | undefined {
    const opened = math.min(1, (sys.time() - openAt) / OPENS);
    const x = math.flr((view.w - SCROLL_W) / 2);
    const y = math.flr((view.h - SCROLL_H) / 2) + 10;
    const paper = drawScroll(x, y, opened);
    if (opened < 1) return undefined;

    // Before the controls, which then begin with the focus that it gives
    askKey();
    // While a key is asked for, none works the page
    beginControls(!asking);
    const { paused, settings: set, keys, leaveTitle } = text;
    const names = { pause: paused, settings: set, keys, leave: leaveTitle };
    largeLetters();
    write(names[page ?? 'pause'], paper.x + paper.w / 2, paper.y + 2);
    riteLetters();
    let result: 'resume' | 'leave' | undefined;
    const isBack = uikit.back();
    if (page === 'pause') result = pausePage(paper, isBack);
    else if (page === 'settings') settingsPage(paper, isBack);
    else if (page === 'keys') keysPage(paper, isBack);
    else if (page === 'leave') result = leavePage(paper, isBack);
    endControls();
    return result;
}

/** The rows of a page from its top, one for each call. */
function rowsOf(paper: DithrRect): () => DithrRect {
    let y = paper.y + ROWS_Y;
    return () => {
        const rect = { x: paper.x + MARGIN, y, w: paper.w - 2 * MARGIN, h: uikit.size.ctrl };
        y += rect.h + uikit.size.gap;
        return rect;
    };
}

/** The two halves of a row, or two parts of it when the left one has another width. */
function halves({ x, y, w, h }: DithrRect, leftW = math.flr((w - 6) / 2)): [DithrRect, DithrRect] {
    return [
        { x, y, w: leftW, h },
        { x: x + leftW + 6, y, w: w - leftW - 6, h },
    ];
}

/** The room for the names before controls: `least`, or more when one of them is longer. */
function nameRoom(least: number, names: string[]): number {
    return Math.max(least, ...names.map((name) => uikit.textW(name) + uikit.size.gap));
}

/** Write a sentence, which is easier to read in dithr's font. */
function explain(says: string, midX: number, y: number, width: number): void {
    pageLetters();
    writeLines(says, midX, y, width);
    riteLetters();
}

function pausePage(paper: DithrRect, isBack: boolean): 'resume' | undefined {
    const row = rowsOf(paper);
    row();
    const resumes = pressed('resume', row(), text.resume);
    if (pressed('settings', row(), text.settings)) {
        from = 'pause';
        open('settings', 'sound');
    }
    if (pressed('leave', row(), text.menu)) open('leave', 'stay');
    return resumes || isBack ? 'resume' : undefined;
}

function leavePage(paper: DithrRect, isBack: boolean): 'leave' | undefined {
    explain(text.leaveSays, paper.x + paper.w / 2, paper.y + ROWS_Y + 8, paper.w - 2 * MARGIN);
    const row = rowsOf(paper);
    for (let i = 0; i < 3; i++) row();
    const [stay, leave] = halves(row());
    if (pressed('stay', stay, text.stay) || isBack) open('pause', 'leave');
    return pressed('go', leave, text.leave) ? 'leave' : undefined;
}

function settingsPage(paper: DithrRect, isBack: boolean): void {
    const row = rowsOf(paper);
    const nameW = nameRoom(NAME_W, [text.sounds, text.music]);
    for (const [id, name] of [
        ['sound', text.sounds],
        ['music', text.music],
    ] as const) {
        const rect = uikit.formRow(row(), name, nameW);
        const pips = { min: 0, max: VOLUME_MOST, look: 'pips' as const };
        const volume = uikit.slider(id, rect, settings[id], pips);
        if (!volume.changed) continue;
        settings[id] = volume.value;
        setVolumes();
        keepSettings();
        play('move');
    }

    // The names of the checks at the right may go a bit past the rows
    const wide = { ...row(), w: paper.w - 2 * MARGIN + 9 };
    const half = math.flr((wide.w - 15) / 2);
    const [shakes, numbers] = halves(wide, half);
    const shake = uikit.check('shake', shakes, text.shaking, settings.shake);
    const number = uikit.check('numbers', numbers, text.numbers, settings.numbers);
    if (shake.changed || number.changed) {
        settings.shake = shake.value;
        settings.numbers = number.value;
        if (shake.changed) shakeView(3);
        keepSettings();
        play('choose');
    }

    // A web page has its own button for the full screen, and a finger needs no keys
    const isWeb = sys.platform() === 'web';
    const next = { ...row(), w: wide.w };
    const keysW = isWeb ? half : math.min(half, wide.w - 6 - uikit.checkW(text.fullScreen));
    const [left, right] = halves(next, keysW);
    if (!onTouch() && pressed('keys', left, text.keys)) open('keys', 'up');
    if (!isWeb) {
        const at = onTouch() ? next : right;
        const full = uikit.check('full', at, text.fullScreen, sys.fullscreen());
        if (full.changed) {
            sys.setFullscreen(full.value);
            play('choose');
        }
    }

    const [lang, back] = halves(row());
    // Each language says its own name, for whoever can't read the others
    if (pressed('lang', lang, text.language)) stepLang(1);
    if (pressed('back', back, text.back) || isBack) open(from, 'settings');
}

function keysPage(paper: DithrRect, isBack: boolean): void {
    const mid = paper.x + paper.w / 2;
    const row = rowsOf(paper);
    const [up, down] = halves(row());
    const [left, right] = halves(row());
    const rects = { up, down, left, right };
    const nameW = nameRoom(WAY_W, Object.values(text.ways));
    WAYS.forEach((way) => {
        const rect = uikit.formRow(rects[way], text.ways[way], nameW);
        const label = asking === way ? '...' : ownKeyName(way);
        if (pressed(way, rect, label)) {
            asking = way;
            refused = false;
        }
    });
    const lines = asking ? (refused ? text.keyTaken : text.askKey) : text.alwaysWork;
    explain(lines, mid, paper.y + ROWS_Y + 2 * (uikit.size.ctrl + uikit.size.gap) + 10, 190);

    const foot = rowsOf(paper);
    for (let i = 0; i < 4; i++) foot();
    if (pressed('back', foot(), text.back) || isBack) open('settings', 'keys');
}

/** Take the key that is pressed for the way that waits for one. */
function askKey(): void {
    if (!asking) return;
    if (key.btnp(key.ESCAPE)) {
        stopAsking(asking);
        return;
    }
    const code = anyKey();
    if (code === 'taken') {
        refused = true;
        play('pause');
    } else if (code !== undefined) {
        changeKey(asking, code);
        stopAsking(asking);
        play('choose');
    }
}

/** Ask no more for the key of a way. The focus stays on it: the kit would begin at the first control. */
function stopAsking(way: Way): void {
    asking = undefined;
    uikit.setFocus(way);
}
