import { en } from './en';

export const fr: typeof en = {
    language: 'Français',

    tips: {
        oil: 'Allumez toutes les lampes avant de manquer d’huile',
        // Not WASD, which is ZQSD on a French keyboard
        keys: 'Flèches ou glisser pour marcher, P pour la pause',
        moths: 'Les phalènes suivent la lumière la plus vive',
    },
    start: 'Appuyez sur Espace ou touchez l’écran',

    stages: {
        workings: 'La Vieille Mine',
        moss: 'Les Salles de mousse',
        drowned: 'Les Chambres noyées',
        ember: 'Les Galeries de braise',
        lair: 'L’Antre de la Reine des phalènes',
    },
    stageOf: (stage, all) => `${stage} sur ${all}`,

    noOilToShare: 'Pas assez d’huile à partager',
    gateOpen: 'La porte est ouverte !',
    queenDives: 'Elle plonge vers votre lumière. Attirez-la sur une lampe allumée !',
    wayOpen: 'La sortie est ouverte !',

    paused: 'PAUSE',
    goOn: { key: 'Appuyez sur P pour reprendre', touch: 'Touchez l’écran pour reprendre' },
    next: { key: 'Appuyez sur Espace pour continuer', touch: 'Touchez l’écran pour continuer' },
    again: { key: 'Appuyez sur Espace pour réessayer', touch: 'Touchez l’écran pour réessayer' },

    won: 'De retour au grand jour',
    time: (time) => `Temps : ${time}`,
    best: (time) => `Record : ${time}`,
    newBest: 'Nouveau record !',

    lost: 'Votre lanterne s’est éteinte',
    lampsLit: (lit, all) => `Lampes allumées : ${lit} sur ${all}`,
    queenDrank: 'La reine a bu vos dernières gouttes d’huile',
};
