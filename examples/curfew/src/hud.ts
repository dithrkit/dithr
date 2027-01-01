// What is drawn over the scene: hearts, the key, what signs say, and the title
import { stick, touching } from './ask';
import { FIRE, PLASTER, ROOF, SKY } from './colors';
import { hero } from './hero';
import { story, type Use } from './things';
import { H, W } from './view';

const HEARTS = { x: 224, y: 144, size: 8 };
const KEY = { x: 96, y: 112, w: 16, h: 16 };

let words = '';
let left = 0;

/** Show a line at the bottom for some seconds. */
export function say(text: string, seconds: number): void {
    words = text;
    left = seconds;
}

export function updateHud(dt: number): void {
    left = Math.max(0, left - dt);
}

/** Text in the middle of `x`, with a dark edge so that it can be read on anything. */
function print(text: string, x: number, y: number, color: number, scale = 1): void {
    const at = Math.round(x - (gfx.textWidth(text) * scale) / 2);
    for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
        [1, 1],
    ])
        gfx.print(text, at + dx * scale, y + dy * scale, SKY[0], scale);
    gfx.print(text, at, y, color, scale);
}

/** What to press, as it is called on what the player holds. */
const button = (): string => (touching ? 'TAP' : input.name(input.get('act')[0]));

function drawUse(use: Use): void {
    const p = scene.project(use.x, use.y, use.z);
    if (!p) return;
    const bob = Math.sin(sys.time() * 5) > 0 ? 0 : 1;
    gfx.font('sm', 'mavee', 'bold');
    print(`${button()}  ${use.word}`, p.x, math.clamp(p.y - 12, 24, H - 40) + bob, FIRE[4]);
}

function drawWords(): void {
    if (left <= 0) return;
    gfx.font('md', 'mavee');
    const wide = Math.min(300, gfx.textWidth(words));
    const high = gfx.textWrapHeight(words, 300);
    const x = Math.round((W - wide) / 2);
    const y = H - 20 - high;
    gfx.rectfill(x - 10, y - 7, x + wide + 10, y + high + 6, SKY[1]);
    gfx.rect(x - 10, y - 7, x + wide + 10, y + high + 6, PLASTER[2]);
    gfx.printWrapped(words, x, y, 300, PLASTER[5]);
}

export function drawHud(use: Use | undefined): void {
    for (let i = 0; i < 3; i++)
        gfx.sspr(
            HEARTS.x + (i < hero.hearts ? 0 : HEARTS.size),
            HEARTS.y,
            HEARTS.size,
            HEARTS.size,
            8 + i * 18,
            8,
            16,
            16,
        );
    if (story.key && !story.lever) gfx.sspr(KEY.x, KEY.y, KEY.w, KEY.h, 64, 0, 32, 32);
    if (use) drawUse(use);
    drawWords();
    if (stick.finger >= 0) {
        const far = Math.hypot(stick.atX - stick.x, stick.atY - stick.y) || 1;
        const k = Math.min(far, 26) / far;
        gfx.circ(stick.x, stick.y, 26, PLASTER[3]);
        gfx.circfill(
            stick.x + (stick.atX - stick.x) * k,
            stick.y + (stick.atY - stick.y) * k,
            11,
            PLASTER[4],
        );
    }
}

/** Dark bars above and below, for when the camera looks at something. */
export function drawBars(): void {
    gfx.rectfill(0, 0, W, 25, SKY[0]);
    gfx.rectfill(0, H - 26, W, H, SKY[0]);
}

/** The screen closes from both sides: 0 is open, 1 shut. */
export function drawShut(amount: number): void {
    if (amount <= 0) return;
    const high = Math.ceil((H / 2) * Math.min(1, amount));
    gfx.rectfill(0, 0, W, high, SKY[0]);
    gfx.rectfill(0, H - high, W, H, SKY[0]);
}

export const clock = (seconds: number): string =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function drawTitle(best: number): void {
    gfx.font('xl', 'mavee', 'bold');
    print('CURFEW', W / 2, 30, FIRE[3], 3);
    gfx.font('md', 'mavee');
    print('The gate shuts at dusk, and you are late.', W / 2, 96, PLASTER[5]);
    gfx.font('sm', 'mavee', 'bold');
    if (sys.time() % 1 < 0.7)
        print(touching ? 'TAP TO BEGIN' : `${button()} OR TAP TO BEGIN`, W / 2, 214, FIRE[4]);
    gfx.font('sm', 'mavee');
    print(
        touching
            ? 'Left thumb: walk    Right thumb: look    Tap: use'
            : 'Arrows or WASD: walk    Q, E or the mouse: look    P: pause    M: sound',
        W / 2,
        240,
        PLASTER[4],
    );
    if (best) print(`Best ${clock(best)}`, W / 2, 114, PLASTER[3]);
}

export function drawEnd(took: number, best: number, record: boolean): void {
    gfx.font('xl', 'mavee', 'bold');
    print('Soup, a fire and a bed', W / 2, 42, FIRE[3], 2);
    gfx.font('md', 'mavee');
    print(`You were ${clock(took)} late.`, W / 2, 92, PLASTER[5]);
    print(record ? 'Never sooner.' : `Your best is ${clock(best)}.`, W / 2, 110, PLASTER[4]);
    gfx.font('sm', 'mavee', 'bold');
    if (sys.time() % 1 < 0.7) print(`${button()} TO GO AGAIN`, W / 2, 226, FIRE[4]);
}

export function drawPaused(): void {
    gfx.fillp(0xa5a5);
    gfx.rectfill(0, 0, W, H, SKY[0]);
    gfx.fillp();
    gfx.font('xl', 'mavee', 'bold');
    print('Paused', W / 2, 116, ROOF[5]);
}
