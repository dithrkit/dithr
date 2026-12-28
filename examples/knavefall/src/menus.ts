// The menus over the table: the rules, the settings, the pause and the end of a dungeon. They are made
// of the SDK's uikit.

import * as uikit from '@dithrkit/sdk/uikit';

import { marksOf, minutesLeft, type Mark } from './daily';
import { game, today } from './game';
import { layout } from './layout';
import { dailyStreak, record, settings, keepSettings, VOLUME_MOST } from './save';
import { DIM, GOLD, INK, printAt, printBold, RAMP, slab, TEXT } from './sheet';
import { play, setVolumes } from './sound';
import { monsterOf, nameOf, resultToCopy, text } from './text';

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
        // There is only one daily dungeon, so to give it up would be no use
        const last = game.mode === 'daily' ? [rows[5]] : ui.hstack(rows[5], 2, GAP);
        if (uikit.button('leave', last[0], text.toTitle).pressed) chosen = 'title';
        if (last[1] && uikit.button('give-up', last[1], text.giveUp).pressed) asking = true;
    });
    if (box.closed) chosen = 'on';
    if (asking) {
        const answers = [text.no, { label: text.giveUp, kind: 'danger' as const }];
        const answer = uikit.ask('sure', text.giveUpAsk, answers);
        if (answer !== null) asking = false;
        if (answer === 1) chosen = 'up';
    }
    return chosen;
}

/** Seconds since the result was copied. */
let sinceCopy = Infinity;
const COPIED_FOR = 2;

export function updateMenus(dt: number): void {
    sinceCopy += dt;
}

const MARK = 9;
const MARK_COLOURS: Record<Mark, number> = {
    avoided: RAMP.stone[4],
    unhurt: RAMP.moss[2],
    hurt: GOLD,
    badly: RAMP.blood[2],
    died: RAMP.paper[4],
};

/** The rooms of the dungeon in a row, a square each, as in the result that is copied. */
function drawMarks(marks: readonly Mark[], middle: number, y: number): void {
    const left = math.flr(middle - (marks.length * MARK - 2) / 2);
    marks.forEach((mark, i) => {
        const x = left + i * MARK;
        slab(x, y, MARK - 2, MARK - 2, MARK_COLOURS[mark]);
        if (mark !== 'died') return;
        // Two eyes
        gfx.rectfill(x + 1, y + 2, x + 2, y + 3, INK);
        gfx.rectfill(x + 4, y + 2, x + 5, y + 3, INK);
    });
}

function copyResult(): void {
    const name = nameOf(game.lastCard);
    const { state, score } = game;
    const end = state.over === 'won' ? text.dayAlive(score) : text.dayFell(name, state.deck.length);
    sys.clipboardSet(resultToCopy(game.day, end, marksOf(game.seed, game.done)));
    sinceCopy = 0;
    play('take');
}

/** The end of a dungeon. Gives back where to go from there. */
export function drawEnd(): 'again' | 'title' | undefined {
    let chosen: 'again' | 'title' | undefined;
    const won = game.state.over === 'won';
    const daily = game.mode === 'daily';
    const box = uikit.popup('end', won ? text.won : text.died, 226, daily ? 160 : 132, (body) => {
        const middle = body.x + body.w / 2;
        const line = won ? text.wonLine : text.diedLine(nameOf(game.lastCard));
        printAt(line, middle, body.y + 2, DIM, 0.5);
        gfx.font('xl', 'mavee', 'bold');
        printAt(`${game.score}`, middle, body.y + 18, won ? GOLD : RAMP.blood[3], 0.5);
        gfx.font('sm');
        const [below, colour] = belowScore(won);
        printAt(below, middle, body.y + 46, colour, 0.5);
        if (daily) {
            drawMarks(marksOf(game.seed, game.done), middle, body.y + 64);
            const left = minutesLeft(new Date());
            if (game.day === today()) {
                const next = text.nextDay(math.flr(left / 60), left % 60);
                printAt(next, middle, body.y + 80, DIM, 0.5);
            }
        }
        const [left, right] = ui.hstack({ ...body, y: body.y + body.h - 24, h: 22 }, 2, GAP);
        const accent = { kind: 'accent' as const };
        if (daily) {
            const label = sinceCopy < COPIED_FOR ? text.copied : text.copy;
            if (uikit.button('copy', left, label, accent).pressed) copyResult();
        } else if (uikit.button('again', left, text.again, accent).pressed) {
            chosen = 'again';
        }
        if (uikit.button('to-title', right, text.toTitle).pressed) chosen = 'title';
    });
    return box.closed ? 'title' : chosen;
}

/** The line below the score, with its colour. */
function belowScore(won: boolean): [string, number] {
    const tally = record[game.mode];
    const streak = game.mode === 'daily' ? dailyStreak(game.day) : tally.streak;
    const row = won && streak > 1 ? `    ${text.streak(streak)}` : '';
    // A first dungeon that is lost is the best one too, but nothing to cheer about
    if (tally.played === 1 && !won) return ['', DIM];
    if (game.isBest) return [text.newBest + row, GOLD];
    return [`${text.best}: ${tally.best ?? 0}${row}`, DIM];
}

const STAT_H = 14;

/** What all dungeons so far came to. Gives back whether the player is done with it. */
export function drawStats(): boolean {
    let done = false;
    const box = uikit.popup('stats', text.stats, 240, 178, (body) => {
        const { classic, daily, slain, fellTo } = record;
        const [first, second] = [body.x + 164, body.x + body.w - 8];
        printAt(text.classic, first, body.y + 2, DIM, 1);
        printAt(text.daily, second, body.y + 2, DIM, 1);
        const rows: [string, number | undefined, number | undefined][] = [
            [text.played, classic.played, daily.played],
            [text.wonCount, classic.won, daily.won],
            [text.streakNow, classic.streak, dailyStreak(today())],
            [text.longest, classic.longest, daily.longest],
            [text.bestScore, classic.best, daily.best],
        ];
        rows.forEach(([label, one, other], i) => {
            const y = body.y + 18 + i * STAT_H;
            printAt(label, body.x + 2, y, TEXT);
            printBold(`${one ?? '-'}`, first, y, GOLD, 1);
            printBold(`${other ?? '-'}`, second, y, GOLD, 1);
        });
        const y = body.y + 24 + rows.length * STAT_H;
        printAt(text.slain(slain), body.x + 2, y, DIM);
        const most = fellTo.reduce((a, b) => math.max(a, b), 0);
        if (most) {
            const name = monsterOf(fellTo.indexOf(most) + 2);
            printAt(text.fellMost(name, most), body.x + 2, y + STAT_H, DIM);
        }
        const row = { x: body.x + body.w / 2 - 50, y: body.y + body.h - 22, w: 100, h: 22 };
        if (uikit.button('stats-done', row, text.back, { kind: 'accent' }).pressed) done = true;
    });
    return done || box.closed;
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
