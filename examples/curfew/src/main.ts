// Curfew: a small game in a 3D scene. The gate is shut. The key to its lever is in a chest, somewhere
import { ask, read } from './ask';
import { setShades } from './colors';
import { drawHero, hero, place, walk } from './hero';
import { drawBars, drawEnd, drawHud, drawPaused, drawShut, drawTitle, say, updateHud } from './hud';
import { mute, play, tune } from './sound';
import { arrived, drawThings, nearest, setOut, updateThings, watching, type Use } from './things';
import { chase, drawSky, orbit, view, watchGate } from './view';

type Screen = 'title' | 'play' | 'end';
let screen: Screen = 'title';
let time = 0;
let took = 0;
let best = 0;
let record = false;
let paused = false;
let use: Use | undefined;

// The screen shuts, something happens behind it, and it opens again
const SHUT = 0.45;
let shutting = 0;
let behindIt: (() => void) | undefined;

function shutAnd(then: () => void): void {
    if (behindIt) return;
    behindIt = then;
    shutting = 0;
}

export function _init(): void {
    setShades();
    scene.load('village');
    setOut();
    place();
    best = Number(cart.load('best') ?? 0) || 0;
    tune();
}

function begin(): void {
    setOut();
    place();
    chase(hero.x, hero.shown, hero.z, 0, true);
    took = 0;
    screen = 'play';
    say('The gate is shut. The inn is behind it.', 5);
}

function finish(): void {
    record = !best || took < best;
    if (record) {
        best = took;
        cart.save('best', String(best));
    }
    screen = 'end';
}

function faint(): void {
    // What they found and opened stays so
    place();
    chase(hero.x, hero.shown, hero.z, 0, true);
    say('You wake at the water, with your lantern beside you.', 4);
}

function updatePlay(dt: number): void {
    took += dt;
    updateThings(dt);
    updateHud(dt);
    if (watching()) {
        use = undefined;
        watchGate();
        return;
    }
    view.yaw += ask.turn;
    view.pitch += ask.tilt;
    walk(dt);
    chase(hero.x, hero.shown, hero.z, dt);
    use = nearest();
    if (use && ask.act) {
        const turnTo = Math.atan2(hero.x - use.x, hero.z - use.z);
        hero.yaw = turnTo;
        // The camera goes back to the traveler once it has seen the gate
        use.run();
    }
    if (arrived()) {
        play('win');
        shutAnd(finish);
    } else if (hero.hearts <= 0) {
        play('faint');
        shutAnd(faint);
    }
}

export function _update(delta: number): void {
    const dt = Math.min(delta, 0.05);
    read(dt);
    if (input.btnp('mute')) mute();
    if (screen === 'play' && ask.pause) paused = !paused;
    if (paused) return;
    time += dt;
    if (behindIt) {
        shutting += dt;
        if (shutting < SHUT) return;
        behindIt();
        behindIt = undefined;
        shutting = SHUT;
        return;
    }
    shutting = Math.max(0, shutting - dt);
    if (screen === 'play') updatePlay(dt);
    else {
        orbit(time);
        updateThings(dt);
        if (ask.act) shutAnd(begin);
    }
}

export function _draw(): void {
    scene.look(view.x, view.y, view.z, view.yaw, view.pitch, view.zoom);
    drawSky();
    scene.draw();
    drawThings();
    if (screen === 'play') {
        drawHero();
        if (watching()) drawBars();
        else drawHud(use);
    } else if (screen === 'title') drawTitle(best);
    else drawEnd(took, best, record);
    if (paused) drawPaused();
    drawShut(shutting / SHUT);
}
