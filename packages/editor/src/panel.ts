// ─── The panel ───────────────────────────────────────────────────────────────
//
// A drawer above the status bar, the same on every tab: the tab shown makes
// room for it. It opens and shuts with the PANEL button at the right end of
// the status bar, or Mod+J, and never by itself. It has one page so far, the
// CONSOLE (console_panel.ts). Whether it is open is a setting of the
// project's, kept in .dithr/editor.json.

import { st } from './state.js';
import { BG } from './config.js';
import { clearConsole, consoleCounts, drawConsoleList } from './console_panel.js';
import { MOD_NAME, modKey } from './helpers.js';
import { fillRect, panelRect, statusEnd } from './layout.js';
import { questionOpen } from './settings_screen.js';
import * as kit from './uikit/index.js';

/** The pictures of the PANEL button: it opens upwards, and shuts downwards. */
const UP_ICON: kit.Icon = [
    [5, 4, 2],
    [4, 5, 4],
    [3, 6, 6],
    [2, 7, 8],
];
const DOWN_ICON: kit.Icon = [
    [2, 4, 8],
    [3, 5, 6],
    [4, 6, 4],
    [5, 7, 2],
];
const CROSS_ICON: kit.Icon = [
    [3, 3, 1],
    [8, 3, 1],
    [4, 4, 1],
    [7, 4, 1],
    [5, 5, 2],
    [5, 6, 2],
    [4, 7, 1],
    [7, 7, 1],
    [3, 8, 1],
    [8, 8, 1],
];

/** Mod+J opens and shuts the panel. True when it took this frame's keys. */
export function updatePanelKeys(): boolean {
    if (!modKey() || !key.btnp(key.J)) return false;
    st.panelOpen = !st.panelOpen;
    return true;
}

/** Draw the panel, when it is open, and take its presses. */
export function drawPanel(): void {
    const rect = panelRect();
    const head = { x: rect.x, y: rect.y, w: rect.w, h: kit.size.title };
    const body = { x: rect.x, y: rect.y + head.h, w: rect.w, h: rect.h - head.h };
    const top = head.y + ((head.h - kit.size.ctrl) >> 1);
    // A question or the settings have the editor: the panel is only drawn
    const disabled = questionOpen() || st.settingsOpen;

    if (rect.h < head.h) return;
    kit.fill(head, kit.theme.panel);
    // Its top edge, against a tab that is as dark
    gfx.line(head.x, head.y, head.x + head.w - 1, head.y, kit.theme.edge);

    // Its pages, then at the right what the page shown offers, and the cross
    const pages: kit.Tab[] = [{ label: 'CONSOLE', counts: consoleCounts() }];
    kit.tabs(
        'panelPage',
        { x: head.x, y: head.y + 1, w: kit.tabsW(pages), h: head.h - 1 },
        pages,
        0,
        {
            bar: true,
        },
    );

    const shutRect = {
        x: head.x + head.w - kit.size.gap - kit.size.ctrl,
        y: top,
        w: kit.size.ctrl,
        h: kit.size.ctrl,
    };
    const clearW = kit.buttonW('CLEAR');
    const clearRect = {
        x: shutRect.x - kit.size.gap - clearW,
        y: top,
        w: clearW,
        h: kit.size.ctrl,
    };
    const clear = kit.button('consoleClear', clearRect, 'CLEAR', {
        tip: 'Clear what the game and the editor said. Build results stay.',
        disabled,
    });
    const shut = kit.button('panelShut', shutRect, '', {
        icon: CROSS_ICON,
        name: 'Close the panel',
        key: `${MOD_NAME}+J`,
        disabled,
    });
    if (clear.pressed) clearConsole();
    if (shut.pressed) st.panelOpen = false;

    if (body.h > 0) drawConsoleList(body);
    else fillRect(body, BG);
}

/** Draw the right end of the status bar: the PANEL button. */
export function drawPanelButton(): void {
    const end = statusEnd();
    const rect = {
        x: end.x + 4,
        y: end.y + ((end.h - kit.size.ctrl) >> 1),
        w: end.w - 8,
        h: kit.size.ctrl,
    };
    kit.fill(end, kit.theme.bar);
    const pressed = kit.button('panel', rect, 'PANEL', {
        icon: st.panelOpen ? DOWN_ICON : UP_ICON,
        key: `${MOD_NAME}+J`,
        tip: st.panelOpen ? 'Close the panel' : 'Open the panel: the console',
        on: st.panelOpen,
        disabled: questionOpen() || st.settingsOpen,
    }).pressed;
    if (pressed) st.panelOpen = !st.panelOpen;
}
