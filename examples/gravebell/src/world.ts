// The maps as the game sees them: rooms, layers and what stands in a cell.
//
// The village and the tower have six layers, the most dithr allows:
//   ground  always drawn, and an empty cell of it is outside the world
//   props   what stands on the ground at any hour: stones, fences, houses
//   waking  drawn in the waking hour only
//   dead    drawn in the dead hour only
//   over    drawn above the apprentice: tree crowns, lamp heads
//   things  the objects: doors, what can be read, who can be spoken to, the lost names
//
// The other maps have no hour layers: a house, the Barrow and the manor are the same at
// either hour. In the tower a stair is a tile of an hour's layer with the `bridge` flag, over
// a stairwell that is solid ground: it can be climbed in that hour only.

import { FLAG_BRIDGE, FLAG_SOLID, TILE } from './sprites';

export type Hour = 'waking' | 'dead';

interface World {
    /** The name of the map in use. */
    name: string;
    /** The map's size in tiles. */
    w: number;
    h: number;
    /** A room's size in tiles, as MAP SETTINGS has it. */
    roomW: number;
    roomH: number;
    /** The number of each tile layer, or -1 where the map has none of that name. */
    ground: number;
    props: number;
    waking: number;
    dead: number;
    over: number;
    hour: Hour;
    /** How deep the night is: the number of the three creatures that have fallen. */
    stage: number;
}

export const world: World = {
    name: '',
    w: 0,
    h: 0,
    roomW: 40,
    roomH: 20,
    ground: 0,
    props: 1,
    waking: -1,
    dead: -1,
    over: -1,
    hour: 'waking',
    stage: 0,
};

/** The map the game starts on: the one cart.json names in startMap. */
export let firstMap = '';

/** Each map's props layer as its file has it, to put back for a new game. */
const propsAtStart: Record<string, number[]> = {};

/** Use a map from now on. False when the cart has none of that name. */
export function enterMap(name: string): boolean {
    if (!map.load(name)) return false;
    const data = map.data();
    const names = map.layers();

    world.name = name;
    world.w = map.width();
    world.h = map.height();
    world.roomW = data?.roomW ?? 40;
    world.roomH = data?.roomH ?? 20;
    world.ground = names.indexOf('ground');
    world.props = names.indexOf('props');
    world.waking = names.indexOf('waking');
    world.dead = names.indexOf('dead');
    world.over = names.indexOf('over');
    return true;
}

/** Whether the map in use is under the sky, where the moon casts shadows. */
export function outdoors(): boolean {
    return world.name === 'village';
}

/** Do something on each map of the cart in turn, then come back to the one in use. */
export function onEachMap(visit: () => void): void {
    const back = world.name;
    for (const name of map.list()) {
        if (enterMap(name)) visit();
    }
    if (back !== '') enterMap(back);
}

/** Read every map once: call when the cart starts. */
export function readMaps(): void {
    firstMap = map.current();
    onEachMap(() => {
        propsAtStart[world.name] = map.data()?.layers[world.props]?.data?.slice() ?? [];
    });
    enterMap(firstMap);
}

/** Put back what the game has cut and dug, on every map. */
export function resetWorld(): void {
    world.hour = 'waking';
    world.stage = 0;
    onEachMap(() => {
        const start = propsAtStart[world.name] ?? [];
        for (let at = 0; at < start.length; at++) {
            const cx = at % world.w;
            const cy = math.flr(at / world.w);
            if (map.get(cx, cy, world.props) !== start[at]) {
                map.set(cx, cy, start[at], world.props);
            }
        }
    });
}

/** The layer drawn for the hour it is, or -1 on a map that has none. */
export function hourLayer(): number {
    return world.hour === 'waking' ? world.waking : world.dead;
}

/** The sprite in a cell of a layer, or -1 for an empty cell or a layer the map has not. */
export function spriteAt(cx: number, cy: number, layer: number): number {
    return layer < 0 ? -1 : map.get(cx, cy, layer) - 1;
}

/** Whether a sprite flag is set on what stands in a cell: the props or the hour's layer. */
export function standingFlag(cx: number, cy: number, flag: number): boolean {
    return map.flag(cx, cy, flag, world.props) || map.flag(cx, cy, flag, hourLayer());
}

/** Whether a cell cannot be walked on. */
export function solidCell(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= world.w || cy >= world.h) return true;
    if (standingFlag(cx, cy, FLAG_SOLID)) return true;
    // A bridge carries the apprentice over ground that would not: water
    if (standingFlag(cx, cy, FLAG_BRIDGE)) return false;
    const floor = spriteAt(cx, cy, world.ground);
    return floor < 0 || gfx.fget(floor, FLAG_SOLID);
}

/** Whether a pixel of the world cannot be walked on. */
export function solidAt(px: number, py: number): boolean {
    return solidCell(math.flr(px / TILE), math.flr(py / TILE));
}

/**
 * Whether something that walks cannot stand with its sprite's top-left corner at a pixel:
 * its feet are a box 8 wide and 6 tall at the bottom of the sprite.
 */
export function feetBlocked(x: number, y: number): boolean {
    const left = x + 2;
    const right = x + 9;
    const top = y + 6;
    const bottom = y + 11;
    return (
        solidAt(left, top) || solidAt(right, top) || solidAt(left, bottom) || solidAt(right, bottom)
    );
}
