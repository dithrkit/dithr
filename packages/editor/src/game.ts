// ─── The GAME tab ────────────────────────────────────────────────────────────
//
// The game has a tab of its own: a bar with Play or Stop, Pause, Step, Restart,
// the game's scale, its frames a second and the time of a frame (a button that
// opens the panel's PERFORMANCE page, perf_page.ts), the cartridge's art (label_art.ts) and the
// game's own window, and under it the room the host draws the game in. The game is a separate program; the
// editor only reserves its room and frames the rectangle the host reports back.
// POP OUT moves the game into a window of its own, which the host keeps for
// every game after until DOCK, or closing that window, brings it back.
//
// The game stands still (dev.pause) for either of two reasons: PAUSE was
// pressed, or it has no room, on another tab or under the help or a question.
// The first lasts until RESUME; the second ends when the game is on screen
// again (settleGame). In its own window it is always on screen. Whenever the
// game starts or goes on on its tab it has the keyboard, and Esc takes it back.
//
// Play saves everything first, the code too, and then waits for the code to be
// built (build_wait.ts). A game that is playing plays on until then.
//
// The room shows one of five things (gameState): the game while it plays or is
// paused; a line and RUN while there is none; a line while the code is built;
// "Not started", the first error and SHOW PROBLEMS after an F5 that the build's
// errors stopped; and the error and RESTART when the game's code threw. The GAME
// tab's label carries a mark for playing, for paused and for the last two, which
// are failures.

import { st } from './state.js';
import { FIXED_BLACK, TAB_GAME } from './config.js';
import { buildDue } from './build_wait.js';
import { cartPageAsks, cartPageWaits, gameStartsNow, settleCartPage } from './cart_page.js';
import { saveAllCode } from './buffer.js';
import { fileExists, normalPath } from './fileio.js';
import { MOD_NAME, modKey, status, statusError } from './helpers.js';
import { tourOpen } from './help_tour.js';
import { drawFooterText } from './hint.js';
import { labelAsked, takeLabel } from './label_art.js';
import { fillRect, tabLayout } from './layout.js';
import type { Shell } from './layout.js';
import {
    consoleShown,
    performanceShown,
    showConsole,
    showPerformance,
    showProblems,
} from './panel.js';
import { perfBarText } from './perf_page.js';
import { buildErrors, goToPlace } from './problems.js';
import { placeOf } from './console_panel.js';
import { saveAssets } from './save.js';
import { tabAskOpen } from './tab_ask.js';
import * as kit from '../../sdk/uikit/index.js';

/** Scales the tab offers: 0 fits the tab, n shows n physical pixels per game pixel. */
export const GAME_SCALES = [0, 1, 2, 3, 4];

/** The scales as the bar names them. */
export const SCALE_NAMES = ['FIT', '1X', '2X', '3X', '4X'];

/** The bar's height: a row of buttons and the room around it. */
const BAR_H = 22;

/** The length of a dash of a paused game's frame, and of the gap after it. */
const DASH = 4;

/** The pictures of PLAY and of STOP. */
export const PLAY_ICON: kit.Icon = [
    [3, 2, 1],
    [3, 3, 3],
    [3, 4, 5],
    [3, 5, 7],
    [3, 6, 5],
    [3, 7, 3],
    [3, 8, 1],
];
export const STOP_ICON: kit.Icon = [2, 3, 4, 5, 6, 7, 8].map((row) => [3, row, 7]);

const PAUSE_ICON: kit.Icon = [2, 3, 4, 5, 6, 7, 8].flatMap((row): kit.Icon => [
    [3, row, 2],
    [7, row, 2],
]);

/** The picture of RESTART: an arrow round to its start. */
const RESTART_ICON: kit.Icon = [
    [4, 2, 4],
    [3, 3, 1],
    [8, 3, 1],
    [2, 4, 1],
    [9, 4, 1],
    [2, 5, 1],
    [9, 5, 1],
    [2, 6, 1],
    [7, 6, 4],
    [3, 7, 1],
    [8, 7, 2],
    [4, 8, 3],
    [9, 8, 1],
];

/** The marks the GAME tab's label carries: the game plays, is paused, or failed. */
export const PLAYING_MARK = PLAY_ICON;
export const PAUSED_MARK = PAUSE_ICON;
export const FAILED_MARK: kit.Icon = [4, 5, 6, 7].map((row) => [4, row, 4]);

/**
 * What the tab has to show: no game; none yet, as its code is being built; a
 * game playing; one standing still; an F5 that the build's errors stopped; a
 * game whose code threw.
 */
export type GameState = 'stopped' | 'building' | 'playing' | 'paused' | 'notStarted' | 'threw';

/** The last F5 found errors in the build and played nothing. */
let notStarted = false;

/** Play was asked for, and waits for the code it saved to be built. */
let waiting = false;

/** PAUSE was pressed: the game stands still on its own tab too. */
let paused = false;

/** The game is on its tab, in the frame being drawn, and was so in the one before. */
let onScreen = false;
let wasOnScreen = false;

/** The host has been asked for another game, or none, once this frame ends. */
let changing = false;

/** What the tab has to show now. */
export function gameState(): GameState {
    const stats = dev.gameStats();
    if (stats !== null) {
        if (stats.error !== null) return 'threw';
        // Off its tab it stands still whether or not PAUSE was pressed
        return paused || (st.activeTab !== TAB_GAME && dev.pause()) ? 'paused' : 'playing';
    }
    if (waiting) return 'building';
    // Once the build is whole again there is nothing left to say
    if (notStarted && buildErrors().length === 0) notStarted = false;
    return notStarted ? 'notStarted' : 'stopped';
}

/** `2 errors`, `1 error`. */
function errorCount(count: number): string {
    return `${count} error${count === 1 ? '' : 's'}`;
}

/** Whether the game was in a window of its own when the keys were last looked at. */
let wasOut = false;

/** Show the GAME tab, unless the game is in a window of its own. */
function showGame(): void {
    if (dev.popOut()) return;
    st.activeTab = TAB_GAME;
    mouse.show();
}

/** Show the game with nothing over it: it is not drawn under the help or the settings. */
function uncoverGame(): void {
    if (dev.popOut()) return;
    showGame();
    st.helpOverlay = false;
    st.settingsOpen = false;
}

/**
 * Save everything and play the project from its files, once its code is built.
 * Nothing is played when a code file could not be saved, which says so or asks
 * about it: the game would not be what the editor shows.
 */
export function play(): void {
    // The game reads cart.json: a text being typed on the settings' CART page is written first
    settleCartPage();
    const saved = saveAllCode() >= 0;

    // The game loads its assets from disk: write unsaved ones first. The host
    // also gives the game the editor's assets before its code runs, which
    // covers one waiting on a question about a change on disk.
    saveAssets();
    waiting = saved && buildDue();
    if (!saved) return;
    if (!waiting) {
        start();
        return;
    }
    notStarted = false;
    uncoverGame();
    // With no game on it, the tab says so itself
    if (dev.playing() || dev.popOut()) status('Building the code');
}

/** Whether STOP has something to stop: a game plays or stands still, or one waits for its build. */
export function gameRuns(): boolean {
    return dev.gameStats() !== null || gameState() === 'building';
}

/** Play the project as it is on disk, restarting a game already playing, and show it. */
function start(): void {
    const broken = buildErrors().length;

    waiting = false;
    paused = false;
    changing = true;
    // A build that failed left the code of the one before: that is not played
    // as if it were this one. The GAME tab says why, even with the game's
    // own window in use
    notStarted = broken > 0;
    if (notStarted) {
        dev.stop();
        st.activeTab = TAB_GAME;
        mouse.show();
        st.helpOverlay = false;
        st.settingsOpen = false;
        return;
    }
    gameStartsNow();
    dev.play();
    uncoverGame();
    status(dev.popOut() ? 'Playing in its own window' : 'Playing');
}

export function stop(): void {
    waiting = false;
    notStarted = false;
    changing = true;
    dev.stop();
    status('Stopped');
}

/**
 * PAUSE and RESUME: the game playing stands still, and one standing still goes
 * on, on its tab and with the keyboard.
 */
export function togglePause(): void {
    const state = gameState();

    if (state === 'playing') {
        paused = true;
        // The GAME tab says so itself
        if (st.activeTab !== TAB_GAME) status('Paused: F6 goes on, F7 runs one frame');
    } else if (state === 'paused') {
        paused = false;
        uncoverGame();
        dev.gameFocused(true);
        status(dev.popOut() ? 'The game goes on' : '');
    }
}

/** STEP: run one frame of a game standing still, which then is paused on its tab. */
export function stepGame(): void {
    if (gameState() !== 'paused') return;
    paused = true;
    uncoverGame();
    dev.pause(true);
    dev.step();
}

/**
 * Once all is drawn: the game stands still while it is paused or not on
 * screen, and going on because it is on screen again it has the keyboard. A
 * game about to be replaced or stopped is left as it is: it runs no frame more.
 */
export function settleGame(): void {
    if (dev.playing() && !changing) {
        dev.pause(paused || labelAsked() || !(onScreen || dev.popOut()));
        if (onScreen && !wasOnScreen && !paused) dev.gameFocused(true);
    }
    wasOnScreen = onScreen;
    onScreen = false;
    changing = false;
}

/** Show the game in a window of its own (true) or on its tab (false). */
export function setPopOut(out: boolean): void {
    if (dev.popOut(out) !== out) {
        statusError('The game window could not open: see the log');
        return;
    }
    if (!out) status('The game is on the GAME tab');
    else
        status(
            dev.playing()
                ? 'The game is in its own window'
                : 'The game will play in its own window',
        );
}

/** Keys for the game, from every tab, while the editor has the keyboard. */
export function updateGameKeys(): void {
    // What is asked on a tab goes with it, and what was typed or drawn there too: the game
    // comes to the front once it is answered
    // The CART page waits for what is to press a button of the game: a key is that, not a shortcut
    const bound = st.settingsOpen && cartPageWaits();
    // ... or asks, as a tab does
    const held =
        (!dev.popOut() && st.activeTab !== TAB_GAME && tabAskOpen()) ||
        (st.settingsOpen && cartPageAsks() && !bound);
    if (waiting && !buildDue() && !held && !bound) start();

    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    // Each with its second key: Mod+R plays and Mod+. stops. With Alt, Ctrl is
    // AltGr, which types
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    const chord = modKey() && !shift && !alt;
    const plays = (key.btnp(key.F5) && !shift) || (chord && key.btnp(key.R));
    if (held && !bound && (plays || key.btnp(key.F6) || key.btnp(key.F7))) {
        status('Close the pop-up first: the game would take its place');
        return;
    }
    if (!bound) {
        if (plays) play();
        else if (key.btnp(key.F5) || (chord && key.btnp(key.PERIOD))) stop();
        if (key.btnp(key.F6)) togglePause();
        // Held down it runs on slowly, at the pace of a key's repeats
        if (key.btnp(key.F7) || (key.btn(key.F7) && key.btnr(key.F7))) stepGame();
    }
    // A game that comes back from its own window is seen, and so is one that
    // has the keyboard
    const out = dev.popOut();
    if (dev.playing() && !out && (wasOut || dev.gameFocused())) showGame();
    wasOut = out;
}

/** The tab's layout: its `bar`, the `game`'s room and the `footer`. */
/** The GAME tab's rects: its `bar`, and the room for the `game`. */
export function gameShell(): Shell {
    return tabLayout('game', () => ({
        dir: 'col',
        children: [
            { id: 'bar', h: BAR_H },
            { id: 'game', grow: 1 },
        ],
    }));
}

/**
 * The game is not on screen: another tab shows, or something lies over its
 * tab. The host then draws no game, keeps the size of its screen, and gives
 * the editor the keyboard if the game had it; the game stands still
 * (settleGame). The scale is still told: the game's own window uses it.
 */
export function hideGame(): void {
    if (dev.playing()) dev.gameView(0, 0, 0, 0, st.gameScale);
}

/** Frame the game: in a whole line, or a dashed one while it is paused. */
function frameGame(view: DithrRect, col: number, dashed: boolean): void {
    const right = view.x + view.w;
    const foot = view.y + view.h;

    if (!dashed) {
        gfx.rect(view.x - 1, view.y - 1, right, foot, col);
        return;
    }
    for (let x = view.x - 1; x <= right; x += 2 * DASH) {
        const end = Math.min(x + DASH - 1, right);
        gfx.line(x, view.y - 1, end, view.y - 1, col);
        gfx.line(x, foot, end, foot, col);
    }
    for (let y = view.y - 1; y <= foot; y += 2 * DASH) {
        const end = Math.min(y + DASH - 1, foot);
        gfx.line(view.x - 1, y, view.x - 1, end, col);
        gfx.line(right, y, right, end, col);
    }
}

/** Lines of text centred in a rect, the first brighter. */
function drawLines(rect: DithrRect, lines: string[]): void {
    let y = rect.y + Math.floor((rect.h - lines.length * kit.size.line) / 2);
    lines.forEach((text, row) => {
        const line = { x: rect.x, y, w: rect.w, h: kit.size.line };
        kit.label(line, text, { align: 'center', kind: row === 0 ? 'plain' : 'dim' });
        y += kit.size.line;
    });
}

/** The error thrownPlace last looked through, and what it found. */
let placedError = '';
let placed: DevMessage | null = null;

/**
 * The place in the project that the stack of an error names first, if it
 * names one: the game's code is its bundle, so that is where it leads.
 */
function thrownPlace(error: string): DevMessage | null {
    // Looked for once an error: finding out whether a file is there reads it
    if (error !== placedError) {
        placedError = error;
        placed = findThrownPlace(error);
    }
    return placed;
}

/** Look through an error's stack for the first row that names a file of the project. */
function findThrownPlace(error: string): DevMessage | null {
    for (const row of error.split('\n').slice(1)) {
        const found = /([^\s()]+?):(\d+)(?::(\d+))?\)?\s*$/.exec(row);
        if (!found) continue;
        const file = normalPath(found[1]);
        if (!fileExists(file)) continue;
        return {
            source: 'game',
            level: 'error',
            text: error.split('\n')[0],
            file,
            line: Number(found[2]),
            col: found[3] ? Number(found[3]) : 1,
        };
    }
    return null;
}

/** What a failure shows in the game's room. */
interface Failure {
    /** What went wrong, in a line. */
    title: string;
    /** The error itself, and the message whose place it links to, if it has one. */
    text: string;
    place: DevMessage | null;
    /** The button that fixes it. */
    button: string;
    opts: kit.ButtonOpts;
    /** SHOW CONSOLE beside that, for an error with more to read there. */
    console?: boolean;
}

/**
 * Draw a failure in the middle of the game's room: its line, the error with
 * a link to its place, and its button. True when the button was pressed.
 */
function drawFailure(rect: DithrRect, fail: Failure, disabled: boolean): boolean {
    const tall = 2 * kit.size.line + kit.size.gap + kit.size.ctrl;
    const where = fail.place ? placeOf(fail.place) : '';
    const whereW = where ? kit.textW(where) + kit.charW() : 0;
    const text = kit.cutText(fail.text, rect.w - 2 * kit.size.inner - whereW);
    const buttonW = kit.buttonW(fail.button, fail.opts);
    const consoleW = fail.console ? kit.size.gap + kit.buttonW('SHOW CONSOLE') : 0;
    let y = rect.y + ((rect.h - tall) >> 1);
    let left = rect.x + ((rect.w - whereW - kit.textW(text)) >> 1);

    kit.label({ x: rect.x, y, w: rect.w, h: kit.size.line }, fail.title, {
        align: 'center',
        kind: 'error',
    });
    y += kit.size.line;
    if (fail.place) {
        const link = { x: left, y, w: whereW - kit.charW(), h: kit.size.line };
        const res = kit.control('gameErrorLink', link, {
            name: `Open ${fail.place.file}`,
            disabled,
        });
        kit.label(link, where, {
            kind: 'link',
            col: res.hover && !disabled ? kit.theme.text : kit.theme.textDim,
            cut: false,
        });
        if (res.pressed) goToPlace(fail.place);
        left += whereW;
    }
    kit.label({ x: left, y, w: kit.textW(text), h: kit.size.line }, text, { cut: false });
    if (text !== fail.text)
        kit.tipOver({ x: left, y, w: kit.textW(text), h: kit.size.line }, fail.text);
    y += kit.size.line + kit.size.gap;
    const row = rect.x + ((rect.w - buttonW - consoleW) >> 1);
    const box = { x: row, y, w: buttonW, h: kit.size.ctrl };
    if (fail.console) {
        const next = row + buttonW + kit.size.gap;
        const look = { x: next, y, w: consoleW - kit.size.gap, h: kit.size.ctrl };
        const opts = { tip: 'The whole error, and what the game said before it' };
        if (
            kit.button('gameShowConsole', look, 'SHOW CONSOLE', {
                ...opts,
                disabled: disabled || consoleShown(),
            }).pressed
        ) {
            showConsole();
        }
    }
    return kit.button('gameStateButton', box, fail.button, { ...fail.opts, disabled }).pressed;
}

/**
 * Draw the GAME tab. `covered` says that a screen or a question lies over
 * it: the host draws the game over everything of the editor's, so the game
 * is not shown then.
 */
export function drawGameTab(covered: boolean): void {
    const { bar, game, footer } = gameShell();
    const state = gameState();
    const stats = dev.gameStats();
    const playing = stats !== null;
    const building = state === 'building';
    const still = state === 'paused';
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    // Under the tour its controls are drawn as they are when they can be used
    const off = covered && !tourOpen();
    let out = dev.popOut();
    let left = bar.x + kit.size.inner;
    // The status bar: the game's state, and its keys after it
    let said = '';
    let saidCol = kit.theme.text;
    let keys = '';

    // ── The bar: Pause, Step, Restart, the scale, then the game's own window ──
    // RUN and STOP are on the top bar, on every tab
    kit.fill(bar, kit.theme.panel);

    // PAUSE is as wide as RESUME: the buttons after it stay where they are
    const pauseOpts: kit.ButtonOpts = still
        ? { on: true, icon: PLAY_ICON, key: 'F6', tip: 'Go on' }
        : { icon: PAUSE_ICON, key: 'F6', tip: 'Stop time; the picture stays' };
    const pauseRect = { x: left, y: top, w: kit.buttonW('RESUME', pauseOpts), h: kit.size.ctrl };
    const pause = kit.button('gamePause', pauseRect, still ? 'RESUME' : 'PAUSE', {
        ...pauseOpts,
        disabled: off || (state !== 'playing' && !still),
    });
    left += pauseRect.w + kit.size.gap;

    const stepOpts: kit.ButtonOpts = { key: 'F7', tip: 'One frame, while paused' };
    const stepRect = { x: left, y: top, w: kit.buttonW('STEP', stepOpts), h: kit.size.ctrl };
    const step = kit.button('gameStep', stepRect, 'STEP', {
        ...stepOpts,
        disabled: off || !still,
    });
    if (pause.pressed) togglePause();
    if (step.pressed) stepGame();
    left += stepRect.w + kit.size.gap;

    const againOpts: kit.ButtonOpts = {
        icon: RESTART_ICON,
        key: 'F5',
        key2: `${MOD_NAME}+R`,
        tip: 'Save, and play again from the start',
    };
    const againRect = { x: left, y: top, w: kit.buttonW('RESTART', againOpts), h: kit.size.ctrl };
    const again = kit.button('gameRestart', againRect, 'RESTART', {
        ...againOpts,
        disabled: off || !playing,
    });
    if (again.pressed) play();
    left += againRect.w + kit.size.group;

    const scaleText = { x: left, y: top, w: kit.textW('Scale'), h: kit.size.ctrl };
    kit.label(scaleText, 'Scale', { kind: 'dim' });
    left += scaleText.w + kit.size.gap;
    const scaleRect = { x: left, y: top, w: kit.choiceW(SCALE_NAMES), h: kit.size.ctrl };
    const scale = kit.choice(
        'gameScale',
        scaleRect,
        SCALE_NAMES,
        GAME_SCALES.indexOf(st.gameScale),
        {
            name: 'Scale',
            tip: "FIT is the largest whole scale that fits. The others are that many pixels for each of the game's.",
            disabled: off,
        },
    );
    if (scale.changed) st.gameScale = GAME_SCALES[scale.value];

    const popLabel = out ? 'DOCK' : 'POP OUT';
    const popW = kit.buttonW(popLabel);
    const popRect = { x: bar.x + bar.w - kit.size.inner - popW, y: top, w: popW, h: kit.size.ctrl };
    const pop = kit.button('gamePopOut', popRect, popLabel, {
        tip: out ? 'Bring the game back to this tab' : 'Show the game in a window of its own',
        disabled: off,
    });
    if (pop.pressed) {
        setPopOut(!out);
        // The rest of this frame shows where the game is now
        out = dev.popOut();
    }
    const labelW = kit.buttonW('SET LABEL');
    const labelRect = { x: popRect.x - kit.size.gap - labelW, y: top, w: labelW, h: kit.size.ctrl };
    const label = kit.button('gameLabel', labelRect, 'SET LABEL', {
        tip: 'Put this picture on the cartridge. PAUSE first to choose the frame',
        disabled: off || (state !== 'playing' && !still),
    });
    if (label.pressed) takeLabel();
    // The game's frames a second and the time a frame takes: a press reads the rest. It is as
    // wide as it gets, so that it stays where it is
    const fpsW = kit.buttonW(`000 fps \u00b7 00.0 ms`);
    const fpsRect = { x: labelRect.x - kit.size.group - fpsW, y: top, w: fpsW, h: kit.size.ctrl };
    const perf = kit.button('gamePerf', fpsRect, state === 'playing' ? perfBarText() : '- fps', {
        name: 'Performance',
        tip: 'Frames a second, and the time a frame takes while PERFORMANCE measures it. Click to open PERFORMANCE, or to shut it.',
        on: performanceShown(),
        disabled: off,
    });
    if (perf.pressed) {
        if (performanceShown()) st.panelOpen = false;
        else showPerformance();
    }

    // ── The game: the host draws it over its room, or in its own window ──
    fillRect(game, FIXED_BLACK);
    if (state === 'threw' && stats) {
        // Its code threw: the error is read here, in the editor's own text. The
        // game is not shown; it loads saved code again as a game playing does
        const error = stats.error ?? '';
        hideGame();
        if (
            drawFailure(
                game,
                {
                    title: 'The game stopped on an error',
                    text: error.split('\n')[0],
                    place: thrownPlace(error),
                    button: 'RESTART',
                    opts: { ...againOpts, showKey: true },
                    console: true,
                },
                off,
            )
        ) {
            play();
        }
        said = 'The game stopped on an error';
        saidCol = kit.theme.error;
        keys = 'F5: play again';
    } else if (playing && covered) {
        hideGame();
        if (st.helpOverlay && !out) drawLines(game, ['The game waits while the help is open']);
    } else if (playing) {
        // In its own window the room is kept for its return, and the scale applies there
        const view = dev.gameView(game.x, game.y, game.w, game.h, st.gameScale);
        onScreen = true;
        if (view && view.w > 0) {
            // Framed when it lies on the tab; white while it has the keyboard, dashed while paused.
            // The host draws it over the editor, tips too: they keep clear of it
            if (!out) {
                kit.tipAvoid({ x: view.x, y: view.y, w: view.w, h: view.h });
                const frame = dev.gameFocused() ? kit.theme.text : kit.theme.textOff;
                gfx.clip(game.x, game.y, game.w, game.h);
                frameGame(view, frame, still);
                gfx.clip();
            }
            // A scale that is not whole is shown
            if (Math.abs(view.zoom - Math.round(view.zoom)) > 0.001) {
                const pct = `${Math.round(view.zoom * 100)}%`;
                const pctRect = {
                    x: fpsRect.x - kit.size.group - kit.textW(pct),
                    y: top,
                    w: kit.textW(pct),
                    h: kit.size.ctrl,
                };
                kit.label(pctRect, pct, { kind: 'dim', cut: false });
            }
        }
        if (out) {
            drawLines(game, [
                'The game is in its own window',
                'It keeps playing while you work on other tabs',
                '',
                'Close that window, or DOCK,',
                'to bring it back here.',
            ]);
        }
        if (still) {
            said = `Paused at frame ${stats.frame}`;
            keys = 'F6: go on  F7: one frame  Shift+F5: stop';
        } else if (out) {
            said = 'Playing in its own window';
            keys = "Esc there: the game's own key  Shift+F5: stop";
        } else if (dev.gameFocused()) {
            said = 'Playing · the game has the keyboard';
            keys = 'Esc: give it back  Shift+F5: stop';
        } else {
            said = 'Playing';
            keys = `Click the game: give it the keys  ${MOD_NAME}+1 to ${TAB_GAME}: the other tabs`;
        }
    } else if (state === 'notStarted') {
        // The build's errors stopped the last F5: the first of them, and the way to the rest
        const broken = buildErrors();
        const first = broken[0];
        const title = `Not started: the build has ${errorCount(broken.length)}`;
        if (
            drawFailure(
                game,
                {
                    title,
                    text: first.text.split('\n')[0],
                    place: first.file ? first : null,
                    button: 'SHOW PROBLEMS',
                    opts: { tip: 'Open the panel on the list of them' },
                },
                off,
            )
        ) {
            showProblems();
        }
        said = title;
        keys = 'F8: the next problem';
        saidCol = kit.theme.error;
    } else if (building) {
        said = 'Building the code';
        drawLines(game, [said, 'The game plays once it is built.']);
    } else {
        // Nothing plays: the one thing to do here, and how the keys move
        // between the game and the editor once it does
        const start = kit.emptyState('gameStateButton', game, 'The game is not playing', {
            detail: out
                ? 'RUN, or F5, plays it in its own window, from any tab. Shift+F5 stops it.'
                : 'RUN, or F5, plays it, from any tab. It has the keys then: Esc, or a click on the editor, takes them back. Shift+F5 stops it.',
            button: 'RUN',
            icon: PLAY_ICON,
            key: 'F5',
            key2: `${MOD_NAME}+R`,
            showKey: true,
            disabled: off,
        });
        if (start.pressed) play();
        said = 'Not playing';
        keys = 'F5: play';
    }

    // ── The status bar ──
    drawFooterText(footer, said, { col: saidCol, idle: keys });
}
