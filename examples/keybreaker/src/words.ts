// The words. There is one list for all sectors and layouts: a sector takes those that its known keys
// can spell.

const WORDS = `
ask ash add all dad fad gas had has lad sad sag gala dash fall falls flag flags flash flask gash glad
glass half hall hash lash salad saga shall slash slag sash alas asks jag jags flak alfalfa
leaf jade slide field shield skill idea ideal edge ledge hedge sledge glide said aside kids hide side
seal lead lake jail fail gale deal heal shelf self sail legal fled desk disk sleigh fiddle disagree
liked killed giggle allied sidled flashlike skedaddled jiggle life like safe sake sigil fake file hillside seashell eggshell shielded falsified sidesaddle highlife fiddled giggled
ridge fuel surge rush hull skull guard laser fire fired hard drill rider figure failure gear rare ruler
lure dark shark share sure issue fridge guide guess grass argue large lurk dusk flare glare radar
radius shuffle rugged jagged jeer judge refuel hurled shudder disguise fireguard railgun rear regardless residual figurehead safeguard surefire disguised gradual failures
asteroid outside orders trust steel rotate target route star start stars light lights rift thruster
fleet turret hostile shuttle outer little shoot rotor store gold loot ghost throttle settle title
total stellar dust salute freighter altitude satellite solar toolkit jolt jet joust ought other thrusters asteroids altogether illustrated latitude outsiders headlights solitude
rocket launch window console crew hatch check attack sonic cannon engine station scanner signal docking
canister collision unknown wing wreck wander wings nuclear direction distance electron neutron
science cruise course incoming section ascend hangar corridor join crash counter wall watch worn acceleration coordinates destination interstellar declaration countdown constellation reconstruct lighthouse
comet planet mystery pilot map moon space ship plasma pulse empty system major impact atmosphere escape
component empire army memory display energy telemetry trophy jump copper cosmos crystal damage
deploy emergency mission mayday payload sympathy gyro myth lamp ramp damp transmission trajectory hyperspace spaceship temperature planetarium symphony
gravity quasar vortex orbit cabin beacon black zero zone zigzag axis exit extra vacuum void velocity
navigate cobalt blizzard quick quiet equator exploit galaxy nebula blast blaze probe bridge seven haze
frozen squad quantum matrix oxygen beyond voyage explosion maximum quest vivid buzz jinx box vex observatory exploration supernova navigation investigate breakthrough equilibrium explosives
`
    .trim()
    .split(/\s+/);

/** The words that some keys can spell. */
export function wordsFrom(keys: string): string[] {
    return WORDS.filter((word) => [...word].every((char) => keys.includes(char)));
}
