// The texts in German. A creature and a thing have a gender, and an article in each case: "der
// Goblin", but "du triffst den Goblin".

import {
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
} from './facts';
import { en } from './en';

type Gender = 'm' | 'f' | 'n';

// ---------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------

const BEINGS: Record<SpeciesId, string> = {
    rat: 'Ratte',
    jackal: 'Schakal',
    kobold: 'Kobold',
    goblin: 'Goblin',
    archer: 'Goblinschütze',
    ooze: 'Höhlenschleim',
    cultist: 'Kultist',
    blade: 'Geisterklinge',
    monkey: 'Affe',
    ogre: 'Oger',
    warden: 'Wächter',
};
const FEMININE = ['rat', 'blade'];
/** Where a case other than the first has another form. */
const OTHER_CASE: Partial<Record<SpeciesId, string>> = {
    archer: 'Goblinschützen',
    cultist: 'Kultisten',
    monkey: 'Affen',
};
const SEVERAL: Record<SpeciesId, string> = {
    rat: 'Ratten',
    jackal: 'Schakale',
    kobold: 'Kobolde',
    goblin: 'Goblins',
    archer: 'Goblinschützen',
    ooze: 'Höhlenschleime',
    cultist: 'Kultisten',
    blade: 'Geisterklingen',
    monkey: 'Affen',
    ogre: 'Oger',
    warden: 'Wächter',
};

/** What each does with a blow: before "dich", or whom it hits. */
const STRIKES: Record<SpeciesId, string> = {
    rat: 'beißt',
    jackal: 'beißt',
    kobold: 'sticht',
    goblin: 'verwundet',
    archer: 'trifft',
    ooze: 'umschlingt',
    cultist: 'schlägt',
    blade: 'schneidet',
    monkey: 'packt',
    ogre: 'rammt',
    warden: 'versengt',
};

const DOING: Record<Doing, string> = {
    ally: 'an deiner Seite',
    captive: 'in Fesseln',
    doused: 'gelöscht und verlangsamt',
    sleep: 'schlafend',
    wander: 'auf der Pirsch',
    flee: 'auf der Flucht',
    hunt: 'auf der Jagd nach dir',
};

const isF = (id: SpeciesId): boolean => FEMININE.includes(id);
/** "der Goblin", "deine Ratte": who does something. */
const der = (b: Being): string =>
    `${b.ally ? (isF(b.id) ? 'deine' : 'dein') : isF(b.id) ? 'die' : 'der'} ${BEINGS[b.id]}`;
const Der = (b: Being): string => capital(der(b));
/** "den Goblin", "deine Ratte": who it is done to. `how` is as in "den schlafenden Goblin". */
function den(b: Being, how = ''): string {
    const article = b.ally ? (isF(b.id) ? 'deine' : 'deinen') : isF(b.id) ? 'die' : 'den';
    const word = how === '' ? '' : `${how}${isF(b.id) ? 'e' : 'en'} `;
    return `${article} ${word}${OTHER_CASE[b.id] ?? BEINGS[b.id]}`;
}
function ein(id: SpeciesId): string {
    if (id === 'warden') return 'der Wächter';
    return `${isF(id) ? 'eine' : 'ein'} ${BEINGS[id]}`;
}
function einen(id: SpeciesId, how = ''): string {
    const word = how === '' ? '' : `${how}${isF(id) ? 'e' : 'en'} `;
    if (id === 'warden') return `den ${word}Wächter`;
    return `${isF(id) ? 'eine' : 'einen'} ${word}${OTHER_CASE[id] ?? BEINGS[id]}`;
}
function einem(id: SpeciesId): string {
    if (id === 'warden') return 'dem Wächter';
    return `${isF(id) ? 'einer' : 'einem'} ${OTHER_CASE[id] ?? BEINGS[id]}`;
}

const DEATHS: Record<Death, (b: Being) => string> = {
    hit: (b) => `Du tötest ${den(b)}.`,
    asleep: (b) => `Du tötest ${den(b, 'schlafend')}.`,
    unaware: (b) => `Du tötest ${den(b, 'ahnungslos')}.`,
    other: (b) => `${Der(b)} stirbt.`,
    fire: (b) => `${Der(b)} stirbt in den Flammen.`,
    poison: (b) => `${Der(b)} stirbt am Gift.`,
    blast: (b) => `${Der(b)} wird in Stücke gerissen.`,
};

/** After "getötet". */
function byWhat(k: Killer): string {
    if (k === 'explosion') return 'von einer Explosion';
    if (k === 'fire') return 'von den Flammen';
    if (k === 'gas') return 'vom Ätzgas';
    if (k === 'warden') return 'vom Wächter';
    return `von ${einem(k)}`;
}

// ---------------------------------------------------------------------
// Things
// ---------------------------------------------------------------------

const POTIONS: Record<PotionId, string> = {
    healing: 'Heiltrank',
    life: 'Lebenstrank',
    telepathy: 'Trank der Telepathie',
    haste: 'Trank der Eile',
    descent: 'Trank des Abstiegs',
    darkness: 'Trank der Finsternis',
    hallucination: 'Trank der Trugbilder',
    incineration: 'Feuertrank',
    caustic: 'Ätzgastrank',
};

/** Without its ending. Pink has none. */
const COLOURS: Record<ColourId, string> = {
    pink: 'rosa',
    crimson: 'purpurrot',
    turquoise: 'türkisblau',
    amber: 'bernsteingelb',
    violet: 'violett',
    murky: 'trüb',
    emerald: 'smaragdgrün',
    azure: 'himmelblau',
    golden: 'golden',
};
const coloured = (c: ColourId, ending: string): string =>
    `${COLOURS[c]}${c === 'pink' ? '' : ending}`;

/** After "Schriftrolle". */
const SCROLLS: Record<ScrollId, string> = {
    enchanting: 'der Verzauberung',
    identify: 'der Erkenntnis',
    teleportation: 'der Teleportation',
    mapping: 'der Kartierung',
    recharging: 'der Aufladung',
    aggravate: 'des Alarms',
    summoning: 'der Beschwörung',
};

const GEAR: Record<GearId, [string, Gender]> = {
    dagger: ['Dolch', 'm'],
    sword: ['Schwert', 'n'],
    spear: ['Speer', 'm'],
    axe: ['Axt', 'f'],
    leather: ['Lederrüstung', 'f'],
    scale: ['Schuppenpanzer', 'm'],
    banded: ['Schienenpanzer', 'm'],
};

const STAFFS: Record<StaffId, string> = {
    firebolt: 'Feuerstab',
    lightning: 'Blitzstab',
    slowness: 'Trägheitsstab',
};

/** "ein", "eine" or, for what something is done to, "einen". */
const article = (g: Gender, object: boolean): string =>
    g === 'f' ? 'eine' : object && g === 'm' ? 'einen' : 'ein';

function potion(t: Thing & { sort: 'potion' }, object: boolean): string {
    if (isMany(t)) {
        if (t.colour) return `${t.count} ${coloured(t.colour, 'e')} Tränke`;
        return `${t.count} ${POTIONS[t.id].replace(/([Tt])rank/, '$1ränke')}`;
    }
    const a = article('m', object);
    if (!t.colour) return `${a} ${POTIONS[t.id]}`;
    return `${a} ${coloured(t.colour, object ? 'en' : 'er')} Trank`;
}

function some(t: Thing, object = false): string {
    switch (t.sort) {
        case 'potion':
            return potion(t, object);
        case 'scroll': {
            const noun = isMany(t) ? `${t.count} Schriftrollen` : 'eine Schriftrolle';
            return t.title ? `${noun} „${t.title}“` : `${noun} ${SCROLLS[t.id]}`;
        }
        case 'gear': {
            const [name, gender] = GEAR[t.id];
            return `${article(gender, object)} ${name}${t.bonus ? `\u00a0${t.bonus}` : ''}`;
        }
        case 'staff':
            return `${article('m', object)} ${STAFFS[t.id]} [${t.charges}]`;
        case 'key':
            return `${article('m', object)} Kammerschlüssel (Ebene ${t.floor})`;
        case 'ember':
            return 'die Ewige Glut';
    }
}
/** "ein rosa Trank": what something is, or does. */
const thing = (t: Thing): string => some(t);
const Some = (t: Thing): string => capital(some(t));
/** "einen rosa Trank": what something is done to. */
const object = (t: Thing): string => some(t, true);
const dein = (g: Gender): string => (g === 'f' ? 'deine' : 'dein');
const deinen = (g: Gender): string => (g === 'f' ? 'deine' : g === 'm' ? 'deinen' : 'dein');

const ABOUT: Record<ItemId, string> = {
    healing: 'Heilt jede Wunde und klärt den Geist.',
    life: 'Heilt jede Wunde und erhöht deine Gesundheit für immer um 10.',
    telepathy: 'Eine Zeit lang spürst du alle Wesen der Ebene, auch durch Wände.',
    haste: 'Eine Zeit lang gehst und schlägst du doppelt so schnell.',
    descent: 'Du sinkst durch den Boden auf die Ebene darunter.',
    darkness: 'Deine Laterne wird trüb: Du siehst weniger, wirst aber schwerer bemerkt.',
    hallucination: 'Eine Zeit lang kannst du die Wesen nicht mehr unterscheiden.',
    incineration: 'Geht beim Öffnen in Flammen auf. Besser werfen als trinken.',
    caustic: 'Aus der zerbrochenen Flasche quillt Gift. Besser werfen als trinken.',
    enchanting: 'Macht eine Waffe, eine Rüstung oder einen Stab für immer eine Stufe besser.',
    identify: 'Verrät dir alles über einen Gegenstand.',
    teleportation: 'Bringt dich weit fort, an einen anderen Ort der Ebene.',
    mapping: 'Zeigt dir den Grundriss der ganzen Ebene.',
    recharging: 'Lädt alle Stäbe auf, die du trägst.',
    aggravate: 'Ein gellender Schrei: Alle Wesen der Ebene kommen zu dir.',
    summoning: 'Ruft Wesen rings um dich herbei.',
    dagger: 'Ein Schlag auf ein ahnungsloses Wesen richtet fünffachen statt dreifachen Schaden an.',
    sword: 'Eine gute Klinge, nicht mehr.',
    spear: 'Trifft das Wesen vor dir und das dahinter.',
    axe: 'Trifft alle Wesen neben dir auf einmal.',
    leather: 'Leicht und leise.',
    scale: 'Schuppen aus Eisen, eine über der anderen.',
    banded: 'Schwere Schienen aus Stahl. Er scheppert: Man bemerkt dich von weiter weg.',
    firebolt: 'Schießt Feuer auf das erste Wesen in der Bahn und entzündet, was darunter liegt.',
    lightning: 'Der Blitz fährt durch alle Wesen in seiner Bahn.',
    slowness: 'Das erste Wesen in der Bahn ist eine Zeit lang nur halb so schnell.',
    key: 'Ein Schlüssel aus Messing. Er öffnet die Schatzkammer seiner Ebene.',
    ember: 'Sie brennt, aber nicht in deiner Hand. Trag sie hinauf und hinaus aus Cinderdeep.',
};

export const de: typeof en = {
    language: 'Deutsch',

    begin: 'BEGINNEN',
    seed: 'SEED',
    randomSeed: 'zufällig',
    music: 'MUSIK',
    colon: ':',
    on: 'AN',
    off: 'AUS',
    deepestSoFar: (depth) => `Bisher am tiefsten: Ebene ${depth}`,
    quest: 'Hol die Ewige Glut von der achten Ebene herauf.',
    // The key at the bottom left has a Y on a German keyboard
    titleKeys: 'Pfeile oder WASD: gehen. QEYC: schräg. X: erkunden. I: dein Rucksack.',

    escaped: 'Entkommen!',
    cameOut: 'Du bist mit der Ewigen Glut aus Cinderdeep zurück.',
    turnsAndSeed: (turns, seed) => `${turns} Züge  -  Seed ${seed}`,
    escapes: (n) => (n === 1 ? 'Zum ersten Mal entkommen' : `Bisher entkommen: ${n}-mal`),
    died: 'Du bist tot',
    killedOn: (k, depth, ember) =>
        `Getötet ${byWhat(k)} auf Ebene ${depth}${ember ? ', mit der Glut' : ''}`,
    deepestEver: (depth) => `Am tiefsten: Ebene ${depth}`,
    deepestYet: 'So tief warst du noch nie',
    tapOn: 'Tippen: weiter',
    pressOn: 'Eingabe: weiter',

    depthOf: (depth) => `Ebene ${depth} von 8`,
    depthShort: (depth) => `Ebene ${depth}/8`,
    places: ['Die tropfenden Hallen', 'Die alte Festung', 'Der Grund der Glut'],
    wardenSeen: 'Wächter: in Sicht!',
    wardenHere: 'Wächter: hier',
    wardenIn: (turns) => `Wächter in ${turns}`,
    wardenAsh: (turns) => `Wächter: Asche ${turns}`,
    fists: 'Fäuste',
    noArmour: 'Ohne Rüstung',
    damage: 'Schaden',
    armour: 'Rüstung',
    burning: 'In Flammen',
    poisoned: 'Vergiftet',
    effects: {
        haste: 'Eile',
        telepathy: 'Telepathie',
        darkness: 'Finsternis',
        hallucination: 'Trugbilder',
    },
    tags: {
        ally: 'hilft dir',
        captive: 'gefesselt',
        doused: 'gelöscht',
        sleep: 'schläft',
        wander: 'streift',
        flee: 'flieht',
        hunt: 'jagt dich',
    },
    inView: 'In Sicht',
    stairsDown: 'Treppe nach unten',
    stairsUp: 'Treppe nach oben',
    wayOut: 'Der Ausgang',
    turn: (n) => `Zug ${n}`,
    seedIs: (seed) => `Seed ${seed}`,
    keys: [
        'Pfeile: gehen',
        'QEYC: schräg',
        'X: erkunden',
        '.: Treppe',
        'Leertaste: warten',
        'I: Rucksack',
        'Klick: hingehen',
        'V: Karte der Ebene',
    ],
    moreBelow: 'weiter unten mehr',
    mapTitle: (depth) => `Ebene ${depth}: die Karte`,
    mapBack: 'V, Esc oder Klick: zurück',
    mapBackTouch: 'Tippen: zurück',

    buttons: {
        explore: 'ERKUNDEN',
        stairs: 'TREPPE',
        items: 'DINGE',
        map: 'KARTE',
        fire: 'FEUER',
        next: 'NÄCHSTES',
        cancel: 'ZURÜCK',
        rest: 'WARTEN',
    },

    pack: (n, most) => `Rucksack ${n}/${most}`,
    enchantWhich: 'Was verzaubern?',
    identifyWhich: 'Was erkennen?',
    packKeys: 'Buchstabe: wählen  Eingabe: benutzen  Tab: werfen  Esc: zu',
    inHand: ' (in der Hand)',
    worn: ' (angelegt)',
    uses: {
        enchant: 'VERZAUBERN',
        identify: 'ERKENNEN',
        drink: 'TRINKEN',
        read: 'LESEN',
        zap: 'ZIELEN',
        wield: 'NEHMEN',
        putAway: 'WEGSTECKEN',
        wear: 'ANLEGEN',
        takeOff: 'ABLEGEN',
        throw: 'WERFEN',
        drop: 'WEGLEGEN',
        close: 'ZU',
        cancel: 'ZURÜCK',
    },

    aim: (t) => `Zielen: ${thing(t)}`,
    throwIt: (t) => `Werfen: ${thing(t)}`,
    aimKeys: 'Pfeile oder Maus: zielen, Tab: nächstes, Eingabe: Feuer, Esc: zurück',
    aimTouch: 'Tipp auf ein Ziel, dann auf FEUER.',
    chooseAim: 'Wähl zuerst ein Ziel.',
    wallInWay: 'Eine Wand ist im Weg.',

    thing,
    gear: (id) => GEAR[id][0],
    about: ABOUT,
    untriedPotion: 'Ein unbekannter Trank. Was er bewirkt, erfährst du nur, wenn du ihn trinkst.',
    unreadScroll:
        'Eine unbekannte Schriftrolle. Was darin steht, erfährst du nur, wenn du sie liest.',
    hitsFor: (lo, hi) => `Schaden: ${lo}-${hi}.`,
    hitsForAbout: (lo, hi) =>
        `Schaden: etwa ${lo}-${hi}, vielleicht aber mehr oder weniger, als es scheint.`,
    givesArmour: (n) => `Rüstung: ${n}.`,
    givesArmourAbout: (n) =>
        `Rüstung: etwa ${n}, vielleicht aber mehr oder weniger, als es scheint.`,
    slowsFor: (turns) => `Verlangsamt für ${turns} Züge.`,
    holdsCharges: (most, turns) =>
        `Er fasst ${most} Ladungen, und alle ${turns} Züge kommt eine zurück.`,

    you: 'Du, mit deiner Laterne.',
    beings: BEINGS,
    being: (b, doing) => `${capital(ein(b.id))}, ${DOING[doing]}.`,
    orIsIt: 'Oder doch nicht?',
    freeIt: 'Geh zweimal auf das Feld, um die Fesseln zu lösen, und du hast Hilfe im Kampf.',
    itHasYour: (t) => `Gestohlen: ${thing(t)}!`,
    aboutBeing: {
        rat: 'Eine Höhlenratte, mager und hungrig.',
        jackal: 'Schakale jagen im Rudel, doppelt so schnell wie du.',
        kobold: 'Ein kleines, schuppiges Ding mit einem spitzen Stock.',
        goblin: 'Ein Krieger der Goblins, flink mit der Klinge.',
        archer: 'Er hält Abstand und schießt.',
        ooze: 'Jeder Schlag teilt ihn in zwei. Bekämpf ihn in einem Gang.',
        cultist: 'Er ruft Geisterklingen herbei und hält sich von dir fern.',
        blade: 'Eine Klinge aus Licht. Sie verblasst nach ein paar Zügen.',
        monkey: 'Frech und flink. Er stiehlt, was er kann, und rennt: Töte ihn, um es zurückzuholen.',
        ogre: 'Er schlägt langsam zu. Jeder Schlag könnte dein letzter sein.',
        warden: 'Fleisch aus Glut in Gestalt eines Ritters. Feuer schadet ihm nicht, Wasser schon.',
    },
    unseen: 'Du hast noch nicht gesehen, was dort ist.',
    remembered: '(aus der Erinnerung)',
    ground: {
        floor: 'Der Steinboden.',
        wall: 'Eine Wand aus rohem Stein.',
        door: 'Eine Holztür. Sie öffnet sich, wenn du hineingehst.',
        down: 'Eine Treppe nach unten, tiefer hinein nach Cinderdeep.',
        up: 'Eine Treppe nach oben, der Weg, den du kamst.',
        exit: 'Der Ausgang, ans Tageslicht. Nur mit der Glut.',
        grass: 'Bleiches Gras, ohne Sonne gewachsen.',
        rubble: 'Schutt von der Decke.',
        bones: 'Alte Knochen. Bis hierher hat es jemand geschafft.',
        ash: 'Asche, wo etwas gebrannt hat.',
        shallow: 'Seichtes Wasser. Es löscht Feuer.',
        deep: 'Tiefes Wasser. Du kannst schwimmen, aber etwas könnte aus dem Rucksack rutschen.',
        vent: 'Ein Spalt im Boden. Methan strömt heraus.',
        vaultFloor: 'Der Boden einer Schatzkammer, sorgfältig verlegt.',
        vaultDoor: 'Eine Eisentür, verschlossen. Ihr Schlüssel liegt irgendwo auf dieser Ebene.',
        altar: 'Ein Altar. Von den dreien der Schatzkammer darfst du nur einen leeren.',
        cage: 'Ein Käfig über einem Altar. Leg zurück, was du nahmst, und er hebt sich.',
        hearth: 'Die Feuerstelle. Ihr Feuer brennt, seit es die erste Ebene noch nicht gab.',
        embers: 'Ein Haufen glimmender Glut. Der Wächter wird sich daraus erheben.',
    },
    flames: 'Flammen!',
    causticHere: 'Ätzgas: Es vergiftet.',
    methaneHere: 'Methan: Es explodiert, wenn es Feuer fängt.',

    enter: 'Du betrittst Cinderdeep. Acht Ebenen tiefer brennt die Ewige Glut.',
    arrive: (depth) =>
        `Du steigst hinab auf Ebene ${depth}. ${
            [
                'Die Luft wird kühler.',
                'Irgendwo im Dunkeln tropft Wasser.',
                'Die Wände hier sind alt und von Krallen zerkratzt.',
                'Wurzeln brechen durch die Decke.',
                'Der Stein ist warm.',
                'Ein dumpfes, rotes Glühen dringt aus den Rissen.',
                'Die Hitze ist gewaltig. Die Glut ist nah.',
            ][depth - 2]
        }`,
    backOn: (depth) => `Du bist wieder auf Ebene ${depth}.`,
    drawnUp: 'Das Licht der Glut lockt etwas aus der Tiefe herauf.',
    seeStairs: 'Du siehst eine Treppe nach unten.',
    daylight: 'Du steigst hinaus ans Tageslicht, mit der Ewigen Glut!',
    notWithout: 'Tageslicht, hoch oben. Ohne die Glut kannst du nicht gehen.',
    grassCatches: 'Hinter dir fängt das Gras Feuer, so heiß ist die Glut.',
    vaultLocked:
        'Die Schatzkammer ist verschlossen. Ihr Schlüssel liegt irgendwo auf dieser Ebene.',
    vaultOpens: 'Der Schlüssel dreht sich, und die Tür der Schatzkammer schwingt auf.',
    fireAhead: 'Dort brennt es! Beweg dich noch einmal dorthin, um weiterzugehen.',
    gasAhead: 'Dort ist alles voller Ätzgas. Beweg dich noch einmal dorthin, um weiterzugehen.',
    deepAhead:
        'Das Wasser ist tief: Beim Schwimmen könnte etwas aus dem Rucksack rutschen. Beweg dich noch einmal dorthin, um weiterzugehen.',

    notBeenThere: 'Dort warst du noch nicht.',
    notInView: (id) => `Nicht mit ${einem(id)} in Sicht.`,
    noStairsUpYet: 'Du hast die Treppe nach oben noch nicht gefunden. X: erkunden.',
    noStairsDownYet: 'Du hast die Treppe nach unten noch nicht gefunden. X: erkunden.',
    noStairsDown: 'Von hier führt keine Treppe nach unten.',
    explored: 'Du hast diese Ebene erkundet.',
    exploredStairs: 'Du hast diese Ebene erkundet. Mit . gehst du zur Treppe.',
    noWay: 'Du siehst keinen Weg dorthin.',

    youSee: (id, doing) => {
        const how = { hunt: '', sleep: 'schlafend', wander: 'streunend', captive: 'gefesselt' };
        return `Du siehst ${einen(id, how[doing])}.`;
    },
    inShackles: (b) =>
        `${Der(b)} liegt in Fesseln. Beweg dich noch einmal dorthin, um sie zu lösen, und du hast Hilfe im Kampf.`,
    freed: (b) => `Du löst die Fesseln. Von nun an kämpft ${der(b)} an deiner Seite.`,
    wakes: (b) => `${Der(b)} wacht auf!`,
    notices: (b) => `${Der(b)} bemerkt dich!`,
    youMiss: (b) => `Du verfehlst ${den(b)}.`,
    youHit: (b) => `Du triffst ${den(b)}.`,
    youSurprise: (b) => `Du überraschst ${den(b)} mit einem Schlag!`,
    itMisses: (b) => `${Der(b)} verfehlt dich.`,
    itHits: (b) => `${Der(b)} ${STRIKES[b.id]} dich.`,
    itMissesOther: (b, other) => `${Der(b)} verfehlt ${den(other)}.`,
    itHitsOther: (b, other) => `${Der(b)} ${STRIKES[b.id]} ${den(other)}.`,
    deaths: DEATHS,
    drops: (b, t) => `${Der(b)} lässt ${object(t)} fallen.`,
    steals: (b, t) => `${Der(b)} stiehlt ${object(t)}!`,
    goneWith: (b, t) => `In der Ferne hörst du ${den(b)} schnattern. Verloren: ${thing(t)}.`,
    splits: (b) => `${Der(b)} teilt sich in zwei!`,
    callsBlades: (b) => `${Der(b)} ruft Geisterklingen herbei!`,
    catchesFire: (b) => `${Der(b)} fängt Feuer!`,
    youDie: (k) => `Du stirbst, getötet ${byWhat(k)}.`,
    missed: 'daneben',
    free: 'frei',

    wardenWakes: 'Der Wächter erwacht und will die Glut zurück!',
    embersStir: 'Die Glut in der Halle beginnt sich zu regen.',
    wardenFollowed: 'Flammen brüllen auf der Treppe: Der Wächter ist dir gefolgt!',
    wardenRises: 'Die Glut lodert auf, und der Wächter erhebt sich wieder!',
    wardenRisen: 'Irgendwo brüllen Flammen: Der Wächter hat sich erhoben.',
    wardenComing: 'Tief unten brüllen Flammen: Der Wächter hat sich erhoben, und er kommt.',
    flamesWash: (b) => `Die Flammen gleiten über ${den(b)} hinweg.`,
    fallsToEmbers: (b) => `${Der(b)} zerfällt zu einem Haufen Glut. Noch glimmt sie.`,
    flamesReturn: (b) => `${Der(b)} steht wieder in Flammen.`,
    dousedNow: (b) => `${Der(b)} zischt, als das Wasser die Flammen löscht, und wird langsamer!`,

    youCatchFire: 'Du fängst Feuer!',
    waterPutsOut: 'Das Wasser löscht die Flammen.',
    burningOver: 'Du brennst nicht mehr.',
    gasBurns: 'Das Ätzgas brennt in deiner Lunge!',
    lessSick: 'Das Gift lässt nach.',
    methaneExplodes: 'Das Methan explodiert!',
    explosionHeard: 'Du hörst eine Explosion.',
    seeFlames: 'Du siehst Flammen.',
    seeGas: 'Du siehst eine Wolke aus Ätzgas.',
    burnsUp: (t) => `${Some(t)} ${isMany(t) ? 'verbrennen' : 'verbrennt'}.`,
    floatsAway: (t) =>
        isMany(t)
            ? `${Some(t)} rutschen aus deinem Rucksack und treiben davon!`
            : `${Some(t)} rutscht aus deinem Rucksack und treibt davon!`,

    packFull: (t) => `Dein Rucksack ist zu voll für ${object(t)}.`,
    youHave: (t, letter) => `Du hast jetzt ${object(t)} (${letter}).`,
    liftEmber: 'Du hebst die Ewige Glut aus der Feuerstelle. Sie ist warm, aber sie brennt nicht.',
    cagesDown: 'Über den anderen Altären fallen die Käfige herab.',
    cagesHow: 'Leg es auf seinen Altar zurück, und sie heben sich wieder.',
    cagesLift: 'Du legst es auf den Altar zurück, und die Käfige heben sich.',
    putAway: (id) => `Du steckst ${deinen(GEAR[id][1])} ${GEAR[id][0]} weg.`,
    takeOff: (id) => `Du legst ${deinen(GEAR[id][1])} ${GEAR[id][0]} ab.`,
    wielding: (t) => `Du hältst jetzt ${object(t)} in der Hand.`,
    wearing: (t) => `Du trägst jetzt ${object(t)}.`,
    malevolent: 'Du spürst eine böse Aura.',
    knowWell: (t) => {
        const [name, gender] = GEAR[t.id];
        return `Du kennst ${deinen(gender)} ${name} jetzt gut: Es ist ${thing(t)}.`;
    },
    keepEmber: 'Die Glut gibst du nicht mehr her.',
    somethingThere: 'Dort liegt schon etwas.',
    notForAltar: 'Auf diese Altäre gehört nur, was aus dieser Schatzkammer stammt.',
    youDrop: (t) => `Du legst ${object(t)} weg.`,
    itIs: (t) => `Es ${isMany(t) ? 'sind' : 'ist'} ${thing(t)}.`,
    itWas: (t) => `Es ${isMany(t) ? 'waren' : 'war'} ${thing(t)}.`,
    rollUp: 'Du rollst die Schriftrolle wieder zusammen.',

    muchBetter: 'Es geht dir viel besser.',
    newLife: 'Neues Leben durchströmt dich.',
    senseMinds: 'Du spürst den Geist der Wesen um dich herum.',
    senseNone: 'Du spürst keinen Geist auf dieser Ebene.',
    speedUp: 'Du spürst, wie du schneller wirst.',
    darknessCloses: 'Deine Laterne flackert, und die Finsternis rückt näher.',
    cosmic: 'Oh, alles sieht so kosmisch aus!',
    flaskFlame: 'Du entkorkst die Flasche, und sie geht in Flammen auf!',
    flaskGas: 'Ätzgas quillt aus der offenen Flasche!',
    sinkLittle: 'Du sinkst ein wenig ein, aber hier ist der Boden zu hart.',
    sinkThrough: 'Du sinkst durch den Boden!',
    effectEnds: {
        haste: 'Du spürst, wie du langsamer wirst.',
        telepathy: 'Deine Sinne ziehen sich zurück.',
        darkness: 'Deine Laterne brennt wieder hell.',
        hallucination: 'Die Welt sieht wieder aus wie immer.',
    },
    shattersFlame: 'Die Flasche zerbricht und geht in Flammen auf!',
    shattersGas: 'Die Flasche zerbricht, und Ätzgas quillt heraus!',
    shatters: (colour) =>
        colour
            ? `Die Flasche zerbricht, und der ${coloured(colour, 'e')} Trank verspritzt ohne Wirkung.`
            : 'Die Flasche zerbricht, und der Trank verspritzt ohne Wirkung.',

    allKnown: 'Du kennst schon alles, was du trägst.',
    mapForms: 'Vor deinem inneren Auge entsteht ein Bild der Ebene.',
    staffsGlow: 'Deine Stäbe leuchten vor Kraft.',
    noStaff: 'Du spürst eine Welle von Kraft, hast aber keinen Stab.',
    shriek: 'Die Schriftrolle stößt einen gellenden Schrei aus, der durch die ganze Ebene hallt!',
    staffGlows: (id) => `Dein ${STAFFS[id]} leuchtet und ist jetzt stärker.`,
    gearGleams: (id) => `${capital(dein(GEAR[id][1]))} ${GEAR[id][0]} schimmert im Dunkeln.`,
    blink: 'Du blinzelst und bist woanders.',
    tug: 'Du spürst einen Ruck, aber nichts geschieht.',
    callsUp: (id, n) =>
        `Die Schriftrolle ruft ${n === 1 ? einen(id) : `${n} ${SEVERAL[id]}`} herbei!`,
    callsNothing: 'Die Schriftrolle knistert, aber nichts kommt.',

    noCharges: (t) => `Keine Ladungen mehr: ${thing(t)}.`,
    fizzles: 'Dein Stab zischt nur: Er hat keine Ladungen mehr.',
    boltNothing: 'Der Schuss trifft nichts.',
    fireHits: (b) => `Der Feuerstrahl trifft ${den(b)}.`,
    lightningHits: (b) => `Der Blitz trifft ${den(b)}.`,
    slowsDown: (b) => `${Der(b)} wird langsamer.`,
};
