// The title's buttons, OPTIONS and the pause box, made of the SDK's own controls:
// `uikit` is what the editor is drawn with, given this game's colours.
//
// The arrows or WASD, a pad, the mouse and a finger all work them. The controls are
// called where drawing is done, so main.ts calls these from `_draw` and does what they
// give back in its next `_update`.

import * as uikit from '@dithrkit/sdk/uikit';
import { onTouch } from './controls';
import type { Grave } from './guide';
import { GOODS, wrap } from './hud';
import { player } from './player';
import { hasSave } from './save';
import {
    musicVolume,
    play,
    setMusicVolume,
    setSoundVolume,
    soundVolume,
    VOLUME_MOST,
} from './sound';
import {
    COL_AMBER,
    COL_DEEP_NAVY,
    COL_GREY_BLUE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_RED,
    COL_SLATE,
} from './sprites';

const SCREEN_W = 480;

/** A button of the title, and the space to the next. */
const TITLE_Y = 232;
const TITLE_W = 90;
const TITLE_GAP = 6;
/** How tall a control is, and taller for a finger. */
const CONTROL_H = 14;
const TOUCH_H = 18;
/** The width of a box, and of what stands before a setting in it. */
const BOX_W = 160;
const LABEL_W = 50;
/** How far in what does it stands on the page of the controls: on the keys, and on a pad. */
const KEYS_X = 86;
const PAD_X = 162;

/** The page of the ledger: its width, and how far in what each took and how its grave is stand. */
const LEDGER_W = 300;
const TOOK_X = 18;
const GRAVE_X = 196;
/** From one line of its last entry to the next, and from one of the three to the next. */
const ENTRY_LINE = 12;
const RISEN_LINE = 15;

/** What was chosen on the title. */
export type TitleChoice = 'continue' | 'new';
/** What was chosen in the pause box. */
export type PauseChoice = 'resume' | 'quit';

/** What the bell hammer does, which is not told of until it is found. */
const RING = 'Ring the bell';
/** What each control does, with its keys and its button on a pad. */
const KEYS = [
    ['Walk', 'Arrows, WASD', 'D-pad'],
    ['Swing, use', 'Z, Space', 'A'],
    [RING, 'X', 'B'],
    ['Pause', 'P', 'Start'],
    ['Music', 'M', ''],
];
const TOUCH = [
    ['Walk', 'Drag on the left'],
    ['Swing, use', 'Z at the right'],
    [RING, 'X at the right'],
    ['Pause', 'The bars at the top'],
];

/** The three that rose, as the ledger has them, and what it says of each grave. */
const RISEN = [
    'The Werewolf, in the Barrow',
    'Lord Mourne, in his manor',
    'The Banshee, in the tower',
];
const GRAVES: Record<Grave, string> = {
    open: 'still abroad',
    held: 'ready to bury',
    filled: 'at rest',
};

/** Whether the controls are tall, for a finger. */
let tall = false;
/** Whether OPTIONS is open on the title. */
let options = false;
/** Whether the pause box shows the controls or the ledger, and whether it asks before it quits. */
let showsKeys = false;
let showsLedger = false;
let quitting = false;
/** What the ledger says: how each grave is, and what is to be done next. */
let graves: Grave[] = [];
let nextLines: string[] = [];

/** Give the controls the game's colours, and its keys to walk with. */
export function initMenus(): void {
    uikit.setTheme({
        back: COL_NIGHT,
        panel: COL_NIGHT,
        raised: COL_DEEP_NAVY,
        over: COL_NAVY,
        held: COL_SLATE,
        text: COL_PALE,
        textDim: COL_GREY_BLUE,
        edgeStrong: COL_SLATE,
        focus: COL_AMBER,
        error: COL_RED,
        shadow: 0,
    });
    // Confirm and Back stay the kit's own: Z, Space, Enter or A, and X, Esc or B
    uikit.navInput({ up: 'up', down: 'down', left: 'left', right: 'right' });
}

/** Open the pause box at its first page, with what the ledger is to say. */
export function openPause(gravesAre: Grave[], next: string): void {
    graves = gravesAre;
    nextLines = wrap(next, LEDGER_W - 24);
    showsKeys = false;
    showsLedger = false;
    quitting = false;
}

/** What a pad's START chooses on the title: what is first there, or null while OPTIONS is open. */
export function startChoice(): TitleChoice | null {
    if (options) return null;
    return hasSave() ? 'continue' : 'new';
}

/** Draw the title's buttons. Gives what was chosen, or null. */
export function drawTitleMenu(): TitleChoice | null {
    let choice: TitleChoice | null = null;
    beginMenu();
    const count = hasSave() ? 3 : 2;
    let x = (SCREEN_W - count * TITLE_W - (count - 1) * TITLE_GAP) / 2;
    const place = (): DithrRect => {
        const rect = { x, y: TITLE_Y, w: TITLE_W, h: uikit.size.ctrl + 2 };
        x += TITLE_W + TITLE_GAP;
        return rect;
    };

    if (hasSave() && uikit.button('continue', place(), 'CONTINUE').pressed) choice = 'continue';
    if (uikit.button('new', place(), 'NEW GAME').pressed) choice = 'new';
    if (uikit.button('options', place(), 'OPTIONS').pressed) options = true;
    if (options) {
        const box = uikit.popup('opts', 'OPTIONS', BOX_W, boxH(3), (body) => {
            const row = rows(body);
            settings(row);
            if (uikit.button('done', row(), 'DONE').pressed) options = false;
        });
        if (box.closed) options = false;
    }
    endMenu();
    if (choice) options = false;
    return choice;
}

/** Draw the pause box. Gives what was chosen, or null. */
export function drawPauseMenu(): PauseChoice | null {
    let choice: PauseChoice | null = null;

    beginMenu();
    // main.ts dims the room and leaves the status strip as it is
    const shade = false;
    if (showsKeys) {
        const { closed } = uikit.popup('keys', 'CONTROLS', 210, 116, drawKeys, { shade });
        if (closed) closeKeys();
    } else if (showsLedger) {
        const high = ledgerH();
        const title = "THE KEEPER'S LEDGER";
        if (uikit.popup('book', title, LEDGER_W, high, drawLedger, { shade }).closed) closeLedger();
    } else {
        const draw = (body: DithrRect): void => {
            const row = rows(body);
            if (uikit.button('resume', row(), 'RESUME').pressed) choice = 'resume';
            if (uikit.button('ledger', row(), 'LEDGER').pressed) showsLedger = true;
            settings(row);
            if (uikit.button('controls', row(), 'CONTROLS').pressed) showsKeys = true;
            if (uikit.button('quit', row(), 'QUIT TO TITLE').pressed) quitting = true;
            if (tall) return;
            uikit.label(row(), 'Z choose   X back', { kind: 'dim', align: 'center' });
        };
        const high = boxH(tall ? 6 : 7);
        if (uikit.popup('pause', 'PAUSED', BOX_W, high, draw, { shade }).closed) choice = 'resume';
    }
    if (quitting) {
        const kept = hasSave()
            ? 'CONTINUE takes you back to where the night was last kept.'
            : 'This night has only begun, and is not kept.';
        const answers: uikit.Answer[] = ['STAY', { label: 'QUIT', kind: 'danger' }];
        const answer = uikit.ask('leave', `Quit to the title? ${kept}`, answers, { shade });
        if (answer !== null) quitting = false;
        if (answer === 1) choice = 'quit';
    }
    endMenu();
    return choice;
}

/**
 * Begin a menu's frame, with controls that a finger can hit on a touch screen. Their size
 * changes only while nothing is pressed, so that a press meets them as they were drawn.
 */
function beginMenu(): void {
    if (!mouse.btn(mouse.LEFT)) tall = onTouch();
    uikit.setSizes({ ctrl: tall ? TOUCH_H : CONTROL_H });
    uikit.begin({ nav: true });
}

/** End a menu's frame, with a sound when the focus moved. */
function endMenu(): void {
    uikit.end();
    if (uikit.focusMoved()) play('move');
}

/** How tall a box with some rows is. */
function boxH(count: number): number {
    const { ctrl, gap, inner } = uikit.size;
    return uikit.titleH() + 3 + count * ctrl + (count - 1) * gap + inner;
}

/** The rows of a box from its top, one for each call. */
function rows(body: DithrRect): () => DithrRect {
    let y = body.y + 2;
    return () => {
        const rect = { x: body.x, y, w: body.w, h: uikit.size.ctrl };
        y += rect.h + uikit.size.gap;
        return rect;
    };
}

/** The settings, a row each: how loud the sounds are, and the music. */
function settings(row: () => DithrRect): void {
    const pips = { min: 0, max: VOLUME_MOST, look: 'pips' as const };
    const forSound = uikit.formRow(row(), 'SOUND', LABEL_W);
    const sound = uikit.slider('sound', forSound, soundVolume(), pips);
    if (sound.changed) {
        setSoundVolume(sound.value);
        play('move');
    }

    // The music plays on behind the menu, so it is heard to change
    const forMusic = uikit.formRow(row(), 'MUSIC', LABEL_W);
    const music = uikit.slider('music', forMusic, musicVolume(), pips);
    if (music.changed) setMusicVolume(music.value);
}

/** The page of the controls: what each does, with its keys or where a finger goes. */
function drawKeys(body: DithrRect): void {
    const all = onTouch() ? TOUCH : KEYS;
    const lines = all.filter(([what]) => what !== RING || player.hasHammer);
    lines.forEach(([what, keys, button = ''], at) => {
        const y = body.y + 2 + at * uikit.size.line;
        uikit.print(what, body.x, y, COL_GREY_BLUE);
        uikit.print(keys, body.x + KEYS_X, y, COL_PALE);
        uikit.print(button, body.x + PAD_X, y, COL_PALE);
    });
    const foot = body.y + body.h - uikit.size.ctrl;
    if (uikit.button('back', { ...body, y: foot, h: uikit.size.ctrl }, 'BACK').pressed) closeKeys();
}

/** Go back from the controls to the pause box, to the button that opened them. */
function closeKeys(): void {
    showsKeys = false;
    uikit.setFocus('controls');
}

/** How tall the ledger is: its last entry may take a line or five. */
function ledgerH(): number {
    const { ctrl, inner } = uikit.size;
    const lines = RISEN.length * RISEN_LINE + 8 + nextLines.length * ENTRY_LINE;
    return uikit.titleH() + 5 + lines + 6 + ctrl + inner;
}

/** The keeper's ledger: the three that rose and how their graves are, and what is to be done next. */
function drawLedger(body: DithrRect): void {
    RISEN.forEach((risen, i) => {
        const y = body.y + 4 + i * RISEN_LINE;
        const rests = graves[i] === 'filled';
        gfx.spr(GOODS[i], body.x, y - 3);
        uikit.print(risen, body.x + TOOK_X, y, rests ? COL_GREY_BLUE : COL_PALE);
        const colour = graves[i] === 'held' ? COL_AMBER : COL_GREY_BLUE;
        uikit.print(GRAVES[graves[i]], body.x + GRAVE_X, y, colour);
    });
    const rule = body.y + 4 + RISEN.length * RISEN_LINE;
    gfx.line(body.x, rule, body.x + body.w - 1, rule, COL_SLATE);
    nextLines.forEach((line, i) => {
        uikit.print(line, body.x, rule + 8 + i * ENTRY_LINE, COL_PALE);
    });
    const foot = body.y + body.h - uikit.size.ctrl;
    if (uikit.button('back', { ...body, y: foot, h: uikit.size.ctrl }, 'BACK').pressed) {
        closeLedger();
    }
}

/** Go back from the ledger to the pause box, to the button that opened it. */
function closeLedger(): void {
    showsLedger = false;
    uikit.setFocus('ledger');
}
