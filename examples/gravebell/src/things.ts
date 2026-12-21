// What the map's object layer holds, and what the apprentice can do with it. Each is an
// object drawn on the MAP tab, and its type says what it is:
//   door   leads to an object of another map. `map` and `to` name where; `out` on the far
//          one says which side of it the apprentice comes out on. With `push` it is walked
//          against, and without it stood on. `hour` keeps it for one hour; `shut` is what
//          to say when it does not open
//   read   a stone, a sign, a book: `text`, and `hour` for one that is there for one hour
//   talk   someone behind a shutter: `text` in the waking hour, `dead` in the dead hour
//   bell   the hour bell on the green
//   name   a lost name under soft earth: `flag` is its number and `text` the name
//   pickup a thing to walk onto: the spade, or a flame that is kept for good, whose `flag`
//          is its number and `text` what to say of it
//   enemy  see enemies.ts
//
// A `flag` is a bit of the world's flags, which the save keeps: what is found stays found.
//
// The game looks only at the things of the room in view, read when the room comes into view.

import { player, reaches, standsAt } from './player';
import { roomRect } from './room';
import { S_NAME_PLATE, S_STONE_FIRST, S_STONE_LAST, TILE } from './sprites';
import { onEachMap, spriteAt, world } from './world';

/** The types of thing that Z does something with when the apprentice faces one. */
const USED_WITH_Z = ['read', 'talk', 'bell', 'door'];
/** How far outside its rectangle a thing can still be reached, in pixels. */
const NEAR = 2;

/**
 * What the common gravestones say. They are tiles of the props layer, not objects: which
 * of these a stone has comes from where it stands, so it says the same each time.
 */
const EPITAPHS = [
    'MARGERY PELL. SHE KEPT BEES.',
    'JOSIAH CRANE. GONE TO HIS REST, AND GLAD OF IT.',
    'ANNE, WIFE OF THE MILLER. THE WHEEL TURNS WITHOUT HER.',
    'THOMAS REDD, AGED NINE. THE MERE TOOK HIM.',
    'WIDOW HARKNESS. SHE OUTLIVED THREE HUSBANDS AND ONE CURSE.',
    'The name is worn away. Moss has the rest.',
    'EZRA BLOUNT, GRAVEKEEPER. HE DUG THIS ONE HIMSELF.',
    'SLEEP, AND DO NOT RISE.',
    'ABEL TURNER. HE RANG THE BELL THROUGH THE GREAT FROST.',
    'A SOLDIER OF NO COUNTRY WE KNOW.',
    'MERCY DUNN. SHE WAS KIND TO THE DEAD.',
    'OLD NAN. SHE SAID IT WOULD COME TO THIS.',
];

/** How near a flame to keep must be to be taken, in pixels. */
const TAKE_NEAR = 7;

let inRoom: DithrMapObject[] = [];
/** The world's flags: a bit for each lost name found and each flame taken. */
let flags = 0;
/** Which of the flags are lost names, and which are flames to keep. */
let nameFlags = 0;
let flameFlags = 0;

/** A text set on a thing, or '' when it has none of that name. */
export function textOf(thing: DithrMapObject, prop: string): string {
    const value = thing.props[prop];
    return typeof value === 'string' ? value : '';
}

function holds(thing: DithrMapObject, x: number, y: number, margin: number): boolean {
    return (
        x >= thing.x - margin &&
        x < thing.x + thing.w + margin &&
        y >= thing.y - margin &&
        y < thing.y + thing.h + margin
    );
}

/** Whether a thing is there at this hour. */
function atThisHour(thing: DithrMapObject): boolean {
    const hour = textOf(thing, 'hour');
    return hour === '' || hour === world.hour;
}

/** Read the things of the room in view. */
export function readRoom(): void {
    const room = roomRect();
    inRoom = map.objectsIn(room.x, room.y, room.w, room.h);
}

/** The things of the room in view, as `readRoom` found them. */
export function roomThings(): DithrMapObject[] {
    return inRoom;
}

/** What the apprentice faces and can use with Z: something to read, someone, a bell, a door. */
export function facing(): DithrMapObject | null {
    const at = reaches();
    for (const thing of inRoom) {
        if (!USED_WITH_Z.includes(thing.type)) continue;
        if (thing.type === 'door' && textOf(thing, 'push') === '') continue;
        if (atThisHour(thing) && holds(thing, at.x, at.y, NEAR)) return thing;
    }
    return null;
}

/** What the gravestone the apprentice faces says, or '' when they face none. */
export function epitaphFaced(): string {
    const at = reaches();
    const cx = math.flr(at.x / TILE);
    const cy = math.flr(at.y / TILE);
    const sprite = spriteAt(cx, cy, world.props);
    if (sprite < S_STONE_FIRST || sprite > S_STONE_LAST) return '';
    return EPITAPHS[(cx * 31 + cy * 17) % EPITAPHS.length];
}

/** The door the apprentice goes through this frame: one stood on, or one walked against. */
export function doorTaken(): DithrMapObject | null {
    const stands = standsAt();
    for (const thing of inRoom) {
        if (thing.type !== 'door' || !atThisHour(thing)) continue;
        if (textOf(thing, 'push') === '') {
            if (holds(thing, stands.x, stands.y, 0)) return thing;
        } else if (
            player.dir === 'up' &&
            input.btn('up') &&
            holds(thing, player.x + 4, player.y + 2, 0)
        ) {
            return thing;
        }
    }
    return null;
}

/** The lost name under a cell of the map, if one lies there. */
export function nameUnder(cx: number, cy: number): DithrMapObject | null {
    const x = cx * TILE + TILE / 2;
    const y = cy * TILE + TILE / 2;
    for (const thing of inRoom) {
        if (thing.type === 'name' && holds(thing, x, y, 0)) return thing;
    }
    return null;
}

function flagOf(thing: DithrMapObject): number {
    const flag = thing.props.flag;
    return typeof flag === 'number' ? flag : 0;
}

function isFlame(thing: DithrMapObject): boolean {
    return thing.type === 'pickup' && thing.name === 'flame';
}

function bitsSet(bits: number): number {
    let count = 0;
    for (let left = bits; left !== 0; left >>>= 1) count += left & 1;
    return count;
}

/** Find which flags are lost names and which are flames, on every map: call when the cart starts. */
export function countFlags(): void {
    nameFlags = 0;
    flameFlags = 0;
    onEachMap(() => {
        for (const thing of map.objects()) {
            if (thing.type === 'name') nameFlags |= 1 << flagOf(thing);
            if (isFlame(thing)) flameFlags |= 1 << flagOf(thing);
        }
    });
}

export function namesFound(): number {
    return bitsSet(flags & nameFlags);
}

export function namesToFind(): number {
    return bitsSet(nameFlags);
}

/** How many of the flames to keep have been taken: each is one more of health. */
export function flamesTaken(): number {
    return bitsSet(flags & flameFlags);
}

/** The world's flags as a number, to keep in the save. */
export function worldFlags(): number {
    return flags;
}

/** Mark a name found. Its plate shows where the earth was dug. */
export function findName(name: DithrMapObject): void {
    flags |= 1 << flagOf(name);
    map.set(math.flr(name.x / TILE), math.flr(name.y / TILE), S_NAME_PLATE + 1, world.props);
}

/** Set the world's flags, and show the plate of each name found on its map. */
export function restoreFlags(bits: number): void {
    flags = bits;
    onEachMap(() => {
        for (const thing of map.objects()) {
            if (thing.type === 'name' && (flags & (1 << flagOf(thing))) !== 0) findName(thing);
        }
    });
}

/** The flames to keep that lie in the room in view, not yet taken. */
export function flamesHere(): DithrMapObject[] {
    return inRoom.filter((thing) => isFlame(thing) && (flags & (1 << flagOf(thing))) === 0);
}

/** Take the flame the apprentice stands on, if there is one. Returns it. */
export function takeFlame(): DithrMapObject | null {
    const stands = standsAt();
    for (const flame of flamesHere()) {
        if (math.dist(stands.x, stands.y, flame.x + 4, flame.y + 5) > TAKE_NEAR) continue;
        flags |= 1 << flagOf(flame);
        return flame;
    }
    return null;
}
