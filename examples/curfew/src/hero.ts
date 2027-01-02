// The traveler: walks, climbs steps, falls off ledges and is stopped by what is solid
import { ask } from './ask';
import { play } from './sound';
import { view } from './view';

const SPEED = 3.3;
const WIDE = 0.5;
const TALL = 1.4;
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
    /** Where they are drawn: a little behind `y`, so that steps look like a climb. */
    shown: 0,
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

export function place(): void {
    const start = scene.object('start');
    hero.x = start?.x ?? 0;
    hero.y = start?.y ?? 0;
    hero.z = start?.z ?? 0;
    hero.yaw = view.yaw = 0.25;
    view.pitch = -0.36;
    hero.shown = hero.y;
    hero.hearts = 3;
    hero.fall = hero.safe = hero.knock = 0;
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
    let dx = 0;
    let dz = 0;
    if (hero.knock > 0) {
        hero.knock -= dt;
        dx = hero.knockX * dt;
        dz = hero.knockZ * dt;
    } else if (ask.x || ask.y) {
        const push = Math.min(1, Math.hypot(ask.x, ask.y));
        // Up on the screen is away from the camera
        hero.yaw = view.yaw + Math.atan2(-ask.x, -ask.y);
        const step = SPEED * push * dt;
        dx = -Math.sin(hero.yaw) * step;
        dz = -Math.cos(hero.yaw) * step;
        hero.moving = true;
        const was = Math.floor(hero.walked);
        hero.walked += step * 1.15;
        if (Math.floor(hero.walked) !== was && hero.fall < 1) play('step', 3);
        // The camera turns along with a walk to the side
        view.yaw -= ask.x * 0.9 * dt;
    }
    hero.fall += GRAVITY * dt;
    // What has flag 0 is in the way. They take steps of half a block
    const to = scene.walk(hero.x, hero.y, hero.z, WIDE, TALL, dx, -hero.fall * dt, dz);
    hero.x = to.x;
    hero.y = to.y;
    hero.z = to.z;
    if (to.ground) {
        if (hero.fall > 5) play('step', 3);
        hero.fall = 0;
        hero.shown += (hero.y - hero.shown) * (1 - Math.exp(-dt * 18));
    } else hero.shown = hero.y;
    scene.setObject('lantern', { x: hero.x, y: hero.shown, z: hero.z });
}

export function drawHero(): void {
    if (hero.safe > 0 && hero.safe % 0.2 < 0.1) return;
    // Nearer than this they would fill the screen
    if (view.far < 1.3) return;
    scene.shadow(hero.x, hero.y, hero.z, 0.4);
    // Which side of them the camera sees
    const turned = math.pingpong(Math.abs(hero.yaw - view.yaw), Math.PI);
    const left = Math.sin(hero.yaw - view.yaw) > 0;
    const first = turned < 0.8 ? BACK : turned > 2.35 ? FRONT : SIDE;
    const pose = hero.moving ? GAIT[Math.floor(hero.walked * 2) % 4] : 0;
    scene.spr(first + pose, hero.x, hero.shown, hero.z, 1, 2, first === SIDE && left);
}
