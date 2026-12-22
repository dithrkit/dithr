// ─── The panel's PERFORMANCE page ────────────────────────────────────────────
//
// What the frames of the game take. Nothing is measured until it is asked
// for: START, on the page while it is empty or in its head, begins with the
// game's next frame, and from then the frames are read from the host each
// frame of the editor's (samplePerf) whether or not the page shows. STOP
// leaves the numbers as they are. Measuring is off again when the editor starts.
//
// At the left the last frames are drawn, a bar each, stacked from the time of
// _update, of the _fixedUpdate steps and of _draw, with a line at the time one
// frame may take at the game's rate. At the right is a table of the same as it
// is now, on average and at its worst (perf_data.ts), the frames a second, the
// memory the game's code has, and the game's own markers (sys.perfBegin,
// sys.perfEnd).
//
// While it is measured, another game starts the numbers anew, and a game that
// stands still, or is gone, leaves its last numbers, dimmed, with a line that
// says so. RESET counts the averages and the worst from now.

import { UI_BLUE, UI_ORANGE, UI_PINK } from './config.js';
import { PARTS, Perf, fpsText, memoryText, msText } from './perf_data.js';
import * as kit from './uikit/index.js';

/** The colour of each part of a frame, in the order of PARTS. */
const PART_COLS = [UI_ORANGE, UI_PINK, UI_BLUE];

/** What the table says of each part when the pointer rests on it. */
const PART_TIPS = [
    'The time _update takes',
    'The time the _fixedUpdate steps of a frame take',
    'The time _draw takes',
];

/** A bar of the graph: how wide. */
const BAR_W = 2;

/** The table: the characters of a name and of a number, and the room at its sides. */
const NAME_CHARS = 9;
const NUM_CHARS = 6;
const ROW_PAD = 4;

/** The seconds between two counts of the game's memory: counting walks all it holds. */
const MEMORY_EVERY = 1;

/** Whether the game's frames are measured: START was pressed, and STOP not since. */
let measuring = false;

/** The numbers that were measured last: of the game that is playing, or of the last one. */
let live = new Perf();

/** The last frame of the game that was counted, and whether a game was there. */
let lastFrame = 0;
let running = false;

/** The memory the game's code has, in bytes, and when it was last counted. */
let memory: { used: number; limit: number } | null = null;
let memoryAt = -MEMORY_EVERY;

/** The numbers start anew: nothing is counted, and the memory is not known. */
function startAnew(): void {
    live = new Perf();
    memory = null;
    memoryAt = -MEMORY_EVERY;
}

/** While it is measured, count the frames the game has run since the last call. Call once a frame. */
export function samplePerf(): void {
    if (!measuring) return;
    const stats = dev.gameStats();
    if (!stats) {
        running = false;
        return;
    }
    // Another game: its numbers start anew
    if (!running || stats.frame < lastFrame) {
        startAnew();
        lastFrame = 0;
    }
    running = true;
    if (stats.frame === lastFrame) return;
    live.take(dev.gameFrames(lastFrame), stats.target);
    lastFrame = stats.frame;
}

/** The numbers the page shows. */
export function perfShown(): Perf {
    return live;
}

/** Whether the game's frames are measured. */
export function perfMeasuring(): boolean {
    return measuring;
}

/**
 * Start to measure, from the game's next frame and with numbers that start
 * anew, or stop, which leaves the numbers as they are.
 */
export function measurePerf(on: boolean): void {
    if (on && !measuring) {
        const stats = dev.gameStats();
        startAnew();
        running = stats !== null;
        lastFrame = stats ? stats.frame : 0;
    }
    measuring = on;
}

/** Count the averages and the worst from now. */
export function resetPerf(): void {
    live = new Perf();
}

/**
 * What the Game bar says: `60 fps`, with the time of a frame after it while
 * that is measured (`60 fps · 8.4 ms`), or `- fps` when no game is playing.
 */
export function perfBarText(): string {
    const stats = dev.gameStats();
    if (!stats || stats.error !== null) return '- fps';
    const fps = `${fpsText(stats.fps)} fps`;
    return measuring && live.count > 0 ? `${fps} \u00b7 ${msText(live.stat().now)} ms` : fps;
}

/** Why the numbers stand still though they are measured, or nothing while the game runs. */
function stillText(): string {
    if (!measuring) return '';
    const stats = dev.gameStats();
    if (!stats) return 'The game is not running: its last numbers';
    if (stats.error !== null) return 'The game stopped on an error: its last numbers';
    if (dev.pause()) return 'The game is paused: its last numbers';
    return '';
}

/** The table's width: its names, its three numbers and its scroll bar. */
function tableWidth(): number {
    return (NAME_CHARS + 3 * NUM_CHARS) * kit.charW() + 2 * ROW_PAD + kit.MARK_W + kit.size.bar;
}

/** Where the bars of the graph are on a page in `rect`: left of the table, under a line of text. */
export function perfBars(rect: DithrRect): DithrRect {
    return {
        x: rect.x + kit.size.inner,
        y: rect.y + kit.size.line,
        w: rect.w - tableWidth() - 2 * kit.size.inner,
        h: rect.h - kit.size.line - ROW_PAD,
    };
}

/** Draw the last frames in `box`, newest at the right, under a line of text. */
function drawGraph(box: DithrRect, perf: Perf, still: string): void {
    const cap = { x: box.x, y: box.y - kit.size.line, w: box.w, h: kit.size.line };
    const budget = perf.budget();
    const worst = perf.stat().worst;
    const worstText = `worst ${msText(worst)} ms`;

    kit.label(
        { ...cap, w: cap.w - kit.textW(worstText) - kit.size.gap },
        still || (measuring ? 'Frame time' : 'Frame time, stopped'),
        { kind: 'dim' },
    );
    kit.label(cap, worstText, {
        align: 'right',
        col: !still && budget > 0 && worst > budget ? kit.theme.warning : kit.theme.textDim,
    });
    if (box.h < 8) return;
    kit.fill(box, kit.theme.panel);

    const count = perf.graphCount(Math.floor(box.w / BAR_W));
    // One frame's time is two thirds of the way up, unless a frame took longer than fits
    const top = Math.max(budget * 1.5, perf.graphWorst(count), 1);
    const foot = box.y + box.h;
    const rowOf = (ms: number) => foot - Math.min(box.h, Math.round((ms / top) * box.h));

    for (let back = 0; back < count; ++back) {
        const left = box.x + box.w - (back + 1) * BAR_W;
        let sum = 0;
        let under = foot;
        for (let part = 0; part < PARTS.length; ++part) {
            sum += perf.graphAt(back, part);
            const row = rowOf(sum);
            if (row < under) {
                gfx.rectfill(
                    left,
                    row,
                    left + BAR_W - 1,
                    under - 1,
                    still ? kit.theme.held : PART_COLS[part],
                );
            }
            under = row;
        }
    }
    if (budget > 0) {
        const row = rowOf(budget);
        const text = `${msText(budget)} ms \u00b7 one frame`;
        gfx.line(box.x, row, box.x + box.w - 1, row, kit.theme.textDim);
        // Its name, on the panel's colour so that it reads over the bars
        if (row - kit.size.line >= box.y && kit.textW(text) + 4 <= box.w) {
            const name = {
                x: box.x,
                y: row - kit.size.line,
                w: kit.textW(text) + 4,
                h: kit.size.line,
            };
            kit.fill(name, kit.theme.panel);
            kit.label({ ...name, x: name.x + 2 }, text, { kind: 'dim', cut: false });
        }
    }
}

/** One line of the table: a name, a colour for its mark, its three numbers, and its tip. */
interface Row {
    name: string;
    mark?: number;
    /** now, avg, worst; null for none. */
    cells?: (string | null)[];
    /** Text over all three numbers. */
    wide?: string;
    /** Each number is over the time a frame may take. */
    over?: boolean[];
    heading?: boolean;
    tip: string;
}

/** The lines of the table. */
function tableRows(perf: Perf): Row[] {
    const budget = perf.budget();
    const msRow = (name: string, part: number, tip: string): Row => {
        const stat = perf.stat(part < 0 ? undefined : PARTS[part]);
        const vals = [stat.now, stat.avg, stat.worst];
        return {
            name,
            mark: part < 0 ? undefined : PART_COLS[part],
            cells: vals.map(msText),
            over: vals.map((ms) => part < 0 && budget > 0 && ms > budget),
            tip,
        };
    };
    const fps = perf.fps();
    const rows: Row[] = [
        msRow(
            'Frame',
            -1,
            "The time the game's code takes in a frame: _update, the _fixedUpdate steps and _draw",
        ),
        ...PARTS.map((part, at) => msRow(part, at, PART_TIPS[at])),
        {
            name: 'FPS',
            cells: [fps.now, fps.avg, fps.worst].map(fpsText),
            tip: 'Frames a second, counted over a whole second. The worst is the fewest.',
        },
    ];
    if (memory) {
        rows.push({
            name: 'Memory',
            wide: memoryText(memory.used, memory.limit),
            tip: "What the game's code holds, of the most it may: runtime.memoryLimitMB in cart.json",
        });
    }
    const markers = perf.markerStats();
    if (markers.length > 0) {
        rows.push({
            name: 'Markers',
            heading: true,
            tip: 'Your own measurements, from sys.perfBegin and sys.perfEnd in the code',
        });
        for (const one of markers) {
            rows.push({
                name: one.name,
                cells: [null, msText(one.avg), msText(one.worst)],
                tip: `From sys.perfBegin('${one.name}') to sys.perfEnd('${one.name}')`,
            });
        }
    }
    return rows;
}

/** Draw the table in `rect`: its heads stay, its lines scroll. */
function drawTable(rect: DithrRect, perf: Perf, still: string): void {
    const rows = tableRows(perf);
    const numW = NUM_CHARS * kit.charW();
    const head = { x: rect.x, y: rect.y, w: rect.w - kit.size.bar, h: kit.size.line };
    const body = { x: rect.x, y: head.y + head.h, w: rect.w, h: rect.h - head.h };
    // The numbers' columns end at the right, before the scroll bar's room
    const colX = (col: number, box: DithrRect) => box.x + box.w - ROW_PAD - (3 - col) * numW;

    kit.label({ ...head, x: head.x + ROW_PAD }, 'ms', { kind: 'dim' });
    ['now', 'avg', 'worst'].forEach((name, col) => {
        kit.label({ x: colX(col, head), y: head.y, w: numW, h: head.h }, name, {
            kind: 'dim',
            align: 'right',
        });
    });
    if (body.h < kit.size.line) return;
    kit.scrollArea('perfTable', body, rows.length * kit.size.line, (inner) => {
        const box = { x: inner.x, y: inner.y, w: rect.w - kit.size.bar, h: kit.size.line };
        for (const row of rows) {
            const nameX = box.x + ROW_PAD + (row.mark === undefined ? 0 : kit.MARK_W + ROW_PAD);
            const nameEnd = colX(row.cells && row.cells[0] !== null ? 0 : 1, box);
            if (row.mark !== undefined) {
                kit.fill(
                    {
                        x: box.x + ROW_PAD,
                        y: box.y + ((box.h - kit.MARK_W) >> 1),
                        w: kit.MARK_W,
                        h: kit.MARK_W,
                    },
                    still ? kit.theme.held : row.mark,
                );
            }
            kit.label({ x: nameX, y: box.y, w: nameEnd - nameX, h: box.h }, row.name, {
                kind: row.heading || still ? 'dim' : 'plain',
            });
            row.cells?.forEach((cell, col) => {
                if (cell === null) return;
                kit.label({ x: colX(col, box), y: box.y, w: numW, h: box.h }, cell, {
                    align: 'right',
                    col: still
                        ? kit.theme.textDim
                        : row.over?.[col]
                          ? kit.theme.warning
                          : kit.theme.text,
                });
            });
            if (row.wide) {
                kit.label({ x: colX(0, box), y: box.y, w: 3 * numW, h: box.h }, row.wide, {
                    align: 'right',
                    kind: still ? 'dim' : 'plain',
                });
            }
            // A line that is cut by the room's edges has its tip where it shows
            const seen = kit.visible(box);
            if (seen.h > 0) kit.tipOver(seen, row.name, row.tip);
            box.y += box.h;
        }
    });
}

/** Draw the page with no numbers on it: START, or what is waited for. */
function drawNone(rect: DithrRect, disabled: boolean): void {
    // Under four lines the button has the room, and the line that explains has none
    const detail =
        rect.h >= 4 * kit.size.line
            ? "The time the game's frames take is drawn here while it is measured"
            : undefined;

    if (measuring) {
        if (rect.h >= 2 * kit.size.line)
            kit.emptyState('perfNone', rect, 'No frames yet', { detail });
    } else if (rect.h >= kit.size.line + kit.size.gap + kit.size.ctrl) {
        const start = kit.emptyState('perfStart', rect, 'Not measuring', {
            detail,
            button: 'START',
            name: 'Start measuring',
            disabled,
        });
        if (start.pressed) measurePerf(true);
    }
}

/** Draw the PERFORMANCE page in `rect`. */
export function drawPerformance(rect: DithrRect, disabled: boolean): void {
    const perf = perfShown();
    const still = stillText();
    const tableW = tableWidth();

    kit.fill(rect, kit.theme.back);
    if (perf.count === 0) {
        drawNone(rect, disabled);
        return;
    }
    // The memory is counted now and then, and only while the page shows and the game runs
    if (measuring && !still && sys.time() - memoryAt >= MEMORY_EVERY) {
        memory = dev.gameMemory();
        memoryAt = sys.time();
    }
    // The editor is never so narrow that the graph has no room
    drawGraph(perfBars(rect), perf, still);
    drawTable({ x: rect.x + rect.w - tableW, y: rect.y, w: tableW, h: rect.h }, perf, still);
}
