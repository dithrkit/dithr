// The pack: the list of what the player carries, over the floor and the journal, with
// what the chosen item is and what can be done with it.
//
// Keys: a letter chooses an item, the arrows move up and down, Enter or Space uses it
// (drinks, reads, zaps, wields or wears), Tab throws a potion, Backspace drops it and
// Escape closes the pack.
// On a pad Right goes from the list to the buttons.
// The mouse and a finger choose a row and press the buttons; a finger drags a list
// too long to show whole.
//
// The list and the buttons are the SDK's own controls, `uikit`. They are called where
// drawing is done, so what they give is kept until the next update.

import * as uikit from '@dithrkit/sdk/uikit';
import * as C from './colours';
import { game } from './game';
import { canEnchant, Item, itemAbout, itemName, PACK_SIZE, unknown } from './items';
import { text } from './lang';
import { heading, headingWidth, print, printWrapped, wrapHeight } from './letters';
import { capital } from './text/facts';
import { hit } from './touch';

/** Why the pack is open: to look and use, or to choose an item for a scroll. */
export type Purpose =
    { kind: 'browse' } | { kind: 'enchant'; scroll: Item } | { kind: 'identify'; scroll: Item };

export type PackAction =
    | { kind: 'none' }
    | { kind: 'close' }
    | { kind: 'use'; item: Item }
    | { kind: 'drop'; item: Item }
    | { kind: 'throw'; item: Item }
    | { kind: 'choose'; item: Item };

export interface Pack {
    purpose: Purpose;
    sel: number;
    /** What the list or a button gave as it was drawn, for the next update. */
    asked: PackAction;
    /** A finger on the list: which one, how far it has dragged, and where that scrolls to. */
    drag: { id: number; moved: number; pos: number } | null;
}

interface Parts {
    header: DithrRect;
    list: DithrRect;
    detail: DithrRect;
    buttons: { id: 'use' | 'throw' | 'drop' | 'close'; label: string; rect: DithrRect }[];
    rowH: number;
}

const HEADER_H = 13;
/** The id of the list among the controls. */
const LIST = 'pack';

export function openPack(purpose: Purpose): Pack {
    const p: Pack = { purpose, sel: 0, asked: { kind: 'none' }, drag: null };
    const first = game.pack.findIndex((it) => eligible(p, it));
    p.sel = Math.max(0, first);
    uikit.scrollTo(LIST, 0);
    uikit.setFocus(LIST);
    return p;
}

/** Whether an item can be chosen for what the pack is open for. */
function eligible(p: Pack, it: Item): boolean {
    if (p.purpose.kind === 'enchant') return canEnchant(it);
    if (p.purpose.kind === 'identify') return it !== p.purpose.scroll && unknown(it);
    // A key is used by walking into its door, and the Ember only carried
    return it.kind.category !== 'key' && it.kind.category !== 'relic';
}

const canThrow = (it: Item): boolean => it.kind.category === 'potion';
const canDrop = (it: Item): boolean => it.kind.category !== 'relic';

function useLabel(p: Pack, it: Item): string {
    if (p.purpose.kind !== 'browse') return text.uses[p.purpose.kind];
    switch (it.kind.category) {
        case 'potion':
            return text.uses.drink;
        case 'scroll':
            return text.uses.read;
        case 'staff':
            return text.uses.zap;
        case 'weapon':
            return game.weapon === it ? text.uses.putAway : text.uses.wield;
        case 'armour':
            return game.armour === it ? text.uses.takeOff : text.uses.wear;
    }
}

function layoutPack(r: DithrRect, p: Pack, touching: boolean): Parts {
    const rowH = touching ? 20 : 18;
    const header = ui.rect(r.x, r.y, r.w, HEADER_H);
    const wide = r.w >= 330;
    const detailW = wide ? Math.min(170, math.flr(r.w * 0.42)) : r.w;
    const detailH = wide ? r.h - HEADER_H : Math.min(110, math.flr((r.h - HEADER_H) * 0.45));
    const list = wide
        ? ui.rect(r.x, r.y + HEADER_H, r.w - detailW, r.h - HEADER_H)
        : ui.rect(r.x, r.y + HEADER_H, r.w, r.h - HEADER_H - detailH);
    const detail = wide
        ? ui.rect(r.x + r.w - detailW, r.y + HEADER_H, detailW, detailH)
        : ui.rect(r.x, r.y + r.h - detailH, r.w, detailH);
    // Buttons along the foot of the detail
    const bh = touching ? 22 : 14;
    const item = game.pack[p.sel];
    const ids: Parts['buttons'] = [];
    if (item !== undefined && eligible(p, item))
        ids.push({ id: 'use', label: useLabel(p, item), rect: ui.rect(0, 0, 0, 0) });
    if (item !== undefined && p.purpose.kind === 'browse' && canThrow(item))
        ids.push({ id: 'throw', label: text.uses.throw, rect: ui.rect(0, 0, 0, 0) });
    if (item !== undefined && p.purpose.kind === 'browse' && canDrop(item))
        ids.push({ id: 'drop', label: text.uses.drop, rect: ui.rect(0, 0, 0, 0) });
    ids.push({
        id: 'close',
        label: p.purpose.kind === 'browse' ? text.uses.close : text.uses.cancel,
        rect: ui.rect(0, 0, 0, 0),
    });
    placeButtons(ids, ui.rect(detail.x + 5, detail.y + detail.h - bh - 5, detail.w - 10, bh));
    return { header, list, detail, buttons: ids, rowH };
}

/**
 * Place the buttons in a row: of one width where their labels allow it, or else each as wide as its
 * label needs. In a language with longer words, or on a narrow screen, there are two rows.
 */
function placeButtons(buttons: Parts['buttons'], row: DithrRect): void {
    const gap = 4;
    const count = buttons.length;
    const room = row.w - gap * (count - 1);
    const labels = buttons.map((b) => gfx.textWidth(b.label) + 4);
    const left = room - labels.reduce((a, b) => a + b, 0);
    if (left < 0 && count > 2) {
        placeButtons(buttons.slice(0, 2), { ...row, y: row.y - row.h - gap });
        placeButtons(buttons.slice(2), row);
        return;
    }
    const same = math.flr(room / count);
    const fits = Math.max(...labels) <= same;
    let x = row.x;
    buttons.forEach((b, n) => {
        const w = fits ? same : labels[n] + math.flr(left / count);
        b.rect = { x, y: row.y, w, h: row.h };
        x += w + gap;
    });
}

/** Take the pack's input for a frame, and say what the player chose to do. */
export function updatePack(p: Pack, r: DithrRect, touching: boolean): PackAction {
    const items = game.pack;
    const asked = p.asked;
    p.asked = { kind: 'none' };
    if (asked.kind !== 'none') return asked;

    // The keys that are the pack's own: the list and the buttons have the others
    const { list, rowH } = layoutPack(r, p, touching);
    const letters = letterKeys();
    for (let n = 0; n < Math.min(items.length, letters.length); n++) {
        if (!key.btnp(letters[n])) continue;
        p.sel = n;
        uikit.setFocus(LIST);
        showRow(n, rowH, list.h - 2);
    }
    const sel = items[p.sel];
    // After a press of the mouse the first key only shows the focus, but here the row shows
    if (sel !== undefined && input.btnp('confirm') && !uikit.focusShown() && eligible(p, sel))
        return use(p, sel);
    if (sel !== undefined && p.purpose.kind === 'browse') {
        if (key.btnp(key.BACKSPACE) && canDrop(sel)) return { kind: 'drop', item: sel };
        if (key.btnp(key.TAB) && canThrow(sel)) return { kind: 'throw', item: sel };
    }

    // A finger on the list: a tap chooses a row, a drag scrolls
    const most = Math.max(0, items.length * rowH - (list.h - 2));
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i) && hit(list, touch.x(i), touch.y(i)))
            p.drag = { id: i, moved: 0, pos: uikit.scrollPos(LIST) };
        if (p.drag === null || p.drag.id !== i || !touch.active(i)) continue;
        p.drag.moved += Math.abs(touch.dy(i));
        // Kept here with its fraction, which a slow drag is made of
        p.drag.pos = math.clamp(p.drag.pos - touch.dy(i), 0, most);
        uikit.scrollTo(LIST, p.drag.pos);
    }
    return { kind: 'none' };
}

/** Scroll the list so that a row shows, in a view `h` tall. */
function showRow(n: number, rowH: number, h: number): void {
    const pos = uikit.scrollPos(LIST);
    uikit.scrollTo(LIST, math.clamp(pos, (n + 1) * rowH - h, n * rowH));
}

function use(p: Pack, item: Item): PackAction {
    return p.purpose.kind === 'browse' ? { kind: 'use', item } : { kind: 'choose', item };
}

/** The keys a to t, one for each place in the pack. */
const letterKeys = (): number[] => [
    key.A,
    key.B,
    key.C,
    key.D,
    key.E,
    key.F,
    key.G,
    key.H,
    key.I,
    key.J,
    key.K,
    key.L,
    key.M,
    key.N,
    key.O,
    key.P,
    key.Q,
    key.R,
    key.S,
    key.T,
];

// ---------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------

/** Draw the pack, and keep what its list and its buttons gave for the next update. */
export function drawPack(p: Pack, r: DithrRect, touching: boolean): void {
    const parts = layoutPack(r, p, touching);
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.BLACK);
    gfx.rect(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.DARK_SLATE);

    // The header: what the pack is open for
    const h = parts.header;
    gfx.rectfill(h.x, h.y, h.x + h.w - 1, h.y + h.h - 1, C.NIGHT);
    const title =
        p.purpose.kind === 'enchant'
            ? text.enchantWhich
            : p.purpose.kind === 'identify'
              ? text.identifyWhich
              : text.pack(game.pack.length, PACK_SIZE);
    heading(title, h.x + 5, h.y, p.purpose.kind === 'browse' ? C.ORANGE : C.YELLOW);
    if (!touching) {
        const hint = text.packKeys;
        if (headingWidth(title) + gfx.textWidth(hint) + 20 < h.w)
            print(hint, h.x + h.w - 5 - gfx.textWidth(hint), h.y + 4, C.SLATE);
    }

    // The list
    uikit.begin({ nav: true });
    if (uikit.back()) p.asked = { kind: 'close' };
    drawList(p, ui.inset(parts.list, 1), parts.rowH, touching);

    // The chosen item
    const d = parts.detail;
    gfx.rectfill(d.x, d.y, d.x + d.w - 1, d.y + d.h - 1, C.NIGHT);
    if (d.w < r.w) gfx.line(d.x, d.y, d.x, d.y + d.h - 1, C.DARK_SLATE);
    else gfx.line(d.x, d.y, d.x + d.w - 1, d.y, C.DARK_SLATE);
    const it = game.pack[p.sel];
    if (it !== undefined) {
        const tx = d.x + 6;
        const tw = d.w - 12;
        let y = d.y + 6;
        const cap = capital(itemName(it));
        printWrapped(cap, tx, y, tw, C.PALE_YELLOW);
        y += wrapHeight(cap, tw) + 4;
        const about = itemAbout(it);
        const room = parts.buttons[0].rect.y - y - 4;
        gfx.clip(tx, y - 3, tw, Math.max(0, room + 3));
        printWrapped(about, tx, y, tw, C.PALE);
        gfx.clip();
    }
    for (const b of parts.buttons) {
        const kind = b.id === 'use' ? { kind: 'accent' as const } : {};
        if (!uikit.button(`pack-${b.id}`, b.rect, b.label, kind).pressed) continue;
        if (b.id === 'close') p.asked = { kind: 'close' };
        else if (b.id === 'use') p.asked = use(p, it);
        else p.asked = { kind: b.id, item: it };
    }
    uikit.end();
}

function drawList(p: Pack, box: DithrRect, rowH: number, touching: boolean): void {
    const drawRow = (n: number, row: DithrRect): void => {
        const it = game.pack[n];
        const ok = eligible(p, it);
        const ty = row.y + math.flr((rowH - 6) / 2);
        print(`${String.fromCharCode(97 + n)})`, row.x + 3, ty, ok ? C.STONE : C.SLATE);
        drawItemSprite(it, row.x + 15, row.y + math.flr((rowH - 16) / 2));
        const worn = it === game.weapon ? text.inHand : it === game.armour ? text.worn : '';
        print(`${itemName(it)}${worn}`, row.x + 35, ty, ok ? C.PALE : C.SLATE);
    };
    const res = uikit.list(LIST, box, game.pack.length, p.sel, drawRow, { rowH });

    // A finger chooses as it is lifted, unless it has scrolled
    if (res.pressed === null) p.sel = res.chosen;
    else if (!touching) p.sel = res.pressed;
    if (touching && res.clicked !== null && (p.drag?.moved ?? 0) < 4) p.sel = res.clicked;

    const it = game.pack[p.sel];
    if (it !== undefined && res.opened && !touching && eligible(p, it)) p.asked = use(p, it);
}

/** An item's sprite: a potion's liquid and a staff's orb drawn in their own colour. */
export function drawItemSprite(it: Item, x: number, y: number): void {
    withItemColours(it, () => gfx.spr(it.kind.sprite, x, y));
}

/** Draw with an item's own colour, and its darker shade, in place of the sheet's two reds. */
export function withItemColours(it: Item, draw: () => void): void {
    const k = it.kind;
    const colour = k.category === 'potion' ? game.looks[k.id].colour : k.colour;
    if (colour !== undefined) {
        gfx.pal(C.RED, colour);
        gfx.pal(C.DARK_RED, C.DIM[colour]);
    }
    draw();
    gfx.pal(C.RED, C.RED);
    gfx.pal(C.DARK_RED, C.DARK_RED);
}
