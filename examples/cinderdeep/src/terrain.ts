// Terrain that changes: fire, gas and water. Once a turn of the world (every 100 ticks)
// fire spreads through grass and doors and burns them to ash, gas spreads out and thins,
// methane seeps from its vents, and whatever stands in fire, gas or water feels it.
//
// Fire sets creatures alight, and a creature alight sets fire to the grass it walks on
// until it burns out or reaches water. Caustic gas poisons: a poisoned creature loses a
// point of health a turn and does not heal. Methane does nothing until fire touches it,
// and then all of it that lies together explodes at once. Deep water puts fire out, but
// what the player swims with may slip from the pack and drift.

import * as C from './colours';
import { play } from './sound';
import { floor, game, hurtPlayer, say, sees } from './game';
import { dropAt, itemName, loose, removeFromPack } from './items';
import {
    DIRS8,
    F_DOOR,
    F_FLAMMABLE,
    F_SOLID,
    F_WATER,
    Floor,
    ground,
    H,
    idx,
    inside,
    isDeep,
    Point,
    T_ASH,
    T_DOOR,
    tileHas,
    W,
} from './level';
import { damageMonster, Monster, monsterAt, The } from './monsters';

/** Turns a creature alight burns for, unless water puts it out. */
const BURN_TURNS = 4;
/** Methane thinner than this does not catch. */
const METHANE_MIN = 2;
/** Methane a vent adds each turn, and the most a floor holds. */
const VENT_FLOW = 12;
const METHANE_CAP = 900;

export function isWater(t: number): boolean {
    return tileHas(t, F_WATER);
}

export function flammable(t: number): boolean {
    return tileHas(t, F_FLAMMABLE);
}

/** Turns a tile burns for, once alight. */
function burnTime(t: number): number {
    return t === T_DOOR ? 6 : 3;
}

function here(f: Floor): boolean {
    return f === game.floors[game.depth];
}

// ---------------------------------------------------------------------
// Fire
// ---------------------------------------------------------------------

/**
 * Set fire to a cell. Grass and doors catch; other floor catches only when `turns` is given,
 * as for a potion of incineration. Methane in the cell explodes. Returns whether it caught.
 */
export function ignite(f: Floor, x: number, y: number, turns = 0): boolean {
    if (!inside(x, y)) return false;
    const i = idx(x, y);
    const t = f.tiles[i];
    if ((tileHas(t, F_SOLID) && !tileHas(t, F_DOOR)) || isWater(t)) return false;
    if (f.methane[i] >= METHANE_MIN) {
        explode(f, x, y);
        return true;
    }
    const time = flammable(t) ? Math.max(burnTime(t), turns) : turns;
    if (time <= 0) return false;
    if (f.fire[i] === 0 && here(f) && sees(x, y)) play('fire');
    f.fire[i] = Math.max(f.fire[i], time);
    catchFire(f, x, y);
    return true;
}

/** Whoever stands in a cell catches fire. */
function catchFire(f: Floor, x: number, y: number): void {
    if (x === game.x && y === game.y && here(f)) setPlayerAlight();
    const m = monsterAt(f, x, y);
    if (m !== undefined) setAlight(m);
}

function setPlayerAlight(): void {
    if (isWater(floor().tiles[idx(game.x, game.y)])) return;
    if (game.burning === 0) say('You catch fire!', C.ORANGE_RED, true);
    game.burning = BURN_TURNS;
}

export function setAlight(m: Monster): void {
    if (m.kind.fireImmune || isWater(floor().tiles[idx(m.x, m.y)])) return;
    if (m.burning === 0 && sees(m.x, m.y)) say(`${The(m)} catches fire!`, C.ORANGE);
    m.burning = BURN_TURNS;
}

/** All the methane that lies together with a cell explodes at once. */
function explode(f: Floor, x: number, y: number): void {
    const cells: Point[] = [];
    const queue = [idx(x, y)];
    const done = new Uint8Array(W * H);
    done[queue[0]] = 1;
    for (let head = 0; head < queue.length; head++) {
        const c = queue[head];
        const cx = c % W;
        const cy = Math.floor(c / W);
        cells.push({ x: cx, y: cy });
        f.methane[c] = 0;
        for (const [dx, dy] of DIRS8) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inside(nx, ny)) continue;
            const n = idx(nx, ny);
            if (done[n] || f.methane[n] < METHANE_MIN) continue;
            done[n] = 1;
            queue.push(n);
        }
    }
    if (here(f)) {
        evt.emit('blast', { cells });
        if (cells.some((c) => sees(c.x, c.y))) say('The methane explodes!', C.ORANGE_RED, true);
        else say('You hear an explosion.', C.ORANGE, true);
    }
    for (const c of cells) {
        const i = idx(c.x, c.y);
        if (!isWater(f.tiles[i])) f.fire[i] = Math.max(f.fire[i], 2);
        const dmg = game.rng.range(8, 14);
        if (here(f) && c.x === game.x && c.y === game.y) {
            hurtPlayer(dmg, 'an explosion', 'fire');
            setPlayerAlight();
        }
        const m = monsterAt(f, c.x, c.y);
        if (m !== undefined) {
            damageMonster(f, m, dmg, 'blast');
            if (m.hp > 0) setAlight(m);
        }
    }
}

// ---------------------------------------------------------------------
// The world's turn
// ---------------------------------------------------------------------

/** What the player has been told is in sight, so that each is told once until it is gone. */
let toldFire = false;
let toldGas = false;

export function resetTerrainNews(): void {
    toldFire = false;
    toldGas = false;
}

/** Run the world's turns up to the present tick. */
export function terrainCatchUp(f: Floor): void {
    while (game.envTime + 100 <= game.time) {
        game.envTime += 100;
        terrainTurn(f);
        if (game.hp <= 0) return;
    }
}

function terrainTurn(f: Floor): void {
    // Methane seeps up, but not into flames
    if (f.vents.length > 0) {
        let total = 0;
        for (let i = 0; i < W * H; i++) total += f.methane[i];
        for (const v of f.vents) {
            if (total < METHANE_CAP && !fireNear(f, v.x, v.y))
                f.methane[idx(v.x, v.y)] += VENT_FLOW;
        }
    }
    spreadFire(f);
    diffuse(f, f.caustic, 0.97);
    diffuse(f, f.methane, 1);
    for (const m of [...f.monsters]) if (m.hp > 0) monsterTerrain(f, m);
    playerTerrain(f);
    driftItems(f);
    news(f);
}

function spreadFire(f: Floor): void {
    const lit: number[] = [];
    const explosions: number[] = [];
    for (let i = 0; i < W * H; i++) {
        if (f.fire[i] === 0) continue;
        const x = i % W;
        const y = Math.floor(i / W);
        for (const [dx, dy] of DIRS8) {
            const nx = x + dx;
            const ny = y + dy;
            if (!inside(nx, ny)) continue;
            const n = idx(nx, ny);
            if (f.methane[n] >= METHANE_MIN) explosions.push(n);
            const t = f.tiles[n];
            if (f.fire[n] > 0 || !flammable(t)) continue;
            if (game.rng.chance(t === T_DOOR ? 0.15 : 0.3)) lit.push(n);
        }
        if (f.methane[i] >= METHANE_MIN) explosions.push(i);
        f.fire[i]--;
        if (f.fire[i] === 0 && flammable(f.tiles[i])) setTile(f, i, T_ASH);
        // Scrolls on the ground burn
        const fi = f.items.find((o) => idx(o.x, o.y) === i);
        if (fi !== undefined && fi.item.kind.category === 'scroll') {
            f.items = f.items.filter((o) => o !== fi);
            if (here(f) && sees(x, y)) say(`${capital(itemName(fi.item))} burns up.`, C.ORANGE);
        }
    }
    for (const n of lit) ignite(f, n % W, Math.floor(n / W));
    for (const n of explosions) {
        if (f.methane[n] >= METHANE_MIN) explode(f, n % W, Math.floor(n / W));
    }
}

function fireNear(f: Floor, x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (inside(x + dx, y + dy) && f.fire[idx(x + dx, y + dy)] > 0) return true;
        }
    }
    return false;
}

/** Change a tile, on the engine's map too while the player is on this floor. */
function setTile(f: Floor, i: number, t: number): void {
    ground.version++;
    f.tiles[i] = t;
    if (f.seen[i] !== 0 && sees(i % W, Math.floor(i / W))) f.seen[i] = t;
    if (here(f)) map.set(i % W, Math.floor(i / W), t);
}

/** Gas spreads into the open cells around it, and caustic gas thins as it goes. */
function diffuse(f: Floor, gas: Float32Array, keep: number): void {
    let any = false;
    for (let i = 0; i < W * H; i++) {
        if (gas[i] > 0) {
            any = true;
            break;
        }
    }
    if (!any) return;
    const next = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (!holdsGas(f, x, y)) continue;
            let sum = 0;
            let n = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!holdsGas(f, x + dx, y + dy)) continue;
                    sum += gas[idx(x + dx, y + dy)];
                    n++;
                }
            }
            const v = (sum / n) * keep;
            next[i] = v < 0.3 ? 0 : v;
        }
    }
    gas.set(next);
}

/** Gas fills open cells; a door holds it back unless someone stands in it. */
function holdsGas(f: Floor, x: number, y: number): boolean {
    if (!inside(x, y)) return false;
    const t = f.tiles[idx(x, y)];
    if (t === T_DOOR) {
        return (here(f) && x === game.x && y === game.y) || monsterAt(f, x, y) !== undefined;
    }
    return !tileHas(t, F_SOLID);
}

function poisonFrom(f: Floor, i: number): number {
    const g = f.caustic[i];
    return g < 0.5 ? 0 : math.clamp(Math.round(g / 4), 1, 5);
}

function playerTerrain(f: Floor): void {
    const i = idx(game.x, game.y);
    const t = f.tiles[i];
    if (isWater(t) && game.burning > 0) {
        game.burning = 0;
        say('The water puts out the flames.', C.LIGHT_WATER);
    }
    if (f.fire[i] > 0) setPlayerAlight();
    if (game.burning > 0) {
        game.burning--;
        hurtPlayer(game.rng.range(2, 4), 'burning', 'fire');
        ignite(f, game.x, game.y);
        if (game.burning === 0 && game.hp > 0) say('You are no longer burning.', C.LIGHT_STONE);
    }
    const p = poisonFrom(f, i);
    if (p > 0) {
        if (game.poison === 0) say('The caustic gas burns your lungs!', C.LIGHT_GREEN, true);
        game.poison += p;
    }
    if (game.poison > 0 && game.hp > 0) {
        game.poison--;
        hurtPlayer(1, 'caustic gas', 'poison');
        if (game.poison === 0 && game.hp > 0) say('You feel less sick.', C.LIGHT_STONE);
    }
    // Swimming, the pack may lose something
    if (isDeep(t) && game.rng.chance(0.5)) {
        const can = loose();
        if (can.length > 0) {
            const it = game.rng.pick(can);
            removeFromPack(it);
            dropAt(f, it, game.x, game.y);
            say(
                `Your ${itemName(it, false)} slips from your pack and floats away!`,
                C.LIGHT_WATER,
                true,
            );
        }
    }
}

function monsterTerrain(f: Floor, m: Monster): void {
    const i = idx(m.x, m.y);
    if (isWater(f.tiles[i])) m.burning = 0;
    if (f.fire[i] > 0) setAlight(m);
    if (m.burning > 0) {
        m.burning--;
        ignite(f, m.x, m.y);
        damageMonster(f, m, game.rng.range(2, 4), 'fire');
        if (m.hp <= 0) return;
    }
    m.poison += poisonFrom(f, i);
    if (m.poison > 0) {
        m.poison--;
        damageMonster(f, m, 1, 'poison');
    }
}

/** Items in deep water drift. */
function driftItems(f: Floor): void {
    for (const fi of f.items) {
        if (!isDeep(f.tiles[idx(fi.x, fi.y)]) || !game.rng.chance(0.5)) continue;
        const [dx, dy] = game.rng.pick(DIRS8);
        const nx = fi.x + dx;
        const ny = fi.y + dy;
        if (!inside(nx, ny) || tileHas(f.tiles[idx(nx, ny)], F_SOLID)) continue;
        if (f.items.some((o) => o !== fi && o.x === nx && o.y === ny)) continue;
        fi.x = nx;
        fi.y = ny;
        fi.spotted = sees(nx, ny);
    }
}

/** Fire and gas that come into sight stop travelling, once until they are gone. */
function news(f: Floor): void {
    if (!here(f)) return;
    let fire = false;
    let gas = false;
    for (let i = 0; i < W * H; i++) {
        if (game.visible[i] === 0) continue;
        if (f.fire[i] > 0) fire = true;
        if (f.caustic[i] >= 1) gas = true;
    }
    if (fire && !toldFire) say('You see flames.', C.ORANGE, true);
    if (gas && !toldGas) say('You see a cloud of caustic gas.', C.LIGHT_GREEN, true);
    toldFire = fire;
    toldGas = gas;
}

function capital(text: string): string {
    return text[0].toUpperCase() + text.slice(1);
}

// ---------------------------------------------------------------------
// Potions that make terrain
// ---------------------------------------------------------------------

/** Flames burst out over the cells within reach of a cell. */
export function burst(f: Floor, x: number, y: number): void {
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dy * dy > 4) continue;
            ignite(f, x + dx, y + dy, game.rng.range(3, 5));
        }
    }
}

/** A cloud of caustic gas comes out at a cell. */
export function gasCloud(f: Floor, x: number, y: number): void {
    f.caustic[idx(x, y)] += 600;
}

/** What a monster steers clear of: deep water, fire, and caustic gas it isn't already in. */
export function hazardFor(f: Floor, m: Monster, x: number, y: number): boolean {
    const i = idx(x, y);
    if (isDeep(f.tiles[i])) return true;
    if (f.fire[i] > 0 && !m.kind.fireImmune) return true;
    return f.caustic[i] >= 1 && f.caustic[idx(m.x, m.y)] < 1;
}
