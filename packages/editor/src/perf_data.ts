// ─── What the game's frames took ─────────────────────────────────────────────
//
// The numbers of the panel's PERFORMANCE page, with no engine calls: perf.ts
// feeds them the frames the game ran and perf_page.ts draws them. A frame's
// time is that of the game's code: its _update, its _fixedUpdate steps and
// its _draw. Each is kept three ways: as it is now, on average, and at its
// worst since the numbers were last reset. "Now" is the mean over half a
// second of the game's time, so that it can be read: a number that changes
// with every frame cannot. The frames a second are the engine's own count
// over a whole second, as it stood at each frame: its average and its worst
// are of that count, so the fewest is never more than the average. The last
// frames are kept one by one for the graph.

/** One frame of the game, as dev.gameFrames gives it. */
export interface FrameTimes {
    frame: number;
    /** The seconds it lasted for the game. */
    dt: number;
    /** The engine's count of the game's frames over the last whole second, as it ended; 0 in its first. */
    fps: number;
    /** The milliseconds its fixed steps, its _update and its _draw took. */
    fixed: number;
    update: number;
    draw: number;
    /** The milliseconds of each marker that was ended in it, by name. */
    markers: Record<string, number>;
}

/** A number as it is now, on average and at its worst. */
export interface Stat {
    now: number;
    avg: number;
    worst: number;
}

/** A marker of the game's own: sys.perfBegin and sys.perfEnd. */
export interface MarkerStat {
    name: string;
    avg: number;
    worst: number;
}

/** The parts of a frame, in the order they are stacked and listed. */
export const PARTS = ['update', 'fixed', 'draw'] as const;
export type Part = (typeof PARTS)[number];

/** How many of the last frames are kept for the graph. */
export const GRAPH_FRAMES = 512;

/** The seconds of the game's time that "now" is the mean over. */
export const NOW_SPAN = 0.5;

/** The most markers that are told apart: a name made anew each frame would go on for ever. */
export const MOST_MARKERS = 32;

/** One series: its sum since the reset, its worst, and the half second being counted. */
interface Series {
    sum: number;
    worst: number;
    now: number;
    spanSum: number;
}

function newSeries(): Series {
    return { sum: 0, worst: 0, now: 0, spanSum: 0 };
}

/** The numbers of a run of frames. */
export class Perf {
    /** The frames counted since the reset. */
    count = 0;
    /** The frames a second the game asks for; 0 before the first frame. */
    target = 0;
    private total = newSeries();
    private parts: Record<Part, Series> = {
        update: newSeries(),
        fixed: newSeries(),
        draw: newSeries(),
    };
    private spanCount = 0;
    private spanTime = 0;
    private spans = 0;
    private fpsNow = 0;
    private fpsWorst = 0;
    private fpsSum = 0;
    private fpsCount = 0;
    private markers = new Map<string, { sum: number; count: number; worst: number }>();
    /** The last frames, three numbers each in the order of PARTS; `next` is where the next goes. */
    private graph = new Float32Array(GRAPH_FRAMES * PARTS.length);
    private next = 0;

    /** Count frames the game ran, oldest first. `target` is the frames a second it asks for. */
    take(frames: readonly FrameTimes[], target: number): void {
        this.target = target;
        for (const frame of frames) {
            const whole = frame.update + frame.fixed + frame.draw;
            this.add(this.total, whole);
            for (const part of PARTS) this.add(this.parts[part], frame[part]);
            PARTS.forEach((part, at) => {
                this.graph[this.next * PARTS.length + at] = frame[part];
            });
            this.next = (this.next + 1) % GRAPH_FRAMES;
            for (const name in frame.markers) {
                let marker = this.markers.get(name);
                if (!marker) {
                    if (this.markers.size >= MOST_MARKERS) continue;
                    marker = { sum: 0, count: 0, worst: 0 };
                    this.markers.set(name, marker);
                }
                marker.sum += frame.markers[name];
                marker.count += 1;
                marker.worst = Math.max(marker.worst, frame.markers[name]);
            }
            this.count += 1;
            this.spanCount += 1;
            this.spanTime += frame.dt;
            if (this.spanTime >= NOW_SPAN) this.endSpan();
            if (frame.fps > 0) {
                this.fpsNow = frame.fps;
                this.fpsWorst = this.fpsCount > 0 ? Math.min(this.fpsWorst, frame.fps) : frame.fps;
                this.fpsSum += frame.fps;
                this.fpsCount += 1;
            }
        }
    }

    private add(series: Series, ms: number): void {
        series.sum += ms;
        series.spanSum += ms;
        series.worst = Math.max(series.worst, ms);
    }

    /** Half a second has been counted: its means are what the numbers are now. */
    private endSpan(): void {
        for (const series of [this.total, ...PARTS.map((part) => this.parts[part])]) {
            series.now = series.spanSum / this.spanCount;
            series.spanSum = 0;
        }
        this.spans += 1;
        this.spanCount = 0;
        this.spanTime = 0;
    }

    private statOf(series: Series): Stat {
        // In the first half second, the mean so far
        const now =
            this.spans > 0 ? series.now : this.spanCount > 0 ? series.spanSum / this.spanCount : 0;
        return { now, avg: this.count > 0 ? series.sum / this.count : 0, worst: series.worst };
    }

    /** The milliseconds a frame's code takes: all of it, or one part. */
    stat(part?: Part): Stat {
        return this.statOf(part ? this.parts[part] : this.total);
    }

    /** The frames a second: `worst` is the fewest. 0 for one that is not known yet. */
    fps(): Stat {
        return {
            now: this.fpsNow,
            avg: this.fpsCount > 0 ? this.fpsSum / this.fpsCount : 0,
            worst: this.fpsWorst,
        };
    }

    /** The game's own markers, in the order they were first ended. */
    markerStats(): MarkerStat[] {
        return [...this.markers].map(([name, one]) => ({
            name,
            avg: one.sum / one.count,
            worst: one.worst,
        }));
    }

    /** The milliseconds a frame may take at the rate the game asks for; 0 when it asks for none. */
    budget(): number {
        return this.target > 0 ? 1000 / this.target : 0;
    }

    /** How many of the last frames the graph has: no more than `most`. */
    graphCount(most = GRAPH_FRAMES): number {
        return Math.max(0, Math.min(this.count, GRAPH_FRAMES, most));
    }

    /** A part of one of the last frames: `back` 0 is the newest, 1 the one before. */
    graphAt(back: number, part: number): number {
        const at = (this.next - 1 - back + 2 * GRAPH_FRAMES) % GRAPH_FRAMES;
        return this.graph[at * PARTS.length + part];
    }

    /** The longest of the last `count` frames. */
    graphWorst(count: number): number {
        let worst = 0;
        for (let back = 0; back < count; ++back) {
            let whole = 0;
            for (let part = 0; part < PARTS.length; ++part) whole += this.graphAt(back, part);
            worst = Math.max(worst, whole);
        }
        return worst;
    }

    /** These numbers as they are now, to keep while the game runs on. */
    copy(): Perf {
        const out = new Perf();
        Object.assign(out, this);
        out.total = { ...this.total };
        out.parts = {
            update: { ...this.parts.update },
            fixed: { ...this.parts.fixed },
            draw: { ...this.parts.draw },
        };
        out.markers = new Map([...this.markers].map(([name, one]) => [name, { ...one }]));
        out.graph = this.graph.slice();
        return out;
    }
}

/** A time in milliseconds as the page writes it: 8.4, 21.3, 104. */
export function msText(ms: number): string {
    return ms >= 99.95 ? String(Math.round(ms)) : ms.toFixed(1);
}

/** Frames a second as the page writes them; a dash for a count that is not known yet. */
export function fpsText(fps: number): string {
    return fps > 0 ? String(Math.round(fps)) : '-';
}

/** The memory the game's code has: `6.2 of 64 MB`. */
export function memoryText(used: number, limit: number): string {
    const mb = 1024 * 1024;
    const most = limit / mb;
    return `${(used / mb).toFixed(1)} of ${Number.isInteger(most) ? most : most.toFixed(1)} MB`;
}
