// ─── The shell: the top bar ──────────────────────────────────────────────────
//
// The bar across the top of every tab, in three parts that look unlike each
// other. At the left the tabs: the seven that edit, then GAME, set apart, with
// RUN beside it, which is STOP while a game plays. At the right the commands,
// as buttons: UNDO and REDO for the tab shown, SAVE ALL, then HELP and
// SETTINGS. The other parts of the shell are the panel and its button on the
// status bar (panel.ts). The bar is made of the kit's controls, so it is drawn,
// and pressed, in the draw; a button's command is taken by the tab's next
// update (commands.ts).

import { st } from './state.js';
import { askCommand } from './commands.js';
import { TAB_GAME, TAB_NAMES } from './config.js';
import {
    FAILED_MARK,
    PAUSED_MARK,
    PLAYING_MARK,
    PLAY_ICON,
    STOP_ICON,
    gameRuns,
    gameState,
    play,
    stop,
} from './game.js';
import type { GameState } from './game.js';
import { toggleHelp } from './help_tour.js';
import { ICONS } from './icons.js';
import { MOD_NAME } from './helpers.js';
import { tabBar } from './layout.js';
import { somethingToSave } from './save.js';
import { questionOpen, toggleSettings } from './settings_screen.js';
import * as kit from '../../sdk/uikit/index.js';
import { backMark, forwardMark, goBack, goForward, markName, wayLists } from './way_back.js';

/** Between the buttons of a group on the bar, and how wide a button with a picture alone is. */
const BAR_GAP = 2;
const ICON_W = 18;

/** Whether each tab holds something not saved. */
function unsaved(): boolean[] {
    const code = st.dirty || st.openFiles.some((file, at) => at !== st.fileIdx && file.dirty);
    const sprites = st.sprDirty || st.flagsDirty;
    return [
        code,
        st.fontDirty,
        sprites,
        st.mapDirty,
        st.sceneDirty,
        st.sfxDirty,
        st.musDirty,
        false,
    ];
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

/** RUN, or STOP while there is a game to stop: as wide in both, so that nothing beside it moves. */
function runButton(left: number, top: number, disabled: boolean): void {
    const running = gameRuns();
    const opts: kit.ButtonOpts = running
        ? {
              kind: 'danger',
              icon: STOP_ICON,
              key: 'Shift+F5',
              key2: `${MOD_NAME}+.`,
              tip: 'Stop the game',
          }
        : {
              kind: 'accent',
              icon: PLAY_ICON,
              key: 'F5',
              key2: `${MOD_NAME}+R`,
              tip: 'Save, and play the game from the start',
          };
    const wide = Math.max(kit.buttonW('RUN', opts), kit.buttonW('STOP', opts));
    const rect = { x: left, y: top, w: wide, h: kit.size.ctrl };
    // Both keys are in the list of what works on every tab
    const res = kit.button('top:run', rect, running ? 'STOP' : 'RUN', {
        ...opts,
        does: '',
        disabled,
    });
    if (!res.pressed) return;
    if (running) stop();
    else play();
}

/** BACK and FORWARD, from `left`: where the tabs start, after them. */
function wayButtons(left: number, top: number, asking: boolean): number {
    const backRect = { x: left, y: top, w: ICON_W, h: kit.size.ctrl };
    const forwardRect = { ...backRect, x: backRect.x + ICON_W + BAR_GAP };
    const back = backMark();
    const forward = forwardMark();
    const goes = kit.button('top:back', backRect, '', {
        icon: ICONS.back,
        name: 'BACK',
        key: 'Alt+Left',
        does: 'Back to where you were',
        tip: back
            ? `Back to ${markName(back)}. Right-click: the way back`
            : 'Back to where you were, after a jump',
        disabled: asking || !back,
    });
    const comes = kit.button('top:forward', forwardRect, '', {
        icon: ICONS.forward,
        name: 'FORWARD',
        key: 'Alt+Right',
        does: 'Forward again',
        tip: forward
            ? `Forward to ${markName(forward)}. Right-click: the way forward`
            : 'Forward again, after going back',
        disabled: asking || !forward,
    });
    if (goes.pressed) goBack();
    if (comes.pressed) goForward();
    wayLists(backRect, forwardRect, asking);
    return forwardRect.x + ICON_W + kit.size.gap;
}

/** Draw the top bar, and take its presses. */
export function drawTopBar(): void {
    const bar = tabBar();
    const top = bar.y + ((bar.h - kit.size.ctrl) >> 1);
    const asking = questionOpen();
    // The help or a question over the editor: the tab shown takes no command
    const covered = st.helpOverlay || asking;
    const dirty = unsaved();
    const game = gameState();

    kit.fill(bar, kit.theme.bar);

    // ── The tabs: the editors, then the game, set apart ──
    const items: kit.Tab[] = TAB_NAMES.map((name, at) => ({
        label: name,
        dot: dirty[at],
        key: `${MOD_NAME}+${at + 1}`,
        ...(at === TAB_GAME ? { apart: true, ...gameMark(game) } : {}),
    }));
    const tabsRect = {
        x: wayButtons(bar.x + 4, top, asking),
        y: bar.y,
        w: kit.tabsW(items),
        h: bar.h,
    };
    const picked = kit.tabs('tab', tabsRect, items, st.activeTab, {
        bar: true,
        line: true,
        disabled: asking,
    });
    if (picked.changed) showTab(picked.value);
    // RUN stays where it is when GAME gets its mark: the room for one is always left
    const markRoom = items[TAB_GAME].mark ? 0 : kit.size.gap + kit.size.icon;
    runButton(tabsRect.x + tabsRect.w + markRoom + kit.size.gap, top, covered);

    // ── From the right: the settings and the help, SAVE ALL, then what changes the tab shown ──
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

    const allW = kit.buttonW('SAVE ALL');
    const allRect = { x: helpRect.x - kit.size.group - allW, y: top, w: allW, h: kit.size.ctrl };
    const saveAll = kit.button('top:saveAll', allRect, 'SAVE ALL', {
        key: `${MOD_NAME}+Shift+S`,
        does: 'Save everything',
        tip: 'Save everything that is not saved',
        disabled: covered || !somethingToSave(),
    });
    if (saveAll.pressed) askCommand('saveAll');

    const noEdits = covered || st.activeTab === TAB_GAME;
    const redoRect = {
        x: allRect.x - kit.size.group - ICON_W,
        y: top,
        w: ICON_W,
        h: kit.size.ctrl,
    };
    const undoRect = { ...redoRect, x: redoRect.x - BAR_GAP - ICON_W };
    const undo = kit.button('top:undo', undoRect, '', {
        icon: ICONS.undo,
        name: 'UNDO',
        key: `${MOD_NAME}+Z`,
        tip: 'Take back the last change on this tab',
        disabled: noEdits,
    });
    const redo = kit.button('top:redo', redoRect, '', {
        icon: ICONS.redo,
        name: 'REDO',
        key: `${MOD_NAME}+Y`,
        tip: 'Make the change again',
        disabled: noEdits,
    });
    if (undo.pressed) askCommand('undo');
    if (redo.pressed) askCommand('redo');
}
