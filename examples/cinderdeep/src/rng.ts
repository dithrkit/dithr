// A seeded random number generator, so that a seed always makes the same dungeon.
// math.rnd stays for what only looks random, such as a flicker, so that drawing
// never changes what the dungeon will be.

export class Rng {
    private state: number;

    constructor(seed: number) {
        this.state = seed >>> 0;
    }

    /** A number from 0 up to 1 (mulberry32). */
    next(): number {
        this.state = (this.state + 0x6d2b79f5) >>> 0;
        let t = this.state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** A whole number from 0 to n - 1. */
    int(n: number): number {
        return Math.floor(this.next() * n);
    }

    /** A whole number from lo to hi, both included. */
    range(lo: number, hi: number): number {
        return lo + this.int(hi - lo + 1);
    }

    chance(p: number): boolean {
        return this.next() < p;
    }

    pick<T>(items: T[]): T {
        return items[this.int(items.length)];
    }
}

/** A number from a seed's text (FNV-1a). */
export function hashText(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/** A number from a cell's place, for choices that need no state, such as a wall's moss. */
export function hashCell(x: number, y: number, salt: number): number {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
}
