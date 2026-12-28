// The creatures of Cinderdeep: what each kind is, where they come from, and what they do
// in their turns.
//
// Time is counted in ticks: an ordinary step or blow takes 100. A jackal steps in 50, an
// ogre swings in 200. After the player acts, every monster whose next turn has come acts,
// as many times as its speed gives it.
//
// A monster sleeps, wanders or hunts. One that sleeps may wake when the player is in sight
// and near; one that wanders notices the player sooner. A hunter follows the player by the
// floor's own distance map and gives up after a while out of sight. Stealth is how near
// the player may come: half as near while resting.
//
// A captive waits in shackles among the monsters that took it. Freed, it is an ally: it
// follows the player, down and up the stairs too, and fights what hunts them. The Warden
// guards the Ember on the last floor. Fire does not hurt it, it sets fire to the ground it
// crosses, and water douses it for a few turns, slow and easier to hurt. Struck down, it
// falls into embers and rises again.

import * as C from './colours';
import { article, game, hurtPlayer, say, sees } from './game';
import {
    DIRS8,
    F_SOLID,
    Floor,
    FLOORS,
    H,
    idx,
    inside,
    Point,
    T_DOWN,
    T_FLOOR,
    T_UP,
    tileHas,
    W,
} from './level';
import { WARDEN_SPOT } from './gen';
import {
    dropAt,
    Item,
    itemName,
    loose,
    playerAccuracy,
    playerArmour,
    removeFromPack,
    sneakFactor,
    stealthRange,
    weaponDamage,
} from './items';
import { canStep, clearLine, floorDistanceMap, UNREACHED } from './path';
import { hashCell, Rng } from './rng';
import { play } from './sound';
import { hazardFor, ignite, isWater } from './terrain';

/** A thief that has what it came for runs. A captive waits to be freed. */
export type State = 'sleep' | 'wander' | 'hunt' | 'flee' | 'captive';

export interface Species {
    name: string;
    /** Its portrait. How it stands on the floor is in figures.ts. */
    sprite: number;
    hp: number;
    /** Chance to hit, in percent, before armour. */
    acc: number;
    /** Armour: each point takes about 1.4% off a hit's chance. */
    def: number;
    dmg: [number, number];
    /** Ticks for a step, and for a blow. */
    move: number;
    attack: number;
    /** The floors it is found on. */
    depths: [number, number];
    /** How many come together. */
    pack: [number, number];
    /** How likely it is, against the others of its floor. */
    weight: number;
    /** Shoots from this far instead of closing in. */
    range?: number;
    /** Splits in two when hit and not killed. */
    splits?: boolean;
    /** Calls up spirit blades. */
    summons?: boolean;
    /** Vanishes after this many turns. */
    lifetime?: number;
    /** Steals an item instead of hurting, then runs. */
    steals?: boolean;
    /** There is only one: "the Warden", not "a Warden". */
    unique?: boolean;
    fireImmune?: boolean;
    /** Sleeps until it is hurt or what it guards is taken. */
    guards?: boolean;
    /** Never gives up a hunt. */
    relentless?: boolean;
    /** Falls into embers instead of dying, and rises again. */
    reforms?: boolean;
    verb: string;
    about: string;
}

export const SPECIES: Record<string, Species> = {
    rat: {
        name: 'rat',
        sprite: 34,
        hp: 6,
        acc: 70,
        def: 0,
        dmg: [1, 3],
        move: 100,
        attack: 100,
        depths: [1, 3],
        pack: [1, 1],
        weight: 10,
        verb: 'bites',
        about: 'A cave rat, thin and hungry.',
    },
    jackal: {
        name: 'jackal',
        sprite: 35,
        hp: 8,
        acc: 70,
        def: 3,
        dmg: [2, 4],
        move: 50,
        attack: 100,
        depths: [1, 4],
        pack: [1, 3],
        weight: 7,
        verb: 'bites',
        about: 'Jackals run in packs, twice as fast as you.',
    },
    kobold: {
        name: 'kobold',
        sprite: 36,
        hp: 7,
        acc: 70,
        def: 0,
        dmg: [1, 4],
        move: 100,
        attack: 100,
        depths: [1, 3],
        pack: [1, 1],
        weight: 10,
        verb: 'stabs',
        about: 'A small scaly thing with a sharpened stick.',
    },
    goblin: {
        name: 'goblin',
        sprite: 37,
        hp: 15,
        acc: 70,
        def: 10,
        dmg: [2, 5],
        move: 100,
        attack: 100,
        depths: [3, 7],
        pack: [1, 3],
        weight: 8,
        verb: 'slashes',
        about: 'A goblin warrior, quick with its blade.',
    },
    archer: {
        name: 'goblin archer',
        sprite: 38,
        hp: 10,
        acc: 70,
        def: 6,
        dmg: [2, 4],
        move: 100,
        attack: 100,
        depths: [3, 7],
        pack: [1, 2],
        weight: 5,
        range: 6,
        verb: 'shoots',
        about: 'It keeps its distance and shoots.',
    },
    ooze: {
        name: 'cave ooze',
        sprite: 39,
        hp: 40,
        acc: 50,
        def: 0,
        dmg: [1, 3],
        move: 100,
        attack: 100,
        depths: [4, 7],
        pack: [1, 1],
        weight: 5,
        splits: true,
        verb: 'smothers',
        about: 'Each blow splits it in two. Fight it in a corridor.',
    },
    cultist: {
        name: 'cultist',
        sprite: 40,
        hp: 10,
        acc: 60,
        def: 5,
        dmg: [2, 4],
        move: 100,
        attack: 100,
        depths: [4, 8],
        pack: [1, 1],
        weight: 4,
        summons: true,
        verb: 'strikes',
        about: 'It calls up spirit blades, and keeps away from you.',
    },
    blade: {
        name: 'spirit blade',
        sprite: 41,
        hp: 1,
        acc: 70,
        def: 0,
        dmg: [1, 3],
        move: 50,
        attack: 100,
        depths: [0, 0],
        pack: [1, 1],
        weight: 0,
        lifetime: 15,
        verb: 'cuts',
        about: 'A blade of light. It fades in a few turns.',
    },
    monkey: {
        name: 'monkey',
        sprite: 43,
        hp: 12,
        acc: 100,
        def: 17,
        dmg: [1, 3],
        move: 100,
        attack: 100,
        depths: [2, 6],
        pack: [1, 1],
        weight: 6,
        steals: true,
        verb: 'grabs at',
        about: 'Mischievous and quick. It steals what it can and runs; kill it to get it back.',
    },
    ogre: {
        name: 'ogre',
        sprite: 42,
        hp: 55,
        acc: 125,
        def: 6,
        dmg: [9, 13],
        move: 100,
        attack: 200,
        depths: [5, 8],
        pack: [1, 1],
        weight: 4,
        verb: 'clubs',
        about: 'It swings slowly. Each blow could be your last.',
    },
    warden: {
        name: 'Warden',
        sprite: 44,
        hp: 90,
        acc: 115,
        def: 12,
        dmg: [6, 11],
        move: 100,
        attack: 100,
        depths: [0, 0],
        pack: [1, 1],
        weight: 0,
        unique: true,
        fireImmune: true,
        guards: true,
        relentless: true,
        reforms: true,
        verb: 'burns',
        about: 'Ember-flesh in the shape of a knight. Fire does not hurt it; water does.',
    },
};

/** Turns the Warden lies in embers before it rises, and how long water douses it. */
export const REFORM_TURNS = 150;
const DOUSED_TURNS = 5;

export interface Monster {
    id: number;
    kind: Species;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    state: State;
    /** The tick of its next turn. */
    next: number;
    /** Where it is going while it wanders, with the way there. */
    goal: Point | null;
    goalMap: Uint16Array | null;
    /** The turn it last saw the player. */
    lastSeen: number;
    /** Turns until it can summon again. */
    cooldown: number;
    /** The turn it vanishes, for what is summoned. */
    expires: number;
    /** Where it was at the start of the last turn, to slide from. */
    fromX: number;
    fromY: number;
    /** Seconds left of the flash of a hit. */
    flash: number;
    /** What a thief has stolen. */
    carried: Item | null;
    /** The turn it is no longer slowed. */
    slowUntil: number;
    /** Turns left alight, and poison still to take. */
    burning: number;
    poison: number;
    /** Fights beside the player. */
    ally: boolean;
    /** The turn the Warden's fire comes back, after water douses it. */
    dousedUntil: number;
}

let nextId = 1;

export function makeMonster(kind: Species, x: number, y: number, state: State): Monster {
    return {
        id: nextId++,
        kind,
        x,
        y,
        hp: kind.hp,
        maxHp: kind.hp,
        state,
        next: game ? game.time : 0,
        goal: null,
        goalMap: null,
        lastSeen: -1000,
        cooldown: 0,
        expires: kind.lifetime ? game.turn + kind.lifetime : Infinity,
        fromX: x,
        fromY: y,
        flash: 0,
        carried: null,
        slowUntil: 0,
        burning: 0,
        poison: 0,
        ally: false,
        dousedUntil: 0,
    };
}

/** "a jackal", or "the Warden". */
export function aName(kind: Species): string {
    return kind.unique ? `the ${kind.name}` : `${article(kind.name)} ${kind.name}`;
}

/** Whether the Warden is doused just now. */
export function doused(m: Monster): boolean {
    return game.turn < m.dousedUntil;
}

const SEEN_AS = Object.values(SPECIES).filter((s) => s.weight > 0);

/** What the player takes a monster for: anything at all while hallucinating. */
export function seenAs(m: Monster): Species {
    if (game.effects.hallucination <= 0) return m.kind;
    return SEEN_AS[hashCell(m.id, game.turn, 7) % SEEN_AS.length];
}

export function the(m: Monster): string {
    return `${m.ally ? 'your' : 'the'} ${seenAs(m).name}`;
}

export function The(m: Monster): string {
    return `${m.ally ? 'Your' : 'The'} ${seenAs(m).name}`;
}

// ---------------------------------------------------------------------
// Where they are
// ---------------------------------------------------------------------

export function monsterAt(floor: Floor, x: number, y: number): Monster | undefined {
    return floor.monsters.find((m) => m.x === x && m.y === y && m.hp > 0);
}

function free(floor: Floor, x: number, y: number): boolean {
    if (!inside(x, y)) return false;
    const t = floor.tiles[idx(x, y)];
    if (tileHas(t, F_SOLID) || t === T_UP || t === T_DOWN) return false;
    if (x === game.x && y === game.y && floor === game.floors[game.depth]) return false;
    return monsterAt(floor, x, y) === undefined;
}

export function pickSpecies(depth: number, rng: Rng): Species {
    const kinds = Object.values(SPECIES).filter(
        (s) => s.weight > 0 && depth >= s.depths[0] && depth <= s.depths[1],
    );
    let roll = rng.next() * kinds.reduce((a, s) => a + s.weight, 0);
    for (const s of kinds) {
        roll -= s.weight;
        if (roll <= 0) return s;
    }
    return kinds[0];
}

/** Put a floor's first monsters on it, away from where the player comes in. */
export function populate(floor: Floor, rng: Rng): void {
    const start = floorDistanceMap(floor, entranceCells(floor));
    if (floor.hall !== null) {
        // The last floor: the Warden before the hearth, and a few others outside the hall
        floor.monsters.push(makeMonster(SPECIES.warden, WARDEN_SPOT.x, WARDEN_SPOT.y, 'sleep'));
        for (let g = 0; g < 4; g++) placeGroup(floor, rng, start, 10, 'sleep');
        return;
    }
    let groups = 3 + Math.ceil(floor.depth * 0.8);
    if (floor.depth >= 2 && rng.chance(0.4) && placeCaptive(floor, rng, start)) groups--;
    for (let g = 0; g < groups; g++) {
        placeGroup(floor, rng, start, 12, rng.chance(0.75) ? 'sleep' : 'wander');
    }
}

/** The kinds that may be found captive, and fight for the player when freed. */
function captiveKind(depth: number, rng: Rng): Species | undefined {
    const at = Math.min(FLOORS, depth + 2);
    const kinds = Object.values(SPECIES).filter(
        (s) =>
            s.weight > 0 &&
            !s.steals &&
            !s.splits &&
            !s.summons &&
            at >= s.depths[0] &&
            at <= s.depths[1],
    );
    return kinds.length > 0 ? rng.pick(kinds) : undefined;
}

/** A captive in shackles, from deeper down, with the ones who took it asleep around it. */
function placeCaptive(floor: Floor, rng: Rng, start: Uint16Array): boolean {
    const kind = captiveKind(floor.depth, rng);
    if (kind === undefined) return false;
    for (let tries = 0; tries < 300; tries++) {
        const x = rng.int(W);
        const y = rng.int(H);
        const d = start[idx(x, y)];
        if (d === UNREACHED || d < 15 || !free(floor, x, y)) continue;
        if (floor.tiles[idx(x, y)] !== T_FLOOR) continue;
        floor.monsters.push(makeMonster(kind, x, y, 'captive'));
        const guards = pickSpecies(floor.depth, rng);
        const count = rng.range(2, 3);
        for (let n = 0; n < count; n++) {
            const spot = freeNear(floor, x, y);
            if (spot) floor.monsters.push(makeMonster(guards, spot.x, spot.y, 'sleep'));
        }
        return true;
    }
    return false;
}

function entranceCells(floor: Floor): number[] {
    const cells: number[] = [];
    for (const [dx, dy] of DIRS8) {
        const x = floor.up.x + dx;
        const y = floor.up.y + dy;
        if (inside(x, y) && !tileHas(floor.tiles[idx(x, y)], F_SOLID)) cells.push(idx(x, y));
    }
    return cells;
}

/** A group of one kind, at least `away` steps from the places `dist` counts from. */
function placeGroup(
    floor: Floor,
    rng: Rng,
    dist: Uint16Array,
    away: number,
    state: State,
    kind: Species = pickSpecies(floor.depth, rng),
): boolean {
    for (let tries = 0; tries < 200; tries++) {
        const x = rng.int(W);
        const y = rng.int(H);
        const d = dist[idx(x, y)];
        if (d === UNREACHED || d < away || !free(floor, x, y)) continue;
        if (floor === game.floors[game.depth] && sees(x, y)) continue;
        if (inHall(floor, x, y)) continue;
        const count = rng.range(kind.pack[0], kind.pack[1]);
        const group = [makeMonster(kind, x, y, state)];
        for (let n = 1; n < count; n++) {
            const spot = freeNear(floor, x, y);
            if (spot) group.push(makeMonster(kind, spot.x, spot.y, state));
        }
        for (const m of group) {
            if (state === 'hunt') m.lastSeen = game.turn;
            floor.monsters.push(m);
        }
        return true;
    }
    return false;
}

function inHall(floor: Floor, x: number, y: number): boolean {
    const h = floor.hall;
    return h !== null && x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1;
}

export function freeNear(floor: Floor, x: number, y: number): Point | null {
    for (let r = 1; r <= 2; r++) {
        for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++)
                if (free(floor, x + dx, y + dy)) return { x: x + dx, y: y + dy };
        }
    }
    return null;
}

/**
 * The Ember's light draws monsters up from below: packs of a deeper floor's kinds, which hunt
 * the player at once.
 */
export function drawnByEmber(floor: Floor): void {
    const dist = floorDistanceMap(floor, [idx(game.x, game.y)]);
    const deeper = Math.min(FLOORS, floor.depth + 2);
    for (let g = 0; g < 2; g++) {
        placeGroup(floor, game.rng, dist, 12, 'hunt', pickSpecies(deeper, game.rng));
    }
}

/** The Warden, if it is on a floor. */
export function wardenOn(floor: Floor): Monster | undefined {
    return floor.monsters.find((m) => m.kind.guards);
}

/** The Warden comes up or down the stairs after the player, with what health it had. */
export function wardenArrives(floor: Floor, at: Point, hp: number): void {
    const spot = free(floor, at.x, at.y) ? at : freeNear(floor, at.x, at.y);
    if (spot === null) return;
    const w = makeMonster(SPECIES.warden, spot.x, spot.y, 'hunt');
    w.hp = Math.min(hp, w.maxHp);
    w.lastSeen = game.turn;
    floor.monsters.push(w);
    say('A roar of flame from the stairs: the Warden has followed you!', C.ORANGE_RED, true);
    play('warden');
    evt.emit('alert', { x: spot.x, y: spot.y });
}

/** Now and then a monster comes from somewhere else, out of sight, and wanders. */
export function maybeSpawnWanderer(floor: Floor): void {
    if (game.turn < game.nextSpawn) return;
    game.nextSpawn = game.turn + game.rng.range(120, 220);
    const dist = floorDistanceMap(floor, [idx(game.x, game.y)]);
    placeGroup(floor, game.rng, dist, 20, 'wander');
}

// ---------------------------------------------------------------------
// Fighting
// ---------------------------------------------------------------------

export function hitChance(acc: number, def: number): number {
    return math.clamp(acc * Math.pow(0.986, def), 0, 100);
}

/**
 * The player strikes a monster, and with a spear the one behind it, or with an axe every one
 * next to them. A monster that is not hunting is struck unawares, for triple, or five times
 * with a dagger.
 */
export function playerAttacks(floor: Floor, target: Monster): void {
    evt.emit('swing', { id: 0, from: at(game), to: at(target) });
    const shape = game.weapon?.kind.shape ?? 'plain';
    const struck = [target];
    if (shape === 'line') {
        const dx = target.x - game.x;
        const dy = target.y - game.y;
        const behind = monsterAt(floor, target.x + dx, target.y + dy);
        if (behind !== undefined && foe(behind) && canStep(floor, target.x, target.y, dx, dy))
            struck.push(behind);
    } else if (shape === 'sweep') {
        for (const [dx, dy] of DIRS8) {
            const m = monsterAt(floor, game.x + dx, game.y + dy);
            if (m !== undefined && m !== target && foe(m) && canStep(floor, game.x, game.y, dx, dy))
                struck.push(m);
        }
    }
    for (const m of struck) strike(floor, m);
}

/** A monster that fights the player: not an ally, nor a captive. */
export function foe(m: Monster): boolean {
    return !m.ally && m.state !== 'captive';
}

/** A monster's armour: none while the Warden is doused. */
function defence(m: Monster): number {
    return doused(m) ? 0 : m.kind.def;
}

function strike(floor: Floor, m: Monster): void {
    const unaware = m.state !== 'hunt' && m.state !== 'flee';
    if (!unaware && game.rng.next() * 100 >= hitChance(playerAccuracy(), defence(m))) {
        say(`You miss ${the(m)}.`, C.STONE);
        evt.emit('miss', { x: m.x, y: m.y });
        wake(m);
        return;
    }
    const [lo, hi] = weaponDamage(game.weapon);
    let dmg = game.rng.range(lo, hi);
    if (unaware) dmg *= sneakFactor();
    damageMonster(floor, m, dmg, unaware ? 'sneak' : 'hit');
}

/**
 * How a monster was hurt: a blow, one unawares, a staff's bolt, a bolt of fire, the terrain,
 * or another monster's blow.
 */
export type Hurt = 'hit' | 'sneak' | 'bolt' | 'firebolt' | 'fire' | 'poison' | 'blast' | 'melee';

const DEATHS: Record<Hurt, (m: Monster) => string> = {
    hit: (m) => `You kill ${the(m)}.`,
    sneak: (m) => `You slay the ${state(m)} ${seenAs(m).name}.`,
    bolt: (m) => `${The(m)} dies.`,
    firebolt: (m) => `${The(m)} dies.`,
    fire: (m) => `${The(m)} burns to death.`,
    poison: (m) => `${The(m)} dies of poison.`,
    blast: (m) => `${The(m)} is blown apart.`,
    melee: (m) => `${The(m)} dies.`,
};

/** Hurt a monster. */
export function damageMonster(floor: Floor, m: Monster, dmg: number, how: Hurt): void {
    const fiery = how === 'fire' || how === 'blast' || how === 'firebolt';
    if (fiery && m.kind.fireImmune) {
        if (how !== 'fire' && sees(m.x, m.y)) say(`The flames wash over ${the(m)}.`, C.ORANGE);
        if (m.state === 'sleep' && how !== 'fire') wake(m);
        return;
    }
    // Doused, the Warden is easier to hurt
    if (doused(m)) dmg *= 2;
    m.hp -= dmg;
    m.flash = 0.15;
    const harm = how === 'fire' || how === 'blast' ? 'fire' : how === 'poison' ? 'poison' : 'blow';
    if (sees(m.x, m.y)) evt.emit('hit', { x: m.x, y: m.y, dmg, monster: true, harm });
    if (m.hp <= 0) {
        floor.monsters = floor.monsters.filter((o) => o !== m);
        if (sees(m.x, m.y))
            evt.emit('fall', { id: m.id, x: m.x, y: m.y, sprite: seenAs(m).sprite });
        if (m.kind.reforms) {
            fall(floor, m);
            return;
        }
        // A death out of sight goes unseen
        if (sees(m.x, m.y) || how === 'hit' || how === 'sneak')
            say(DEATHS[how](m), m.ally ? C.RED : C.PALE);
        evt.emit('kill', { x: m.x, y: m.y, name: m.kind.name });
        if (m.carried !== null && dropAt(floor, m.carried, m.x, m.y)) {
            say(`${The(m)} drops ${itemName(m.carried)}.`, C.PALE);
        }
        return;
    }
    if (how === 'hit' || how === 'sneak')
        say(how === 'sneak' ? `You strike ${the(m)} unawares!` : `You hit ${the(m)}.`, C.PALE);
    // Fire and gas wake a sleeper, but it does not know who to blame. The Warden wakes for
    // a blow, and allies and captives stay as they are.
    if (!foe(m)) {
        // An ally fights on
    } else if (how === 'fire' || how === 'poison' || how === 'blast') {
        if (m.state === 'sleep' && !m.kind.guards) m.state = 'wander';
    } else if (m.state !== 'flee') {
        wake(m);
    }
    if (m.kind.splits && m.hp >= 2) {
        const spot = freeNear(floor, m.x, m.y);
        if (spot) {
            const half = math.flr(m.hp / 2);
            m.hp -= half;
            const twin = makeMonster(m.kind, spot.x, spot.y, 'hunt');
            twin.hp = half;
            twin.maxHp = m.maxHp;
            twin.fromX = m.x;
            twin.fromY = m.y;
            twin.lastSeen = game.turn;
            floor.monsters.push(twin);
            say(`${The(m)} splits in two!`, C.PURPLE);
        }
    }
}

function state(m: Monster): string {
    return m.state === 'sleep' ? 'sleeping' : 'unaware';
}

export function wake(m: Monster): void {
    if (!foe(m)) return;
    m.state = 'hunt';
    m.lastSeen = game.turn;
}

/** The Warden falls into embers, to rise again. */
function fall(floor: Floor, m: Monster): void {
    floor.embers = { x: m.x, y: m.y, turn: game.turn + REFORM_TURNS };
    evt.emit('kill', { x: m.x, y: m.y, name: m.kind.name });
    say(`${The(m)} falls into a heap of embers. They still glow.`, C.ORANGE, true);
}

/** The Warden rises from its embers when their time comes. */
function rise(floor: Floor): void {
    const e = floor.embers;
    if (e === null || game.turn < e.turn) return;
    const spot = free(floor, e.x, e.y) ? { x: e.x, y: e.y } : freeNear(floor, e.x, e.y);
    if (spot === null) return;
    floor.embers = null;
    const w = makeMonster(SPECIES.warden, spot.x, spot.y, 'hunt');
    w.lastSeen = game.turn;
    floor.monsters.push(w);
    say(
        sees(spot.x, spot.y)
            ? 'The embers flare up, and the Warden rises again!'
            : 'Somewhere, a roar of flame: the Warden has risen.',
        C.ORANGE_RED,
        true,
    );
    play('warden');
    evt.emit('alert', { x: spot.x, y: spot.y });
}

/** The Ember is taken: the Warden wakes, or its embers stir. */
export function emberTaken(floor: Floor): void {
    const w = floor.monsters.find((m) => m.kind.guards);
    if (w !== undefined) {
        w.state = 'hunt';
        w.lastSeen = game.turn;
        say('The Warden wakes, and comes for the Ember!', C.ORANGE_RED, true);
        play('warden');
        evt.emit('alert', { x: w.x, y: w.y });
    } else if (floor.embers !== null) {
        floor.embers.turn = Math.min(floor.embers.turn, game.turn + 5);
        say('The embers in the hall begin to stir.', C.ORANGE_RED, true);
    }
}

const at = (p: Point): Point => ({ x: p.x, y: p.y });

/** Show a monster's blow, whether or not it hits. */
function swing(m: Monster, target: Point): void {
    if (sees(m.x, m.y)) evt.emit('swing', { id: m.id, from: at(m), to: at(target) });
}

function monsterAttacks(m: Monster): void {
    swing(m, game);
    if (game.rng.next() * 100 >= hitChance(m.kind.acc, playerArmour() * 10)) {
        say(`${The(m)} misses you.`, C.STONE);
        evt.emit('miss', { x: game.x, y: game.y });
        return;
    }
    if (m.kind.steals && steal(m)) return;
    const dmg = game.rng.range(m.kind.dmg[0], m.kind.dmg[1]);
    say(`${The(m)} ${m.kind.verb} you.`, C.ORANGE_RED);
    hurtPlayer(dmg, aName(m.kind), m.kind.fireImmune && !doused(m) ? 'fire' : 'blow');
}

/** One monster strikes another: an ally a foe, or a foe an ally. */
function attackMonster(floor: Floor, m: Monster, target: Monster): void {
    swing(m, target);
    const seen = sees(m.x, m.y) || sees(target.x, target.y);
    if (game.rng.next() * 100 >= hitChance(m.kind.acc, defence(target))) {
        if (seen) say(`${The(m)} misses ${the(target)}.`, C.STONE);
        return;
    }
    const dmg = game.rng.range(m.kind.dmg[0], m.kind.dmg[1]);
    if (seen && target.hp > dmg * (doused(target) ? 2 : 1))
        say(`${The(m)} ${m.kind.verb} ${the(target)}.`, target.ally ? C.ORANGE_RED : C.PALE);
    damageMonster(floor, target, dmg, 'melee');
    if (target.hp > 0 && foe(target)) wake(target);
}

/** A thief takes something the player is not using, and runs. */
function steal(m: Monster): boolean {
    const can = loose();
    if (can.length === 0) return false;
    const item = game.rng.pick(can);
    removeFromPack(item);
    m.carried = item;
    m.state = 'flee';
    m.lastSeen = game.turn;
    say(`${The(m)} steals ${itemName(item)}!`, C.ORANGE_RED, true);
    return true;
}

// ---------------------------------------------------------------------
// Their turns
// ---------------------------------------------------------------------

/** Every monster whose turn has come acts, until each is waiting for a later tick. */
export function monstersAct(floor: Floor): void {
    for (const m of floor.monsters) {
        m.fromX = m.x;
        m.fromY = m.y;
    }
    // The way to the player, for every hunter at once
    const toPlayer = floorDistanceMap(floor, [idx(game.x, game.y)]);
    for (let guard = 0; guard < 16; guard++) {
        let acted = false;
        for (const m of [...floor.monsters]) {
            if (m.hp <= 0 || m.next > game.time || game.hp <= 0) continue;
            acted = true;
            const ticks = act(floor, m, toPlayer);
            m.next += game.turn < m.slowUntil ? ticks * 2 : ticks;
        }
        if (!acted) break;
    }
    // Summoned blades fade, and a thief long out of sight is gone with what it took
    for (const m of floor.monsters) {
        if (m.state === 'flee' && game.turn - m.lastSeen > 20 && !sees(m.x, m.y)) {
            m.expires = game.turn;
            if (m.carried !== null)
                say(
                    `You hear ${the(m)} chatter, far away. Your ${itemName(m.carried, false)} is gone.`,
                    C.STONE,
                );
        }
    }
    floor.monsters = floor.monsters.filter((m) => game.turn < m.expires);
    for (const m of floor.monsters) {
        if (m.cooldown > 0) m.cooldown--;
        // Allies heal, slowly
        if (m.ally && m.hp < m.maxHp && game.turn % 10 === 0) m.hp++;
        if (m.dousedUntil === game.turn && sees(m.x, m.y))
            say(`${The(m)}'s flames roar back.`, C.ORANGE, true);
    }
    rise(floor);
}

/** One action of a monster. Returns the ticks it took. */
function act(floor: Floor, m: Monster, toPlayer: Uint16Array): number {
    const k = m.kind;
    const inSight = sees(m.x, m.y);
    const dist = Math.max(Math.abs(m.x - game.x), Math.abs(m.y - game.y));
    const stealth = stealthRange();

    if (m.state === 'captive') return 100;
    if (k.fireImmune) douse(m, floor);
    if (m.ally) return allyAct(floor, m, toPlayer);

    // Noticing the player. What guards the Ember does not stir for anything else.
    if (m.state === 'sleep' && k.guards) return 100;
    if (m.state === 'sleep') {
        if (inSight && dist <= stealth && game.rng.chance(dist <= stealth / 2 ? 0.2 : 0.08)) {
            wake(m);
            say(`${The(m)} wakes up!`, C.ORANGE);
            evt.emit('alert', { x: m.x, y: m.y });
        }
        return 100;
    }
    if (m.state === 'wander' && inSight && dist <= stealth) {
        if (dist <= stealth / 2 || game.rng.chance(0.5)) {
            wake(m);
            say(`${The(m)} notices you!`, C.ORANGE);
            evt.emit('alert', { x: m.x, y: m.y });
        }
    }
    if (m.state === 'hunt') {
        if (inSight) m.lastSeen = game.turn;
        else if (game.turn - m.lastSeen > 20 && !k.relentless) {
            m.state = 'wander';
            m.goal = null;
        }
    }

    if (m.state === 'wander') return wander(floor, m);
    if (m.state === 'flee') {
        if (inSight) m.lastSeen = game.turn;
        // Cornered, it fights
        if (stepAway(floor, m, toPlayer)) return k.move;
        if (dist === 1) {
            monsterAttacks(m);
            return k.attack;
        }
        return k.move;
    }

    // Hunting
    const adjacent = dist === 1 && canStep(floor, m.x, m.y, game.x - m.x, game.y - m.y);
    if (k.summons && inSight && m.cooldown <= 0) {
        summon(floor, m);
        return k.attack;
    }
    if (
        k.range &&
        inSight &&
        dist <= k.range &&
        !adjacent &&
        clearLine(floor, m.x, m.y, game.x, game.y)
    ) {
        evt.emit('shot', { x0: m.x, y0: m.y, x1: game.x, y1: game.y });
        monsterAttacks(m);
        return k.attack;
    }
    // Those that fight from afar back away from a player who comes close
    if ((k.range || k.summons) && dist <= 2 && inSight) {
        if (stepAway(floor, m, toPlayer)) return k.move;
    }
    if (adjacent) {
        monsterAttacks(m);
        return k.attack;
    }
    // An ally in the way is fought
    const ally = allyNext(floor, m);
    if (ally !== undefined) {
        attackMonster(floor, m, ally);
        return k.attack;
    }
    const ox = m.x;
    const oy = m.y;
    if (stepDown(floor, m, toPlayer) && k.fireImmune) {
        // The Warden leaves fire behind it, unless water has doused it
        douse(m, floor);
        if (!doused(m)) ignite(floor, ox, oy, 2);
    }
    return k.move;
}

/** In water, the Warden's fire goes out for a while. */
function douse(m: Monster, floor: Floor): void {
    if (!isWater(floor.tiles[idx(m.x, m.y)])) return;
    if (!doused(m) && sees(m.x, m.y)) {
        say(`${The(m)} hisses as the water douses its flames! It slows.`, C.LIGHT_WATER, true);
        evt.emit('douse', { x: m.x, y: m.y });
    }
    m.dousedUntil = game.turn + DOUSED_TURNS;
    m.slowUntil = Math.max(m.slowUntil, m.dousedUntil);
    m.burning = 0;
}

/** An ally next to a monster, that it can strike. */
function allyNext(floor: Floor, m: Monster): Monster | undefined {
    return floor.monsters.find(
        (o) =>
            o.ally &&
            o.hp > 0 &&
            Math.max(Math.abs(o.x - m.x), Math.abs(o.y - m.y)) === 1 &&
            canStep(floor, m.x, m.y, o.x - m.x, o.y - m.y),
    );
}

/** An ally fights the nearest foe it sees that is awake, and otherwise keeps near the player. */
function allyAct(floor: Floor, m: Monster, toPlayer: Uint16Array): number {
    const k = m.kind;
    let target: Monster | null = null;
    let best = 8;
    for (const o of floor.monsters) {
        if (o === m || o.hp <= 0 || !foe(o) || o.state === 'sleep') continue;
        const d = Math.max(Math.abs(o.x - m.x), Math.abs(o.y - m.y));
        if (d < best && clearLine(floor, m.x, m.y, o.x, o.y)) {
            best = d;
            target = o;
        }
    }
    if (target !== null) {
        const next = best === 1 && canStep(floor, m.x, m.y, target.x - m.x, target.y - m.y);
        if (next || (k.range && best <= k.range)) {
            if (!next) evt.emit('shot', { x0: m.x, y0: m.y, x1: target.x, y1: target.y });
            attackMonster(floor, m, target);
            return k.attack;
        }
        if (stepDown(floor, m, floorDistanceMap(floor, [idx(target.x, target.y)]))) return k.move;
    }
    const dist = Math.max(Math.abs(m.x - game.x), Math.abs(m.y - game.y));
    if (dist > 2) stepDown(floor, m, toPlayer);
    return k.move;
}

/** Free a captive: it fights for the player from now on. */
export function freeCaptive(m: Monster): void {
    m.state = 'hunt';
    m.ally = true;
    say(`You unlock the ${m.kind.name}'s shackles. It will fight beside you.`, C.LIGHT_GREEN);
    evt.emit('freed', { x: m.x, y: m.y });
}

function wander(floor: Floor, m: Monster): number {
    if (m.goal === null || (m.x === m.goal.x && m.y === m.goal.y) || game.rng.chance(0.02)) {
        for (let tries = 0; tries < 50; tries++) {
            const x = game.rng.int(W);
            const y = game.rng.int(H);
            if (free(floor, x, y)) {
                m.goal = { x, y };
                m.goalMap = floorDistanceMap(floor, [idx(x, y)]);
                break;
            }
        }
    }
    if (m.goalMap !== null && !stepDown(floor, m, m.goalMap)) m.goal = null;
    return m.kind.move;
}

/** A step down a distance map, around other monsters. */
function stepDown(floor: Floor, m: Monster, dist: Uint16Array): boolean {
    const here = dist[idx(m.x, m.y)];
    let best = here;
    let step: Point | null = null;
    for (const [dx, dy] of DIRS8) {
        const nx = m.x + dx;
        const ny = m.y + dy;
        if (!canStep(floor, m.x, m.y, dx, dy) || !free(floor, nx, ny)) continue;
        if (hazardFor(floor, m, nx, ny)) continue;
        const d = dist[idx(nx, ny)];
        if (d < best) {
            best = d;
            step = { x: dx, y: dy };
        }
    }
    if (step === null) return false;
    m.x += step.x;
    m.y += step.y;
    return true;
}

function stepAway(floor: Floor, m: Monster, toPlayer: Uint16Array): boolean {
    const here = toPlayer[idx(m.x, m.y)];
    for (const [dx, dy] of DIRS8) {
        const nx = m.x + dx;
        const ny = m.y + dy;
        if (!canStep(floor, m.x, m.y, dx, dy) || !free(floor, nx, ny)) continue;
        if (hazardFor(floor, m, nx, ny)) continue;
        const d = toPlayer[idx(nx, ny)];
        if (d !== UNREACHED && d > here) {
            m.x = nx;
            m.y = ny;
            return true;
        }
    }
    return false;
}

function summon(floor: Floor, m: Monster): void {
    let made = 0;
    for (let n = 0; n < 3; n++) {
        const spot = freeNear(floor, m.x, m.y);
        if (!spot) break;
        const blade = makeMonster(SPECIES.blade, spot.x, spot.y, 'hunt');
        blade.lastSeen = game.turn;
        blade.next = game.time + 100;
        blade.fromX = m.x;
        blade.fromY = m.y;
        floor.monsters.push(blade);
        made++;
    }
    m.cooldown = 14;
    if (made > 0) {
        say(`${The(m)} calls up spirit blades!`, C.LIGHT_WATER);
        evt.emit('summon', { x: m.x, y: m.y });
        swing(m, game);
    }
}
