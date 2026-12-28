import { en } from './en';

// As it is written in Brazil
export const pt: typeof en = {
    language: 'Português',

    tips: {
        oil: 'Acenda todos os lampiões antes que o óleo acabe',
        keys: 'Setas, WASD ou arraste para andar, P para pausar',
        moths: 'As mariposas seguem a luz mais forte',
    },
    start: 'Aperte Z ou toque para começar',

    stages: {
        workings: 'A velha mina',
        moss: 'Os salões de musgo',
        drowned: 'As câmaras alagadas',
        ember: 'As galerias em brasa',
        lair: 'O covil da Rainha Mariposa',
    },
    stageOf: (stage, all) => `${stage} de ${all}`,

    noOilToShare: 'Não há óleo suficiente para dividir',
    gateOpen: 'O portão está aberto!',
    queenDives: 'Ela mergulha na sua luz. Atraia-a até um lampião aceso!',
    wayOpen: 'A saída está aberta!',

    paused: 'PAUSA',
    goOn: { key: 'Aperte P para continuar', touch: 'Toque para continuar' },
    next: { key: 'Aperte Z para continuar', touch: 'Toque para continuar' },
    again: { key: 'Aperte Z para tentar de novo', touch: 'Toque para tentar de novo' },

    won: 'De volta à luz do dia',
    time: (time) => `Tempo: ${time}`,
    best: (time) => `Recorde: ${time}`,
    newBest: 'Novo recorde!',

    lost: 'Sua lanterna se apagou',
    lampsLit: (lit, all) => `Lampiões acesos: ${lit} de ${all}`,
    queenDrank: 'A rainha bebeu suas últimas gotas de óleo',
};
