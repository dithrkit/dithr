// The dungeon that is open: its seed, all that was done in it, and the state that this leads to. On a
// descent that is a dungeon for each floor, with a market in front of each.

import { isMonster, valueOf } from './cards';
import { dayOf, daySeed, deckOf } from './daily';
import {
    beginDescent,
    dangerOf,
    deal,
    dealsWithout,
    descentScore,
    enterFloor,
    isThrough,
    leaveFloor,
    offers,
    type Deal,
    type Descent,
    type Purchase,
} from './descent';
import { actionOf, dealOf, letterOf, letterOfDeal } from './letters';
import {
    openDungeon,
    play,
    scoreOf,
    type Action,
    type Happening,
    type Relic,
    type State,
} from './rules';
import { dropOpen, keepOpen, keepResult, readOpen, type Mode } from './save';

const SEED_MOST = 1e9;

export const game = {
    mode: 'classic' as Mode,
    /** The day of a daily dungeon. */
    day: 0,
    seed: 0,
    /** A descent, and whether the player is in a market, where `state` is still the floor above. */
    run: undefined as Descent | undefined,
    inMarket: false,
    /** The descent before each thing that was done in this market, for undo. */
    dealt: [] as Descent[],
    state: openDungeon([]),
    /** The states before, for undo, and the letters of all that was done. */
    before: [] as State[],
    done: '',
    /** Whether the last thing done showed a new card. There is no way back past that. */
    showedNew: true,
    /** The monsters that this dungeon had, and those slain on the floors above. */
    monsters: 0,
    slainAbove: 0,
    /** Set at the end. */
    score: 0,
    isBest: false,
    /** The card that was faced last. */
    lastCard: 0,
};

const countMonsters = ({ deck, room }: State): number =>
    [...deck, ...room].filter(isMonster).length;

/** Begin a dungeon at its first room. */
function openTo(state: State): void {
    game.state = state;
    game.before = [];
    game.showedNew = true;
    game.lastCard = 0;
    game.monsters = countMonsters(state);
}

function begin(mode: Mode, number: number): void {
    const down = mode === 'descent';
    game.mode = mode;
    game.day = mode === 'daily' ? number : 0;
    game.seed = mode === 'daily' ? daySeed(number) : number;
    game.run = down ? beginDescent(number) : undefined;
    game.inMarket = down;
    game.dealt = [];
    game.done = '';
    game.slainAbove = 0;
    game.isBest = false;
    openTo(openDungeon(down ? [] : deckOf(game.seed)));
}

/** Keep the dungeon as it is now. */
const keep = (): void =>
    keepOpen(game.mode, game.mode === 'daily' ? game.day : game.seed, game.done);

function step(action: Action): Happening[] {
    const { state, happened } = play(game.state, action);
    if (!happened.length) return happened;
    game.before.push(game.state);
    if (action.type === 'take') game.lastCard = game.state.room[action.place];
    game.done += letterOf(action);
    game.state = state;
    game.score = scoreOf(state);
    game.showedNew = happened.some((one) => one.type === 'dealt' && one.places.length > 0);
    if (game.run && state.over === 'won') leave(game.run, state);
    return happened;
}

/** Out of a floor: into the market below it, or out of it all. */
function leave(run: Descent, state: State): void {
    game.run = leaveFloor(run, state);
    game.score = descentScore(game.run);
    if (isThrough(game.run)) return;
    game.slainAbove += game.monsters;
    game.monsters = 0;
    game.inMarket = true;
    game.dealt = [];
}

function stepDeal(what: Deal): boolean {
    const { run } = game;
    if (!run || !game.inMarket) return false;
    if (what.type === 'enter') {
        // Nobody goes down without the gift
        if (!run.relics.length) return false;
        openTo(enterFloor(run, dangerOf(run, what.door)));
        game.inMarket = false;
    } else {
        const after = deal(run, what);
        if (after.gold === run.gold && after.relics === run.relics) return false;
        game.dealt.push(run);
        game.run = after;
    }
    game.done += letterOfDeal(what);
    return true;
}

/** Whether the whole of it is over, and not only a floor. */
export const isOver = (): boolean => game.state.over !== '' && !game.inMarket;

export function startDungeon(mode: 'classic' | 'descent'): void {
    begin(mode, math.rndInt(SEED_MOST));
    keep();
}

/** Open a dungeon again, by its seed or its day, and go to where it was left. */
export function goOn(mode: Mode, number: number, done: string): void {
    begin(mode, number);
    for (const letter of done) {
        if (game.inMarket) stepDeal(dealOf(letter));
        else step(actionOf(letter));
    }
}

export const today = (): number => dayOf(new Date());

/** What was done in today's dungeon, or nothing if it wasn't begun. */
export function doneToday(): string | undefined {
    const open = readOpen('daily');
    return open?.number === today() ? open.done : undefined;
}

/** How a daily dungeon stands: whether it is over, and its score. */
export function standOf(day: number, done: string): { over: State['over']; score: number } {
    let state = openDungeon(deckOf(daySeed(day)));
    for (const letter of done) state = play(state, actionOf(letter)).state;
    return { over: state.over, score: scoreOf(state) };
}

/** Today's dungeon: a new one, or the one that was left, or what came of it. */
export function openDaily(): void {
    goOn('daily', today(), doneToday() ?? '');
    keep();
}

/** Do something in the dungeon. Gives back what happened, which is nothing if it isn't allowed. */
export function act(action: Action): Happening[] {
    const happened = step(action);
    if (!happened.length) return happened;
    if (isOver()) {
        const won = game.state.over === 'won';
        game.isBest = keepResult(game.mode, {
            won,
            // A descent only has a score for who came through
            score: won || !game.run ? game.score : undefined,
            slain: slain(),
            fellTo: won ? undefined : valueOf(game.lastCard),
            day: game.mode === 'daily' ? game.day : undefined,
        });
    }
    // The end of a daily dungeon can be looked at for the rest of the day
    if (isOver() && game.mode !== 'daily') dropOpen(game.mode);
    else keep();
    return happened;
}

/** Do something in the market. Gives back whether it was allowed. */
export function makeDeal(what: Deal): boolean {
    const made = stepDeal(what);
    if (made) keep();
    return made;
}

/** Take back the last thing done in this market. */
export function undoDeal(): boolean {
    const before = game.dealt.pop();
    if (!before) return false;
    game.run = before;
    game.done = game.done.slice(0, -1);
    keep();
    return true;
}

/** Give one kind of purchase back, and keep what else was done in this market. */
export function giveBack(kind: Purchase): boolean {
    const { run, dealt } = game;
    if (!run || !dealt.length) return false;
    const at = game.done.length - dealt.length;
    const deals = [...game.done.slice(at)].map(dealOf);
    if (!deals.some((what) => what.type === kind)) return false;
    game.run = dealt[0];
    game.done = game.done.slice(0, at);
    game.dealt = [];
    for (const what of dealsWithout([...dealt, run], deals, kind)) stepDeal(what);
    keep();
    return true;
}

/** The descent as it was when the player came to this market. */
export const runBefore = (): Descent | undefined => game.dealt[0] ?? game.run;

/** The relics that this market had when the player came. */
export function offersHere(): Relic[] {
    const run = runBefore();
    return run ? offers(run) : [];
}

/** The monsters that were faced and lost. */
function slain(): number {
    const here = game.monsters - (game.inMarket ? 0 : countMonsters(game.state));
    return game.slainAbove + here - (game.state.over === 'died' ? 1 : 0);
}

export const canUndo = (): boolean => game.before.length > 0 && !game.showedNew && !game.state.over;

/**
 * Take back the last card. All four cards of a room are seen from the start, so nothing is learned
 * this way. It stops where a new room was dealt.
 */
export function undo(): boolean {
    if (!canUndo()) return false;
    const before = game.before.pop();
    if (!before) return false;
    game.state = before;
    game.done = game.done.slice(0, -1);
    game.showedNew = !before.touched;
    keep();
    return true;
}

/** Leave the dungeon for good. It counts as lost, but without a score. */
export function giveUp(): void {
    keepResult(game.mode, { won: false, slain: slain() });
    dropOpen(game.mode);
}
