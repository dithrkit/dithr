// ─── Game panel ──────────────────────────────────────────────────────────────
//
// The side column's top: Play and Stop, the game's own window, the game's
// scale, and the panel the host draws the game in. The console panel
// (console_panel.ts) is below it. The game is a separate program; the editor
// only reserves its panel and frames the rectangle the host reports back.
// POP OUT moves the game into a window of its own, which the host keeps for
// every game after until DOCK, or closing that window, brings it back.

import { st } from './state.js';
import {
    CW,
    CH,
    FG,
    GUTFG,
    HEADBG,
    SEPC,
    TABHOV,
    UI_BLACK,
    UI_DARK_GREY,
    UI_GREEN,
    UI_RED,
    UI_WHITE,
    textMid,
    CAP_TOP,
    CAP_H,
} from './config.js';
import { status } from './helpers.js';
import { fillRect, sideShell } from './layout.js';
import { saveAssets } from './save.js';

/** Scales the panel offers: 0 fits the panel, n shows n physical pixels per game pixel. */
export const GAME_SCALES = [0, 1, 2, 3, 4];

/** Play the project from its files, restarting a game already playing. */
export function play(): void {
    // The game loads its assets from disk: write unsaved ones first. The host
    // also gives the game the editor's assets before its code runs, which
    // covers one waiting on a question about a change on disk.
    saveAssets();
    dev.play();
    status('Playing: Esc stops');
}

export function stop(): void {
    dev.stop();
    status('Stopped');
}

/** Show the game in a window of its own (true) or in its panel (false). */
export function setPopOut(out: boolean): void {
    if (dev.popOut(out) !== out) {
        status('The game window could not open: see the log');
        return;
    }
    if (!out) status('The game is in its panel');
    else
        status(
            dev.playing()
                ? 'The game is in its own window'
                : 'The game will play in its own window',
        );
}

/** Keys for the game panel, while the editor has the keyboard. */
export function updateGamePanel(): void {
    const shift = key.btn(key.LSHIFT) || key.btn(key.RSHIFT);

    if (key.btnp(key.F5)) {
        if (shift) stop();
        else play();
    }
}

/** The scale label: FIT, or the fixed scale. */
function scaleLabel(): string {
    return st.gameScale === 0 ? 'FIT' : `${st.gameScale}X`;
}

/** The next scale the scale button offers. */
function nextScale(): number {
    const idx = GAME_SCALES.indexOf(st.gameScale);
    return GAME_SCALES[(idx + 1) % GAME_SCALES.length];
}

/** Lines of text centred in the panel, the first brighter. */
function drawLines(game: DithrRect, lines: string[]): void {
    const lh = CH + 2;
    let y = game.y + Math.floor((game.h - lines.length * lh) / 2);
    for (let i = 0; i < lines.length; i++) {
        const text = lines[i];
        const x = game.x + Math.floor((game.w - gfx.textWidth(text)) / 2);
        gfx.print(text, x, y, i === 0 ? FG : UI_DARK_GREY);
        y += lh;
    }
}

export function drawGamePanel(): void {
    const { head, game } = sideShell();
    const playing = dev.playing();
    let out = dev.popOut();
    const textY = textMid(head.y, head.h);

    // ── Header: Play or Stop, then the game's own window and the scale ──
    fillRect(head, HEADBG);
    gfx.line(head.x, head.y, head.x, head.y + head.h - 1, SEPC);
    // An icon (the font is ASCII only) and a label
    const btnLabel = playing ? 'STOP' : 'PLAY';
    const btnCol = playing ? UI_RED : UI_GREEN;
    const btnRect = ui.rect(head.x + 4, head.y, (btnLabel.length + 3) * CW, head.h);
    const btn = ui.press('gamePlay', btnRect);
    if (btn.hover) fillRect(btnRect, TABHOV);
    // The icon is as tall as a capital, and as wide as that is tall
    const iconX = btnRect.x + CW;
    const iconY = textY + CAP_TOP;
    const icon = CAP_H - 1;
    if (playing) gfx.rectfill(iconX, iconY, iconX + icon, iconY + icon, btnCol);
    else {
        const mid = Math.floor(icon / 2);
        gfx.trifill(iconX, iconY, iconX, iconY + icon, iconX + icon, iconY + mid, btnCol);
    }
    gfx.print(btnLabel, iconX + 2 * CW, textY, btnCol);
    if (btn.pressed) {
        if (playing) stop();
        else play();
    }

    const scaleText = ` ${scaleLabel()} `;
    const scaleW = scaleText.length * CW;
    const scaleRect = ui.rect(head.x + head.w - scaleW - 4, head.y, scaleW, head.h);
    const scaleBtn = ui.press('gameScale', scaleRect);
    if (scaleBtn.hover) fillRect(scaleRect, TABHOV);
    gfx.print(scaleText, scaleRect.x, textY, FG);
    if (scaleBtn.pressed) st.gameScale = nextScale();

    const popText = out ? ' DOCK ' : ' POP OUT ';
    const popW = popText.length * CW;
    const popRect = ui.rect(scaleRect.x - popW - CW, head.y, popW, head.h);
    const popBtn = ui.press('gamePopOut', popRect);
    if (popBtn.hover) fillRect(popRect, TABHOV);
    gfx.print(popText, popRect.x, textY, FG);
    if (popBtn.pressed) {
        setPopOut(!out);
        // The rest of this frame shows where the game is now
        out = dev.popOut();
    }

    // ── The game: the host draws it over this panel, or in its own window ──
    fillRect(game, UI_BLACK);
    if (playing) {
        // In its own window the panel is kept for its return, and the scale applies there
        const view = dev.gameView(game.x, game.y, game.w, game.h, st.gameScale);
        if (view && view.w > 0) {
            // Framed when it lies inside the panel; white while it has the keyboard
            if (!out) {
                const frame = dev.gameFocused() ? UI_WHITE : UI_DARK_GREY;
                gfx.clip(game.x, game.y, game.w, game.h);
                gfx.rect(view.x - 1, view.y - 1, view.x + view.w, view.y + view.h, frame);
                gfx.clip();
            }
            // A scale that is not whole is shown
            if (Math.abs(view.zoom - Math.round(view.zoom)) > 0.001) {
                const pct = `${Math.round(view.zoom * 100)}%`;
                const pctX = popRect.x - gfx.textWidth(pct) - CW;
                gfx.print(pct, pctX, textY, GUTFG);
            }
        }
        if (out) {
            drawLines(game, [
                'The game is in its own window',
                '',
                'Close that window, or DOCK,',
                'to bring it back here.',
            ]);
        }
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
    }
}
