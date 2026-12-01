let fountain = true;
let mode = 0;
let emitTimer = 0;

const modes = ['PIXEL', 'RECT', 'CIRCLE'];
const kinds = [particles.PIXEL, particles.RECT, particles.CIRCLE];
const colors = [7, 8, 9, 10, 11, 12, 14, 15];

export function _init(): void {
    mouse.show();
    particles.clear();
}

export function _update(dt: number): void {
    particles.update(dt);

    if (key.btnp(key.SPACE)) fountain = !fountain;
    if (key.btnp(key.C)) particles.clear();
    if (key.btnp(key.M)) mode = (mode + 1) % modes.length;

    if (mouse.btnp(mouse.LEFT)) {
        burst(mouse.x(), mouse.y());
    }
    if (touch.pressed(0)) {
        burst(touch.x(0), touch.y(0));
    }

    emitTimer -= dt;
    if (fountain && emitTimer <= 0) {
        emitFountain(160, 142);
        emitTimer = 0.06;
    }
}

function burst(x: number, y: number): void {
    particles.emit({
        x,
        y,
        vx: 0,
        vy: 0,
        speedMin: 18,
        speedMax: 70,
        count: 24,
        spread: Math.PI,
        life: 0.9,
        drag: 0.2,
        ay: 35,
        color: colors[math.rndInt(colors.length)],
        color1: 1,
        size: 2,
        kind: kinds[mode],
    });
}

function emitFountain(x: number, y: number): void {
    const angle = -Math.PI / 2 + math.rndRange(-0.55, 0.55);
    particles.emit({
        x,
        y,
        vx: Math.cos(angle) * 32,
        vy: Math.sin(angle) * 32,
        life: math.rndRange(0.8, 1.35),
        drag: 0.05,
        ay: 48,
        color: colors[math.rndInt(colors.length)],
        color1: 2,
        size: kinds[mode] === particles.PIXEL ? 1 : 2,
        kind: kinds[mode],
    });
}

export function _draw(): void {
    gfx.cls(0);

    gfx.print('PARTICLES DEMO', 4, 4, 7);
    gfx.print(`mode: ${modes[mode]}  active: ${particles.count()}`, 4, 12, 11);
    gfx.print('click/tap=burst  M=mode  SPACE=fountain  C=clear', 4, 20, 6);

    gfx.line(0, 144, 319, 144, 5);
    gfx.circfill(160, 148, 7, 2);
    gfx.circ(160, 148, 7, 8);

    particles.draw();
    const mx = mouse.x();
    const my = mouse.y();
    gfx.line(mx - 3, my, mx + 3, my, 7);
    gfx.line(mx, my - 3, mx, my + 3, 7);
}
