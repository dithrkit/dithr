// ─── The GAME tab ────────────────────────────────────────────────────────────
//
// The game has a tab of its own: a bar with Play or Stop, Restart, the game's
// scale, its frames a second and the game's own window, and under it the room
// the host draws the game in. The game is a separate program; the editor only
// reserves its room and frames the rectangle the host reports back. On every
// other tab the game has no room and is not drawn, though it runs on. POP OUT
// moves the game into a window of its own, which the host keeps for every
// game after until DOCK, or closing that window, brings it back.
//
// The room shows one of four things (gameState): the game while it plays; a
// line and PLAY while it does not; "Not started", the first error and SHOW
// PROBLEMS after an F5 that the build's errors stopped; and the error and
// RESTART when the game's code threw. The GAME tab's label carries a mark for
// playing and for the last two, which are failures.

import { st } from './state.js';
import { FOOTBG, FOOTFG, TAB_GAME, UI_BLACK, textMid } from './config.js';
import { fileExists, normalPath } from './fileio.js';
import { MOD_NAME, modKey, status } from './helpers.js';
import { drawStatus } from './hint.js';
import { fillRect, tabLayout } from './layout.js';
import type { Shell } from './layout.js';
import { showProblems } from './panel.js';
import { buildErrors, goToPlace } from './problems.js';
import { placeOf } from './console_panel.js';
import { saveAssets } from './save.js';
import * as kit from './uikit/index.js';

/** Scales the tab offers: 0 fits the tab, n shows n physical pixels per game pixel. */
export const GAME_SCALES = [0, 1, 2, 3, 4];

/** The scales as the bar names them. */
export const SCALE_NAMES = ['FIT', '1X', '2X', '3X', '4X'];

/** The bar's height: a row of buttons and the room around it. */
const BAR_H = 22;

/** The pictures of PLAY and of STOP. */
const PLAY_ICON: kit.Icon = [
    [3, 2, 1],
    [3, 3, 3],
    [3, 4, 5],
    [3, 5, 7],
    [3, 6, 5],
    [3, 7, 3],
    [3, 8, 1],
];
const STOP_ICON: kit.Icon = [2, 3, 4, 5, 6, 7, 8].map((row) => [3, row, 7]);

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

/** The marks the GAME tab's label carries: while the game plays, and when it failed. */
export const PLAYING_MARK = PLAY_ICON;
export const FAILED_MARK: kit.Icon = [4, 5, 6, 7].map((row) => [4, row, 4]);

/**
 * What the tab has to show: no game; a game playing; an F5 that the build's
 * errors stopped; a game whose code threw.
 */
export type GameState = 'stopped' | 'playing' | 'notStarted' | 'threw';

/** The last F5 found errors in the build and played nothing. */
let notStarted = false;

/** What the tab has to show now. */
export function gameState(): GameState {
    const stats = dev.gameStats();
    if (stats !== null) return stats.error === null ? 'playing' : 'threw';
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

/** Play the project from its files, restarting a game already playing, and show it. */
export function play(): void {
    const broken = buildErrors().length;

    // The game loads its assets from disk: write unsaved ones first. The host
    // also gives the game the editor's assets before its code runs, which
    // covers one waiting on a question about a change on disk.
    saveAssets();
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
    dev.play();
    showGame();
    // Help and the settings close: the game is not drawn under them
    if (!dev.popOut()) {
        st.helpOverlay = false;
        st.settingsOpen = false;
    }
    status('Playing: Esc stops');
}

export function stop(): void {
    notStarted = false;
    dev.stop();
    status('Stopped');
}

/** Show the game in a window of its own (true) or on its tab (false). */
export function setPopOut(out: boolean): void {
    if (dev.popOut(out) !== out) {
        status('The game window could not open: see the log');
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
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    // Each with its second key: Mod+R plays and Mod+. stops. With Alt, Ctrl is
    // AltGr, which types
    const alt = key.btn(key.LALT) || key.btn(key.RALT);
    const chord = modKey() && !shift && !alt;
    if (key.btnp(key.F5)) {
        if (shift) stop();
        else play();
    } else if (chord && key.btnp(key.R)) play();
    else if (chord && key.btnp(key.PERIOD)) stop();
    // A game that comes back from its own window is seen, and so is one that
    // has the keyboard
    const out = dev.popOut();
    if (dev.playing() && !out && (wasOut || dev.gameFocused())) showGame();
    wasOut = out;
}

/** The tab's layout: its `bar`, the `game`'s room and the `footer`. */
function gameShell(): Shell {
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
 * the editor the keyboard if the game had it. The scale is still told: the
 * game's own window uses it.
 */
export function hideGame(): void {
    if (dev.playing()) dev.gameView(0, 0, 0, 0, st.gameScale);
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
    /** Its one button. */
    button: string;
    opts: kit.ButtonOpts;
}

/**
 * Draw a failure in the middle of the game's room: its line, the error with
 * a link to its place, and its one button. True when the button was pressed.
 */
function drawFailure(rect: DithrRect, fail: Failure, disabled: boolean): boolean {
    const tall = 2 * kit.size.line + kit.size.gap + kit.size.ctrl;
    const where = fail.place ? placeOf(fail.place) : '';
    const whereW = where ? kit.textW(where) + kit.charW() : 0;
    const text = kit.cutText(fail.text, rect.w - 2 * kit.size.inner - whereW);
    const buttonW = kit.buttonW(fail.button, fail.opts);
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
    const box = { x: rect.x + ((rect.w - buttonW) >> 1), y, w: buttonW, h: kit.size.ctrl };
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
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    let out = dev.popOut();
    let left = bar.x + kit.size.inner;
    let said = '';
    let saidCol = FOOTFG;

    // ── The bar: Play or Stop, Restart, the scale, then the game's own window ──
    kit.fill(bar, kit.theme.panel);
    const playLabel = playing ? 'STOP' : 'PLAY';
    const playOpts: kit.ButtonOpts = playing
        ? {
              kind: 'danger',
              icon: STOP_ICON,
              key: 'Shift+F5',
              key2: `${MOD_NAME}+.`,
              tip: 'Stop the game',
          }
        : {
              kind: 'accent',
              icon: PLAY_ICON,
              key: 'F5',
              key2: `${MOD_NAME}+R`,
              tip: 'Save, and play from the start',
          };
    const playRect = { x: left, y: top, w: kit.buttonW(playLabel, playOpts), h: kit.size.ctrl };
    if (kit.button('gamePlay', playRect, playLabel, { ...playOpts, disabled: covered }).pressed) {
        if (playing) stop();
        else play();
    }
    left += playRect.w + kit.size.gap;

    const againOpts: kit.ButtonOpts = {
        icon: RESTART_ICON,
        key: 'F5',
        key2: `${MOD_NAME}+R`,
        tip: 'Save, and play again from the start',
    };
    const againRect = { x: left, y: top, w: kit.buttonW('RESTART', againOpts), h: kit.size.ctrl };
    const again = kit.button('gameRestart', againRect, 'RESTART', {
        ...againOpts,
        disabled: covered || !playing,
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
            disabled: covered,
        },
    );
    if (scale.changed) st.gameScale = GAME_SCALES[scale.value];

    const popLabel = out ? 'DOCK' : 'POP OUT';
    const popW = kit.buttonW(popLabel);
    const popRect = { x: bar.x + bar.w - kit.size.inner - popW, y: top, w: popW, h: kit.size.ctrl };
    const pop = kit.button('gamePopOut', popRect, popLabel, {
        tip: out ? 'Bring the game back to this tab' : 'Show the game in a window of its own',
        disabled: covered,
    });
    if (pop.pressed) {
        setPopOut(!out);
        // The rest of this frame shows where the game is now
        out = dev.popOut();
    }
    // The game's frames a second, once it has counted a second of them
    const fps =
        state === 'playing' && stats && stats.fps > 0 ? `${Math.round(stats.fps)} fps` : '- fps';
    const fpsRect = {
        x: popRect.x - kit.size.group - kit.textW(fps),
        y: top,
        w: kit.textW(fps),
        h: kit.size.ctrl,
    };
    kit.label(fpsRect, fps, { kind: 'dim', cut: false });

    // ── The game: the host draws it over its room, or in its own window ──
    fillRect(game, UI_BLACK);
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
                },
                covered,
            )
        ) {
            play();
        }
        said = 'The game stopped on an error';
        saidCol = kit.theme.error;
    } else if (playing && covered) hideGame();
    else if (playing) {
        // In its own window the room is kept for its return, and the scale applies there
        const view = dev.gameView(game.x, game.y, game.w, game.h, st.gameScale);
        if (view && view.w > 0) {
            // Framed when it lies on the tab; white while it has the keyboard.
            // The host draws it over the editor, tips too: they keep clear of it
            if (!out) {
                kit.tipAvoid({ x: view.x, y: view.y, w: view.w, h: view.h });
                const frame = dev.gameFocused() ? kit.theme.text : kit.theme.textOff;
                gfx.clip(game.x, game.y, game.w, game.h);
                gfx.rect(view.x - 1, view.y - 1, view.x + view.w, view.y + view.h, frame);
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
                '',
                'Close that window, or DOCK,',
                'to bring it back here.',
            ]);
        } else if (dev.gameFocused()) said = 'The game has the keyboard: Esc stops it';
        else said = `Click the game to give it the keys. ${MOD_NAME}+1 to 5: the other tabs`;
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
                covered,
            )
        ) {
            showProblems();
        }
        said = `${title}. F8 goes to the next problem`;
        saidCol = kit.theme.error;
    } else {
        // Nothing plays: the one thing to do here, and how the keys move
        // between the game and the editor once it does
        const start = kit.emptyState('gameStateButton', game, 'The game is not playing', {
            detail: out
                ? 'F5 plays it in its own window, from any tab. Esc stops it.'
                : 'F5 plays it, from any tab. It has the keys then: Esc stops it, and a click on the editor takes them back.',
            button: 'PLAY',
            icon: PLAY_ICON,
            key: 'F5',
            key2: `${MOD_NAME}+R`,
            showKey: true,
            disabled: covered,
        });
        if (start.pressed) play();
        said = 'The game is not playing';
    }

    // ── The status bar ──
    fillRect(footer, FOOTBG);
    gfx.print(said, footer.x + kit.size.inner, textMid(footer.y, footer.h), saidCol);
    drawStatus(footer);
}
