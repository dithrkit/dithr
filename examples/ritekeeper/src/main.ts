// Ritekeeper
//
// A keeper closes a seal that monsters come through, and has to live until it is shut. The player
// only walks: the weapons fire by themselves.
//
// Monsters walk at the keeper, the dead leave orbs, and each level the orbs make throws the
// monsters back and lets the player choose one of three upgrades. After ten minutes the stag comes. Walk
// with the arrows or WASD, a pad's stick or D-pad, or a finger anywhere on a touch screen. Esc, P or
// START pauses.
//
// The picture files, palette.hex and arena.json can be opened and changed in `dithr-dev --editor`.

import * as uikit from '@dithrkit/sdk/uikit';
import {
    drawGround,
    drawRunes,
    drawShadows,
    drawStanding,
    fillEllipse,
    initArena,
    lookAt,
    updateShake,
    view,
} from './arena';
import { drawBell, resetBell, updateBell } from './bell';
import {
    bossCame,
    bossFell,
    bossHealth,
    bossOut,
    bossRoars,
    drawBoss,
    drawBossGlint,
    drawBossMarks,
    endBoss,
    resetBoss,
    updateBoss,
    updateBossEnd,
} from './boss';
import { drawBombMarks, drawBombs, resetBombs, updateBombs } from './bombs';
import { drawChoice, resetChoice, updateChoice } from './choice';
import { drawControls, initControls, pausePressed, updateControls, walk } from './controls';
import {
    clearDead,
    drawCrowd,
    drawCrowdShadows,
    drawElders,
    drawBlowMarks,
    isCovered,
    resetCrowd,
    updateCrowd,
    updateResting,
} from './crowd';
import { drawEffects, resetEffects, updateEffects } from './effects';
import { drawEmbers, resetEmbers, updateEmbers } from './embers';
import { drawChestMarks, drawDrops, resetDrops, updateDrops } from './orbs';
import { resetNight, updateNight } from './night';
import {
    cameraAt,
    drawPortal,
    isWaking,
    openPortal,
    resetPortal,
    updatePortal,
    updateWaking,
} from './portal';
import { dimPicture, drawBossBar, drawBossName, drawEnd, drawHud } from './hud';
import {
    drawHealth,
    drawKeeper,
    drawKeeperLight,
    drawKeeperThrough,
    keeper,
    placeKeeper,
    updateKeeper,
} from './keeper';
import { drawLantern, resetLantern, updateLantern } from './lantern';
import {
    beginControls,
    drawHowTo,
    drawPause,
    drawTitle,
    endControls,
    initMenus,
    openPause,
    openTitle,
    pressed,
} from './menus';
import { drawFlames, drawFlasks, drawPools, resetOil, updateOil } from './oil';
import { resetRun, run, RUN_TIME } from './run';
import { keepBest, readBest, readSettings } from './save';
import {
    drawSealing,
    keeperStands,
    portalStands,
    resetSealing,
    runesLeft,
    sealedFor,
    sealingCamera,
    startSealing,
    updateSealing,
} from './sealing';
import { COL_SHADOW } from './sheet';
import { play, setQuiet, setTune, setVolumes, updateSound, type Tune } from './sound';
import {
    drawSurge,
    drawSurgeRing,
    drawSurgeText,
    isChoosing,
    resetSurge,
    surgeSpeed,
    updateSurge,
} from './surge';
import { drawThorns, resetThorns, updateThorns } from './thorns';
import { resetUpgrades, upgradesLeft } from './upgrades';
import { drawWispLight, drawWisps, resetWisps, updateWisps } from './wisps';

/** Seconds after a run was lost before its words come. After one that was won the seal is shut first. */
const WORDS_AFTER = 1.2;
/** Seconds the words are there before the player can go on. */
const AGAIN_AFTER = 0.8;
/** From this second on the night's tune is wilder. */
const LATE = 300;

/** Seconds since the cart started, for what moves by itself. */
let clock = 0;
/** The middle of the seal. */
let middle = { x: 0, y: 0 };
/** Whether the title is there, and not a run, and seconds since either came. */
let onTitle = true;
let since = 0;
let paused = false;
/** How the run ended, how many seconds ago, and whether it was the best one yet. */
let end: { won: boolean; clock: number; isBest: boolean } | undefined;

export function _init(): void {
    // Without this every run would be the same
    math.seed(Date.now() % 0x7fffffff);
    middle = initArena();
    readSettings();
    setVolumes();
    initControls();
    initMenus();
    goToTitle();

    // Whoever goes to another window doesn't want to die meanwhile
    evt.on('sys:focus_lost', () => {
        if (canPause()) pause();
    });
}

function goToTitle(): void {
    startRun();
    onTitle = true;
    openTitle();
}

/** Whether there is a fight to pause. While the player chooses an upgrade it stands still anyway. */
function canPause(): boolean {
    return !onTitle && !paused && !end && !isChoosing();
}

/** Whether the stick is there for a finger. */
function canWalk(): boolean {
    return !onTitle && !paused && !isChoosing() && !keeperStands() && wordsClock() < 0;
}

function pause(): void {
    paused = true;
    openPause();
}

function startRun(): void {
    end = undefined;
    onTitle = false;
    paused = false;
    since = 0;
    resetRun();
    resetCrowd();
    resetNight();
    resetBoss();
    resetPortal();
    resetSealing();
    resetDrops();
    resetEffects();
    resetUpgrades();
    resetChoice();
    resetLantern();
    resetWisps();
    stopWeapons();
    resetBombs();
    resetSurge();
    placeKeeper(middle.x, middle.y);
    // The monsters come from outside the picture, so it has to be in its place
    follow();
}

/** Let the camera follow the keeper, or go to the seal when the stag comes and when it has fallen. */
function follow(): void {
    const { x, y } = sealingCamera() ?? cameraAt();
    lookAt(x, y);
}

/** Take away what the weapons left in the arena. */
function stopWeapons(): void {
    resetEmbers();
    resetThorns();
    resetBell();
    resetOil();
}

export function _fixedUpdate(dt: number): void {
    updateSound();
    setTune(tuneNow());
    setQuiet(paused || (!onTitle && isChoosing()));
    updateControls(canWalk());
    if (keeperStands()) {
        walk.x = 0;
        walk.y = 0;
    }
    if (paused) {
        updateShake(dt);
        return;
    }
    clock += dt;
    since += dt;
    if (onTitle) return;
    if (canPause() && pausePressed()) {
        pause();
        return;
    }
    if (end) {
        const before = wordsClock();
        end.clock += dt;
        if (before < 0 && wordsClock() >= 0) play('scroll');
        updateKeeper(dt);
        // What was thrown still comes down
        updateBombs(dt);
        // What flies to the keeper still gets there
        if (end.won) updateDrops(dt);
        updateResting(dt);
        updateBossEnd(dt);
        updatePortal(dt);
        updateSealing(dt);
    } else if (isWaking()) {
        walk.x = 0;
        walk.y = 0;
        updateKeeper(dt);
        updateWaking(dt);
    } else if (isChoosing()) {
        // The fight waits for the choice, and all that moves with it
        updateChoice(dt);
        return;
    } else {
        fight(dt);
    }
    updateEffects(dt);
    updateShake(dt);
    follow();
}

/** The tune for what happens now, or null for silence. */
function tuneNow(): Tune | null {
    if (onTitle) return 'title';
    if (end) return wordsClock() < 0 ? null : end.won ? 'won' : 'lost';
    // The stag comes in silence
    if (isWaking()) return null;
    if (bossCame()) return 'stag';
    return run.time < LATE ? 'night' : 'late night';
}

/** Seconds since the words came at the end of a run, below 0 before that. */
function wordsClock(): number {
    if (!end) return -1;
    return end.won ? sealedFor() : end.clock - WORDS_AFTER;
}

function fight(real: number): void {
    // The force of a new level slows down all but itself
    const dt = real * surgeSpeed();
    const runes = litRunes();
    run.time += dt;
    if (litRunes() > runes) play('rune');
    updateKeeper(dt);
    if (run.time < RUN_TIME) {
        updateNight(dt);
    } else if (!bossCame() && run.picks + run.gifts === 0) {
        // All stands still while the stag comes
        stopWeapons();
        resetBombs();
        openPortal(middle.x, middle.y);
        return;
    }
    updateBoss(dt);
    updatePortal(dt);
    updateCrowd(dt);
    updateSurge(real);
    updateBombs(dt);
    updateLantern(dt);
    updateEmbers(dt);
    updateWisps(dt);
    updateThorns(dt);
    updateBell(dt);
    updateOil(dt);
    clearDead();
    updateDrops(dt);
    if (keeper.health <= 0) {
        finish(false);
        stopWeapons();
        endBoss(false);
    } else if (bossFell()) {
        finish(true);
        stopWeapons();
        resetBombs();
        endBoss(true);
        startSealing(middle.x, middle.y);
    }
}

/** End the run, and keep it if it was the best. */
function finish(won: boolean): void {
    const { time, level, kills } = run;
    end = { won, clock: 0, isBest: keepBest({ won, time, level, kills }) };
}

/** One rune lights each minute. */
function litRunes(): number {
    return math.min(math.flr(run.time / 60), 10);
}

export function _draw(): void {
    if (onTitle) {
        lookAt(middle.x, middle.y);
        if (drawTitle(since)) {
            startRun();
            play('begin');
        }
        return;
    }
    // Again, as the window can have changed
    follow();
    cam.set(view.x, view.y);

    // The weapons rest while the stag comes, and after the end
    const fights = !end && !isWaking();

    drawGround();
    if (portalStands()) drawPortal();
    drawSealing();
    drawRunes(runesLeft(litRunes()));
    drawKeeperLight(clock);
    drawPools();
    drawBell();
    drawBombMarks();
    drawBlowMarks();
    drawBossMarks();
    if (!end) drawSurgeRing();
    drawShadows();
    drawCrowdShadows();
    fillEllipse(keeper.x, keeper.y, 8, 2.5, COL_SHADOW);
    if (fights) drawWispLight();
    drawDrops();

    gfx.dlBegin();
    drawStanding();
    drawCrowd();
    drawBoss();
    drawKeeper();
    drawThorns();
    drawFlames();
    if (fights) drawWisps();
    gfx.dlEnd();
    if (!end) drawBossGlint();

    drawEmbers();
    drawFlasks();
    drawBombs();
    if (fights) drawLantern();
    drawElders();
    drawHealth();
    if (!end) drawSurge();
    drawEffects();
    if (isCovered(keeper.x, keeper.y)) drawKeeperThrough();
    if (!end) drawSurgeText();

    cam.reset();
    if (!end) drawChestMarks(clock);
    // With only the healing left there is nothing to ask
    if (!end && isChoosing() && upgradesLeft()) {
        // What the keeper has stays bright, as it matters for the choice
        dimPicture();
        drawHud();
        if (bossCame()) drawBossBar(bossHealth());
        drawChoice();
        return;
    }
    const words = wordsClock();
    if (end && words > 0) {
        drawEndWords(end, words);
        return;
    } else {
        drawHud();
        if (bossOut() && !end?.won) drawBossBar(bossHealth());
        if (bossRoars()) drawBossName();
        if (!paused) drawHowTo();
    }
    if (paused) {
        dimPicture();
        const chosen = drawPause();
        if (chosen === 'resume') {
            paused = false;
            play('choose');
        }
        if (chosen === 'leave') goToTitle();
        return;
    }
    if (!keeperStands()) drawControls();
}

/** Say how the run went, and let the player go on. */
function drawEndWords({ won, isBest }: { won: boolean; isBest: boolean }, words: number): void {
    const room = drawEnd(won, words, words > AGAIN_AFTER, litRunes(), readBest(), isBest);
    if (!room) return;
    beginControls();
    const half = room.w / 2 - 3;
    const h = uikit.size.ctrl;
    if (pressed('again', { ...room, w: half, h }, won ? 'Play again' : 'Try again')) startRun();
    if (pressed('title', { ...room, x: room.x + half + 6, w: half, h }, 'Main Menu')) goToTitle();
    endControls();
}
