// The creature that keeps a dungeon's den: an object of the map with the type `boss`.
// `kind` says which it is, and `flag` is the world's flag that is set when it falls, after
// which it does not rise again. Each creature is a file of its own:
//
//   werewolf  werewolf.ts: the Barrow's den, and its bell
//   vampire   vampire.ts: Mourne Manor's dark hall, and its four sconces
//   banshee   banshee.ts: the tower's belfry, its two bells and the hour

import {
    bansheeAt,
    bansheeFallen,
    bansheeFoot,
    bansheeHealth,
    clearBanshee,
    drawBanshee,
    pealBanshee,
    raiseBanshee,
    strikeBanshee,
    updateBanshee,
} from './banshee';
import { Figure } from './art';
import { Blow } from './enemies';
import type { Sighted } from './room';
import {
    clearVampire,
    drawVampire,
    drawVampireInDark,
    mourneAt,
    mourneFoot,
    raiseVampire,
    strikeVampire,
    updateVampire,
    vampireFallen,
    vampireHealth,
} from './vampire';
import {
    clearWolf,
    drawWolf,
    raiseWolf,
    strikeWolf,
    updateWolf,
    wolfAt,
    wolfFallen,
    wolfFoot,
    wolfHealth,
} from './werewolf';

export { ringBelfry } from './banshee';
export { ringDen } from './werewolf';

/** Raise the creature among a room's things, unless it has fallen already. */
export function raiseBoss(things: DithrMapObject[]): void {
    raiseWolf(things);
    raiseVampire(things);
    raiseBanshee(things);
}

export function clearBoss(): void {
    clearWolf();
    clearVampire();
    clearBanshee();
}

export function updateBoss(dt: number): void {
    updateWolf(dt);
    updateVampire(dt);
    updateBanshee(dt);
}

/** The blows the creature here can still take, and how many it could at first, or null. */
export function bossHealth(): { left: number; of: number } | null {
    return wolfHealth() ?? vampireHealth() ?? bansheeHealth();
}

/** The thing of a creature that has just fallen, once, or null. */
export function bossFallen(): DithrMapObject | null {
    return wolfFallen() ?? vampireFallen() ?? bansheeFallen();
}

/** The spade lands at a pixel of the map. `turned` is a blow the creature did not feel. */
export function strikeBoss(x: number, y: number): Blow {
    let blow = strikeWolf(x, y);
    if (blow === 'nothing') blow = strikeVampire(x, y);
    return blow === 'nothing' ? strikeBanshee(x, y) : blow;
}

/** The bell hammer peals at a pixel of the map, and carries `reach` pixels. */
export function pealBoss(x: number, y: number, reach: number): void {
    pealBanshee(x, y, reach);
}

/** Where the creature is for the view, or null. */
export function bossAt(): Sighted | null {
    return wolfAt() ?? mourneAt() ?? bansheeAt();
}

/** The creature as something that stands in the room, or nothing. */
export function bossFigures(): Figure[] {
    const foot = wolfFoot() ?? mourneFoot() ?? bansheeFoot();
    return foot === null ? [] : [{ foot, draw: drawBoss }];
}

function drawBoss(): void {
    drawWolf();
    drawVampire();
    drawBanshee();
}

/** Draw what of the creature shows in the dark, after the dark is laid. */
export function drawBossInDark(): void {
    drawVampireInDark();
}
