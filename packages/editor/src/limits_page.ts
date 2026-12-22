// ─── The panel's LIMITS page ─────────────────────────────────────────────────
//
// How much of each of the engine's limits the project uses (limits.ts counts
// it): a line for each, with a bar and `used of most`. A bar is dim while
// there is room, amber from 80% (full included), and red past the limit.
// PROBLEMS lists a limit from 90% on, and one of a map only past it
// (limit_rules.ts, asset_checks.ts).

import {
    LIMIT_NAMES,
    LimitCount,
    limitBarW,
    limitText,
    limitTip,
    limitTone,
} from './limit_rules.js';
import { projectLimits } from './limits.js';
import { st } from './state.js';
import * as kit from './uikit/index.js';

/** The panel's page number of LIMITS. */
export const PAGE_LIMITS = 3;

/** Room at the page's left and right, and above its first line. */
const PAD = 6;

/** How wide a column of limits is at the most. */
const COLUMN_MAX = 460;

/** The characters of a limit's name, and of its count, that a line has room for. */
const NAME_CHARS = 13;
const COUNT_CHARS = 20;

/** Between the bar and the count. */
const BAR_GAP = 6;

/** How tall a bar is. */
const BAR_H = 4;

/** Open the panel on LIMITS. */
export function showLimits(): void {
    st.panelOpen = true;
    st.panelPage = PAGE_LIMITS;
}

/** The colour of a limit's bar, and of its count when it is not plain. */
function toneColour(count: LimitCount): number {
    switch (limitTone(count.used, count.most)) {
        case 'past':
            return kit.theme.error;
        case 'near':
            return kit.theme.warning;
        default:
            return kit.theme.textDim;
    }
}

/** A limit's line in `line`: its name, its bar and its count, with a tip. */
function drawLimit(count: LimitCount, line: DithrRect): void {
    const nameW = NAME_CHARS * kit.charW();
    const countW = COUNT_CHARS * kit.charW();
    const tone = limitTone(count.used, count.most);
    const col = toneColour(count);
    const bar = {
        x: line.x + nameW,
        y: line.y + ((line.h - BAR_H) >> 1),
        w: Math.max(0, line.w - nameW - countW - BAR_GAP),
        h: BAR_H,
    };
    const name = LIMIT_NAMES[count.kind];

    kit.label({ ...line, w: nameW }, name);
    kit.fill(bar, kit.theme.back);
    kit.fill({ ...bar, w: limitBarW(count.used, count.most, bar.w) }, col);
    kit.label({ x: line.x + line.w - countW, y: line.y, w: countW, h: line.h }, limitText(count), {
        align: 'right',
        col: tone === 'room' ? kit.theme.text : col,
    });
    // A line that is cut by the room's edges has its tip where it shows
    const seen = kit.visible(line);
    if (seen.h > 0) kit.tipOver(seen, name, limitTip(count));
}

/** Draw the page in `body`. */
export function drawLimits(body: DithrRect): void {
    const counts = projectLimits();
    const tall = PAD + kit.size.line * (counts.length + 1);

    kit.fill(body, kit.theme.panel);
    kit.scrollArea('limitsPage', body, tall, (inner) => {
        const w = Math.min(inner.w - kit.size.bar - 2 * PAD, COLUMN_MAX);
        const line = { x: inner.x + PAD, y: inner.y + PAD, w, h: kit.size.line };

        kit.label({ ...line }, 'PROJECT', { kind: 'dim' });
        kit.tipOver(
            { ...line },
            'PROJECT',
            'What the project holds, of the most each limit allows',
        );
        for (const count of counts) {
            line.y += kit.size.line;
            drawLimit(count, line);
        }
    });
}
