// The pack: the list of what the player carries, over the floor and the journal, with
// what the chosen item is and what can be done with it.
//
// Keys: a letter chooses an item, the arrows move up and down, Enter or Space uses it
// (drinks, reads, zaps, wields or wears), Tab throws a potion, Backspace drops it and
// Escape closes the pack.
// The mouse and a finger choose a row and press the buttons; a finger drags a list
// too long to show whole.

import * as C from './colours';
import { game } from './game';
import { canEnchant, Item, itemAbout, itemName, PACK_SIZE, unknown } from './items';
import { hit } from './touch';

/** Why the pack is open: to look and use, or to choose an item for a scroll. */
export type Purpose =
    | { kind: 'browse' }
    | { kind: 'enchant'; scroll: Item }
    | { kind: 'identify'; scroll: Item };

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
    scroll: number;
    /** A finger on the list: where it went down, and how far it has dragged. */
    drag: { id: number; moved: number } | null;
}

interface Parts {
    header: DithrRect;
    list: DithrRect;
    detail: DithrRect;
    buttons: { id: 'use' | 'throw' | 'drop' | 'close'; label: string; rect: DithrRect }[];
    rowH: number;
}

const HEADER_H = 13;

export function openPack(purpose: Purpose): Pack {
    const p: Pack = { purpose, sel: 0, scroll: 0, drag: null };
    const first = game.pack.findIndex((it) => eligible(p, it));
    p.sel = Math.max(0, first);
    return p;
}

/** Whether an item can be chosen for what the pack is open for. */
function eligible(p: Pack, it: Item): boolean {
    if (p.purpose.kind === 'enchant') return canEnchant(it);
    if (p.purpose.kind === 'identify') return it !== p.purpose.scroll && unknown(it);
    // A key is used by walking into its door, and the Ember only carried
    return it.kind.category !== 'key' && it.kind.category !== 'relic';
}

function useLabel(p: Pack, it: Item): string {
    if (p.purpose.kind !== 'browse') return p.purpose.kind === 'enchant' ? 'ENCHANT' : 'IDENTIFY';
    switch (it.kind.category) {
        case 'potion':
            return 'DRINK';
        case 'scroll':
            return 'READ';
        case 'staff':
            return 'ZAP';
        case 'weapon':
            return game.weapon === it ? 'PUT AWAY' : 'WIELD';
        case 'armour':
            return game.armour === it ? 'TAKE OFF' : 'WEAR';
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
    const bh = touching ? 22 : 13;
    const gap = 4;
    const item = game.pack[p.sel];
    const ids: Parts['buttons'] = [];
    if (item !== undefined && eligible(p, item))
        ids.push({ id: 'use', label: useLabel(p, item), rect: ui.rect(0, 0, 0, 0) });
    if (item !== undefined && p.purpose.kind === 'browse' && item.kind.category === 'potion')
        ids.push({ id: 'throw', label: 'THROW', rect: ui.rect(0, 0, 0, 0) });
    if (item !== undefined && p.purpose.kind === 'browse' && item.kind.category !== 'relic')
        ids.push({ id: 'drop', label: 'DROP', rect: ui.rect(0, 0, 0, 0) });
    ids.push({
        id: 'close',
        label: p.purpose.kind === 'browse' ? 'CLOSE' : 'CANCEL',
        rect: ui.rect(0, 0, 0, 0),
    });
    const inner = detail.w - 10;
    const bw = math.flr((inner - gap * (ids.length - 1)) / ids.length);
    ids.forEach((b, n) => {
        b.rect = ui.rect(detail.x + 5 + n * (bw + gap), detail.y + detail.h - bh - 5, bw, bh);
    });
    return { header, list, detail, buttons: ids, rowH };
}

/** Take the pack's input for a frame, and say what the player chose to do. */
export function updatePack(p: Pack, r: DithrRect, touching: boolean): PackAction {
    const parts = layoutPack(r, p, touching);
    const items = game.pack;
    const sel = items[p.sel];

    // Keys
    if (input.btnp('cancel')) return { kind: 'close' };
    const letters = letterKeys();
    for (let n = 0; n < Math.min(items.length, letters.length); n++) {
        if (key.btnp(letters[n])) select(p, parts, n);
    }
    if (key.btnr(key.UP)) select(p, parts, Math.max(0, p.sel - 1));
    if (key.btnr(key.DOWN)) select(p, parts, Math.min(items.length - 1, p.sel + 1));
    if (sel !== undefined && (key.btnp(key.ENTER) || key.btnp(key.SPACE))) {
        if (eligible(p, sel)) return use(p, sel);
    }
    if (sel !== undefined && p.purpose.kind === 'browse' && key.btnp(key.BACKSPACE))
        return { kind: 'drop', item: sel };
    if (sel?.kind.category === 'potion' && p.purpose.kind === 'browse' && key.btnp(key.TAB))
        return { kind: 'throw', item: sel };

    // The mouse wheel, and a mouse click on a row
    const content = items.length * parts.rowH;
    const s = ui.scroll('pack', parts.list, p.scroll, { size: parts.list.h - 2, content });
    p.scroll = s.pos;
    if (!touching && mouse.btnp(mouse.LEFT)) {
        const n = rowAt(p, parts, mouse.x(), mouse.y());
        if (n >= 0) p.sel = n;
    }

    // Buttons, by mouse or finger
    for (const b of parts.buttons) {
        if (ui.press(`pack-${b.id}`, b.rect).clicked || tapped(b.rect)) {
            const item = game.pack[p.sel];
            if (b.id === 'close') return { kind: 'close' };
            if (item === undefined) continue;
            if (b.id === 'use') return use(p, item);
            if (b.id === 'throw') return { kind: 'throw', item };
            return { kind: 'drop', item };
        }
    }

    // A finger on the list: a tap chooses a row, a drag scrolls
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i) && hit(parts.list, touch.x(i), touch.y(i)))
            p.drag = { id: i, moved: 0 };
        if (p.drag === null || p.drag.id !== i) continue;
        if (touch.active(i)) {
            p.drag.moved += Math.abs(touch.dy(i));
            p.scroll = math.clamp(
                p.scroll - touch.dy(i),
                0,
                Math.max(0, content - parts.list.h + 2),
            );
        }
        if (touch.released(i)) {
            if (p.drag.moved < 4) {
                const n = rowAt(p, parts, touch.x(i), touch.y(i));
                if (n >= 0) p.sel = n;
            }
            p.drag = null;
        }
    }
    return { kind: 'none' };
}

function use(p: Pack, item: Item): PackAction {
    return p.purpose.kind === 'browse' ? { kind: 'use', item } : { kind: 'choose', item };
}

function tapped(r: DithrRect): boolean {
    for (let i = 0; i < touch.MAX_FINGERS; i++)
        if (touch.released(i) && hit(r, touch.x(i), touch.y(i))) return true;
    return false;
}

function rowAt(p: Pack, parts: Parts, x: number, y: number): number {
    if (!hit(parts.list, x, y)) return -1;
    const n = math.flr((y - parts.list.y - 1 + p.scroll) / parts.rowH);
    return n >= 0 && n < game.pack.length ? n : -1;
}

/** Choose a row, and scroll it into view. */
function select(p: Pack, parts: Parts, n: number): void {
    if (n < 0 || n >= game.pack.length) return;
    p.sel = n;
    const top = n * parts.rowH;
    const view = parts.list.h - 2;
    if (top < p.scroll) p.scroll = top;
    if (top + parts.rowH > p.scroll + view) p.scroll = top + parts.rowH - view;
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

export function drawPack(p: Pack, r: DithrRect, touching: boolean): void {
    const parts = layoutPack(r, p, touching);
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.BLACK);
    gfx.rect(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.DARK_SLATE);

    // The header: what the pack is open for
    const h = parts.header;
    gfx.rectfill(h.x, h.y, h.x + h.w - 1, h.y + h.h - 1, C.NIGHT);
    const title =
        p.purpose.kind === 'enchant'
            ? 'Enchant which item?'
            : p.purpose.kind === 'identify'
              ? 'Identify which item?'
              : `PACK  ${game.pack.length}/${PACK_SIZE}`;
    gfx.print(title, h.x + 5, h.y + 4, p.purpose.kind === 'browse' ? C.ORANGE : C.YELLOW);
    if (!touching) {
        const hint = 'Letter: choose  Enter: use  Tab: throw  Esc: close';
        if (gfx.textWidth(title) + gfx.textWidth(hint) + 20 < h.w)
            gfx.print(hint, h.x + h.w - 5 - gfx.textWidth(hint), h.y + 4, C.SLATE);
    }

    // The list
    const l = parts.list;
    gfx.clip(l.x + 1, l.y + 1, l.w - 2, l.h - 2);
    game.pack.forEach((it, n) => {
        const y = l.y + 1 + n * parts.rowH - p.scroll;
        if (y + parts.rowH < l.y || y > l.y + l.h) return;
        const ok = eligible(p, it);
        if (n === p.sel) gfx.rectfill(l.x + 1, y, l.x + l.w - 2, y + parts.rowH - 1, C.DARK_SLATE);
        const ty = y + math.flr((parts.rowH - 6) / 2);
        const sy = y + math.flr((parts.rowH - 16) / 2);
        gfx.print(`${String.fromCharCode(97 + n)})`, l.x + 4, ty, ok ? C.STONE : C.DARK_SLATE);
        drawItemSprite(it, l.x + 16, sy);
        const worn = it === game.weapon ? ' (in hand)' : it === game.armour ? ' (worn)' : '';
        gfx.print(`${itemName(it)}${worn}`, l.x + 36, ty, ok ? C.PALE : C.SLATE);
    });
    gfx.clip();
    if (game.pack.length * parts.rowH > l.h) {
        // A thin bar says how far down the list is scrolled
        const total = game.pack.length * parts.rowH;
        const barH = Math.max(6, math.flr((l.h * l.h) / total));
        const barY = l.y + math.flr(((l.h - barH) * p.scroll) / Math.max(1, total - l.h));
        gfx.rectfill(l.x + l.w - 3, barY, l.x + l.w - 2, barY + barH - 1, C.SLATE);
    }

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
        const name = itemName(it);
        const cap = name[0].toUpperCase() + name.slice(1);
        gfx.printWrapped(cap, tx, y, tw, C.PALE_YELLOW);
        y += gfx.textWrapHeight(cap, tw) + 4;
        const about = itemAbout(it);
        const room = parts.buttons[0].rect.y - y - 4;
        gfx.clip(tx, y, tw, Math.max(0, room));
        gfx.printWrapped(about, tx, y, tw, C.PALE);
        gfx.clip();
    }
    for (const b of parts.buttons) {
        const q = b.rect;
        const hot = !touching && ui.press(`pack-${b.id}-hover`, q).hover;
        gfx.rectfill(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, hot ? C.ORANGE_RED : C.DARK_RED);
        gfx.rect(q.x, q.y, q.x + q.w - 1, q.y + q.h - 1, C.ORANGE);
        const tx = math.flr(q.x + q.w / 2 - gfx.textWidth(b.label) / 2);
        gfx.print(b.label, tx, math.flr(q.y + q.h / 2 - 3), C.PALE_YELLOW);
    }
}

/** An item's sprite: a potion's liquid and a staff's orb drawn in their own colour. */
export function drawItemSprite(it: Item, x: number, y: number): void {
    const k = it.kind;
    if (k.category === 'potion') gfx.pal(C.RED, game.looks[k.id].colour);
    if (k.category === 'staff') gfx.pal(C.RED, k.colour);
    gfx.spr(k.sprite, x, y);
    gfx.pal(C.RED, C.RED);
}
