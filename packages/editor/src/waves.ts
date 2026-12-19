// ─── A wave of one's own ─────────────────────────────────────────────────────
//
// What a cart's own waves are made of, with nothing of the editor's:
// tests/js/test_waves.js runs it alone. A wave is one turn in 64 steps, each
// from -127 to 127, where 127 is the peak of the engine's triangle: the
// loudness of a wave is its height.

/** A wave: its steps, and its name, which is only for the editor. */
export interface Wave {
    steps: number[];
    name: string;
}

/** The engine's own waves are 0 to 7, the cart's are the 8 after those. */
export const OWN_FIRST = 8;
export const OWN_COUNT = 8;
export const WAVE_STEPS = 64;
export const STEP_MAX = 127;

/** A wave with nothing drawn, which is silent. */
export function emptyWave(): Wave {
    return { steps: new Array(WAVE_STEPS).fill(0), name: '' };
}

/** Whether nothing is drawn. */
export function isFlat(steps: readonly number[]): boolean {
    return steps.every((step) => step === 0);
}

export function sameWave(a: Wave, b: Wave): boolean {
    return a.name === b.name && a.steps.every((step, at) => step === b.steps[at]);
}

/** A step for a height, kept in its range. */
export function toStep(value: number): number {
    // `|| 0`: a -0 would not be the same as the 0 the file gives back
    return Math.max(-STEP_MAX, Math.min(STEP_MAX, Math.round(value))) || 0;
}

/**
 * What a wave can be started from, each from -0.5 to 0.5 as the engine gives it
 * (dtr_synth_waveform): a copy of one of its waves sounds like it.
 */
export const SHAPES: { name: string; at: (phase: number) => number }[] = [
    { name: 'triangle', at: (p) => (1 - Math.abs(4 * p - 2)) / 2 },
    { name: 'saw', at: (p) => 0.653 * (p < 0.5 ? p : p - 1) },
    { name: 'tiltsaw', at: (p) => (p < 0.875 ? p / 0.875 : (1 - p) / 0.125) - 0.5 },
    { name: 'square', at: (p) => (p < 0.5 ? 0.25 : -0.25) },
    { name: 'pulse', at: (p) => (p < 0.316 ? 0.25 : -0.25) },
    {
        name: 'organ',
        at: (p) => (p < 0.5 ? 3 - Math.abs(24 * p - 6) : 1 - Math.abs(16 * p - 12)) / 9,
    },
    { name: 'sine', at: (p) => Math.sin(2 * Math.PI * p) / 2 },
];

/** The steps of a shape. */
export function shapeSteps(shape: number): number[] {
    const { at } = SHAPES[shape];
    return Array.from({ length: WAVE_STEPS }, (_, step) =>
        toStep(at(step / WAVE_STEPS) * 2 * STEP_MAX),
    );
}

/** The steps with the edges taken off: each goes toward those beside it. The last is beside the first. */
export function smooth(steps: readonly number[]): number[] {
    const count = steps.length;
    return steps.map((step, at) =>
        toStep((steps[(at + count - 1) % count] + 2 * step + steps[(at + 1) % count]) / 4),
    );
}

/** A picture of a wave, `wide` across: how far from the top each pixel is, 0 to `high`. */
export function wavePicture(steps: readonly number[], wide: number, high: number): number[] {
    return Array.from({ length: wide }, (_, x) => {
        const at = Math.round((x * (steps.length - 1)) / (wide - 1));
        return Math.round(((STEP_MAX - steps[at]) * high) / (2 * STEP_MAX));
    });
}

/** A wave as an entry of sfx.json, between the sounds. */
export interface WaveEntry {
    w: number;
    v: number[];
    nm?: string;
}

/** A wave for the file, or null for one that is as a new one is. */
export function waveEntry(number: number, wave: Wave): WaveEntry | null {
    if (isFlat(wave.steps) && !wave.name) return null;
    const entry: WaveEntry = { w: number, v: wave.steps };
    if (wave.name) entry.nm = wave.name;
    return entry;
}

/** Read an entry of sfx.json as a wave: its number and the wave, or null when it is none. */
export function readWave(entry: any): { number: number; wave: Wave } | null {
    const number = entry?.w;
    const steps = entry?.v;

    if (!Number.isInteger(number) || number < OWN_FIRST || number >= OWN_FIRST + OWN_COUNT) {
        return null;
    }
    if (!Array.isArray(steps) || steps.length !== WAVE_STEPS) return null;
    if (!steps.every((step) => Number.isInteger(step) && Math.abs(step) <= STEP_MAX)) return null;
    return {
        number,
        wave: { steps: [...steps], name: typeof entry.nm === 'string' ? entry.nm : '' },
    };
}
