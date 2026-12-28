// The title: the court in a fan, the name below it, and the ways into a dungeon.

import * as uikit from '@dithrkit/sdk/uikit';

import { ACE, cardOf, CLUBS, JACK, KING, QUEEN, SPADES } from './cards';
import { floorOf } from './letters';
import { printAt } from './fonts';
import { doneToday, standOf, today } from './game';
import { nextLang, text } from './lang';
import { layout, type Rect } from './layout';
import { readOpen, record, type Mode } from './save';
import {
    CARD_H,
    CARD_W,
    DIM,
    drawCard,
    drawFloor,
    drawName,
    drawShadow,
    GOLD,
    RAMP,
} from './sheet';

export type Choice = Mode | 'rules' | 'stats' | 'settings' | 'credits';

const COURT = [
    cardOf(CLUBS, JACK),
    cardOf(SPADES, QUEEN),
    cardOf(CLUBS, KING),
    cardOf(SPADES, ACE),
];
const GAP = 6;

let time = 0;
/** What stands under the daily button, and the language, day and letters it was made from. */
let daily = { of: '', line: '', fresh: false };

export function updateTitle(dt: number): void {
    time += dt;
}

function classicLine(): string {
    const { played, won } = record.classic;
    if (readOpen('classic')) return text.isOpen;
    return played ? text.wonOf(won, played) : text.classicNew;
}

function descentLine(): string {
    const { played, won } = record.descent;
    const open = readOpen('descent');
    if (open) return text.descentOpen(floorOf(open.done));
    return played ? text.wonOf(won, played) : text.descentNew;
}

function updateDaily(): void {
    const day = today();
    const done = doneToday();
    const of = `${text.language} ${day} ${done}`;
    if (of === daily.of) return;
    const { over, score } = standOf(day, done ?? '');
    const line =
        over === 'won'
            ? text.dayWon(day, score)
            : over
              ? text.dayLost(day)
              : done
                ? text.dayOpen(day)
                : text.day(day);
    daily = { of, line, fresh: !over };
}

/** Draws the title with its buttons, and gives back what was pressed. */
export function drawTitle(): Choice | undefined {
    const middle = math.flr(layout.w / 2);
    const { upright } = layout;
    const top = math.flr((layout.h - (upright ? 390 : 270)) / 2);
    gfx.cls(RAMP.stone[0]);
    drawFloor(middle, top + 90);
    const step = upright ? 50 : 64;
    COURT.forEach((card, i) => {
        const x = middle - CARD_W / 2 + (i - 1.5) * step;
        const sway = math.sin(time * 1.3 + i * 0.9) * 2;
        const y = top + 4 + math.abs(i - 1.5) * 4 + sway;
        drawShadow(math.flr(x), math.flr(y), CARD_W, CARD_H, 4);
        drawCard(card, JACK + i, x, y);
    });
    drawName(middle, top + (upright ? 128 : 118));

    updateDaily();
    let chosen: Choice | undefined;
    const press = (id: Choice, rect: Rect, label: string, accent = false): void => {
        const kind = accent ? ('accent' as const) : undefined;
        if (uikit.button(id, rect, label, { kind }).pressed) chosen = id;
    };
    const ways: [Mode, string, string][] = [
        ['classic', text.classic, classicLine()],
        ['daily', text.daily, daily.line],
        ['descent', text.descent, descentLine()],
    ];
    const wayW = upright ? 150 : 108;
    const wayTop = top + (upright ? 186 : 172);
    const waysLeft = middle - (ways.length * (wayW + GAP) - GAP) / 2;
    ways.forEach(([id, label, line], i) => {
        const x = upright ? middle - wayW / 2 : waysLeft + i * (wayW + GAP);
        const y = wayTop + (upright ? i * 42 : 0);
        press(id, { x, y, w: wayW, h: 22 }, label, id !== 'daily' || daily.fresh);
        printAt(line, x + wayW / 2, y + 26, id === 'daily' && daily.fresh ? GOLD : DIM, 0.5);
    });

    const others: [Choice | 'lang', string][] = [
        ['rules', text.howTo],
        ['stats', text.stats],
        ['settings', text.settings],
        ['credits', text.credits],
        // In its own words, for whoever can't read the rest
        ['lang', text.language.toUpperCase()],
    ];
    const across = upright ? 2 : others.length;
    const w = upright ? 82 : 78;
    const left = middle - (across * (w + GAP) - GAP) / 2;
    others.forEach(([id, label], i) => {
        // Held upright, the last one is alone in its row
        const alone = upright && i === others.length - 1;
        const x = alone ? middle - w / 2 : left + (i % across) * (w + GAP);
        const y = wayTop + (upright ? 134 : 54) + math.flr(i / across) * 26;
        const rect = { x, y, w, h: 20 };
        if (id !== 'lang') press(id, rect, label);
        else if (uikit.button(id, rect, label).pressed) nextLang();
    });
    return chosen;
}
