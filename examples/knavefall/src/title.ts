// The title: the court in a fan over the name.

import * as uikit from '@dithrkit/sdk/uikit';

import { ACE, cardOf, CLUBS, JACK, KING, QUEEN, SPADES } from './cards';
import { layout } from './layout';
import { readOpen, record } from './save';
import { CARD_H, CARD_W, DIM, drawCard, drawFloor, drawShadow, GOLD, printAt, RAMP } from './sheet';
import { text } from './text';

export type Choice = 'new' | 'on' | 'rules' | 'settings';

const COURT = [
    cardOf(CLUBS, JACK),
    cardOf(SPADES, QUEEN),
    cardOf(CLUBS, KING),
    cardOf(SPADES, ACE),
];
const NAME_SCALE = 3;
const BUTTON_W = 130;

let time = 0;

export function updateTitle(dt: number): void {
    time += dt;
}

function drawName(middle: number, y: number): void {
    gfx.font('lg', 'mavee', 'bold');
    const x = math.flr(middle - (gfx.textWidth(text.title) * NAME_SCALE) / 2);
    const print = (by: number, colour: number): void =>
        gfx.print(text.title, x, y + by, colour, NAME_SCALE);
    for (let i = 5; i > 0; i--) print(i, i > 4 ? RAMP.ink[0] : RAMP.blood[0]);
    print(0, RAMP.paper[4]);
    gfx.font('sm');
}

/** Draws the title with its buttons, and gives back what was pressed. */
export function drawTitle(): Choice | undefined {
    const middle = math.flr(layout.w / 2);
    const top = math.flr((layout.h - 270) / 2);
    gfx.cls(RAMP.stone[0]);
    drawFloor(middle, top + 90);
    const step = layout.upright ? 50 : 64;
    COURT.forEach((card, i) => {
        const x = middle - CARD_W / 2 + (i - 1.5) * step;
        const sway = math.sin(time * 1.3 + i * 0.9) * 2;
        const y = top + 10 + math.abs(i - 1.5) * 5 + sway;
        drawShadow(math.flr(x), math.flr(y), CARD_W, CARD_H, 4);
        drawCard(card, JACK + i, x, y);
    });
    drawName(middle, top + 100);

    const open = readOpen() !== undefined;
    const buttons: [Choice, string][] = [
        ['new', text.go],
        ['rules', text.howTo],
        ['settings', text.settings],
    ];
    if (open) buttons.unshift(['on', text.goOn]);
    let chosen: Choice | undefined;
    const across = layout.upright ? 1 : 2;
    const left = middle - (across * BUTTON_W + (across - 1) * 6) / 2;
    buttons.forEach(([id, label], i) => {
        // A last button by itself is in the middle
        const alone = across === 2 && i === buttons.length - 1 && i % 2 === 0;
        const x = left + (alone ? 0.5 : i % across) * (BUTTON_W + 6);
        const y = top + 172 + math.flr(i / across) * 26;
        const kind = i === 0 ? ('accent' as const) : undefined;
        if (uikit.button(id, { x: math.flr(x), y, w: BUTTON_W, h: 20 }, label, { kind }).pressed) {
            chosen = id;
        }
    });
    if (record.played && record.best !== undefined) {
        const line = text.record(record.won, record.played, `${record.best}`);
        printAt(line, middle, top + (layout.upright ? 282 : 230), GOLD, 0.5);
    }
    printAt(text.credit, middle, top + (layout.upright ? 300 : 250), DIM, 0.5);
    return chosen;
}
