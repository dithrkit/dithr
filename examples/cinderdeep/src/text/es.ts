// The texts in Spanish. The player is never given a gender.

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

// ---------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------

const BEINGS: Record<SpeciesId, string> = {
    rat: 'rata',
    jackal: 'chacal',
    kobold: 'kobold',
    goblin: 'goblin',
    archer: 'arquero goblin',
    ooze: 'limo de las cavernas',
    cultist: 'sectario',
    blade: 'hoja espectral',
    monkey: 'mono',
    ogre: 'ogro',
    warden: 'Guardián',
};
const FEMININE = ['rat', 'blade'];

const SEVERAL: Record<SpeciesId, string> = {
    rat: 'ratas',
    jackal: 'chacales',
    kobold: 'kobolds',
    goblin: 'goblins',
    archer: 'arqueros goblins',
    ooze: 'limos de las cavernas',
    cultist: 'sectarios',
    blade: 'hojas espectrales',
    monkey: 'monos',
    ogre: 'ogros',
    warden: 'Guardianes',
};

/** What each does with a blow: it takes "te", or "a" and whom it hits. */
const STRIKES: Record<SpeciesId, string> = {
    rat: 'muerde',
    jackal: 'muerde',
    kobold: 'pincha',
    goblin: 'acuchilla',
    archer: 'dispara',
    ooze: 'asfixia',
    cultist: 'golpea',
    blade: 'corta',
    monkey: 'agarra',
    ogre: 'aporrea',
    warden: 'quema',
};

const DOING: Record<Doing, string> = {
    ally: 'a tu lado',
    captive: 'con grilletes',
    doused: 'apagado y lento',
    sleep: 'que duerme',
    wander: 'que merodea',
    flee: 'que huye',
    hunt: 'que te persigue',
};

function el(b: Being): string {
    if (b.ally) return `tu ${BEINGS[b.id]}`;
    return `${FEMININE.includes(b.id) ? 'la' : 'el'} ${BEINGS[b.id]}`;
}
const El = (b: Being): string => capital(el(b));
/** "al goblin", "a la rata", "a tu ogro". */
const al = (b: Being): string => `a ${el(b)}`.replace(/^a el /, 'al ');
function un(id: SpeciesId): string {
    if (id === 'warden') return 'el Guardián';
    return `${FEMININE.includes(id) ? 'una' : 'un'} ${BEINGS[id]}`;
}

/** As `un`, for whom something is done to. */
const aUn = (id: SpeciesId): string => (id === 'warden' ? 'al Guardián' : un(id));

const DEATHS: Record<Death, (b: Being) => string> = {
    hit: (b) => `Matas ${al(b)}.`,
    asleep: (b) => `Matas ${al(b)} mientras duerme.`,
    unaware: (b) => `Matas ${al(b)} por sorpresa.`,
    other: (b) => `${El(b)} muere.`,
    fire: (b) => `${El(b)} muere entre las llamas.`,
    poison: (b) => `${El(b)} muere por el veneno.`,
    blast: (b) => `${El(b)} salta en pedazos.`,
};

function killer(k: Killer): string {
    if (k === 'explosion') return 'una explosión';
    if (k === 'fire') return 'el fuego';
    if (k === 'gas') return 'el gas cáustico';
    return un(k);
}

// ---------------------------------------------------------------------
// Things
// ---------------------------------------------------------------------

const POTIONS: Record<PotionId, string> = {
    healing: 'curación',
    life: 'vida',
    telepathy: 'telepatía',
    haste: 'rapidez',
    descent: 'descenso',
    darkness: 'oscuridad',
    hallucination: 'alucinación',
    incineration: 'incineración',
    caustic: 'gas cáustico',
};

/** With a potion, and with several. */
const COLOURS: Record<ColourId, [string, string]> = {
    pink: ['rosa', 'rosas'],
    crimson: ['carmesí', 'carmesíes'],
    turquoise: ['turquesa', 'turquesas'],
    amber: ['ámbar', 'ámbar'],
    violet: ['violeta', 'violetas'],
    murky: ['turbia', 'turbias'],
    emerald: ['esmeralda', 'esmeraldas'],
    azure: ['celeste', 'celestes'],
    golden: ['dorada', 'doradas'],
};

const SCROLLS: Record<ScrollId, string> = {
    enchanting: 'encantamiento',
    identify: 'identificación',
    teleportation: 'teletransporte',
    mapping: 'cartografía',
    recharging: 'recarga',
    aggravate: 'alarma',
    summoning: 'invocación',
};

/** All of them are feminine, though it is "un hacha". */
const GEAR: Record<GearId, string> = {
    dagger: 'daga',
    sword: 'espada',
    spear: 'lanza',
    axe: 'hacha',
    leather: 'armadura de cuero',
    scale: 'cota de escamas',
    banded: 'armadura de bandas',
};

const STAFFS: Record<StaffId, string> = {
    firebolt: 'fuego',
    lightning: 'rayos',
    slowness: 'lentitud',
};

/** "una poción rosa", "3 pociones de curación", "una espada +1". */
function some(t: Thing): string {
    switch (t.sort) {
        case 'potion': {
            const many = isMany(t);
            const noun = many ? `${t.count} pociones` : 'una poción';
            return `${noun} ${t.colour ? COLOURS[t.colour][many ? 1 : 0] : `de ${POTIONS[t.id]}`}`;
        }
        case 'scroll': {
            const many = isMany(t);
            const noun = many ? `${t.count} pergaminos` : 'un pergamino';
            if (!t.title) return `${noun} de ${SCROLLS[t.id]}`;
            return `${noun} ${many ? 'titulados' : 'titulado'} «${t.title}»`;
        }
        case 'gear':
            return `${t.id === 'axe' ? 'un' : 'una'} ${GEAR[t.id]}${t.bonus ? `\u00a0${t.bonus}` : ''}`;
        case 'staff':
            return `una vara de ${STAFFS[t.id]} [${t.charges}]`;
        case 'key':
            return `una llave de cámara (nivel ${t.floor})`;
        case 'ember':
            return 'la Brasa Eterna';
    }
}
const Some = (t: Thing): string => capital(some(t));

const ABOUT: Record<ItemId, string> = {
    healing: 'Cura todas las heridas y despeja la mente.',
    life: 'Cura todas las heridas y suma 10 a tu salud para siempre.',
    telepathy: 'Durante un rato sientes a todas las criaturas del nivel, incluso tras los muros.',
    haste: 'Durante un rato te mueves y golpeas el doble de rápido.',
    descent: 'Te hundes en el suelo hasta el nivel de abajo.',
    darkness: 'Tu farol se atenúa: ves menos, pero cuesta más verte.',
    hallucination: 'Durante un rato confundes unas criaturas con otras.',
    incineration: 'Estalla en llamas al abrir el frasco. Mejor lanzarla que beberla.',
    caustic: 'Una nube de veneno sale del frasco roto. Mejor lanzarla que beberla.',
    enchanting: 'Mejora un grado un arma, una armadura o una vara, para siempre.',
    identify: 'Te lo dice todo de un objeto.',
    teleportation: 'Te lleva a un lugar lejano del nivel, fuera de la vista.',
    mapping: 'Te muestra la forma de todo el nivel.',
    recharging: 'Devuelve todas sus cargas a las varas que llevas.',
    aggravate: 'Un chillido agudo: todas las criaturas del nivel vienen a por ti.',
    summoning: 'Hace aparecer criaturas a tu alrededor.',
    dagger: 'Un golpe por sorpresa hace cinco veces más daño, y no tres.',
    sword: 'Una buena hoja, y nada más.',
    spear: 'Alcanza a la criatura que tienes delante y a la que está detrás.',
    axe: 'Alcanza de un golpe a todas las criaturas que te rodean.',
    leather: 'Ligera y silenciosa.',
    scale: 'Escamas de hierro superpuestas.',
    banded: 'Pesadas bandas de acero. Hace ruido: las criaturas te notan desde más lejos.',
    firebolt: 'Lanza fuego a la primera criatura en su camino y prende lo que sobrevuela.',
    lightning: 'El rayo atraviesa a todas las criaturas en su camino.',
    slowness: 'La primera criatura en su camino va a la mitad de velocidad durante un rato.',
    key: 'Una llave de latón. Abre la cámara de su nivel.',
    ember: 'Arde, pero no te quema la mano. Llévala arriba, fuera de Cinderdeep.',
};

export const es: typeof en = {
    language: 'Español',

    begin: 'EMPEZAR',
    seed: 'SEMILLA',
    randomSeed: 'al azar',
    music: 'MÚSICA',
    colon: ':',
    on: 'SÍ',
    off: 'NO',
    deepestSoFar: (depth) => `Lo más hondo hasta ahora: nivel ${depth}`,
    quest: 'Sube la Brasa Eterna desde el octavo nivel.',
    titleKeys: 'Flechas o WASD: caminar. QEZC: en diagonal. X: explorar. I: tu mochila.',

    escaped: '¡Has escapado!',
    cameOut: 'Has salido de Cinderdeep con la Brasa Eterna.',
    turnsAndSeed: (turns, seed) => `${turns} turnos  -  semilla ${seed}`,
    escapes: (n) => (n === 1 ? 'Tu primera huida' : `Huidas hasta ahora: ${n}`),
    died: 'Has muerto',
    killedOn: (k, depth, ember) =>
        `${capital(killer(k))} ha acabado contigo en el nivel ${depth}${ember ? ', con la Brasa' : ''}`,
    deepestEver: (depth) => `Lo más hondo: nivel ${depth}`,
    deepestYet: 'Tu mayor profundidad',
    tapOn: 'Toca para seguir',
    pressOn: 'Pulsa Intro para seguir',

    depthOf: (depth) => `Nivel ${depth} de 8`,
    depthShort: (depth) => `Nivel ${depth}/8`,
    places: ['Las salas goteantes', 'La vieja fortaleza', 'El fondo de brasas'],
    wardenSeen: 'Guardián: ¡a la vista!',
    wardenHere: 'Guardián: aquí',
    wardenIn: (turns) => `Guardián en ${turns}`,
    wardenAsh: (turns) => `Guardián: ceniza ${turns}`,
    fists: 'Puños',
    noArmour: 'Sin armadura',
    damage: 'Daño',
    armour: 'Armadura',
    burning: 'En llamas',
    poisoned: 'Veneno',
    effects: {
        haste: 'Rapidez',
        telepathy: 'Telepatía',
        darkness: 'Oscuridad',
        hallucination: 'Visiones',
    },
    tags: {
        ally: 'te ayuda',
        captive: 'grilletes',
        doused: 'apagado',
        sleep: 'duerme',
        wander: 'merodea',
        flee: 'huye',
        hunt: 'te sigue',
    },
    inView: 'A la vista',
    stairsDown: 'Escalera de bajada',
    stairsUp: 'Escalera de subida',
    wayOut: 'La salida',
    turn: (n) => `Turno ${n}`,
    seedIs: (seed) => `Semilla ${seed}`,
    keys: [
        'Flechas: caminar',
        'QEZC: en diagonal',
        'X: explorar',
        '.: escalera',
        'Espacio: esperar',
        'I: mochila',
        'Clic: ir allí',
        'V: mapa del nivel',
    ],
    moreBelow: 'más abajo',
    mapTitle: (depth) => `Nivel ${depth}: el mapa`,
    mapBack: 'V, Esc o un clic: volver',
    mapBackTouch: 'Toca para volver',

    buttons: {
        explore: 'EXPLORAR',
        stairs: 'ESCALERA',
        items: 'OBJETOS',
        map: 'MAPA',
        fire: 'DISPARAR',
        next: 'OTRO',
        cancel: 'CANCELAR',
        rest: 'ESPERA',
    },

    pack: (n, most) => `Mochila ${n}/${most}`,
    enchantWhich: '¿Qué objeto encantas?',
    identifyWhich: '¿Qué objeto identificas?',
    packKeys: 'Letra: elegir  Intro: usar  Tab: lanzar  Esc: cerrar',
    inHand: ' (en mano)',
    worn: ' (puesta)',
    uses: {
        enchant: 'ENCANTAR',
        identify: 'IDENTIFICAR',
        drink: 'BEBER',
        read: 'LEER',
        zap: 'APUNTAR',
        wield: 'EMPUÑAR',
        putAway: 'GUARDAR',
        wear: 'PONERSE',
        takeOff: 'QUITARSE',
        throw: 'LANZAR',
        drop: 'SOLTAR',
        close: 'CERRAR',
        cancel: 'CANCELAR',
    },

    aim: (t) => `Apuntar con ${some(t)}`,
    throwIt: (t) => `Lanzar ${some(t)}`,
    aimKeys: 'Flechas o ratón: apuntar, Tab: otro, Intro: disparar, Esc: cancelar',
    aimTouch: 'Toca un blanco y luego DISPARAR.',
    chooseAim: 'Elige primero adónde apuntar.',
    wallInWay: 'Hay un muro en medio.',

    thing: some,
    gear: (id) => capital(GEAR[id]),
    about: ABOUT,
    untriedPotion: 'Una poción desconocida. Solo bebiéndola sabrás qué hace.',
    unreadScroll: 'Un pergamino desconocido. Solo leyéndolo sabrás qué dice.',
    hitsFor: (lo, hi) => `Daño: ${lo}-${hi}.`,
    hitsForAbout: (lo, hi) =>
        `Daño: unos ${lo}-${hi}, aunque puede ser mejor o peor de lo que parece.`,
    givesArmour: (n) => `Armadura: ${n}.`,
    givesArmourAbout: (n) => `Armadura: unos ${n}, aunque puede ser mejor o peor de lo que parece.`,
    slowsFor: (turns) => `Frena durante ${turns} turnos.`,
    holdsCharges: (most, turns) => `Tiene ${most} cargas y recupera una cada ${turns} turnos.`,

    you: 'Tú, con tu farol.',
    beings: BEINGS,
    being: (b, doing) => `${capital(un(b.id))} ${DOING[doing]}.`,
    orIsIt: '¿O no?',
    freeIt: 'Camina dos veces hacia su casilla para abrir los grilletes, y luchará por ti.',
    itHasYour: (t) => `¡Lleva algo tuyo: ${some(t)}!`,
    aboutBeing: {
        rat: 'Una rata de cueva, flaca y hambrienta.',
        jackal: 'Los chacales cazan en manada, el doble de rápido que tú.',
        kobold: 'Una cosita con escamas y un palo afilado.',
        goblin: 'Un guerrero goblin, rápido con su hoja.',
        archer: 'Guarda las distancias y dispara.',
        ooze: 'Cada golpe lo parte en dos. Lucha con él en un pasillo.',
        cultist: 'Invoca hojas espectrales y se mantiene lejos de ti.',
        blade: 'Una hoja de luz. Se apaga en pocos turnos.',
        monkey: 'Travieso y rápido. Roba lo que puede y huye: mátalo para recuperarlo.',
        ogre: 'Golpea despacio. Cada golpe puede ser el último.',
        warden: 'Carne de brasa en forma de caballero. El fuego no le hace daño; el agua, sí.',
    },
    unseen: 'Aún no has visto qué hay ahí.',
    remembered: '(de memoria)',
    ground: {
        floor: 'El suelo de piedra.',
        wall: 'Un muro de piedra tosca.',
        door: 'Una puerta de madera. Se abre al caminar hacia ella.',
        down: 'Una escalera que baja, más adentro de Cinderdeep.',
        up: 'Una escalera que sube, por donde viniste.',
        exit: 'La salida, a la luz del día. Solo con la Brasa.',
        grass: 'Hierba pálida, crecida sin sol.',
        rubble: 'Escombros del techo.',
        bones: 'Huesos viejos. Alguien llegó hasta aquí.',
        ash: 'Ceniza, donde algo ardió.',
        shallow: 'Agua poco profunda. Apaga el fuego.',
        deep: 'Agua profunda. Puedes nadar, pero algo puede caerse de la mochila.',
        vent: 'Una grieta en el suelo. Sale metano.',
        vaultFloor: 'El suelo de una cámara, puesto con esmero.',
        vaultDoor: 'Una puerta de hierro, cerrada. Su llave está en algún lugar de este nivel.',
        altar: 'Un altar. De los tres de la cámara, solo puedes vaciar uno.',
        cage: 'Una jaula sobre un altar. Devuelve lo que tomaste para levantarla.',
        hearth: 'El fogón. Su fuego arde desde antes de que se cavara el primer nivel.',
        embers: 'Un montón de brasas encendidas. El Guardián se alzará de ellas.',
    },
    flames: '¡Llamas!',
    causticHere: 'Gas cáustico: envenena.',
    methaneHere: 'Metano: explota si se prende.',

    enter: 'Entras en Cinderdeep. Ocho niveles más abajo arde la Brasa Eterna.',
    arrive: (depth) =>
        `Bajas al nivel ${depth}. ${
            [
                'El aire se enfría.',
                'Gotea agua en algún lugar, a oscuras.',
                'Aquí los muros son viejos y tienen marcas de garras.',
                'Unas raíces atraviesan el techo.',
                'La piedra está tibia.',
                'Un resplandor rojo y apagado sale de las grietas.',
                'El calor es feroz. La Brasa está cerca.',
            ][depth - 2]
        }`,
    backOn: (depth) => `Vuelves a estar en el nivel ${depth}.`,
    drawnUp: 'La luz de la Brasa atrae criaturas desde abajo.',
    seeStairs: 'Ves una escalera que baja.',
    daylight: '¡Sales a la luz del día con la Brasa Eterna!',
    notWithout: 'La luz del día, muy arriba. No puedes irte sin la Brasa.',
    grassCatches: 'La hierba prende detrás de ti con el calor de la Brasa.',
    vaultLocked: 'La cámara está cerrada. Su llave está en algún lugar de este nivel.',
    vaultOpens: 'La llave gira, y la puerta de la cámara se abre.',
    fireAhead: '¡Ahí hay fuego! Muévete otra vez para seguir.',
    gasAhead: 'Eso está lleno de gas cáustico. Muévete otra vez para seguir.',
    deepAhead:
        'El agua es profunda: al nadar, algo puede caerse de la mochila. Muévete otra vez para seguir.',

    notBeenThere: 'No has estado ahí.',
    notInView: (id) => `No con ${un(id)} a la vista.`,
    noStairsUpYet: 'Aún no has encontrado la escalera de subida. Pulsa X para explorar.',
    noStairsDownYet: 'Aún no has encontrado la escalera de bajada. Pulsa X para explorar.',
    noStairsDown: 'Desde aquí no baja ninguna escalera.',
    explored: 'Has explorado este nivel.',
    exploredStairs: 'Has explorado este nivel. Pulsa . para ir a la escalera.',
    noWay: 'No ves cómo llegar ahí.',

    youSee: (id, doing) => `Ves ${aUn(id)}${doing === 'hunt' ? '' : ` ${DOING[doing]}`}.`,
    inShackles: (b) =>
        `${El(b)} lleva grilletes. Muévete otra vez para abrirlos, y luchará por ti.`,
    freed: (b) => `Abres los grilletes. Desde ahora, ${el(b)} luchará a tu lado.`,
    wakes: (b) => `¡${El(b)} se despierta!`,
    notices: (b) => `¡${El(b)} te ha visto!`,
    youMiss: (b) => `Fallas el golpe ${contra(b)}.`,
    youHit: (b) => `Golpeas ${al(b)}.`,
    youSurprise: (b) => `¡Golpeas ${al(b)} por sorpresa!`,
    itMisses: (b) => `${El(b)} falla.`,
    itHits: (b) => `${El(b)} te ${STRIKES[b.id]}.`,
    itMissesOther: (b, other) => `${El(b)} falla el golpe ${contra(other)}.`,
    itHitsOther: (b, other) => `${El(b)} ${STRIKES[b.id]} ${al(other)}.`,
    deaths: DEATHS,
    drops: (b, t) => `${El(b)} deja caer ${some(t)}.`,
    steals: (b, t) => `¡${El(b)} te roba ${some(t)}!`,
    goneWith: (b, t) => `Oyes chillar ${al(b)}, a lo lejos. Has perdido ${some(t)}.`,
    splits: (b) => `¡${El(b)} se divide en dos!`,
    callsBlades: (b) => `¡${El(b)} invoca hojas espectrales!`,
    catchesFire: (b) => `¡${El(b)} se prende fuego!`,
    youDie: (k) => `Mueres: ${killer(k)} ha acabado contigo.`,
    missed: 'fallo',
    free: 'libre',

    wardenWakes: '¡El Guardián despierta y viene a por la Brasa!',
    embersStir: 'Las brasas de la sala empiezan a agitarse.',
    wardenFollowed: 'Un rugido de llamas en la escalera: ¡el Guardián te ha seguido!',
    wardenRises: '¡Las brasas se avivan, y el Guardián se alza de nuevo!',
    wardenRisen: 'En algún lugar, un rugido de llamas: el Guardián se ha alzado.',
    wardenComing: 'Muy abajo, un rugido de llamas: el Guardián se ha alzado, y viene.',
    flamesWash: (b) => `Las llamas resbalan sobre ${el(b)}.`,
    fallsToEmbers: (b) => `${El(b)} se deshace en un montón de brasas. Aún brillan.`,
    flamesReturn: (b) => `${El(b)} vuelve a arder.`,
    dousedNow: (b) => `¡${El(b)} sisea cuando el agua apaga sus llamas! Se mueve más lento.`,

    youCatchFire: '¡Te prendes fuego!',
    waterPutsOut: 'El agua apaga las llamas.',
    burningOver: 'Ya no ardes.',
    gasBurns: '¡El gas cáustico te quema los pulmones!',
    lessSick: 'El veneno deja de hacer efecto.',
    methaneExplodes: '¡El metano explota!',
    explosionHeard: 'Oyes una explosión.',
    seeFlames: 'Ves llamas.',
    seeGas: 'Ves una nube de gas cáustico.',
    burnsUp: (t) => `${Some(t)} ${isMany(t) ? 'arden' : 'arde'} hasta hacerse ceniza.`,
    floatsAway: (t) =>
        isMany(t)
            ? `¡${Some(t)} se caen de tu mochila y se van flotando!`
            : `¡${Some(t)} se cae de tu mochila y se va flotando!`,

    packFull: (t) => `Tu mochila está demasiado llena para ${some(t)}.`,
    youHave: (t, letter) => `Ahora tienes ${some(t)} (${letter}).`,
    liftEmber: 'Tomas la Brasa Eterna del fogón. Está tibia, pero no quema.',
    cagesDown: 'Las jaulas caen sobre los otros altares.',
    cagesHow: 'Devuelve el objeto a su altar para levantarlas.',
    cagesLift: 'Devuelves el objeto al altar, y las jaulas se levantan.',
    putAway: (id) => `Guardas tu ${GEAR[id]}.`,
    takeOff: (id) => `Te quitas la ${GEAR[id]}.`,
    wielding: (t) => `Ahora empuñas ${some(t)}.`,
    wearing: (t) => `Ahora llevas ${some(t)}.`,
    malevolent: 'Sientes un aura maligna.',
    knowWell: (t) => `Ya conoces bien tu ${GEAR[t.id]}: es ${some(t)}.`,
    keepEmber: 'No vas a soltar la Brasa.',
    somethingThere: 'Ahí ya hay algo.',
    notForAltar: 'En estos altares solo va lo que salió de esta cámara.',
    youDrop: (t) => `Sueltas ${some(t)}.`,
    itIs: (t) => `${isMany(t) ? 'Son' : 'Es'} ${some(t)}.`,
    itWas: (t) => `${isMany(t) ? 'Eran' : 'Era'} ${some(t)}.`,
    rollUp: 'Vuelves a enrollar el pergamino.',

    muchBetter: 'Te sientes mucho mejor.',
    newLife: 'Una vida nueva te inunda.',
    senseMinds: 'Sientes las mentes de las criaturas a tu alrededor.',
    senseNone: 'No sientes ninguna mente en este nivel.',
    speedUp: 'Sientes que te aceleras.',
    darknessCloses: 'Tu farol vacila, y la oscuridad se cierra.',
    cosmic: '¡Uy, todo se ve tan cósmico!',
    flaskFlame: '¡Al descorchar el frasco, estalla en llamas!',
    flaskGas: '¡Sale gas cáustico del frasco abierto!',
    sinkLittle: 'Te hundes un poco, pero aquí el suelo es demasiado duro.',
    sinkThrough: '¡Te hundes a través del suelo!',
    effectEnds: {
        haste: 'Sientes que te frenas.',
        telepathy: 'Tus sentidos vuelven a cerrarse.',
        darkness: 'Tu farol vuelve a brillar.',
        hallucination: 'El mundo vuelve a verse normal.',
    },
    shattersFlame: '¡El frasco se rompe y estalla en llamas!',
    shattersGas: '¡El frasco se rompe y sale gas cáustico!',
    shatters: (colour) =>
        colour
            ? `El frasco se rompe, y la poción ${COLOURS[colour][0]} se derrama sin efecto.`
            : 'El frasco se rompe, y la poción se derrama sin efecto.',

    allKnown: 'Ya conoces todo lo que llevas.',
    mapForms: 'Una imagen del nivel se forma en tu mente.',
    staffsGlow: 'Tus varas brillan de energía.',
    noStaff: 'Sientes una oleada de energía, pero no tienes ninguna vara.',
    shriek: '¡El pergamino lanza un chillido agudo que resuena por todo el nivel!',
    staffGlows: (id) => `Tu vara de ${STAFFS[id]} brilla, más poderosa.`,
    gearGleams: (id) => `Tu ${GEAR[id]} reluce a oscuras.`,
    blink: 'Parpadeas, y estás en otro lugar.',
    tug: 'Sientes un tirón, pero no pasa nada.',
    callsUp: (id, n) => `¡El pergamino invoca ${n === 1 ? aUn(id) : `${n} ${SEVERAL[id]}`}!`,
    callsNothing: 'El pergamino crepita, pero no viene nada.',

    noCharges: (t) => `Ya no le quedan cargas: ${some(t)}.`,
    fizzles: 'Tu vara chisporrotea: ya no le quedan cargas.',
    boltNothing: 'El disparo no da en nada.',
    fireHits: (b) => `El rayo de fuego alcanza ${al(b)}.`,
    lightningHits: (b) => `El relámpago alcanza ${al(b)}.`,
    slowsDown: (b) => `${El(b)} se mueve más lento.`,
};

function contra(b: Being): string {
    return `contra ${el(b)}`;
}
