// Every text of the game, in English. The other languages have the type of this one, so the type
// check says which text they lack. A text about a creature or a thing is a function that is given
// what facts.ts says of it: a sentence made of pieces could not be put into another language, which
// has its own articles, genders and cases. The name on the title is drawn, and stays as it is.

import {
    ArmourId,
    Being,
    capital,
    ColourId,
    Death,
    Doing,
    Effect,
    GearId,
    Ground,
    isMany,
    ItemId,
    Killer,
    PotionId,
    ScrollId,
    SpeciesId,
    StaffId,
    Thing,
    WeaponId,
} from './facts';

// ---------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------

const BEINGS: Record<SpeciesId, string> = {
    rat: 'rat',
    jackal: 'jackal',
    kobold: 'kobold',
    goblin: 'goblin',
    archer: 'goblin archer',
    ooze: 'cave ooze',
    cultist: 'cultist',
    blade: 'spirit blade',
    monkey: 'monkey',
    ogre: 'ogre',
    warden: 'Warden',
};

const STRIKES: Record<SpeciesId, string> = {
    rat: 'bites',
    jackal: 'bites',
    kobold: 'stabs',
    goblin: 'slashes',
    archer: 'shoots',
    ooze: 'smothers',
    cultist: 'strikes',
    blade: 'cuts',
    monkey: 'grabs at',
    ogre: 'clubs',
    warden: 'burns',
};

const DOING: Record<Doing, string> = {
    ally: 'your ally',
    captive: 'in shackles',
    doused: 'doused, and slowed',
    sleep: 'asleep',
    wander: 'wandering',
    flee: 'running away',
    hunt: 'hunting you',
};

const a = (word: string): string => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;
const the = (b: Being): string => `${b.ally ? 'your' : 'the'} ${BEINGS[b.id]}`;
const The = (b: Being): string => capital(the(b));
/** "a jackal", or "the Warden", as there is only one. */
const one = (id: SpeciesId): string => (id === 'warden' ? `the ${BEINGS[id]}` : a(BEINGS[id]));

const DEATHS: Record<Death, (b: Being) => string> = {
    hit: (b) => `You kill ${the(b)}.`,
    asleep: (b) => `You slay the sleeping ${BEINGS[b.id]}.`,
    unaware: (b) => `You slay the unaware ${BEINGS[b.id]}.`,
    other: (b) => `${The(b)} dies.`,
    fire: (b) => `${The(b)} burns to death.`,
    poison: (b) => `${The(b)} dies of poison.`,
    blast: (b) => `${The(b)} is blown apart.`,
};

function killer(k: Killer): string {
    if (k === 'explosion') return 'an explosion';
    if (k === 'fire') return 'burning';
    if (k === 'gas') return 'caustic gas';
    return one(k);
}

// ---------------------------------------------------------------------
// Things
// ---------------------------------------------------------------------

const POTIONS: Record<PotionId, string> = {
    healing: 'healing',
    life: 'life',
    telepathy: 'telepathy',
    haste: 'haste',
    descent: 'descent',
    darkness: 'darkness',
    hallucination: 'hallucination',
    incineration: 'incineration',
    caustic: 'caustic gas',
};

const COLOURS: Record<ColourId, string> = {
    pink: 'pink',
    crimson: 'crimson',
    turquoise: 'turquoise',
    amber: 'amber',
    violet: 'violet',
    murky: 'murky',
    emerald: 'emerald',
    azure: 'azure',
    golden: 'golden',
};

const SCROLLS: Record<ScrollId, string> = {
    enchanting: 'enchanting',
    identify: 'identify',
    teleportation: 'teleportation',
    mapping: 'magic mapping',
    recharging: 'recharging',
    aggravate: 'aggravate monsters',
    summoning: 'summon monsters',
};

const WEAPONS: Record<WeaponId, string> = {
    dagger: 'dagger',
    sword: 'sword',
    spear: 'spear',
    axe: 'axe',
};

const ARMOURS: Record<ArmourId, string> = {
    leather: 'leather armour',
    scale: 'scale mail',
    banded: 'banded mail',
};

const GEAR: Record<GearId, string> = { ...WEAPONS, ...ARMOURS };

const STAFFS: Record<StaffId, string> = {
    firebolt: 'firebolt',
    lightning: 'lightning',
    slowness: 'slowness',
};

/** "pink potion", "3 potions of healing", "+1 sword". */
function bare(t: Thing): string {
    switch (t.sort) {
        case 'potion': {
            const noun = isMany(t) ? 'potions' : 'potion';
            const name = t.colour ? `${COLOURS[t.colour]} ${noun}` : `${noun} of ${POTIONS[t.id]}`;
            return isMany(t) ? `${t.count} ${name}` : name;
        }
        case 'scroll': {
            const noun = isMany(t) ? `${t.count} scrolls` : 'scroll';
            return t.title ? `${noun} titled "${t.title}"` : `${noun} of ${SCROLLS[t.id]}`;
        }
        case 'gear':
            return t.bonus ? `${t.bonus} ${GEAR[t.id]}` : GEAR[t.id];
        case 'staff':
            return `staff of ${STAFFS[t.id]} [${t.charges}]`;
        case 'key':
            return `vault key (depth ${t.floor})`;
        case 'ember':
            return 'Eternal Ember';
    }
}

/** "a pink potion", "3 potions of healing", "leather armour". */
function some(t: Thing): string {
    if (t.sort === 'ember') return `the ${bare(t)}`;
    if (isMany(t) || (t.sort === 'gear' && t.id in ARMOURS)) return bare(t);
    return a(bare(t));
}

const ABOUT: Record<ItemId, string> = {
    healing: 'Heals every wound, and clears the mind.',
    life: 'Heals every wound, and adds 10 to your health for good.',
    telepathy: 'For a while you sense every creature on the floor, through walls.',
    haste: 'For a while you move and strike twice as fast.',
    descent: 'You sink through the floor to the one below.',
    darkness: 'Your lantern dims: you see less, but are harder to notice.',
    hallucination: 'For a while you cannot tell one creature from another.',
    incineration: 'Bursts into flame when the flask is opened. Better thrown than drunk.',
    caustic: 'A cloud of poison pours out when the flask breaks. Better thrown than drunk.',
    enchanting: 'Makes a weapon, armour or staff a step better, for good.',
    identify: 'Tells you all about one item.',
    teleportation: 'Takes you to a far part of the floor, out of sight.',
    mapping: 'Shows you the shape of the whole floor.',
    recharging: 'Fills every staff you carry with its charges.',
    aggravate: 'A piercing shriek: every creature on the floor comes for you.',
    summoning: 'Calls up creatures around you.',
    dagger: 'A blow on a creature that has not noticed you does five times the harm, not three.',
    sword: 'A good blade, and nothing more.',
    spear: 'Strikes the creature in front of you and the one behind it.',
    axe: 'Strikes every creature next to you at once.',
    leather: 'Light and quiet.',
    scale: 'Overlapping scales of iron.',
    banded: 'Heavy bands of steel. It clanks: creatures notice you from further off.',
    firebolt: 'Shoots a bolt of fire at the first creature in its path, and lights what it passes.',
    lightning: 'Lightning passes through every creature in its path.',
    slowness: 'The first creature in its path moves at half speed for a while.',
    key: 'A brass key. It opens the vault on its floor.',
    ember: 'It burns, but not your hand. Carry it up and out of Cinderdeep.',
};

export const en = {
    language: 'English',

    // The title
    begin: 'BEGIN',
    seed: 'SEED',
    randomSeed: 'random',
    music: 'MUSIC',
    colon: ':',
    on: 'ON',
    off: 'OFF',
    deepestSoFar: (depth: number) => `Deepest so far: depth ${depth}`,
    quest: 'Bring the Eternal Ember up from the eighth floor.',
    // A key is a place, not the letter on it: name only those that are the same on the language's
    // keyboards. The four round S, which are the diagonals, are Q, E, Z and C on an English one
    titleKeys: 'Arrows or WASD move, QEZC diagonals, X explores, I opens your pack.',

    // The end of a run
    escaped: 'You escaped!',
    cameOut: 'You came out of Cinderdeep with the Eternal Ember.',
    turnsAndSeed: (turns: number, seed: string) => `${turns} turns  -  seed ${seed}`,
    escapes: (n: number) => (n === 1 ? 'Your first escape' : `Escapes so far: ${n}`),
    died: 'You died',
    killedOn: (k: Killer, depth: number, ember: boolean) =>
        `Killed by ${killer(k)} on depth ${depth}${ember ? ', with the Ember' : ''}`,
    deepestEver: (depth: number) => `Deepest ever: depth ${depth}`,
    deepestYet: 'Your deepest yet',
    tapOn: 'Tap to go on',
    pressOn: 'Press Enter to go on',

    // The sidebar
    depthOf: (depth: number) => `Depth ${depth} of 8`,
    depthShort: (depth: number) => `Depth ${depth}/8`,
    places: ['The dripping halls', 'The old fortress', 'The ember deeps'],
    wardenSeen: 'Warden: seen!',
    wardenHere: 'Warden: here',
    wardenIn: (turns: number) => `Warden in ${turns}`,
    wardenAsh: (turns: number) => `Warden: ash ${turns}`,
    fists: 'Fists',
    noArmour: 'No armour',
    damage: 'Damage',
    armour: 'Armour',
    burning: 'Burning',
    poisoned: 'Poisoned',
    effects: {
        haste: 'Hasted',
        telepathy: 'Telepathic',
        darkness: 'Darkened',
        hallucination: 'Visions',
    } satisfies Record<Effect, string>,
    tags: {
        ally: 'ally',
        captive: 'shackled',
        doused: 'doused',
        sleep: 'asleep',
        wander: 'wandering',
        flee: 'fleeing',
        hunt: 'hunting',
    } satisfies Record<Doing, string>,
    inView: 'In view',
    stairsDown: 'Stairs down',
    stairsUp: 'Stairs up',
    wayOut: 'The way out',
    turn: (n: number) => `Turn ${n}`,
    seedIs: (seed: string) => `Seed ${seed}`,
    keys: [
        'Arrows: move',
        'QEZC: diagonal',
        'X: explore',
        '.: stairs',
        'Space: rest',
        'I: pack',
        'Click: travel',
        'V: floor map',
    ],
    moreBelow: 'more below',
    mapTitle: (depth: number) => `Depth ${depth}: the map`,
    mapBack: 'V, Esc or a click: back',
    mapBackTouch: 'Tap to go back',

    // The buttons of a touch screen
    buttons: {
        explore: 'EXPLORE',
        stairs: 'STAIRS',
        items: 'ITEMS',
        map: 'MAP',
        fire: 'FIRE',
        next: 'NEXT',
        cancel: 'CANCEL',
        rest: 'REST',
    },

    // The pack
    pack: (n: number, most: number) => `Pack ${n}/${most}`,
    enchantWhich: 'Enchant which item?',
    identifyWhich: 'Identify which item?',
    packKeys: 'Letter: choose  Enter: use  Tab: throw  Esc: close',
    inHand: ' (in hand)',
    worn: ' (worn)',
    uses: {
        enchant: 'ENCHANT',
        identify: 'IDENTIFY',
        drink: 'DRINK',
        read: 'READ',
        zap: 'ZAP',
        wield: 'WIELD',
        putAway: 'PUT AWAY',
        wear: 'WEAR',
        takeOff: 'TAKE OFF',
        throw: 'THROW',
        drop: 'DROP',
        close: 'CLOSE',
        cancel: 'CANCEL',
    },

    // Aiming
    aim: (t: Thing) => `Aim ${some(t)}`,
    throwIt: (t: Thing) => `Throw ${some(t)}`,
    aimKeys: 'Arrows or mouse aim, Tab: next, Enter: fire, Esc: cancel',
    aimTouch: 'Tap a target, then FIRE.',
    chooseAim: 'Choose where to aim first.',
    wallInWay: 'A wall is in the way.',

    // Things, by name and by what they do
    thing: some,
    gear: (id: GearId) => capital(GEAR[id]),
    about: ABOUT,
    untriedPotion:
        'A potion you have not tried. Drinking it is the only way to find out what it does.',
    unreadScroll:
        'A scroll you have not read. Reading it is the only way to find out what it says.',
    hitsFor: (lo: number, hi: number) => `It hits for ${lo}-${hi}.`,
    hitsForAbout: (lo: number, hi: number) =>
        `It hits for about ${lo}-${hi}, but may be better or worse than it looks.`,
    givesArmour: (n: number) => `It gives ${n} armour.`,
    givesArmourAbout: (n: number) =>
        `It gives about ${n} armour, but may be better or worse than it looks.`,
    slowsFor: (turns: number) => `It slows for ${turns} turns.`,
    holdsCharges: (most: number, turns: number) =>
        `It holds ${most} charges, and one comes back every ${turns} turns.`,

    // What is under the pointer
    you: 'You, with your lantern.',
    beings: BEINGS,
    being: (b: Being, doing: Doing) => `${capital(one(b.id))}, ${DOING[doing]}.`,
    orIsIt: 'Or is it?',
    freeIt: 'Walk into it twice to free it, and it will fight for you.',
    itHasYour: (t: Thing) => `It has your ${bare(t)}!`,
    aboutBeing: {
        rat: 'A cave rat, thin and hungry.',
        jackal: 'Jackals run in packs, twice as fast as you.',
        kobold: 'A small scaly thing with a sharpened stick.',
        goblin: 'A goblin warrior, quick with its blade.',
        archer: 'It keeps its distance and shoots.',
        ooze: 'Each blow splits it in two. Fight it in a corridor.',
        cultist: 'It calls up spirit blades, and keeps away from you.',
        blade: 'A blade of light. It fades in a few turns.',
        monkey: 'Mischievous and quick. It steals what it can and runs; kill it to get it back.',
        ogre: 'It swings slowly. Each blow could be your last.',
        warden: 'Ember-flesh in the shape of a knight. Fire does not hurt it; water does.',
    } satisfies Record<SpeciesId, string>,
    unseen: 'You have not seen what is there.',
    remembered: '(remembered)',
    ground: {
        floor: 'The stone floor.',
        wall: 'A wall of rough stone.',
        door: 'A wooden door. It opens as you walk into it.',
        down: 'Stairs going down, deeper into Cinderdeep.',
        up: 'Stairs going up, the way you came.',
        exit: 'The way out, to daylight. Only with the Ember.',
        grass: 'Pale grass, grown without sun.',
        rubble: 'Rubble from the ceiling.',
        bones: 'Old bones. Someone got this far.',
        ash: 'Ash, where something burned.',
        shallow: 'Shallow water. It puts out fire.',
        deep: 'Deep water. You can swim it, but things may slip from your pack.',
        vent: 'A vent in the floor. Methane seeps from it.',
        vaultFloor: 'The floor of a vault, laid with care.',
        vaultDoor: 'An iron door, locked. Its key lies somewhere on this floor.',
        altar: 'An altar. Of the three in a vault, you may take from one.',
        cage: 'A cage over an altar. Put back what you took to lift it.',
        hearth: 'The hearth. Its fire has burned since before the first floor was dug.',
        embers: 'A heap of glowing embers. The Warden will rise from them.',
    } satisfies Record<Ground, string>,
    flames: 'Flames!',
    causticHere: 'Caustic gas: it poisons.',
    methaneHere: 'Methane: it explodes if lit.',

    // The journal: going from floor to floor
    enter: 'You enter Cinderdeep. Eight floors down, the Eternal Ember burns.',
    /** One for each floor from the second. */
    arrive: (depth: number) =>
        `You go down to depth ${depth}. ${
            [
                'The air grows cooler.',
                'Water drips somewhere in the dark.',
                'The walls here are old, and scored with claw marks.',
                'Roots break through the ceiling.',
                'The stone is warm to the touch.',
                'A dull red glow seeps from the cracks.',
                'The heat is fierce. The Ember is near.',
            ][depth - 2]
        }`,
    backOn: (depth: number) => `You are back on depth ${depth}.`,
    drawnUp: "The Ember's light draws things up from below.",
    seeStairs: 'You see stairs going down.',
    daylight: 'You climb out into the daylight, with the Eternal Ember!',
    notWithout: "Daylight, far above. You can't leave without the Ember.",
    grassCatches: 'The grass catches behind you, in the heat of the Ember.',
    vaultLocked: 'The vault door is locked. Its key lies somewhere on this floor.',
    vaultOpens: 'The key turns, and the vault door swings open.',
    fireAhead: 'That is on fire! Move there again to go on.',
    gasAhead: 'That is full of caustic gas. Move there again to go on.',
    deepAhead:
        'That is deep water: things may slip from your pack as you swim. Move there again to go on.',

    // Travelling
    notBeenThere: 'You have not been there.',
    notInView: (id: SpeciesId) => `Not with ${one(id)} in view.`,
    noStairsUpYet: 'You have not found the stairs up yet. Press X to explore.',
    noStairsDownYet: 'You have not found the stairs down yet. Press X to explore.',
    noStairsDown: 'There are no stairs down from here.',
    explored: 'You have explored this floor.',
    exploredStairs: 'You have explored this floor. Press . to go to the stairs.',
    noWay: 'You see no way there.',

    // Creatures and fights
    youSee: (id: SpeciesId, doing: 'sleep' | 'wander' | 'captive' | 'hunt') =>
        `You see ${one(id)}${doing === 'hunt' ? '' : `, ${DOING[doing]}`}.`,
    inShackles: (b: Being) =>
        `${The(b)} is in shackles. Move into it again to free it, and it will fight for you.`,
    freed: (b: Being) => `You unlock the ${BEINGS[b.id]}'s shackles. It will fight beside you.`,
    wakes: (b: Being) => `${The(b)} wakes up!`,
    notices: (b: Being) => `${The(b)} notices you!`,
    youMiss: (b: Being) => `You miss ${the(b)}.`,
    youHit: (b: Being) => `You hit ${the(b)}.`,
    youSurprise: (b: Being) => `You strike ${the(b)} unawares!`,
    itMisses: (b: Being) => `${The(b)} misses you.`,
    itHits: (b: Being) => `${The(b)} ${STRIKES[b.id]} you.`,
    itMissesOther: (b: Being, other: Being) => `${The(b)} misses ${the(other)}.`,
    itHitsOther: (b: Being, other: Being) => `${The(b)} ${STRIKES[b.id]} ${the(other)}.`,
    deaths: DEATHS,
    drops: (b: Being, t: Thing) => `${The(b)} drops ${some(t)}.`,
    steals: (b: Being, t: Thing) => `${The(b)} steals ${some(t)}!`,
    goneWith: (b: Being, t: Thing) =>
        `You hear ${the(b)} chatter, far away. Your ${bare(t)} ${isMany(t) ? 'are' : 'is'} gone.`,
    splits: (b: Being) => `${The(b)} splits in two!`,
    callsBlades: (b: Being) => `${The(b)} calls up spirit blades!`,
    catchesFire: (b: Being) => `${The(b)} catches fire!`,
    youDie: (k: Killer) => `You die, killed by ${killer(k)}.`,
    missed: 'miss',
    free: 'free',

    // The Warden
    wardenWakes: 'The Warden wakes, and comes for the Ember!',
    embersStir: 'The embers in the hall begin to stir.',
    wardenFollowed: 'A roar of flame from the stairs: the Warden has followed you!',
    wardenRises: 'The embers flare up, and the Warden rises again!',
    wardenRisen: 'Somewhere, a roar of flame: the Warden has risen.',
    wardenComing: 'Far below, a roar of flame: the Warden has risen, and is coming.',
    flamesWash: (b: Being) => `The flames wash over ${the(b)}.`,
    fallsToEmbers: (b: Being) => `${The(b)} falls into a heap of embers. They still glow.`,
    flamesReturn: (b: Being) => `${The(b)}'s flames roar back.`,
    dousedNow: (b: Being) => `${The(b)} hisses as the water douses its flames! It slows.`,

    // Fire, gas and water
    youCatchFire: 'You catch fire!',
    waterPutsOut: 'The water puts out the flames.',
    burningOver: 'You are no longer burning.',
    gasBurns: 'The caustic gas burns your lungs!',
    lessSick: 'You feel less sick.',
    methaneExplodes: 'The methane explodes!',
    explosionHeard: 'You hear an explosion.',
    seeFlames: 'You see flames.',
    seeGas: 'You see a cloud of caustic gas.',
    burnsUp: (t: Thing) => `${capital(some(t))} ${isMany(t) ? 'burn' : 'burns'} up.`,
    floatsAway: (t: Thing) =>
        isMany(t)
            ? `Your ${bare(t)} slip from your pack and float away!`
            : `Your ${bare(t)} slips from your pack and floats away!`,

    // Things found, used and put down
    packFull: (t: Thing) => `Your pack is too full to pick up ${some(t)}.`,
    youHave: (t: Thing, letter: string) => `You now have ${some(t)} (${letter}).`,
    liftEmber: 'You lift the Eternal Ember from the hearth. It is warm, but it does not burn.',
    cagesDown: 'The cages come down over the other altars.',
    cagesHow: 'Put it back on its altar to lift them again.',
    cagesLift: 'You put it back on the altar, and the cages lift.',
    putAway: (id: WeaponId) => `You put away your ${GEAR[id]}.`,
    takeOff: (id: ArmourId) => `You take off your ${GEAR[id]}.`,
    wielding: (t: Thing) => `You are now wielding ${some(t)}.`,
    wearing: (t: Thing) => `You are now wearing ${some(t)}.`,
    malevolent: 'You feel a malevolent aura.',
    knowWell: (t: Thing & { sort: 'gear' }) =>
        `You know your ${GEAR[t.id]} well now: it is ${bare(t)}.`,
    keepEmber: 'You will not let go of the Ember.',
    somethingThere: 'There is already something there.',
    notForAltar: 'Only what came from this vault goes on its altars.',
    youDrop: (t: Thing) => `You drop ${some(t)}.`,
    itIs: (t: Thing) => `${isMany(t) ? 'They are' : 'It is'} ${some(t)}.`,
    itWas: (t: Thing) => `${isMany(t) ? 'They were' : 'It was'} ${some(t)}.`,
    rollUp: 'You roll the scroll up again.',

    // Potions
    muchBetter: 'You feel much better.',
    newLife: 'New life floods through you.',
    senseMinds: 'You sense the minds of the creatures around you.',
    senseNone: 'You sense no minds on this floor.',
    speedUp: 'You feel yourself speed up.',
    darknessCloses: 'Your lantern gutters, and darkness closes in.',
    cosmic: 'Oh wow, everything looks so cosmic!',
    flaskFlame: 'As you uncork the flask, it bursts into flame!',
    flaskGas: 'Caustic gas billows out of the open flask!',
    sinkLittle: 'You sink a little, but the floor here is too hard.',
    sinkThrough: 'You sink through the floor!',
    effectEnds: {
        haste: 'You feel yourself slow down.',
        telepathy: 'Your senses close in again.',
        darkness: 'Your lantern burns brightly again.',
        hallucination: 'The world looks ordinary again.',
    } satisfies Record<Effect, string>,
    shattersFlame: 'The flask shatters and bursts into flame!',
    shattersGas: 'The flask shatters and caustic gas billows out!',
    shatters: (colour: ColourId | null) =>
        `The flask shatters and ${colour ? `${COLOURS[colour]} ` : ''}liquid splashes harmlessly.`,

    // Scrolls
    allKnown: 'Everything you carry is already known.',
    mapForms: 'An image of the floor forms in your mind.',
    staffsGlow: 'Your staffs glow with power.',
    noStaff: 'You feel a surge of power, but have no staff.',
    shriek: 'The scroll lets out a piercing shriek that echoes through the floor!',
    staffGlows: (id: StaffId) => `Your staff of ${STAFFS[id]} glows, and is stronger.`,
    gearGleams: (id: GearId) => `Your ${GEAR[id]} gleams in the dark.`,
    blink: 'You blink, and are somewhere else.',
    tug: 'You feel a tug, but nothing happens.',
    callsUp: (id: SpeciesId, n: number) =>
        `The scroll calls up ${n === 1 ? one(id) : `${n} ${BEINGS[id]}s`}!`,
    callsNothing: 'The scroll crackles, but nothing comes.',

    // Staffs
    noCharges: (t: Thing) => `Your ${bare(t)} has no charges left.`,
    fizzles: 'Your staff fizzles: it has no charges left.',
    boltNothing: 'The bolt hits nothing.',
    fireHits: (b: Being) => `The bolt of fire hits ${the(b)}.`,
    lightningHits: (b: Being) => `The lightning hits ${the(b)}.`,
    slowsDown: (b: Being) => `${The(b)} slows down.`,
};
