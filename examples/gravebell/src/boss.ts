// The creature that keeps a dungeon's den: an object of the map with the type `boss`.
// `kind` says which it is, and `flag` is the world's flag that is set when it falls, after
// which it does not rise again. Each creature is a file of its own:
//
//   werewolf  werewolf.ts: the Barrow's den, and its bell
//   vampire   vampire.ts: Mourne Manor's dark hall, and its four sconces

import { Blow } from './enemies';
import {
    clearVampire,
    drawVampire,
    drawVampireInDark,
    raiseVampire,
    strikeVampire,
    updateVampire,
    vampireFallen,
} from './vampire';
import { clearWolf, drawWolf, raiseWolf, strikeWolf, updateWolf, wolfFallen } from './werewolf';

export { ringDen } from './werewolf';

/** Raise the creature among a room's things, unless it has fallen already. */
export function raiseBoss(things: DithrMapObject[]): void {
    raiseWolf(things);
    raiseVampire(things);
}

export function clearBoss(): void {
    clearWolf();
    clearVampire();
}

export function updateBoss(dt: number): void {
    updateWolf(dt);
    updateVampire(dt);
}

/** The thing of a creature that has just fallen, once, or null. */
export function bossFallen(): DithrMapObject | null {
    return wolfFallen() ?? vampireFallen();
}

/** The spade lands at a pixel of the map. `turned` is a blow the creature did not feel. */
export function strikeBoss(x: number, y: number): Blow {
    const blow = strikeWolf(x, y);
    return blow === 'nothing' ? strikeVampire(x, y) : blow;
}

/** Draw the creature, before the apprentice and under the dark of a dark room. */
export function drawBoss(): void {
    drawWolf();
    drawVampire();
}

/** Draw what of the creature shows in the dark, after the dark is laid. */
export function drawBossInDark(): void {
    drawVampireInDark();
}
