// ─── Game panel ──────────────────────────────────────────────────────────────
//
// The side column's top: Play and Stop, the game's scale, and the panel the
// host draws the game in. The game is a separate program; the editor only
// reserves its panel and frames the rectangle the host reports back.

import { st } from './state.js';
import {
    CW,
    CH,
    FG,
    GUTFG,
    HEADBG,
    PANELBG,
    SEPC,
    TABHOV,
    UI_BLACK,
    UI_DARK_GREY,
    UI_GREEN,
    UI_RED,
    UI_WHITE,
} from './config.js';
import { status } from './helpers.js';
import { fillRect, sideShell } from './layout.js';
import { sheetIsHex } from './project.js';
import { saveSpritesToDisk } from './sprite_editor.js';
import { saveMapToDisk } from './map_editor.js';
import { saveSfxToDisk } from './sfx_editor.js';
import { saveMusToDisk } from './music_editor.js';

/** Scales the panel offers: 0 fits the panel, n shows n physical pixels per game pixel. */
const SCALES = [0, 1, 2, 3, 4];

let scaleIdx = 0;

/** Play the project from its files, restarting a game already playing. */
export function play(): void {
    // The game loads its assets from disk: write unsaved ones first
    if (st.sprDirty && sheetIsHex()) saveSpritesToDisk();
    if (st.mapDirty) saveMapToDisk();
    if (st.sfxDirty) saveSfxToDisk();
    if (st.musDirty) saveMusToDisk();
    // The host also gives the game the editor's assets before its code runs,
    // which covers what cannot be saved yet, such as a PNG sheet's edits
    dev.play();
    status('Playing: Esc stops');
}

export function stop(): void {
    dev.stop();
    status('Stopped');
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
    const scale = SCALES[scaleIdx];
    return scale === 0 ? 'FIT' : `${scale}X`;
}

export function drawGamePanel(): void {
    const { head, game, below } = sideShell();
    const playing = dev.playing();
    const textY = head.y + Math.floor((head.h - CH) / 2);

    // ── Header: Play or Stop, then the scale ──
    fillRect(head, HEADBG);
    gfx.line(head.x, head.y, head.x, head.y + head.h - 1, SEPC);
    // An icon (the font is ASCII only) and a label
    const btnLabel = playing ? 'STOP' : 'PLAY';
    const btnCol = playing ? UI_RED : UI_GREEN;
    const btnRect = ui.rect(head.x + 4, head.y, (btnLabel.length + 3) * CW, head.h);
    const btn = ui.press('gamePlay', btnRect);
    if (btn.hover) fillRect(btnRect, TABHOV);
    const iconX = btnRect.x + CW;
    if (playing) gfx.rectfill(iconX, textY, iconX + 4, textY + 4, btnCol);
    else gfx.trifill(iconX, textY, iconX, textY + 4, iconX + 4, textY + 2, btnCol);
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
    if (scaleBtn.pressed) scaleIdx = (scaleIdx + 1) % SCALES.length;

    // ── The game: the host draws it over this panel ──
    fillRect(game, UI_BLACK);
    if (playing) {
        const view = dev.gameView(game.x, game.y, game.w, game.h, SCALES[scaleIdx]);
        if (view && view.w > 0) {
            // Framed when it lies inside the panel; white while it has the keyboard
            const frame = dev.gameFocused() ? UI_WHITE : UI_DARK_GREY;
            gfx.clip(game.x, game.y, game.w, game.h);
            gfx.rect(view.x - 1, view.y - 1, view.x + view.w, view.y + view.h, frame);
            gfx.clip();
            // A scale that is not whole is shown
            if (Math.abs(view.zoom - Math.round(view.zoom)) > 0.001) {
                const pct = `${Math.round(view.zoom * 100)}%`;
                const pctX = scaleRect.x - gfx.textWidth(pct) - CW;
                gfx.print(pct, pctX, textY, GUTFG);
            }
        }
    } else {
        const hint = 'F5 or PLAY to play';
        gfx.print(
            hint,
            game.x + Math.floor((game.w - gfx.textWidth(hint)) / 2),
            game.y + Math.floor((game.h - CH) / 2),
            GUTFG,
        );
    }

    // ── Below: how to drive the game (the console panel goes here) ──
    fillRect(below, PANELBG);
    gfx.line(below.x, below.y, below.x + below.w - 1, below.y, SEPC);
    const lines = [
        'The game has the keys once it plays:',
        'Esc       Stop',
        'F5        Reload its code',
        '',
        'Click the editor to take the keys back:',
        'F5        Play, or play again',
        'Shift+F5  Stop',
    ];
    for (let i = 0; i < lines.length; i++) {
        gfx.print(lines[i], below.x + CW, below.y + CH + i * (CH + 2), UI_DARK_GREY);
    }
}
