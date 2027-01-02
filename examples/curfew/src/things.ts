// What stands about in the village: the signs, the chest, the lever, the gate and the moths
import { hero, hurt } from './hero';
import { say } from './hud';
import { play } from './sound';

const CHEST = 104;
const CHEST_OPEN = 155;
const LEVER = 156;
const LEVER_DOWN = 157;
const KEY = 118;
const MOTH = 153;

const REACH = 1.35;
const LAMPLIT = 2.4;
const SIGHT = 3.4;
// Seconds in a lamp's light that give a heart back
const REST = 3;
// How far the portcullis goes up, and the seconds it takes
const LIFT = 1.9;
const HAUL = 2;
/** The camera stays on the gate for as long as this. */
export const WATCH = 3.4;

export const story = {
    key: false,
    chest: false,
    lever: false,
    /** Seconds since the lever was thrown. */
    gate: 0,
    /** Seconds since the chest was opened, for the key that rises out of it. */
    found: 0,
};

interface Moth {
    x: number;
    y: number;
    z: number;
    homeX: number;
    homeY: number;
    homeZ: number;
    phase: number;
    /** Seconds in which it keeps away. */
    shy: number;
}
let moths: Moth[] = [];
let lamps: DithrSceneObject[] = [];
/** The lamp whose light the traveler stands in. */
let lit: DithrSceneObject | undefined;
let rested = 0;
let time = 0;

const spot = (name: string): DithrSceneObject => {
    const found = scene.object(name);
    if (!found) throw new Error(`The scene has no "${name}"`);
    return found;
};

export function setOut(): void {
    Object.assign(story, { key: false, chest: false, lever: false, gate: 0, found: 0 });
    scene.move('portcullis', 0, 0, 0);
    scene.setObject('chest', { tile: CHEST + 1 });
    scene.setObject('lever', { tile: LEVER + 1 });
    lamps = scene.objectsWith('lamp');
    moths = scene.objects('moth').map(({ x, y, z }, i) => ({
        x,
        y,
        z,
        homeX: x,
        homeY: y,
        homeZ: z,
        phase: i * 1.7,
        shy: 0,
    }));
}

/** Something near the traveler that can be used, and what to call that. */
export interface Use {
    x: number;
    y: number;
    z: number;
    word: string;
    run: () => void;
}

export function nearest(): Use | undefined {
    const uses: Use[] = [];
    const offer = (o: DithrSceneObject, word: string, run: () => void): void => {
        uses.push({ x: o.x, y: o.y + 1.15, z: o.z, word, run });
    };
    if (!story.chest) offer(spot('chest'), 'OPEN', openChest);
    if (!story.lever) offer(spot('lever'), 'PULL', pullLever);
    for (const sign of scene.objectsWith('text'))
        offer(sign, 'READ', () => {
            play('read');
            say(String(sign.props.text), 5);
        });
    let best: Use | undefined;
    let least = REACH;
    for (const use of uses) {
        const far = Math.hypot(use.x - hero.x, use.z - hero.z);
        if (far < least && Math.abs(use.y - 1.15 - hero.y) < 1.2) {
            least = far;
            best = use;
        }
    }
    return best;
}

function openChest(): void {
    story.chest = story.key = true;
    // The tile of an object is one more than its sprite, as 0 is none
    scene.setObject('chest', { tile: CHEST_OPEN + 1 });
    play('key');
    say('A key, as long as your hand.', 4);
}

function pullLever(): void {
    if (!story.key) {
        play('locked');
        say('Locked. It wants a key.', 3);
        return;
    }
    story.lever = true;
    scene.setObject('lever', { tile: LEVER_DOWN + 1 });
    play('lever');
}

function rest(dt: number): void {
    lit = lamps.find(
        (o) => Math.hypot(o.x - hero.x, o.z - hero.z) < LAMPLIT && Math.abs(o.y - hero.y) < 1,
    );
    rested = lit && hero.hearts < 3 ? rested + dt : 0;
    if (rested < REST) return;
    rested = 0;
    hero.hearts++;
    play('read');
}

function updateMoth(moth: Moth, dt: number): void {
    // A lamp draws a moth more than a traveler does: who stands in its light is left alone
    const lamp = lit;
    moth.phase += dt;
    moth.shy = Math.max(0, moth.shy - dt);
    const far = Math.hypot(hero.x - moth.x, hero.z - moth.z);
    const sees =
        moth.shy === 0 && Math.abs(hero.y + 1 - moth.y) < 2 && (far < SIGHT || lamp !== undefined);
    let toX = moth.homeX + Math.sin(moth.phase * 0.7) * 1.2;
    let toY = moth.homeY;
    let toZ = moth.homeZ + Math.cos(moth.phase * 0.9) * 0.8;
    let speed = 1.2;
    if (sees && lamp && Math.hypot(lamp.x - moth.x, lamp.z - moth.z) < SIGHT + 2) {
        toX = lamp.x + Math.sin(moth.phase * 3) * 0.7;
        toY = lamp.y + 1.3;
        toZ = lamp.z + Math.cos(moth.phase * 3) * 0.7;
        speed = 2.4;
    } else if (sees && !lamp) {
        toX = hero.x;
        toY = hero.y + 0.7;
        toZ = hero.z;
        speed = 1.8;
    }
    const dx = toX - moth.x;
    const dy = toY - moth.y;
    const dz = toZ - moth.z;
    const step = (speed * dt) / Math.max(speed * dt, Math.hypot(dx, dy, dz));
    const open = (x: number, y: number, z: number): boolean => !scene.hits(x, y, z, 0.5, 0.5, 0.5);
    if (open(moth.x + dx * step, moth.y, moth.z)) moth.x += dx * step;
    if (open(moth.x, moth.y + dy * step, moth.z)) moth.y += dy * step;
    if (open(moth.x, moth.y, moth.z + dz * step)) moth.z += dz * step;
    if (!lamp && far < 0.6 && Math.abs(hero.y + 0.7 - moth.y) < 0.9 && hurt(moth.x, moth.z))
        moth.shy = 3;
}

export function updateThings(dt: number): void {
    time += dt;
    if (story.chest) story.found += dt;
    if (story.lever) {
        const was = story.gate;
        story.gate += dt;
        if (was < 0.7 && story.gate >= 0.7) play('gate', 2);
        const up = math.smoothstep(0, 1, (story.gate - 0.7) / HAUL);
        scene.move('portcullis', 0, LIFT * up, 0);
    }
    rest(dt);
    for (const moth of moths) updateMoth(moth, dt);
}

/** Whether the camera is on the gate. */
export const watching = (): boolean => story.lever && story.gate < WATCH;

export function arrived(): boolean {
    const inn = spot('inn');
    return Math.hypot(inn.x - hero.x, inn.z - hero.z) < 0.8;
}

export function drawThings(): void {
    if (story.chest && story.found < 1.6) {
        const { x, y, z } = spot('chest');
        scene.spr(KEY, x, y + 0.7 + Math.min(0.5, story.found), z);
    }
    for (const moth of moths) scene.shadow(moth.x, moth.y, moth.z, 0.35);
    for (const moth of moths)
        scene.spr(
            MOTH + (Math.floor(time * 9 + moth.phase) & 1),
            moth.x,
            moth.y + Math.sin(moth.phase * 4) * 0.12,
            moth.z,
        );
}
