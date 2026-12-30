// What the whole game shares: Ruby, the night, and what everyone knows of it
export const NIGHT = 180; // seconds Mavee waits
export type Screen = 'title' | 'talk' | 'play' | 'drive' | 'caught' | 'end';
export type Ending = '' | 'away' | 'left' | 'caught' | 'mavee';
export const ruby = {
    x: 0,
    y: 0,
    dir: 'down' as 'down' | 'up' | 'side',
    flip: false,
    ax: 0,
    ay: 1,
    step: 0,
    running: false,
    moving: false,
    pose: null as null | { x: number; y: number; t: number; bx: number; by: number; seen: boolean },
    hop: null as null | {
        t: number;
        from: [number, number];
        to: [number, number];
        long: number;
        after?: () => void;
    },
    inCar: false,
};
/** What each night starts with */
export const dusk = () => ({
    ending: '' as Ending,
    left: NIGHT,
    inside: false,
    started: false, // the clock runs from her first step inside
    bag: [] as string[], // the ids of the gems she has
    bread: 3,
    key: false,
    lasersOff: false,
    windowOpen: false,
    alarm: 0,
    seen: 0, // how often a chase began, baguettes thrown and poses struck, for the newspaper
    thrown: 0,
    posed: 0,
    say: '', // the line at the bottom, whose it is, and the seconds it stays
    who: '',
    sayT: 0,
    room: '',
    roomT: 0,
    plan: false,
    pause: false,
    hold: 0, // 0 to 1: how far she is with what she does
    shake: 0,
    drive: 0, // seconds since the night ended
    line: 0, // of the talk, and how many of its letters show
    chars: 0,
    visit: false, // a guard is at the car, or on his way
    duck: false, // Mavee hides
    scent: 0, // 0 to 1: how sure the guard is of a corgi
    nabbed: false,
    favours: 2, // how often Rory can still help without losing his job
    helped: 0,
    cover: 0, // seconds until he covers for the Queen Corgi's Ruby
});
export const night = {
    screen: 'title' as Screen,
    t: 0, // seconds since the game began, for all that moves
    ...dusk(),
};

export interface Loaf {
    x: number;
    y: number;
    t: number;
    fly: number;
    from: [number, number];
    to: [number, number];
    eater: object | null;
}
export const loaves: Loaf[] = [];
export interface Puff {
    x: number;
    y: number;
    vx: number;
    vy: number;
    t: number;
    c: number;
}
export const puffs: Puff[] = [];
export interface Ring {
    x: number;
    y: number;
    r: number;
    t: number;
}
export const rings: Ring[] = [];
export const floats: { x: number; y: number; t: number; text: string; c: number }[] = [];
export function say(who: string, text: string, secs = 3.4): void {
    night.who = who;
    night.say = text;
    night.sayT = secs;
}
export function sparkle(x: number, y: number, c: number[], n = 14): void {
    for (let i = 0; i < n; i++) {
        const a = math.rnd(6.28),
            v = 14 + math.rnd(46);
        puffs.push({
            x,
            y,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v - 18,
            t: 0.5 + math.rnd(0.5),
            c: c[math.rndInt(c.length)],
        });
    }
}
/** What the keys, the pad or the thumbs ask for in this frame */
export const ask = {
    x: 0,
    y: 0,
    run: false,
    act: false,
    actp: false,
    breadp: false,
    planp: false,
    duckp: false,
    gop: false,
    pausep: false,
};
