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
    loadIntoMap,
    Point,
    T_DOWN,
    T_EXIT,
    T_UP,
    tileAt,
    W,
} from './level';
import { canStep } from './path';
import { hashText, Rng } from './rng';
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
}

export let game: Game;

export function newGame(seed: string): void {
    game = {
        seed,
        depth: 0,
        floors: new Array(FLOORS + 1).fill(null),
        turn: 0,
        x: 0,
        y: 0,
        hp: 20,
        maxHp: 20,
        deepest: 0,
        visible: new Uint8Array(W * H),
        log: [],
        alerts: 0,
    };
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

/** Go to a floor, arriving by the stairs that lead back the way the player came. */
export function enterFloor(depth: number, going: 'down' | 'up'): void {
    if (game.floors[depth] === null) {
        game.floors[depth] = makeFloor(depth, new Rng(hashText(`${game.seed}:${depth}`)));
    }
    game.depth = depth;
    const f = floor();
    const by = going === 'down' ? f.up : f.down;
    const at = frontOf(f, by);
    game.x = at.x;
    game.y = at.y;
    loadIntoMap(f);
    if (depth > game.deepest) {
        game.deepest = depth;
        if (depth > 1) say(`You go down to depth ${depth}. ${ARRIVALS[depth]}`, C.LIGHT_STONE);
    } else {
        say(`You are back on depth ${depth}.`, C.LIGHT_STONE);
    }
    evt.emit('floor', depth);
    updateSight();
}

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
    game.visible.fill(0);
    computeFov(game.x, game.y, SIGHT, blocksSight, (x, y) => {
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
    return found;
}

export type StepResult = 'moved' | 'blocked' | 'floor';

/** Step by dx, dy, which passes a turn. Stairs take the player to another floor. */
export function step(dx: number, dy: number): StepResult {
    const f = floor();
    if (!canStep(f, game.x, game.y, dx, dy)) return 'blocked';
    const nx = game.x + dx;
    const ny = game.y + dy;
    const t = tileAt(f, nx, ny);
    if (t === T_EXIT) {
        say("Daylight, far above. You can't leave without the Ember.", C.PALE_YELLOW);
        return 'blocked';
    }
    game.x = nx;
    game.y = ny;
    endTurn();
    if (t === T_DOWN) {
        enterFloor(game.depth + 1, 'down');
        return 'floor';
    }
    if (t === T_UP) {
        enterFloor(game.depth - 1, 'up');
        return 'floor';
    }
    return 'moved';
}

export function rest(): void {
    endTurn();
}

function endTurn(): void {
    game.turn++;
    updateSight();
}
