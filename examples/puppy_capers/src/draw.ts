// The museum by night, and all in it
import { A, C, DIM, DUSK, RGB, type Box } from './atlas';
import { far, guards, RAYS, wide, type Guard } from './guards';
import { deed } from './play';
import { floats, loaves, night, puffs, rings, ruby } from './state';
import {
    CAR,
    doors,
    gems,
    GH,
    GW,
    hung,
    laserNow,
    lamps,
    lasers,
    LEVER,
    things,
    WINDOW,
} from './world';

export const W = 480,
    H = 270;
export const view = { x: 0, y: 0 };
const LEVELS = 7;
const GLOW = C.glow[0];

/** What each color becomes in the dark: bluer and dimmer; the glowing ones stay as they are */
export function shades(): void {
    const table = new Uint8Array(LEVELS * 256);
    for (let l = 0; l < LEVELS; l++) {
        const f = l / (LEVELS - 1),
            mr = DIM[0] + DIM[1] * f,
            mg = DIM[2] + DIM[3] * f,
            mb = DIM[4] + DIM[5] * f;
        for (let c = 0; c < RGB.length; c++) {
            let best = c;
            if (c > 0 && c < GLOW && l < LEVELS - 1) {
                const r = Math.min(255, (RGB[c] >> 16) * mr),
                    g = Math.min(255, ((RGB[c] >> 8) & 255) * mg),
                    b = Math.min(255, (RGB[c] & 255) * mb);
                let least = Infinity;
                for (let i = 1; i < RGB.length; i++) {
                    if (i >= GLOW && i < DUSK) continue;
                    const dr = (RGB[i] >> 16) - r,
                        dg = ((RGB[i] >> 8) & 255) - g,
                        db = (RGB[i] & 255) - b,
                        d = dr * dr * 3 + dg * dg * 5 + db * db * 2;
                    if (d < least) {
                        least = d;
                        best = i;
                    }
                }
            }
            table[l * 256 + c] = best;
        }
    }
    gfx.shades(table, LEVELS);
}
export function pic(k: string, x: number, y: number, flip = false): void {
    const b = A[k];
    gfx.sspr(b[0], b[1], b[2], b[3], Math.round(x), Math.round(y), b[2], b[3], flip);
}
/** A picture by the middle of its foot */
const foot = (k: string, x: number, y: number, flip = false) => {
    const b: Box = A[k];
    pic(k, x - b[2] / 2, y - b[3], flip);
};
const shown = (x: number, y: number, r = 70) =>
    x > view.x - r && x < view.x + W + r && y > view.y - r && y < view.y + H + r;
function shadow(x: number, y: number, rx: number): void {
    gfx.fillp(0xa5a5);
    for (let j = -2; j <= 2; j++) {
        const w = rx * Math.sqrt(1 - (j * j) / 7);
        gfx.line(x - w, y + j, x + w, y + j, C.ink[0]);
    }
    gfx.fillp();
}
export function follow(x: number, y: number, dt: number): void {
    const tx = Math.max(0, Math.min(GW * 16 - W, x - W / 2)),
        ty = Math.max(0, Math.min(GH * 16 - H, y - H / 2 - 8));
    const k = dt >= 1 ? 1 : 1 - Math.exp(-dt * 7);
    view.x += (tx - view.x) * k;
    view.y += (ty - view.y) * k;
}
function marble(): void {
    const to = (from: number[], m: number[]) =>
        from.forEach((c, i) =>
            gfx.pal(
                c,
                m[Math.min(m.length - 1, Math.round((i * (m.length - 1)) / (from.length - 1)))],
            ),
        );
    to(C.fur, C.marble);
    to(C.coat, [C.marble[1], C.marble[2], C.marble[3]]);
    to(C.wine, [C.marble[1], C.marble[2]]);
    gfx.pal(C.ink[0], C.marble[0]);
}
function drawRuby(): void {
    if (ruby.inCar) return;
    const x = ruby.x;
    let y = ruby.y;
    if (ruby.hop) {
        const t = ruby.hop.t;
        shadow(x, y, 6);
        y -= Math.sin(t * Math.PI) * (ruby.hop.long > 0.4 ? 26 : 12);
        foot(ruby.dir === 'up' ? 'r_up1' : 'r_down1', x, y + 2);
        return;
    }
    if (ruby.pose) {
        marble();
        foot('r_pose', ruby.pose.x, ruby.pose.y - 13);
        gfx.pal();
        return;
    }
    shadow(x, y - 1, 8);
    const f = Math.floor(ruby.step) % 4,
        s = !ruby.moving ? 0 : f === 1 ? 1 : f === 3 ? 2 : 0;
    if (ruby.running && ruby.dir === 'side')
        foot(`r_run${Math.floor(ruby.step) & 1}`, x, y + 2, ruby.flip);
    else if (night.hold > 0)
        foot(
            ruby.dir === 'up'
                ? 'r_up0'
                : ruby.dir === 'side'
                  ? `r_side${Math.floor(night.t * 10) & 1 ? 1 : 0}`
                  : 'r_sly',
            x,
            y + 2,
            ruby.flip,
        );
    else
        foot(
            `r_${ruby.dir}${s}`,
            x,
            y + 2 - (ruby.running && s ? 2 : 0),
            ruby.dir === 'side' && ruby.flip,
        );
}
function drawGuard(g: Guard): void {
    shadow(g.x, g.y - 1, 9);
    const f = Math.floor(g.step) % 4,
        s = f === 1 ? 1 : f === 3 ? 2 : 0,
        k = g.boss ? 'i_' : g.rory ? 'o_' : 'g_';
    const still = g.doing === 'look' || g.doing === 'search' || (g.doing === 'check' && g.t > 0);
    if (g.doing === 'sleep') {
        foot('g_sleep', g.x, g.y + 2);
        return;
    }
    if (g.cross > 0 && g.cross < 0.35) return; // on the way through the front door
    if (g.doing === 'sniff') {
        foot(Math.floor(g.step) & 1 ? 'g_side1' : 'g_side0', g.x, g.y + 2, true);
        return;
    }
    if (g.doing === 'dizzy') {
        foot(g.boss ? 'i_down0' : 'g_cross', g.x + Math.round(Math.sin(g.t * 9)), g.y + 2);
        for (let i = 0; i < 3; i++) {
            const a = g.t * 5 + i * 2.1,
                x = g.x + Math.cos(a) * 11,
                y = g.y - 30 + Math.sin(a) * 3;
            gfx.line(x - 1, y, x + 1, y, C.glow[2]);
            gfx.line(x, y - 1, x, y + 1, C.glow[2]);
        }
        return;
    }
    if (g.doing === 'eat') {
        foot(k + (Math.floor(g.step) & 1 ? 'happy' : 'happy2'), g.x, g.y + 2);
        pic('baguette', g.x - 9, g.y - 11 - (Math.floor(g.step) & 1));
        return;
    }
    foot(`${k}${g.dir}${still ? 0 : s}`, g.x, g.y + 2, g.dir === 'side' && g.flip);
    if (g.boss && !night.key && g.dir !== 'down')
        pic('key', g.x + (g.dir === 'side' ? (g.flip ? 2 : -14) : 1), g.y - 12);
}
function cone(g: Guard): void {
    if (g.doing === 'sleep' || g.doing === 'eat' || g.doing === 'dizzy') return;
    const hot = g.doing === 'chase',
        c = g.rory
            ? C.glow[7]
            : hot
              ? C.glow[4]
              : g.know > 0.3 || g.doing === 'check'
                ? C.glow[3]
                : C.glow[1];
    gfx.fillp(hot || g.sees ? 0xa5a5 : 0x8421);
    const y0 = g.y - 5;
    for (let i = 0; i + 1 < RAYS; i++) {
        const a = g.a + wide(g) * ((2 * i) / (RAYS - 1) - 1),
            b = g.a + wide(g) * ((2 * (i + 1)) / (RAYS - 1) - 1);
        const r = Math.min(g.reach[i], g.reach[i + 1]);
        gfx.trifill(
            g.x,
            y0,
            g.x + Math.cos(a) * r,
            y0 + Math.sin(a) * r,
            g.x + Math.cos(b) * r,
            y0 + Math.sin(b) * r,
            c,
        );
    }
    gfx.fillp();
}
function light(): void {
    const l: DithrLight[] = [];
    for (const [x, y, r] of lamps) if (shown(x, y, r)) l.push({ x, y, r, ry: r * 0.8 });
    if (!ruby.inCar) l.push({ x: ruby.x, y: ruby.y - 10, r: 52, ry: 44 });
    if (shown(CAR.x, CAR.y, 160))
        l.push(
            { x: CAR.x + 74 + driven(), y: CAR.y - 14, r: 44, ry: 24 },
            { x: CAR.x + driven(), y: CAR.y - 20, r: 60, ry: 42 },
        );
    for (const b of loaves) l.push({ x: b.x, y: b.y - 4, r: 24 });
    for (const g of guards)
        if (shown(g.x, g.y, 140)) {
            l.push({ x: g.x, y: g.y - 8, r: 30 });
            if (g.doing === 'sleep' || g.doing === 'eat' || g.doing === 'dizzy') continue;
            const mid = g.reach[RAYS >> 1];
            for (let d = 24; d < Math.min(mid, far(g)) - 4; d += 18)
                l.push({
                    x: g.x + Math.cos(g.a) * d,
                    y: g.y - 5 + Math.sin(g.a) * d,
                    r: 14 + d * 0.4,
                });
        }
    gfx.relight(l, [1, 0.88, 0.76, 0.64, 0.5, 0.36], 2);
}
/** How far the car has gone in the last scene */
export const driven = () =>
    night.screen === 'drive' ? Math.max(0, night.drive - 0.9) ** 2 * 90 : 0;
function car(): void {
    const dx = driven(),
        bob = Math.floor(night.t * 9) & 1;
    shadow(CAR.x + dx, CAR.y, 40);
    foot(`car${dx > 0 && Math.floor(dx / 5) & 1 ? 1 : 0}`, CAR.x + dx, CAR.y - (dx > 0 ? bob : 0));
    // Mavee at the wheel, and Ruby beside
    const x = Math.round(CAR.x + dx),
        y = Math.round(CAR.y) - (dx > 0 ? bob : 0),
        b = A.driver;
    gfx.clip(x - 4 - Math.round(view.x), y - 43 - Math.round(view.y), 24, 15);
    const low = night.duck ? 10 : 0; // only the tips of his ears still show
    gfx.sspr(b[0] + 5, b[1], 22, 22, x - 5, y - 47 + low, 22, 22);
    gfx.clip();
    if (ruby.inCar) {
        const r = A.r_down0;
        gfx.clip(x - 27 - Math.round(view.x), y - 43 - Math.round(view.y), 19, 15);
        gfx.sspr(r[0], r[1], 32, 20, x - 33, y - 46, 32, 20);
        gfx.clip();
    }
}
export function text(s: string, x: number, y: number, c: number, edge = C.ink[0]): void {
    for (const [i, j] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
        [1, 1],
    ])
        gfx.print(s, x + i, y + j, edge);
    gfx.print(s, x, y, c);
}
export const mid = (s: string, x: number, y: number, c: number, edge = C.ink[0]) =>
    text(s, Math.round(x - gfx.textWidth(s) / 2), y, c, edge);
function bubble(s: string, x: number, y: number, c = C.ink[1]): void {
    const w = gfx.textWidth(s) + 8,
        h = gfx.textHeight(s) + 5;
    const x0 = Math.max(view.x + 3, Math.min(view.x + W - w - 3, Math.round(x - w / 2))),
        y0 = Math.max(view.y + 20, Math.round(y - h));
    gfx.rectfill(x0 + 1, y0, x0 + w - 2, y0 + h - 1, C.paper[3]);
    gfx.rectfill(x0, y0 + 1, x0 + w - 1, y0 + h - 2, C.paper[3]);
    gfx.trifill(x - 3, y0 + h - 1, x + 3, y0 + h - 1, x, y0 + h + 3, C.paper[3]);
    gfx.print(s, x0 + 4, y0 + 3, c);
}
export function drawWorld(hints: boolean): void {
    const sx = night.shake > 0 ? 2 * Math.sin(night.t * 97) : 0;
    gfx.camera(Math.round(view.x + sx), Math.round(view.y));
    map.draw(0, 0, 0, 0, GW, GH);
    // What hangs on the walls, and the doors
    for (const [k, x, y] of hung) if (shown(x, y)) pic(k, x, y);
    pic(night.windowOpen ? 'open' : 'window', WINDOW.x - 17, 46 * 16);
    pic('sill', WINDOW.x - 24, 44 * 16);
    pic(night.lasersOff ? 'lever_off' : 'lever', LEVER.x - 9, LEVER.y - 26);
    for (const d of doors)
        if (!d.open) pic(d.pic, d.cx * 16, d.cy * 16 - 2);
        else {
            const b = A[d.pic];
            gfx.sspr(b[0], b[1], 6, b[3], d.cx * 16, d.cy * 16 - 2, 6, b[3]);
            gfx.sspr(b[0] + 42, b[1], 6, b[3], d.cx * 16 + 42, d.cy * 16 - 2, 6, b[3]);
        }
    for (const r of rings) {
        gfx.fillp(0xa5a5);
        gfx.circ(r.x, r.y, r.r * r.t, C.moon[4]);
        gfx.fillp();
    }
    for (const g of guards) if (shown(g.x, g.y, 150)) cone(g);
    // All that stands, from the back to the front
    const list: [number, () => void][] = [];
    for (const t of things) if (shown(t.x, t.y)) list.push([t.y, () => foot(t.k, t.x, t.y)]);
    for (const g of guards) if (shown(g.x, g.y)) list.push([g.y, () => drawGuard(g)]);
    for (const l of loaves)
        if (l.fly < 1 || !(l.eater as Guard | null) || (l.eater as Guard).doing !== 'eat')
            list.push([
                l.y,
                () => {
                    shadow(l.x, l.y + 2, 6);
                    pic('baguette', l.x - 9, l.y - 6 - Math.sin(l.fly * Math.PI) * 22);
                },
            ]);
    list.push([ruby.pose ? ruby.pose.y + 1 : ruby.hop ? ruby.y + 18 : ruby.y, drawRuby]);
    if (shown(CAR.x + driven(), CAR.y, 90)) list.push([CAR.y + (ruby.hop ? 40 : 0), car]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, f] of list) f();
    light();
    // What shines in the dark
    for (const l of lasers) {
        const s = night.lasersOff ? 0 : laserNow(l, night.t);
        const across = l.y0 === l.y1;
        for (const [x, y] of [
            [l.x0, l.y0],
            [l.x1, l.y1],
        ]) {
            gfx.rectfill(x - 2, y - 4, x + 2, y + 2, C.coat[2]);
            gfx.pset(x, y - 1, s ? C.glow[4] : C.glow[7]);
        }
        if (s === 1) {
            gfx.fillp(0x8421);
            gfx.line(l.x0, l.y0 - 1, l.x1, l.y1 - 1, C.glow[5]);
            gfx.fillp();
        }
        if (s === 2) {
            gfx.fillp(0xa5a5);
            if (across) gfx.rectfill(l.x0, l.y0 - 3, l.x1, l.y1 + 1, C.glow[5]);
            else gfx.rectfill(l.x0 - 2, l.y0, l.x1 + 2, l.y1, C.glow[5]);
            gfx.fillp();
            gfx.line(l.x0, l.y0 - 1, l.x1, l.y1 - 1, C.glow[4]);
            if (Math.sin(night.t * 71 + l.y0) < 0)
                gfx.line(l.x0, l.y0 - 1, l.x1, l.y1 - 1, C.glow[6]);
        }
    }
    for (const g of gems)
        if (!night.bag.includes(g.id)) {
            const t = (night.t * 0.7 + g.thing.x * 0.013) % 1,
                big = g.id === 'ruby';
            if (t < 0.22) {
                const x = g.thing.x + (big ? 5 : 2),
                    y = g.thing.y - (big ? 41 : 26),
                    r = t < 0.11 ? 3 : 1;
                gfx.line(x - r, y, x + r, y, C.glow[0]);
                gfx.line(x, y - r, x, y + r, C.glow[0]);
            }
        }
    for (const p of puffs)
        gfx.rectfill(p.x, p.y, p.x + (p.t > 0.4 ? 1 : 0), p.y + (p.t > 0.4 ? 1 : 0), p.c);
    if (night.alarm > 0) {
        // A slow red breath round the edge: no flashing
        const b = Math.round(6 + 5 * Math.sin(night.t * 4)),
            x = Math.round(view.x),
            y = Math.round(view.y);
        for (const [k, p] of [
            [b * 2, 0x8421],
            [b, 0xa5a5],
        ]) {
            gfx.fillp(p);
            gfx.rectfill(x, y, x + k, y + H, C.glow[5]);
            gfx.rectfill(x + W - k, y, x + W, y + H, C.glow[5]);
            gfx.rectfill(x, y, x + W, y + k, C.glow[5]);
            gfx.rectfill(x, y + H - k, x + W, y + H, C.glow[5]);
        }
        gfx.fillp();
    }
    gfx.font('sm', 'mavee');
    for (const g of guards)
        if (shown(g.x, g.y, 30)) {
            const y = g.y - 36;
            if (g.doing === 'sleep') {
                const z = (night.t * 0.6) % 1;
                text('z', g.x + 8 + z * 6, y + 6 - z * 12, C.moon[5]);
                text('Z', g.x + 14 + z * 6, y - 4 - z * 10, C.moon[5]);
            } else if (g.talkT > 0 && night.screen === 'play') bubble(g.talk, g.x, y - 4);
            else if (g.markT > 0) {
                gfx.font('lg', 'mavee', 'bold');
                mid(
                    g.mark,
                    g.x,
                    y - 12,
                    g.mark === '!' ? C.glow[4] : g.mark === '?' ? C.glow[2] : C.pink[2],
                );
                gfx.font('sm', 'mavee');
            } else if (g.know > 0.05 && g.doing !== 'chase') {
                gfx.rectfill(g.x - 9, y - 2, g.x + 9, y + 1, C.ink[0]);
                gfx.rectfill(
                    g.x - 8,
                    y - 1,
                    g.x - 8 + 16 * g.know,
                    y,
                    g.know > 0.6 ? C.glow[3] : C.glow[2],
                );
            }
        }
    for (const f of floats) mid(f.text, f.x, f.y - (1.8 - Math.min(1.8, f.t)) * 12, f.c);
    if (hints && night.screen === 'play' && !night.started && !ruby.hop) {
        const y = 46 * 16 - 14 + Math.round(Math.sin(night.t * 5) * 3);
        gfx.trifill(WINDOW.x - 6, y, WINDOW.x + 6, y, WINDOW.x, y + 8, C.ink[0]);
        gfx.trifill(WINDOW.x - 4, y + 1, WINDOW.x + 4, y + 1, WINDOW.x, y + 6, C.pink[3]);
    }
    if (hints && night.screen === 'play') {
        const d = deed();
        if (d) {
            const s =
                (d.secs > 0 || /^(Climb|Pose|Ask)/.test(d.label) ? (thumbs.on ? '' : 'E  ') : '') +
                d.label;
            bubble(s, d.x, d.y);
            if (night.hold > 0) {
                gfx.rectfill(d.x - 21, d.y + 3, d.x + 21, d.y + 7, C.ink[0]);
                gfx.rectfill(d.x - 20, d.y + 4, d.x - 20 + 40 * night.hold, d.y + 6, C.pink[2]);
            }
        } else if (ruby.pose && ruby.pose.t > 1)
            bubble('Move to step down', ruby.pose.x, ruby.pose.y - 50);
    }
    gfx.camera();
}
// The thumbs on a phone: a stick on the left, buttons on the right. DUCK! shows only while a guard is
// at the car
export const thumbs = { on: false, slot: -1, x: 0, y: 0, kx: 0, ky: 0 };
export const BUTTONS = [
    { k: 'act', x: 440, y: 226, r: 24, t: 'DO' },
    { k: 'bread', x: 392, y: 244, r: 17, t: 'BREAD' },
    { k: 'plan', x: 456, y: 180, r: 14, t: 'PLAN' },
    { k: 'duck', x: 408, y: 196, r: 18, t: 'DUCK!' },
];
