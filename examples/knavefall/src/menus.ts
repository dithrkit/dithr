// The menus over the table: the rules, the settings, the pause and the end of a dungeon. They are made
// of the SDK's uikit.

import * as uikit from '@dithrkit/sdk/uikit';

import { valueOf } from './cards';
import { marksOf, minutesLeft, type Mark } from './daily';
import { BOUNTIES, FLOOR_COUNT, type Descent } from './descent';
import { LINE, printAt, printBold, printHead, printWrapped, useNote, wrap } from './fonts';
import { game, today } from './game';
import { text } from './lang';
import { layout } from './layout';
import { resultToCopy } from './result';
import { dailyStreak, record, settings, keepSettings, VOLUME_MOST, type Tally } from './save';
import { DIM, GOLD, INK, RAMP, slab, TEXT } from './sheet';
import { play, setVolumes } from './sound';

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
    const names = [text.sound, text.music, text.shake];
    const label = names.reduce((most, name) => math.max(most, gfx.textWidth(name) + 8), 50);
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
    const { state, score } = game;
    const end =
        state.over === 'won'
            ? text.dayAlive(score)
            : text.dayFell(valueOf(game.lastCard), state.deck.length);
    const marks = marksOf(game.seed, game.done);
    sys.clipboardSet(resultToCopy(text.resultOf(game.day), end, marks));
    sinceCopy = 0;
    play('take');
}

/** The end of a dungeon, or of a floor. Gives back where to go from there. */
export function drawEnd(): 'again' | 'title' | 'market' | undefined {
    if (game.inMarket && game.run) return drawFloorDone(game.run);
    let chosen: 'again' | 'title' | undefined;
    const { mode, run, score, state } = game;
    const won = state.over === 'won';
    const daily = mode === 'daily';
    const box = uikit.popup('end', won ? text.won : text.died, 226, daily ? 160 : 132, (body) => {
        const middle = body.x + body.w / 2;
        const out = run ? text.descentWon : text.wonLine;
        printAt(won ? out : text.diedLine(valueOf(game.lastCard)), middle, body.y + 2, DIM, 0.5);
        if (run && !won) {
            // How deep it went says more than a number
            const line = text.diedOn(run.floor + 1, FLOOR_COUNT);
            printHead(line, middle, body.y + 22, RAMP.blood[3], 0.5);
        } else {
            gfx.font('xl', 'mavee', 'bold');
            const left = middle - gfx.textWidth(`${score}`) / 2;
            gfx.print(`${score}`, math.flr(left), body.y + 18, won ? GOLD : RAMP.blood[3]);
            useNote();
        }
        const [below, colour] = belowScore(won);
        printAt(below, middle, body.y + 46, colour, 0.5);
        if (run && won) {
            printAt(text.descentScore(run.health, run.gold), middle, body.y + 60, DIM, 0.5);
        }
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

/** Between the last card of a floor and the market below it. */
function drawFloorDone(run: Descent): 'market' | undefined {
    let on = false;
    const box = uikit.popup('floor', text.floorDone(run.floor), 226, 104, (body) => {
        const middle = body.x + body.w / 2;
        printAt(text.floorLine(run.health), middle, body.y + 6, TEXT, 0.5);
        printAt(text.goldLine(run.gold), middle, body.y + 20, GOLD, 0.5);
        const paid = game.state.law.dangers.reduce((sum, danger) => sum + BOUNTIES[danger], 0);
        if (paid) printAt(text.doorPaid(paid), middle, body.y + 34, DIM, 0.5);
        const row = { ...body, y: body.y + body.h - 24, h: 22 };
        if (uikit.button('to-market', row, text.toMarket, { kind: 'accent' }).pressed) on = true;
    });
    return on || box.closed ? 'market' : undefined;
}

/** The line below the score, with its colour. */
function belowScore(won: boolean): [string, number] {
    const tally = record[game.mode];
    const streak = game.mode === 'daily' ? dailyStreak(game.day) : tally.streak;
    const row = won && streak > 1 ? `    ${text.streak(streak)}` : '';
    // A first dungeon that is lost is the best one too, but nothing to cheer about
    if (tally.played === 1 && !won) return ['', DIM];
    if (game.mode === 'descent' && tally.best === undefined) return ['', DIM];
    if (game.isBest) return [text.newBest + row, GOLD];
    return [text.best(tally.best ?? 0) + row, DIM];
}

const STAT_H = 14;

/** What all dungeons so far came to. Gives back whether the player is done with it. */
export function drawStats(): boolean {
    let done = false;
    const box = uikit.popup('stats', text.stats, 254, 178, (body) => {
        const { classic, daily, descent, slain, fellTo } = record;
        const columns: [string, Tally, number][] = [
            [text.classic, classic, classic.streak],
            [text.daily, daily, dailyStreak(today())],
            [text.descent, descent, descent.streak],
        ];
        const labels = [text.played, text.wonCount, text.streakNow, text.longest, text.bestScore];
        const top = body.y + 18;
        labels.forEach((label, i) => printAt(label, body.x + 2, top + i * STAT_H, TEXT));
        columns.forEach(([name, tally, streak], i) => {
            const x = body.x + body.w - 4 - (columns.length - 1 - i) * 54;
            printAt(name, x, body.y + 2, DIM, 1);
            const numbers = [tally.played, tally.won, streak, tally.longest, tally.best ?? '-'];
            numbers.forEach((n, row) => printBold(`${n}`, x, top + row * STAT_H, GOLD, 1));
        });
        const y = body.y + 24 + labels.length * STAT_H;
        printAt(text.slain(slain), body.x + 2, y, DIM);
        const most = fellTo.reduce((a, b) => math.max(a, b), 0);
        if (most) {
            printAt(text.fellMost(fellTo.indexOf(most) + 2, most), body.x + 2, y + STAT_H, DIM);
        }
        const row = { x: body.x + body.w / 2 - 50, y: body.y + body.h - 22, w: 100, h: 22 };
        if (uikit.button('stats-done', row, text.back, { kind: 'accent' }).pressed) done = true;
    });
    return done || box.closed;
}

/** What the player did with a page: went on by its button, or closed it. */
type Read = 'on' | 'closed' | undefined;

/** A page to read, a paragraph for each line. */
function drawPage(id: string, title: string, lines: string[], button: string): Read {
    let done = false;
    const w = math.min(layout.w - 16, 424);
    const inside = w - 24;
    let high = 0;
    for (const line of lines) high += wrap(line, inside).length * LINE + 6;
    const box = uikit.popup(id, title, w, high + 54, (body) => {
        let y = body.y + 2;
        for (const line of lines) {
            printWrapped(line, body.x + 2, y, inside, TEXT);
            y += wrap(line, inside).length * LINE + 6;
        }
        const row = { x: body.x + body.w / 2 - 50, y: body.y + body.h - 22, w: 100, h: 22 };
        if (uikit.button(`${id}-done`, row, button, { kind: 'accent' }).pressed) done = true;
    });
    return done ? 'on' : box.closed ? 'closed' : undefined;
}

export const drawRules = (button: string): Read =>
    drawPage('rules', text.howTo, text.rules, button);

export const drawDescentRules = (button: string): Read =>
    drawPage('descent-rules', text.howDescent, text.descentRules, button);

export const drawCredits = (): Read =>
    drawPage('credits-page', text.credits, text.creditLines, text.back);
