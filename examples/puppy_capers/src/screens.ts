// The title, the talk beforehand, what lies over the picture, the plan and the newspaper
import { A, C, RGB } from './atlas';
import { BUTTONS, H, mid, pic, text, thumbs, W } from './draw';
import { money, total } from './play';
import { guards } from './guards';
import { night, NIGHT, ruby } from './state';
import { CAR, doors, gems, GH, GW, plinths, ROOMS, free, LEVER } from './world';

export const clock = (s: number) =>
    `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
const TALK: [string, string, string, string?][] = [
    // who, how, what, and whose picture goes with it
    [
        'Mavee',
        'calm',
        'Here we are. The museum. The guards are on their rounds, and I am double-parked.',
    ],
    ['Ruby', 'sly', 'How long do I have, cuz?'],
    [
        'Mavee',
        'calm',
        "Three minutes from when you go in. The Queen Corgi's Ruby is behind the gate. The inspector wears the key.",
    ],
    [
        'Ruby',
        'sly',
        'Then I will borrow it from behind. A ruby should be with a Ruby. I am only collecting my things.',
    ],
    ['Mavee', 'calm', 'And we have a man inside. Cousin Rory is on duty tonight.', 'rory'],
    ['Rory', '', 'Evening, cousins. If I see you tonight, I see nothing.'],
    [
        'Rory',
        '',
        "Need a hand, cuz? Ask me, and I'll send the others the wrong way. Twice, and I'll lose my job.",
    ],
    [
        'Rory',
        '',
        'If someone chases you, run to me: I am clumsy. Mavee, one of them checks the car. When I call, duck.',
    ],
    [
        'Mavee',
        'worried',
        "My ears don't duck. Three minutes, cousin. Then I drive, with you or without you.",
    ],
    ['Ruby', 'happy', 'You always say that, cuz. Is my bow straight?'],
];
export const lines = TALK.length;
export const lineLength = () => TALK[night.line][2].length;
export const speaker = () => TALK[night.line][0];
const go = () => (thumbs.on ? 'Tap' : 'Press Enter');

export function drawTitle(best: string): void {
    const t = night.t;
    // Night sky, a moon as large as she is, the roofs
    for (let i = 0; i < 9; i++)
        gfx.rectfill(0, i * 30, W, i * 30 + 30, C.moon[Math.min(2, Math.floor(i / 3.2))]);
    for (let i = 1; i < 9; i++) {
        gfx.fillp(0xa5a5);
        gfx.rectfill(0, i * 30 - 6, W, i * 30 + 5, C.moon[Math.min(2, Math.floor(i / 3.2))]);
        gfx.fillp();
    }
    for (let i = 0; i < 60; i++) {
        const x = (i * 97) % W,
            y = (i * 53) % 170;
        if ((i + Math.floor(t * 2)) % 9) gfx.pset(x, y, i % 4 ? C.moon[4] : C.glow[0]);
    }
    gfx.circfill(334, 118, 104, C.moon[3]);
    gfx.circfill(334, 118, 98, C.moon[4]);
    gfx.circfill(300, 80, 12, C.moon[3]);
    gfx.circfill(410, 60, 16, C.moon[3]);
    gfx.circfill(430, 140, 9, C.moon[3]);
    gfx.circfill(288, 130, 8, C.moon[3]);
    // The museum's roofs
    const roof = (x: number, w: number, y: number, c: number) => {
        gfx.polyfill([x, 270, x + 8, y, x + w - 8, y, x + w, 270], c);
    };
    roof(-20, 150, 206, C.moon[0]);
    roof(100, 120, 222, C.cap[0]);
    roof(396, 120, 210, C.moon[0]);
    for (const [x, y] of [
        [20, 226],
        [48, 226],
        [76, 226],
        [128, 238],
        [156, 238],
        [184, 238],
        [432, 230],
        [456, 230],
    ]) {
        gfx.rectfill(x, y, x + 8, y + 14, C.ink[0]);
        if ((x * 7) % 5 < 2) gfx.rectfill(x + 1, y + 1, x + 7, y + 13, C.gold[3]);
        gfx.rectfill(x + 4, y, x + 4, y + 14, C.ink[0]);
    }
    gfx.rectfill(0, 252, W, H, C.ink[0]);
    // The three cousins: Mavee and Rory look out from behind her
    const cousin = (k: string, x: number, sway: number) =>
        pic(k, x - A[k][2] / 2, H - A[k][3] - 4 + Math.round(Math.sin(t * 1.4 + sway) * 1.5));
    cousin('title_m', 236, 2);
    cousin('title_r', 435, 4);
    cousin('title', 331, 0);
    gfx.rectfill(0, 262, W, H, C.ink[0]);
    // The name of the game, in two lines
    gfx.font('xl', 'mavee', 'bold');
    const s = 3;
    for (const [word, y] of [
        ['Puppy', 8],
        ['Capers', 54],
    ] as [string, number][]) {
        for (const d of [4, 3, 2]) gfx.print(word, 20 + d, y + d, C.ruby[0], s);
        for (const [i, j] of [
            [-2, 0],
            [2, 0],
            [0, -2],
            [0, 2],
            [-1, -1],
            [1, 1],
            [1, -1],
            [-1, 1],
        ])
            gfx.print(word, 20 + i, y + j, C.ink[0], s);
        gfx.print(word, 20, y, C.pink[3], s);
    }
    gfx.font('md', 'mavee');
    ['A famous French museum.', 'Six gems to steal.', 'Three minutes.'].forEach((l, i) =>
        text(l, 24, 118 + i * 14, C.moon[5]),
    );
    gfx.font('md', 'mavee', 'bold');
    text('Can they pull it off?', 24, 162, C.gold[4]);
    if (Math.floor(t * 1.6) % 3) text(go(), 24, 187, C.glow[2]);
    gfx.font('sm', 'mavee');
    if (best) text(`Best haul: ${best}`, 24, 205, C.gold[4]);
}
export function drawTalk(): void {
    const [who, mood, words, shows] = TALK[night.line],
        left = who === 'Ruby';
    if (shows) {
        // A photo from Mavee's file
        const x = W - 122,
            y = 62;
        gfx.rectfill(x + 3, y + 3, x + 87, y + 101, C.ink[0]);
        gfx.rectfill(x, y, x + 84, y + 98, C.paper[3]);
        gfx.rectfill(x + 6, y + 6, x + 78, y + 78, C.moon[3]);
        pic(`b_${shows}`, x + 6, y + 7);
        gfx.font('sm', 'mavee', 'bold');
        gfx.print(
            'Cousin Rory',
            x + 42 - Math.round(gfx.textWidth('Cousin Rory') / 2),
            y + 84,
            C.ink[1],
        );
    }
    gfx.rectfill(0, 196, W, H, C.ink[1]);
    gfx.rectfill(0, 195, W, 195, C.pink[1]);
    pic(
        left ? `b_ruby_${mood}` : who === 'Rory' ? 'b_rory' : `b_mavee_${mood}`,
        left ? 8 : W - 80,
        198,
    );
    gfx.font('md', 'mavee', 'bold');
    gfx.print(who, left ? 92 : 20, 204, left ? C.pink[2] : who === 'Rory' ? C.fawn[4] : C.tan[2]);
    gfx.font('md', 'mavee');
    gfx.printWrapped(
        words.slice(0, Math.floor(night.chars)),
        left ? 92 : 20,
        219,
        W - 116,
        C.cream[2],
    );
    gfx.font('sm', 'mavee');
    const s = night.chars >= words.length ? go() : '';
    gfx.print(s, left ? W - 14 - gfx.textWidth(s) : 20, 257, C.coat[3]);
}
export function drawHud(): void {
    const n = night,
        low = n.left < 60 && n.started;
    gems.forEach((g, i) => {
        gfx.rectfill(6 + i * 16, 5, 19 + i * 16, 19, C.ink[1]);
        pic(n.bag.includes(g.id) ? `gem_${g.id}` : 'nogem', 6 + i * 16, 6);
    });
    // The clock, and how Mavee feels about it
    gfx.rectfill(W / 2 - 32, 3, W / 2 + 32, 21, C.ink[1]);
    gfx.rect(W / 2 - 33, 2, W / 2 + 33, 22, low ? C.glow[4] : C.gold[3]);
    gfx.font('lg', 'mavee', 'bold');
    const s = clock(n.left);
    gfx.print(
        s,
        W / 2 - Math.round(gfx.textWidth(s) / 2) + 9,
        5,
        low && Math.floor(n.t * 3) & 1 ? C.glow[4] : C.glow[0],
    );
    const d = A.driver;
    gfx.sspr(
        d[0] + 6,
        d[1],
        20,
        21,
        W / 2 - 30,
        (n.duck ? 9 : 0) + (low && Math.floor(n.t * 6) & 1 ? 1 : 2),
        20,
        n.duck ? 11 : 19,
    );
    if (n.visit) drawVisit();
    gfx.rectfill(W - 65 - (n.key ? 22 : 0), 4, W - 3, 20, C.ink[1]);
    for (let i = 0; i < 3; i++) {
        if (i >= n.bread) gfx.fillp(0x8421);
        pic('baguette', W - 24 - i * 19, 7);
        gfx.fillp();
    }
    if (n.key) pic('key', W - 84, 8);
    gfx.font('sm', 'mavee');
    if (n.roomT > 0 && n.room) text(n.room, 8, 26, C.gold[5]);
    if (n.sayT > 0) {
        gfx.font('md', 'mavee');
        const most = thumbs.on ? 270 : 330,
            w = Math.min(most, gfx.textWidth(n.say)),
            h = gfx.textWrapHeight(n.say, most + 2),
            x = Math.round(((thumbs.on ? 364 : W) - w) / 2) + 14,
            y = H - 14 - h;
        gfx.rectfill(x - 34, y - 6, x + w + 9, y + h + 5, C.ink[1]);
        gfx.rect(
            x - 35,
            y - 7,
            x + w + 10,
            y + h + 6,
            n.who === 'Ruby' ? C.pink[1] : n.who === 'Rory' ? C.glow[7] : C.tan[1],
        );
        const k = n.who === 'Ruby' ? 'r_sly' : n.who === 'Rory' ? 'o_down0' : 'driver';
        const b = A[k];
        gfx.sspr(b[0] + 4, b[1], 24, 22, x - 31, y + Math.round(h / 2) - 12, 24, 22);
        gfx.printWrapped(n.say, x, y, most + 2, C.cream[2]);
    } else if (!n.started) {
        gfx.font('sm', 'mavee');
        mid(
            thumbs.on
                ? 'Left thumb: walk, further out to run'
                : 'Arrows or WASD: walk  Shift: run, which guards hear   Q: throw a baguette  Tab or C: plan',
            W / 2,
            H - 12,
            C.cream[2],
        );
    }
    if (thumbs.on) {
        for (const b of BUTTONS) {
            if (b.k === 'duck' && (!n.visit || n.duck)) continue;
            gfx.fillp(0xa5a5);
            gfx.circfill(b.x, b.y, b.r, C.ink[1]);
            gfx.fillp();
            gfx.circ(b.x, b.y, b.r, C.cream[0]);
            gfx.font('xs');
            gfx.print(b.t, b.x - Math.round(gfx.textWidth(b.t) / 2), b.y - 2, C.cream[3]);
        }
        if (thumbs.slot >= 0) {
            gfx.circ(thumbs.x, thumbs.y, 28, C.cream[0]);
            gfx.circfill(thumbs.kx, thumbs.ky, 10, C.cream[0]);
        }
    }
}
/** A guard at the car: how sure he is, and what to press */
function drawVisit(): void {
    const n = night,
        g = guards.find((q) => q.street)!,
        at = g.doing === 'sniff',
        x = W / 2 - 84,
        hot = !n.duck && Math.floor(n.t * 4) & 1;
    gfx.rectfill(x, 26, x + 168, 50, C.ink[1]);
    gfx.rect(x - 1, 25, x + 169, 51, n.duck ? C.glow[7] : hot ? C.glow[4] : C.glow[2]);
    const b = A.g_down0;
    gfx.sspr(b[0] + 3, b[1], 26, 25, x + 2, 26, 26, 25);
    gfx.font('sm', 'mavee');
    gfx.print(at ? 'A guard is at the car' : 'A guard is going to the car', x + 32, 29, C.cream[2]);
    gfx.font('sm', 'mavee', 'bold');
    gfx.print(
        n.duck ? 'Mavee is down. Shh...' : thumbs.on ? 'Tap DUCK!' : 'R: Duck, cuz!',
        x + 32,
        39,
        n.duck ? C.glow[7] : C.glow[2],
    );
    gfx.font('sm', 'mavee');
    if (!n.duck) {
        gfx.rectfill(x + 122, 41, x + 163, 46, C.ink[0]);
        gfx.rectfill(x + 123, 42, x + 123 + 39 * Math.min(1, n.scent), 45, C.glow[4]);
    }
}
/** The plan Mavee drew, in blue */
export function drawPlan(): void {
    const S = 4,
        X = Math.round((W - GW * S) / 2),
        Y = 28;
    gfx.rectfill(X - 12, Y - 22, X + GW * S + 11, Y + GH * S + 8, C.moon[4]);
    gfx.rectfill(X - 11, Y - 21, X + GW * S + 10, Y + GH * S + 7, C.moon[1]);
    for (let y = 0; y < GH; y++)
        for (let x = 0; x < GW; x++)
            if (free(x, y))
                gfx.rectfill(
                    X + x * S,
                    Y + y * S,
                    X + x * S + S - 1,
                    Y + y * S + S - 1,
                    y >= 48 ? C.moon[2] : C.moon[3],
                );
    for (const p of plinths)
        gfx.rectfill(X + p.cx * S, Y + p.cy * S, X + p.cx * S + 7, Y + p.cy * S + 3, C.moon[5]);
    for (const d of doors)
        if (!d.open)
            gfx.rectfill(
                X + d.cx * S,
                Y + d.cy * S,
                X + d.cx * S + 11,
                Y + d.cy * S + 3,
                d.k === 'gate' ? C.gold[4] : C.wood[4],
            );
    gfx.font('xs');
    for (const r of ROOMS)
        if (r.name) gfx.print(r.name.toUpperCase(), X + r.x0 * S + 2, Y + r.y0 * S + 2, C.moon[5]);
    for (const g of gems)
        if (!night.bag.includes(g.id))
            pic(`gem_${g.id}`, X + (g.thing.x / 16) * S - 6, Y + (g.thing.y / 16) * S - 9);
    gfx.rectfill(
        X + (LEVER.x / 16) * S - 1,
        Y + (LEVER.y / 16) * S - 3,
        X + (LEVER.x / 16) * S + 2,
        Y + (LEVER.y / 16) * S + 1,
        C.glow[4],
    );
    gfx.print('SWITCH', X + (LEVER.x / 16) * S - 9, Y + (LEVER.y / 16) * S + 18, C.glow[6]);
    gfx.rectfill(
        X + (CAR.x / 16) * S - 10,
        Y + (CAR.y / 16) * S - 7,
        X + (CAR.x / 16) * S + 9,
        Y + (CAR.y / 16) * S - 2,
        C.car[3],
    );
    gfx.print('CAR', X + (CAR.x / 16) * S + 14, Y + (CAR.y / 16) * S - 7, C.car[4]);
    {
        const r = guards.find((g) => g.rory)!,
            x = X + (r.x / 16) * S,
            y = Y + (r.y / 16) * S;
        gfx.rectfill(x - 2, y - 3, x + 1, y, C.glow[7]);
        gfx.print('RORY', x - 7, y - 10, C.glow[7]);
    }
    if (Math.floor(night.t * 4) & 1)
        pic('bow', X + (ruby.x / 16) * S - 6, Y + (ruby.y / 16) * S - 6);
    gfx.font('sm', 'mavee', 'bold');
    gfx.print("Mavee's plan", X, Y - 15, C.moon[5]);
    gfx.font('sm', 'mavee');
    const s = 'White: plinths to pose on. The clock runs on!';
    gfx.print(s, X + GW * S - gfx.textWidth(s), Y - 15, C.moon[4]);
}
let sepia: number[] | null = null;
/** The morning's front page */
export function drawPaper(record: boolean): void {
    const n = night,
        loot = total(),
        all = n.bag.length === gems.length,
        won = n.ending === 'away';
    gfx.cls(C.ink[1]);
    for (let i = 0; i < 12; i++) {
        gfx.fillp(0x8421);
        gfx.rectfill(i * 44, 0, i * 44 + 20, H, C.wood[0]);
        gfx.fillp();
    }
    const X = 74,
        w = 332;
    gfx.rectfill(X + 4, 8, X + w + 4, H - 2, C.ink[0]);
    gfx.rectfill(X, 5, X + w, H - 6, C.paper[2]);
    gfx.rect(X, 5, X + w, H - 6, C.paper[1]);
    const ink = C.ink[1],
        grey = C.paper[0];
    gfx.font('lg', 'mavee', 'bold');
    const name = 'Le Petit Museau';
    gfx.print(name, X + (w - gfx.textWidth(name)) / 2, 11, ink);
    gfx.line(X + 10, 30, X + w - 10, 30, ink);
    gfx.font('xs');
    gfx.print('MORNING EDITION', X + 12, 33, grey);
    const price = 'PRICE: ONE BISCUIT';
    gfx.print(price, X + w - 12 - gfx.textWidth(price), 33, grey);
    gfx.line(X + 10, 40, X + w - 10, 40, ink);
    const head = !won
        ? n.ending === 'mavee'
            ? 'Getaway Driver Nabbed!'
            : n.ending === 'caught'
              ? 'Burglar Collared!'
              : 'Thief Misses Her Lift'
        : all
          ? 'Museum Licked Clean!'
          : n.bag.includes('ruby')
            ? "Queen Corgi's Ruby Is Gone!"
            : 'Gems Vanish in the Night';
    gfx.font('xl', 'mavee', 'bold');
    const k = gfx.textWidth(head) > w - 20 ? 'lg' : 'xl';
    gfx.font(k, 'mavee', 'bold');
    gfx.print(head, X + (w - gfx.textWidth(head)) / 2, k === 'xl' ? 45 : 49, ink);
    // Her picture, in the browns of newsprint
    if (!sepia) {
        const tone = [ink, C.coat[2], C.paper[0], C.paper[1], C.paper[3]];
        sepia = RGB.map(
            (c) =>
                tone[
                    Math.min(
                        4,
                        Math.floor(
                            ((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 44,
                        ),
                    )
                ],
        );
    }
    gfx.rectfill(X + 12, 74, X + 91, 148, C.paper[1]);
    sepia.forEach((c, i) => i && gfx.pal(i, c));
    pic(
        n.ending === 'mavee'
            ? 'b_mavee_worried'
            : n.ending === 'caught'
              ? 'b_guard'
              : `b_ruby_${won ? 'sly' : 'worried'}`,
        X + 16,
        76,
    );
    gfx.pal();
    gfx.rect(X + 12, 74, X + 91, 148, ink);
    gfx.font('sm', 'mavee');
    const body =
        n.ending === 'mavee'
            ? 'A corgi was found at the wheel of a teal car last night, smiling. "I am only double-parked," he said. His cousin walked home, very cross, with her bow perfectly straight.'
            : n.ending === 'caught'
              ? 'A cavapoo with a pink bow was led away last night. "A misunderstanding," she said. "I was only admiring them. With my paws." A teal car was seen waiting to the very last minute. Officer Rory, on duty, "saw nothing".'
              : n.ending === 'left'
                ? 'At the stroke of three minutes a teal car left the museum, slowly, its driver, thought to be her cousin, looking back twice. A small burglar was found on the pavement with her bow perfectly straight.'
                : `${all ? 'Every gem in the museum is' : n.bag.length === 1 ? 'One gem is' : `${n.bag.length} gems are`} missing this morning. In ${n.bag.length === 1 ? 'its' : 'their'} place: a card with a pink bow. ${n.seen === 0 ? 'Nobody saw a thing.' : n.seen === 1 ? 'One guard speaks of "a very fluffy lady".' : `Guards gave chase ${n.seen} times, and lost.`} Officer Rory, ${n.helped ? 'who kept bumping into people' : 'on duty all night'}, "saw nothing".`;
    gfx.printWrapped(body, X + 100, 75, w - 112, ink);
    gfx.line(X + 10, 156, X + w - 10, 156, ink);
    gems.forEach((g, i) => {
        const x = X + 12 + (i % 2) * 140,
            right = i % 2 ? 168 : 134,
            y = 162 + ((i / 2) | 0) * 14,
            got = n.bag.includes(g.id);
        gfx.rectfill(x - 1, y - 1, x + 12, y + 11, C.ink[1]);
        pic(got ? `gem_${g.id}` : 'nogem', x, y);
        gfx.print(g.name, x + 16, y + 1, got ? ink : grey);
        const m = got ? money(g.worth) : '-';
        gfx.print(m, x + right - gfx.textWidth(m), y + 1, got ? ink : grey);
    });
    gfx.line(X + 10, 206, X + w - 10, 206, ink);
    gfx.font('md', 'mavee', 'bold');
    gfx.print(won ? `Haul: ${money(loot)}` : 'Haul: 0 F', X + 14, 211, C.wine[2]);
    const rank = !won
        ? n.ending === 'mavee'
            ? 'Rank: In need of a driver'
            : n.ending === 'caught'
              ? 'Rank: In the doghouse'
              : 'Rank: Pedestrian'
        : all && !n.seen
          ? 'Rank: Ghost with a bow'
          : all
            ? 'Rank: Legend of France'
            : n.bag.includes('ruby')
              ? 'Rank: Lady burglar'
              : n.bag.length > 2
                ? 'Rank: Cat burglar (sorry)'
                : 'Rank: Window shopper';
    gfx.print(rank, X + w - 14 - gfx.textWidth(rank), 211, C.wine[2]);
    gfx.font('sm', 'mavee');
    gfx.print(
        `Inside: ${clock(NIGHT - n.left)}   Seen: ${n.seen}   Baguettes: ${n.thrown}   Poses: ${n.posed}`,
        X + 14,
        228,
        ink,
    );
    if (record) {
        gfx.font('sm', 'mavee', 'bold');
        gfx.print('New best!', X + w - 14 - gfx.textWidth('New best!'), 228, C.pink[1]);
        gfx.font('sm', 'mavee');
    }
    const s = thumbs.on ? 'Tap to try another night' : 'Enter: another night';
    if (Math.floor(n.t * 1.6) % 3) gfx.print(s, X + (w - gfx.textWidth(s)) / 2, 245, grey);
}
