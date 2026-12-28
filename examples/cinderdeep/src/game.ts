// The run: its floors, where the player is, what they see, and what has happened.
// Everything here moves in turns. Nothing happens between the player's actions.

import { computeFov } from './fov';
import { makeFloor } from './gen';
import {
    F_DOOR,
    F_OPAQUE,
    F_STAIRS,
    Floor,
    FLOORS,
    frontOf,
    H,
    idx,
    inside,
    ground,
    loadIntoMap,
    Point,
    isDeep,
    T_DOWN,
    T_EXIT,
    T_UP,
    T_VAULT_DOOR,
    T_VAULT_FLOOR,
    tileAt,
    W,
} from './level';
import {
    aName,
    drawnByEmber,
    freeCaptive,
    freeNear,
    maybeSpawnWanderer,
    Monster,
    monsterAt,
    monstersAct,
    playerAttacks,
    populate,
    wardenArrives,
    wardenOn,
} from './monsters';
import {
    addToPack,
    hasEmber,
    Item,
    KINDS,
    learnGear,
    Look,
    makeItem,
    makeLooks,
    pickUp,
    placeItems,
    rechargeStaffs,
    removeFromPack,
    setTile,
    spotItems,
} from './items';
import { canStep, floorDistanceMap, UNREACHED } from './path';
import { flammable, ignite, resetTerrainNews, terrainCatchUp } from './terrain';
import { hashText, Rng } from './rng';
import { play } from './sound';
import * as C from './colours';

export const SIGHT = 9;

export interface Message {
    text: string;
    col: number;
    turn: number;
    /** How many times in a row it was said. */
    count: number;
}

export interface Game {
    seed: string;
    depth: number;
    /** Each floor is made the first time the player gets to it, and kept. */
    floors: (Floor | null)[];
    turn: number;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    deepest: number;
    /** 1 for each cell the player sees this turn. */
    visible: Uint8Array;
    log: Message[];
    /** Messages so far that stop travelling. */
    alerts: number;
    /** Ticks: an ordinary action takes 100. */
    time: number;
    /** Every roll of the run after the floors are made: fights, wanderers. */
    rng: Rng;
    /** What the player carries, and what of it is in use. */
    pack: Item[];
    weapon: Item | null;
    armour: Item | null;
    /** The kinds of potion and scroll found out, and how each kind looks in this run. */
    known: Set<string>;
    looks: Record<string, Look>;
    /** Turns left of what potions do. */
    effects: Effects;
    /** Turns left alight, and poison still to take, a point a turn. */
    burning: number;
    poison: number;
    /** The tick the world's terrain has been run to. */
    envTime: number;
    /** A cell the player was warned about stepping into, to step into on a second try. */
    confirm: number;
    /** Whether the player rested this turn: half as easy to notice. */
    resting: boolean;
    nextSpawn: number;
    /** What killed the player, or '' while they live. */
    killedBy: string;
    /** The player has come out with the Ember. */
    won: boolean;
    /** The Warden on its way up or down the stairs after the player, if it is. */
    pursuit: Pursuit | null;
    /** Whether the player has been told the grass catches behind them. */
    toldGrass: boolean;
    /**
     * The turn each monster was last seen. One is named again only after a while out of sight,
     * so a monster that slips in and out of view behind a pillar doesn't fill the journal.
     */
    lastSeen: Map<number, number>;
}

/** The Warden between floors: where it comes out, at which turn, and its health. */
export interface Pursuit {
    depth: number;
    at: Point;
    turn: number;
    hp: number;
}

export interface Effects {
    haste: number;
    telepathy: number;
    darkness: number;
    hallucination: number;
}

const EFFECT_ENDS: Record<keyof Effects, string> = {
    haste: 'You feel yourself slow down.',
    telepathy: 'Your senses close in again.',
    darkness: 'Your lantern burns brightly again.',
    hallucination: 'The world looks ordinary again.',
};

export let game: Game;

export function newGame(seed: string): void {
    game = {
        seed,
        depth: 0,
        floors: new Array(FLOORS + 1).fill(null),
        turn: 0,
        x: 0,
        y: 0,
        hp: 40,
        maxHp: 40,
        deepest: 0,
        visible: new Uint8Array(W * H),
        log: [],
        alerts: 0,
        time: 0,
        rng: new Rng(hashText(`${seed}:play`)),
        pack: [],
        weapon: null,
        armour: null,
        known: new Set(),
        looks: makeLooks(seed),
        effects: { haste: 0, telepathy: 0, darkness: 0, hallucination: 0 },
        burning: 0,
        poison: 0,
        envTime: 0,
        confirm: -1,
        resting: false,
        nextSpawn: 150,
        killedBy: '',
        won: false,
        pursuit: null,
        toldGrass: false,
        lastSeen: new Map(),
    };
    game.weapon = addToPack(makeItem(KINDS.dagger, null));
    game.armour = addToPack(makeItem(KINDS.leather, null));
    say('You enter Cinderdeep. Eight floors down, the Eternal Ember burns.', C.YELLOW);
    enterFloor(1, 'down');
}

export function floor(): Floor {
    return game.floors[game.depth];
}

/** Add a message to the log. One that `interrupts` stops travelling and exploring. */
export function say(text: string, col: number = C.PALE, interrupts = false): void {
    if (interrupts) game.alerts++;
    const last = game.log[game.log.length - 1];
    if (last && last.text === text && last.turn >= game.turn - 1) {
        last.count++;
        last.turn = game.turn;
        return;
    }
    game.log.push({ text, col, turn: game.turn, count: 1 });
    if (game.log.length > 200) game.log.shift();
}

const ARRIVALS = [
    '',
    '',
    'The air grows cooler.',
    'Water drips somewhere in the dark.',
    'The walls here are old, and scored with claw marks.',
    'Roots break through the ceiling.',
    'The stone is warm to the touch.',
    'A dull red glow seeps from the cracks.',
    'The heat is fierce. The Ember is near.',
];

/**
 * Go to a floor, arriving by the stairs that lead back the way the player came, or, falling,
 * anywhere on it.
 */
export function enterFloor(depth: number, going: 'down' | 'up' | 'fall'): void {
    if (game.floors[depth] === null) {
        const rng = new Rng(hashText(`${game.seed}:${depth}`));
        const made = makeFloor(depth, rng);
        game.floors[depth] = made;
        populate(made, rng);
        placeItems(made, rng);
    }
    game.depth = depth;
    if (going !== 'fall') play(going);
    const f = floor();
    const at = going === 'fall' ? landing(f) : frontOf(f, going === 'down' ? f.up : f.down);
    game.x = at.x;
    game.y = at.y;
    loadIntoMap(f);
    for (const m of f.monsters) m.next = Math.max(m.next, game.time);
    if (depth > game.deepest) {
        game.deepest = depth;
        if (depth > 1) say(`You go down to depth ${depth}. ${ARRIVALS[depth]}`, C.LIGHT_STONE);
    } else {
        say(`You are back on depth ${depth}.`, C.LIGHT_STONE);
    }
    // The Ember's light draws up what lives below, once on each floor
    if (hasEmber() && !f.stirred) {
        f.stirred = true;
        drawnByEmber(f);
        say("The Ember's light draws things up from below.", C.ORANGE, true);
    }
    evt.emit('floor', depth);
    // The world of a floor left behind stood still; it goes on from now
    game.envTime = game.time;
    resetTerrainNews();
    updateSight();
    game.lastSeen = new Map();
    noticeMonsters(f);
}

/** Where a player who falls onto a floor lands: an open cell with no one in it. */
function landing(f: Floor): Point {
    const start = floorDistanceMap(f, [idx(f.up.x, f.up.y)]);
    for (let tries = 0; tries < 500; tries++) {
        const x = game.rng.int(W);
        const y = game.rng.int(H);
        const d = start[idx(x, y)];
        if (d === UNREACHED || d < 2 || tileAt(f, x, y) === T_DOWN) continue;
        if (monsterAt(f, x, y) === undefined) return { x, y };
    }
    return frontOf(f, f.up);
}

/** How far the player sees: less in a potion's darkness, further by the Ember's light. */
export function sightRadius(): number {
    const ember = hasEmber();
    if (game.effects.darkness > 0) return ember ? 6 : 4;
    return ember ? EMBER_SIGHT : SIGHT;
}

export const EMBER_SIGHT = 13;

/** Whether the player sees a cell this turn. */
export function sees(x: number, y: number): boolean {
    return inside(x, y) && game.visible[idx(x, y)] === 1;
}

// Sight is worked out on the engine's map, which holds the floor the player is on
function blocksSight(x: number, y: number): boolean {
    if (!inside(x, y)) return true;
    // A door with someone in it stands open
    if (map.flag(x, y, F_DOOR) && x === game.x && y === game.y) return false;
    return map.flag(x, y, F_OPAQUE);
}

/** Work out what the player sees, and remember it. Returns the stairs seen for the first time. */
export function updateSight(): Point[] {
    const f = floor();
    const found: Point[] = [];
    ground.version++;
    game.visible.fill(0);
    computeFov(game.x, game.y, sightRadius(), blocksSight, (x, y) => {
        if (!inside(x, y)) return;
        const i = idx(x, y);
        if (game.visible[i] === 1) return;
        game.visible[i] = 1;
        const t = f.tiles[i];
        if (f.seen[i] === 0 && map.flag(x, y, F_STAIRS)) found.push({ x, y });
        f.seen[i] = t;
    });
    for (const s of found) {
        const t = tileAt(f, s.x, s.y);
        if (t === T_DOWN) say('You see stairs going down.', C.YELLOW, true);
    }
    spotItems(f);
    return found;
}

/** What a step did: moved, or not; went to another floor; or took a turn where it stood. */
export type StepResult = 'moved' | 'blocked' | 'floor' | 'acted';

/** Step by dx, dy, which passes a turn. Stairs take the player to another floor. */
export function step(dx: number, dy: number): StepResult {
    const f = floor();
    const nx = game.x + dx;
    const ny = game.y + dy;
    const t = tileAt(f, nx, ny);
    if (t === T_VAULT_DOOR && (dx === 0 || dy === 0)) return unlockVault(f, nx, ny);
    if (!canStep(f, game.x, game.y, dx, dy)) return 'blocked';
    const i = idx(nx, ny);
    const m = monsterAt(f, nx, ny);
    if (m !== undefined && m.state === 'captive') {
        // Freed on a second try, so that a captive is not freed by walking into it
        if (game.confirm !== i) {
            game.confirm = i;
            say(
                `The ${m.kind.name} is in shackles. Move into it again to free it, and it will fight for you.`,
                C.YELLOW,
                true,
            );
            return 'blocked';
        }
        game.confirm = -1;
        freeCaptive(m);
        endTurn();
        return 'acted';
    }
    if (m !== undefined && !m.ally) {
        playerAttacks(f, m);
        endTurn();
        return 'acted';
    }
    if (t === T_EXIT) {
        if (hasEmber()) {
            game.won = true;
            play('win');
            say('You climb out into the daylight, with the Eternal Ember!', C.YELLOW);
            return 'floor';
        }
        say("Daylight, far above. You can't leave without the Ember.", C.PALE_YELLOW);
        return 'blocked';
    }
    // Into fire, gas or deep water only on a second try
    const warning = hazardWarning(f, nx, ny);
    if (warning !== '' && game.confirm !== i) {
        game.confirm = i;
        say(`${warning} Move there again to go on.`, C.YELLOW, true);
        return 'blocked';
    }
    game.confirm = -1;
    // An ally in the way changes places with the player
    if (m !== undefined) {
        m.fromX = m.x;
        m.fromY = m.y;
        m.x = game.x;
        m.y = game.y;
    }
    const left = { x: game.x, y: game.y };
    game.x = nx;
    game.y = ny;
    if (map.flag(nx, ny, F_DOOR)) play('door');
    pickUp(f);
    emberTrail(f, left);
    endTurn();
    if (game.hp > 0 && (t === T_DOWN || t === T_UP)) {
        const party = followers(f);
        const chaser = wardenLeaves(f);
        const going = t === T_DOWN ? 'down' : 'up';
        enterFloor(game.depth + (t === T_DOWN ? 1 : -1), going);
        bringAlong(party);
        wardenFollows(chaser, going);
        return 'floor';
    }
    return 'moved';
}

/** Where the Warden is, for the sidebar, while the player has the Ember. */
export function wardenNews(): string {
    const w = wardenOn(floor());
    if (w !== undefined) return sees(w.x, w.y) ? 'Warden: seen!' : 'Warden: here';
    const p = game.pursuit;
    if (p !== null) return `Warden in ${Math.max(1, p.turn - game.turn)}`;
    const lying = game.floors.find((f) => f !== null && f.embers !== null);
    if (lying !== undefined) return `Warden: ash ${lying.embers.turn - game.turn}`;
    return '';
}

/** Carried, the Ember sets light to the grass the player walks off. */
function emberTrail(f: Floor, left: Point): void {
    if (!hasEmber() || !flammable(f.tiles[idx(left.x, left.y)])) return;
    ignite(f, left.x, left.y);
    if (!game.toldGrass) {
        game.toldGrass = true;
        say('The grass catches behind you, in the heat of the Ember.', C.ORANGE, true);
    }
}

/** The Warden, awake on the floor the player leaves, goes after them. Returns its health. */
function wardenLeaves(f: Floor): number {
    const w = wardenOn(f);
    if (w === undefined || w.state !== 'hunt' || !hasEmber()) return 0;
    f.monsters = f.monsters.filter((m) => m !== w);
    return w.hp;
}

/** Turns the Warden comes behind the player, for each floor it climbs. */
const PURSUIT_TURNS = 12;

function wardenFollows(hp: number, going: 'down' | 'up'): void {
    const f = floor();
    const at = going === 'up' ? f.down : f.up;
    const p = game.pursuit;
    if (hp > 0) {
        game.pursuit = { depth: game.depth, at, turn: game.turn + PURSUIT_TURNS, hp };
    } else if (p !== null) {
        // On its way to the floor the player has left: it follows on from there
        game.pursuit = {
            ...p,
            depth: game.depth,
            at,
            turn: Math.max(p.turn, game.turn) + PURSUIT_TURNS,
        };
    }
}

/** The Warden comes out of the stairs, or rises from its embers on another floor and follows. */
function wardenComes(f: Floor): void {
    const p = game.pursuit;
    if (p !== null && p.depth === game.depth && game.turn >= p.turn) {
        game.pursuit = null;
        wardenArrives(f, frontOf(f, p.at), p.hp);
    }
    if (!hasEmber() || game.pursuit !== null) return;
    for (const other of game.floors) {
        if (other === null || other === f || other.embers === null) continue;
        if (game.turn < other.embers.turn) continue;
        other.embers = null;
        const climbs = Math.abs(other.depth - game.depth);
        const at = other.depth > game.depth ? f.down : f.up;
        game.pursuit = { depth: game.depth, at, turn: game.turn + PURSUIT_TURNS * climbs, hp: 90 };
        say('Far below, a roar of flame: the Warden has risen, and is coming.', C.ORANGE_RED, true);
        play('warden');
    }
}

/** A vault's door opens to the key found on its floor, which it keeps. */
function unlockVault(f: Floor, x: number, y: number): StepResult {
    const key = game.pack.find((it) => it.kind.id === 'key' && it.opens === game.depth);
    if (key === undefined) {
        say('The vault door is locked. Its key lies somewhere on this floor.', C.STONE);
        play('bump');
        return 'blocked';
    }
    removeFromPack(key);
    setTile(f, { x, y }, T_VAULT_FLOOR);
    say('The key turns, and the vault door swings open.', C.YELLOW);
    play('unlock');
    endTurn();
    return 'acted';
}

/** Allies near the player, who see them go, follow them up or down the stairs. */
function followers(f: Floor): Monster[] {
    const party = f.monsters.filter(
        (m) =>
            m.ally &&
            m.hp > 0 &&
            Math.max(Math.abs(m.x - game.x), Math.abs(m.y - game.y)) <= 3 &&
            sees(m.x, m.y),
    );
    f.monsters = f.monsters.filter((m) => !party.includes(m));
    return party;
}

function bringAlong(party: Monster[]): void {
    const f = floor();
    for (const m of party) {
        const spot = freeNear(f, game.x, game.y);
        if (spot === null) continue;
        m.x = spot.x;
        m.y = spot.y;
        m.fromX = spot.x;
        m.fromY = spot.y;
        m.next = game.time;
        f.monsters.push(m);
    }
}

function hazardWarning(f: Floor, x: number, y: number): string {
    const here = idx(game.x, game.y);
    const i = idx(x, y);
    if (f.fire[i] > 0 && game.burning === 0) return 'That is on fire!';
    if (f.caustic[i] >= 1 && f.caustic[here] < 1) return 'That is full of caustic gas.';
    if (isDeep(f.tiles[i]) && !isDeep(f.tiles[here]))
        return 'That is deep water: things may slip from your pack as you swim.';
    return '';
}

export function rest(): void {
    game.resting = true;
    endTurn();
    game.resting = false;
}

/** How a creature was hurt, for how it looks. */
export type Harm = 'blow' | 'fire' | 'poison';

/** Hurt the player. `by` says what did it, "a jackal" or "fire", for the end of the run. */
export function hurtPlayer(dmg: number, by: string, harm: Harm = 'blow'): void {
    game.hp -= dmg;
    evt.emit('hit', { x: game.x, y: game.y, dmg, monster: false, harm });
    if (game.hp <= 0 && game.killedBy === '') {
        game.hp = 0;
        game.killedBy = by;
        say(`You die, killed by ${by}.`, C.RED);
        evt.emit('death', by);
    }
}

export function article(name: string): string {
    return /^[aeiou]/.test(name) ? 'an' : 'a';
}

/** The rest of the world takes its turn after the player's. */
export function endTurn(): void {
    game.turn++;
    // Hasted, the player acts twice in the time of one turn
    game.time += game.effects.haste > 0 ? 50 : 100;
    tickEffects();
    learnGear();
    rechargeStaffs();
    updateSight();
    const f = floor();
    monstersAct(f);
    if (game.hp <= 0) return;
    terrainCatchUp(f);
    if (game.hp <= 0) return;
    // Wounds heal: all of them in about 300 turns, but not while poisoned
    const every = math.max(1, math.flr(300 / game.maxHp));
    if (game.hp < game.maxHp && game.poison === 0 && game.turn % every === 0) game.hp++;
    maybeSpawnWanderer(f);
    wardenComes(f);
    noticeMonsters(f);
}

function tickEffects(): void {
    const e = game.effects;
    for (const k of Object.keys(e) as (keyof Effects)[]) {
        if (e[k] <= 0) continue;
        e[k]--;
        if (e[k] === 0) say(EFFECT_ENDS[k], C.LIGHT_STONE);
    }
}

/** Turns out of sight before a monster is named again. */
const FORGET_TURNS = 10;

/** Say so, and stop travelling, when a monster comes into view. */
export function noticeMonsters(f: Floor): void {
    for (const m of f.monsters) {
        if (m.ally || !sees(m.x, m.y)) continue;
        const last = game.lastSeen.get(m.id);
        if (last === undefined || game.turn - last > FORGET_TURNS) {
            const how =
                m.state === 'sleep'
                    ? ', asleep'
                    : m.state === 'wander'
                      ? ', wandering'
                      : m.state === 'captive'
                        ? ', in shackles'
                        : '';
            say(`You see ${aName(m.kind)}${how}.`, C.ORANGE, true);
        }
        game.lastSeen.set(m.id, game.turn);
    }
}

/** The monsters the player sees, nearest first. */
export function monstersInView(): Monster[] {
    return floor()
        .monsters.filter((m) => sees(m.x, m.y))
        .sort((a, b) => dist(a) - dist(b));
}

function dist(m: Monster): number {
    return Math.max(Math.abs(m.x - game.x), Math.abs(m.y - game.y));
}
