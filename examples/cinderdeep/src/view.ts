// Drawing a turn: the floor, the sidebar and the message log.
//
// The floor is 50x28 cells of 16 pixels, 800x448, larger than the screen, which is at
// least 640x360 (and in expand mode a larger window gives a larger one). The view follows
// the player: it moves only when they come near its edge, so the floor keeps still while
// they fight. The whole floor can be seen at once on the map (drawOverview). The sidebar
// and the log are laid out with ui.layout.

import * as C from './colours';
import { floor, game, Message, monstersInView, sees, sightRadius, wardenNews } from './game';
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
import { drawItemSprite, withItemColours } from './pack';
import {
    Floor,
    H,
    idx,
    Point,
    S_ALLY,
    S_CAGE,
    S_SHACKLES,
    SHEET_COLS,
    S_WARDEN_DOUSED,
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
    TILE,
    W,
} from './level';
import {
    drawArc,
    drawFallen,
    drawFigure,
    drawFigureLarge,
    Figure,
    figureOf,
    flash,
    HEAP,
    isBig,
    PLAYER_FIGURE,
    PLAYER_ID,
    turn,
} from './figures';
import { drawFx, embers, shakeOffset } from './fx';
import { L_KNOWN, L_SEEN, lookOf, spritesAt, updateGround } from './ground';
import { heading, headingWidth } from './letters';
import { BRIGHT, DARK, drawLit, Light, lightAt, MIDDLE } from './light';
import { aName, doused, Monster, monsterAt, seenAs } from './monsters';
import { hashCell } from './rng';

export const MAP_W = W * TILE;
export const MAP_H = H * TILE;
const LINE = 7;
// The middle of a cell
const HALF = TILE / 2;
const S_EMBER = 59;
const S_SHADOW = 474;
// Three frames of each: a flame on a cell, and the hearth's, two cells wide
const S_FLAME = 480;
const S_HEARTH_FLAME = 484;

// How far lights reach, in pixels. The player's own goes as far as they see
const FIRE_LIGHT = 46;
const HEARTH_LIGHT = 132;
const WARDEN_LIGHT = 60;
// Of a large fire, only so many flames light the floor
const MOST_FIRES = 16;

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

const STATUS_H = 18;
// The sidebar of a keyboard and mouse game, and the fewest lines of log under the floor
const SIDE_MIN = 136;
const SIDE_MAX = 200;
const LOG_DESK = 5 * LINE + 6;

// Where the view's top left corner is on the floor, in pixels; null to centre it again
let camera: Point | null = null;

/** The view centres on the player again, as on a new floor. */
export function resetCamera(): void {
    camera = null;
}

/**
 * Where a view of `view` pixels along one side of a floor of `size` starts, so that the
 * focus, at `at`, stays a margin in from its edges: it moves only when the player comes near.
 */
function follow(start: number | null, at: number, view: number, size: number): number {
    if (view >= size) return 0;
    const margin = Math.min(6 * TILE, math.flr(view / 3));
    let s = start ?? at - math.flr(view / 2);
    if (at - s < margin) s = at - margin;
    if (s + view - at < margin) s = at + margin - view;
    return math.clamp(s, 0, size - view);
}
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
                    grow: 1,
                    children: [
                        { id: 'map', h: Math.min(MAP_H, sh - LOG_DESK) },
                        { id: 'log', grow: 1 },
                    ],
                },
                { id: 'side', w: math.clamp(sw - MAP_W, SIDE_MIN, SIDE_MAX) },
            ],
        };
    }
    const r = ui.layout(ui.rect(0, 0, sw, sh), spec);
    const m = r.map;
    // A view smaller than the floor follows the player
    camera = {
        x: follow(camera?.x ?? null, focus.x + TILE / 2, m.w, MAP_W),
        y: follow(camera?.y ?? null, focus.y + TILE / 2, m.h, MAP_H),
    };
    const ox = m.w >= MAP_W ? m.x + math.flr((m.w - MAP_W) / 2) : m.x - camera.x;
    const oy = m.h >= MAP_H ? m.y : m.y - camera.y;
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

/** The cells the view shows, at least in part. */
function cellsInView(lay: Layout): { x0: number; y0: number; x1: number; y1: number } {
    const m = lay.map;
    return {
        x0: math.clamp(math.flr((m.x - lay.ox) / TILE), 0, W - 1),
        y0: math.clamp(math.flr((m.y - lay.oy) / TILE), 0, H - 1),
        x1: math.clamp(math.flr((m.x + m.w - 1 - lay.ox) / TILE), 0, W - 1),
        y1: math.clamp(math.flr((m.y + m.h - 1 - lay.oy) / TILE), 0, H - 1),
    };
}

export function drawFloor(
    lay: Layout,
    playerPx: Point,
    hover: Point | null,
    routeCells: Point[],
    slide: number,
): void {
    const f = floor();
    const m = lay.map;
    gfx.clip(m.x, m.y, m.w, m.h);
    gfx.rectfill(m.x, m.y, m.x + m.w - 1, m.y + m.h - 1, C.UNSEEN);
    const shake = shakeOffset();
    lay = { ...lay, ox: lay.ox + shake.x, oy: lay.oy + shake.y };
    const v = cellsInView(lay);

    updateGround(f);
    const lights = lightsInView(f, lay, playerPx);

    // What is remembered, in the dark, then what the player sees, by the lights
    C.setLight(DARK);
    drawCells(lay, v, L_KNOWN, lay.map.y, lay.map.h);
    gfx.pal();
    for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.MEMORY[c]);
    // Items are remembered where they were seen
    for (const fi of f.items) {
        if (fi.spotted && game.visible[idx(fi.x, fi.y)] === 0)
            gfx.spr(fi.item.kind.sprite, lay.ox + fi.x * TILE, lay.oy + fi.y * TILE);
    }
    drawOver(lay, false);
    gfx.pal();
    drawLit(lights, lay.map, math.flr(sys.time() * 2.5), (y, h) => {
        drawCells(lay, v, L_SEEN, y, h);
    });
    // Gas lies on the floor: what stands or lies in it is drawn over it
    eachCell(v, (i, px, py) => {
        const clear = CLEAR_TILES.includes(f.tiles[i]);
        drawGas(f.methane[i], lay.ox + px, lay.oy + py, clear, C.DARK_PURPLE, C.PURPLE);
        drawGas(f.caustic[i], lay.ox + px, lay.oy + py, clear, C.DARK_GREEN, C.LEAF);
    });
    // Items in sight
    for (const fi of f.items) {
        if (game.visible[idx(fi.x, fi.y)] !== 1) continue;
        if (!fi.altar) drawShadow(lights, lay.ox + fi.x * TILE, lay.oy + fi.y * TILE);
        drawItemSprite(fi.item, lay.ox + fi.x * TILE, lay.oy + fi.y * TILE);
    }
    drawOver(lay, true);
    eachCell(v, (i, px, py) => {
        if (f.fire[i] > 0) drawFlame(lay.ox + px, lay.oy + py, i % W, math.flr(i / W));
    });

    // The route the mouse points at
    for (const c of routeCells) {
        const px = lay.ox + c.x * TILE;
        const py = lay.oy + c.y * TILE;
        gfx.fillp(0x5a5a);
        gfx.rectfill(px + 5, py + 5, px + 10, py + 10, C.YELLOW);
        gfx.fillp(0);
    }
    if (hover !== null) {
        const px = lay.ox + hover.x * TILE;
        const py = lay.oy + hover.y * TILE;
        gfx.rect(px, py, px + TILE - 1, py + TILE - 1, C.YELLOW);
    }

    drawStanding(lay, lights, playerPx, slide);
    drawFx(lay.ox, lay.oy);
    gfx.clip();
}

// Of the stairs, doors, vents and altars, gas hides little
const CLEAR_TILES = [T_DOWN, T_UP, T_EXIT, T_DOOR, T_VAULT_DOOR, T_VENT, T_ALTAR, T_HEARTH];

/** Call `fn` with the index and the place, in pixels, of each cell in sight. */
function eachCell(
    v: { x0: number; y0: number; x1: number; y1: number },
    fn: (i: number, px: number, py: number) => void,
): void {
    for (let y = v.y0; y <= v.y1; y++) {
        for (let x = v.x0; x <= v.x1; x++) {
            const i = idx(x, y);
            if (game.visible[i] !== 0) fn(i, x * TILE, y * TILE);
        }
    }
}

/**
 * Who stands on the floor, from the far side to the near one: the player, the monsters, sliding
 * from where they were, and the hearth's flames. The big ones come first, so that the player and
 * the others are seen in front of them. With telepathy those out of sight are drawn too, in purple.
 */
function drawStanding(lay: Layout, lights: Light[], playerPx: Point, slide: number): void {
    const f = floor();
    const standing: { y: number; draw: () => void }[] = [];
    if (f.hearth !== undefined && sees(f.hearth.x, f.hearth.y)) {
        const frame = math.flr(sys.time() * 8) % 3;
        const px = lay.ox + f.hearth.x * TILE - TILE / 2;
        const py = lay.oy + f.hearth.y * TILE;
        standing.push({
            y: f.hearth.y * TILE - 1,
            draw: () => gfx.spr(S_HEARTH_FLAME + frame * 2, px, py - 31, 2, 3),
        });
    }
    // A step is a small hop
    const hop = (moved: boolean): number =>
        moved && slide < 1 ? math.round(Math.sin(slide * Math.PI) * 2) : 0;
    for (const m of f.monsters) {
        const seen = sees(m.x, m.y);
        if (!seen && game.effects.telepathy <= 0) continue;
        const dx = math.round(math.lerp(m.fromX * TILE, m.x * TILE, slide));
        const dy = math.round(math.lerp(m.fromY * TILE, m.y * TILE, slide));
        const figure = figureOf(portrait(m));
        const px = lay.ox + dx;
        const py = lay.oy + dy;
        standing.push({
            y: isBig(figure) ? dy - MAP_H : dy,
            draw: () => {
                if (!seen) {
                    for (let c = 1; c < C.FIGURE_COLOURS; c++) gfx.pal(c, c === 8 ? C.WHITE : 29);
                    drawFigure(figure, m.id, lay.ox + m.x * TILE, lay.oy + m.y * TILE);
                    gfx.pal();
                    return;
                }
                drawShadow(lights, px, py, figure);
                // However dark it is, a creature in sight can be told from the floor
                const level = Math.min(MIDDLE, lightAt(lights, px + HALF, py + HALF));
                const up = hop(m.x !== m.fromX || m.y !== m.fromY);
                drawMonster(m, figure, px, py - up, level);
            },
        });
    }
    const x = lay.ox + playerPx.x;
    const y = lay.oy + playerPx.y;
    standing.push({
        y: playerPx.y,
        draw: () => {
            drawShadow(lights, x, y, PLAYER_FIGURE);
            const moving = playerPx.x % TILE !== 0 || playerPx.y % TILE !== 0;
            drawFigure(PLAYER_FIGURE, PLAYER_ID, x, moving ? y - 1 : y);
            if (game.burning > 0) drawFlame(x, y - 4, game.x, game.y);
        },
    });
    standing.sort((a, b) => a.y - b.y);
    drawFallen(lay.ox, lay.oy);
    for (const s of standing) s.draw();

    // The blows, over all of them
    for (const m of f.monsters) {
        if (sees(m.x, m.y))
            drawArc(figureOf(portrait(m)), m.id, lay.ox + m.x * TILE, lay.oy + m.y * TILE);
    }
    drawArc(PLAYER_FIGURE, PLAYER_ID, x, y);
}

/** The sprite of what a monster looks like now. */
function portrait(m: Monster): number {
    return doused(m) && game.effects.hallucination <= 0 ? S_WARDEN_DOUSED : seenAs(m).sprite;
}

/** Draw the rows of cells that are at least partly between y and y + h on the screen. */
function drawCells(
    lay: Layout,
    v: { x0: number; y0: number; x1: number; y1: number },
    layer: number,
    y: number,
    h: number,
): void {
    const first = Math.max(v.y0, math.flr((y - lay.oy) / TILE));
    const last = Math.min(v.y1, math.flr((y + h - 1 - lay.oy) / TILE));
    if (last < first) return;
    const x = lay.ox + v.x0 * TILE;
    for (let k = 0; k < 2; k++) {
        const dy = lay.oy + first * TILE;
        map.draw(v.x0, first, x, dy, v.x1 - v.x0 + 1, last - first + 1, layer + k);
    }
}

/** What gives light in sight: the player's lantern or the Ember, fires, the hearth, the Warden. */
function lightsInView(f: Floor, lay: Layout, playerPx: Point): Light[] {
    const lights: Light[] = [];
    const add = (px: number, py: number, r: number): void => {
        lights.push({ x: lay.ox + px + HALF, y: lay.oy + py + HALF, r });
    };
    const waver = Math.sin(sys.time() * 7) + Math.sin(sys.time() * 11.3);
    add(playerPx.x, playerPx.y, (sightRadius() + 0.5) * TILE + waver);
    if (f.hearth !== undefined && sees(f.hearth.x, f.hearth.y))
        add(f.hearth.x * TILE, f.hearth.y * TILE, HEARTH_LIGHT + waver * 2);
    for (const m of f.monsters) {
        if (!sees(m.x, m.y)) continue;
        if (m.kind.guards && !doused(m)) add(m.x * TILE, m.y * TILE, WARDEN_LIGHT);
        else if (m.burning > 0) add(m.x * TILE, m.y * TILE, FIRE_LIGHT);
    }
    let fires = 0;
    for (let i = 0; i < f.fire.length && fires < MOST_FIRES; i++) {
        if (f.fire[i] === 0 || game.visible[i] === 0) continue;
        add((i % W) * TILE, math.flr(i / W) * TILE, FIRE_LIGHT + waver);
        fires++;
    }
    return lights;
}

/** The flat shadow under what stands or lies in a cell. */
function drawShadow(lights: Light[], px: number, py: number, figure?: Figure): void {
    C.setLight(lightAt(lights, px + HALF, py + HALF));
    const wide = figure?.shadow ?? 0;
    for (let x = -wide; x <= wide; x += Math.max(1, wide / 2)) gfx.spr(S_SHADOW, px + x, py);
    gfx.pal();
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
        if (soon && inSight) gfx.pal(C.RED, C.ORANGE);
        gfx.spr(HEAP, lay.ox + (e.x - 1) * TILE, lay.oy + (e.y - 1) * TILE - 1, 3, 2);
        if (soon && inSight) gfx.pal();
    }
}

function drawMonster(m: Monster, figure: Figure, px: number, py: number, level: number): void {
    C.setLight(level);
    if (m.flash > 0) flash(figure);
    // A spirit blade about to fade flickers
    const fading = m.expires - game.turn <= 3 && math.flr(sys.time() * 10) % 2 === 0;
    if (!fading) drawFigure(figure, m.id, px, py);
    gfx.pal();
    const top = py + TILE - 1 - figure.tall;
    if (m.state === 'captive') gfx.spr(S_SHACKLES, px, py);
    if (m.ally) gfx.spr(S_ALLY, px, top - 7);
    if (m.burning > 0) drawFlame(px, py - 4, m.x, m.y);
    if (m.state === 'sleep') {
        // A z that rises and comes again
        const t = (sys.time() * 0.8 + m.id * 0.37) % 1;
        gfx.print('z', px + 12, top - 1 - math.flr(t * 8), t < 0.8 ? C.LIGHT_STONE : C.STONE);
    }
}

/** Flames over a cell, flickering. */
function drawFlame(px: number, py: number, x: number, y: number): void {
    // No two neighbours alike: another frame, turned over, a little higher or lower
    const h = hashCell(x, y, 5);
    const frame = (math.flr(sys.time() * 8) + h) % 3;
    gfx.spr(S_FLAME + frame, px, py - 9 + ((h >>> 4) % 4), 1, 2, (h & 8) !== 0);
}

// Thin, middling and thick gas: a haze, and wisps that rise in it. Even the thickest leaves
// half of the floor to be seen
const HAZE = [0, 0x8421, 0x5a5a];
const WISPS = [0x8020, 0x8020, 0x8421];

/** Gas over a cell, thicker the more of it there is; `thin` where it must not hide what is there. */
function drawGas(
    amount: number,
    px: number,
    py: number,
    thin: boolean,
    dark: number,
    light: number,
): void {
    if (amount < 0.5) return;
    const level = thin || amount < 4 ? 0 : amount < 15 ? 1 : 2;
    const fill = (pattern: number, col: number): void => {
        gfx.fillp(pattern);
        gfx.rectfill(px, py, px + TILE - 1, py + TILE - 1, col);
    };
    if (level > 0) fill(HAZE[level], dark);
    // The wisps go up a row at a time
    const row = (math.flr(sys.time() * 5) % 4) * 4;
    const w = WISPS[level];
    fill(((w << row) | (w >> (16 - row))) & 0xffff, light);
    gfx.fillp(0);
}

// Seconds until the next spark from what burns, and where the player was, to turn them
let nextSpark = 0;
let lastX = 0;

/** Monsters lose the flash of a hit over time, all turn to where they go, and sparks fly. */
export function updateStanding(dt: number): void {
    const f = floor();
    turn(PLAYER_ID, game.x - lastX);
    lastX = game.x;
    nextSpark -= dt;
    const spark = nextSpark <= 0;
    if (spark) nextSpark = 0.12;
    for (const m of f.monsters) {
        if (m.flash > 0) m.flash -= dt;
        if (!sees(m.x, m.y)) continue;
        // One that hunts looks at the player, also while it backs away
        turn(m.id, m.state === 'hunt' && !m.ally ? game.x - m.x : m.x - m.fromX);
        if (spark && m.kind.guards && !doused(m)) embers(m.x, m.y - 1, 1);
    }
    if (spark && f.hearth !== undefined && sees(f.hearth.x, f.hearth.y))
        embers(f.hearth.x, f.hearth.y - 1, 1);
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

// What the journal and the walls make of each look
const PLACES = ['The dripping halls', 'The old fortress', 'The ember deeps'];

/** A line across the sidebar, with a stud in its middle. */
function rule(x: number, y: number, w: number): void {
    const mid = x + math.flr(w / 2);
    gfx.line(x, y, x + w - 1, y, C.NAVY);
    gfx.line(mid - 2, y, mid + 2, y, C.SLATE);
    gfx.line(mid, y - 1, mid, y + 1, C.SLATE);
}

export function drawSide(lay: Layout, hoverText: string): void {
    const r = lay.side;
    if (r === null) return;
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.NIGHT);
    gfx.line(r.x, r.y, r.x, r.y + r.h - 1, C.DARK_SLATE);
    gfx.line(r.x + 1, r.y, r.x + 1, r.y + r.h - 1, C.BLACK);
    const x = r.x + 6;
    const w = r.w - 11;
    let y = r.y + 3;

    heading('Cinderdeep', x, y, C.ORANGE);
    if (hasEmber()) gfx.spr(S_EMBER, x + w - 15, y - 1);
    y += 15;
    gfx.print(`Depth ${game.depth} of 8`, x, y, C.PALE);
    y += 8;
    gfx.print(PLACES[lookOf(game.depth)], x, y, C.STONE);
    y += 9;
    const news = hasEmber() ? wardenNews() : '';
    if (news !== '') {
        gfx.print(news, x, y, news.endsWith('!') ? C.ORANGE_RED : C.ORANGE);
        y += 9;
    }
    healthBar(x, y + 1, w);
    y += 17;
    y = drawGear(x, y, w);
    rule(x, y + 2, w);
    y += 8;

    // The monsters in view, with their health, as in Brogue
    for (const m of monstersInView().slice(0, 6)) {
        if (y > r.y + r.h - 60) break;
        const k = seenAs(m);
        gfx.spr(portrait(m), x - 2, y - 2);
        const name = k.name;
        const hunting = !m.ally && (m.state === 'hunt' || m.state === 'flee');
        gfx.print(name, x + 16, y + 3, m.ally ? C.LIGHT_GREEN : hunting ? C.ORANGE : C.PALE);
        const barY = y + 13;
        gfx.rectfill(x, barY, x + w - 1, barY + 2, C.BLACK);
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
        if (16 + gfx.textWidth(name) + 6 + gfx.textWidth(tag) <= w) {
            gfx.print(tag, x + w - gfx.textWidth(tag), y + 3, C.STONE);
        }
        y += 19;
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

    // At the foot the run's numbers, and over them the keys while the player is on the first
    // floor for the first time, if there is room. What the mouse points at comes above
    const foot = r.y + r.h - 9;
    const seed = `Seed ${game.seed}`;
    gfx.print(`Turn ${game.turn}`, x, foot, C.SLATE);
    gfx.print(seed, x + w - gfx.textWidth(seed), foot, C.SLATE);
    const keys = [
        'Arrows: move',
        'QEZC: diagonal',
        'X: explore',
        '.: stairs',
        'Space: rest',
        'I: pack',
        'Click: travel',
        'V: floor map',
    ];
    const keysH = game.deepest > 1 ? 0 : keys.length * LINE + 4;
    const bottom = foot - 4;
    if (hoverText !== '') {
        const textH = gfx.textWrapHeight(hoverText, w);
        const ty = Math.max(y, bottom - keysH - textH - 6);
        gfx.printWrapped(hoverText, x, ty, w, C.PALE_YELLOW);
        y = ty + textH + 6;
    }
    if (keysH > 0 && bottom - keysH >= y) {
        let ky = bottom - keysH + 4;
        for (const k of keys) {
            gfx.print(k, x, ky, C.STONE);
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
    const worn = game.armour;
    const stops = worn !== null && !worn.known ? worn.kind.armour : playerArmour();
    drawSlot(x, y, wpn, wpn !== null ? capital(wpn.kind.name) : 'Fists');
    const hits = `${lo}-${hi}${unsure(wpn)}`;
    gfx.print('Damage', x + 23, y + 10, C.STONE);
    gfx.print(hits, x + w - gfx.textWidth(hits), y + 10, C.PALE);
    y += 21;
    drawSlot(x, y, worn, worn !== null ? capital(worn.kind.name) : 'No armour');
    const arm = `${stops}${unsure(worn)}`;
    gfx.print('Armour', x + 23, y + 10, C.STONE);
    gfx.print(arm, x + w - gfx.textWidth(arm), y + 10, C.PALE);
    y += 22;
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

/** A frame with an item in it, or an empty one, and its name beside it. */
function drawSlot(x: number, y: number, it: Item | null, name: string): void {
    gfx.rectfill(x, y, x + 18, y + 18, C.BLACK);
    gfx.rect(x, y, x + 18, y + 18, C.DARK_SLATE);
    gfx.line(x + 1, y, x + 17, y, C.SLATE);
    if (it !== null) drawItemSprite(it, x + 1, y + 1);
    gfx.print(name, x + 23, y + 2, C.LIGHT_STONE);
}

/** The depth and health, in a strip across the top or at the top of the right column. */
export function drawStatus(lay: Layout): void {
    const r = lay.status;
    if (r === null) return;
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, C.NIGHT);
    if (lay.kind === 'tall') {
        gfx.line(r.x, r.y + r.h - 1, r.x + r.w - 1, r.y + r.h - 1, C.DARK_SLATE);
        heading('Cinderdeep', r.x + 5, r.y + 2, C.ORANGE);
        if (hasEmber()) gfx.spr(S_EMBER, r.x + 6 + headingWidth('Cinderdeep'), r.y);
        const depth = `Depth ${game.depth}/8`;
        const barW = math.clamp(math.flr(r.w / 4), 40, 90);
        const barX = r.x + r.w - 5 - barW;
        gfx.print(depth, barX - 7 - gfx.textWidth(depth), r.y + 6, C.PALE);
        healthBar(barX, r.y + 3, barW);
        return;
    }
    const x = r.x + 5;
    const w = r.w - 10;
    heading('Cinderdeep', x, r.y + 3, C.ORANGE);
    if (hasEmber()) gfx.spr(S_EMBER, x + w - 13, r.y + 16);
    gfx.print(`Depth ${game.depth} of 8`, x, r.y + 19, C.PALE);
    healthBar(x, r.y + 30, w);
}

/** The player's health as a bar in a frame, 11 pixels high, with the numbers in it. */
function healthBar(x: number, y: number, w: number): void {
    const x1 = x + w - 1;
    const full = math.flr(((w - 4) * game.hp) / game.maxHp);
    gfx.rectfill(x, y, x1, y + 10, C.BLACK);
    gfx.rect(x, y, x1, y + 10, C.SLATE);
    // The frame's corners are cut
    for (const cx of [x, x1]) for (const cy of [y, y + 10]) gfx.pset(cx, cy, C.NIGHT);
    gfx.rectfill(x + 2, y + 2, x1 - 2, y + 8, C.DARK_RED);
    if (full > 0) {
        gfx.rectfill(x + 2, y + 2, x + 1 + full, y + 8, C.RED);
        gfx.line(x + 2, y + 2, x + 1 + full, y + 2, C.ORANGE_RED);
    }
    const hp = `${game.hp}/${game.maxHp}`;
    const tx = x + math.flr((w - gfx.textWidth(hp)) / 2);
    gfx.print(hp, tx, y + 4, C.BLACK);
    gfx.print(hp, tx, y + 3, C.WHITE);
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
// The map: the whole floor at once, as the player knows it
// ---------------------------------------------------------------------

/** The colour a tile shows on the map. */
function mapColour(t: number): number {
    switch (t) {
        case T_WALL:
            return C.STONE;
        case T_DOOR:
            return 11;
        case T_VAULT_DOOR:
            return C.LIGHT_STONE;
        case T_GRASS:
        case T_GRASS2:
            return C.GREEN;
        case T_SHALLOW:
            return C.WATER;
        case T_DEEP:
            return 17;
        case T_VENT:
            return C.PURPLE;
        case T_VAULT_FLOOR:
            return 27;
        case T_ALTAR:
        case T_CAGE:
            return 29;
        case T_HEARTH:
            return C.ORANGE_RED;
        case T_ASH:
            return C.SLATE;
        case T_DOWN:
            return C.YELLOW;
        case T_UP:
            return C.PALE;
        case T_EXIT:
            return C.PALE_YELLOW;
        default:
            return C.DARK_SLATE;
    }
}

/** The size of a cell on the map of a screen this size. */
export function overviewCell(sw: number, sh: number): number {
    return math.clamp(math.flr(Math.min((sw - 12) / W, (sh - 36) / H)), 3, 16);
}

/** Where the map's cell 0, 0 is drawn. */
export function overviewOrigin(sw: number, sh: number): Point {
    const s = overviewCell(sw, sh);
    return { x: math.flr((sw - W * s) / 2), y: math.flr((sh - H * s) / 2) + 4 };
}

/** The map over the whole screen: a block of colour for each cell the player has seen. */
export function drawOverview(sw: number, sh: number, touching: boolean): void {
    const f = floor();
    gfx.rectfill(0, 0, sw - 1, sh - 1, C.BLACK);
    const s = overviewCell(sw, sh);
    const o = overviewOrigin(sw, sh);
    gfx.rect(o.x - 2, o.y - 2, o.x + W * s + 1, o.y + H * s + 1, C.DARK_SLATE);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (f.seen[i] === 0) continue;
            const visible = game.visible[i] === 1;
            const col = mapColour(visible ? f.tiles[i] : f.seen[i]);
            const px = o.x + x * s;
            const py = o.y + y * s;
            gfx.rectfill(px, py, px + s - 1, py + s - 1, visible ? col : C.MEMORY[col]);
        }
    }
    // What is on the floor: items where they were seen, and the creatures in sight
    const dot = (x: number, y: number, col: number): void => {
        const d = Math.max(1, math.flr(s / 3));
        const px = o.x + x * s + math.flr((s - d) / 2);
        const py = o.y + y * s + math.flr((s - d) / 2);
        gfx.rectfill(px, py, px + d - 1, py + d - 1, col);
    };
    for (const fi of f.items) if (fi.spotted) dot(fi.x, fi.y, C.PALE_YELLOW);
    for (const m of f.monsters) {
        if (!sees(m.x, m.y) && game.effects.telepathy <= 0) continue;
        dot(m.x, m.y, m.ally ? C.LIGHT_GREEN : sees(m.x, m.y) ? C.ORANGE_RED : C.PURPLE);
    }
    // The player, blinking
    if (math.flr(sys.time() * 3) % 3 !== 0) {
        const px = o.x + game.x * s;
        const py = o.y + game.y * s;
        gfx.rectfill(px, py, px + s - 1, py + s - 1, C.WHITE);
    }
    const title = `Depth ${game.depth}: the map`;
    heading(title, o.x, o.y - 15, C.ORANGE);
    const hint = touching ? 'Tap to go back' : 'V, Esc or a click: back';
    gfx.print(hint, o.x + W * s - gfx.textWidth(hint), o.y - 12, C.SLATE);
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
    for (let j = -half; j <= half; j++) {
        for (let i = -half; i <= half; i++) {
            const cx = cell.x + i;
            const cy = cell.y + j;
            if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
            const visible = sees(cx, cy);
            const sx = x + (i + half) * step;
            const sy = y + (j + half) * step;
            C.setLight(visible ? BRIGHT : DARK);
            for (const sprite of spritesAt({ x: cx, y: cy })) drawScaled(sprite, sx, sy);
            gfx.pal();
            const fi = itemAt(f, cx, cy);
            if (fi !== undefined && fi.spotted) {
                const draw = () => drawScaled(fi.item.kind.sprite, sx, sy);
                if (visible) {
                    withItemColours(fi.item, draw);
                } else {
                    // A remembered item keeps memory's blues
                    for (let c = 1; c < C.MEMORY.length; c++) gfx.pal(c, C.MEMORY[c]);
                    draw();
                    gfx.pal();
                }
            }
        }
    }
    // Who stands there, over the cells, as they are taller than one. The big ones come first
    const standing: { figure: Figure; id: number; sx: number; sy: number }[] = [];
    for (let j = -half; j <= half; j++) {
        for (let i = -half; i <= half; i++) {
            const cx = cell.x + i;
            const cy = cell.y + j;
            if (cx < 0 || cy < 0 || cx >= W || cy >= H || !sees(cx, cy)) continue;
            const m = monsterAt(f, cx, cy);
            if (m === undefined && !(cx === game.x && cy === game.y)) continue;
            standing.push({
                figure: m === undefined ? PLAYER_FIGURE : figureOf(portrait(m)),
                id: m?.id ?? PLAYER_ID,
                sx: x + (i + half) * step,
                sy: y + (j + half) * step,
            });
        }
    }
    standing.sort((a, b) => Number(isBig(b.figure)) - Number(isBig(a.figure)));
    for (const s of standing) drawFigureLarge(s.figure, s.id, s.sx, s.sy, LOUPE_SCALE);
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
    const sx = (sprite % SHEET_COLS) * TILE;
    const sy = math.flr(sprite / SHEET_COLS) * TILE;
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
        gfx.rectfill(px + 2, py + 2, px + 13, py + 13, colour);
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
