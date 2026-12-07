// ─── Layout ──────────────────────────────────────────────────────────────────
//
// Panel rects for every tab, computed with ui.layout. Each layout is cached
// under a key and rebuilt only when the framebuffer size changes, so callers
// can ask for it every frame.

import { TAB_H, FILE_TAB_H, FOOT_H, LINE_H, GUTTER, CW, MINIMAP_W, SCROLLBAR_W } from './config.js';

/** Rects of a layout, keyed by node id. */
export type Shell = Record<string, DithrRect>;

let fbW = 0;
let fbH = 0;
let screen: DithrRect = { x: 0, y: 0, w: 0, h: 0 };
let cache: Record<string, Shell> = {};

function sync() {
    const w = sys.width();
    const h = sys.height();
    if (w !== fbW || h !== fbH) {
        fbW = w;
        fbH = h;
        screen = ui.rect(0, 0, w, h);
        cache = {};
    }
}

/** The whole framebuffer. */
export function screenRect(): DithrRect {
    sync();
    return screen;
}

/** Lay out `spec()` over the whole framebuffer, reusing the result for `key`. */
export function screenLayout(key: string, spec: () => DithrUiNode): Shell {
    sync();
    let shell = cache[key];
    if (!shell) {
        shell = ui.layout(screen, spec());
        cache[key] = shell;
    }
    return shell;
}

/**
 * The frame most tabs share: the tab bar (`tabs`) on top, `body()` filling the
 * middle and a footer (`footer`) of `footH` pixels at the bottom.
 */
export function tabLayout(key: string, footH: number, body: () => DithrUiNode): Shell {
    return screenLayout(key, () => ({
        dir: 'col',
        children: [
            { id: 'tabs', h: TAB_H },
            { ...body(), grow: 1 },
            { id: 'footer', h: footH },
        ],
    }));
}

/** The tab bar across the top of every tab. */
export function tabBar(): DithrRect {
    return screenLayout('tabbar', () => ({ dir: 'col', children: [{ id: 'tabs', h: TAB_H }] }))
        .tabs;
}

/**
 * The code tab: the open-file tabs, then the editing area (`edit`) split into
 * the line-number `gutter` and the `text` area. The `minimap` and `scrollbar`
 * sit over the right edge of the text area.
 */
export function codeShell(): Shell {
    return tabLayout('code', FOOT_H, () => ({
        dir: 'col',
        children: [
            { id: 'fileTabs', h: FILE_TAB_H },
            {
                id: 'edit',
                dir: 'row',
                grow: 1,
                children: [
                    { id: 'gutter', w: GUTTER * CW },
                    {
                        id: 'text',
                        dir: 'row',
                        grow: 1,
                        justify: 'end',
                        children: [
                            { id: 'minimap', w: MINIMAP_W },
                            { w: 1 },
                            { id: 'scrollbar', w: SCROLLBAR_W },
                        ],
                    },
                ],
            },
        ],
    }));
}

/** Number of text lines that fit in the code editing area. */
export function editRows(): number {
    return Math.floor(codeShell().edit.h / LINE_H);
}

/** Number of characters that fit across the code text area. */
export function editCols(): number {
    return Math.floor(codeShell().text.w / CW);
}

/** A `w` by `h` rect centred on the framebuffer, for dialogs. */
export function centered(w: number, h: number): DithrRect {
    const scr = screenRect();
    return {
        x: scr.x + Math.floor((scr.w - w) / 2),
        y: scr.y + Math.floor((scr.h - h) / 2),
        w,
        h,
    };
}

/** Is the point inside the rect? */
export function inRect(r: DithrRect, x: number, y: number): boolean {
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Fill a rect with a colour. */
export function fillRect(r: DithrRect, col: number): void {
    gfx.rectfill(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1, col);
}
