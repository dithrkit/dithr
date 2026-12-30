// Puppy Capers: the frame, the screens and what the player presses
import { C } from './atlas';
import { BUTTONS, drawWorld, driven, follow, H, mid, shades, text, thumbs, W } from './draw';
import { hunted, updateGuards, visiting } from './guards';
import { money, poseCaught, reset, total, updatePlay } from './play';
import {
    drawHud,
    drawPaper,
    drawPlan,
    drawTalk,
    drawTitle,
    lineLength,
    lines,
    speaker,
} from './screens';
import { ask, floats, night, puffs, rings, ruby, say } from './state';
import * as sound from './sound';
import { CAR } from './world';

let best = 0,
    record = false;
export function _init(): void {
    shades();
    reset();
    best = Number(cart.load('best') ?? 0) || 0;
    sound.titleTune();
}
function read(): void {
    let x = (input.btn('right') ? 1 : 0) - (input.btn('left') ? 1 : 0) || input.axis('movex');
    let y = (input.btn('down') ? 1 : 0) - (input.btn('up') ? 1 : 0) || input.axis('movey');
    ask.run = input.btn('run');
    ask.act = input.btn('act');
    ask.actp = input.btnp('act');
    ask.breadp = input.btnp('bread');
    ask.planp = input.btnp('plan');
    ask.duckp = input.btnp('duck');
    ask.gop = input.btnp('go');
    ask.pausep = input.btnp('pause');
    for (let i = 0; i < touch.MAX_FINGERS; i++) {
        if (touch.pressed(i)) {
            thumbs.on = true;
            if (night.screen !== 'play') {
                ask.gop = true;
                continue;
            }
            const tx = touch.x(i),
                ty = touch.y(i),
                b = BUTTONS.find(
                    (q) =>
                        (q.k !== 'duck' || (visiting() && !night.duck)) &&
                        Math.hypot(tx - q.x, ty - q.y) < q.r + 6,
                );
            if (b) {
                if (b.k === 'act') ask.actp = true;
                else if (b.k === 'bread') ask.breadp = true;
                else if (b.k === 'duck') ask.duckp = true;
                else ask.planp = true;
            } else if (tx < 260 && thumbs.slot < 0) {
                thumbs.slot = i;
                thumbs.x = thumbs.kx = tx;
                thumbs.y = thumbs.ky = ty;
            }
        }
        if (
            touch.active(i) &&
            i !== thumbs.slot &&
            Math.hypot(touch.x(i) - BUTTONS[0].x, touch.y(i) - BUTTONS[0].y) < 34
        )
            ask.act = true;
    }
    if (thumbs.slot >= 0) {
        if (!touch.active(thumbs.slot)) thumbs.slot = -1;
        else {
            const dx = touch.x(thumbs.slot) - thumbs.x,
                dy = touch.y(thumbs.slot) - thumbs.y,
                d = Math.hypot(dx, dy) || 1,
                k = Math.min(d, 28);
            thumbs.kx = thumbs.x + (dx / d) * k;
            thumbs.ky = thumbs.y + (dy / d) * k;
            if (d > 6) {
                x = (dx / d) * Math.min(1, d / 18);
                y = (dy / d) * Math.min(1, d / 18);
                ask.run = d > 34;
            }
        }
    }
    ask.x = Math.abs(x) < 0.15 ? 0 : x;
    ask.y = Math.abs(y) < 0.15 ? 0 : y;
}
function step(dt: number): void {
    const n = night;
    n.t += dt;
    for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.t -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 90 * dt;
        if (p.t <= 0) puffs.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--)
        if ((rings[i].t += dt * 2.4) >= 1) rings.splice(i, 1);
    for (let i = floats.length - 1; i >= 0; i--) if ((floats[i].t -= dt) <= 0) floats.splice(i, 1);
    if (n.screen === 'title') {
        if (ask.gop) {
            reset();
            n.screen = 'talk';
            sound.sneakTune();
            follow(CAR.x + 60, CAR.y - 40, 9);
        }
    } else if (n.screen === 'talk') {
        const was = Math.floor(n.chars);
        n.chars += dt * 46;
        if (Math.floor(n.chars) !== was && was % 3 === 0 && n.chars < lineLength())
            sound.play(speaker() === 'Ruby' ? 'talk' : 'talk low');
        if (ask.gop) {
            if (n.chars < lineLength()) n.chars = 999;
            else {
                n.line++;
                n.chars = 0;
                if (n.line >= lines) {
                    n.line = lines - 1;
                    n.screen = 'play';
                }
            }
        }
        follow(CAR.x + 60, CAR.y - 40, dt);
    } else if (n.screen === 'play') {
        if (ask.pausep) n.pause = !n.pause;
        if (n.pause) return;
        if (ask.planp) n.plan = !n.plan;
        updatePlay(dt);
        if (n.screen === 'play') {
            updateGuards(dt);
            poseCaught();
            if (hunted()) sound.chaseTune();
            else sound.sneakTune();
        }
        follow(ruby.x + ruby.ax * 26, ruby.y + ruby.ay * 16, dt);
    } else if (n.screen === 'drive') {
        const was = n.drive;
        n.drive += dt;
        if (was < 0.9 && n.drive >= 0.9) sound.play('engine', 3);
        follow(
            CAR.x + Math.min(120, driven() * 0.4),
            CAR.y - 50,
            dt * (n.ending === 'left' ? 0.6 : 1),
        );
        if (n.drive > 4.2 || (n.drive > 1.5 && ask.gop)) over();
    } else if (n.screen === 'caught') {
        n.drive += dt;
        if (n.ending === 'mavee') follow(CAR.x + 30, CAR.y - 30, dt);
        else follow(ruby.x, ruby.y, dt);
        if (n.drive > 3.4 || (n.drive > 1 && ask.gop)) over();
    } else if (n.screen === 'end' && (n.drive += dt) > 0.6 && ask.gop) {
        reset();
        n.screen = 'play';
        follow(ruby.x, ruby.y, 9);
        say('Mavee', 'Once more, then. The window, cuz!');
    }
}
function over(): void {
    night.screen = 'end';
    night.drive = 0;
    record = night.ending === 'away' && total() > best;
    if (record) {
        best = total();
        cart.save('best', String(best));
    }
    sound.titleTune();
}
export function _update(dt: number): void {
    read();
    if (input.btnp('mute')) sound.mute();
    step(Math.min(dt, 0.05));
}
export function _draw(): void {
    const n = night;
    if (n.screen === 'title') {
        drawTitle(best ? money(best) : '');
        return;
    }
    if (n.screen === 'end') {
        drawPaper(record);
        return;
    }
    drawWorld(true);
    if (n.screen === 'talk') drawTalk();
    if (n.screen === 'play') {
        drawHud();
        if (n.plan) drawPlan();
        if (n.pause) {
            gfx.fillp(0xa5a5);
            gfx.rectfill(0, 0, W, H, C.ink[0]);
            gfx.fillp();
            gfx.font('xl', 'mavee', 'bold');
            mid('Paused', W / 2, 110, C.pink[3]);
            gfx.font('sm', 'mavee');
            mid('P: go on    M: sound', W / 2, 142, C.cream[2]);
        }
    }
    if (n.screen === 'caught') {
        gfx.rectfill(0, 0, W, 34, C.ink[0]);
        gfx.rectfill(0, H - 34, W, H, C.ink[0]);
        gfx.font('xl', 'mavee', 'bold');
        mid(
            n.ending === 'mavee' ? 'They have Mavee!' : 'Caught by the scruff!',
            W / 2,
            8,
            C.pink[3],
        );
        gfx.font('md', 'mavee');
        mid(
            n.ending === 'mavee'
                ? '"Paws on the wheel, monsieur. Whose getaway is this?"'
                : '"Your bow is crooked, mademoiselle."',
            W / 2,
            H - 24,
            C.cream[2],
        );
    }
    if (n.screen === 'drive') {
        gfx.rectfill(0, 0, W, 28, C.ink[0]);
        gfx.rectfill(0, H - 28, W, H, C.ink[0]);
        gfx.font('md', 'mavee');
        if (n.drive > 0.5)
            mid(
                n.ending === 'left'
                    ? 'Mavee waited as long as a cousin can.'
                    : n.bag.includes('ruby')
                      ? '"Drive, cuz. Slowly. And not a word to Grandmother."'
                      : '"A small haul, cuz. Tomorrow I bring a bigger bag."',
                W / 2,
                H - 19,
                C.cream[2],
            );
        if (n.ending === 'left') text('0:00', W / 2 - 10, 9, C.glow[4]);
    }
}
