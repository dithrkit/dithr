// How often a dungeon and a descent are won, by a player who looks at the open room only and by one
// who weighs what may come. Run it after a change to a number in rules.ts or descent.ts, for the
// seconds given: npm run balance -- 20

import { dungeonCards, numbersFrom, shuffled } from "../src/cards";
import {
    beginDescent,
    buyRelic,
    doors,
    enterFloor,
    isThrough,
    leaveFloor,
    offers,
    RELIC_PRICES,
    rest,
    withRelic,
} from "../src/descent";
import { openDungeon, type State } from "../src/rules";
import { playOut, playSkilled } from "./player";

type Player = (start: State, seed: number) => State;
const PLAYERS: Record<string, Player> = {
    simple: (start) => playOut(start),
    skilled: (start, seed) => playSkilled(start, seed, 10, 6),
};
/** Health that is bought back before a relic is. */
const REST_FIRST = 14;

const winsDungeon = (player: Player, seed: number): boolean =>
    player(openDungeon(shuffled(dungeonCards(), numbersFrom(seed))), seed).over === "won";

/** Takes any gift and any door, and buys the dearest relic it can. */
function winsDescent(player: Player, seed: number): boolean {
    const next = numbersFrom(-seed);
    let run = beginDescent(seed);
    run = withRelic(run, shuffled(offers(run), next)[0]);
    while (!isThrough(run)) {
        const end = player(enterFloor(run, shuffled(doors(run), next)[0]), seed);
        if (end.over !== "won") return false;
        run = leaveFloor(run, end);
        run = rest(run, Math.max(0, REST_FIRST - run.health));
        const dearest = offers(run).sort((a, b) => RELIC_PRICES[b] - RELIC_PRICES[a]);
        for (const relic of dearest) run = buyRelic(run, relic);
        run = rest(run);
    }
    return true;
}

const seconds = Number(process.argv[2]) || 20;
for (const [name, player] of Object.entries(PLAYERS)) {
    for (const [what, wins] of Object.entries({ dungeon: winsDungeon, descent: winsDescent })) {
        const until = Date.now() + (seconds * 1000) / 4;
        let won = 0;
        let seed = 0;
        while (Date.now() < until) if (wins(player, ++seed)) won++;
        console.log(`${name} player, ${what}: ${Math.round((won / seed) * 100)}% of ${seed} won`);
    }
}
