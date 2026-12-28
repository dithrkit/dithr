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
//   market.ts  what lies between two floors of a descent
//   table.ts   the room on the screen, and what the player points at
//   panel.ts   the health, the weapon and the deck around it
//   motion.ts  cards on their way
//   menus.ts   the rules, the settings, the pause, the end and so on, made of the SDK's uikit
//   lang.ts    the language of the texts, which are in text/, a file for each
//   fonts.ts   the letters, and how a line is printed
//   layout.ts  where all of it is, on a wide screen and on one held upright
//
// This file has the screens, and what leads from one to the next.

import * as uikit from '@dithrkit/sdk/uikit';

import { useNote } from './fonts';
import { game, giveUp, goOn, isOver, openDaily, startDungeon, undoDeal } from './game';
import { startLang, text } from './lang';
import { layout, updateLayout } from './layout';
import {
    drawCredits,
    drawDescentRules,
    drawEnd,
    drawPause,
    drawRules,
    drawSettings,
    drawStats,
    initMenus,
    updateMenus,
} from './menus';
import { drawMarket, isChoosing, openMarket, updateMarket } from './market';
import { readAll, readOpen, record, type Mode } from './save';
import { play, setQuiet, setTune, setVolumes, updateSound } from './sound';
import { avoidRoom, canDo, drawTable, isEnded, openTable, takeBack, updateTable } from './table';
import { drawTitle, updateTitle } from './title';

let screen: 'title' | 'table' | 'market' = 'title';
type Menu = 'rules' | 'more' | 'first' | 'firstDown' | 'stats' | 'settings' | 'credits' | 'pause';
let menu: Menu | undefined;
/** What to play once the rules are read. */
let wanted: Mode = 'classic';

export function _init(): void {
    math.seed(Date.now() % 0x7fffffff);
    updateLayout();
    readAll();
    startLang();
    initMenus();
    setVolumes();
    setTune('title');
}

function toTitle(): void {
    screen = 'title';
    menu = undefined;
    setTune('title');
}

function toMarket(): void {
    screen = 'market';
    menu = undefined;
    openMarket();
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
    setQuiet(screen !== 'title' && menu !== undefined);
    if (screen === 'title') {
        updateTitle(dt);
        return;
    }
    const playing = menu === undefined;
    if (screen === 'market') {
        const free = playing && !isChoosing();
        if (free && input.btnp('menu')) menu = 'pause';
        if (free && input.btnp('undo') && undoDeal()) play('undo');
        if (updateMarket(dt)) toTable();
        return;
    }
    if (playing && !game.state.over && input.btnp('menu')) menu = 'pause';
    updateTable(playing ? dt : 0, playing && menu === undefined);
}

export function _draw(): void {
    useNote();
    if (screen === 'title') {
        uikit.begin({ nav: true });
        drawTitleScreen();
    } else if (screen === 'market') {
        uikit.begin({ nav: true });
        if (drawMarket() && !menu) menu = 'pause';
        drawTableMenus();
    } else {
        drawTable();
        const over = isEnded();
        // On the table the keys choose cards, so they are the menus' only while one is open
        uikit.begin({ nav: over || menu !== undefined });
        drawTableButtons();
        if (over) {
            const next = drawEnd();
            if (next === 'again') enter(game.mode);
            if (next === 'title') toTitle();
            if (next === 'market') toMarket();
        } else {
            drawTableMenus();
        }
    }
    uikit.end();
    if (uikit.focusMoved()) play('move');
}

/** The pause and the rules, over the table or the market. */
function drawTableMenus(): void {
    if (menu === 'pause') {
        const chosen = drawPause();
        if (chosen) menu = chosen === 'rules' ? 'rules' : undefined;
        if (chosen === 'up') giveUp();
        // The dungeon that is left stays open, and the title leads back to it
        if (chosen === 'up' || chosen === 'title') toTitle();
    } else if (menu === 'rules' || menu === 'more') {
        drawBothRules('pause');
    }
}

/** The rules, and then those of a descent. `then` is what is open after them. */
function drawBothRules(then: Menu | undefined): void {
    const isFirst = menu === 'rules';
    const read = isFirst ? drawRules(text.next) : drawDescentRules(text.back);
    if (read) menu = isFirst && read === 'on' ? 'more' : then;
}

function drawTitleScreen(): void {
    const chosen = drawTitle();
    if (chosen === 'classic' || chosen === 'daily' || chosen === 'descent') {
        // Whoever never played gets the rules first
        wanted = chosen;
        const modes: Mode[] = ['classic', 'daily', 'descent'];
        const known = modes.some((mode) => record[mode].played || readOpen(mode));
        if (known) enterOrTell(chosen);
        else menu = 'first';
    } else if (chosen) {
        menu = chosen;
    }
    if (menu === 'settings' && !drawSettings()) menu = undefined;
    if (menu === 'stats' && drawStats()) menu = undefined;
    if (menu === 'rules' || menu === 'more') drawBothRules(undefined);
    if (menu === 'credits' && drawCredits()) menu = undefined;
    if (menu === 'first') {
        const read = drawRules(wanted === 'descent' ? text.next : text.go);
        if (read === 'on') enterOrTell(wanted);
        else if (read) menu = undefined;
    } else if (menu === 'firstDown') {
        const read = drawDescentRules(text.go);
        if (read === 'on') enter('descent');
        else if (read) menu = undefined;
    }
}

/** Go to a dungeon, but tell of a descent before the first one. */
function enterOrTell(mode: Mode): void {
    if (mode === 'descent' && !record.descent.played && !readOpen('descent')) menu = 'firstDown';
    else enter(mode);
}

/** Go to a dungeon: the one that is open, or a new one. */
function enter(mode: Mode): void {
    if (mode === 'daily') {
        openDaily();
    } else {
        const open = readOpen(mode);
        if (open) goOn(mode, open.number, open.done);
        // Only a save from other rules ends here
        if (!open || isOver()) startDungeon(mode);
    }
    if (game.inMarket) toMarket();
    else toTable();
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
