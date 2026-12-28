// Where things are on the table. A wide screen has the four cards side by side, and a screen held
// upright has them two by two with the panel below. Everything else follows from this.

import { CARD_H, CARD_W } from './sheet';

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const layout = {
    w: 0,
    h: 0,
    upright: false,
    /** The upper left corner of the part that is always there. */
    x: 0,
    y: 0,
    cards: [] as Rect[],
    deck: { x: 0, y: 0 },
    /** The cards of avoided rooms: where they begin, and how many fit in a row and in all. */
    avoided: { x: 0, y: 0, across: 2, most: 8 },
    toCome: { x: 0, y: 0, w: 0, h: 92 },
    /** The line on the floor of a descent, and the places of its relics. */
    bar: { x: 0, y: 0, w: 0 },
    relics: [] as Rect[],
    panel: { x: 0, y: 0, w: 0, h: 0 },
    health: { x: 0, y: 0 },
    hand: { x: 0, y: 0 },
    buttons: [] as Rect[],
};

function place(w: number, h: number): void {
    const upright = h > w;
    const x = math.flr((w - (upright ? 270 : 480)) / 2);
    // Held upright, a line over the cards tells where on a descent this is
    const y = math.flr((h - (upright ? 480 : 270)) / 2) + (upright ? 10 : 0);
    const cardAt = (cx: number, cy: number): Rect => ({ x: cx, y: cy, w: CARD_W, h: CARD_H });
    Object.assign(layout, { w, h, upright, x, y });
    if (upright) {
        // The rows are far enough apart for the ways through a card to open between them
        layout.cards = [0, 1, 2, 3].map((i) =>
            cardAt(x + 58 + (i % 2) * 86, y + 8 + math.flr(i / 2) * 138),
        );
        layout.deck = { x: x + 7, y: y + 12 };
        layout.avoided = { x: x + 7, y: y + 276, across: 8, most: 8 };
        layout.toCome = { x: x + 228, y: y + 12, w: 36, h: 92 };
        layout.bar = { x: x + 8, y: y - 8, w: 254 };
        layout.relics = [0, 1, 2].map((i) => ({ x: x + 176 + i * 28, y: y + 312, w: 24, h: 24 }));
        layout.panel = { x: x + 8, y: y + 304, w: 254, h: 128 };
        layout.health = { x: x + 14, y: y + 307 };
        layout.hand = { x: x + 16, y: y + 365 };
        layout.buttons = [0, 1, 2].map((i) => ({ x: x + 8 + i * 87, y: y + 442, w: 80, h: 26 }));
        return;
    }
    layout.cards = [0, 1, 2, 3].map((i) => cardAt(x + 76 + i * 86, y + 32));
    layout.deck = { x: x + 14, y: y + 48 };
    layout.avoided = { x: x + 6, y: y + 158, across: 2, most: 8 };
    layout.toCome = { x: x + 422, y: y + 32, w: 48, h: 92 };
    layout.bar = { x: x + 14, y: y + 7, w: 454 };
    layout.relics = [0, 1, 2].map((i) => ({
        x: x + 421 + (i % 2) * 27,
        y: y + 130 + math.flr(i / 2) * 28,
        w: 24,
        h: 24,
    }));
    layout.panel = { x: x + 76, y: y + 188, w: 334, h: 74 };
    layout.health = { x: x + 84, y: y + 192 };
    layout.hand = { x: x + 230, y: y + 193 };
    layout.buttons = [0, 1, 2].map((i) => ({ x: x + 422, y: y + 188 + i * 26, w: 48, h: 21 }));
}

export function updateLayout(): void {
    const w = sys.width();
    const h = sys.height();
    if (w !== layout.w || h !== layout.h) place(w, h);
}

export const isIn = (x: number, y: number, rect: Rect): boolean =>
    x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
