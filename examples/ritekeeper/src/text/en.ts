// Every text of the game, in English. The other languages have the type of this one, so the type
// check says which text they lack. The name on the title is drawn, and stays as it is.

/** What each of a weapon's five levels gives. */
type Levels = readonly [string, string, string, string, string];

export const en = {
    language: 'English',

    // The title, the pause and the settings
    play: 'Play',
    settings: 'Settings',
    quit: 'Quit',
    paused: 'Paused',
    resume: 'Continue',
    menu: 'Main Menu',
    sounds: 'Sounds',
    music: 'Music',
    shaking: 'Shaking',
    numbers: 'Hit numbers',
    fullScreen: 'Full screen',
    keys: 'Keys',
    back: 'Back',
    ways: {
        up: 'Up',
        left: 'Left',
        down: 'Down',
        right: 'Right',
    },
    askKey: 'Press a key, or Esc to keep the one there is.',
    keyTaken: 'That key has another use. Press another one, or Esc.',
    alwaysWork: 'The arrows and a pad always work too.',
    leaveTitle: 'Leave the rite?',
    leaveSays: 'A rite is not kept. If you leave now, this one is over.',
    stay: 'Stay',
    leave: 'Leave',

    // The fight
    walkKeys: 'Arrows, WASD or a stick to walk.',
    walkTouch: 'Drag a finger to walk.',
    byItself: 'The lantern swings by itself.',
    lv: 'LV',
    levelUp: 'Level up',
    treasure: 'Treasure',
    stagWakes: 'The Stag Wakes',
    holdsOpen: 'It holds the seal open',

    // The end of a run
    won: 'The Seal Is Shut',
    lost: 'The Light Is Out',
    againWon: 'Play again',
    againLost: 'Try again',
    time: 'Time',
    level: 'Level',
    banished: 'Banished',
    best: 'Best',
    newBest: 'New best',

    // The cards. What a level gives has three short lines on them
    chooseOne: 'Choose one',
    levelIs: (level: number) => `Level ${level}`,
    isNew: 'New',
    isGolden: 'Golden',
    rest: 'Rest',
    heals: (health: number) => `Heals ${health} health`,
    blessing: 'Blessing',
    blesses: (health: number) => `All weapons do 10% more damage, and heals ${health}`,
    cards: {
        lantern: {
            name: 'Lantern',
            gives: [
                'Swings to the front and back',
                'Swings a fifth wider',
                'Hits much harder',
                'Swings as wide behind you as in front',
                'Swings faster and hits harder',
            ] as Levels,
            golden: 'Swings all round you, wider and harder',
        },
        embers: {
            name: 'Embers',
            gives: [
                'A spark flies at the nearest monster',
                'One more spark',
                'Sparks hit harder',
                'Sparks fly through a monster and hit the next',
                'Two more sparks',
            ] as Levels,
            golden: 'Eight sparks, each through three monsters',
        },
        wisps: {
            name: 'Wisps',
            gives: [
                'Two lights circle you and burn what they touch',
                'One more wisp',
                'Wisps burn harder',
                'Wisps circle wider and faster',
                'Two more wisps',
            ] as Levels,
            golden: 'Nine wisps that burn twice as hard',
        },
        thorns: {
            name: 'Thorns',
            gives: [
                'Spikes break out of the ground at the nearest monster',
                'The line of spikes is longer',
                'Spikes hit much harder',
                'One more line, the other way',
                'Three lines fan out at the monster',
            ] as Levels,
            golden: 'Spikes break out all round you',
        },
        bell: {
            name: 'Bell',
            gives: [
                'A ring of sound pushes monsters back',
                'The ring spreads further',
                'The ring hits twice as hard',
                'The bell rings more often',
                'It rings twice in a row',
            ] as Levels,
            golden: 'Rings three times, much further and harder',
        },
        oil: {
            name: 'Oil',
            gives: [
                'A thrown flask leaves a burning pool',
                'The pools are larger',
                'The pools burn hotter',
                'One more flask',
                'The pools burn much longer',
            ] as Levels,
            golden: 'Three flasks, and pools of a great fire',
        },
        flint: { name: 'Flint', gives: 'All weapons do 15% more damage' },
        wick: { name: 'Wick', gives: 'All weapons strike 10% more often' },
        lens: { name: 'Lens', gives: 'All weapons reach 15% further' },
        boots: { name: 'Boots', gives: 'You walk 8% faster' },
        heartwood: { name: 'Heartwood', gives: '20 more health, and heals 20' },
        lodestone: { name: 'Lodestone', gives: 'Orbs fly to you from 40% further' },
    },
};
