import { en } from './en';

export const de: typeof en = {
    language: 'Deutsch',

    tips: {
        oil: 'Zünde alle Lampen an, bevor dir das Öl ausgeht',
        keys: 'Gehen: Pfeiltasten, WASD oder Ziehen. Pause: P',
        moths: 'Motten folgen dem hellsten Licht',
    },
    start: 'Leertaste oder Tippen zum Starten',

    stages: {
        workings: 'Die alten Stollen',
        moss: 'Die Mooshallen',
        drowned: 'Die versunkenen Kammern',
        ember: 'Die Glutgänge',
        lair: 'Das Nest der Mottenkönigin',
    },
    stageOf: (stage, all) => `${stage} von ${all}`,

    noOilToShare: 'Nicht genug Öl zum Teilen',
    gateOpen: 'Das Tor ist offen!',
    queenDives: 'Sie stürzt auf dein Licht zu. Locke sie in eine brennende Lampe!',
    wayOpen: 'Der Weg hinaus ist frei!',

    paused: 'PAUSE',
    goOn: { key: 'Weiter mit P', touch: 'Tippen, um fortzufahren' },
    next: { key: 'Weiter mit der Leertaste', touch: 'Tippen, um fortzufahren' },
    again: { key: 'Leertaste für einen neuen Versuch', touch: 'Tippen für einen neuen Versuch' },

    won: 'Hinaus ans Tageslicht',
    time: (time) => `Zeit: ${time}`,
    best: (time) => `Bestzeit: ${time}`,
    newBest: 'Neue Bestzeit!',

    lost: 'Deine Laterne ist erloschen',
    lampsLit: (lit, all) => `${lit} von ${all} Lampen ${lit === 1 ? 'brennt' : 'brennen'}`,
    queenDrank: 'Die Königin hat dein letztes Öl getrunken',
};
