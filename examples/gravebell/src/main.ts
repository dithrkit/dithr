// Gravebell
//
// The night will not end. Three graves in the lower graveyard stand open, and what rose
// from them keeps the dark. You are the gravekeeper's apprentice: take what each creature
// leaves, bury it in its grave with your spade, and the Gravebell will toll in the dawn.
//
// The village is one map of 48 rooms, each a screen, the rooms indoors are another, and
// each dungeon is one more: see room.ts for the camera that holds on a room and slides to
// the next, world.ts for the layers of a map, things.ts for the doors between maps, what
// can be read and what a key, a peal or a flame opens, enemies.ts for what the night raises
// in each room, light.ts for the dark of a dark room, boss.ts for what keeps a dungeon's
// den, sound.ts for what is heard, menus.ts for the title's buttons and the pause box,
// guide.ts for what the keeper's ledger says is to be done next, and intro.ts for the pages
// a new game opens with.
//
// Arrows or WASD walk, Z swings the spade or uses what is faced, X rings the bell hammer,
// P pauses, and M turns the music off or on. On a touch screen a drag on the left walks, and
// Z and X are buttons at the right: see controls.ts.
//
// Everything the game shows is in the editor's files beside cart.json, so the whole cart
// can be opened and changed in `dithr-dev --editor`:
//   - sprites.hex, flags.hex: the sprite sheet, and the flags named in cart.json
//   - village.json, indoors.json, barrow.json, manor.json, tower.json: the maps, their room size set in MAP SETTINGS
//   - sfx.json, music.json: the sounds and the tunes, played by their names

import { drawArt, drawStanding, drawThicket, type Figure } from './art';
import {
    drawControls,
    held,
    onTouch,
    pausePressed,
    pressed,
    startPressed,
    tap,
    updateControls,
} from './controls';
import {
    drawDawn,
    drawGraveyard,
    drawNight,
    gravesHere,
    printCentred,
    printShadowed,
    visitGraveyard,
} from './backdrop';
import {
    bossFallen,
    bossHealth,
    clearBoss,
    bossFigures,
    drawBossInDark,
    pealBoss,
    raiseBoss,
    ringBelfry,
    ringDen,
    strikeBoss,
    updateBoss,
} from './boss';
import {
    burnEnemies,
    clearEnemies,
    drawEnemiesInDark,
    drawEnemiesOver,
    enemyFigures,
    drawEnemiesUnder,
    drawEnemyShadows,
    pealEnemies,
    raiseEnemies,
    settleEnemies,
    strikeEnemies,
    updateEnemies,
} from './enemies';
import {
    clearHint,
    closeSay,
    drawHud,
    formatTime,
    HUD_H,
    say,
    saying,
    showHint,
    updateHud,
} from './hud';
import {
    burial,
    clearBurial,
    drawLids,
    startBurial,
    type Step,
    stoneFigures,
    stoneLights,
    updateBurial,
    updateGlow,
} from './graves';
import { CREATURES, goalNow, gravesNow, nextStep, TOWER_BRIAR } from './guide';
import { drawLogo } from './logo';
import { drawIntro, startIntro, updateIntro } from './intro';
import { drawDarkness, Light, setLights } from './light';
import {
    drawPauseMenu,
    drawTitleMenu,
    initMenus,
    openPause,
    startChoice,
    type PauseChoice,
    type TitleChoice,
} from './menus';
import {
    drawPlayer,
    drawPlayerShadow,
    facesWeeds,
    PEAL_REACH,
    PEAL_TIME,
    placePlayer,
    player,
    reaches,
    resetPlayer,
    standsAt,
    Struck,
    swingHammer,
    swingSpade,
    updatePlayer,
    walkPlayer,
} from './player';
import { drawLampLight, type Frame } from './lamps';
import { drawLayer, leaveRoom, showRoomAt, SLIDE_STEP, sliding, updateView, view } from './room';
import { DEAD_SHADES, LIT_FROM, LIT_TO } from './shades';
import {
    clearSave,
    hasSave,
    keepBest,
    keepKeeperFound,
    readBest,
    readKeeperFound,
    readSave,
    writeSave,
} from './save';
import { initSound, play, setTune, toggleMusic, Tune } from './sound';
import {
    COL_GREY_BLUE,
    COL_LIGHT_SLATE,
    COL_NAVY,
    COL_NIGHT,
    COL_PALE,
    COL_RED,
    COL_SPECTRAL,
    COL_WHITE,
    HALF,
    S_BIG_KEY,
    S_DROWNED,
    S_FLAME,
    S_KEY,
    S_SPADE_STUCK,
    FIGURE,
    S_PLAYER_UP,
    S_SHADOW,
    COL_SLATE,
    TILE,
} from './sprites';
import {
    barLeanedOn,
    countFlags,
    darkInSight,
    done,
    doorTaken,
    besideToUse,
    climbingHere,
    epitaphFaced,
    facing,
    finish,
    flagsKept,
    flamesTaken,
    graveAt,
    graveFilled,
    holdsBigKey,
    isHome,
    isLit,
    keeperFreed,
    keptHere,
    keysHeld,
    lightSconce,
    namesFound,
    namesToFind,
    nameUnder,
    readRoom,
    restOf,
    restoreFlags,
    roomThings,
    sconcesHere,
    setFlagEverywhere,
    settleRoom,
    takeKept,
    textOf,
    thingsNear,
} from './things';
import {
    enterMap,
    firstMap,
    hourLayer,
    outdoors,
    readMaps,
    resetWorld,
    spriteAt,
    world,
} from './world';

const SCREEN_W = 480;
const SCREEN_H = 270;

/** Seconds the screen stays dark on the far side of a door. */
const DOOR_DARK = 0.2;
/** Seconds the screen is pale after the hour bell. */
const TOLL_TIME = 0.5;
/** Frames a bob of the mark over something to use lasts. */
const MARK_BOB = 20;
/** Seconds of walking into weeds or the mere before a line says what would help, and before it is said again. */
const BUMP_LEAN = 0.4;
const BUMP_QUIET = 20;
/** Seconds the room darkens for when the last flame goes out. */
const FALL_TIME = 1.3;
/** Flames of health at the start: each flame taken to keep is one more. */
const HEALTH_AT_START = 3;
/** How many of the burials light a candle more. */
const BURIALS_THAT_LIGHT = 2;
/**
 * What is held as the save keeps it: a bit for the spade, one for each grave good won,
 * one for the bell hammer, one for the grave lantern.
 */
const TOOL_SPADE = 1;
const GOODS_SHIFT = 1;
const GOODS_MASK = 7;
const TOOL_HAMMER = 16;
const TOOL_LANTERN = 32;
/** The maps that are dungeons: they have a tune of their own. */
const DUNGEONS = ['barrow', 'manor', 'tower'];
/** What each creature leaves, in the order of their graves. */
const GRAVE_GOODS = ['fang', 'signet ring', 'silver comb'];
/** What stirs once a grave is filled, by where the night leads next. */
const STIRS = {
    barrow: 'Out on the barrow field, to the west, something howls.',
    manor: "Across the mere, the manor's windows light. In the square, the hour bell hums, and no hand has touched it.",
    tower: 'Up on the hill, in the bell tower, the singing grows louder.',
};
/** What is read when each falls. */
const FALLS = [
    'The Werewolf falls, and is a man in a torn coat, and then is not there at all. ' +
        'His fang lies in the dust. You take it up: it wants its grave. ' +
        'Out in the village, the night deepens.',
    'Lord Mourne falls, and is dust in a fine coat, and then the coat is empty. ' +
        'His signet ring rolls across the boards. You take it up: it wants its grave. ' +
        'Out in the village, the night deepens.',
    'The song breaks, and the Banshee is a girl in a grey gown, and then only the gown. ' +
        'Her silver comb rings on the boards. You take it up: it wants its grave. ' +
        'Out in the village, the night is at its deepest.',
];

/** How far the apprentice sees in a dark room, with the grave lantern and without, in pixels. */
const SIGHT = 36;
const LANTERN_REACH = 69;
/** How far a lit sconce lights a dark room. */
const SCONCE_REACH = 105;
/** The colours of what burns. */
const FLAME_COLOURS = [82, 83, 84];

/**
 * The colours of the dead hour, each a pair: the colour drawn, and the one the screen
 * shows in its place. The grass goes to ash and violet, and every flame burns green.
 */
const DEAD_HOUR_COLOURS = [
    [13, 2],
    [14, 27],
    [15, 28],
    [16, 29],
    [24, 19],
    [25, COL_SPECTRAL],
    [26, COL_WHITE],
    ...DEAD_SHADES,
];

/** Seconds the Gravebell tolls for at the end, before the dawn is shown, and when it tolls. */
const TOLLING = 4.2;
const TOLLS_AT = [0.3, 1.5, 2.7];
/** A mark of a creature's health, and from one to the next, in pixels. */
const PIP = 6;
const PIP_STEP = 9;
/** Where the graveyard's wall begins on the title and at dawn, under the sky. */
const HORIZON = 104;
const TITLE_FRAME: Frame = {
    x: 0,
    y: HORIZON,
    shows: { x: 0, y: HORIZON, w: SCREEN_W, h: SCREEN_H - HORIZON },
};
/** Where the apprentice stands on the title, from the corner of the room. */
const TITLE_STANDS = { x: 196, y: 92 };
/** How high the sun is when it is up, in pixels, and how many it climbs in a second. */
const SUN_UP = 44;
const SUN_CLIMBS = 9;

type Mode = 'title' | 'intro' | 'play' | 'end';

/** A bit of leaf or earth thrown up by the spade. */
interface Bit {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    colour: number;
}

let mode: Mode = 'title';
let modeTime = 0;
/** What was chosen in a menu as it was drawn, which the next update does. */
let titleChoice: TitleChoice | null = null;
let pauseChoice: PauseChoice | null = null;
let runTime = 0;
/** Whether the clock runs: it starts at the first step out of the hut. */
let clockRuns = false;
/** The grave goods won, a bit for each. Each creature that falls deepens the night. */
let goods = 0;
/** Where the spade stands on the first map, and whether it is still there. */
let spadeHome = { x: 0, y: 0 };
let spadeWaits = true;
/** Which way the view is sliding. */
let slideWay = { dx: 0, dy: 0 };
/** Seconds of dark left after a door, and of pale after the bell. */
let dark = 0;
let toll = 0;
/** Seconds left of falling, once the last flame is out. */
let fallen = 0;
/** Paused, the night stands still: nothing moves and the clock stops. The music plays on. */
let paused = false;
/** Whether a door that does not open is being walked against, so that it speaks once. */
let pushing = false;
/** Whether what bars the way is being leaned on, so that it speaks once. */
let leaning = false;
/** Seconds of walking into what bars the way, what it said last, and how long before it says that again. */
let bumped = 0;
let bumpSaid = '';
let bumpQuiet = 0;
/** What is read once the grave good is laid in its grave, and the burial is over. */
let buriedText = '';
/** Whether the third grave is filled: the night ends when what is read of it is closed. */
let ending = false;
/** Whether the time of the night just ended is the best yet, and how many tolls have rung. */
let bestYet = false;
let tolls = 0;
/** Whether no tune plays while what is read of a creature's fall is open. */
let quiet = false;
/** The lit sconces of the room before, which still light it while the view slides away. */
let sconcesBefore: Light[] = [];
let bits: Bit[] = [];

// =====================================================================
// Setup
// =====================================================================

export function _init(): void {
    readMaps();
    countFlags();
    initSound();
    initMenus();
    const spade = map.object('spade');
    if (spade) spadeHome = { x: spade.x, y: spade.y };
    openTitle();

    // Going to another window or tab pauses a game in play
    evt.on('sys:focus_lost', () => {
        if (mode === 'play') pause();
    });
}

/** Show the title: the graves behind it are as the game that is kept has left them. */
function openTitle(): void {
    resetWorld();
    restoreFlags(readSave()?.flags ?? '');
    clearBurial();
    visitGraveyard();
    setMode('title');
}

function newGame(): void {
    clearSave();
    resetWorld();
    restoreFlags('');
    enterMap(firstMap);

    const start = map.object('start');
    resetPlayer(start ? start.x : 0, start ? start.y : 0);
    spadeWaits = true;
    goods = 0;
    runTime = 0;
    clockRuns = false;
    beginPlay();
    showHint(onTouch() ? 'Drag on the left to walk' : 'Arrows or WASD to walk', 4);
}

/** Take up the game that was kept, or begin a new one if it cannot be read. */
function continueGame(): void {
    const saved = readSave();
    if (!saved || !map.list().includes(saved.map)) {
        newGame();
        return;
    }
    resetWorld();
    restoreFlags(saved.flags);
    // A game kept in the tower before briar grew over its door has to come out by that door
    if (saved.map === 'tower') setFlagEverywhere(TOWER_BRIAR);
    enterMap(saved.map);

    resetPlayer(saved.x, saved.y);
    player.hasSpade = (saved.tools & TOOL_SPADE) !== 0;
    spadeWaits = !player.hasSpade;
    player.hasHammer = (saved.tools & TOOL_HAMMER) !== 0;
    player.hasLantern = (saved.tools & TOOL_LANTERN) !== 0;
    goods = (saved.tools >> GOODS_SHIFT) & GOODS_MASK;
    player.healthMax = healthMax();
    player.health = math.clamp(saved.health, 1, player.healthMax);
    world.hour = saved.dead ? 'dead' : 'waking';
    runTime = saved.clock;
    clockRuns = true;
    beginPlay();
}

function beginPlay(): void {
    world.stage = 0;
    for (let bit = goods; bit !== 0; bit >>= 1) world.stage += bit & 1;

    const stands = standsAt();
    showRoomAt(stands.x, stands.y);
    clearEnemies();
    clearBoss();
    enterRoom();
    showHour();
    closeSay();
    clearHint();
    bits = [];
    dark = 0;
    toll = 0;
    fallen = 0;
    pushing = false;
    leaning = false;
    bumped = 0;
    bumpQuiet = 0;
    ending = false;
    quiet = false;
    clearBurial();
    setMode('play');
}

/** Read the things of the room in view, and raise its enemies. */
function enterRoom(sliding = false): void {
    sconcesBefore = sliding ? sconceLights() : [];
    readRoom(sliding);
    raiseEnemies(roomThings(), sliding);
    raiseBoss(roomThings());
    light();
}

function sconceLights(): Light[] {
    return sconcesHere()
        .filter((sconce) => isLit(sconce))
        .map((sconce) => ({ x: sconce.x + HALF, y: sconce.y + 4, r: SCONCE_REACH, wards: true }));
}

/**
 * Say what lights there are just now: what the apprentice sees by, which is not much
 * without the grave lantern, and each sconce that is lit.
 */
function light(): void {
    // The lantern's flame gutters a little
    const flicker = math.flr(modeTime * 9) % 3 === 0 ? 3 : 0;
    const own: Light = {
        x: player.x + HALF,
        y: player.y + HALF,
        r: player.hasLantern ? LANTERN_REACH + flicker : SIGHT,
        wards: player.hasLantern,
    };
    setLights([own, ...sconceLights(), ...sconcesBefore]);
}

/**
 * The candles the apprentice has: three, one for each flame kept, one for each early burial,
 * and the keeper's own once he is freed.
 */
function healthMax(): number {
    const keeper = keeperFreed() ? 1 : 0;
    return HEALTH_AT_START + flamesTaken() + Math.min(buriedCount(), BURIALS_THAT_LIGHT) + keeper;
}

/** How many of the three graves are filled. */
function buriedCount(): number {
    return CREATURES.filter((creature) => graveFilled(creature)).length;
}

function setMode(next: Mode): void {
    mode = next;
    modeTime = 0;
    paused = false;
    titleChoice = null;
    pauseChoice = null;
}

function pause(): void {
    // The night is over once the last grave is filled: there is nothing to leave or go on with
    if (ending) return;
    if (!paused) openPause(gravesNow(goods), nextStep(goods));
    paused = true;
    pauseChoice = null;
}

function keepGame(): void {
    writeSave({
        map: world.name,
        x: player.x,
        y: player.y,
        health: player.health,
        dead: world.hour === 'dead',
        tools:
            (player.hasSpade ? TOOL_SPADE : 0) |
            (goods << GOODS_SHIFT) |
            (player.hasHammer ? TOOL_HAMMER : 0) |
            (player.hasLantern ? TOOL_LANTERN : 0),
        flags: flagsKept(),
        clock: runTime,
    });
}

/** Show the screen in the colours of the hour it is. */
function showHour(): void {
    gfx.pal();
    if (world.hour !== 'dead') return;
    for (const pair of DEAD_HOUR_COLOURS) gfx.pal(pair[0], pair[1], 1);
}

// =====================================================================
// Update
// =====================================================================

export function _update(dt: number): void {
    if (!paused) modeTime += dt;
    updateControls(dt, mode === 'play' && !paused && !saying() && fallen <= 0, player.hasHammer);
    if (input.btnp('music')) toggleMusic();
    if (mode === 'play' && paused) {
        // P or START again goes on, as RESUME does
        if (pauseChoice === 'quit') openTitle();
        else if (pausePressed() || pauseChoice === 'resume') paused = false;
    } else if (mode === 'play' && pausePressed()) {
        pause();
    } else if (mode === 'title') updateTitle();
    else if (mode === 'intro') updateBefore(dt);
    else if (mode === 'end') updateEnd(dt);
    else updatePlay(dt);
    setTune(tuneWanted(), world.hour === 'dead');
}

/** The tune for where the game is, or null for none. */
function tuneWanted(): Tune | null {
    if (mode === 'title' || mode === 'intro') return 'title';
    if (mode === 'end') return modeTime >= TOLLING ? 'ending' : null;
    // Nothing plays over a fall, a creature's end, or the last grave
    if (ending || quiet || fallen > 0) return null;
    if (roomThings().some((thing) => thing.type === 'boss' && !done(thing))) return 'boss';
    return DUNGEONS.includes(world.name) ? 'dungeon' : 'village';
}

function updateTitle(): void {
    if (pad.btnp(pad.START)) titleChoice ??= startChoice();
    if (!titleChoice) return;
    play('start');

    if (titleChoice === 'continue') {
        continueGame();
        return;
    }
    // A new game opens with the pages that say what it asks, and its three graves are open
    resetWorld();
    restoreFlags('');
    visitGraveyard();
    startIntro();
    setMode('intro');
}

/** The pages before a new game: it begins when they are read, or passed over. */
function updateBefore(dt: number): void {
    if (updateIntro(dt)) newGame();
}

/** The night is over: the Gravebell tolls over the graveyard, and then the dawn is shown. */
function updateEnd(dt: number): void {
    updateHud(dt);
    updateBits(dt);
    if (toll > 0) toll -= dt;
    if (tolls < TOLLS_AT.length && modeTime >= TOLLS_AT[tolls]) {
        tolls += 1;
        toll = TOLL_TIME;
        play('gravebell');
        showHint('The Gravebell tolls', 1.1);
    }
    if (modeTime > TOLLING + 1.5 && startPressed()) {
        play('next');
        openTitle();
    }
}

function updatePlay(dt: number): void {
    updateHud(dt);
    updateBits(dt);
    if (toll > 0) toll -= dt;
    updateGlow(dt);

    // The game waits while a grave good is buried
    if (burial()) {
        const step = updateBurial(dt);
        if (step) buried(step);
        return;
    }
    // The game waits while something is read, and Z closes it, or a tap
    if (saying()) {
        if (input.btnp('swing') || tap()) {
            closeSay();
            quiet = false;
            play('next');
        }
        return;
    }
    if (ending) {
        tolls = 0;
        setMode('end');
        return;
    }
    if (dark > 0) {
        dark -= dt;
        return;
    }
    if (fallen > 0) {
        fallen -= dt;
        if (fallen <= 0) wake();
        return;
    }
    // It waits while the view slides too, and the apprentice is carried into the room
    if (sliding()) {
        const part = updateView(dt);
        player.x += slideWay.dx * SLIDE_STEP * part;
        player.y += slideWay.dy * SLIDE_STEP * part;
        if (!sliding()) {
            settleEnemies();
            settleRoom();
            sconcesBefore = [];
            keepGame();
        }
        return;
    }
    if (clockRuns) runTime += dt;

    if (pressed('swing')) pressZ();
    else if (pressed('tool')) peal();
    updatePlayer(dt);
    if (saying()) return;

    walkPlayer(dt);
    pickUp();
    leanOn();
    bump(dt);
    if (saying()) return;
    light();
    updateEnemies(dt);
    updateBoss(dt);
    creatureFell();
    if (player.health <= 0) {
        fallen = FALL_TIME;
        play('fall');
        clearHint();
        return;
    }

    const door = doorTaken();
    if (!door) pushing = false;
    else if (goThrough(door)) return;

    const stands = standsAt();
    const way = leaveRoom(stands.x, stands.y);
    if (way) {
        slideWay = way;
        clearHint();
        enterRoom(true);
    }
}

/**
 * What Z would be used on. Beside a creature a bell is not: Z strikes there, and X is what
 * rings, or a blow at one that reels against its bell would only ring it again.
 */
function faced(): DithrMapObject | null {
    const thing = facing();
    return thing && thing.type === 'bell' && player.hasHammer && bossHealth() ? null : thing;
}

/** Z reads, listens or knocks when something is faced, and swings the spade when not. */
function pressZ(): void {
    const thing = faced();
    if (!thing) {
        const epitaph = epitaphFaced();
        if (epitaph !== '') {
            say(epitaph);
            play('read');
            return;
        }
        const at = reaches();
        const hit = swingSpade();
        if (!hit) return;
        const heard = spadeLanded(hit.struck, hit.cx, hit.cy);
        const blow = strikeEnemies(at.x, at.y);
        if (blow === 'turned' || blow === 'rang') {
            throwBits(at.x, at.y, 5, [COL_WHITE, COL_PALE, COL_LIGHT_SLATE]);
            if (blow === 'turned') showHint('The lid turns the blow. Get round it', 2);
            else if (player.hasHammer) showHint('The bell turns the blow. X: ring it', 2);
            else showHint('The bell turns the blow', 2);
        }
        const felt = strikeBoss(at.x, at.y);
        // One sound for the swing: what it struck, or the air
        if (blow === 'hit') play('hit');
        else if (blow !== 'nothing' || felt === 'turned') play('turned');
        else if (felt === 'nothing' && !heard) play('swing');
        return;
    }
    switch (thing.type) {
        case 'read':
            say(textOf(thing, 'text'));
            play('read');
            break;
        case 'talk':
            say(world.hour === 'dead' ? textOf(thing, 'dead') : `"${lineOf(thing)}"`);
            play('read');
            break;
        case 'bell':
            if (player.hasHammer) {
                peal();
                break;
            }
            if (textOf(thing, 'rings') === '') {
                say(
                    'The hour bell. It wants a hammer, and a spade is no hammer. The keeper left his with the old kings.',
                );
            } else say('A bell, green with age. It wants a hammer.');
            play('read');
            break;
        case 'switch':
            if (!swingSpade()) break;
            finish(thing);
            play('lever');
            throwBits(thing.x + HALF, thing.y + HALF, 5, [COL_WHITE, COL_PALE, COL_LIGHT_SLATE]);
            showHint('The lever goes over. Far off, iron grinds on stone', 4);
            keepGame();
            break;
        case 'chest':
            openChest(thing);
            break;
        case 'keeper':
            meetKeeper(thing);
            break;
        case 'sconce':
            holdTo(thing);
            break;
        case 'web':
            if (player.hasLantern) burn(thing);
            else {
                showHint(`${barName(thing)}. A spade will not clear it`, 3);
                play('shut');
            }
            break;
        case 'door':
            pushing = false;
            goThrough(thing);
            break;
        default:
            break;
    }
}

/** What someone behind a shutter says in the waking hour: it changes with where the night leads. */
function lineOf(villager: DithrMapObject): string {
    return textOf(villager, goalNow() ?? '') || textOf(villager, 'text');
}

/** Free the keeper from his cell, or, at home, have him light the candles again. */
function meetKeeper(keeper: DithrMapObject): void {
    say(textOf(keeper, 'text'));
    if (!isHome(keeper)) {
        setFlagEverywhere(typeof keeper.props.flag === 'number' ? keeper.props.flag : -1);
        keepKeeperFound();
        throwBits(keeper.x + HALF, keeper.y + HALF, 10, [COL_WHITE, COL_PALE, COL_LIGHT_SLATE]);
        player.healthMax = healthMax();
    }
    if (player.health < player.healthMax) play('candle');
    else play('read');
    player.health = player.healthMax;
    keepGame();
}

/** What is in a chest is the apprentice's from now on. */
function openChest(chest: DithrMapObject): void {
    finish(chest);
    if (textOf(chest, 'gives') === 'hammer') player.hasHammer = true;
    if (textOf(chest, 'gives') === 'lantern') player.hasLantern = true;
    say(textOf(chest, 'text') || 'It is empty.');
    play(textOf(chest, 'gives') !== '' ? 'tool' : 'empty');
    keepGame();
}

/** Hold the grave lantern to a cold sconce. What is of the dark and near it burns away. */
function holdTo(sconce: DithrMapObject): void {
    if (!player.hasLantern) {
        say('A sconce, its candle cold. You have no flame to light it with.');
        play('read');
        return;
    }
    lightSconce(sconce);
    play('sconce');
    burnEnemies(sconce.x + HALF, sconce.y + HALF, SCONCE_REACH * 0.75);
    throwBits(sconce.x + HALF, sconce.y, 6, FLAME_COLOURS);

    const lit = sconcesHere().filter((other) => isLit(other)).length;
    const creature = roomThings().some((thing) => thing.type === 'boss' && !done(thing));
    if (!creature) showHint('The sconce takes the flame, and the dark draws back', 3);
    else if (lit < sconcesHere().length) showHint(`${lit} of ${sconcesHere().length} lit`, 2);
    else showHint('No dark is left him. Strike!', 3);
    // One that stays lit is kept
    if (done(sconce)) keepGame();
}

/** What a web or a briar is called. */
function barName(bar: DithrMapObject): string {
    const own = textOf(bar, 'text');
    if (own !== '') return own;
    return textOf(bar, 'of') === 'briar'
        ? 'Black briar, thick with thorns'
        : 'Cobwebs, thick as a shroud';
}

/** Burn away what the grave lantern burns: cobwebs and black briar. */
function burn(bar: DithrMapObject): void {
    finish(bar);
    play('burn');
    throwBits(bar.x + bar.w / 2, bar.y + bar.h / 2, 14, FLAME_COLOURS);
    showHint(textOf(bar, 'of') === 'briar' ? 'The briar burns to ash' : 'The cobwebs burn away', 3);
    keepGame();
}

/**
 * X rings the bell hammer. Its peal carries a little way: it rings what carries iron,
 * brings down cracked stone, and sets a bell tolling.
 */
function peal(): void {
    if (!swingHammer()) return;
    play('peal');
    const x = player.x + HALF;
    const y = player.y + HALF;
    pealEnemies(x, y, PEAL_REACH);
    pealBoss(x, y, PEAL_REACH);

    for (const thing of thingsNear(x, y, PEAL_REACH)) {
        if (thing.type === 'crack' && !done(thing)) {
            finish(thing);
            throwBits(thing.x + thing.w / 2, thing.y + thing.h / 2, 14, [
                COL_PALE,
                COL_LIGHT_SLATE,
                COL_GREY_BLUE,
            ]);
            showHint('The cracked stone comes down', 3);
            play('crack');
            keepGame();
        } else if (thing.type === 'bell') {
            const rings = textOf(thing, 'rings');
            if (rings === '') tollHour();
            else if (rings === 'den' && ringDen()) showHint('He reels. Strike!', 2.5);
            else if (rings === 'belfry' && ringBelfry()) drownWail();
            // A bell that catches nothing only rings
            else play('clang');
        }
    }
}

/** The hour bell turns the waking hour to the dead hour, and back. */
function tollHour(): void {
    turnHour();
    // What is about in the other hour is here now
    enterRoom();
    showHint(world.hour === 'dead' ? 'The dead hour' : 'The waking hour', 4);
    keepGame();
}

/** The hour turns where the apprentice stands, and the room is as it was but for its colours. */
function turnHour(): void {
    world.hour = world.hour === 'waking' ? 'dead' : 'waking';
    showHour();
    toll = TOLL_TIME;
    play('toll');
}

/** A bell of the belfry drowned the Banshee's wail: the hour turns, and with it what reaches her. */
function drownWail(): void {
    turnHour();
    showHint(
        world.hour === 'waking'
            ? 'Her song breaks. Flesh in the waking hour: strike!'
            : 'Her song breaks. A spirit now. X: the hammer, beside her',
        4,
    );
}

/** What bars the way and is no thing of the map says what would help, once it is walked into a moment. */
function bump(dt: number): void {
    if (bumpQuiet > 0) bumpQuiet -= dt;
    const line = held(player.dir) ? bumpLine() : '';
    bumped = line === '' ? 0 : bumped + dt;
    if (bumped < BUMP_LEAN || (bumpQuiet > 0 && line === bumpSaid)) return;
    showHint(line, 4);
    bumpSaid = line;
    bumpQuiet = BUMP_QUIET;
}

/** What the weeds or the drowned stones that the apprentice faces have to say, or '' for neither. */
function bumpLine(): string {
    if (facesWeeds()) {
        return player.hasSpade
            ? 'Thick weeds. Z swings the spade'
            : 'Thick weeds. A spade would cut them';
    }
    const at = reaches();
    const stone = spriteAt(math.flr(at.x / TILE), math.flr(at.y / TILE), hourLayer());
    if (stone !== S_DROWNED) return '';
    return player.hasHammer
        ? 'The stones lie too deep to walk, at this hour. The bell in the square turns it'
        : 'The stones lie too deep to walk, at this hour';
}

/** What bars the way opens to the key in hand, or says once what it wants. */
function leanOn(): void {
    const bar = barLeanedOn();
    if (!bar) {
        leaning = false;
        return;
    }
    const opens =
        (bar.type === 'lock' && keysHeld() > 0) || (bar.type === 'biglock' && holdsBigKey());
    if (opens) {
        finish(bar);
        play(bar.type === 'lock' ? 'unlock' : 'great lock');
        throwBits(bar.x + bar.w / 2, bar.y + bar.h / 2, 8, [COL_PALE, COL_LIGHT_SLATE]);
        showHint(
            bar.type === 'lock' ? 'The key turns, and the door falls open' : 'The great key turns',
            3,
        );
        keepGame();
        return;
    }
    if (leaning) return;
    leaning = true;
    play('shut');
    switch (bar.type) {
        case 'lock':
            showHint('Locked. It wants a key');
            break;
        case 'biglock':
            showHint('A great lock, cold to the touch. It wants a great key', 4);
            break;
        case 'gate':
            showHint('Iron bars. Something must raise them');
            break;
        case 'web':
            showHint(
                `${barName(bar)}. ${player.hasLantern ? 'Z: burn it' : 'It wants burning'}`,
                4,
            );
            break;
        default:
            showHint(
                player.hasHammer
                    ? 'Cracked stone. X: ring it down'
                    : 'The stone is cracked through',
            );
            break;
    }
}

/** A creature fell: what it leaves is the apprentice's, and the night deepens. */
function creatureFell(): void {
    const thing = bossFallen();
    if (!thing) return;
    const which = CREATURES.indexOf(textOf(thing, 'kind'));
    finish(thing);
    if (which >= 0) goods |= 1 << which;
    world.stage += 1;
    quiet = true;
    play('boss fall');
    say(FALLS[Math.max(which, 0)]);
    keepGame();
}

/**
 * Go through a door to the object it names on another map. Returns whether the
 * apprentice went: a door that does not open says why, once for each time it is tried.
 */
function goThrough(door: DithrMapObject): boolean {
    const to = textOf(door, 'map');
    if (to === '' || !map.list().includes(to)) {
        if (!pushing) {
            say(textOf(door, 'shut') || 'It does not open.');
            play('shut');
        }
        pushing = true;
        return false;
    }

    const leavesFirst = world.name === firstMap;
    enterMap(to);
    const far = map.object(textOf(door, 'to'));
    if (far) {
        const x = far.x + far.w / 2 - TILE / 2;
        if (textOf(far, 'out') === 'up') placePlayer(x, far.y - TILE, 'up');
        else placePlayer(x, far.y + far.h, 'down');
    }
    const stands = standsAt();
    showRoomAt(stands.x, stands.y);
    enterRoom();
    clearHint();
    play('door');
    dark = DOOR_DARK;
    if (leavesFirst) clockRuns = true;
    keepGame();
    return true;
}

/**
 * The last flame went out. The apprentice wakes in the keeper's bed with every flame lit:
 * what a fall costs is the walk back, on a clock that did not stop.
 */
function wake(): void {
    // In a dungeon it is the mouth of it they wake at, with its doors as they left them,
    // or a place nearer its creature once the way there is open
    const mouth = map.object(`${world.name}-mouth`);
    const rest = restOf(world.name);
    if (rest) {
        placePlayer(rest.x, rest.y, 'down');
    } else if (mouth && world.name !== firstMap) {
        placePlayer(mouth.x + mouth.w / 2 - TILE / 2, mouth.y - TILE, 'up');
    } else {
        enterMap(firstMap);
        const start = map.object('start');
        placePlayer(start ? start.x : 0, start ? start.y : 0, 'down');
    }
    player.health = player.healthMax;
    player.spared = 0;
    player.chill = 0;

    const stands = standsAt();
    showRoomAt(stands.x, stands.y);
    enterRoom();
    if (world.name === firstMap) {
        say("You wake in the keeper's bed, cold to the bone. You do not remember the walk back.");
    } else if (rest) {
        say(
            'You wake on the boards of the bell loft, under the Gravebell. You do not remember the climb.',
        );
    } else {
        say('You wake on the cold floor by the way out, with the night air on your face.');
    }
    keepGame();
}

function pickUp(): void {
    const kept = takeKept();
    if (kept && kept.name === 'flame') {
        player.healthMax = healthMax();
        player.health = player.healthMax;
        say(textOf(kept, 'text') || 'A flame to keep.');
        play('flame');
    } else if (kept) {
        showHint(kept.name === 'key' ? 'A key' : 'A great key, heavy and cold', 3);
        play(kept.name === 'key' ? 'key' : 'great key');
    }
    if (kept) keepGame();

    if (!spadeWaits || world.name !== firstMap) return;
    const stands = standsAt();
    if (math.dist(stands.x, stands.y, spadeHome.x + HALF, spadeHome.y + 7) > 10) return;
    spadeWaits = false;
    player.hasSpade = true;
    play('tool');
    showHint('The spade. Z swings it', 4);
}

/** What the spade does to what it met. Returns whether that was heard. */
function spadeLanded(struck: Struck, cx: number, cy: number): boolean {
    const x = cx * TILE + HALF;
    const y = cy * TILE + 7;
    switch (struck) {
        case 'cut':
            throwBits(x, y, 7, [40, 41, 39]);
            play('cut');
            return true;
        case 'dug':
            throwBits(x, y, 6, [87, 88, 86]);
            dug(cx, cy);
            return true;
        case 'grave':
            bury(cx, cy);
            return true;
        default:
            return false;
    }
}

/** Soft earth was dug: a lost name may lie under it. */
function dug(cx: number, cy: number): void {
    const name = nameUnder(cx, cy);
    if (!name) {
        showHint('Nothing but earth');
        play('dig');
        return;
    }
    finish(name);
    play('name');
    say(
        `A plate in the earth: ${textOf(name, 'text')}. ` +
            `That is ${namesFound()} of the ${namesToFind()} the village lost.`,
    );
    keepGame();
}

/** The spade struck an open grave: bury the grave good that is its own, if it is in hand. */
function bury(cx: number, cy: number): void {
    const grave = graveAt(cx, cy);
    const which = grave ? CREATURES.indexOf(textOf(grave, 'of')) : -1;
    if (!grave || which < 0 || (goods & (1 << which)) === 0) {
        const holds = gravesNow(goods).includes('held');
        showHint(
            holds ? 'What you hold is not from this grave' : 'An open grave. Nothing lies in it',
        );
        play('empty');
        return;
    }
    startBurial(grave, which);
    clearHint();
    play('name');
}

/** A burial has come a step on: the lid falls to, the earth goes back over it, and it is over. */
function buried(step: Step): void {
    const under = burial();
    if (step === 'shut' && under) {
        const { x, y } = under.grave;
        play('shut');
        throwBits(x + TILE, y + 18, 5, [87, 88]);
        throwBits(x + TILE, y + 36, 5, [87, 88]);
        return;
    }
    if (step === 'earth' && under) {
        finish(under.grave);
        play('bury');
        throwBits(under.grave.x + TILE, under.grave.y + 2 * TILE, 22, [87, 88, 86]);
        fillsIn(under.which);
        return;
    }
    play('candle');
    say(buriedText);
}

/** A grave is filled: light a candle for it, or end the night with the third. */
function fillsIn(which: number): void {
    const count = buriedCount();
    if (count === CREATURES.length) {
        // The last grave: the clock stops, and there is no game left to keep
        clockRuns = false;
        bestYet = keepBest(runTime);
        clearSave();
        ending = true;
        buriedText =
            `You lay the ${GRAVE_GOODS[which]} in the grave and fill it in. ` +
            'Under the earth something sighs, and is still. The third grave is shut. ' +
            'Up on the hill, a bell that no hand is ringing begins to toll.';
        return;
    }
    const lit = count <= BURIALS_THAT_LIGHT;
    player.healthMax = healthMax();
    player.health = player.healthMax;
    const shut = count === 1 ? 'One grave of three is shut.' : `${count} graves of three are shut.`;
    buriedText =
        `You lay the ${GRAVE_GOODS[which]} in the grave and fill it in. ` +
        `Under the earth something sighs, and is still. ${shut}` +
        `${lit ? ' A candle more burns for you.' : ''}${stirs()}`;
    keepGame();
}

/** What stirs where the night leads next, with a space before it, or '' when that creature has fallen. */
function stirs(): string {
    const goal = goalNow();
    if (!goal || gravesNow(goods).includes('held')) return '';
    return ` ${STIRS[goal]}`;
}

function throwBits(x: number, y: number, count: number, colours: number[]): void {
    for (let i = 0; i < count; i++) {
        bits.push({
            x: x + math.rnd(10) - 5,
            y: y + math.rnd(6) - 3,
            vx: math.rnd(60) - 30,
            vy: -22 - math.rnd(45),
            life: 0.3 + math.rnd(0.25),
            colour: colours[math.rndInt(colours.length)],
        });
    }
}

function updateBits(dt: number): void {
    for (const bit of bits) {
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.vy += 240 * dt;
        bit.life -= dt;
    }
    bits = bits.filter((bit) => bit.life > 0);
}

// =====================================================================
// Draw
// =====================================================================

export function _draw(): void {
    gfx.cls(COL_NIGHT);
    if (mode === 'title') {
        drawTitle();
        return;
    }
    if (mode === 'intro') {
        drawIntro();
        return;
    }
    if (mode === 'end' && modeTime >= TOLLING) {
        drawEnd();
        return;
    }
    if (dark <= 0) drawWorld();
    if (paused) dimRoom();
    drawHud(runTime, gravesNow(goods), namesFound(), namesToFind(), keysHeld(), holdsBigKey());
    if (paused) pauseChoice = drawPauseMenu();
    drawControls();
}

// Paused, the room is dimmed under the status strip and the line of help, which stay sharp
function dimRoom(): void {
    gfx.fillp(0x5a5a);
    gfx.rectfill(0, HUD_H, SCREEN_W - 1, SCREEN_H - 1, COL_NIGHT);
    gfx.fillp(0);
}

function drawWorld(): void {
    // The room is drawn under the status strip
    gfx.camera(math.flr(view.x), math.flr(view.y) - HUD_H);

    drawLayer(world.ground);
    drawLayer(world.props);
    drawLayer(hourLayer());
    const graves = gravesHere();
    if (outdoors()) {
        drawLampLight(stoneLights(graves, done));
        drawLids(graves.filter((grave) => !done(grave)));
    }
    for (const briar of climbingHere()) {
        const up = Number(briar.props.climbs) * TILE;
        drawThicket(briar.x - TILE, briar.y - up, briar.w + 2 * TILE, up + TILE);
    }
    drawEnemyShadows();
    if (fallen <= 0) drawPlayerShadow();
    drawEnemiesUnder();
    if (spadeWaits && world.name === firstMap) gfx.spr(S_SPADE_STUCK, spadeHome.x, spadeHome.y);
    // A thing to keep rises and falls a little where it lies
    for (const kept of keptHere()) {
        const sprite = kept.name === 'flame' ? S_FLAME : kept.name === 'key' ? S_KEY : S_BIG_KEY;
        gfx.spr(sprite, kept.x, kept.y - (math.flr(modeTime * 3) % 2));
    }
    // Who stands, from the back of the room to the front, among the tops of what stands there
    const figures = enemyFigures().concat(bossFigures());
    if (outdoors()) figures.push(...stoneFigures(graves, done, modeTime));
    if (fallen <= 0) figures.push({ foot: player.y + TILE, draw: drawPlayer });
    drawStanding(figures);
    // A peal goes out from the hammer in a ring
    if (player.pealed < PEAL_TIME) {
        const reach = 9 + (PEAL_REACH - 9) * (player.pealed / PEAL_TIME);
        gfx.circ(math.flr(player.x) + HALF, math.flr(player.y) + HALF, math.flr(reach), COL_PALE);
    }
    for (const bit of bits) gfx.pset(math.flr(bit.x), math.flr(bit.y), bit.colour);
    drawEnemiesOver();
    // The dark of a dark room lies over all of it, and what is of the dark shows in it
    light();
    for (const room of darkInSight()) drawDarkness(room.x, room.y, room.w, room.h);
    drawEnemiesInDark();
    drawBossInDark();
    if (fallen <= 0 && !sliding() && !saying() && !burial()) {
        if (faced() || epitaphFaced() !== '') drawZ();
        else drawMark(besideToUse());
    }

    gfx.camera(0, 0);

    // The last flame is out: the dark closes over the room in bars that thicken
    if (fallen > 0) {
        const gap = 1 + math.flr((fallen / FALL_TIME) * 6);
        for (let y = HUD_H; y < SCREEN_H; y += gap) gfx.line(0, y, SCREEN_W - 1, y, COL_NIGHT);
    }

    // The bell's toll washes the room pale, in bars that thin out
    if (toll > 0) {
        const gap = 1 + math.flr((1 - toll / TOLL_TIME) * 6);
        for (let y = HUD_H; y < SCREEN_H; y += gap) gfx.line(0, y, SCREEN_W - 1, y, COL_PALE);
    }
    drawBossHealth();
}

// The blows a creature can still take, as marks at the head of its room
function drawBossHealth(): void {
    const health = bossHealth();
    if (!health || fallen > 0) return;
    const w = health.of * PIP_STEP - 3;
    const x = math.flr((SCREEN_W - w) / 2);
    const y = HUD_H + 4;
    gfx.rectfill(x - 2, y - 2, x + w + 1, y + PIP + 1, COL_NIGHT);
    for (let i = 0; i < health.of; i++) {
        const colour = i < health.left ? COL_RED : COL_NAVY;
        gfx.rectfill(x + i * PIP_STEP, y, x + i * PIP_STEP + PIP - 1, y + PIP - 1, colour);
    }
}

// A mark over the apprentice's head: Z does something here other than swing
function drawZ(): void {
    const x = math.flr(player.x) + 3;
    const y = math.flr(player.y) - 22;
    gfx.rectfill(x - 1, y - 1, x + gfx.textWidth('Z'), y + 7, COL_NIGHT);
    gfx.print('Z', x, y, COL_WHITE);
}

/** A small mark that bobs over something near to use with Z, so that it is not walked past. */
function drawMark(thing: DithrMapObject | null): void {
    if (!thing) return;
    const x = math.flr(thing.x + thing.w / 2) - 2;
    const y = math.flr(thing.y) - 6 + (math.flr(sys.frame() / MARK_BOB) % 2);
    for (let row = 0; row < 3; row++) {
        gfx.line(x + row, y + row + 1, x + 4 - row, y + row + 1, COL_NIGHT);
        gfx.line(x + row, y + row, x + 4 - row, y + row, COL_PALE);
    }
}

/** The apprentice on the title and at dawn, before the graves. */
function titleFigures(): Figure[] {
    const x = view.x + TITLE_STANDS.x;
    const y = view.y + TITLE_STANDS.y;
    const draw = (): void => {
        drawArt(S_SHADOW, x + 2, y + TILE + 7, 3, 1);
        drawArt(S_PLAYER_UP[1], x, y, FIGURE, FIGURE);
    };
    return [{ foot: y + 2 * TILE, draw }];
}

function drawTitle(): void {
    gfx.pal();
    drawNight(0, HORIZON + 2, 402, modeTime);
    drawGraveyard(TITLE_FRAME, modeTime, { others: titleFigures() });
    // The ground under the menu goes dark towards the foot of the screen
    gfx.fillp(0xa5a5);
    gfx.rectfill(0, 224, SCREEN_W - 1, SCREEN_H - 1, COL_NIGHT);
    gfx.fillp(0xf5f5);
    gfx.rectfill(0, 236, SCREEN_W - 1, SCREEN_H - 1, COL_NIGHT);
    gfx.fillp(0);

    drawLogo(SCREEN_W / 2, 8, modeTime);
    printShadowed('The night will not end', 47, 1);
    const best = readBest();
    if (best > 0) {
        const found = readKeeperFound() ? ', keeper found' : '';
        printCentred(`Best night ${formatTime(best)}${found}`, 256, COL_LIGHT_SLATE, 1);
    }
    if (!hasSave() && best <= 0) {
        const how = onTouch()
            ? 'Drag on the left to walk, Z to swing the spade'
            : 'Arrows or WASD to walk, Z to swing, P to pause';
        printCentred(how, 256, COL_LIGHT_SLATE, 1);
    }
    titleChoice = drawTitleMenu();
}

function drawEnd(): void {
    gfx.pal();
    const since = modeTime - TOLLING;

    // The sun comes up behind the village, and its light lies on the graveyard
    LIT_FROM.forEach((colour, i) => gfx.pal(colour, LIT_TO[0][i], 1));
    drawDawn(HORIZON + 2, Math.min(since * SUN_CLIMBS, SUN_UP));
    drawGraveyard(TITLE_FRAME, modeTime, { lamps: false, others: titleFigures() });

    printShadowed('DAWN', 8, 4);
    const best = bestYet ? 'A new best night' : `Best night ${formatTime(readBest())}`;
    const keeper = keeperFreed() ? 'The keeper is home' : 'The keeper is still missing';
    gfx.rectfill(90, 222, SCREEN_W - 91, 267, COL_NIGHT);
    gfx.rect(90, 222, SCREEN_W - 91, 267, COL_SLATE);
    printCentred('The Gravebell tolls, and the night is over', 226, COL_WHITE, 1);
    printCentred(`Your time ${formatTime(runTime)}`, 238, COL_PALE, 1, 168);
    printCentred(best, 238, COL_PALE, 1, 312);
    printCentred(`Lost names: ${namesFound()} of ${namesToFind()}`, 248, COL_PALE, 1, 168);
    printCentred(keeper, 248, COL_PALE, 1, 312);
    if (since > 1.5 && math.flr(modeTime * 2) % 2 === 0) {
        printCentred(onTouch() ? 'Tap' : 'Press Z', 258, COL_WHITE, 1);
    }
}
