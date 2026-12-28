// Knavefall
//
// A dungeon in a deck of cards, after Scoundrel by Zach Gage and Kurt Bieg. Each room has four cards, and
// three of them must be faced: monsters wound, weapons take from the wounds, potions heal. The one that
// is left waits in the next room.
//
//   cards.ts   a card as a number, the deck, and the shuffle
//   rules.ts   what a card does. It knows nothing of the screen, and test/ plays by it too
//   descent.ts three dungeons in a row, with a market between them
//   game.ts    the dungeon that is open, with undo and the save
//   table.ts   the room on the screen, and what the player points at
//   panel.ts   the health, the weapon and the deck around it
//   motion.ts  cards on their way
//   menus.ts   the rules, the settings, the pause and the end, made of the SDK's uikit
//   layout.ts  where all of it is, on a wide screen and on one held upright
//
// This file has the screens, and what leads from one to the next.

import * as uikit from '@dithrkit/sdk/uikit';

import { game, giveUp, goOn, startDungeon } from './game';
import { layout, updateLayout } from './layout';
import {
    askGiveUp,
    drawCredits,
    drawEnd,
    drawPause,
    drawRules,
    drawSettings,
    initMenus,
} from './menus';
import { readAll, readOpen, record } from './save';
import { play, setQuiet, setTune, setVolumes, updateSound } from './sound';
import { avoidRoom, canDo, drawTable, isEnded, openTable, takeBack, updateTable } from './table';
import { text } from './text';
import { drawTitle, updateTitle } from './title';

let screen: 'title' | 'table' = 'title';
let menu: 'rules' | 'credits' | 'first' | 'settings' | 'pause' | 'giveUp' | undefined;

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

function newDungeon(): void {
    startDungeon();
    toTable();
}

export function _update(dt: number): void {
    updateLayout();
    updateSound(dt);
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
            if (next === 'again') newDungeon();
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
    if (chosen === 'new') {
        // One dungeon at a time, and whoever never played gets the rules first
        if (readOpen()) menu = 'giveUp';
        else if (record.played) newDungeon();
        else menu = 'first';
    } else if (chosen === 'on') {
        const open = readOpen();
        if (open) {
            goOn(open.seed, open.done);
            // Only a save from other rules ends here
            if (game.state.over) newDungeon();
            else toTable();
        }
    } else if (chosen) {
        menu = chosen;
    }
    if (menu === 'settings' && !drawSettings()) menu = undefined;
    if (menu === 'rules' && drawRules(text.back)) menu = undefined;
    if (menu === 'credits' && drawCredits()) menu = undefined;
    if (menu === 'giveUp') {
        const answer = askGiveUp();
        if (answer !== undefined) menu = undefined;
        if (answer) {
            giveUp();
            newDungeon();
        }
    }
    if (menu === 'first' && drawRules(text.go)) newDungeon();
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
