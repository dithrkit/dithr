// What can be found in Cinderdeep, and what it does.
//
// There is no experience: the player grows stronger only by what they find. Potions and
// scrolls are unknown until used, and each run gives them new colours and titles, made
// from its seed. Weapons and armour may be better or worse than they look, which shows
// after a while in use or by a scroll of identify. Scrolls of enchanting are the build:
// each makes one item a step better, so where they go is the choice that matters.

import * as C from './colours';
import { article, enterFloor, floor, game, say, sees, updateSight } from './game';
import {
    DIRS8,
    F_SOLID,
    Floor,
    ground,
    H,
    idx,
    inside,
    Point,
    T_ALTAR,
    T_CAGE,
    T_DOWN,
    T_UP,
    tileHas,
    W,
} from './level';
import {
    damageMonster,
    emberTaken,
    makeMonster,
    Monster,
    monsterAt,
    pickSpecies,
    the,
    The,
    wake,
} from './monsters';
import { floorDistanceMap, lineCells, UNREACHED } from './path';
import { burst, gasCloud, ignite, setAlight } from './terrain';
import { hashText, Rng } from './rng';
import { play, Sound } from './sound';

export type Category = 'potion' | 'scroll' | 'weapon' | 'armour' | 'staff' | 'key' | 'relic';

/** How a weapon strikes. */
export type Shape = 'sneak' | 'plain' | 'line' | 'sweep';

export interface ItemKind {
    id: string;
    category: Category;
    name: string;
    sprite: number;
    /** How often it is found, against others of its category. */
    weight: number;
    about: string;
    /** For a potion or scroll: whether it helps. */
    good?: boolean;
    dmg?: [number, number];
    shape?: Shape;
    armour?: number;
    /** Armour that clanks: monsters notice its wearer from further off. */
    noisy?: boolean;
    /** The colour of a staff's orb. */
    colour?: number;
}

export interface Item {
    id: number;
    kind: ItemKind;
    /** Potions and scrolls of one kind share a slot. */
    count: number;
    /** A weapon's or armour's bonus; a staff's level. */
    ench: number;
    /** Whether the bonus is known. */
    known: boolean;
    /** A staff's charges, and turns until the next one comes back. */
    charges: number;
    recharge: number;
    /** Turns it has been used, until it is known. */
    used: number;
    /** For an item taken from a vault, the floor of that vault. */
    vault?: number;
    /** For a key, the floor of the vault it opens. */
    opens?: number;
}

export interface FloorItem {
    item: Item;
    x: number;
    y: number;
    /** The player has seen it, so it is drawn where it was seen. */
    spotted: boolean;
    /** The player put it down, so exploring leaves it be. */
    dropped?: boolean;
    /** It lies on a vault's altar. */
    altar?: boolean;
}

const K = (k: ItemKind): ItemKind => k;

export const KINDS: Record<string, ItemKind> = {
    // Potions
    healing: K({
        id: 'healing',
        category: 'potion',
        name: 'healing',
        sprite: 48,
        weight: 30,
        good: true,
        about: 'Heals every wound, and clears the mind.',
    }),
    life: K({
        id: 'life',
        category: 'potion',
        name: 'life',
        sprite: 48,
        weight: 3,
        good: true,
        about: 'Heals every wound, and adds 10 to your health for good.',
    }),
    telepathy: K({
        id: 'telepathy',
        category: 'potion',
        name: 'telepathy',
        sprite: 48,
        weight: 20,
        good: true,
        about: 'For a while you sense every creature on the floor, through walls.',
    }),
    haste: K({
        id: 'haste',
        category: 'potion',
        name: 'haste',
        sprite: 48,
        weight: 10,
        good: true,
        about: 'For a while you move and strike twice as fast.',
    }),
    descent: K({
        id: 'descent',
        category: 'potion',
        name: 'descent',
        sprite: 48,
        weight: 15,
        good: true,
        about: 'You sink through the floor to the one below.',
    }),
    darkness: K({
        id: 'darkness',
        category: 'potion',
        name: 'darkness',
        sprite: 48,
        weight: 7,
        good: false,
        about: 'Your lantern dims: you see less, but are harder to notice.',
    }),
    hallucination: K({
        id: 'hallucination',
        category: 'potion',
        name: 'hallucination',
        sprite: 48,
        weight: 10,
        good: false,
        about: 'For a while you cannot tell one creature from another.',
    }),
    incineration: K({
        id: 'incineration',
        category: 'potion',
        name: 'incineration',
        sprite: 48,
        weight: 15,
        good: false,
        about: 'Bursts into flame when the flask is opened. Better thrown than drunk.',
    }),
    caustic: K({
        id: 'caustic',
        category: 'potion',
        name: 'caustic gas',
        sprite: 48,
        weight: 15,
        good: false,
        about: 'A cloud of poison pours out when the flask breaks. Better thrown than drunk.',
    }),

    // Scrolls
    enchanting: K({
        id: 'enchanting',
        category: 'scroll',
        name: 'enchanting',
        sprite: 49,
        weight: 30,
        good: true,
        about: 'Makes a weapon, armour or staff a step better, for good.',
    }),
    identify: K({
        id: 'identify',
        category: 'scroll',
        name: 'identify',
        sprite: 49,
        weight: 25,
        good: true,
        about: 'Tells you all about one item.',
    }),
    teleportation: K({
        id: 'teleportation',
        category: 'scroll',
        name: 'teleportation',
        sprite: 49,
        weight: 10,
        good: true,
        about: 'Takes you to a far part of the floor, out of sight.',
    }),
    mapping: K({
        id: 'mapping',
        category: 'scroll',
        name: 'magic mapping',
        sprite: 49,
        weight: 12,
        good: true,
        about: 'Shows you the shape of the whole floor.',
    }),
    recharging: K({
        id: 'recharging',
        category: 'scroll',
        name: 'recharging',
        sprite: 49,
        weight: 8,
        good: true,
        about: 'Fills every staff you carry with its charges.',
    }),
    aggravate: K({
        id: 'aggravate',
        category: 'scroll',
        name: 'aggravate monsters',
        sprite: 49,
        weight: 8,
        good: false,
        about: 'A piercing shriek: every creature on the floor comes for you.',
    }),
    summoning: K({
        id: 'summoning',
        category: 'scroll',
        name: 'summon monsters',
        sprite: 49,
        weight: 8,
        good: false,
        about: 'Calls up creatures around you.',
    }),

    // Weapons
    dagger: K({
        id: 'dagger',
        category: 'weapon',
        name: 'dagger',
        sprite: 50,
        weight: 0,
        dmg: [3, 4],
        shape: 'sneak',
        about: 'A blow on a creature that has not noticed you does five times the harm, not three.',
    }),
    sword: K({
        id: 'sword',
        category: 'weapon',
        name: 'sword',
        sprite: 51,
        weight: 10,
        dmg: [6, 10],
        shape: 'plain',
        about: 'A good blade, and nothing more.',
    }),
    spear: K({
        id: 'spear',
        category: 'weapon',
        name: 'spear',
        sprite: 52,
        weight: 10,
        dmg: [4, 7],
        shape: 'line',
        about: 'Strikes the creature in front of you and the one behind it.',
    }),
    axe: K({
        id: 'axe',
        category: 'weapon',
        name: 'axe',
        sprite: 53,
        weight: 10,
        dmg: [4, 7],
        shape: 'sweep',
        about: 'Strikes every creature next to you at once.',
    }),

    // Armour
    leather: K({
        id: 'leather',
        category: 'armour',
        name: 'leather armour',
        sprite: 54,
        weight: 0,
        armour: 3,
        about: 'Light and quiet.',
    }),
    scale: K({
        id: 'scale',
        category: 'armour',
        name: 'scale mail',
        sprite: 55,
        weight: 10,
        armour: 5,
        about: 'Overlapping scales of iron.',
    }),
    banded: K({
        id: 'banded',
        category: 'armour',
        name: 'banded mail',
        sprite: 56,
        weight: 7,
        armour: 7,
        noisy: true,
        about: 'Heavy bands of steel. It clanks: creatures notice you from further off.',
    }),

    // Staffs
    firebolt: K({
        id: 'firebolt',
        category: 'staff',
        name: 'firebolt',
        sprite: 57,
        weight: 10,
        colour: C.ORANGE,
        about: 'Shoots a bolt of fire at the first creature in its path, and lights what it passes.',
    }),
    lightning: K({
        id: 'lightning',
        category: 'staff',
        name: 'lightning',
        sprite: 57,
        weight: 10,
        colour: C.LIGHT_WATER,
        about: 'Lightning passes through every creature in its path.',
    }),
    slowness: K({
        id: 'slowness',
        category: 'staff',
        name: 'slowness',
        sprite: 57,
        weight: 8,
        colour: C.PURPLE,
        about: 'The first creature in its path moves at half speed for a while.',
    }),

    // Found, not made
    key: K({
        id: 'key',
        category: 'key',
        name: 'vault key',
        sprite: 58,
        weight: 0,
        about: 'A brass key. It opens the vault on its floor.',
    }),
    ember: K({
        id: 'ember',
        category: 'relic',
        name: 'Eternal Ember',
        sprite: 59,
        weight: 0,
        about: 'It burns, but not your hand. Carry it up and out of Cinderdeep.',
    }),
};

export const PACK_SIZE = 20;
const BOLT_RANGE = 10;

// ---------------------------------------------------------------------
// What unknown potions and scrolls look like in this run
// ---------------------------------------------------------------------

const COLOURS: [string, number][] = [
    ['pink', 30],
    ['crimson', C.RED],
    ['turquoise', 20],
    ['amber', C.ORANGE],
    ['violet', 29],
    ['murky', 11],
    ['emerald', 15],
    ['azure', C.LIGHT_WATER],
    ['golden', C.YELLOW],
];
const SYLLABLES = [
    'ka',
    'zun',
    'ol',
    'mir',
    'tep',
    'vos',
    'rah',
    'ib',
    'nek',
    'sul',
    'gor',
    'eth',
    'ul',
    'dra',
    'fen',
    'yot',
    'lum',
    'quo',
    'bar',
    'xi',
];

export interface Look {
    name: string;
    colour: number;
}

/** Give each potion a colour and each scroll a title, from the run's seed. */
export function makeLooks(seed: string): Record<string, Look> {
    const rng = new Rng(hashText(`${seed}:looks`));
    const looks: Record<string, Look> = {};
    const colours = shuffle([...COLOURS], rng);
    let n = 0;
    for (const k of Object.values(KINDS)) {
        if (k.category === 'potion') {
            const [name, colour] = colours[n++];
            looks[k.id] = { name, colour };
        } else if (k.category === 'scroll') {
            const words: string[] = [];
            for (let w = 0; w < 2; w++) {
                let word = '';
                for (let s = rng.range(1, 3); s > 0; s--) word += rng.pick(SYLLABLES);
                words.push(word.toUpperCase());
            }
            looks[k.id] = { name: words.join(' '), colour: C.PALE_YELLOW };
        }
    }
    return looks;
}

function shuffle<T>(list: T[], rng: Rng): T[] {
    for (let i = list.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
}

// ---------------------------------------------------------------------
// Making items, and naming them
// ---------------------------------------------------------------------

let nextItemId = 1;

export function makeItem(kind: ItemKind, rng: Rng | null, depth = 1): Item {
    const item: Item = {
        id: nextItemId++,
        kind,
        count: 1,
        ench: 0,
        known: rng === null,
        charges: 0,
        recharge: 0,
        used: 0,
    };
    if (rng !== null && (kind.category === 'weapon' || kind.category === 'armour')) {
        const roll = rng.next();
        item.ench = roll < 0.12 ? -2 : roll < 0.3 ? -1 : roll < 0.75 ? 0 : roll < 0.92 ? 1 : 2;
    }
    if (kind.category === 'staff') {
        item.ench = rng !== null && depth >= 4 && rng.chance(0.4) ? 3 : 2;
        item.charges = item.ench;
        item.known = true;
    }
    return item;
}

/** Whether a kind of potion or scroll has been found out. Others are always known. */
export function kindKnown(kind: ItemKind): boolean {
    return (kind.category !== 'potion' && kind.category !== 'scroll') || game.known.has(kind.id);
}

/** An item's name: "a pink potion", "3 potions of healing", "a +1 sword". */
export function itemName(item: Item, withArticle = true): string {
    const k = item.kind;
    const many = item.count > 1;
    const lead = (word: string): string =>
        many ? `${item.count} ` : withArticle ? `${article(word)} ` : '';
    if (k.category === 'potion') {
        const noun = many ? 'potions' : 'potion';
        if (kindKnown(k)) return `${lead('potion')}${noun} of ${k.name}`;
        const look = game.looks[k.id].name;
        return `${lead(look)}${look} ${noun}`;
    }
    if (k.category === 'scroll') {
        const noun = many ? 'scrolls' : 'scroll';
        if (kindKnown(k)) return `${lead('scroll')}${noun} of ${k.name}`;
        return `${lead('scroll')}${noun} titled "${game.looks[k.id].name}"`;
    }
    if (k.category === 'staff') {
        return `${withArticle ? 'a ' : ''}staff of ${k.name} [${item.charges}/${item.ench}]`;
    }
    if (k.category === 'relic') return withArticle ? `the ${k.name}` : k.name;
    if (k.category === 'key') {
        const where = `(depth ${item.opens})`;
        return `${withArticle ? 'a ' : ''}${k.name} ${where}`;
    }
    const bonus = item.known ? `${item.ench >= 0 ? '+' : ''}${item.ench} ` : '';
    if (k.category === 'armour') return `${bonus}${k.name}`;
    // "a +1 sword", "an axe"
    const a = bonus !== '' ? 'a' : article(k.name);
    return `${withArticle ? `${a} ` : ''}${bonus}${k.name}`;
}

/** What the player knows of an item, to read before using it. */
export function itemAbout(item: Item): string {
    const k = item.kind;
    if (!kindKnown(k)) {
        return k.category === 'potion'
            ? 'A potion you have not tried. Drinking it is the only way to find out what it does.'
            : 'A scroll you have not read. Reading it is the only way to find out what it says.';
    }
    if (k.category === 'weapon') {
        const [lo, hi] = weaponDamage(item);
        const known = item.known
            ? `It hits for ${lo}-${hi}.`
            : `It hits for about ${k.dmg[0]}-${k.dmg[1]}, but may be better or worse than it looks.`;
        return `${k.about} ${known}`;
    }
    if (k.category === 'armour') {
        const known = item.known
            ? `It gives ${armourOf(item)} armour.`
            : `It gives about ${k.armour} armour, but may be better or worse than it looks.`;
        return `${k.about} ${known}`;
    }
    if (k.category === 'staff') {
        return `${k.about} ${staffPower(item)} It holds ${item.ench} charges, and one comes back every ${rechargeTurns(item)} turns.`;
    }
    return k.about;
}

// ---------------------------------------------------------------------
// The player's gear
// ---------------------------------------------------------------------

export function weaponDamage(w: Item | null): [number, number] {
    if (w === null) return [1, 2];
    return [Math.max(1, w.kind.dmg[0] + w.ench), Math.max(1, w.kind.dmg[1] + w.ench)];
}

function armourOf(a: Item): number {
    return Math.max(0, a.kind.armour + a.ench);
}

export function playerArmour(): number {
    return game.armour === null ? 0 : armourOf(game.armour);
}

export function playerAccuracy(): number {
    return 100 + (game.weapon === null ? 0 : game.weapon.ench * 10);
}

/** What a blow on an unaware creature is multiplied by. */
export function sneakFactor(): number {
    return game.weapon?.kind.shape === 'sneak' ? 5 : 3;
}

/** How near a creature may be before it may notice the player. */
export function stealthRange(): number {
    // The Ember's light hides nothing
    if (hasEmber()) return 40;
    let range = 14;
    if (game.resting) range /= 2;
    if (game.effects.darkness > 0) range /= 2;
    if (game.armour?.kind.noisy) range *= 1.5;
    return range;
}

/** The weapon or armour in use gets known after a while. */
export function learnGear(): void {
    for (const it of [game.weapon, game.armour]) {
        if (it === null || it.known) continue;
        it.used++;
        if (it.used >= 100) {
            it.known = true;
            say(`You know your ${it.kind.name} well now: it is ${itemName(it, false)}.`, C.PALE);
        }
    }
}

// ---------------------------------------------------------------------
// Items on the floor
// ---------------------------------------------------------------------

const CATEGORY_WEIGHTS: [Category, number][] = [
    ['potion', 35],
    ['scroll', 35],
    ['weapon', 10],
    ['armour', 9],
    ['staff', 11],
];

function pickKind(rng: Rng, only?: Category): ItemKind {
    let category = only;
    if (category === undefined) {
        let roll = rng.next() * CATEGORY_WEIGHTS.reduce((a, [, w]) => a + w, 0);
        for (const [c, w] of CATEGORY_WEIGHTS) {
            roll -= w;
            if (roll <= 0) {
                category = c;
                break;
            }
        }
        category ??= 'potion';
    }
    const kinds = Object.values(KINDS).filter((k) => k.category === category && k.weight > 0);
    let roll = rng.next() * kinds.reduce((a, k) => a + k.weight, 0);
    for (const k of kinds) {
        roll -= k.weight;
        if (roll <= 0) return k;
    }
    return kinds[0];
}

/** Scatter a floor's items, with a scroll of enchanting on every floor but the last. */
export function placeItems(f: Floor, rng: Rng): void {
    const count = 3 + rng.int(3) + (f.depth <= 2 ? 1 : 0);
    const kinds: ItemKind[] = [];
    if (f.depth < 8) kinds.push(KINDS.enchanting);
    for (let n = 0; n < count; n++) kinds.push(pickKind(rng));
    const start = floorDistanceMap(f, [idx(f.up.x, f.up.y)]);
    for (const kind of kinds) {
        for (let tries = 0; tries < 200; tries++) {
            const x = rng.int(W);
            const y = rng.int(H);
            const d = start[idx(x, y)];
            if (d === UNREACHED || d < 4 || !openCell(f, x, y)) continue;
            f.items.push({ item: makeItem(kind, rng, f.depth), x, y, spotted: false });
            break;
        }
    }
    if (f.vault !== null) fillVault(f, rng, start);
    if (f.hearth !== undefined) {
        f.items.push({ item: makeItem(KINDS.ember, null), ...f.hearth, spotted: false });
    }
}

/**
 * A vault holds a weapon, an armour and a staff, each better than most, and all known. Its key
 * lies far from its door.
 */
function fillVault(f: Floor, rng: Rng, start: Uint16Array): void {
    const v = f.vault;
    const categories = shuffle<Category>(['weapon', 'armour', 'staff'], rng);
    v.altars.forEach((a, n) => {
        const item = makeItem(pickKind(rng, categories[n]), null, f.depth);
        if (item.kind.category === 'staff') {
            item.ench = 3;
            item.charges = 3;
        } else {
            item.ench = rng.range(1, 2);
        }
        f.items.push({ item, x: a.x, y: a.y, spotted: false, altar: true });
    });
    // From the cells in front of the door: the door itself is locked, and nothing walks into it
    const front = DIRS8.map(([dx, dy]) => idx(v.door.x + dx, v.door.y + dy));
    const door = floorDistanceMap(
        f,
        front.filter((i) => start[i] !== UNREACHED),
    );
    for (let tries = 0; tries < 400; tries++) {
        const x = rng.int(W);
        const y = rng.int(H);
        const i = idx(x, y);
        if (start[i] === UNREACHED || door[i] === UNREACHED || !openCell(f, x, y)) continue;
        // Far from the door, unless there is nowhere far
        if (door[i] < 14 - Math.floor(tries / 40)) continue;
        const key = makeItem(KINDS.key, null);
        key.opens = f.depth;
        f.items.push({ item: key, x, y, spotted: false });
        return;
    }
}

/** The player carries the Ember. */
export function hasEmber(): boolean {
    return game.pack.some((it) => it.kind.id === 'ember');
}

/** What may be stolen or lost from the pack: not what is in use, a key, nor the Ember. */
export function loose(): Item[] {
    return game.pack.filter(
        (it) =>
            it !== game.weapon &&
            it !== game.armour &&
            it.kind.category !== 'relic' &&
            it.kind.category !== 'key',
    );
}

function openCell(f: Floor, x: number, y: number): boolean {
    if (!inside(x, y)) return false;
    const t = f.tiles[idx(x, y)];
    if (tileHas(t, F_SOLID) || t === T_UP || t === T_DOWN || t === T_ALTAR) return false;
    return itemAt(f, x, y) === undefined;
}

export function itemAt(f: Floor, x: number, y: number): FloorItem | undefined {
    return f.items.find((i) => i.x === x && i.y === y);
}

/** Put an item down at or near a cell. Returns false if there is nowhere for it. */
export function dropAt(f: Floor, item: Item, x: number, y: number): boolean {
    for (let r = 0; r <= 3; r++) {
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                if (!openCell(f, x + dx, y + dy)) continue;
                f.items.push({ item, x: x + dx, y: y + dy, spotted: sees(x + dx, y + dy) });
                return true;
            }
        }
    }
    return false;
}

/** Note the items the player sees, so that they are remembered. */
export function spotItems(f: Floor): void {
    for (const fi of f.items) if (!fi.spotted && sees(fi.x, fi.y)) fi.spotted = true;
}

/** The player picks up what lies where they stand. */
export function pickUp(f: Floor): void {
    const fi = itemAt(f, game.x, game.y);
    if (fi === undefined) return;
    if (!canCarry(fi.item)) {
        say(`Your pack is too full to pick up ${itemName(fi.item)}.`, C.STONE);
        return;
    }
    f.items = f.items.filter((o) => o !== fi);
    const kept = addToPack(fi.item);
    if (kept.kind.category === 'relic') {
        play('ember');
        say(
            'You lift the Eternal Ember from the hearth. It is warm, but it does not burn.',
            C.YELLOW,
        );
        emberTaken(f);
        return;
    }
    say(`You now have ${itemName(kept)} (${letterOf(kept)}).`, C.PALE);
    play('pickup');
    if (fi.altar) takeFromAltar(f, kept);
}

/** The cages come down over the other altars of a vault when one item is taken. */
function takeFromAltar(f: Floor, item: Item): void {
    item.vault = f.depth;
    const v = f.vault;
    if (v === null || v.caged) return;
    v.caged = true;
    for (const a of v.altars) if (itemAt(f, a.x, a.y) !== undefined) setTile(f, a, T_CAGE);
    say('The cages come down over the other altars.', C.LIGHT_STONE, true);
    play('cage');
    say('Put it back on its altar to lift them again.', C.STONE);
}

/** An item from a vault, put back on one of its altars, lifts the cages. */
function backOnAltar(f: Floor, item: Item): boolean {
    const v = f.vault;
    if (v === null || !v.caged || item.vault !== f.depth) return false;
    if (f.tiles[idx(game.x, game.y)] !== T_ALTAR) return false;
    for (const a of v.altars) if (f.tiles[idx(a.x, a.y)] === T_CAGE) setTile(f, a, T_ALTAR);
    v.caged = false;
    item.vault = undefined;
    say('You put it back on the altar, and the cages lift.', C.LIGHT_STONE);
    play('cage');
    return true;
}

/** Change a cell's tile, in what the player remembers and in the engine's map too. */
export function setTile(f: Floor, p: Point, t: number): void {
    ground.version++;
    const i = idx(p.x, p.y);
    f.tiles[i] = t;
    if (f.seen[i] !== 0) f.seen[i] = t;
    if (f === floor()) map.set(p.x, p.y, t);
}

/** Whether the pack has room for an item. */
export function canCarry(item: Item): boolean {
    return stackFor(item) !== undefined || game.pack.length < PACK_SIZE;
}

function stackFor(item: Item): Item | undefined {
    const c = item.kind.category;
    if (c !== 'potion' && c !== 'scroll') return undefined;
    return game.pack.find((p) => p.kind === item.kind);
}

/** Add to the pack, onto a stack of the same kind if there is one. Returns what holds it. */
export function addToPack(item: Item): Item {
    const stack = stackFor(item);
    if (stack !== undefined) {
        stack.count += item.count;
        return stack;
    }
    game.pack.push(item);
    return item;
}

export function letterOf(item: Item): string {
    return String.fromCharCode(97 + game.pack.indexOf(item));
}

/** Take one of an item from the pack: one of a stack, or the item itself. */
function takeOne(item: Item): Item {
    if (item.count > 1) {
        item.count--;
        return { ...item, id: nextItemId++, count: 1 };
    }
    removeFromPack(item);
    return item;
}

/** Take an item, a whole stack, out of the pack, and out of the hand if it is held. */
export function removeFromPack(item: Item): void {
    game.pack = game.pack.filter((p) => p !== item);
    if (game.weapon === item) game.weapon = null;
    if (game.armour === item) game.armour = null;
}

// ---------------------------------------------------------------------
// Using items
// ---------------------------------------------------------------------

export function equip(item: Item): void {
    const slot = item.kind.category === 'weapon' ? 'weapon' : 'armour';
    if (game[slot] === item) {
        game[slot] = null;
        say(
            slot === 'weapon'
                ? `You put away your ${item.kind.name}.`
                : `You take off your ${item.kind.name}.`,
            C.PALE,
        );
        return;
    }
    game[slot] = item;
    say(
        slot === 'weapon'
            ? `You are now wielding ${itemName(item)}.`
            : `You are now wearing ${itemName(item)}.`,
        C.PALE,
    );
    if (!item.known && item.ench < 0) say('You feel a malevolent aura.', C.PURPLE);
}

export function drop(item: Item): boolean {
    const f = floor();
    if (item.kind.category === 'relic') {
        say('You will not let go of the Ember.', C.ORANGE);
        return false;
    }
    if (itemAt(f, game.x, game.y) !== undefined) {
        say('There is already something there.', C.STONE);
        return false;
    }
    const onAltar = f.tiles[idx(game.x, game.y)] === T_ALTAR;
    if (onAltar && item.vault !== f.depth) {
        say('Only what came from this vault goes on its altars.', C.STONE);
        return false;
    }
    // A stack is dropped whole
    removeFromPack(item);
    const back = backOnAltar(f, item);
    f.items.push({ item, x: game.x, y: game.y, spotted: true, dropped: !back, altar: onAltar });
    if (!back) say(`You drop ${itemName(item)}.`, C.PALE);
    return true;
}

function learn(item: Item): void {
    if (!game.known.has(item.kind.id)) {
        game.known.add(item.kind.id);
        const how = item.kind.category === 'potion' ? 'It was' : 'It is';
        say(`${how} ${itemName({ ...item, count: 1 })}.`, item.kind.good ? C.PALE : C.PURPLE);
    }
}

export function drink(item: Item): void {
    takeOne(item);
    play('drink');
    const e = game.effects;
    switch (item.kind.id) {
        case 'healing':
            game.hp = game.maxHp;
            e.darkness = 0;
            e.hallucination = 0;
            say('You feel much better.', C.LIGHT_GREEN);
            break;
        case 'life':
            game.maxHp += 10;
            game.hp = game.maxHp;
            say('New life floods through you.', C.LIGHT_GREEN);
            break;
        case 'telepathy':
            e.telepathy = 300;
            say(
                floor().monsters.length > 0
                    ? 'You sense the minds of the creatures around you.'
                    : 'You sense no minds on this floor.',
                C.PURPLE,
            );
            break;
        case 'haste':
            e.haste = 25;
            say('You feel yourself speed up.', C.YELLOW);
            break;
        case 'darkness':
            e.darkness = 200;
            say('Your lantern gutters, and darkness closes in.', C.PURPLE);
            break;
        case 'hallucination':
            e.hallucination = 300;
            say('Oh wow, everything looks so cosmic!', C.PURPLE);
            break;
        case 'incineration':
            say('As you uncork the flask, it bursts into flame!', C.ORANGE_RED, true);
            burst(floor(), game.x, game.y);
            break;
        case 'caustic':
            say('Caustic gas billows out of the open flask!', C.LIGHT_GREEN, true);
            gasCloud(floor(), game.x, game.y);
            break;
        case 'descent':
            learn(item);
            if (game.depth >= 8) {
                say('You sink a little, but the floor here is too hard.', C.STONE);
                return;
            }
            say('You sink through the floor!', C.LIGHT_WATER);
            enterFloor(game.depth + 1, 'fall');
            return;
    }
    learn(item);
}

/** What reading a scroll needs from the player next, if anything. */
export type ReadResult = 'done' | 'enchant' | 'identify';

export function read(item: Item): ReadResult {
    const id = item.kind.id;
    play('read');
    // These ask which item, and the scroll is used only once one is chosen
    if (id === 'enchanting' || id === 'identify') {
        learn(item);
        if (id === 'identify' && !game.pack.some((p) => p !== item && unknown(p))) {
            takeOne(item);
            say('Everything you carry is already known.', C.STONE);
            return 'done';
        }
        return id === 'enchanting' ? 'enchant' : 'identify';
    }
    takeOne(item);
    const f = floor();
    switch (id) {
        case 'teleportation':
            teleport(f);
            break;
        case 'mapping':
            mapFloor(f);
            say('An image of the floor forms in your mind.', C.LIGHT_WATER);
            break;
        case 'recharging': {
            const staffs = game.pack.filter((p) => p.kind.category === 'staff');
            for (const s of staffs) s.charges = s.ench;
            say(
                staffs.length > 0
                    ? 'Your staffs glow with power.'
                    : 'You feel a surge of power, but have no staff.',
                C.LIGHT_WATER,
            );
            break;
        }
        case 'aggravate':
            // All but the Warden, which stirs only for the Ember, or a blow
            for (const m of f.monsters) {
                if (m.state !== 'flee' && !m.kind.guards) wake(m);
            }
            say(
                'The scroll lets out a piercing shriek that echoes through the floor!',
                C.ORANGE_RED,
            );
            break;
        case 'summoning':
            summonAround(f);
            break;
    }
    learn(item);
    return 'done';
}

/** Whether there is something to find out about an item. */
export function unknown(item: Item): boolean {
    if (!kindKnown(item.kind)) return true;
    return (item.kind.category === 'weapon' || item.kind.category === 'armour') && !item.known;
}

export function canEnchant(item: Item): boolean {
    const c = item.kind.category;
    return c === 'weapon' || c === 'armour' || c === 'staff';
}

/** Spend a scroll of enchanting on an item. */
export function enchant(scroll: Item, item: Item): void {
    takeOne(scroll);
    item.ench++;
    if (item.kind.category === 'staff') {
        item.charges++;
        say(`Your staff of ${item.kind.name} glows, and is stronger.`, C.YELLOW);
    } else {
        say(`Your ${item.kind.name} gleams in the dark.`, C.YELLOW);
    }
}

export function identify(scroll: Item, item: Item): void {
    takeOne(scroll);
    if (!kindKnown(item.kind)) game.known.add(item.kind.id);
    item.known = true;
    say(`It is ${itemName(item)}.`, C.PALE);
}

function teleport(f: Floor): void {
    play('blink');
    const dist = floorDistanceMap(f, [idx(game.x, game.y)]);
    for (let tries = 0; tries < 500; tries++) {
        const x = Math.floor(game.rng.next() * W);
        const y = Math.floor(game.rng.next() * H);
        const d = dist[idx(x, y)];
        if (d === UNREACHED || d < 20 || !openCell(f, x, y) || monsterAt(f, x, y)) continue;
        game.x = x;
        game.y = y;
        updateSight();
        say('You blink, and are somewhere else.', C.LIGHT_WATER);
        return;
    }
    say('You feel a tug, but nothing happens.', C.STONE);
}

function mapFloor(f: Floor): void {
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (f.seen[i] !== 0) continue;
            // Every open cell, and every wall that touches one
            let near = !tileHas(f.tiles[i], F_SOLID);
            for (let dy = -1; dy <= 1 && !near; dy++) {
                for (let dx = -1; dx <= 1 && !near; dx++) {
                    if (inside(x + dx, y + dy) && !tileHas(f.tiles[idx(x + dx, y + dy)], F_SOLID))
                        near = true;
                }
            }
            if (near) f.seen[i] = f.tiles[i];
        }
    }
    ground.version++;
}

function summonAround(f: Floor): void {
    const kind = pickSpecies(f.depth, game.rng);
    let made = 0;
    const n = game.rng.range(2, 3);
    for (const [dx, dy] of shuffle(
        [
            [-1, -1],
            [0, -1],
            [1, -1],
            [-1, 0],
            [1, 0],
            [-1, 1],
            [0, 1],
            [1, 1],
        ],
        game.rng,
    )) {
        if (made >= n) break;
        const x = game.x + dx;
        const y = game.y + dy;
        if (!openCell(f, x, y) || monsterAt(f, x, y)) continue;
        const m = makeMonster(kind, x, y, 'hunt');
        m.lastSeen = game.turn;
        m.next = game.time + 100;
        f.monsters.push(m);
        made++;
    }
    say(
        made > 0
            ? `The scroll calls up ${made === 1 ? `${article(kind.name)} ${kind.name}` : `${made} ${plural(kind.name)}`}!`
            : 'The scroll crackles, but nothing comes.',
        C.ORANGE_RED,
        true,
    );
}

function plural(name: string): string {
    return name.endsWith('s') ? name : `${name}s`;
}

// ---------------------------------------------------------------------
// Staffs
// ---------------------------------------------------------------------

export function rechargeTurns(staff: Item): number {
    return Math.floor(500 / staff.ench);
}

function staffDamage(staff: Item): [number, number] {
    const L = staff.ench;
    return staff.kind.id === 'firebolt' ? [2 + 2 * L, 5 + 3 * L] : [1 + 2 * L, 3 + 2 * L];
}

function slowTurns(staff: Item): number {
    return 5 + 5 * staff.ench;
}

function staffPower(staff: Item): string {
    if (staff.kind.id === 'slowness') return `It slows for ${slowTurns(staff)} turns.`;
    const [lo, hi] = staffDamage(staff);
    return `It hits for ${lo}-${hi}.`;
}

/** Staffs get their charges back, one at a time. */
export function rechargeStaffs(): void {
    for (const s of game.pack) {
        if (s.kind.category !== 'staff' || s.charges >= s.ench) continue;
        s.recharge++;
        if (s.recharge >= rechargeTurns(s)) {
            s.recharge = 0;
            s.charges++;
        }
    }
}

/**
 * The cells a bolt passes over, from the player through a cell and on beyond it, until a
 * wall stops it. The line is drawn again from the target each time, so that it always
 * passes through the cell aimed at.
 */
export function boltPath(f: Floor, to: Point): Point[] {
    const dx = to.x - game.x;
    const dy = to.y - game.y;
    if (dx === 0 && dy === 0) return [];
    const cells: Point[] = [];
    let from: Point = { x: game.x, y: game.y };
    for (;;) {
        const end = { x: from.x + dx, y: from.y + dy };
        for (const c of lineCells(from.x, from.y, end.x, end.y)) {
            if (cells.length >= BOLT_RANGE || !inside(c.x, c.y)) return cells;
            if (tileHas(f.tiles[idx(c.x, c.y)], F_SOLID)) return cells;
            cells.push(c);
        }
        from = end;
    }
}

/** Where a thrown flask flies: to the first creature in its path, or where it falls. */
export function throwPath(f: Floor, to: Point): Point[] {
    const path = boltPath(f, to);
    const at = path.findIndex(
        (c) => monsterAt(f, c.x, c.y) !== undefined || (c.x === to.x && c.y === to.y),
    );
    return at < 0 ? path : path.slice(0, at + 1);
}

/** Throw a potion. It breaks where it lands; only the harmful ones do anything there. */
export function throwPotion(item: Item, to: Point): void {
    const f = floor();
    const path = throwPath(f, to);
    if (path.length === 0) return;
    takeOne(item);
    const land = path[path.length - 1];
    evt.emit('throw', { cells: path, colour: game.looks[item.kind.id].colour });
    play('throw');
    switch (item.kind.id) {
        case 'incineration':
            say('The flask shatters and bursts into flame!', C.ORANGE_RED);
            burst(f, land.x, land.y);
            learn(item);
            return;
        case 'caustic':
            say('The flask shatters and caustic gas billows out!', C.LIGHT_GREEN);
            gasCloud(f, land.x, land.y);
            learn(item);
            return;
    }
    const colour = kindKnown(item.kind) ? '' : `${game.looks[item.kind.id].name} `;
    say(`The flask shatters and ${colour}liquid splashes harmlessly.`, C.STONE);
    play('shatter');
}

/** Where a bolt from this staff stops: at the first creature, but lightning goes on. */
export function boltReach(f: Floor, staff: Item, to: Point): Point[] {
    const path = boltPath(f, to);
    if (staff.kind.id === 'lightning') return path;
    const hitAt = path.findIndex((c) => monsterAt(f, c.x, c.y) !== undefined);
    return hitAt < 0 ? path : path.slice(0, hitAt + 1);
}

const ZAPS: Record<string, Sound> = {
    firebolt: 'zap fire',
    lightning: 'zap lightning',
    slowness: 'zap slow',
};

export function zap(staff: Item, to: Point): void {
    const f = floor();
    if (staff.charges <= 0) {
        say('Your staff fizzles: it has no charges left.', C.STONE);
        play('bump');
        return;
    }
    staff.charges--;
    const cells = boltReach(f, staff, to);
    evt.emit('bolt', { cells, colour: staff.kind.colour });
    play(ZAPS[staff.kind.id] ?? 'zap fire');
    const hit: Monster[] = [];
    for (const c of cells) {
        const m = monsterAt(f, c.x, c.y);
        if (m !== undefined) hit.push(m);
    }
    if (hit.length === 0) say('The bolt hits nothing.', C.STONE);
    for (const m of hit) {
        if (staff.kind.id === 'slowness') {
            m.slowUntil = game.turn + slowTurns(staff);
            wake(m);
            say(`${The(m)} slows down.`, C.PURPLE);
            continue;
        }
        const [lo, hi] = staffDamage(staff);
        const what = staff.kind.id === 'firebolt' ? 'The bolt of fire' : 'The lightning';
        say(`${what} hits ${the(m)}.`, C.PALE);
        damageMonster(
            f,
            m,
            game.rng.range(lo, hi),
            staff.kind.id === 'firebolt' ? 'firebolt' : 'bolt',
        );
        if (staff.kind.id === 'firebolt' && m.hp > 0) setAlight(m);
    }
    // Fire lights the grass it passes over, and any methane
    if (staff.kind.id === 'firebolt') for (const c of cells) ignite(f, c.x, c.y);
}
