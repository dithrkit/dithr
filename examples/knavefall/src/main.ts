// Knavefall
//
// A dungeon in a deck of cards, after Scoundrel by Zach Gage and Kurt Bieg. Each room has four cards, and
// three of them must be faced: monsters wound, weapons take from the wounds, potions heal. The one that
// is left waits in the next room.
//
//   cards.ts   a card as a number, the deck, and the shuffle
//   rules.ts   what a card does. It knows nothing of the screen, and test/ plays by it too
//   descent.ts three dungeons in a row, with a market between them
//   daily.ts   the dungeon of the day, the same for everyone
//   letters.ts what was done in a dungeon, for the save
//   game.ts    the dungeon that is open, with undo and the save
//   table.ts   the room on the screen, and what the player points at
//   panel.ts   the health, the weapon and the deck around it
//   motion.ts  cards on their way
//   menus.ts   the rules, the settings, the pause, the end and so on, made of the SDK's uikit
//   layout.ts  where all of it is, on a wide screen and on one held upright
//
// This file has the screens, and what leads from one to the next.

import * as uikit from '@dithrkit/sdk/uikit';

import { game, giveUp, goOn, openDaily, startDungeon } from './game';
import { layout, updateLayout } from './layout';
import {
    drawCredits,
    drawEnd,
    drawPause,
    drawRules,
    drawSettings,
    drawStats,
    initMenus,
    updateMenus,
} from './menus';
import { readAll, readOpen, record, type Mode } from './save';
import { play, setQuiet, setTune, setVolumes, updateSound } from './sound';
import { avoidRoom, canDo, drawTable, isEnded, openTable, takeBack, updateTable } from './table';
import { text } from './text';
import { drawTitle, updateTitle } from './title';

let screen: 'title' | 'table' = 'title';
type Menu = 'rules' | 'first' | 'stats' | 'settings' | 'credits' | 'pause';
let menu: Menu | undefined;
/** What to play once the rules are read. */
let wanted: Mode = 'classic';

export function _init(): void {
    math.seed(Date.now() % 0x7fffffff);
    updateLayout();
    readAll();
    initMenus();
    setVolumes();
    setTune('title');
}

function toTitle(): void {
    screen = 'title';
    menu = undefined;
    setTune('title');
}

function toTable(): void {
    screen = 'table';
    menu = undefined;
    openTable();
    setTune('dungeon');
}

export function _update(dt: number): void {
    updateLayout();
    updateSound(dt);
    updateMenus(dt);
    setQuiet(screen === 'table' && menu !== undefined);
    if (screen === 'title') {
        updateTitle(dt);
        return;
    }
    const playing = menu === undefined;
    if (playing && !game.state.over && input.btnp('menu')) menu = 'pause';
    updateTable(playing ? dt : 0, playing && menu === undefined);
}

export function _draw(): void {
    gfx.font('sm');
    if (screen === 'title') {
        uikit.begin({ nav: true });
        drawTitleScreen();
    } else {
        drawTable();
        const over = isEnded();
        // On the table the keys choose cards, so they are the menus' only while one is open
        uikit.begin({ nav: over || menu !== undefined });
        drawTableButtons();
        if (over) {
            const next = drawEnd();
            if (next === 'again') enter('classic');
            if (next === 'title') toTitle();
        } else if (menu === 'pause') {
            const chosen = drawPause();
            if (chosen) menu = chosen === 'rules' ? 'rules' : undefined;
            if (chosen === 'up') giveUp();
            // The dungeon that is left stays open, and the title leads back to it
            if (chosen === 'up' || chosen === 'title') toTitle();
        } else if (menu === 'rules' && drawRules(text.back)) {
            menu = 'pause';
        }
    }
    uikit.end();
    if (uikit.focusMoved()) play('move');
}

function drawTitleScreen(): void {
    const chosen = drawTitle();
    if (chosen === 'classic' || chosen === 'daily') {
        // Whoever never played gets the rules first
        wanted = chosen;
        const begun = readOpen('classic') ?? readOpen('daily');
        if (begun || record.classic.played || record.daily.played) enter(chosen);
        else menu = 'first';
    } else if (chosen) {
        menu = chosen;
    }
    if (menu === 'settings' && !drawSettings()) menu = undefined;
    if (menu === 'stats' && drawStats()) menu = undefined;
    if (menu === 'rules' && drawRules(text.back)) menu = undefined;
    if (menu === 'credits' && drawCredits()) menu = undefined;
    if (menu === 'first' && drawRules(text.go)) enter(wanted);
}

/** Go to a dungeon: the one that is open, or a new one. */
function enter(mode: Mode): void {
    const open = readOpen('classic');
    if (mode === 'daily') {
        openDaily();
    } else if (open) {
        goOn('classic', open.number, open.done);
        // Only a save from other rules ends here
        if (game.state.over) startDungeon();
    } else {
        startDungeon();
    }
    toTable();
}

function drawTableButtons(): void {
    const { avoid, undo } = canDo();
    const [first, second, third] = layout.buttons;
    const shut = menu !== undefined || game.state.over !== '';
    if (uikit.button('avoid', first, text.avoid, { disabled: !avoid }).pressed && !shut)
        avoidRoom();
    if (uikit.button('undo', second, text.undo, { disabled: !undo }).pressed && !shut) takeBack();
    if (uikit.button('menu', third, text.menu).pressed && !shut) menu = 'pause';
}
