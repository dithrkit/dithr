// The night watch: French bulldogs on their rounds, one asleep, one who has the front door key and
// looks after the street, the inspector with the other key, and Rory, the wheaten terrier: a guard,
// but Ruby's and Mavee's cousin
import { C } from './atlas';
import { floats, loaves, night, ruby, say, type Loaf } from './state';
import { play } from './sound';
import { CAR, clear, doors, FRONT, opaque, ROOMS, solid, way } from './world';

type Doing =
    'round' | 'look' | 'check' | 'search' | 'chase' | 'eat' | 'sleep' | 'sniff' | 'dizzy' | 'help';
export interface Guard {
    x: number;
    y: number;
    a: number;
    want: number;
    dir: 'down' | 'up' | 'side';
    flip: boolean;
    step: number;
    boss: boolean;
    rory: boolean;
    street: boolean;
    busy: number; // seconds until Rory can bump into someone again
    then: [number, number] | null; // where the street guard goes once he is through the front door
    cross: number; // how long the front door still takes him
    doing: Doing;
    t: number;
    stop: number;
    round: [number, number][];
    path: [number, number][] | null;
    again: number;
    stuck: number;
    know: number; // 0 to 1: how sure he is that he sees her
    sees: boolean;
    lost: number;
    at: [number, number];
    tries: number;
    loaf: Loaf | null;
    mark: string;
    markT: number;
    robbed: number;
    talk: string;
    talkT: number;
    reach: number[]; // how far he sees along each ray, for the cone
}
export const guards: Guard[] = [];
const VISIT: [number, number] = [18, 50]; // where the street guard stands to sniff at the car
const WALK = 34,
    HURRY = 54,
    CHASE = 88;
export const RAYS = 23;
export const wide = (g: Guard) => (g.boss ? 0.42 : 0.52);
export const far = (g: Guard) => (g.boss ? 128 : g.doing === 'sniff' ? 60 : g.street ? 96 : 108);

export function post(): void {
    guards.length = 0;
    const add = (round: [number, number][], extra: Partial<Guard> = {}) => {
        if (!extra.rory && !extra.street) {
            // No two nights alike: he starts anywhere on his round, and may walk it the other way
            for (let i = math.rndInt(round.length); i > 0; i--) round.push(round.shift()!);
            if (math.rnd(1) < 0.5) round.reverse();
        }
        const [x, y] = [round[0][0] * 16 + 8, round[0][1] * 16 + 11];
        guards.push({
            x,
            y,
            a: 0,
            want: 0,
            dir: 'down',
            flip: false,
            step: 0,
            boss: false,
            rory: false,
            street: false,
            busy: 0,
            then: null,
            cross: 0,
            doing: 'round',
            t: 0,
            stop: 1,
            round,
            path: null,
            again: 0,
            stuck: 0,
            know: 0,
            sees: false,
            lost: 0,
            at: [x, y],
            tries: 0,
            loaf: null,
            mark: '',
            markT: 0,
            robbed: 0,
            talk: '',
            talkT: 0,
            reach: new Array(RAYS).fill(0),
            ...extra,
        });
    };
    add([
        [17, 18],
        [18, 27],
        [4, 26],
        [4, 19],
        [11, 10],
        [11, 19],
    ]);
    add([
        [42, 42],
        [22, 42],
        [20, 36],
        [40, 36],
    ]);
    add([
        [46, 7],
        [28, 10],
        [27, 6],
        [45, 10],
    ]);
    add([
        [70, 26],
        [57, 26],
        [49, 23],
        [57, 20],
        [71, 21],
    ]);
    add([
        [72, 11],
        [56, 7],
        [65, 10],
        [69, 33],
        [65, 40],
        [74, 40],
        [65, 27],
    ]);
    add([[58, 37]], { doing: 'sleep', a: Math.PI / 2, want: Math.PI / 2 });
    add(
        [
            [49, 33],
            [49, 8],
            [38, 12],
            [25, 9],
            [25, 31],
            [24, 39],
            [37, 40],
            [49, 39],
        ],
        { boss: true },
    );
    add([[31, 41], [40, 41], [46, 49], VISIT, [24, 42]], { street: true });
    add(
        [
            [25, 31],
            [17, 22],
            [25, 15],
            [36, 11],
            [49, 15],
            [49, 31],
            [40, 41],
            [31, 39],
        ],
        { rory: true },
    );
}
const angle = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
function mark(g: Guard, m: string): void {
    g.mark = m;
    g.markT = 1.1;
}
function chat(g: Guard, text: string): void {
    g.talk = text;
    g.talkT = 1.8;
}
function go(g: Guard, x: number, y: number): boolean {
    g.stuck = 0;
    g.then = null;
    const out = street(g.y);
    if (g.street && !doors[2].open && out !== street(y)) {
        g.then = [x, y];
        g.path = way(g.x, g.y, FRONT.x, out ? FRONT.outside : FRONT.inside);
    } else g.path = way(g.x, g.y, x, y);
    return g.path !== null;
}
const street = (y: number) => y > 47 * 16;
/** The end of a path: there, or at the front door with the key */
function there(g: Guard): boolean {
    if (!g.then) return true;
    g.cross = 0.8;
    g.want = street(g.y) ? -Math.PI / 2 : Math.PI / 2;
    if (Math.hypot(g.x - ruby.x, g.y - ruby.y) < 300) play('door');
    return false;
}
/** Walk along the path. True once he is there, or cannot go on */
function walk(g: Guard, speed: number, dt: number): boolean {
    if (g.cross > 0) {
        if ((g.cross -= dt) <= 0 && g.then) {
            const [x, y] = g.then;
            g.y = street(g.y) ? FRONT.inside : FRONT.outside;
            g.x = FRONT.x;
            go(g, x, y);
        }
        return false;
    }
    if (!g.path) return true;
    if (g.path.length === 0) return there(g);
    const [tx, ty] = g.path[0];
    const dx = tx - g.x,
        dy = ty - g.y,
        d = Math.hypot(dx, dy);
    if (d < 3) {
        g.path.shift();
        return g.path.length === 0 && there(g);
    }
    g.want = Math.atan2(dy, dx);
    // He turns first, then walks
    const off = Math.abs(angle(g.want - g.a));
    const v = speed * (off > 1.2 && g.doing !== 'chase' && g.doing !== 'help' ? 0.15 : 1) * dt;
    const nx = g.x + (dx / d) * Math.min(v, d),
        ny = g.y + (dy / d) * Math.min(v, d);
    if (solid(nx, ny) && !solid(g.x, g.y)) {
        if ((g.stuck += dt) > 0.4) g.path = null;
        return g.path === null;
    }
    g.x = nx;
    g.y = ny;
    g.step += v / 9;
    return false;
}
/** A sound: whoever is near enough comes to look */
export function noise(x: number, y: number, r: number): void {
    for (const g of guards) {
        if (g.rory || g.doing === 'dizzy') continue;
        const d = Math.hypot(g.x - x, g.y - y);
        if (d > (clear(g.x, g.y - 6, x, y - 6) ? r : r * 0.62)) continue;
        if (g.doing === 'chase' || g.doing === 'eat') continue;
        if (g.doing === 'sleep' && d > r * 0.8) continue;
        if (g.doing !== 'check') {
            mark(g, '?');
            if (Math.abs(g.x - ruby.x) < 260) play('huh', 3);
        }
        check(g, x, y);
    }
}
export function check(g: Guard, x: number, y: number): void {
    g.doing = 'check';
    g.at = [x, y];
    g.t = 0.35;
    g.tries = 0;
    g.loaf = null;
    go(g, x, y);
}
/** The alarm: whoever is in this part of the building runs to a place */
export function alarm(x: number, y: number): void {
    night.alarm = 12;
    for (const g of guards)
        if (
            !g.rory &&
            g.doing !== 'chase' &&
            g.doing !== 'dizzy' &&
            Math.hypot(g.x - x, g.y - y) < 340
        ) {
            check(g, x + math.rndRange(-30, 30), y + math.rndRange(-10, 30));
            mark(g, '!');
        }
}
function hunt(g: Guard): void {
    if (g.doing === 'chase') return;
    g.doing = 'chase';
    g.lost = 0;
    g.again = 0;
    g.loaf = null;
    mark(g, '!');
    play('hey', 3);
    night.seen++;
    chat(g, g.boss ? 'It is her!' : ['Halt!', 'Hey! You!', 'Stop, thief!'][math.rndInt(3)]);
    for (const o of guards)
        if (
            o !== g &&
            !o.rory &&
            o.doing !== 'dizzy' &&
            o.doing !== 'chase' &&
            o.doing !== 'eat' &&
            Math.hypot(o.x - g.x, o.y - g.y) < 150
        ) {
            check(o, ruby.x, ruby.y);
            mark(o, '?');
        }
}
function look(g: Guard, dt: number): void {
    const tx = ruby.x,
        ty = ruby.y - 6,
        dx = tx - g.x,
        dy = ty - (g.y - 6),
        d = Math.hypot(dx, dy);
    let sees = false;
    const hidden = ruby.pose !== null && ruby.pose.t > 0.35 && !ruby.pose.seen;
    if (
        g.doing !== 'sleep' &&
        g.doing !== 'eat' &&
        g.doing !== 'dizzy' &&
        !hidden &&
        !ruby.inCar &&
        ruby.hop === null
    ) {
        const off = Math.abs(angle(Math.atan2(dy, dx) - g.a));
        const chasing = g.doing === 'chase';
        sees =
            d < (chasing ? 190 : far(g)) &&
            off < (chasing ? 1.5 : wide(g)) &&
            clear(g.x, g.y - 6, tx, ty);
        if (d < 11) sees = true;
    }
    g.sees = sees;
    if (sees) g.know = Math.min(1, g.know + dt * (d < 46 ? 4 : d < 80 ? 1.7 : 1.05));
    else g.know = Math.max(0, g.know - dt * 0.45);
    if (g.know >= 1 && sees) hunt(g);
    else if (sees && g.know > 0.4 && (g.doing === 'round' || g.doing === 'look')) {
        mark(g, '?');
        g.doing = 'check';
        g.at = [ruby.x, ruby.y];
        g.t = 0.7;
        g.tries = 0;
        go(g, ruby.x, ruby.y);
        g.want = Math.atan2(dy, dx);
    }
}
function smell(g: Guard): void {
    if (g.boss || g.doing === 'dizzy' || g.doing === 'sleep' || g.doing === 'eat' || g.loaf) return;
    for (const l of loaves) {
        if (l.fly < 1 || l.eater) continue;
        const d = Math.hypot(l.x - g.x, l.y - g.y);
        if (
            d > (g.doing === 'chase' ? 74 : 120) ||
            !clear(g.x, g.y - 6, l.x, l.y - 4) ||
            !go(g, l.x, l.y)
        )
            continue;
        l.eater = g;
        g.loaf = l;
        g.doing = 'check';
        g.at = [l.x, l.y];
        g.t = 0.3;
        g.know = 0;
        mark(g, '<3');
        chat(g, ['Is that... fresh?', 'Mmm! Baguette!', 'Still warm!'][math.rndInt(3)]);
        play('sniff', 3);
        return;
    }
}
/**
 * Cousin Rory: he looks the other way, and gets in the way of whoever chases her. True while he does
 * more than his round
 */
function cover(g: Guard, dt: number): boolean {
    g.busy -= dt;
    const foe =
        g.busy > 0 || ruby.inCar
            ? undefined
            : guards.find(
                  (o) =>
                      o.doing === 'chase' &&
                      Math.hypot(o.x - g.x, o.y - g.y) < 140 &&
                      clear(g.x, g.y - 6, o.x, o.y - 6),
              );
    if (foe) {
        const d = Math.hypot(foe.x - g.x, foe.y - g.y);
        if (g.doing !== 'help') {
            g.doing = 'help';
            g.again = 0;
            chat(g, 'I have her! I have her!');
        }
        if ((g.again -= dt) <= 0) {
            g.again = 0.2;
            go(g, foe.x, foe.y);
        }
        if (d < 40) g.path = [[foe.x, foe.y]];
        walk(g, CHASE + 14, dt);
        if (d < 16) {
            foe.doing = 'dizzy';
            foe.t = 3;
            foe.path = null;
            foe.know = 0;
            foe.sees = false;
            foe.talkT = 0;
            foe.markT = 0;
            g.busy = 15;
            g.doing = 'look';
            g.t = 2;
            g.path = null;
            g.want = Math.atan2(foe.y - g.y, foe.x - g.x);
            chat(g, foe.boss ? 'So sorry, Inspector!' : 'Oh! So sorry, sir!');
            floats.push({ x: (g.x + foe.x) / 2, y: g.y - 58, t: 1.2, text: 'BONK!', c: C.gold[4] });
            play('caught', 3);
            night.helped++;
        }
        return true;
    }
    if (g.doing === 'help') {
        g.doing = 'round';
        g.path = null;
    }
    // There she is. What a fine ceiling
    const dx = ruby.x - g.x,
        dy = ruby.y - g.y,
        d = Math.hypot(dx, dy);
    if (
        g.doing === 'round' &&
        g.talkT < -5 &&
        d < 96 &&
        !ruby.pose &&
        !ruby.inCar &&
        Math.abs(angle(Math.atan2(dy, dx) - g.a)) < 0.9 &&
        clear(g.x, g.y - 6, ruby.x, ruby.y - 6)
    ) {
        g.doing = 'look';
        g.t = 2.6;
        g.markT = 0;
        g.want = Math.atan2(-dy, -dx);
        const heard = guards.some(
            (o) => !o.rory && o.doing !== 'sleep' && Math.hypot(o.x - g.x, o.y - g.y) < 150,
        );
        chat(
            g,
            (heard
                ? ['What a fine ceiling.', 'Nobody here, sir!', 'Hm. Dusty.']
                : ['I see nothing, cuz.', 'Nice bow, cuz.', 'Who said that? Nobody.'])[
                math.rndInt(3)
            ],
        );
    }
    return false;
}
/**
 * Rory raises a false alarm: whoever is near and not on her heels runs to a room far from her, and
 * never to her way out. Returns its name
 */
export function favour(): string {
    let room = ROOMS[0],
        most = 0;
    for (const r of ROOMS) {
        if (!r.name || ['Guards', 'The Ruby Room', 'Cloakroom'].includes(r.name)) continue;
        const d = Math.hypot((r.x0 + r.x1 + 1) * 8 - ruby.x, (r.y0 + r.y1 + 1) * 8 - ruby.y);
        if (d < 640 && d > most) {
            most = d;
            room = r;
        }
    }
    const x = (room.x0 + room.x1 + 1) * 8,
        y = (room.y0 + room.y1 + 1) * 8;
    for (const g of guards) {
        if (g.rory) {
            g.doing = 'look';
            g.t = 2.4;
            g.path = null;
            chat(g, `Thief! ${room.name}!`);
            mark(g, '!');
            continue;
        }
        if (
            g.doing === 'sleep' ||
            g.doing === 'eat' ||
            g.doing === 'dizzy' ||
            (g.doing === 'chase' && g.sees) ||
            street(g.y) ||
            g.cross > 0 ||
            Math.hypot(g.x - ruby.x, g.y - ruby.y) > 440
        )
            continue;
        check(g, x + math.rndRange(-40, 40), y + math.rndRange(-20, 20));
        g.know = 0;
        mark(g, '!');
    }
    play('hey', 3);
    return room.name;
}
export function updateGuards(dt: number): void {
    for (const g of guards) {
        if (g.street && !night.started) continue; // he has a coffee until she is in
        g.markT -= dt;
        g.talkT -= dt;
        if (!g.rory) {
            look(g, dt);
            smell(g);
        }
        const fast = night.alarm > 0 ? 1.35 : 1;
        if (g.rory && cover(g, dt)) {
            /* he is busy being family */
        } else if (g.doing === 'dizzy') {
            g.t -= dt;
            g.know = 0;
            if (g.t <= 0) {
                g.doing = 'search';
                g.tries = 1;
                g.t = 1.4;
                g.path = null;
                mark(g, '?');
                chat(g, g.boss ? 'Rory! Again!' : 'Watch it, Rory!');
            }
        } else if (g.doing === 'round') {
            if (!g.path) go(g, g.round[0][0] * 16 + 8, g.round[0][1] * 16 + 11);
            // He wonders about the new statue
            const p = ruby.pose;
            if (
                p &&
                !g.rory &&
                !p.seen &&
                p.t > 0.5 &&
                g.markT < -6 &&
                Math.hypot(g.x - p.x, g.y - p.y) < 54 &&
                clear(g.x, g.y - 6, p.x, p.y - 4)
            ) {
                g.doing = 'look';
                g.t = 2;
                g.want = Math.atan2(p.y - g.y, p.x - g.x);
                mark(g, '?');
                chat(
                    g,
                    g.boss
                        ? 'Exquisite. Greek?'
                        : ['Is that one new?', 'Nice bow.', 'Art. Hmpf.'][math.rndInt(3)],
                );
            } else if (walk(g, WALK * fast * (g.boss ? 1.08 : 1), dt)) {
                g.round.push(g.round.shift()!);
                g.path = null;
                g.doing = 'look';
                g.t = 0.9 + math.rnd(1.6);
                if (g.street && g.round[g.round.length - 1] === VISIT) {
                    g.doing = 'sniff';
                    g.t = 6;
                    chat(g, 'Whose car is this?');
                    play('sniff', 3);
                }
            }
        } else if (g.doing === 'sniff') {
            // Nose to the car. A corgi who keeps his head up is found out
            g.t -= dt;
            g.step += dt * 4;
            g.want = Math.PI;
            if (Math.floor(g.t / 1.5) !== Math.floor((g.t + dt) / 1.5)) play('sniff', 3);
            if (!night.duck && (night.scent += dt / 4.4) >= 1) {
                night.nabbed = true;
                mark(g, '!');
            }
            if (g.t <= 0) {
                g.doing = 'round';
                chat(g, night.duck ? 'Hm. Nobody in it.' : 'Hm.');
            }
        } else if (g.doing === 'look') {
            g.t -= dt;
            if (g.markT < -0.5) g.want = g.want + Math.sin(night.t * 1.6 + g.x) * dt * 1.1;
            if (g.t <= 0) g.doing = 'round';
        } else if (g.doing === 'check') {
            g.t -= dt;
            if (g.sees) g.at = [ruby.x, ruby.y];
            if (g.t <= 0 && walk(g, HURRY * fast, dt)) {
                if (g.loaf) {
                    g.doing = 'eat';
                    g.t = 5.5;
                } else {
                    g.doing = 'search';
                    g.t = 1.6;
                    g.tries++;
                }
            }
        } else if (g.doing === 'search') {
            g.t -= dt;
            g.want += Math.sin(night.t * 2.4) * dt * 2.4;
            if (g.t <= 0) {
                if (g.tries >= 3) {
                    g.doing = 'round';
                    g.path = null;
                    g.know = 0;
                    chat(g, ['Must be the wind.', 'Hm. Mice.', 'I need a coffee.'][math.rndInt(3)]);
                } else {
                    g.doing = 'check';
                    g.path = null;
                    for (let i = 0; i < 6 && !g.path; i++) {
                        const x = g.at[0] + math.rndRange(-80, 80),
                            y = g.at[1] + math.rndRange(-60, 60);
                        if (!solid(x, y) && clear(g.x, g.y - 6, x, y)) go(g, x, y);
                    }
                }
            }
        } else if (g.doing === 'chase') {
            if (g.sees) {
                g.lost = 0;
                g.at = [ruby.x, ruby.y];
            } else g.lost += dt;
            if (g.lost > 0 && g.lost < 0.6 && !ruby.pose) g.at = [ruby.x, ruby.y];
            // Whoever saw her climb up is not fooled
            if (
                ruby.pose &&
                !ruby.pose.seen &&
                g.lost < 0.6 &&
                Math.hypot(g.x - ruby.pose.bx, g.y - ruby.pose.by) < 170
            )
                ruby.pose.seen = true;
            g.again -= dt;
            if (g.again <= 0) {
                g.again = 0.3;
                go(g, g.at[0], g.at[1]);
            }
            const near = Math.hypot(g.x - ruby.x, g.y - ruby.y);
            if (g.sees && near < 40) {
                g.path = [[ruby.x, ruby.y]];
                g.then = null;
            }
            const there = walk(g, g.boss ? CHASE - 12 : g.street ? CHASE - 4 : CHASE, dt);
            if (g.lost > (g.street ? 3.4 : 2.1) || (there && g.lost > 0.8)) {
                g.doing = 'search';
                g.tries = 0;
                g.t = 1.4;
                g.know = 0.3;
                mark(g, '?');
            }
        } else if (g.doing === 'eat') {
            g.t -= dt;
            g.step += dt * 5;
            g.want = Math.PI / 2;
            if (math.rnd(1) < dt * 3)
                floats.push({
                    x: g.x + math.rndRange(-10, 10),
                    y: g.y - 24,
                    t: 0.8,
                    text: 'nom',
                    c: C.gold[4],
                });
            if (g.t <= 0) {
                if (g.loaf) loaves.splice(loaves.indexOf(g.loaf), 1);
                g.loaf = null;
                g.doing = 'round';
                g.path = null;
                chat(g, 'Magnifique.');
            }
        }
        if (g.robbed > 0 && (g.robbed -= dt) <= 0) {
            mark(g, '!');
            chat(g, 'My key!?');
            g.doing = 'look';
            g.t = 2.5;
            say('Ruby', 'He has noticed. How long he took!');
        }
        const turn = angle(g.want - g.a),
            most = (g.doing === 'chase' ? 9 : 4) * dt;
        g.a += Math.max(-most, Math.min(most, turn));
        const c = Math.cos(g.a),
            s = Math.sin(g.a);
        if (Math.abs(c) > Math.abs(s) * 0.9) {
            g.dir = 'side';
            g.flip = c < 0;
        } else g.dir = s < 0 ? 'up' : 'down';
        // The cone, only where it may be on screen
        if (Math.abs(g.x - ruby.x) < 480 && Math.abs(g.y - ruby.y) < 330)
            for (let i = 0; i < RAYS; i++) {
                const a = g.a + wide(g) * ((2 * i) / (RAYS - 1) - 1),
                    dx = Math.cos(a),
                    dy = Math.sin(a),
                    end = far(g);
                let d = 6;
                while (d < end && !opaque(g.x + dx * d, g.y - 6 + dy * d)) d += 6;
                g.reach[i] = Math.min(d, end);
            }
    }
}
/** The street guard is at the car, or on the pavement on the way to it */
export function visiting(): boolean {
    const g = guards.find((q) => q.street);
    return (
        !!g &&
        night.started &&
        (g.doing === 'sniff' ||
            (g.doing === 'round' &&
                g.round[0] === VISIT &&
                street(g.y) &&
                Math.abs(g.x - CAR.x) < 260))
    );
}
export const hunted = () => guards.some((g) => g.doing === 'chase');
