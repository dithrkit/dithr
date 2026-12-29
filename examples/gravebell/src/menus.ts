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
import { stepLang, text } from './lang';
import { player } from './player';
import { hasSave } from './save';
import { onStage, stage } from './screen';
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

/** A button of the title, and the space to the next. Upright they stand one under the other. */
const TITLE_W = 90;
const TITLE_W_UPRIGHT = 130;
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

/**
 * The page of the ledger: its width, and how far in what each took and how its grave is stand.
 * Upright, how the grave is stands under what took it.
 */
const LEDGER_W = 300;
const PAGE_BESIDE = 12;
const TOOK_X = 18;
const GRAVE_X = 196;
/** From one line of its last entry to the next, and from one of the three to the next. */
const ENTRY_LINE = 12;
const RISEN_LINE = 15;
const RISEN_LINE_UPRIGHT = 27;

/** What was chosen on the title. */
export type TitleChoice = 'continue' | 'new';
/** What was chosen in the pause box. */
export type PauseChoice = 'resume' | 'quit';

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
let nextSays = '';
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
    nextSays = next;
    showsKeys = false;
    showsLedger = false;
    quitting = false;
}

/** What a pad's START chooses on the title: what is first there, or null while OPTIONS is open. */
export function startChoice(): TitleChoice | null {
    if (options) return null;
    return hasSave() ? 'continue' : 'new';
}

/** Where the title's buttons end, when the first is at `y`. */
export function menuFoot(y: number): number {
    const step = uikit.size.ctrl + 2 + TITLE_GAP;
    return y + (stage.upright ? titleButtons() : 1) * step - TITLE_GAP;
}

function titleButtons(): number {
    return hasSave() ? 3 : 2;
}

/** Draw the title's buttons, the first at `y`. Gives what was chosen, or null. */
export function drawTitleMenu(y: number): TitleChoice | null {
    let choice: TitleChoice | null = null;
    beginMenu();
    const count = stage.upright ? 1 : titleButtons();
    const w = stage.upright ? TITLE_W_UPRIGHT : TITLE_W;
    const h = uikit.size.ctrl + 2;
    const left = math.flr((stage.w - count * w - (count - 1) * TITLE_GAP) / 2);
    const rect = { x: stage.x + left, y: stage.y + y, w, h };
    const place = (): DithrRect => {
        const here = { ...rect };
        if (stage.upright) rect.y += h + TITLE_GAP;
        else rect.x += w + TITLE_GAP;
        return here;
    };

    if (hasSave() && uikit.button('continue', place(), text.continue).pressed) choice = 'continue';
    if (uikit.button('new', place(), text.newGame).pressed) choice = 'new';
    if (uikit.button('options', place(), text.options).pressed) options = true;
    if (options) {
        const box = uikit.popup('opts', text.options, BOX_W, boxH(4), (body) => {
            const row = rows(body);
            settings(row);
            // Each language says its own name, for whoever can't read the others
            if (uikit.button('lang', row(), text.language).pressed) stepLang(1);
            if (uikit.button('done', row(), text.done).pressed) options = false;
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
        const { closed } = uikit.popup('keys', text.controls, 210, 116, drawKeys, { shade });
        if (closed) closeKeys();
    } else if (showsLedger) {
        const wide = Math.min(LEDGER_W, stage.w - PAGE_BESIDE);
        nextLines = wrap(nextSays, wide - 24);
        const high = ledgerH();
        if (uikit.popup('book', text.keepersLedger, wide, high, drawLedger, { shade }).closed)
            closeLedger();
    } else {
        const draw = (body: DithrRect): void => {
            const row = rows(body);
            if (uikit.button('resume', row(), text.resume).pressed) choice = 'resume';
            if (uikit.button('ledger', row(), text.ledger).pressed) showsLedger = true;
            settings(row);
            if (uikit.button('controls', row(), text.controls).pressed) showsKeys = true;
            if (uikit.button('quit', row(), text.quitToTitle).pressed) quitting = true;
            if (tall) return;
            uikit.label(row(), text.menuKeys, { kind: 'dim', align: 'center' });
        };
        const high = boxH(tall ? 6 : 7);
        if (uikit.popup('pause', text.paused, BOX_W, high, draw, { shade }).closed)
            choice = 'resume';
    }
    if (quitting) {
        const question = hasSave() ? text.quitKept : text.quitLost;
        const answers: uikit.Answer[] = [text.stay, { label: text.quit, kind: 'danger' }];
        const answer = uikit.ask('leave', question, answers, { shade });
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
    // The kit has the whole screen to draw on
    gfx.camera(0, 0);
    gfx.clip();
    if (!mouse.btn(mouse.LEFT)) tall = onTouch();
    uikit.setSizes({ ctrl: tall ? TOUCH_H : CONTROL_H });
    uikit.begin({ nav: true });
}

/** End a menu's frame, with a sound when the focus moved. */
function endMenu(): void {
    uikit.end();
    onStage();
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
    const forSound = uikit.formRow(row(), text.sound, LABEL_W);
    const sound = uikit.slider('sound', forSound, soundVolume(), pips);
    if (sound.changed) {
        setSoundVolume(sound.value);
        play('move');
    }

    // The music plays on behind the menu, so it is heard to change
    const forMusic = uikit.formRow(row(), text.music, LABEL_W);
    const music = uikit.slider('music', forMusic, musicVolume(), pips);
    if (music.changed) setMusicVolume(music.value);
}

/** The page of the controls: what each does, with its keys or where a finger goes. */
function drawKeys(body: DithrRect): void {
    const { does, keys: named, fingers } = text;
    // What the bell hammer does is not told of until it is found
    const ring = player.hasHammer;
    const lines = onTouch()
        ? [
              [does.walk, fingers.walk],
              [does.swing, fingers.swing],
              ...(ring ? [[does.ring, fingers.ring]] : []),
              [does.pause, fingers.pause],
          ]
        : [
              [does.walk, named.walk, text.pad],
              [does.swing, named.swing, 'A'],
              ...(ring ? [[does.ring, 'X', 'B']] : []),
              [does.pause, 'P', 'Start'],
              ...(named.music ? [[does.music, named.music]] : []),
          ];
    lines.forEach(([what, keys, button = ''], at) => {
        const y = body.y + 2 + at * uikit.size.line;
        uikit.print(what, body.x, y, COL_GREY_BLUE);
        uikit.print(keys, body.x + KEYS_X, y, COL_PALE);
        uikit.print(button, body.x + PAD_X, y, COL_PALE);
    });
    const foot = body.y + body.h - uikit.size.ctrl;
    if (uikit.button('back', { ...body, y: foot, h: uikit.size.ctrl }, text.back).pressed)
        closeKeys();
}

/** Go back from the controls to the pause box, to the button that opened them. */
function closeKeys(): void {
    showsKeys = false;
    uikit.setFocus('controls');
}

/** From one of the three to the next. */
function risenLine(): number {
    return stage.upright ? RISEN_LINE_UPRIGHT : RISEN_LINE;
}

/** How tall the ledger is: its last entry may take a line or five. */
function ledgerH(): number {
    const { ctrl, inner } = uikit.size;
    const lines = text.risen.length * risenLine() + 8 + nextLines.length * ENTRY_LINE;
    return uikit.titleH() + 5 + lines + 6 + ctrl + inner;
}

/** The keeper's ledger: the three that rose and how their graves are, and what is to be done next. */
function drawLedger(body: DithrRect): void {
    text.risen.forEach((risen, i) => {
        const y = body.y + 4 + i * risenLine();
        const rests = graves[i] === 'filled';
        gfx.spr(GOODS[i], body.x, y - 3);
        uikit.print(risen, body.x + TOOK_X, y, rests ? COL_GREY_BLUE : COL_PALE);
        const colour = graves[i] === 'held' ? COL_AMBER : COL_GREY_BLUE;
        const [x, down] = stage.upright ? [TOOK_X, 11] : [GRAVE_X, 0];
        uikit.print(text.graves[graves[i]], body.x + x, y + down, colour);
    });
    const rule = body.y + 4 + text.risen.length * risenLine();
    gfx.line(body.x, rule, body.x + body.w - 1, rule, COL_SLATE);
    nextLines.forEach((line, i) => {
        uikit.print(line, body.x, rule + 8 + i * ENTRY_LINE, COL_PALE);
    });
    const foot = body.y + body.h - uikit.size.ctrl;
    if (uikit.button('back', { ...body, y: foot, h: uikit.size.ctrl }, text.back).pressed) {
        closeLedger();
    }
}

/** Go back from the ledger to the pause box, to the button that opened it. */
function closeLedger(): void {
    showsLedger = false;
    uikit.setFocus('ledger');
}
