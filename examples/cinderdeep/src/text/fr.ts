// The texts in French. \u00a0 is the space that French has before some punctuation, on which no
// line ends. The player is never given a gender.

import {
    ArmourId,
    Being,
    capital,
    ColourId,
    Death,
    Doing,
    GearId,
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
import { en } from './en';

// ---------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------

const BEINGS: Record<SpeciesId, string> = {
    rat: 'rat',
    jackal: 'chacal',
    kobold: 'kobold',
    goblin: 'gobelin',
    archer: 'archer gobelin',
    ooze: 'gelée des cavernes',
    cultist: 'cultiste',
    blade: 'lame spectrale',
    monkey: 'singe',
    ogre: 'ogre',
    warden: 'Gardien',
};
const FEMININE = ['ooze', 'blade'];
const SEVERAL: Record<SpeciesId, string> = {
    rat: 'rats',
    jackal: 'chacals',
    kobold: 'kobolds',
    goblin: 'gobelins',
    archer: 'archers gobelins',
    ooze: 'gelées des cavernes',
    cultist: 'cultistes',
    blade: 'lames spectrales',
    monkey: 'singes',
    ogre: 'ogres',
    warden: 'Gardiens',
};

/** What each does with a blow: it takes its object without a preposition. */
const STRIKES: Record<SpeciesId, string> = {
    rat: 'mord',
    jackal: 'mord',
    kobold: 'pique',
    goblin: 'taillade',
    archer: 'transperce',
    ooze: 'étouffe',
    cultist: 'frappe',
    blade: 'entaille',
    monkey: 'agrippe',
    ogre: 'assomme',
    warden: 'brûle',
};

const DOING: Record<Doing, string> = {
    ally: 'à vos côtés',
    captive: 'dans les fers',
    doused: 'éteint et ralenti',
    sleep: 'qui dort',
    wander: 'qui rôde',
    flee: 'qui s’enfuit',
    hunt: 'qui vous traque',
};

/** "de" before a word: "de feu", "d’alarme". */
const of = (word: string): string => (/^[aeiouhé]/.test(word) ? `d’${word}` : `de ${word}`);
function le(b: Being): string {
    const name = BEINGS[b.id];
    if (b.ally) return `votre ${name}`;
    if (/^[aeiou]/.test(name)) return `l’${name}`;
    return `${FEMININE.includes(b.id) ? 'la' : 'le'} ${name}`;
}
const Le = (b: Being): string => capital(le(b));
function un(id: SpeciesId): string {
    if (id === 'warden') return 'le Gardien';
    return `${FEMININE.includes(id) ? 'une' : 'un'} ${BEINGS[id]}`;
}

const DEATHS: Record<Death, (b: Being) => string> = {
    hit: (b) => `Vous tuez ${le(b)}.`,
    asleep: (b) => `Vous tuez ${le(b)} dans son sommeil.`,
    unaware: (b) => `Vous tuez ${le(b)} par surprise.`,
    other: (b) => `${Le(b)} meurt.`,
    fire: (b) => `${Le(b)} périt dans les flammes.`,
    poison: (b) => `${Le(b)} succombe au poison.`,
    blast: (b) => `${Le(b)} vole en éclats.`,
};

function killer(k: Killer): string {
    if (k === 'explosion') return 'une explosion';
    if (k === 'fire') return 'le feu';
    if (k === 'gas') return 'le gaz caustique';
    return un(k);
}

// ---------------------------------------------------------------------
// Things
// ---------------------------------------------------------------------

const POTIONS: Record<PotionId, string> = {
    healing: 'soin',
    life: 'vie',
    telepathy: 'télépathie',
    haste: 'célérité',
    descent: 'descente',
    darkness: 'ténèbres',
    hallucination: 'hallucination',
    incineration: 'incinération',
    caustic: 'gaz caustique',
};

/** With a potion, and with several. */
const COLOURS: Record<ColourId, [string, string]> = {
    pink: ['rose', 'roses'],
    crimson: ['cramoisie', 'cramoisies'],
    turquoise: ['turquoise', 'turquoise'],
    amber: ['ambrée', 'ambrées'],
    violet: ['violette', 'violettes'],
    murky: ['trouble', 'troubles'],
    emerald: ['émeraude', 'émeraude'],
    azure: ['azur', 'azur'],
    golden: ['dorée', 'dorées'],
};

const SCROLLS: Record<ScrollId, string> = {
    enchanting: 'enchantement',
    identify: 'identification',
    teleportation: 'téléportation',
    mapping: 'cartographie',
    recharging: 'recharge',
    aggravate: 'alarme',
    summoning: 'invocation',
};

/** All of them are feminine. */
const GEAR: Record<GearId, string> = {
    dagger: 'dague',
    sword: 'épée',
    spear: 'lance',
    axe: 'hache',
    leather: 'armure de cuir',
    scale: 'cotte d’écailles',
    banded: 'armure à bandes',
};

const STAFFS: Record<StaffId, string> = {
    firebolt: 'feu',
    lightning: 'foudre',
    slowness: 'lenteur',
};

/** "une potion rose", "3 potions de soin", "une épée +1". */
function some(t: Thing): string {
    switch (t.sort) {
        case 'potion': {
            const many = isMany(t);
            const noun = many ? `${t.count} potions` : 'une potion';
            return `${noun} ${t.colour ? COLOURS[t.colour][many ? 1 : 0] : of(POTIONS[t.id])}`;
        }
        case 'scroll': {
            const many = isMany(t);
            const noun = many ? `${t.count} parchemins` : 'un parchemin';
            if (!t.title) return `${noun} ${of(SCROLLS[t.id])}`;
            return `${noun} ${many ? 'intitulés' : 'intitulé'} «\u00a0${t.title}\u00a0»`;
        }
        case 'gear':
            return `une ${GEAR[t.id]}${t.bonus ? `\u00a0${t.bonus}` : ''}`;
        case 'staff':
            return `un bâton ${of(STAFFS[t.id])} [${t.charges}]`;
        case 'key':
            return `une clé de chambre forte (niveau ${t.floor})`;
        case 'ember':
            return 'la Braise éternelle';
    }
}
const Some = (t: Thing): string => capital(some(t));

const ABOUT: Record<ItemId, string> = {
    healing: 'Guérit toutes les blessures et éclaircit l’esprit.',
    life: 'Guérit toutes les blessures et ajoute 10 à votre santé, pour de bon.',
    telepathy: 'Un temps, vous sentez toutes les créatures du niveau, même à travers les murs.',
    haste: 'Un temps, vous bougez et frappez deux fois plus vite.',
    descent: 'Vous passez à travers le sol, jusqu’au niveau du dessous.',
    darkness: 'Votre lanterne faiblit\u00a0: vous voyez moins loin, mais on vous remarque moins.',
    hallucination: 'Un temps, vous confondez toutes les créatures.',
    incineration: 'S’enflamme dès qu’on ouvre la fiole. Mieux vaut la lancer que la boire.',
    caustic: 'Un nuage de poison sort de la fiole brisée. Mieux vaut la lancer que la boire.',
    enchanting: 'Améliore d’un cran une arme, une armure ou un bâton, pour de bon.',
    identify: 'Vous apprend tout sur un objet.',
    teleportation: 'Vous emmène loin de là, dans un autre coin du niveau.',
    mapping: 'Vous montre le plan de tout le niveau.',
    recharging: 'Rend toutes leurs charges aux bâtons que vous portez.',
    aggravate: 'Un cri perçant\u00a0: toutes les créatures du niveau accourent.',
    summoning: 'Fait surgir des créatures autour de vous.',
    dagger: 'Un coup porté par surprise fait cinq fois plus de dégâts, et non trois.',
    sword: 'Une bonne lame, rien de plus.',
    spear: 'Touche la créature devant vous et celle qui est derrière.',
    axe: 'Touche d’un coup toutes les créatures autour de vous.',
    leather: 'Légère et silencieuse.',
    scale: 'Des écailles de fer qui se chevauchent.',
    banded: 'De lourdes bandes d’acier. Elle tinte\u00a0: on vous remarque de plus loin.',
    firebolt: 'Lance un trait de feu sur la première créature et enflamme ce qu’il survole.',
    lightning: 'La foudre traverse toutes les créatures sur son chemin.',
    slowness: 'La première créature touchée avance deux fois moins vite, un temps.',
    key: 'Une clé de laiton. Elle ouvre la chambre forte de son niveau.',
    ember: 'Elle brûle, mais pas votre main. Remontez-la hors de Cinderdeep.',
};

export const fr: typeof en = {
    language: 'Français',

    begin: 'COMMENCER',
    seed: 'GRAINE',
    randomSeed: 'au hasard',
    music: 'MUSIQUE',
    colon: '\u00a0:',
    on: 'OUI',
    off: 'NON',
    deepestSoFar: (depth) => `Record de profondeur\u00a0: niveau ${depth}`,
    quest: 'Remontez la Braise éternelle du huitième niveau.',
    // WASD and QEZC are other letters on a French keyboard, but not on every one. S is at its place
    // on all of them, with the keys of the diagonals round it
    titleKeys:
        'Flèches\u00a0: marcher. Touches autour du S\u00a0: en diagonale. X\u00a0: explorer. I\u00a0: votre sac.',

    escaped: 'Enfin dehors\u00a0!',
    cameOut: 'Vous êtes hors de Cinderdeep, avec la Braise éternelle.',
    turnsAndSeed: (turns, seed) => `${turns} tours  -  graine ${seed}`,
    escapes: (n) => (n === 1 ? 'Votre première évasion' : `Évasions\u00a0: ${n}`),
    died: 'C’est la fin',
    killedOn: (k, depth, ember) =>
        `${capital(killer(k))} a eu raison de vous au niveau ${depth}${ember ? ', avec la Braise' : ''}`,
    deepestEver: (depth) => `Record de profondeur\u00a0: niveau ${depth}`,
    deepestYet: 'Votre record de profondeur',
    tapOn: 'Touchez pour continuer',
    pressOn: 'Entrée pour continuer',

    depthOf: (depth) => `Niveau ${depth} sur 8`,
    depthShort: (depth) => `Niveau ${depth}/8`,
    places: ['Les salles ruisselantes', 'La vieille forteresse', 'Le fond des braises'],
    wardenSeen: 'Gardien\u00a0: en vue\u00a0!',
    wardenHere: 'Gardien\u00a0: ici',
    wardenIn: (turns) => `Gardien dans ${turns}`,
    wardenAsh: (turns) => `Gardien\u00a0: cendres ${turns}`,
    fists: 'Poings',
    noArmour: 'Sans armure',
    damage: 'Dégâts',
    armour: 'Armure',
    burning: 'En feu',
    poisoned: 'Poison',
    effects: {
        haste: 'Célérité',
        telepathy: 'Télépathie',
        darkness: 'Ténèbres',
        hallucination: 'Visions',
    },
    tags: {
        ally: 'vous aide',
        captive: 'aux fers',
        doused: 'éteint',
        sleep: 'dort',
        wander: 'rôde',
        flee: 'fuit',
        hunt: 'traque',
    },
    inView: 'En vue',
    stairsDown: 'Escalier vers le bas',
    stairsUp: 'Escalier vers le haut',
    wayOut: 'La sortie',
    turn: (n) => `Tour ${n}`,
    seedIs: (seed) => `Graine ${seed}`,
    keys: [
        'Flèches\u00a0: marcher',
        'Autour du S\u00a0: diagonale',
        'X\u00a0: explorer',
        'Entrée\u00a0: escalier',
        'Espace\u00a0: attendre',
        'I\u00a0: sac',
        'Clic\u00a0: y aller',
        'V\u00a0: plan du niveau',
    ],
    moreBelow: 'suite plus bas',
    mapTitle: (depth) => `Niveau ${depth}\u00a0: le plan`,
    mapBack: 'V, Échap ou clic\u00a0: retour',
    mapBackTouch: 'Touchez pour revenir',

    buttons: {
        explore: 'EXPLORER',
        stairs: 'ESCALIER',
        items: 'OBJETS',
        map: 'PLAN',
        fire: 'TIRER',
        next: 'SUIVANT',
        cancel: 'ANNULER',
        rest: 'PAUSE',
    },

    pack: (n, most) => `Sac ${n}/${most}`,
    enchantWhich: 'Quel objet enchanter\u00a0?',
    identifyWhich: 'Quel objet identifier\u00a0?',
    // The letters are not named: some of them are at another place on a French keyboard
    packKeys:
        'Flèches\u00a0: choisir  Entrée\u00a0: utiliser  Tab\u00a0: lancer  Échap\u00a0: fermer',
    inHand: ' (en main)',
    worn: ' (portée)',
    uses: {
        enchant: 'ENCHANTER',
        identify: 'IDENTIFIER',
        drink: 'BOIRE',
        read: 'LIRE',
        zap: 'VISER',
        wield: 'EMPOIGNER',
        putAway: 'RANGER',
        wear: 'METTRE',
        takeOff: 'ENLEVER',
        throw: 'LANCER',
        drop: 'POSER',
        close: 'FERMER',
        cancel: 'ANNULER',
    },

    aim: (t) => `Viser avec ${some(t)}`,
    throwIt: (t) => `Lancer ${some(t)}`,
    aimKeys:
        'Flèches ou souris\u00a0: viser, Tab\u00a0: suivant, Entrée\u00a0: tirer, Échap\u00a0: annuler',
    aimTouch: 'Touchez une cible, puis TIRER.',
    chooseAim: 'Choisissez d’abord une cible.',
    wallInWay: 'Un mur barre le passage.',

    thing: some,
    gear: (id) => capital(GEAR[id]),
    about: ABOUT,
    untriedPotion: 'Une potion inconnue. Pour savoir ce qu’elle fait, il faut la boire.',
    unreadScroll: 'Un parchemin inconnu. Pour savoir ce qu’il dit, il faut le lire.',
    hitsFor: (lo, hi) => `Dégâts\u00a0: ${lo}-${hi}.`,
    hitsForAbout: (lo, hi) =>
        `Dégâts\u00a0: environ ${lo}-${hi}, mais elle peut valoir plus ou moins que son apparence.`,
    givesArmour: (n) => `Armure\u00a0: ${n}.`,
    givesArmourAbout: (n) =>
        `Armure\u00a0: environ ${n}, mais elle peut valoir plus ou moins que son apparence.`,
    slowsFor: (turns) => `Ralentit pendant ${turns} tours.`,
    holdsCharges: (most, turns) =>
        `Il contient ${most} charges, et en regagne une tous les ${turns} tours.`,

    you: 'Vous, avec votre lanterne.',
    beings: BEINGS,
    being: (b, doing) => `${capital(un(b.id))} ${DOING[doing]}.`,
    orIsIt: 'À moins que\u00a0?',
    freeIt: 'Avancez deux fois vers sa case pour ouvrir ses fers, et vous aurez son aide au combat.',
    itHasYour: (t) => `Butin volé\u00a0: ${some(t)}\u00a0!`,
    aboutBeing: {
        rat: 'Un rat des cavernes, maigre et affamé.',
        jackal: 'Les chacals chassent en meute, deux fois plus vite que vous.',
        kobold: 'Une petite chose à écailles, armée d’un bâton pointu.',
        goblin: 'Un guerrier gobelin, vif avec sa lame.',
        archer: 'Il garde ses distances et tire.',
        ooze: 'Chaque coup la coupe en deux. Combattez-la dans un couloir.',
        cultist: 'Il invoque des lames spectrales et reste loin de vous.',
        blade: 'Une lame de lumière. Elle s’éteint en quelques tours.',
        monkey: 'Espiègle et rapide. Il vole ce qu’il peut et file\u00a0: tuez-le pour le reprendre.',
        ogre: 'Il frappe lentement. Chaque coup peut être le dernier.',
        warden: 'Chair de braise en forme de chevalier. Le feu ne lui fait rien\u00a0; l’eau, si.',
    },
    unseen: 'Vous n’avez pas encore vu cet endroit.',
    remembered: '(de mémoire)',
    ground: {
        floor: 'Le sol de pierre.',
        wall: 'Un mur de pierre brute.',
        door: 'Une porte en bois. Elle s’ouvre quand vous avancez.',
        down: 'Un escalier qui descend, plus loin dans Cinderdeep.',
        up: 'Un escalier qui monte, par où vous êtes passé en venant.',
        exit: 'La sortie, vers la lumière du jour. Seulement avec la Braise.',
        grass: 'De l’herbe pâle, qui a poussé sans soleil.',
        rubble: 'Des gravats tombés du plafond.',
        bones: 'De vieux os. Quelqu’un est arrivé jusqu’ici.',
        ash: 'De la cendre, là où quelque chose a brûlé.',
        shallow: 'De l’eau peu profonde. Elle éteint le feu.',
        deep: 'De l’eau profonde. On peut y nager, mais des objets peuvent glisser du sac.',
        vent: 'Une fissure dans le sol. Du méthane s’en échappe.',
        vaultFloor: 'Le sol d’une chambre forte, posé avec soin.',
        vaultDoor: 'Une porte de fer verrouillée. Sa clé est quelque part à ce niveau.',
        altar: 'Un autel. Des trois de la chambre forte, vous n’en viderez qu’un.',
        cage: 'Une cage sur un autel. Remettez ce que vous avez pris pour la lever.',
        hearth: 'L’âtre. Son feu brûle depuis avant que l’on creuse le premier niveau.',
        embers: 'Un tas de braises ardentes. Le Gardien en renaîtra.',
    },
    flames: 'Des flammes\u00a0!',
    causticHere: 'Du gaz caustique\u00a0: il empoisonne.',
    methaneHere: 'Du méthane\u00a0: il explose au contact du feu.',

    enter: 'Vous entrez dans Cinderdeep. Huit niveaux plus bas brûle la Braise éternelle.',
    arrive: (depth) =>
        `Vous descendez au niveau ${depth}. ${
            [
                'L’air se rafraîchit.',
                'De l’eau goutte quelque part dans le noir.',
                'Ici, les murs sont vieux et marqués de coups de griffes.',
                'Des racines percent le plafond.',
                'La pierre est tiède sous la main.',
                'Une lueur rouge et sourde suinte des fissures.',
                'La chaleur est terrible. La Braise est proche.',
            ][depth - 2]
        }`,
    backOn: (depth) => `Vous voici de retour au niveau ${depth}.`,
    drawnUp: 'La lumière de la Braise attire des créatures d’en bas.',
    seeStairs: 'Vous voyez un escalier qui descend.',
    daylight: 'Vous sortez à la lumière du jour, avec la Braise éternelle\u00a0!',
    notWithout: 'La lumière du jour, loin là-haut. Pas question de partir sans la Braise.',
    grassCatches: 'L’herbe s’enflamme derrière vous, à la chaleur de la Braise.',
    vaultLocked: 'La chambre forte est verrouillée. Sa clé est quelque part à ce niveau.',
    vaultOpens: 'La clé tourne, et la porte de la chambre forte s’ouvre.',
    fireAhead: 'Il y a le feu\u00a0! Avancez encore pour y aller quand même.',
    gasAhead: 'C’est plein de gaz caustique. Avancez encore pour y aller quand même.',
    deepAhead:
        'L’eau est profonde\u00a0: à la nage, des objets peuvent glisser du sac. Avancez encore pour y aller quand même.',

    notBeenThere: 'Vous ne connaissez pas cet endroit.',
    notInView: (id) => `Pas avec ${un(id)} en vue.`,
    noStairsUpYet: 'Vous n’avez pas encore trouvé l’escalier qui monte. X pour explorer.',
    noStairsDownYet: 'Vous n’avez pas encore trouvé l’escalier qui descend. X pour explorer.',
    noStairsDown: 'Aucun escalier ne descend d’ici.',
    explored: 'Vous avez exploré ce niveau.',
    exploredStairs: 'Vous avez exploré ce niveau. Entrée pour aller à l’escalier.',
    noWay: 'Vous ne voyez aucun chemin.',

    youSee: (id, doing) => `Vous voyez ${un(id)}${doing === 'hunt' ? '' : ` ${DOING[doing]}`}.`,
    inShackles: (b) =>
        `${Le(b)} est dans les fers. Avancez encore pour ouvrir ses fers, et vous aurez son aide au combat.`,
    freed: (b) => `Vous ouvrez les fers. Désormais, ${le(b)} combattra à vos côtés.`,
    wakes: (b) => `${Le(b)} se réveille\u00a0!`,
    notices: (b) => `${Le(b)} vous remarque\u00a0!`,
    youMiss: (b) => `Vous manquez ${le(b)}.`,
    youHit: (b) => `Vous touchez ${le(b)}.`,
    youSurprise: (b) => `Vous frappez ${le(b)} par surprise\u00a0!`,
    itMisses: (b) => `${Le(b)} vous manque.`,
    itHits: (b) => `${Le(b)} vous ${STRIKES[b.id]}.`,
    itMissesOther: (b, other) => `${Le(b)} manque ${le(other)}.`,
    itHitsOther: (b, other) => `${Le(b)} ${STRIKES[b.id]} ${le(other)}.`,
    deaths: DEATHS,
    drops: (b, t) => `${Le(b)} laisse tomber ${some(t)}.`,
    steals: (b, t) => `${Le(b)} vous vole ${some(t)}\u00a0!`,
    goneWith: (b, t) => `Au loin, vous entendez ricaner ${le(b)}. Butin perdu\u00a0: ${some(t)}.`,
    splits: (b) => `${Le(b)} se divise en deux\u00a0!`,
    callsBlades: (b) => `${Le(b)} invoque des lames spectrales\u00a0!`,
    catchesFire: (b) => `${Le(b)} prend feu\u00a0!`,
    youDie: (k) => `Vous mourez\u00a0: ${killer(k)} a eu raison de vous.`,
    missed: 'raté',
    free: 'libre',

    wardenWakes: 'Le Gardien s’éveille et vient chercher la Braise\u00a0!',
    embersStir: 'Dans la salle, les braises commencent à remuer.',
    wardenFollowed:
        'Un rugissement de flammes dans l’escalier\u00a0: le Gardien vous a suivi\u00a0!',
    wardenRises: 'Les braises s’embrasent, et le Gardien se relève\u00a0!',
    wardenRisen: 'Quelque part, un rugissement de flammes\u00a0: le Gardien s’est relevé.',
    wardenComing:
        'Tout en bas, un rugissement de flammes\u00a0: le Gardien s’est relevé, et il arrive.',
    flamesWash: (b) => `Les flammes glissent sur ${le(b)}.`,
    fallsToEmbers: (b) => `${Le(b)} s’écroule en un tas de braises. Elles rougeoient encore.`,
    flamesReturn: (b) => `${Le(b)} s’embrase de nouveau.`,
    dousedNow: (b) => `${Le(b)} siffle\u00a0: l’eau éteint ses flammes et ralentit ses pas\u00a0!`,

    youCatchFire: 'Vous prenez feu\u00a0!',
    waterPutsOut: 'L’eau éteint les flammes.',
    burningOver: 'Vous ne brûlez plus.',
    gasBurns: 'Le gaz caustique vous brûle les poumons\u00a0!',
    lessSick: 'Le poison ne fait plus effet.',
    methaneExplodes: 'Le méthane explose\u00a0!',
    explosionHeard: 'Vous entendez une explosion.',
    seeFlames: 'Vous voyez des flammes.',
    seeGas: 'Vous voyez un nuage de gaz caustique.',
    burnsUp: (t) => `${Some(t)} ${isMany(t) ? 'partent' : 'part'} en fumée.`,
    floatsAway: (t) =>
        `${Some(t)} ${isMany(t) ? 'glissent de votre sac et partent' : 'glisse de votre sac et part'} au fil de l’eau\u00a0!`,

    packFull: (t) => `Votre sac est trop plein pour prendre ${some(t)}.`,
    youHave: (t, letter) => `Vous avez maintenant ${some(t)} (${letter}).`,
    liftEmber: 'Vous prenez la Braise éternelle dans l’âtre. Elle est chaude, mais ne brûle pas.',
    cagesDown: 'Les cages tombent sur les autres autels.',
    cagesHow: 'Remettez l’objet sur son autel pour les lever.',
    cagesLift: 'Vous remettez l’objet sur l’autel, et les cages se lèvent.',
    putAway: (id) => `Vous rangez votre ${GEAR[id]}.`,
    takeOff: (id) => `Vous enlevez votre ${GEAR[id]}.`,
    wielding: (t) => `Vous tenez maintenant ${some(t)}.`,
    wearing: (t) => `Vous portez maintenant ${some(t)}.`,
    malevolent: 'Vous sentez une aura maléfique.',
    knowWell: (t) => `Vous connaissez bien votre ${GEAR[t.id]}, à présent\u00a0: c’est ${some(t)}.`,
    keepEmber: 'Vous ne lâcherez pas la Braise.',
    somethingThere: 'Il y a déjà quelque chose ici.',
    notForAltar: 'Seul ce qui vient de cette chambre forte va sur ses autels.',
    youDrop: (t) => `Vous posez ${some(t)}.`,
    itIs: (t) => `${isMany(t) ? 'Ce sont' : 'C’est'} ${some(t)}.`,
    itWas: (t) => `${isMany(t) ? 'C’étaient' : 'C’était'} ${some(t)}.`,
    rollUp: 'Vous enroulez de nouveau le parchemin.',

    muchBetter: 'Vous vous sentez bien mieux.',
    newLife: 'Une vie nouvelle vous envahit.',
    senseMinds: 'Vous sentez l’esprit des créatures autour de vous.',
    senseNone: 'Vous ne sentez aucun esprit à ce niveau.',
    speedUp: 'Vous vous sentez accélérer.',
    darknessCloses: 'Votre lanterne vacille, et les ténèbres se referment.',
    cosmic: 'Oh, tout a l’air si cosmique\u00a0!',
    flaskFlame: 'Vous débouchez la fiole, et elle s’enflamme\u00a0!',
    flaskGas: 'Du gaz caustique s’échappe de la fiole ouverte\u00a0!',
    sinkLittle: 'Vous vous enfoncez un peu, mais ici le sol est trop dur.',
    sinkThrough: 'Vous passez à travers le sol\u00a0!',
    effectEnds: {
        haste: 'Vous vous sentez ralentir.',
        telepathy: 'Vos sens se referment.',
        darkness: 'Votre lanterne brille de nouveau.',
        hallucination: 'Le monde a repris son air habituel.',
    },
    shattersFlame: 'La fiole éclate et s’enflamme\u00a0!',
    shattersGas: 'La fiole éclate, et du gaz caustique s’en échappe\u00a0!',
    shatters: (colour) =>
        colour
            ? `La fiole éclate, et la potion ${COLOURS[colour][0]} se répand sans effet.`
            : 'La fiole éclate, et la potion se répand sans effet.',

    allKnown: 'Vous connaissez déjà tout ce que vous portez.',
    mapForms: 'Une image du niveau se forme dans votre esprit.',
    staffsGlow: 'Vos bâtons brillent d’énergie.',
    noStaff: 'Vous sentez un afflux d’énergie, mais vous n’avez pas de bâton.',
    shriek: 'Le parchemin pousse un cri perçant qui résonne dans tout le niveau\u00a0!',
    staffGlows: (id) => `Votre bâton ${of(STAFFS[id])} brille, plus puissant.`,
    gearGleams: (id: WeaponId | ArmourId) => `Votre ${GEAR[id]} luit dans le noir.`,
    blink: 'Vous clignez des yeux, et vous voici ailleurs.',
    tug: 'Quelque chose vous tire, mais rien ne se passe.',
    callsUp: (id, n) => `Le parchemin invoque ${n === 1 ? un(id) : `${n} ${SEVERAL[id]}`}\u00a0!`,
    callsNothing: 'Le parchemin crépite, mais rien ne vient.',

    noCharges: (t) => `Plus aucune charge\u00a0: ${some(t)}.`,
    fizzles: 'Votre bâton crachote\u00a0: il n’a plus de charges.',
    boltNothing: 'Le trait ne touche rien.',
    fireHits: (b) => `Le trait de feu touche ${le(b)}.`,
    lightningHits: (b) => `La foudre touche ${le(b)}.`,
    slowsDown: (b) => `${Le(b)} ralentit.`,
};
