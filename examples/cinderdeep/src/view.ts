// Drawing a turn: the floor, the sidebar and the message log.
//
// The whole floor always fits, as in Brogue: it is 50x28 cells of 8 pixels, 400x224,
// and never scrolls on a screen held sideways. The screen is at least 480x270, and in
// expand mode a larger window gives a larger one; the room left over goes to the
// sidebar and the log, laid out with ui.layout. Held upright, the floor scrolls
// sideways under the player instead.

import * as C from './colours';
import { floor, game, Message, monstersInView, sees, wardenNews } from './game';
import {
    FloorItem,
    hasEmber,
    Item,
    itemAbout,
    itemAt,
    itemName,
    playerArmour,
    weaponDamage,
} from './items';
import { drawItemSprite } from './pack';
import {
    F_DOOR,
    H,
    idx,
    isWall,
    Point,
    S_ALLY,
    S_ALTAR,
    S_CAGE,
    S_DEEP_2,
    S_DOOR_OPEN,
    S_EMBERS,
    S_FIRE,
    S_HEARTH_2,
    S_PLAYER,
    S_SHACKLES,
    S_WARDEN_DOUSED,
    S_WALL_FACE,
    S_WALL_MOSS,
    T_ALTAR,
    T_ASH,
    T_BONES,
    T_CAGE,
    T_DEEP,
    T_DOOR,
    T_DOWN,
    T_EXIT,
    T_GRASS,
    T_GRASS2,
    T_HEARTH,
    T_PEBBLE,
    T_RUBBLE,
    T_SHALLOW,
    T_UP,
    T_VAULT_DOOR,
    T_VAULT_FLOOR,
    T_VENT,
    T_WALL,
    tileAt,
    tileHas,
    TILE,
    W,
} from './level';
import { drawFx, shakeOffset } from './fx';
import { aName, doused, Monster, monsterAt, seenAs } from './monsters';
import { hashCell } from './rng';

export const MAP_W = W * TILE;
export const MAP_H = H * TILE;
const LINE = 7;
// Cells this close to the player are in the lantern's full light
const LANTERN = 5;
// And the Ember's, when it is carried
const EMBER_LIGHT = 8;
const S_EMBER = 59;

/**
 * Where everything goes on the screen. `side` is the sidebar of a keyboard and mouse
 * game held sideways; `status` the strip that names the depth and health elsewhere, with
 * `pad` and `buttons` for the touch controls.
 */
export interface Layout {
    kind: 'desk' | 'tall' | 'handheld';
    map: DithrRect;
    log: DithrRect;
    side: DithrRect | null;
    status: DithrRect | null;
    pad: DithrRect | null;
    buttons: DithrRect | null;
    /** Where cell 0, 0 of the floor is drawn. */
    ox: number;
    oy: number;
}

const STATUS_H = 15;
// The journal of a touch screen: its last four lines
export const LOG_SHORT = 4 * LINE + 5;

/**
 * Lay the screen out. Sideways with a keyboard and mouse: the floor, the log under it and
 * a sidebar. Upright: a status strip, the floor, then the log, which with a touch screen
 * keeps to four lines above the controls. Sideways with a touch screen, as a handheld
 * console: the d-pad left of the floor, the status and the buttons right of it.
 */
export function layout(sw: number, sh: number, focus: Point, touching: boolean): Layout {
    const wide = sw >= sh;
    let kind: Layout['kind'] = 'desk';
    let spec: DithrUiNode;
    if (!wide) {
        kind = 'tall';
        spec = {
            dir: 'col',
            children: touching
                ? [
                      { id: 'status', h: STATUS_H },
                      { id: 'map', h: MAP_H },
                      { id: 'log', grow: 1, minH: LOG_SHORT },
                      {
                          id: 'controls',
                          h: Math.max(90, Math.min(150, sh - STATUS_H - MAP_H - LOG_SHORT)),
                          dir: 'row',
                          pad: [4, 6, 6, 6],
                          gap: 8,
                          children: [
                              { id: 'pad', grow: 1, basis: 0 },
                              { id: 'buttons', grow: 1, basis: 0 },
                          ],
                      },
                  ]
                : [
                      { id: 'status', h: STATUS_H },
                      { id: 'map', h: MAP_H },
                      { id: 'log', grow: 1 },
                  ],
        };
    } else if (touching) {
        kind = 'handheld';
        const sideW = Math.max(90, math.flr((sw - MAP_W) / 2));
        spec = {
            dir: 'row',
            children: [
                { id: 'pad', w: sideW },
                {
                    dir: 'col',
                    grow: 1,
                    children: [
                        { id: 'map', h: Math.min(MAP_H, sh - LOG_SHORT) },
                        { id: 'log', grow: 1 },
                    ],
                },
                {
                    dir: 'col',
                    w: sideW,
                    children: [
                        { id: 'status', h: 44 },
                        { id: 'buttons', grow: 1 },
                    ],
                },
            ],
        };
    } else {
        spec = {
            dir: 'row',
            children: [
                {
                    dir: 'col',
                    w: MAP_W,
                    children: [
                        { id: 'map', h: MAP_H },
                        { id: 'log', grow: 1 },
                    ],
                },
                { id: 'side', grow: 1 },
            ],
        };
    }
    const r = ui.layout(ui.rect(0, 0, sw, sh), spec);
    const m = r.map;
    // A view smaller than the floor follows the player
    const ox =
        m.w >= MAP_W
            ? m.x + math.flr((m.w - MAP_W) / 2)
            : m.x - math.clamp(math.flr(focus.x + TILE / 2 - m.w / 2), 0, MAP_W - m.w);
    const oy =
        m.h >= MAP_H
            ? m.y
            : m.y - math.clamp(math.flr(focus.y + TILE / 2 - m.h / 2), 0, MAP_H - m.h);
    return {
        kind,
        map: m,
        log: r.log,
        side: r.side ?? null,
        status: r.status ?? null,
        pad: r.pad ? (kind === 'handheld' ? edgeInset(r.pad, 'left') : r.pad) : null,
        buttons: r.buttons
            ? kind === 'handheld'
                ? edgeInset(r.buttons, 'right')
                : r.buttons
            : null,
        ox,
        oy,
    };
}

/**
 * The place of a handheld's controls: a margin at the screen's edge and above and below,
 * none beside the floor, so that on a narrow phone the keys are as large as they can be.
 */
function edgeInset(r: DithrRect, edge: 'left' | 'right'): DithrRect {
    const outer = 4;
    return ui.rect(edge === 'left' ? r.x + outer : r.x, r.y + 6, r.w - outer, r.h - 14);
}

// ---------------------------------------------------------------------
// The floor
// ---------------------------------------------------------------------

/** The sprite that shows a tile in a cell. Walls show their face above an open cell. */
function spriteFor(x: number, y: number, tile: number): number {
    const f = floor();
    if (tile === T_WALL) {
        if (isWall(tileAt(f, x, y + 1))) return T_WALL - 1;
        return hashCell(x, y, f.depth) % 6 === 0 ? S_WALL_MOSS : S_WALL_FACE;
    }
    if (tileHas(tile, F_DOOR) && x === game.x && y === game.y) return S_DOOR_OPEN;
    // Deep water moves: each cell between two frames, out of step with its neighbours
    if (tile === T_DEEP && (math.flr(sys.time() * 1.5) + hashCell(x, y, 3)) % 2 === 1)
        return S_DEEP_2;
    // A cage stands over an altar, and is drawn over what lies on it
    if (tile === T_CAGE) return S_ALTAR;
    if (tile === T_HEARTH && math.flr(sys.time() * 4) % 2 === 1) return S_HEARTH_2;
    return tile - 1;
}

export function drawFloor(
    lay: Layout,
    playerPx: Point,
    hover: Point | null,
    routeCells: Point[],
    slide: number,
): void {
    const f = floor();
    gfx.clip(lay.map.x, lay.map.y, lay.map.w, lay.map.h);
    const shake = shakeOffset();
    lay = { ...lay, ox: lay.ox + shake.x, oy: lay.oy + shake.y };

    // Remembered cells, in the dark blues of memory
    for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.MEMORY[c]);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            const t = f.seen[i];
            if (t === 0 || game.visible[i] === 1) continue;
            gfx.spr(spriteFor(x, y, t), lay.ox + x * TILE, lay.oy + y * TILE);
        }
    }
    // Items are remembered where they were seen
    for (const fi of f.items) {
        if (fi.spotted && game.visible[idx(fi.x, fi.y)] === 0)
            gfx.spr(fi.item.kind.sprite, lay.ox + fi.x * TILE, lay.oy + fi.y * TILE);
    }
    drawOver(lay, false);
    gfx.pal();

    // What the player sees: bright near the lantern, a shade darker beyond its reach
    const ember = hasEmber();
    const reach = game.effects.darkness > 0 ? (ember ? 3 : 2) : ember ? EMBER_LIGHT : LANTERN;
    const near = reach * reach;
    for (let pass = 0; pass < 2; pass++) {
        if (pass === 0) for (let c = 1; c < C.DIM.length; c++) gfx.pal(c, C.DIM[c]);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const i = idx(x, y);
                if (game.visible[i] === 0) continue;
                const d = (x - game.x) * (x - game.x) + (y - game.y) * (y - game.y);
                if (d <= near !== (pass === 1)) continue;
                gfx.spr(spriteFor(x, y, f.tiles[i]), lay.ox + x * TILE, lay.oy + y * TILE);
            }
        }
        gfx.pal();
    }

    // Items in sight
    for (const fi of f.items) {
        if (game.visible[idx(fi.x, fi.y)] === 1)
            drawItemSprite(fi.item, lay.ox + fi.x * TILE, lay.oy + fi.y * TILE);
    }
    drawOver(lay, true);

    // Fire and gas in sight
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (game.visible[i] === 0) continue;
            const px = lay.ox + x * TILE;
            const py = lay.oy + y * TILE;
            if (f.fire[i] > 0) drawFlame(px, py, x, y);
            drawGas(f.methane[i], px, py, C.PURPLE);
            drawGas(f.caustic[i], px, py, C.LIGHT_GREEN);
        }
    }

    // The route the mouse points at
    for (const c of routeCells) {
        const px = lay.ox + c.x * TILE;
        const py = lay.oy + c.y * TILE;
        gfx.fillp(0x5a5a);
        gfx.rectfill(px + 2, py + 2, px + 5, py + 5, C.YELLOW);
        gfx.fillp(0);
    }
    if (hover !== null) {
        const px = lay.ox + hover.x * TILE;
        const py = lay.oy + hover.y * TILE;
        gfx.rect(px, py, px + TILE - 1, py + TILE - 1, C.YELLOW);
    }

    // The monsters in sight, sliding from where they were, and with telepathy those out of
    // sight too, in purple
    for (const m of f.monsters) {
        const seen = sees(m.x, m.y);
        if (!seen && game.effects.telepathy <= 0) continue;
        const px = lay.ox + math.round(math.lerp(m.fromX * TILE, m.x * TILE, slide));
        const py = lay.oy + math.round(math.lerp(m.fromY * TILE, m.y * TILE, slide));
        if (seen) {
            drawMonster(m, px, py);
        } else {
            for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, c === 8 ? C.WHITE : 29);
            gfx.spr(m.kind.sprite, lay.ox + m.x * TILE, lay.oy + m.y * TILE);
            gfx.pal();
        }
    }

    // The player, the lantern flickering now and then
    const frame = math.flr(sys.time() * 6) % 7 === 0 ? 1 : 0;
    gfx.spr(S_PLAYER + frame, lay.ox + playerPx.x, lay.oy + playerPx.y);
    if (game.burning > 0) drawFlame(lay.ox + playerPx.x, lay.oy + playerPx.y - 3, game.x, game.y);
    drawFx(lay.ox, lay.oy);
    gfx.clip();
}

/**
 * What stands over the floor and its items: the cages of a vault, and the embers the Warden
 * fell into. In sight, or remembered.
 */
function drawOver(lay: Layout, inSight: boolean): void {
    const f = floor();
    const shown = (x: number, y: number): boolean =>
        inSight ? sees(x, y) : f.seen[idx(x, y)] !== 0 && !sees(x, y);
    if (f.vault !== null) {
        for (const a of f.vault.altars) {
            const t = inSight ? f.tiles[idx(a.x, a.y)] : f.seen[idx(a.x, a.y)];
            if (t === T_CAGE && shown(a.x, a.y))
                gfx.spr(S_CAGE, lay.ox + a.x * TILE, lay.oy + a.y * TILE);
        }
    }
    const e = f.embers;
    if (e !== null && shown(e.x, e.y)) {
        // The embers glow brighter as the Warden's time to rise comes near
        const soon = e.turn - game.turn < 20 && math.flr(sys.time() * 6) % 2 === 0;
        if (soon && inSight) gfx.pal(C.DARK_RED, C.ORANGE_RED);
        gfx.spr(S_EMBERS, lay.ox + e.x * TILE, lay.oy + e.y * TILE);
        if (soon && inSight) gfx.pal();
    }
}

function drawMonster(m: Monster, px: number, py: number): void {
    if (m.flash > 0) for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.WHITE);
    // A spirit blade about to fade flickers
    const fading = m.expires - game.turn <= 3 && math.flr(sys.time() * 10) % 2 === 0;
    const sprite =
        doused(m) && game.effects.hallucination <= 0 ? S_WARDEN_DOUSED : seenAs(m).sprite;
    if (!fading) gfx.spr(sprite, px, py);
    gfx.pal();
    if (m.state === 'captive') gfx.spr(S_SHACKLES, px, py);
    if (m.ally) gfx.spr(S_ALLY, px, py - 1);
    if (m.burning > 0) drawFlame(px, py - 3, m.x, m.y);
    if (m.state === 'sleep') {
        // A z that rises and comes again
        const t = (sys.time() * 0.8 + m.id * 0.37) % 1;
        gfx.print('z', px + 6, py - 2 - math.flr(t * 5), t < 0.8 ? C.LIGHT_STONE : C.STONE);
    }
}

/** Flames over a cell, flickering between two frames. */
function drawFlame(px: number, py: number, x: number, y: number): void {
    const frame = (math.flr(sys.time() * 8) + hashCell(x, y, 5)) % 2;
    gfx.spr(S_FIRE + frame, px, py);
}

const GAS_PATTERNS = [0x8421, 0x5a5a, 0xedb7];

/** Gas over a cell, thicker the more of it there is. */
function drawGas(amount: number, px: number, py: number, col: number): void {
    if (amount < 0.5) return;
    const level = amount < 4 ? 0 : amount < 15 ? 1 : 2;
    gfx.fillp(GAS_PATTERNS[level]);
    gfx.rectfill(px, py, px + TILE - 1, py + TILE - 1, col);
    gfx.fillp(0);
}

/** Monsters lose the flash of a hit over time. */
export function updateMonsterFlash(dt: number): void {
    for (const m of floor().monsters) if (m.flash > 0) m.flash -= dt;
}

/** A dithered fade over the floor: 1 is black, 0 is clear. */
export function drawFade(lay: Layout, amount: number): void {
    const patterns = [0x0000, 0x0401, 0x5a5a, 0xfbfe, 0xffff];
    const level = math.clamp(math.round(amount * 4), 0, 4);
    if (level === 0) return;
    gfx.fillp(patterns[level]);
    gfx.rectfill(
        lay.map.x,
        lay.map.y,
        lay.map.x + lay.map.w - 1,
        lay.map.y + lay.map.h - 1,
        C.BLACK,
    );
    gfx.fillp(0);
}

// ---------------------------------------------------------------------
// The sidebar
// ---------------------------------------------------------------------

const NAMES: Record<number, string> = {
    [T_WALL]: 'A wall of rough stone.',
    [T_DOOR]: 'A wooden door. It opens as you walk into it.',
    [T_DOWN]: 'Stairs going down, deeper into Cinderdeep.',
    [T_UP]: 'Stairs going up, the way you came.',
    [T_EXIT]: 'The way out, to daylight. Only with the Ember.',
    [T_GRASS]: 'Pale grass, grown without sun.',
    [T_GRASS2]: 'Pale grass, grown without sun.',
    [T_RUBBLE]: 'Rubble from the ceiling.',
    [T_BONES]: 'Old bones. Someone got this far.',
    [T_PEBBLE]: 'The stone floor.',
    [T_ASH]: 'Ash, where something burned.',
    [T_SHALLOW]: 'Shallow water. It puts out fire.',
    [T_DEEP]: 'Deep water. You can swim it, but things may slip from your pack.',
    [T_VENT]: 'A vent in the floor. Methane seeps from it.',
    [T_VAULT_FLOOR]: 'The floor of a vault, laid with care.',
    [T_VAULT_DOOR]: 'An iron door, locked. Its key lies somewhere on this floor.',
    [T_ALTAR]: 'An altar. Of the three in a vault, you may take from one.',
    [T_CAGE]: 'A cage over an altar. Put back what you took to lift it.',
    [T_HEARTH]: 'The hearth. Its fire has burned since before the first floor was dug.',
};

export function describe(cell: Point): string {
    const f = floor();
    const i = idx(cell.x, cell.y);
    if (cell.x === game.x && cell.y === game.y) return 'You, with your lantern.';
    const m = monsterAt(f, cell.x, cell.y);
    if (m !== undefined && sees(m.x, m.y)) {
        const k = seenAs(m);
        const what = m.ally
            ? 'your ally'
            : m.state === 'captive'
              ? 'in shackles. Walk into it twice to free it, and it will fight for you'
              : m.state === 'sleep'
                ? 'asleep'
                : m.state === 'wander'
                  ? 'wandering'
                  : m.state === 'flee'
                    ? 'running away'
                    : doused(m)
                      ? 'doused, and slowed'
                      : 'hunting you';
        const name = capital(aName(k));
        if (game.effects.hallucination > 0) return `${name}, ${what}. Or is it?`;
        const carrying = m.carried !== null ? ` It has your ${itemName(m.carried, false)}!` : '';
        return `${name}, ${what}. ${k.about} It hits for ${k.dmg[0]}-${k.dmg[1]}.${carrying}`;
    }
    const t = f.seen[i];
    if (t === 0) return 'You have not seen what is there.';
    const fi = itemAt(f, cell.x, cell.y);
    if (fi !== undefined && fi.spotted) {
        const name = `${capital(itemName(fi.item))}.`;
        return sees(cell.x, cell.y) ? `${name} ${itemAbout(fi.item)}` : `${name} (remembered)`;
    }
    const e = f.embers;
    const name =
        e !== null && e.x === cell.x && e.y === cell.y
            ? 'A heap of glowing embers. The Warden will rise from them.'
            : (NAMES[t] ?? 'The stone floor.');
    if (!sees(cell.x, cell.y)) return `${name} (remembered)`;
    // What is in the air, or burning, comes first
    const over: string[] = [];
    if (f.fire[i] > 0) over.push('Flames!');
    if (f.caustic[i] >= 0.5) over.push('Caustic gas: it poisons.');
    if (f.methane[i] >= 0.5) over.push('Methane: it explodes if lit.');
    return [...over, name].join(' ');
}

function capital(text: string): string {
    return text[0].toUpperCase() + text.slice(1);
}

export function drawSide(lay: Layout, hoverText: string): void {
    const r = lay.side;
    if (r === null) return;
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.NIGHT);
    gfx.line(r.x, r.y, r.x, r.y + r.h - 1, C.DARK_SLATE);
    const x = r.x + 5;
    const w = r.w - 10;
    let y = r.y + 5;

    gfx.print('CINDERDEEP', x, y, C.ORANGE);
    y += 10;
    gfx.print(`Depth ${game.depth} of 8`, x, y, C.PALE);
    y += 9;
    if (hasEmber()) {
        gfx.spr(S_EMBER, x - 1, y - 1);
        gfx.print('The Ember', x + 9, y, C.YELLOW);
        y += 8;
        const news = wardenNews();
        if (news !== '') {
            gfx.print(news, x, y, news.endsWith('!') ? C.ORANGE_RED : C.ORANGE);
            y += 9;
        }
    }

    // Health
    gfx.print('Health', x, y, C.LIGHT_STONE);
    const hp = `${game.hp}/${game.maxHp}`;
    gfx.print(hp, x + w - gfx.textWidth(hp), y, C.PALE);
    y += 7;
    gfx.rectfill(x, y, x + w - 1, y + 2, C.DARK_RED);
    gfx.rectfill(x, y, x + math.flr(((w - 1) * game.hp) / game.maxHp), y + 2, C.RED);
    y += 8;

    // What the player fights with, and what is on them
    y = drawGear(x, y, w);
    gfx.print(`Turn ${game.turn}`, x, y, C.STONE);
    y += 7;
    gfx.print(`Seed ${game.seed}`, x, y, C.STONE);
    y += 12;

    // The monsters in view, with their health, as in Brogue
    for (const m of monstersInView().slice(0, 6)) {
        if (y > r.y + r.h - 60) break;
        const k = seenAs(m);
        gfx.spr(k.sprite, x, y);
        const name = k.name;
        const hunting = !m.ally && (m.state === 'hunt' || m.state === 'flee');
        gfx.print(name, x + 11, y + 1, m.ally ? C.LIGHT_GREEN : hunting ? C.ORANGE : C.PALE);
        const barY = y + 9;
        gfx.rectfill(x, barY, x + w - 1, barY + 1, C.DARK_SLATE);
        gfx.rectfill(x, barY, x + math.flr(((w - 1) * m.hp) / m.maxHp), barY + 1, C.ORANGE_RED);
        // Its state, where there is room; the name's colour says it anyway
        const tag = m.ally
            ? 'ally'
            : m.state === 'captive'
              ? 'shackled'
              : doused(m)
                ? 'doused'
                : m.state === 'sleep'
                  ? 'asleep'
                  : m.state === 'wander'
                    ? 'wandering'
                    : m.state === 'flee'
                      ? 'fleeing'
                      : 'hunting';
        if (11 + gfx.textWidth(name) + 6 + gfx.textWidth(tag) <= w) {
            gfx.print(tag, x + w - gfx.textWidth(tag), y + 1, C.STONE);
        }
        y += 14;
    }

    // What is in view
    const f = floor();
    const inView: string[] = [];
    if (f.down && sees(f.down.x, f.down.y)) inView.push('Stairs down');
    if (sees(f.up.x, f.up.y)) inView.push(game.depth === 1 ? 'The way out' : 'Stairs up');
    const items: FloorItem[] = f.items.filter((fi) => sees(fi.x, fi.y));
    for (const fi of items.slice(0, 4)) inView.push(capital(itemName(fi.item)));
    if (inView.length > 0) {
        gfx.print('In view', x, y, C.LIGHT_STONE);
        y += 8;
        for (const name of inView) {
            // Long names are cut to fit
            let shown = `- ${name}`;
            while (gfx.textWidth(shown) > w && shown.length > 4) shown = shown.slice(0, -1);
            gfx.print(shown, x, y, C.PALE);
            y += 7;
        }
        y += 4;
    }

    // What the mouse points at, then the keys, if there is room
    const keys = [
        'Arrows: move',
        'QEZC: diagonal',
        'X: explore',
        '.: stairs',
        'Space: rest',
        'I: pack',
        'Click: travel',
    ];
    const keysH = keys.length * LINE + 4;
    const bottom = r.y + r.h - 4;
    if (hoverText !== '') {
        const textH = gfx.textWrapHeight(hoverText, w);
        const ty = Math.max(y, bottom - keysH - textH - 6);
        gfx.printWrapped(hoverText, x, ty, w, C.PALE_YELLOW);
        y = ty + textH + 6;
    }
    if (bottom - keysH >= y) {
        let ky = bottom - keysH + 4;
        for (const k of keys) {
            gfx.print(k, x, ky, C.SLATE);
            ky += LINE;
        }
    }
}

const EFFECT_NAMES: [keyof typeof game.effects, string, number][] = [
    ['haste', 'Hasted', C.YELLOW],
    ['telepathy', 'Telepathic', 29],
    ['darkness', 'Darkened', C.PURPLE],
    ['hallucination', 'Visions', C.PURPLE],
];

/** The weapon and armour, then what potions are doing, each with turns left. */
function drawGear(x: number, y: number, w: number): number {
    // An item not yet known shows what it looks like it does, with a question mark
    const wpn = game.weapon;
    const [lo, hi] = wpn !== null && !wpn.known ? wpn.kind.dmg : weaponDamage(wpn);
    const unsure = (it: Item | null): string => (it !== null && !it.known ? '?' : '');
    gfx.print(wpn !== null ? capital(wpn.kind.name) : 'Fists', x, y, C.LIGHT_STONE);
    const dmg = `${lo}-${hi}${unsure(wpn)}`;
    gfx.print(dmg, x + w - gfx.textWidth(dmg), y, C.PALE);
    y += 7;
    gfx.print('Armour', x, y, C.LIGHT_STONE);
    const worn = game.armour;
    const arm = `${worn !== null && !worn.known ? worn.kind.armour : playerArmour()}${unsure(worn)}`;
    gfx.print(arm, x + w - gfx.textWidth(arm), y, C.PALE);
    y += 9;
    if (game.burning > 0) {
        gfx.print('Burning', x, y, C.ORANGE_RED);
        y += 7;
    }
    if (game.poison > 0) {
        gfx.print('Poisoned', x, y, C.LIGHT_GREEN);
        const t = String(game.poison);
        gfx.print(t, x + w - gfx.textWidth(t), y, C.STONE);
        y += 7;
    }
    for (const [k, name, col] of EFFECT_NAMES) {
        const left = game.effects[k];
        if (left <= 0) continue;
        gfx.print(name, x, y, col);
        const t = String(left);
        gfx.print(t, x + w - gfx.textWidth(t), y, C.STONE);
        y += 7;
    }
    return y;
}

/** The depth and health, in a strip across the top or at the top of the right column. */
export function drawStatus(lay: Layout): void {
    const r = lay.status;
    if (r === null) return;
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.NIGHT);
    const hp = `${game.hp}/${game.maxHp}`;
    if (lay.kind === 'tall') {
        gfx.line(r.x, r.y + r.h - 1, r.x + r.w - 1, r.y + r.h - 1, C.DARK_SLATE);
        const y = r.y + 5;
        gfx.print('CINDERDEEP', r.x + 5, y, C.ORANGE);
        if (hasEmber()) gfx.spr(S_EMBER, r.x + 9 + gfx.textWidth('CINDERDEEP'), y - 2);
        const depth = `Depth ${game.depth}/8`;
        const right = r.x + r.w - 5;
        const hpX = right - gfx.textWidth(hp);
        const barW = Math.max(16, Math.min(50, math.flr(r.w / 6)));
        const barX = hpX - 4 - barW;
        gfx.print(depth, barX - 8 - gfx.textWidth(depth), y, C.PALE);
        healthBar(barX, y + 1, barW);
        gfx.print(hp, hpX, y, C.PALE);
        return;
    }
    const x = r.x + 5;
    const w = r.w - 10;
    gfx.print('CINDERDEEP', x, r.y + 6, C.ORANGE);
    if (hasEmber()) gfx.spr(S_EMBER, x + w - 8, r.y + 4);
    gfx.print(`Depth ${game.depth} of 8`, x, r.y + 17, C.PALE);
    gfx.print(hp, x + w - gfx.textWidth(hp), r.y + 28, C.PALE);
    healthBar(x, r.y + 29, w - gfx.textWidth(hp) - 4);
}

function healthBar(x: number, y: number, w: number): void {
    gfx.rectfill(x, y, x + w - 1, y + 2, C.DARK_RED);
    gfx.rectfill(x, y, x + math.flr(((w - 1) * game.hp) / game.maxHp), y + 2, C.RED);
}

// ---------------------------------------------------------------------
// The log
// ---------------------------------------------------------------------

let logPos = 0;
let logPinned = true;

/** The log in `r`. `more` marks it as one a tap opens. */
export function drawLog(r: DithrRect, more: boolean): void {
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.BLACK);
    gfx.line(r.x, r.y, r.x + r.w - 1, r.y, C.DARK_SLATE);
    const inner = ui.rect(r.x + 4, r.y + 3, r.w - 8, r.h - 5);
    if (inner.h <= 0) return;

    const lines = game.log.map((m) => ({ m, text: text(m) }));
    const heights = lines.map((l) => gfx.textWrapHeight(l.text, inner.w) + 1);
    const content = heights.reduce((a, b) => a + b, 0);

    // The newest at the foot; the wheel looks back
    const max = Math.max(0, content - inner.h);
    if (logPinned) logPos = max;
    const s = ui.scroll('log', inner, logPos, { size: inner.h, content });
    logPos = s.pos;
    logPinned = s.pos >= s.max;

    gfx.clip(inner.x, inner.y, inner.w, inner.h);
    let y = inner.y - logPos;
    lines.forEach((l, n) => {
        const age = game.turn - l.m.turn;
        const col = age > 12 ? C.SLATE : age > 3 ? C.STONE : l.m.col;
        if (y + heights[n] >= inner.y && y < inner.y + inner.h) {
            gfx.printWrapped(l.text, inner.x, y, inner.w, col);
        }
        y += heights[n];
    });
    gfx.clip();
    if (!logPinned) {
        const label = 'more below';
        gfx.print(label, r.x + r.w - 4 - gfx.textWidth(label), r.y + r.h - 7, C.YELLOW);
    }
    // A tab at the top right says that a tap opens the whole journal
    if (more) {
        const tx = r.x + r.w - 10;
        gfx.trifill(tx, r.y + 6, tx + 6, r.y + 6, tx + 3, r.y + 3, C.STONE);
    }
}

// ---------------------------------------------------------------------
// The loupe: what a finger points at, larger, above the finger
// ---------------------------------------------------------------------

const LOUPE_CELLS = 5;
const LOUPE_SCALE = 2;

export function drawLoupe(lay: Layout, cell: Point, fx: number, fy: number, sw: number): void {
    const f = floor();
    const size = LOUPE_CELLS * TILE * LOUPE_SCALE;
    const label = describe(cell);
    const textW = size + 40;
    const textH = gfx.textWrapHeight(label, textW - 8);
    const boxH = size + textH + 8;
    const x = math.clamp(math.flr(fx - size / 2), 2, sw - size - 2);
    // Above the finger, or below it at the top of the screen
    let y = math.flr(fy - 28 - boxH);
    if (y < 2) y = math.flr(fy + 28);

    gfx.rectfill(x - 3, y - 3, x + size + 2, y + size + 2, C.BLACK);
    gfx.rect(x - 3, y - 3, x + size + 2, y + size + 2, C.ORANGE);
    gfx.clip(x, y, size, size);
    const half = math.flr(LOUPE_CELLS / 2);
    const step = TILE * LOUPE_SCALE;
    for (let pass = 0; pass < 2; pass++) {
        // The remembered cells first, in memory's blues
        if (pass === 0) for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.MEMORY[c]);
        for (let j = -half; j <= half; j++) {
            for (let i = -half; i <= half; i++) {
                const cx = cell.x + i;
                const cy = cell.y + j;
                if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
                const n = idx(cx, cy);
                const visible = game.visible[n] === 1;
                if (visible !== (pass === 1) || f.seen[n] === 0) continue;
                const t = visible ? f.tiles[n] : f.seen[n];
                drawScaled(spriteFor(cx, cy, t), x + (i + half) * step, y + (j + half) * step);
                if (pass === 1 && cx === game.x && cy === game.y) {
                    drawScaled(S_PLAYER, x + (i + half) * step, y + (j + half) * step);
                }
                const fi = itemAt(f, cx, cy);
                if (fi !== undefined && fi.spotted)
                    drawScaled(fi.item.kind.sprite, x + (i + half) * step, y + (j + half) * step);
                const m = pass === 1 ? monsterAt(f, cx, cy) : undefined;
                if (m !== undefined)
                    drawScaled(seenAs(m).sprite, x + (i + half) * step, y + (j + half) * step);
            }
        }
        gfx.pal();
    }
    gfx.clip();
    const tx = x + half * step;
    const ty = y + half * step;
    gfx.rect(tx - 1, ty - 1, tx + step, ty + step, C.YELLOW);

    const lx = math.clamp(math.flr(x + size / 2 - textW / 2), 2, sw - textW - 2);
    const ly = y + size + 4;
    gfx.rectfill(lx, ly, lx + textW - 1, ly + textH + 3, C.NIGHT);
    gfx.printWrapped(label, lx + 4, ly + 2, textW - 8, C.PALE_YELLOW);
}

function drawScaled(sprite: number, x: number, y: number): void {
    const sx = (sprite % 16) * TILE;
    const sy = math.flr(sprite / 16) * TILE;
    gfx.sspr(sx, sy, TILE, TILE, x, y, TILE * LOUPE_SCALE, TILE * LOUPE_SCALE);
}

// ---------------------------------------------------------------------
// Aiming a staff
// ---------------------------------------------------------------------

/** The bolt's path, the target, and a line over the floor that says how to aim. */
export function drawAim(
    lay: Layout,
    cells: Point[],
    target: Point,
    item: Item,
    how: 'zap' | 'throw',
    touching: boolean,
): void {
    const colour = how === 'zap' ? item.kind.colour : game.looks[item.kind.id].colour;
    gfx.clip(lay.map.x, lay.map.y, lay.map.w, lay.map.h);
    for (const c of cells) {
        const px = lay.ox + c.x * TILE;
        const py = lay.oy + c.y * TILE;
        gfx.fillp(0x5a5a);
        gfx.rectfill(px + 1, py + 1, px + 6, py + 6, colour);
        gfx.fillp(0);
    }
    const tx = lay.ox + target.x * TILE;
    const ty = lay.oy + target.y * TILE;
    const blink = math.flr(sys.time() * 4) % 2 === 0;
    gfx.rect(tx - 1, ty - 1, tx + TILE, ty + TILE, blink ? C.YELLOW : C.ORANGE);
    const m = lay.map;
    const prompt =
        how === 'zap' ? `Aim ${itemName(item)}` : `Throw ${itemName({ ...item, count: 1 })}`;
    const hint = touching
        ? 'Tap a target, then FIRE.'
        : 'Arrows or mouse aim, Tab: next, Enter: fire, Esc: cancel';
    const twoLines = gfx.textWidth(prompt) + gfx.textWidth(hint) + 16 > m.w;
    const h = twoLines ? 18 : 11;
    gfx.rectfill(m.x, m.y, m.x + m.w - 1, m.y + h - 1, C.NIGHT);
    gfx.print(prompt, m.x + 4, m.y + 3, C.YELLOW);
    if (twoLines) gfx.print(hint, m.x + 4, m.y + 10, C.STONE);
    else gfx.print(hint, m.x + m.w - 4 - gfx.textWidth(hint), m.y + 3, C.STONE);
    gfx.clip();
}

/** Scroll the log by a finger's drag: up looks back. */
export function dragLog(dy: number): void {
    logPos -= dy;
    logPinned = false;
}

function text(m: Message): string {
    return m.count > 1 ? `${m.text} (x${m.count})` : m.text;
}
