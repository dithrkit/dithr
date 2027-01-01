// Ruby's night: how she moves, what she can do where, and how it ends
import { C } from './atlas';
import { alarm, favour, guards, hunted, noise, post, visiting } from './guards';
import {
    ask,
    dusk,
    floats,
    loaves,
    night,
    puffs,
    rings,
    ruby,
    say,
    sparkle,
    type Ending,
} from './state';
import * as sound from './sound';
import {
    blocked,
    build,
    CAR,
    clear,
    doors,
    gems,
    laserNow,
    lasers,
    LEVER,
    plinths,
    roomAt,
    setDoor,
    solid,
    WINDOW,
    type Thing,
} from './world';

const WALK = 64,
    RUN = 116;
let stride = 0;
export function reset(): void {
    build();
    post();
    stride = 0;
    loaves.length = puffs.length = rings.length = floats.length = 0;
    Object.assign(ruby, {
        x: CAR.x - 58,
        y: 48 * 16 + 34,
        dir: 'down',
        flip: false,
        ax: 0,
        ay: 1,
        step: 0,
        running: false,
        moving: false,
        pose: null,
        hop: null,
        inCar: false,
    });
    Object.assign(night, dusk());
}
export interface Deed {
    x: number;
    y: number;
    label: string;
    secs: number;
    loud?: number;
    tick?: 'cut';
    run: () => void;
}
const near = (x: number, y: number, r: number) => Math.hypot(ruby.x - x, ruby.y - y) < r;
function hop(x: number, y: number, long: number, after?: () => void): void {
    ruby.hop = { t: 0, from: [ruby.x, ruby.y], to: [x, y], long, after };
}
const LINES: Record<string, string> = {
    sapph: "A tear of the night. Don't cry, you're coming with me.",
    topaz: 'Sweet as honey. Overdue, like all the books here.',
    ameth: 'Violet goes so well with pink.',
    diam: 'Moonlight, in a box. How careless of them.',
    emer: 'The cat was watching. The cat will say nothing.',
    ruby: 'At last, my namesake. Now quick: where is a free plinth?',
};
/** What she can do where she stands */
export function deed(): Deed | null {
    if (ruby.hop || ruby.pose) return null;
    // The inspector's belt, from behind
    for (const g of guards)
        if (g.boss && !night.key && g.doing !== 'chase' && !g.sees && near(g.x, g.y, 30)) {
            const back = Math.cos(g.a) * (ruby.x - g.x) + Math.sin(g.a) * (ruby.y - g.y);
            if (back < 2)
                return {
                    x: g.x,
                    y: g.y - 34,
                    label: 'Lift the key',
                    secs: 0.35,
                    run: () => {
                        night.key = true;
                        g.robbed = 14;
                        sound.play('key');
                        sparkle(g.x, g.y - 12, [C.gold[4], C.gold[5]], 8);
                        say('Ruby', 'Pardon me, Inspector. You dropped this.');
                    },
                };
        }
    for (const g of gems)
        if (
            !night.bag.includes(g.id) &&
            Math.hypot(ruby.x - g.thing.x, (ruby.y - g.thing.y + 6) * 1.1) <
                (g.id === 'ruby' ? 40 : 30)
        )
            return {
                x: g.thing.x,
                y: g.thing.y - (g.id === 'ruby' ? 54 : 40),
                label: 'Cut the glass',
                secs: g.id === 'ruby' ? 3.2 : 1.8,
                tick: 'cut',
                run: () => {
                    night.bag.push(g.id);
                    g.thing.k = g.id === 'ruby' ? 'grand_cut' : 'case_cut';
                    const col = {
                        sapph: C.sapph,
                        emer: C.emer,
                        topaz: C.topaz,
                        ameth: C.ameth,
                        diam: C.diam,
                        ruby: C.ruby,
                    }[g.id]!;
                    sparkle(g.thing.x, g.thing.y - 24, col, 22);
                    floats.push({
                        x: g.thing.x,
                        y: g.thing.y - 44,
                        t: 1.8,
                        text: money(g.worth),
                        c: C.gold[4],
                    });
                    sound.play(g.id === 'ruby' ? 'grand' : 'gem');
                    say('Ruby', LINES[g.id]);
                    if (g.id === 'ruby') {
                        alarm(g.thing.x, g.thing.y + 20);
                        night.shake = 0.4;
                        night.cover = 2.5;
                    }
                },
            };
    for (const d of doors)
        if (!d.open) {
            const x = d.cx * 16 + 24,
                y = d.cy * 16;
            const from =
                d.k === 'gate'
                    ? Math.abs(ruby.x - x) < 28 && Math.abs(ruby.y - y - 16) < 34
                    : d.k === 'vault'
                      ? Math.abs(ruby.x - x) < 28 && ruby.y > y && ruby.y < y + 56
                      : Math.abs(ruby.x - x) < 28 && ruby.y < y + 4 && ruby.y > y - 40;
            const label =
                d.k === 'gate'
                    ? 'Unlock the gate'
                    : d.k === 'main'
                      ? 'Unbolt the front door'
                      : 'Slide the bolt';
            const behind =
                d.k === 'vault' && Math.abs(ruby.x - x) < 28 && ruby.y <= y && ruby.y > y - 30;
            if (behind)
                return {
                    x,
                    y: y - 20,
                    label: 'Bolted from the other side',
                    secs: 0,
                    run: () => {},
                };
            if (from && d.k === 'gate' && !night.key)
                return {
                    x,
                    y: y - 14,
                    label: 'Locked. The inspector has the key',
                    secs: 0,
                    run: () => {},
                };
            if (from)
                return {
                    x,
                    y: y - 14,
                    label,
                    secs: d.k === 'gate' ? 0.6 : 1,
                    loud: d.k === 'gate' ? 0 : 70,
                    run: () => {
                        setDoor(d, true);
                        sound.play('door');
                        if (d.k === 'gate') say('Ruby', 'Open sesame. Mind the red lights.');
                    },
                };
        }
    if (!night.lasersOff && near(LEVER.x, LEVER.y + 10, 24))
        return {
            x: LEVER.x,
            y: LEVER.y - 34,
            label: 'Switch off the lasers',
            secs: 0.5,
            run: () => {
                night.lasersOff = true;
                sound.play('tick');
                say('Ruby', "Sleep well, Officer. I'll get the lights.");
            },
        };
    if (Math.abs(ruby.x - WINDOW.x) < 22 && ruby.y > 42 * 16 && ruby.y < 44 * 16 + 2)
        return {
            x: WINDOW.x,
            y: 41 * 16,
            label: 'Climb out',
            secs: 0,
            run: () => {
                sound.play('throw');
                hop(WINDOW.x, WINDOW.outside, 0.6);
            },
        };
    if (Math.abs(ruby.x - WINDOW.x) < 26 && ruby.y > 47 * 16 && ruby.y < 50 * 16)
        return {
            x: WINDOW.x,
            y: 45 * 16 + 4,
            label: 'Climb in',
            secs: 0,
            run: () => {
                sound.play('throw');
                night.windowOpen = true;
                hop(WINDOW.x, WINDOW.inside, 0.7, begin);
            },
        };
    for (const p of plinths)
        if (near(p.x, p.y - 4, 27))
            return { x: p.x, y: p.y - 26, label: 'Pose as a statue', secs: 0, run: () => climb(p) };
    const r = guards.find((g) => g.rory)!;
    if (
        night.started &&
        night.favours > 0 &&
        near(r.x, r.y, 34) &&
        clear(r.x, r.y - 6, ruby.x, ruby.y - 6)
    )
        return {
            x: r.x,
            y: r.y - (r.talkT > 0 || r.markT > 0 ? 58 : 36),
            label: `Ask Rory for help (${night.favours})`,
            secs: 0,
            run: () => {
                night.favours--;
                night.helped++;
                say('Rory', `Off you go, cuz! They are running to the ${favour()}.`, 4);
            },
        };
    return null;
}
export const money = (n: number) =>
    `${String(Math.floor(n / 1000))},${String(n % 1000).padStart(3, '0')} F`;
function climb(p: Thing): void {
    sound.play('pose');
    night.posed++;
    const watched = guards.some((g) => g.sees);
    const [bx, by] = [ruby.x, ruby.y];
    hop(p.x, p.y - 14, 0.22, () => {
        ruby.pose = { x: p.x, y: p.y, t: 0, bx, by, seen: watched };
        ruby.dir = 'down';
        if (night.posed === 1) say('Ruby', 'Chin up. Hold still. Be marble.');
    });
}
function begin(): void {
    if (night.started) return;
    night.started = true;
    say('Mavee', 'The clock is running, cuz. Three minutes!', 4);
}
function finish(e: Ending): void {
    night.ending = e;
    night.drive = 0;
    night.say = '';
    night.plan = false;
    night.screen = e === 'caught' || e === 'mavee' ? 'caught' : 'drive';
    sound.quiet();
    if (e === 'caught' || e === 'mavee') sound.play('caught');
    else if (e === 'left') {
        sound.play('honk');
        sound.play('lost', 3);
    } else sound.play('win');
}
function move(dx: number, dy: number): void {
    if (dx && !blocked(ruby.x + dx, ruby.y)) ruby.x += dx;
    else if (dx)
        for (const s of [-1.2, 1.2])
            if (!dy && !blocked(ruby.x + dx, ruby.y + s * 5) && !blocked(ruby.x, ruby.y + s)) {
                ruby.y += s;
                break;
            }
    if (dy && !blocked(ruby.x, ruby.y + dy)) ruby.y += dy;
    else if (dy)
        for (const s of [-1.2, 1.2])
            if (!dx && !blocked(ruby.x + s * 5, ruby.y + dy) && !blocked(ruby.x + s, ruby.y)) {
                ruby.x += s;
                break;
            }
}
function throwBread(): void {
    if (night.bread <= 0) {
        say('Ruby', 'Out of baguettes. In France! The shame.');
        return;
    }
    night.bread--;
    night.thrown++;
    let d = 8;
    while (d < 92 && !solid(ruby.x + ruby.ax * (d + 6), ruby.y - 2 + ruby.ay * (d + 6))) d += 4;
    loaves.push({
        x: ruby.x,
        y: ruby.y,
        t: 0,
        fly: 0,
        from: [ruby.x, ruby.y],
        to: [ruby.x + ruby.ax * d, ruby.y - 2 + ruby.ay * d],
        eater: null,
    });
    sound.play('throw');
    if (night.thrown === 1) say('Ruby', 'Nobody in France walks past a warm baguette.');
}
const told = { light: false, trick: false, rory: false }; // Mavee's advice, once each
export function updatePlay(dt: number): void {
    const n = night;
    n.sayT -= dt;
    n.roomT -= dt;
    n.shake = Math.max(0, n.shake - dt);
    n.alarm = Math.max(0, n.alarm - dt);
    if (n.alarm > 0 && Math.floor(n.alarm / 1.1) !== Math.floor((n.alarm + dt) / 1.1))
        sound.play('siren', 3);
    if (n.started) {
        const was = n.left;
        n.left -= dt;
        for (const [at, text] of [
            [90, "Half your time is gone. I'm keeping the engine warm."],
            [60, 'One minute, cuz! ONE!'],
            [20, 'Ruby, please! I really will drive!'],
        ] as [number, string][])
            if (was > at && n.left <= at) {
                say('Mavee', text, 4);
                sound.play('honk', 3);
            }
        if (n.left < 10 && Math.floor(was) !== Math.floor(n.left)) sound.play('tick', 3);
        if (n.left <= 0) {
            n.left = 0;
            finish('left');
            return;
        }
    }
    // The great alarm: the whole house runs, and Rory runs ahead of it, the wrong way
    if (n.cover > 0 && (n.cover -= dt) <= 0) {
        n.helped++;
        say('Rory', `I told them you are in the ${favour()}. Go, cuz, go!`, 4);
    }
    // A guard goes to the car: Rory warns them, and Mavee hides when she says so
    const visit = visiting();
    if (visit && !n.visit) {
        n.scent = 0;
        say('Rory', 'Cuz! One of ours is going out to the car!', 3);
        sound.play('honk', 3);
    }
    if (!visit && n.visit) {
        if (n.duck) say('Mavee', 'Gone. I have a cramp in all four legs.');
        n.duck = false;
    }
    n.visit = visit;
    if (visit && !n.duck && ask.duckp) {
        n.duck = true;
        say('Ruby', 'Duck, cuz!', 1.8);
        sound.play('throw', 3);
        rings.push({ x: ruby.x, y: ruby.y, r: 48, t: 0 });
        if (n.inside) noise(ruby.x, ruby.y, 48);
    }
    for (const l of loaves)
        if (l.fly < 1) {
            l.fly = Math.min(1, l.fly + dt / 0.42);
            l.x = l.from[0] + (l.to[0] - l.from[0]) * l.fly;
            l.y = l.from[1] + (l.to[1] - l.from[1]) * l.fly;
            if (l.fly >= 1) sound.play('step');
        }

    if (ruby.hop) {
        const h = ruby.hop;
        h.t = Math.min(1, h.t + dt / h.long);
        ruby.x = h.from[0] + (h.to[0] - h.from[0]) * h.t;
        ruby.y = h.from[1] + (h.to[1] - h.from[1]) * h.t;
        ruby.dir = h.to[1] < h.from[1] - 4 ? 'up' : 'down';
        if (h.t >= 1) {
            ruby.hop = null;
            h.after?.();
        }
        return;
    }
    if (ruby.pose) {
        const p = ruby.pose;
        p.t += dt;
        if (p.t > 0.4 && (ask.actp || (Math.hypot(ask.x, ask.y) > 0.5 && p.t > 0.7))) {
            ruby.pose = null;
            sound.play('throw');
            hop(p.bx, p.by, 0.2);
        }
        return;
    }
    // A deed that takes a while: she stands still and holds the key
    const d = deed();
    if (d && ask.act && d.secs > 0) {
        if (ask.actp || n.hold > 0) {
            const was = n.hold;
            n.hold += dt / d.secs;
            ruby.moving = ruby.running = false;
            {
                const fx = d.x - ruby.x,
                    fy = d.y + (d.label.startsWith('Cut') ? 34 : 24) - ruby.y;
                if (Math.abs(fx) > Math.abs(fy)) {
                    ruby.dir = 'side';
                    ruby.flip = fx < 0;
                } else ruby.dir = fy < 0 ? 'up' : 'down';
            }
            if (d.tick && Math.floor(was * d.secs * 7) !== Math.floor(n.hold * d.secs * 7))
                sound.play('cut');
            if (n.hold >= 1) {
                n.hold = 0;
                ask.act = ask.actp = false;
                d.run();
                if (d.loud) noise(ruby.x, ruby.y, d.loud);
            }
            return;
        }
    } else {
        n.hold = 0;
        if (d && ask.actp && !d.label.startsWith('Bolted') && !d.label.startsWith('Locked')) {
            d.run();
            return;
        }
    }
    if (ask.breadp && n.started) throwBread();
    let len = Math.hypot(ask.x, ask.y);
    ruby.moving = len > 0.15;
    if (ruby.moving) {
        const ux = ask.x / len,
            uy = ask.y / len;
        len = Math.min(1, len);
        ruby.running = ask.run;
        const v = (ruby.running ? RUN : WALK * Math.max(0.5, len)) * dt;
        move(ux * v, uy * v);
        ruby.ax = ux;
        ruby.ay = uy;
        if (Math.abs(ux) > Math.abs(uy) * 0.9) {
            ruby.dir = 'side';
            ruby.flip = ux < 0;
        } else ruby.dir = uy < 0 ? 'up' : 'down';
        ruby.step += v / (ruby.running ? 15 : 9);
        if ((stride += v) > (ruby.running ? 30 : 22)) {
            stride = 0;
            sound.play('step');
            if (ruby.running) {
                rings.push({ x: ruby.x, y: ruby.y, r: 88, t: 0 });
                if (n.started) noise(ruby.x, ruby.y, 88);
            }
        }
    } else ruby.running = false;
    n.inside = ruby.y < 46 * 16;
    // Lasers
    if (!n.lasersOff && n.alarm < 9)
        for (const l of lasers)
            if (
                laserNow(l, n.t) === 2 &&
                ruby.x > l.x0 - 5 &&
                ruby.x < l.x1 + 5 &&
                ruby.y > l.y0 - 5 &&
                ruby.y < l.y1 + 6
            ) {
                sound.play('zap');
                n.shake = 0.3;
                alarm(ruby.x, ruby.y);
                say('Ruby', 'Oh, fleas.');
                break;
            }
    // The room she is in
    const room = roomAt(ruby.x, ruby.y)?.name ?? '';
    if (room && room !== n.room) {
        n.room = room;
        n.roomT = 2.6;
    }
    if (!told.light && room === 'Picture Gallery') {
        told.light = true;
        say('Mavee', 'Their lamps show where they look. Stay out of the light.', 4.5);
    }
    if (!told.rory && n.started && n.sayT <= 0) {
        const r = guards.find((g) => g.rory)!;
        if (near(r.x, r.y, 110) && clear(r.x, r.y - 6, ruby.x, ruby.y - 6)) {
            told.rory = true;
            say('Rory', "Psst! Cuz! I can't see you. Come and ask if you need a hand.", 4.5);
        }
    }
    if (!told.trick && told.light && n.sayT <= 0 && guards.some((g) => g.know > 0.3)) {
        told.trick = true;
        say('Mavee', 'Throw a baguette, pose on an empty plinth, or run to Rory!', 4.5);
    }
    // Caught?
    for (const g of guards)
        if (g.doing === 'chase' && near(g.x, g.y, 13)) {
            finish('caught');
            return;
        }
    // Home
    if (n.started && !n.inside && near(CAR.x, CAR.y - 24, 46)) {
        if (n.bag.length) {
            hop(CAR.x - 6, CAR.y - 10, 0.5, () => {
                ruby.inCar = true;
                finish('away');
            });
            sound.play('throw');
        } else if (n.sayT <= 0) say('Mavee', 'Empty paws, cuz? In you go again!');
    }
    if (hunted()) sound.chaseTune();
    else sound.sneakTune();
}
/** A posed Ruby is safe unless someone saw her climb up: then he takes her down */
export function poseCaught(): void {
    if (night.nabbed) {
        finish('mavee');
        return;
    }
    const p = ruby.pose;
    if (p?.seen)
        for (const g of guards)
            if (
                g.doing === 'chase' &&
                (Math.hypot(g.x - p.bx, g.y - p.by) < 26 || Math.hypot(g.x - p.x, g.y - p.y) < 26)
            )
                finish('caught');
}
export const total = () => gems.reduce((s, g) => s + (night.bag.includes(g.id) ? g.worth : 0), 0);
