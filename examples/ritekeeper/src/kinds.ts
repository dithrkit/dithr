// The kinds of monsters: what each looks like, and what it can do.

import { BRUTE, ELDER, FLYER, HURLER, WALKER, type Frames } from './sheet';

/** The blow of a large monster on the ground. */
export interface Slam {
    /** It bends, raises its arms, brings them down and gets up: 4 frames, timed in crowd.ts. */
    frames: Frames;
    /** Half the width of what it hits. */
    radius: number;
    damage: number;
}

/** The charge of an elder: it stands and shows its lane, and then runs along it. */
export interface Charge {
    /** How far from the keeper it begins one, at least and at most. */
    from: number;
    to: number;
    /** How far it runs, and how many pixels a second. */
    long: number;
    speed: number;
    /** What it costs the keeper for each minute of the run: the later elders hit harder. */
    damage: number;
}

export interface Kind {
    walk: Frames;
    death: Frames;
    health: number;
    /** What a touch costs the keeper. */
    damage: number;
    /** Pixels a second. */
    speed: number;
    /** How far apart two of them stand. */
    size: number;
    /** How high its head is over the ground, for what is shown over it. */
    high: number;
    /** What it leaves in orbs. */
    worth: number;
    /** How far it is thrown back, as a share of what others are. */
    light: number;
    /** Whether it flies over stones and over the others. */
    flies: boolean;
    /** Whether it leaves a chest, and shows its health. */
    elder: boolean;
    /** Whether it is the boss: boss.ts moves and draws it. */
    boss?: boolean;
    /** One that throws from afar has this animation for it: it swings, and lets go. */
    throws?: Frames;
    /** One that slams the ground when the keeper is near. */
    slams?: Slam;
    /** One that charges when the keeper is further away. */
    charges?: Charge;
}

export const WALKERS: Kind = {
    walk: { first: WALKER, count: 4, time: 0.15 },
    death: { first: WALKER + 4, count: 4, time: 0.11 },
    health: 10,
    damage: 5,
    speed: 28,
    size: 12,
    high: 20,
    worth: 1,
    light: 1,
    flies: false,
    elder: false,
};

/** Weak and fast. They come in flocks. */
export const FLYERS: Kind = {
    walk: { first: FLYER, count: 4, time: 0.09 },
    death: { first: FLYER + 4, count: 3, time: 0.1 },
    health: 6,
    damage: 4,
    speed: 48,
    size: 11,
    high: 16,
    worth: 1,
    light: 1.3,
    flies: true,
    elder: false,
};

/** Weak, but it stays away and throws: see bombs.ts. */
export const HURLERS: Kind = {
    walk: { first: HURLER, count: 4, time: 0.17 },
    death: { first: HURLER + 6, count: 4, time: 0.11 },
    throws: { first: HURLER + 4, count: 2, time: 0.45 },
    health: 6,
    damage: 3,
    speed: 30,
    size: 12,
    high: 20,
    worth: 3,
    light: 1,
    flies: false,
    elder: false,
};

/** Slow and hard to kill. */
export const BRUTES: Kind = {
    walk: { first: BRUTE, count: 4, time: 0.19, wide: 2 },
    death: { first: BRUTE + 16, count: 5, time: 0.13, wide: 2 },
    slams: {
        frames: { first: BRUTE + 8, count: 4, time: 0, wide: 2 },
        radius: 25,
        damage: 15,
    },
    health: 60,
    damage: 5,
    speed: 20,
    size: 24,
    high: 34,
    worth: 6,
    light: 0.25,
    flies: false,
    elder: false,
};

/** A brute older than the others. It charges. Only a few come in a night, and each leaves a chest. */
export const ELDERS: Kind = {
    walk: { first: ELDER, count: 4, time: 0.19, wide: 2 },
    death: { first: ELDER + 16, count: 5, time: 0.13, wide: 2 },
    slams: {
        frames: { first: ELDER + 8, count: 4, time: 0, wide: 2 },
        radius: 33,
        damage: 20,
    },
    charges: { from: 55, to: 150, long: 160, speed: 240, damage: 2.8 },
    health: 240,
    damage: 5,
    speed: 24,
    size: 26,
    high: 34,
    worth: 10,
    light: 0.1,
    flies: false,
    elder: true,
};

/** The shade of the stag. Its frames are not among the numbered sprites, so none are named here. */
const NONE: Frames = { first: 0, count: 1, time: 1 };
export const BOSS: Kind = {
    walk: NONE,
    death: NONE,
    boss: true,
    health: 10000,
    damage: 0,
    speed: 0,
    size: 44,
    high: 66,
    worth: 0,
    light: 0.01,
    // It goes through stones, and those that walk make way for it
    flies: false,
    elder: false,
};
