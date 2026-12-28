import { en } from './en';

export const es: typeof en = {
    language: 'Español',

    tips: {
        oil: 'Enciende todas las lámparas antes de quedarte sin aceite',
        keys: 'Flechas, WASD o arrastrar para caminar, P para pausar',
        moths: 'Las polillas siguen la luz más brillante',
    },
    start: 'Pulsa Z o toca para empezar',

    stages: {
        workings: 'La vieja mina',
        moss: 'Los salones de musgo',
        drowned: 'Las salas inundadas',
        ember: 'Las galerías de ascuas',
        lair: 'La guarida de la Reina Polilla',
    },
    stageOf: (stage, all) => `${stage} de ${all}`,

    noOilToShare: 'No tienes aceite suficiente para compartir',
    gateOpen: '¡La puerta está abierta!',
    queenDives: 'Se lanza hacia tu luz. ¡Atráela hasta una lámpara encendida!',
    wayOpen: '¡La salida está abierta!',

    paused: 'PAUSA',
    goOn: { key: 'Pulsa P para seguir', touch: 'Toca para seguir' },
    next: { key: 'Pulsa Z para continuar', touch: 'Toca para continuar' },
    again: { key: 'Pulsa Z para reintentar', touch: 'Toca para reintentar' },

    won: 'De vuelta a la luz del día',
    time: (time) => `Tiempo: ${time}`,
    best: (time) => `Récord: ${time}`,
    newBest: '¡Nuevo récord!',

    lost: 'Tu farol se apagó',
    lampsLit: (lit, all) => `Lámparas encendidas: ${lit} de ${all}`,
    queenDrank: 'La reina se bebió tus últimas gotas de aceite',
};
