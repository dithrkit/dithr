// The traveler: walks, climbs steps, falls off ledges and is stopped by what is solid
import { ask } from './ask';
import { play } from './sound';
import { view } from './view';

/** Flag 0 on a tile: it stops a walker. */
export const SOLID = 0;
const SPEED = 3.3;
const WIDE = 0.5;
// The highest step that can be taken without a climb. The body is looked at from there up
const STEP = 0.55;
const TALL = 0.9;
const GRAVITY = 16;

// The sprites: each side has one that stands and two that walk
const FRONT = 144;
const SIDE = 147;
const BACK = 150;
const GAIT = [1, 0, 2, 0];

export const hero = {
    x: 0,
    y: 0,
    z: 0,
    /** The way they face, as a camera's yaw. */
    yaw: 0,
    fall: 0,
    walked: 0,
    moving: false,
    hearts: 3,
    /** Seconds in which nothing can hurt them. */
    safe: 0,
    /** Seconds of being knocked back, and where to. */
    knock: 0,
    knockX: 0,
    knockZ: 0,
};

interface Post {
    x: number;
    y: number;
    z: number;
    r: number;
}
// Sprites and trees have no blocks to run into, so the scene gives them a radius
let posts: Post[] = [];

export function place(): void {
    posts = scene.objectsWith('r').map(({ x, y, z, props }) => ({ x, y, z, r: Number(props.r) }));
    const start = scene.object('start');
    hero.x = start?.x ?? 0;
    hero.y = start?.y ?? 0;
    hero.z = start?.z ?? 0;
    hero.yaw = view.yaw = 0.25;
    view.pitch = -0.36;
    hero.hearts = 3;
    hero.fall = hero.safe = hero.knock = 0;
}

/** How high the ground is at a place, for someone who stands at `y`. None over the water. */
const ground = (x: number, y: number, z: number): number | undefined =>
    scene.ray(x, y + STEP + 0.05, z, 0, -1, 0, 20, SOLID)?.y;

function free(x: number, y: number, z: number): boolean {
    if (scene.hits(x, y + STEP, z, WIDE, TALL, WIDE, SOLID)) return false;
    for (const p of posts) {
        const near = p.r + WIDE / 2;
        const was = Math.hypot(hero.x - p.x, hero.z - p.z);
        const now = Math.hypot(x - p.x, z - p.z);
        // Only the way closer is shut, so nobody gets stuck in one
        if (now < near && now < was && Math.abs(p.y - y) < 1.5) return false;
    }
    const floor = ground(x, y, z);
    if (floor === undefined) return false;
    // A step up needs room for the head too
    return floor <= y || !scene.hits(x, floor + STEP, z, WIDE, TALL, WIDE, SOLID);
}

/**
 * How high they stand. Someone who is half over a ledge is still held up by it: falling past it
 * would leave them stuck in its side.
 */
function footing(): number {
    const under = ground(hero.x, hero.y, hero.z) ?? hero.y;
    const r = WIDE / 2 - 0.01;
    let ledge = under;
    for (const dx of [-r, r])
        for (const dz of [-r, r])
            ledge = Math.max(ledge, ground(hero.x + dx, hero.y, hero.z + dz) ?? under);
    return ledge - under > STEP ? ledge : under;
}

function go(dx: number, dz: number): void {
    // One way after the other, to slide along a wall
    if (free(hero.x + dx, hero.y, hero.z)) hero.x += dx;
    if (free(hero.x, hero.y, hero.z + dz)) hero.z += dz;
}

/** Knocked away from a place. Returns false if nothing can hurt them now. */
export function hurt(fromX: number, fromZ: number): boolean {
    if (hero.safe > 0) return false;
    const dx = hero.x - fromX;
    const dz = hero.z - fromZ;
    const far = Math.hypot(dx, dz) || 1;
    hero.knockX = (dx / far) * 6;
    hero.knockZ = (dz / far) * 6;
    hero.knock = 0.22;
    hero.safe = 1.6;
    hero.hearts--;
    play('hurt');
    return true;
}

export function walk(dt: number): void {
    hero.safe = Math.max(0, hero.safe - dt);
    hero.moving = false;
    if (hero.knock > 0) {
        hero.knock -= dt;
        go(hero.knockX * dt, hero.knockZ * dt);
    } else if (ask.x || ask.y) {
        const push = Math.min(1, Math.hypot(ask.x, ask.y));
        // Up on the screen is away from the camera
        hero.yaw = view.yaw + Math.atan2(-ask.x, -ask.y);
        const step = SPEED * push * dt;
        go(-Math.sin(hero.yaw) * step, -Math.cos(hero.yaw) * step);
        hero.moving = true;
        const was = Math.floor(hero.walked);
        hero.walked += step * 1.15;
        if (Math.floor(hero.walked) !== was && !hero.fall) play('step', 3);
        // The camera turns along with a walk to the side
        view.yaw -= ask.x * 0.9 * dt;
    }
    const floor = footing();
    if (hero.fall === 0 && hero.y - floor < STEP) {
        // Up and down a step, with a little time for it
        hero.y += (floor - hero.y) * (1 - Math.exp(-dt * 18));
        return;
    }
    hero.fall += GRAVITY * dt;
    hero.y -= hero.fall * dt;
    if (hero.y <= floor) {
        hero.y = floor;
        if (hero.fall > 5) play('step', 3);
        hero.fall = 0;
    }
}

export function drawHero(): void {
    if (hero.safe > 0 && hero.safe % 0.2 < 0.1) return;
    // Nearer than this they would fill the screen
    if (view.far < 1.3) return;
    // Which side of them the camera sees
    const turned = math.pingpong(Math.abs(hero.yaw - view.yaw), Math.PI);
    const left = Math.sin(hero.yaw - view.yaw) > 0;
    const first = turned < 0.8 ? BACK : turned > 2.35 ? FRONT : SIDE;
    const pose = hero.moving ? GAIT[Math.floor(hero.walked * 2) % 4] : 0;
    scene.spr(first + pose, hero.x, hero.y, hero.z, 1, 2, first === SIDE && left);
}
