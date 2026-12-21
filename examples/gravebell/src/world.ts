// The map as the game sees it: its rooms, its layers and what stands in a cell.
//
// A map has six layers, the most dithr allows:
//   ground  always drawn, and an empty cell of it is outside the world
//   props   what stands on the ground at any hour: stones, fences, the hut
//   waking  drawn in the waking hour only
//   dead    drawn in the dead hour only
//   over    drawn above the apprentice: tree crowns, lamp heads
//   things  the objects: where the game starts, what can be picked up, the graves

import { FLAG_SOLID, TILE } from './sprites';

export type Hour = 'waking' | 'dead';

interface World {
    /** The map's size in tiles. */
    w: number;
    h: number;
    /** A room's size in tiles, as MAP SETTINGS has it. */
    roomW: number;
    roomH: number;
    /** The number of each tile layer. */
    ground: number;
    props: number;
    waking: number;
    dead: number;
    over: number;
    hour: Hour;
    /** The props layer as the map file has it, to put back for a new game. */
    propsAtStart: number[];
}

export const world: World = {
    w: 0,
    h: 0,
    roomW: 40,
    roomH: 20,
    ground: 0,
    props: 1,
    waking: 2,
    dead: 3,
    over: 4,
    hour: 'waking',
    propsAtStart: [],
};

/** Read the map in use: call once after it loads. */
export function readWorld(): void {
    const data = map.data();
    const names = map.layers();
    const layerNamed = (name: string, otherwise: number): number => {
        const at = names.indexOf(name);
        return at >= 0 ? at : otherwise;
    };

    world.w = map.width();
    world.h = map.height();
    world.roomW = data?.roomW ?? 40;
    world.roomH = data?.roomH ?? 20;
    world.ground = layerNamed('ground', 0);
    world.props = layerNamed('props', 1);
    world.waking = layerNamed('waking', 2);
    world.dead = layerNamed('dead', 3);
    world.over = layerNamed('over', 4);
    world.propsAtStart = data?.layers[world.props]?.data?.slice() ?? [];
}

/** Put back what the game has cut and dug. */
export function resetWorld(): void {
    world.hour = 'waking';
    for (let at = 0; at < world.propsAtStart.length; at++) {
        const cx = at % world.w;
        const cy = math.flr(at / world.w);
        if (map.get(cx, cy, world.props) !== world.propsAtStart[at]) {
            map.set(cx, cy, world.propsAtStart[at], world.props);
        }
    }
}

/** The layer drawn for the hour it is. */
export function hourLayer(): number {
    return world.hour === 'waking' ? world.waking : world.dead;
}

/** The sprite in a cell of a layer, or -1 for an empty cell. */
export function spriteAt(cx: number, cy: number, layer: number): number {
    return map.get(cx, cy, layer) - 1;
}

/** Whether a sprite flag is set on what stands in a cell: the props or the hour's layer. */
export function standingFlag(cx: number, cy: number, flag: number): boolean {
    const prop = spriteAt(cx, cy, world.props);
    const timed = spriteAt(cx, cy, hourLayer());
    return (prop >= 0 && gfx.fget(prop, flag)) || (timed >= 0 && gfx.fget(timed, flag));
}

/** Whether a cell cannot be walked on. */
export function solidCell(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= world.w || cy >= world.h) return true;
    const floor = spriteAt(cx, cy, world.ground);
    if (floor < 0 || gfx.fget(floor, FLAG_SOLID)) return true;
    return standingFlag(cx, cy, FLAG_SOLID);
}

/** Whether a pixel of the world cannot be walked on. */
export function solidAt(px: number, py: number): boolean {
    return solidCell(math.flr(px / TILE), math.flr(py / TILE));
}
