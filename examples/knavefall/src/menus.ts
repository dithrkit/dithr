// The menus over the table: the rules, the settings, the pause and the end of a dungeon. They are made
// of the SDK's uikit.

import * as uikit from '@dithrkit/sdk/uikit';

import { game } from './game';
import { layout } from './layout';
import { record, settings, keepSettings, VOLUME_MOST } from './save';
import { DIM, GOLD, printAt, RAMP, TEXT } from './sheet';
import { play, setVolumes } from './sound';
import { nameOf, text } from './text';

const ROW_H = 20;
const GAP = 5;

export function initMenus(): void {
    uikit.setTheme({
        back: RAMP.stone[0],
        panel: RAMP.stone[1],
        raised: RAMP.stone[4],
        text: TEXT,
        textDim: DIM,
        focus: GOLD,
        error: RAMP.blood[3],
        ok: GOLD,
        on: RAMP.blood[1],
        onText: TEXT,
    });
    uikit.setSizes({ ctrl: ROW_H });
}

/** The settings, a row each. */
function settingRows(rows: { x: number; y: number; w: number; h: number }[]): void {
    const label = 50;
    const volume = { min: 0, max: VOLUME_MOST, look: 'pips' as const };
    const sound = uikit.slider(
        'sound',
        uikit.formRow(rows[0], text.sound, label),
        settings.sound,
        volume,
    );
    const music = uikit.slider(
        'music',
        uikit.formRow(rows[1], text.music, label),
        settings.music,
        volume,
    );
    const shaking = uikit.choice(
        'shake',
        uikit.formRow(rows[2], text.shake, label),
        [text.on, text.off],
        settings.shake ? 0 : 1,
    );
    if (!sound.changed && !music.changed && !shaking.changed) return;
    settings.sound = sound.value;
    settings.music = music.value;
    settings.shake = shaking.value === 0;
    setVolumes();
    keepSettings();
    if (sound.changed) play('take');
}

/** The settings by themselves. Gives back whether they stay open. */
export function drawSettings(): boolean {
    let open = true;
    const box = uikit.popup('settings', text.settings, 190, 130, (body) => {
        const rows = ui.vstack(body, 4, GAP);
        settingRows(rows);
        if (uikit.button('settings-back', rows[3], text.back).pressed) open = false;
    });
    return open && !box.closed;
}

let asking = false;

/** The pause. Gives back what the player chose, if anything. */
export function drawPause(): 'on' | 'rules' | 'title' | 'up' | undefined {
    let chosen: 'on' | 'rules' | 'title' | 'up' | undefined;
    const box = uikit.popup('pause', text.paused, 190, 181, (body) => {
        const rows = ui.vstack(body, 6, GAP);
        if (uikit.button('go-on', rows[0], text.goBack, { kind: 'accent' }).pressed) chosen = 'on';
        if (uikit.button('how-to', rows[1], text.howTo).pressed) chosen = 'rules';
        settingRows(rows.slice(2, 5));
        const [left, right] = ui.hstack(rows[5], 2, GAP);
        if (uikit.button('leave', left, text.toTitle).pressed) chosen = 'title';
        if (uikit.button('give-up', right, text.giveUp).pressed) asking = true;
    });
    if (box.closed) chosen = 'on';
    if (asking) {
        const answer = askGiveUp();
        if (answer !== undefined) asking = false;
        if (answer) chosen = 'up';
    }
    return chosen;
}

/** Asks whether to give the open dungeon up. Gives back nothing until there is an answer. */
export function askGiveUp(): boolean | undefined {
    const answers = [text.no, { label: text.giveUp, kind: 'danger' as const }];
    const answer = uikit.ask('sure', text.giveUpAsk, answers);
    return answer === null ? undefined : answer === 1;
}

/** The end of a dungeon. Gives back where to go from there. */
export function drawEnd(): 'again' | 'title' | undefined {
    let chosen: 'again' | 'title' | undefined;
    const won = game.state.over === 'won';
    const box = uikit.popup('end', won ? text.won : text.died, 226, 132, (body) => {
        const middle = body.x + body.w / 2;
        const line = won ? text.wonLine : text.diedLine(nameOf(game.lastCard));
        printAt(line, middle, body.y + 2, DIM, 0.5);
        gfx.font('xl', 'mavee', 'bold');
        printAt(`${game.score}`, middle, body.y + 18, won ? GOLD : RAMP.blood[3], 0.5);
        gfx.font('sm');
        // A first dungeon that is lost is the best one too, but nothing to cheer about
        const first = record.played === 1 && !won;
        const best = first ? '' : game.isBest ? text.newBest : `${text.best}: ${record.best ?? 0}`;
        const more = won && record.streak > 1 ? `    ${text.streak(record.streak)}` : '';
        printAt(best + more, middle, body.y + 46, game.isBest ? GOLD : DIM, 0.5);
        const [left, right] = ui.hstack({ ...body, y: body.y + body.h - 24, h: 22 }, 2, GAP);
        if (uikit.button('again', left, text.again, { kind: 'accent' }).pressed) chosen = 'again';
        if (uikit.button('to-title', right, text.toTitle).pressed) chosen = 'title';
    });
    return box.closed ? 'title' : chosen;
}

/** A page to read, a paragraph for each line. Gives back whether the player is done with it. */
function drawPage(id: string, title: string, lines: string[], button: string): boolean {
    let done = false;
    const w = math.min(layout.w - 16, 424);
    const inside = w - 24;
    let high = 0;
    for (const line of lines) high += gfx.textWrapHeight(line, inside) + 6;
    const box = uikit.popup(id, title, w, high + 54, (body) => {
        let y = body.y + 2;
        for (const line of lines) {
            gfx.printWrapped(line, body.x + 2, y, inside, TEXT);
            y += gfx.textWrapHeight(line, inside) + 6;
        }
        const row = { x: body.x + body.w / 2 - 50, y: body.y + body.h - 22, w: 100, h: 22 };
        if (uikit.button(`${id}-done`, row, button, { kind: 'accent' }).pressed) done = true;
    });
    return done || box.closed;
}

export const drawRules = (button: string): boolean =>
    drawPage('rules', text.howTo, text.rules, button);

export const drawCredits = (): boolean =>
    drawPage('credits-page', text.credits, text.creditLines, text.back);
