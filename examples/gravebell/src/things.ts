// What the map's object layer holds, and what the apprentice can do with it. Each is an
// object drawn on the MAP tab, and its type says what it is:
//   door    leads to an object of another map. `map` and `to` name where; `out` on the far
//           one says which side of it the apprentice comes out on. With `push` it is walked
//           against, and without it stood on. `hour` keeps it for one hour; `shut` is what
//           to say when it does not open
//   read    a stone, a sign, a book: `text`, and `hour` for one that is there for one hour
//   talk    someone behind a shutter: `text` in the waking hour, `dead` in the dead hour.
//           `manor` and `tower` are said in place of `text` once the night leads there
//   bell    an hour bell, or with `rings` set to `den` or `belfry` the bell of a creature's den
//   name    a lost name under soft earth: `flag` is its number and `text` the name
//   pickup  a thing to walk onto: the spade, or one that is kept, which has a `flag`: a
//           `flame` (`text` is what to say of it), a `key`, a `bigkey`
//   grave   one of the three open graves: `of` names the creature whose grave good it wants
//   lock    a door that a key opens, and `biglock` one that the great key opens
//   gate    bars that rise when the `switch` with the same `flag` is struck
//   crack   cracked stone that the hammer's peal brings down
//   web     a cobweb or a briar that the lantern burns away: `text` is what to call it,
//           and `climbs` how many rows of the map it is drawn climbing over what is behind it
//   dark    lies over a whole room, which is drawn dark: see light.ts. With `until`, the
//           room is dark only until that flag is set
//   sconce  lit with the lantern, it lights the dark round it. One with a `flag` stays lit;
//           one without is cold again each time its room comes into view
//   chest   opened with Z: `gives` names what is in it and `text` is what to say of it
//   boss    the creature of a den: see boss.ts
//   keeper  the gravekeeper, held in the manor's cellar: Z frees him, which sets his
//           `flag`, and `text` is what he says. The one named `keeper-home` is where he sits
//           in the hut after that, and what he says there
//   rest    named `<map>-rest`: where a fall on that map wakes the apprentice, in place of
//           its mouth, once the flag it names as `after` is set
//   enemy   see enemies.ts
//
// A `flag` is a number among the world's flags, which the save keeps: what is found stays
// found, and what is opened stays open. A lock, a gate and a crack each lie over tiles of
// the props layer that bar the way, and those are taken off the map when the flag is set.
//
// The game looks only at the things of the room in view, read when the room comes into view.

import { held } from './controls';
import { player, reaches, standsAt } from './player';
import { roomRect } from './room';
import {
    HALF,
    S_CHEST_OPEN,
    S_GRAVE_FILLED,
    S_HEAP,
    S_KEEPER,
    S_KEEPER_TOP,
    S_NAME_PLATE,
    S_SCONCE_OFF,
    S_SCONCE_ON,
    S_STONE_FIRST,
    S_STONE_LAST,
    S_SWITCH_ON,
    TILE,
} from './sprites';
import { onEachMap, spriteAt, world } from './world';

/** The types of thing that Z does something with when the apprentice faces one. */
const USED_WITH_Z = ['read', 'talk', 'bell', 'door', 'switch', 'chest', 'sconce', 'web', 'keeper'];
/** The types that bar the way until their flag is set. */
const BARS = ['lock', 'biglock', 'gate', 'crack', 'web'];
/** The things walked onto that are kept, by name. */
const KEPT = ['flame', 'key', 'bigkey'];
/** How far outside its rectangle a thing can still be reached, in pixels. */
const NEAR = 3;
/** How near a thing to use must be, in pixels from the apprentice's middle, to be marked. */
const MARK_NEAR = 21;
/** What is marked when near: not doors, which show for themselves, nor webs and bars. */
const MARKED = ['read', 'switch', 'chest', 'bell', 'sconce', 'keeper'];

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

/** How near a thing to keep must be to be taken, in pixels. */
const TAKE_NEAR = 10;

let inRoom: DithrMapObject[] = [];
/** The sconces with no flag that are lit in the room in view, each by where it stands. */
const litForNow = new Set<number>();
/**
 * Those of them in the hall of a creature still to be beaten: they stay lit when the room is
 * left, or the last flame goes out, until he puts them out or the game starts again.
 */
const litInHall = new Set<number>();
/** The rectangle of the room whose things were read, in pixels of the map. */
let roomRead: Rect = { x: 0, y: 0, w: 0, h: 0 };
/** The dark room the view is sliding away from, if it was one. */
let darkBefore: Rect | null = null;
/** The world's flags that are set: each is a number a thing of some map has as its `flag`. */
const flags = new Set<number>();
/** Which of the flags are lost names and which are flames to keep, on every map. */
let nameFlags: number[] = [];
let flameFlags: number[] = [];
/** The flag of each of the three graves, by the creature it is the grave of. */
let graveFlags: Record<string, number> = {};
let keeperFlag = -1;
/** The keys in hand on the map in use: those taken there, less those turned in its locks. */
let keys = 0;
let bigKey = false;

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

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

/** Read the things of the room in view. With `sliding`, the room before is still in sight. */
export function readRoom(sliding = false): void {
    darkBefore = sliding ? darkHere() : null;
    const room = roomRect();
    roomRead = { x: room.x, y: room.y, w: room.w, h: room.h };
    // What bars the way stands in the wall between two rooms, and is met from either
    const round = map.objectsIn(room.x - TILE, room.y - TILE, room.w + 2 * TILE, room.h + 2 * TILE);
    inRoom = map
        .objectsIn(room.x, room.y, room.w, room.h)
        .filter((thing) => !BARS.includes(thing.type))
        .concat(round.filter((thing) => BARS.includes(thing.type)));
    countKeys();

    // A sconce that does not stay lit is cold again, but in a creature's hall
    litForNow.clear();
    for (const thing of inRoom) {
        if (thing.type !== 'sconce' || flagOf(thing) >= 0) continue;
        const at = cellX(thing) + cellY(thing) * world.w;
        if (litInHall.has(at)) litForNow.add(at);
        const sprite = litInHall.has(at) ? S_SCONCE_ON : S_SCONCE_OFF;
        map.set(cellX(thing), cellY(thing), sprite + 1, world.props);
    }
}

/** The view has come to rest on the room: the one before is out of sight. */
export function settleRoom(): void {
    darkBefore = null;
}

/** The things of the room in view, as `readRoom` found them. */
export function roomThings(): DithrMapObject[] {
    return inRoom;
}

/** Whether Z can do something with a thing just now. */
function usable(thing: DithrMapObject): boolean {
    if (!USED_WITH_Z.includes(thing.type) || !atThisHour(thing)) return false;
    if (thing.type === 'door' && textOf(thing, 'push') === '') return false;
    // A lever that is thrown and a chest that is open have no more to give
    if ((thing.type === 'switch' || thing.type === 'chest') && done(thing)) return false;
    if (thing.type === 'web' && done(thing)) return false;
    if (thing.type === 'sconce' && isLit(thing)) return false;
    // The keeper is in his cell until he is freed, and at home after
    if (thing.type === 'keeper' && done(thing) !== isHome(thing)) return false;
    return true;
}

/** What the apprentice faces and can use with Z: something to read, someone, a bell, a door. */
export function facing(): DithrMapObject | null {
    const at = reaches();
    for (const thing of inRoom) {
        if (usable(thing) && holds(thing, at.x, at.y, NEAR)) return thing;
    }
    return null;
}

/**
 * The nearest thing to use with Z that the apprentice is beside but does not face, so that a
 * mark can show over it: something to read, a lever, a chest, a bell, a sconce, the keeper.
 */
export function besideToUse(): DithrMapObject | null {
    const x = player.x + HALF;
    const y = player.y + HALF;
    let best: DithrMapObject | null = null;
    let bestAway = Infinity;
    for (const thing of inRoom) {
        if (!MARKED.includes(thing.type) || !usable(thing)) continue;
        if (!holds(thing, x, y, MARK_NEAR)) continue;
        const away = math.dist(x, y, thing.x + thing.w / 2, thing.y + thing.h / 2);
        if (away < bestAway) {
            best = thing;
            bestAway = away;
        }
    }
    return best;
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
            held('up') &&
            holds(thing, player.x + HALF, player.y + 3, 0)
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

/** The open grave a cell of the map is part of, if it is part of one. */
export function graveAt(cx: number, cy: number): DithrMapObject | null {
    const x = cx * TILE + TILE / 2;
    const y = cy * TILE + TILE / 2;
    for (const thing of inRoom) {
        if (thing.type === 'grave' && holds(thing, x, y, 0)) return thing;
    }
    return null;
}

/** The things of the room within reach of a pixel of the map: what a peal carries to. */
export function thingsNear(x: number, y: number, reach: number): DithrMapObject[] {
    return inRoom.filter((thing) => {
        const dx = Math.max(thing.x - x, 0, x - (thing.x + thing.w));
        const dy = Math.max(thing.y - y, 0, y - (thing.y + thing.h));
        return dx * dx + dy * dy <= reach * reach;
    });
}

/** What bars the way and is leaned on: a lock, a gate or a crack the apprentice is up against. */
export function barLeanedOn(): DithrMapObject | null {
    for (const thing of inRoom) {
        if (!BARS.includes(thing.type) || done(thing)) continue;
        const beside =
            player.x + TILE > thing.x &&
            player.x < thing.x + thing.w &&
            player.y + 15 > thing.y &&
            player.y + 3 < thing.y + thing.h;
        if (beside) return thing;
    }
    return null;
}

// =====================================================================
// Dark rooms and their sconces
// =====================================================================

function cellX(thing: DithrMapObject): number {
    return math.flr(thing.x / TILE);
}

function cellY(thing: DithrMapObject): number {
    return math.flr(thing.y / TILE);
}

/** The rectangle of the room in view if it is dark just now, in pixels of the map. */
export function darkHere(): Rect | null {
    const room = roomRead;
    for (const thing of inRoom) {
        // The dark of the room next door lies along this one's edge, and is not this one's
        if (thing.type !== 'dark' || thing.x !== room.x || thing.y !== room.y) continue;
        const until = thing.props.until;
        if (typeof until === 'number' && flags.has(until)) continue;
        // A dark that `sconces` lift is gone while that many of the room's are lit
        const lift = thing.props.sconces;
        if (typeof lift === 'number' && sconcesHere().filter(isLit).length >= lift) continue;
        return room;
    }
    return null;
}

/** The dark rooms in sight: the one in view, and while the view slides the one before. */
export function darkInSight(): Rect[] {
    const here = darkHere();
    const rooms = here ? [here] : [];
    if (darkBefore) rooms.push(darkBefore);
    return rooms;
}

export function isLit(sconce: DithrMapObject): boolean {
    return done(sconce) || litForNow.has(cellX(sconce) + cellY(sconce) * world.w);
}

/** The sconces of the room in view. */
export function sconcesHere(): DithrMapObject[] {
    return inRoom.filter((thing) => thing.type === 'sconce');
}

/** Light a sconce: for good if it has a flag, and if not until its room is left. */
export function lightSconce(sconce: DithrMapObject): void {
    if (flagOf(sconce) >= 0) {
        finish(sconce);
        return;
    }
    const at = cellX(sconce) + cellY(sconce) * world.w;
    litForNow.add(at);
    if (inRoom.some((thing) => thing.type === 'boss' && !done(thing))) litInHall.add(at);
    map.set(cellX(sconce), cellY(sconce), S_SCONCE_ON + 1, world.props);
}

/** Put out a sconce that does not stay lit. */
export function snuffSconce(sconce: DithrMapObject): void {
    if (flagOf(sconce) >= 0) return;
    litForNow.delete(cellX(sconce) + cellY(sconce) * world.w);
    litInHall.delete(cellX(sconce) + cellY(sconce) * world.w);
    map.set(cellX(sconce), cellY(sconce), S_SCONCE_OFF + 1, world.props);
}

// =====================================================================
// The world's flags
// =====================================================================

/** The flag of a thing, or -1 when it has none. */
function flagOf(thing: DithrMapObject): number {
    const flag = thing.props.flag;
    return typeof flag === 'number' ? flag : -1;
}

/** Whether a thing's flag is set: the name found, the flame taken, the lock opened. */
export function done(thing: DithrMapObject): boolean {
    return flags.has(flagOf(thing));
}

function isKept(thing: DithrMapObject): boolean {
    return thing.type === 'pickup' && KEPT.includes(thing.name) && flagOf(thing) >= 0;
}

/** Find which flags are what, on every map: call when the cart starts. */
export function countFlags(): void {
    nameFlags = [];
    flameFlags = [];
    graveFlags = {};
    onEachMap(() => {
        for (const thing of map.objects()) {
            if (thing.type === 'name') nameFlags.push(flagOf(thing));
            if (isKept(thing) && thing.name === 'flame') flameFlags.push(flagOf(thing));
            if (thing.type === 'grave') graveFlags[textOf(thing, 'of')] = flagOf(thing);
            if (thing.type === 'keeper') keeperFlag = flagOf(thing);
        }
    });
}

/** Whether a flag of the world is set, for what is not a thing of the map in use. */
export function flagSet(flag: number): boolean {
    return flags.has(flag);
}

function howManySet(among: number[]): number {
    return among.filter((flag) => flags.has(flag)).length;
}

export function namesFound(): number {
    return howManySet(nameFlags);
}

export function namesToFind(): number {
    return nameFlags.length;
}

/** How many of the flames to keep have been taken: each is one more of health. */
export function flamesTaken(): number {
    return howManySet(flameFlags);
}

/** Whether the keeper's is the thing in the hut, where he sits once freed. */
export function isHome(thing: DithrMapObject): boolean {
    return thing.name === 'keeper-home';
}

/** Whether the keeper has been freed. */
export function keeperFreed(): boolean {
    return flags.has(keeperFlag);
}

/** Whether a creature's grave is filled, its grave good buried in it. */
export function graveFilled(of: string): boolean {
    return flags.has(graveFlags[of] ?? -1);
}

/** Put the map in use as a thing's flag, once set, leaves it. */
function showDone(thing: DithrMapObject): void {
    const cx = math.flr(thing.x / TILE);
    const cy = math.flr(thing.y / TILE);
    const across = Math.max(1, math.flr(thing.w / TILE));
    const down = Math.max(1, math.flr(thing.h / TILE));
    let first = -1;
    if (thing.type === 'name') first = S_NAME_PLATE;
    else if (thing.type === 'switch') first = S_SWITCH_ON;
    else if (thing.type === 'chest') first = S_CHEST_OPEN;
    else if (thing.type === 'sconce') first = S_SCONCE_ON;

    if (first >= 0) {
        map.set(cx, cy, first + 1, world.props);
        return;
    }
    // The keeper leaves his cell, and sits at home
    if (thing.type === 'keeper') {
        const home = isHome(thing);
        map.set(cx, cy, home ? S_KEEPER + 1 : 0, world.props);
        map.set(cx, cy - 1, home ? S_KEEPER_TOP + 1 : 0, world.props);
        return;
    }
    if (thing.type !== 'grave' && !BARS.includes(thing.type)) return;
    for (let j = 0; j < down; j++) {
        for (let i = 0; i < across; i++) {
            // The earth is back over a grave, and the way is clear where it was barred
            const cell = thing.type === 'grave' ? S_GRAVE_FILLED + i + j * 16 + 1 : 0;
            map.set(cx + i, cy + j, cell, world.props);
        }
    }
    // The heap of earth beside a grave went back into it
    if (thing.type !== 'grave') return;
    for (let i = 0; i < 2; i++) {
        const x = cx + across + i;
        const y = cy + down - 1;
        if (spriteAt(x, y, world.props) === S_HEAP + i) map.set(x, y, 0, world.props);
    }
}

/** Set a thing's flag, and show it on everything of the map in use that has that flag. */
export function finish(thing: DithrMapObject): void {
    setFlag(flagOf(thing));
}

/**
 * Where a fall wakes the apprentice on the map in use, in place of its mouth: the thing
 * named `<map>-rest`, once the flag it names as `after` is set. Null until then.
 */
export function restOf(name: string): DithrMapObject | null {
    const rest = map.object(`${name}-rest`);
    const after = rest ? rest.props.after : undefined;
    return rest && typeof after === 'number' && flags.has(after) ? rest : null;
}

/** Set a flag, and show it on everything of every map that has it. */
export function setFlagEverywhere(flag: number): void {
    if (flag < 0) return;
    flags.add(flag);
    onEachMap(() => {
        for (const thing of map.objects()) if (flagOf(thing) === flag) showDone(thing);
    });
    countKeys();
}

/** Set a flag, and show it on everything of the map in use that has it. */
export function setFlag(flag: number): void {
    if (flag < 0) return;
    flags.add(flag);
    for (const thing of map.objects()) {
        if (flagOf(thing) === flag) showDone(thing);
    }
    countKeys();
}

/** The world's flags as the save keeps them: hexadecimal, four flags to a digit, flag 0 last. */
export function flagsKept(): string {
    let top = -1;
    flags.forEach((flag) => {
        top = Math.max(top, flag);
    });
    let hex = '';
    for (let from = 0; from <= top; from += 4) {
        let digit = 0;
        for (let bit = 0; bit < 4; bit++) if (flags.has(from + bit)) digit |= 1 << bit;
        hex = digit.toString(16) + hex;
    }
    return hex === '' ? '0' : hex;
}

/** Set the world's flags from what the save kept, and show each on its map. */
export function restoreFlags(hex: string): void {
    flags.clear();
    litInHall.clear();
    for (let at = 0; at < hex.length; at++) {
        const digit = parseInt(hex[hex.length - 1 - at], 16) || 0;
        for (let bit = 0; bit < 4; bit++) if ((digit & (1 << bit)) !== 0) flags.add(at * 4 + bit);
    }
    onEachMap(() => {
        for (const thing of map.objects()) if (done(thing)) showDone(thing);
    });
    countKeys();
}

// =====================================================================
// What is kept
// =====================================================================

/** Count the keys in hand on the map in use: its keys taken, less its locks opened. */
function countKeys(): void {
    let small = 0;
    let big = 0;
    for (const thing of map.objects()) {
        if (!done(thing)) continue;
        if (isKept(thing) && thing.name === 'key') small += 1;
        if (isKept(thing) && thing.name === 'bigkey') big += 1;
        if (thing.type === 'lock') small -= 1;
        if (thing.type === 'biglock') big -= 1;
    }
    keys = Math.max(0, small);
    bigKey = big > 0;
}

/** The small keys in hand. A key is of its own map, and opens any one lock there. */
export function keysHeld(): number {
    return keys;
}

export function holdsBigKey(): boolean {
    return bigKey;
}

/** The things to keep that lie in the room in view, not yet taken. */
export function keptHere(): DithrMapObject[] {
    return inRoom.filter((thing) => isKept(thing) && !done(thing));
}

/** The briar in the room in view that climbs over what is behind it, not yet burnt. */
export function climbingHere(): DithrMapObject[] {
    return inRoom.filter((thing) => typeof thing.props.climbs === 'number' && !done(thing));
}

/** Take the thing to keep the apprentice stands on, if there is one. Returns it. */
export function takeKept(): DithrMapObject | null {
    const stands = standsAt();
    for (const thing of keptHere()) {
        if (math.dist(stands.x, stands.y, thing.x + HALF, thing.y + 7) > TAKE_NEAR) continue;
        finish(thing);
        return thing;
    }
    return null;
}
