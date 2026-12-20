// Drawing a turn: the floor, the sidebar and the message log.
//
// The whole floor always fits, as in Brogue: it is 50x28 cells of 8 pixels, 400x224,
// and never scrolls on a screen held sideways. The screen is at least 480x270, and in
// expand mode a larger window gives a larger one; the room left over goes to the
// sidebar and the log, laid out with ui.layout. Held upright, the floor scrolls
// sideways under the player instead.

import * as C from './colours';
import { article, floor, game, Message, monstersInView, sees } from './game';
import {
    F_DOOR,
    H,
    idx,
    isWall,
    Point,
    S_DOOR_OPEN,
    S_PLAYER,
    S_WALL_FACE,
    S_WALL_MOSS,
    T_BONES,
    T_DOOR,
    T_DOWN,
    T_EXIT,
    T_GRASS,
    T_GRASS2,
    T_PEBBLE,
    T_RUBBLE,
    T_UP,
    T_WALL,
    tileAt,
    tileHas,
    TILE,
    W,
} from './level';
import { drawFx, shakeOffset } from './fx';
import { Monster, monsterAt } from './monsters';
import { hashCell } from './rng';

export const MAP_W = W * TILE;
export const MAP_H = H * TILE;
const LINE = 7;
// Cells this close to the player are in the lantern's full light
const LANTERN = 5;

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
    gfx.pal();

    // What the player sees: bright near the lantern, a shade darker beyond its reach
    const near = LANTERN * LANTERN;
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

    // The monsters in sight, sliding from where they were
    for (const m of f.monsters) {
        if (!sees(m.x, m.y)) continue;
        const px = lay.ox + math.round(math.lerp(m.fromX * TILE, m.x * TILE, slide));
        const py = lay.oy + math.round(math.lerp(m.fromY * TILE, m.y * TILE, slide));
        drawMonster(m, px, py);
    }

    // The player, the lantern flickering now and then
    const frame = math.flr(sys.time() * 6) % 7 === 0 ? 1 : 0;
    gfx.spr(S_PLAYER + frame, lay.ox + playerPx.x, lay.oy + playerPx.y);
    drawFx(lay.ox, lay.oy);
    gfx.clip();
}

function drawMonster(m: Monster, px: number, py: number): void {
    if (m.flash > 0) for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.WHITE);
    // A spirit blade about to fade flickers
    const fading = m.expires - game.turn <= 3 && math.flr(sys.time() * 10) % 2 === 0;
    if (!fading) gfx.spr(m.kind.sprite, px, py);
    gfx.pal();
    if (m.state === 'sleep') {
        // A z that rises and comes again
        const t = (sys.time() * 0.8 + m.id * 0.37) % 1;
        gfx.print('z', px + 6, py - 2 - math.flr(t * 5), t < 0.8 ? C.LIGHT_STONE : C.STONE);
    }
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
};

export function describe(cell: Point): string {
    const f = floor();
    const i = idx(cell.x, cell.y);
    if (cell.x === game.x && cell.y === game.y) return 'You, with your lantern.';
    const m = monsterAt(f, cell.x, cell.y);
    if (m !== undefined && sees(m.x, m.y)) {
        const what =
            m.state === 'sleep' ? 'asleep' : m.state === 'wander' ? 'wandering' : 'hunting you';
        const name = `${article(m.kind.name)[0].toUpperCase()}${article(m.kind.name).slice(1)} ${m.kind.name}`;
        return `${name}, ${what}. ${m.kind.about} It hits for ${m.kind.dmg[0]}-${m.kind.dmg[1]}.`;
    }
    const t = f.seen[i];
    if (t === 0) return 'You have not seen what is there.';
    const name = NAMES[t] ?? 'The stone floor.';
    return sees(cell.x, cell.y) ? name : `${name} (remembered)`;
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

    // Health
    gfx.print('Health', x, y, C.LIGHT_STONE);
    const hp = `${game.hp}/${game.maxHp}`;
    gfx.print(hp, x + w - gfx.textWidth(hp), y, C.PALE);
    y += 7;
    gfx.rectfill(x, y, x + w - 1, y + 2, C.DARK_RED);
    gfx.rectfill(x, y, x + math.flr(((w - 1) * game.hp) / game.maxHp), y + 2, C.RED);
    y += 8;

    gfx.print(`Turn ${game.turn}`, x, y, C.STONE);
    y += 7;
    gfx.print(`Seed ${game.seed}`, x, y, C.STONE);
    y += 12;

    // The monsters in view, with their health, as in Brogue
    for (const m of monstersInView().slice(0, 6)) {
        if (y > r.y + r.h - 60) break;
        gfx.spr(m.kind.sprite, x, y);
        const name = m.kind.name;
        gfx.print(name, x + 11, y + 1, m.state === 'hunt' ? C.ORANGE : C.PALE);
        const barY = y + 9;
        gfx.rectfill(x, barY, x + w - 1, barY + 1, C.DARK_SLATE);
        gfx.rectfill(x, barY, x + math.flr(((w - 1) * m.hp) / m.maxHp), barY + 1, C.ORANGE_RED);
        // Its state, where there is room; the name's colour says it anyway
        const tag = m.state === 'sleep' ? 'asleep' : m.state === 'wander' ? 'wandering' : 'hunting';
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
    if (inView.length > 0) {
        gfx.print('In view', x, y, C.LIGHT_STONE);
        y += 8;
        for (const name of inView) {
            gfx.print(`- ${name}`, x, y, C.PALE);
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
                const m = pass === 1 ? monsterAt(f, cx, cy) : undefined;
                if (m !== undefined)
                    drawScaled(m.kind.sprite, x + (i + half) * step, y + (j + half) * step);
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

/** Scroll the log by a finger's drag: up looks back. */
export function dragLog(dy: number): void {
    logPos -= dy;
    logPinned = false;
}

function text(m: Message): string {
    return m.count > 1 ? `${m.text} (x${m.count})` : m.text;
}
