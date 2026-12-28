// Every text of the game, in English. The other languages have the type of this one, so the type
// check says which text they lack. A key in a text is where it is on that language's keyboard: the
// game reads keys by their place, and Z is elsewhere on a French or German one.

export const en = {
    language: 'English',

    tips: {
        oil: 'Light every lamp before your oil runs out',
        keys: 'Arrows, WASD or drag to walk, P to pause',
        moths: 'Moths follow the brightest light',
    },
    start: 'Press Z or tap to start',

    stages: {
        workings: 'The Old Workings',
        moss: 'The Moss Halls',
        drowned: 'The Drowned Rooms',
        ember: 'The Ember Galleries',
        lair: 'The Lair of the Moth Queen',
    },
    stageOf: (stage: number, all: number) => `${stage} of ${all}`,

    noOilToShare: 'Not enough oil to share',
    gateOpen: 'The gate is open!',
    queenDives: 'She dives at your light. Lead her into a lit lamp!',
    wayOpen: 'The way out is open!',

    // What to press, and the same for a touch screen
    paused: 'PAUSED',
    goOn: { key: 'Press P to go on', touch: 'Tap to go on' },
    next: { key: 'Press Z to continue', touch: 'Tap to continue' },
    again: { key: 'Press Z to try again', touch: 'Tap to try again' },

    won: 'Out into the day',
    time: (time: string) => `Time ${time}`,
    best: (time: string) => `Best ${time}`,
    newBest: 'A new best time!',

    lost: 'Your lantern went out',
    lampsLit: (lit: number, all: number) => `${lit} of ${all} lamps lit`,
    queenDrank: 'The queen drank the last of your oil',
};
