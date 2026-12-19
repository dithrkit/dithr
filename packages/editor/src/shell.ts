// ─── The shell: the top bar ──────────────────────────────────────────────────
//
// The bar across the top of every tab: the seven tabs, UNDO and REDO and SAVE
// for the tab shown, SAVE ALL, and at the right HELP and SETTINGS. The other
// parts of the shell are the panel and its button on the status bar
// (panel.ts). The bar is made of the kit's controls, so it is drawn, and
// pressed, in the draw; a button's command is taken by the tab's next update
// (commands.ts).

import { st } from './state.js';
import { askCommand } from './commands.js';
import { TAB_CODE, TAB_GAME, TAB_NAMES } from './config.js';
import { FAILED_MARK, PAUSED_MARK, PLAYING_MARK, gameState } from './game.js';
import type { GameState } from './game.js';
import { toggleHelp } from './help_tour.js';
import { MOD_NAME } from './helpers.js';
import { tabBar } from './layout.js';
import { questionOpen, toggleSettings } from './settings_screen.js';
import * as kit from './uikit/index.js';

/** Between the buttons of a group on the bar. */
const BAR_GAP = 2;

/** Whether each tab holds something not saved. */
function unsaved(): boolean[] {
    const code = st.dirty || st.openFiles.some((file, at) => at !== st.fileIdx && file.dirty);
    const sprites = st.sprDirty || st.flagsDirty;
    return [code, st.fontDirty, sprites, st.mapDirty, st.sfxDirty, st.musDirty, false];
}

/** The mark the GAME tab's label carries, and its tip: the game plays, is paused, or failed. */
function gameMark(state: GameState): Partial<kit.Tab> {
    if (state === 'playing')
        return { mark: PLAYING_MARK, markKind: 'good', tip: 'The game is playing' };
    if (state === 'paused')
        return {
            mark: PAUSED_MARK,
            markKind: 'warning',
            tip:
                st.activeTab === TAB_GAME
                    ? 'The game is paused'
                    : 'The game is paused. F6, or its tab, shows it',
        };
    if (state === 'threw')
        return { mark: FAILED_MARK, markKind: 'error', tip: 'The game stopped on an error' };
    if (state === 'notStarted')
        return {
            mark: FAILED_MARK,
            markKind: 'error',
            tip: 'The game did not start: the build has errors',
        };
    return {};
}

/** Show a tab. */
export function showTab(tab: number): void {
    st.activeTab = tab;
    // The sprite canvas hides the pointer while it is over it
    mouse.show();
}

/** Draw the top bar, and take its presses. */
export function drawTopBar(): void {
    const bar = tabBar();
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    const asking = questionOpen();
    // The help or a question over the editor: the tab shown takes no command
    const covered = st.helpOverlay || asking;
    const dirty = unsaved();
    // SAVE saves the file shown, of the code tab's files
    const canSave = st.activeTab === TAB_CODE ? st.dirty : dirty[st.activeTab];
    const game = gameState();

    kit.fill(bar, kit.theme.bar);

    const items: kit.Tab[] = TAB_NAMES.map((name, at) => ({
        label: `${at + 1}:${name}`,
        dot: dirty[at],
        key: `${MOD_NAME}+${at + 1}`,
        ...(at === TAB_GAME ? gameMark(game) : {}),
    }));
    const tabsRect = { x: bar.x, y: bar.y, w: kit.tabsW(items), h: bar.h };
    const picked = kit.tabs('tab', tabsRect, items, st.activeTab, {
        bar: true,
        disabled: asking,
    });
    if (picked.changed) showTab(picked.value);

    // From the left: what changes the tab shown, then what saves
    let left = tabsRect.x + tabsRect.w + kit.size.group;
    const place = (label: string): DithrRect => {
        const rect = { x: left, y: top, w: kit.buttonW(label), h: kit.size.ctrl };
        left += rect.w + BAR_GAP;
        return rect;
    };
    const noEdits = covered || st.activeTab === TAB_GAME;
    const undo = kit.button('top:undo', place('UNDO'), 'UNDO', {
        key: `${MOD_NAME}+Z`,
        tip: 'Take back the last change on this tab',
        disabled: noEdits,
    });
    const redo = kit.button('top:redo', place('REDO'), 'REDO', {
        key: `${MOD_NAME}+Y`,
        tip: 'Make the change again',
        disabled: noEdits,
    });
    left += kit.size.group - BAR_GAP;
    const save = kit.button('top:save', place('SAVE'), 'SAVE', {
        key: `${MOD_NAME}+S`,
        does: 'Save what this tab shows',
        tip: 'Save what this tab shows',
        disabled: covered || !canSave,
    });
    const saveAll = kit.button('top:saveAll', place('SAVE ALL'), 'SAVE ALL', {
        key: `${MOD_NAME}+Shift+S`,
        does: 'Save everything',
        tip: 'Save everything that is not saved',
        disabled: covered,
    });
    if (undo.pressed) askCommand('undo');
    if (redo.pressed) askCommand('redo');
    if (save.pressed) askCommand('save');
    if (saveAll.pressed) askCommand('saveAll');

    // From the right: the settings, then the keys of the tab shown
    const setW = kit.buttonW('SETTINGS');
    const setRect = { x: bar.x + bar.w - 4 - setW, y: top, w: setW, h: kit.size.ctrl };
    const helpW = kit.buttonW('? HELP');
    const helpRect = { x: setRect.x - BAR_GAP - helpW, y: top, w: helpW, h: kit.size.ctrl };
    const help = kit.button('help', helpRect, '? HELP', {
        name: 'HELP',
        key: 'F1',
        does: 'What each part of this tab does',
        key2: `${MOD_NAME}+?`,
        tip: 'What each part of this tab does, and its keys',
        on: st.helpOverlay,
        disabled: asking,
    });
    const settings = kit.button('settings', setRect, 'SETTINGS', {
        key: `${MOD_NAME}+,`,
        does: 'The settings',
        disabled: asking,
    });
    if (help.pressed) toggleHelp();
    if (settings.pressed) toggleSettings();
}
