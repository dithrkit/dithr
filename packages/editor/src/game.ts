// ─── The GAME tab ────────────────────────────────────────────────────────────
//
// The game has a tab of its own: a bar with Play and Stop, the game's scale
// and the game's own window, and under it the room the host draws the game
// in. The game is a separate program; the editor only reserves its room and
// frames the rectangle the host reports back. On every other tab the game has
// no room and is not drawn, though it runs on. POP OUT moves the game into a
// window of its own, which the host keeps for every game after until DOCK, or
// closing that window, brings it back.

import { st } from './state.js';
import { FOOTBG, FOOTFG, TAB_GAME, UI_BLACK, textMid } from './config.js';
import { MOD_NAME, status } from './helpers.js';
import { drawStatus } from './hint.js';
import { fillRect, tabLayout } from './layout.js';
import type { Shell } from './layout.js';
import { saveAssets } from './save.js';
import * as kit from './uikit/index.js';

/** Scales the tab offers: 0 fits the tab, n shows n physical pixels per game pixel. */
export const GAME_SCALES = [0, 1, 2, 3, 4];

/** The scales as the bar names them. */
const SCALE_NAMES = ['FIT', '1X', '2X', '3X', '4X'];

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

/** The mark the GAME tab's label carries while the game plays. */
export const PLAYING_MARK = PLAY_ICON;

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
    // The game loads its assets from disk: write unsaved ones first. The host
    // also gives the game the editor's assets before its code runs, which
    // covers one waiting on a question about a change on disk.
    saveAssets();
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

    if (key.btnp(key.F5)) {
        if (shift) stop();
        else play();
    }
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

/**
 * Draw the GAME tab. `covered` says that a screen or a question lies over
 * it: the host draws the game over everything of the editor's, so the game
 * is not shown then.
 */
export function drawGameTab(covered: boolean): void {
    const { bar, game, footer } = gameShell();
    const playing = dev.playing();
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    let out = dev.popOut();
    let left = bar.x + kit.size.inner;
    let said = '';

    // ── The bar: Play or Stop, the scale, then the game's own window ──
    kit.fill(bar, kit.theme.panel);
    const playLabel = playing ? 'STOP' : 'PLAY';
    const playOpts: kit.ButtonOpts = playing
        ? { kind: 'danger', icon: STOP_ICON, key: 'Shift+F5', tip: 'Stop the game' }
        : { kind: 'accent', icon: PLAY_ICON, key: 'F5', tip: 'Save, and play from the start' };
    const playRect = { x: left, y: top, w: kit.buttonW(playLabel, playOpts), h: kit.size.ctrl };
    if (kit.button('gamePlay', playRect, playLabel, { ...playOpts, disabled: covered }).pressed) {
        if (playing) stop();
        else play();
    }
    left += playRect.w + kit.size.group;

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

    // ── The game: the host draws it over its room, or in its own window ──
    fillRect(game, UI_BLACK);
    if (playing && covered) hideGame();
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
                    x: popRect.x - kit.size.group - kit.textW(pct),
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
    } else {
        // How to play, and how the keys move between the game and the editor
        drawLines(game, [
            out ? 'F5 or PLAY to play in its own window' : 'F5 or PLAY to play',
            '',
            'The game has the keys once it plays:',
            'Esc stops it, F5 reloads its code.',
            'Click the editor to take the keys back:',
            'F5 plays again, Shift+F5 stops.',
        ]);
        said = 'The game is not playing';
    }

    // ── The status bar ──
    fillRect(footer, FOOTBG);
    gfx.print(said, footer.x + kit.size.inner, textMid(footer.y, footer.h), FOOTFG);
    drawStatus(footer);
}
