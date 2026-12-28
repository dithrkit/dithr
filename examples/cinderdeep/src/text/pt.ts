// The texts in Brazilian Portuguese. The player is never given a gender.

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
    rat: 'rato',
    jackal: 'chacal',
    kobold: 'kobold',
    goblin: 'goblin',
    archer: 'arqueiro goblin',
    ooze: 'gosma das cavernas',
    cultist: 'cultista',
    blade: 'lâmina espectral',
    monkey: 'macaco',
    ogre: 'ogro',
    warden: 'Guardião',
};
const FEMININE = ['ooze', 'blade'];

const SEVERAL: Record<SpeciesId, string> = {
    rat: 'ratos',
    jackal: 'chacais',
    kobold: 'kobolds',
    goblin: 'goblins',
    archer: 'arqueiros goblins',
    ooze: 'gosmas das cavernas',
    cultist: 'cultistas',
    blade: 'lâminas espectrais',
    monkey: 'macacos',
    ogre: 'ogros',
    warden: 'Guardiões',
};

/** What each does with a blow: it takes its object without a preposition. */
const STRIKES: Record<SpeciesId, string> = {
    rat: 'morde',
    jackal: 'morde',
    kobold: 'espeta',
    goblin: 'retalha',
    archer: 'flecha',
    ooze: 'sufoca',
    cultist: 'golpeia',
    blade: 'corta',
    monkey: 'agarra',
    ogre: 'esmaga',
    warden: 'queima',
};

const DOING: Record<Doing, string> = {
    ally: 'ao seu lado',
    captive: 'em grilhões',
    doused: 'apagado e lento',
    sleep: 'que dorme',
    wander: 'que vagueia',
    flee: 'que foge',
    hunt: 'que persegue você',
};

function o(b: Being): string {
    const isF = FEMININE.includes(b.id);
    if (b.ally) return `${isF ? 'sua' : 'seu'} ${BEINGS[b.id]}`;
    return `${isF ? 'a' : 'o'} ${BEINGS[b.id]}`;
}
const O = (b: Being): string => capital(o(b));
function um(id: SpeciesId): string {
    if (id === 'warden') return 'o Guardião';
    return `${FEMININE.includes(id) ? 'uma' : 'um'} ${BEINGS[id]}`;
}

const DEATHS: Record<Death, (b: Being) => string> = {
    hit: (b) => `Você mata ${o(b)}.`,
    asleep: (b) => `Você mata ${o(b)} durante o sono.`,
    unaware: (b) => `Você mata ${o(b)} de surpresa.`,
    other: (b) => `${O(b)} morre.`,
    fire: (b) => `${O(b)} morre nas chamas.`,
    poison: (b) => `${O(b)} morre por causa do veneno.`,
    blast: (b) => `${O(b)} vai pelos ares.`,
};

function killer(k: Killer): string {
    if (k === 'explosion') return 'uma explosão';
    if (k === 'fire') return 'o fogo';
    if (k === 'gas') return 'o gás cáustico';
    return um(k);
}

// ---------------------------------------------------------------------
// Things
// ---------------------------------------------------------------------

const POTIONS: Record<PotionId, string> = {
    healing: 'cura',
    life: 'vida',
    telepathy: 'telepatia',
    haste: 'rapidez',
    descent: 'descida',
    darkness: 'escuridão',
    hallucination: 'alucinação',
    incineration: 'incineração',
    caustic: 'gás cáustico',
};

/** With a potion, and with several. */
const COLOURS: Record<ColourId, [string, string]> = {
    pink: ['rosa', 'rosa'],
    crimson: ['carmesim', 'carmesins'],
    turquoise: ['turquesa', 'turquesa'],
    amber: ['âmbar', 'âmbar'],
    violet: ['violeta', 'violeta'],
    murky: ['turva', 'turvas'],
    emerald: ['esmeralda', 'esmeralda'],
    azure: ['celeste', 'celestes'],
    golden: ['dourada', 'douradas'],
};

const SCROLLS: Record<ScrollId, string> = {
    enchanting: 'encantamento',
    identify: 'identificação',
    teleportation: 'teletransporte',
    mapping: 'cartografia',
    recharging: 'recarga',
    aggravate: 'alarme',
    summoning: 'invocação',
};

/** All of them are feminine but the axe. */
const GEAR: Record<GearId, string> = {
    dagger: 'adaga',
    sword: 'espada',
    spear: 'lança',
    axe: 'machado',
    leather: 'armadura de couro',
    scale: 'cota de escamas',
    banded: 'armadura de faixas',
};
const yours = (id: GearId): string => `${id === 'axe' ? 'seu' : 'sua'} ${GEAR[id]}`;

const STAFFS: Record<StaffId, string> = {
    firebolt: 'fogo',
    lightning: 'raios',
    slowness: 'lentidão',
};

/** "uma poção rosa", "3 poções de cura", "uma espada +1". */
function some(t: Thing): string {
    switch (t.sort) {
        case 'potion': {
            const many = isMany(t);
            const noun = many ? `${t.count} poções` : 'uma poção';
            return `${noun} ${t.colour ? COLOURS[t.colour][many ? 1 : 0] : `de ${POTIONS[t.id]}`}`;
        }
        case 'scroll': {
            const many = isMany(t);
            const noun = many ? `${t.count} pergaminhos` : 'um pergaminho';
            if (!t.title) return `${noun} de ${SCROLLS[t.id]}`;
            return `${noun} ${many ? 'intitulados' : 'intitulado'} “${t.title}”`;
        }
        case 'gear':
            return `${t.id === 'axe' ? 'um' : 'uma'} ${GEAR[t.id]}${t.bonus ? `\u00a0${t.bonus}` : ''}`;
        case 'staff':
            return `um cajado de ${STAFFS[t.id]} [${t.charges}]`;
        case 'key':
            return `uma chave do cofre (nível ${t.floor})`;
        case 'ember':
            return 'a Brasa Eterna';
    }
}
const Some = (t: Thing): string => capital(some(t));

const ABOUT: Record<ItemId, string> = {
    healing: 'Cura todas as feridas e clareia a mente.',
    life: 'Cura todas as feridas e soma 10 à sua saúde para sempre.',
    telepathy: 'Por um tempo, você sente todas as criaturas do nível, mesmo através das paredes.',
    haste: 'Por um tempo, você anda e golpeia duas vezes mais rápido.',
    descent: 'Você afunda no chão até o nível de baixo.',
    darkness: 'Sua lanterna enfraquece: você vê menos, mas é mais difícil notar você.',
    hallucination: 'Por um tempo, você confunde uma criatura com outra.',
    incineration: 'Explode em chamas quando o frasco é aberto. Melhor lançar do que beber.',
    caustic: 'Uma nube de veneno sai do frasco quebrado. Melhor lançar do que beber.',
    enchanting: 'Melhora em um grau uma arma, armadura ou cajado, para sempre.',
    identify: 'Conta tudo sobre um item.',
    teleportation: 'Leva você para um lugar distante do nível, fora de vista.',
    mapping: 'Mostra a forma do nível inteiro.',
    recharging: 'Devolve todas as cargas aos cajados que você leva.',
    aggravate: 'Um grito agudo: todas as criaturas do nível vêm atrás de você.',
    summoning: 'Faz surgir criaturas ao seu redor.',
    dagger: 'Um golpe de surpresa causa cinco vezes mais dano, e não três.',
    sword: 'Uma boa lâmina, e nada mais.',
    spear: 'Atinge a criatura à sua frente e a que está atrás dela.',
    axe: 'Atinge de uma vez todas as criaturas ao seu lado.',
    leather: 'Leve e silenciosa.',
    scale: 'Escamas de ferro sobrepostas.',
    banded: 'Faixas pesadas de aço. Faz barulho: as criaturas notam você de mais longe.',
    firebolt: 'Lança fogo na primeira criatura do caminho e incendeia o que sobrevoa.',
    lightning: 'O raio atravessa todas as criaturas no caminho.',
    slowness: 'A primeira criatura no caminho anda com metade da velocidade por um tempo.',
    key: 'Uma chave de latão. Abre o cofre do seu nível.',
    ember: 'Ela arde, mas não queima a sua mão. Leve-a para cima, para fora de Cinderdeep.',
};

export const pt: typeof en = {
    language: 'Português',

    begin: 'COMEÇAR',
    seed: 'SEMENTE',
    randomSeed: 'ao acaso',
    music: 'MÚSICA',
    colon: ':',
    on: 'SIM',
    off: 'NÃO',
    deepestSoFar: (depth) => `Mais fundo até agora: nível ${depth}`,
    quest: 'Traga a Brasa Eterna do oitavo nível para cima.',
    titleKeys: 'Setas ou WASD: andar. QEZC: na diagonal. X: explorar. I: sua mochila.',

    escaped: 'Você escapou!',
    cameOut: 'Você saiu de Cinderdeep com a Brasa Eterna.',
    turnsAndSeed: (turns, seed) => `${turns} turnos  -  semente ${seed}`,
    escapes: (n) => (n === 1 ? 'Sua primeira fuga' : `Fugas até agora: ${n}`),
    died: 'Você morreu',
    killedOn: (k, depth, ember) =>
        `${capital(killer(k))} acabou com você no nível ${depth}${ember ? ', com a Brasa' : ''}`,
    deepestEver: (depth) => `Mais fundo: nível ${depth}`,
    deepestYet: 'Seu recorde de profundidade',
    tapOn: 'Toque para continuar',
    pressOn: 'Aperte Enter para continuar',

    depthOf: (depth) => `Nível ${depth} de 8`,
    depthShort: (depth) => `Nível ${depth}/8`,
    places: ['Os salões gotejantes', 'A velha fortaleza', 'O fundo das brasas'],
    wardenSeen: 'Guardião: à vista!',
    wardenHere: 'Guardião: aqui',
    wardenIn: (turns) => `Guardião em ${turns}`,
    wardenAsh: (turns) => `Guardião: cinzas ${turns}`,
    fists: 'Punhos',
    noArmour: 'Sem armadura',
    damage: 'Dano',
    armour: 'Armadura',
    burning: 'Em chamas',
    poisoned: 'Veneno',
    effects: {
        haste: 'Rapidez',
        telepathy: 'Telepatia',
        darkness: 'Escuridão',
        hallucination: 'Visões',
    },
    tags: {
        ally: 'ajuda',
        captive: 'em grilhões',
        doused: 'apagado',
        sleep: 'dorme',
        wander: 'vagueia',
        flee: 'foge',
        hunt: 'persegue',
    },
    inView: 'À vista',
    stairsDown: 'Escada para baixo',
    stairsUp: 'Escada para cima',
    wayOut: 'A saída',
    turn: (n) => `Turno ${n}`,
    seedIs: (seed) => `Semente ${seed}`,
    keys: [
        'Setas: andar',
        'QEZC: na diagonal',
        'X: explorar',
        '.: escada',
        'Espaço: esperar',
        'I: mochila',
        'Clique: ir até lá',
        'V: mapa do nível',
    ],
    moreBelow: 'mais abaixo',
    mapTitle: (depth) => `Nível ${depth}: o mapa`,
    mapBack: 'V, Esc ou clique: voltar',
    mapBackTouch: 'Toque para voltar',

    buttons: {
        explore: 'EXPLORAR',
        stairs: 'ESCADA',
        items: 'ITENS',
        map: 'MAPA',
        fire: 'ATIRAR',
        next: 'OUTRO',
        cancel: 'CANCELAR',
        rest: 'ESPERA',
    },

    pack: (n, most) => `Mochila ${n}/${most}`,
    enchantWhich: 'Encantar qual item?',
    identifyWhich: 'Identificar qual item?',
    packKeys: 'Letra: escolher  Enter: usar  Tab: lançar  Esc: fechar',
    inHand: ' (na mão)',
    worn: ' (no corpo)',
    uses: {
        enchant: 'ENCANTAR',
        identify: 'IDENTIFICAR',
        drink: 'BEBER',
        read: 'LER',
        zap: 'MIRAR',
        wield: 'EMPUNHAR',
        putAway: 'GUARDAR',
        wear: 'VESTIR',
        takeOff: 'TIRAR',
        throw: 'LANÇAR',
        drop: 'LARGAR',
        close: 'FECHAR',
        cancel: 'CANCELAR',
    },

    aim: (t) => `Mirar com ${some(t)}`,
    throwIt: (t) => `Lançar ${some(t)}`,
    aimKeys: 'Setas ou mouse: mirar, Tab: outro, Enter: atirar, Esc: cancelar',
    aimTouch: 'Toque em um alvo e depois em ATIRAR.',
    chooseAim: 'Escolha primeiro onde mirar.',
    wallInWay: 'Há uma parede no caminho.',

    thing: some,
    gear: (id) => capital(GEAR[id]),
    about: ABOUT,
    untriedPotion: 'Uma poção desconhecida. Só bebendo para saber o que ela faz.',
    unreadScroll: 'Um pergaminho desconhecido. Só lendo para saber o que ele diz.',
    hitsFor: (lo, hi) => `Dano: ${lo}-${hi}.`,
    hitsForAbout: (lo, hi) =>
        `Dano: cerca de ${lo}-${hi}, mas pode ser melhor ou pior do que parece.`,
    givesArmour: (n) => `Armadura: ${n}.`,
    givesArmourAbout: (n) => `Armadura: cerca de ${n}, mas pode ser melhor ou pior do que parece.`,
    slowsFor: (turns) => `Deixa lento por ${turns} turnos.`,
    holdsCharges: (most, turns) => `Tem ${most} cargas e recupera uma a cada ${turns} turnos.`,

    you: 'Você, com sua lanterna.',
    beings: BEINGS,
    being: (b, doing) => `${capital(um(b.id))} ${DOING[doing]}.`,
    orIsIt: 'Ou será que não?',
    freeIt: 'Ande duas vezes até a casa para abrir os grilhões e ter ajuda na luta.',
    itHasYour: (t) => `Levou algo seu: ${some(t)}!`,
    aboutBeing: {
        rat: 'Um rato de caverna, magro e faminto.',
        jackal: 'Os chacais caçam em bando, duas vezes mais rápido que você.',
        kobold: 'Uma coisinha com escamas e um pau afiado.',
        goblin: 'Um guerreiro goblin, rápido com a lâmina.',
        archer: 'Ele mantém distância e atira.',
        ooze: 'Cada golpe a divide em duas. Lute com ela em um corredor.',
        cultist: 'Ele invoca lâminas espectrais e fica longe de você.',
        blade: 'Uma lâmina de luz. Some em poucos turnos.',
        monkey: 'Travesso e rápido. Rouba o que pode e foge: mate-o para recuperar.',
        ogre: 'Ele golpeia devagar. Cada golpe pode ser o último.',
        warden: 'Carne de brasa em forma de cavaleiro. O fogo não o fere; a água, sim.',
    },
    unseen: 'Você ainda não viu o que há ali.',
    remembered: '(de memória)',
    ground: {
        floor: 'O chão de pedra.',
        wall: 'Uma parede de pedra bruta.',
        door: 'Uma porta de madeira. Ela se abre quando você anda até ela.',
        down: 'Uma escada para baixo, mais fundo em Cinderdeep.',
        up: 'Uma escada para cima, por onde você veio.',
        exit: 'A saída, para a luz do dia. Só com a Brasa.',
        grass: 'Capim pálido, crescido sem sol.',
        rubble: 'Entulho do teto.',
        bones: 'Ossos velhos. Alguém chegou até aqui.',
        ash: 'Cinzas, onde algo queimou.',
        shallow: 'Água rasa. Ela apaga o fogo.',
        deep: 'Água funda. Dá para nadar, mas algo pode escorregar da mochila.',
        vent: 'Uma fenda no chão. Sai metano dela.',
        vaultFloor: 'O chão de um cofre, assentado com cuidado.',
        vaultDoor: 'Uma porta de ferro, trancada. A chave está em algum lugar deste nível.',
        altar: 'Um altar. Dos três do cofre, você só pode esvaziar um.',
        cage: 'Uma jaula sobre um altar. Devolva o que pegou para erguê-la.',
        hearth: 'A lareira. O fogo dela arde desde antes de cavarem o primeiro nível.',
        embers: 'Um monte de brasas acesas. O Guardião vai se erguer delas.',
    },
    flames: 'Chamas!',
    causticHere: 'Gás cáustico: envenena.',
    methaneHere: 'Metano: explode em contato com fogo.',

    enter: 'Você entra em Cinderdeep. Oito níveis abaixo arde a Brasa Eterna.',
    arrive: (depth) =>
        `Você desce ao nível ${depth}. ${
            [
                'O ar fica mais frio.',
                'Água goteja em algum lugar no escuro.',
                'Aqui as paredes são velhas e têm marcas de garras.',
                'Raízes atravessam o teto.',
                'A pedra está morna.',
                'Um brilho vermelho e fraco sai das fendas.',
                'O calor é feroz. A Brasa está perto.',
            ][depth - 2]
        }`,
    backOn: (depth) => `Você está de volta ao nível ${depth}.`,
    drawnUp: 'A luz da Brasa atrai criaturas lá de baixo.',
    seeStairs: 'Você vê uma escada para baixo.',
    daylight: 'Você sai para a luz do dia, com a Brasa Eterna!',
    notWithout: 'A luz do dia, lá no alto. Você não pode sair sem a Brasa.',
    grassCatches: 'O capim pega fogo atrás de você, com o calor da Brasa.',
    vaultLocked: 'O cofre está trancado. A chave está em algum lugar deste nível.',
    vaultOpens: 'A chave gira, e a porta do cofre se abre.',
    fireAhead: 'Ali tem fogo! Ande de novo até lá para seguir.',
    gasAhead: 'Ali está cheio de gás cáustico. Ande de novo até lá para seguir.',
    deepAhead:
        'A água é funda: ao nadar, algo pode escorregar da mochila. Ande de novo até lá para seguir.',

    notBeenThere: 'Você ainda não esteve ali.',
    notInView: (id) => `Não com ${um(id)} à vista.`,
    noStairsUpYet: 'Você ainda não achou a escada para cima. Aperte X para explorar.',
    noStairsDownYet: 'Você ainda não achou a escada para baixo. Aperte X para explorar.',
    noStairsDown: 'Nenhuma escada desce daqui.',
    explored: 'Você explorou este nível.',
    exploredStairs: 'Você explorou este nível. Aperte . para ir até a escada.',
    noWay: 'Você não vê um caminho até lá.',

    youSee: (id, doing) => `Você vê ${um(id)}${doing === 'hunt' ? '' : ` ${DOING[doing]}`}.`,
    inShackles: (b) =>
        `${O(b)} está em grilhões. Ande de novo até lá para abri-los e ter ajuda na luta.`,
    freed: (b) => `Você abre os grilhões. A partir de agora, ${o(b)} luta ao seu lado.`,
    wakes: (b) => `${O(b)} acorda!`,
    notices: (b) => `${O(b)} nota você!`,
    youMiss: (b) => `Você erra ${o(b)}.`,
    youHit: (b) => `Você acerta ${o(b)}.`,
    youSurprise: (b) => `Você golpeia ${o(b)} de surpresa!`,
    itMisses: (b) => `${O(b)} erra você.`,
    itHits: (b) => `${O(b)} ${STRIKES[b.id]} você.`,
    itMissesOther: (b, other) => `${O(b)} erra ${o(other)}.`,
    itHitsOther: (b, other) => `${O(b)} ${STRIKES[b.id]} ${o(other)}.`,
    deaths: DEATHS,
    drops: (b, t) => `${O(b)} deixa cair ${some(t)}.`,
    steals: (b, t) => `${O(b)} rouba ${some(t)}!`,
    goneWith: (b, t) => `Você ouve ${o(b)} guinchar, ao longe. Perda: ${some(t)}.`,
    splits: (b) => `${O(b)} se divide em ${FEMININE.includes(b.id) ? 'duas' : 'dois'}!`,
    callsBlades: (b) => `${O(b)} invoca lâminas espectrais!`,
    catchesFire: (b) => `${O(b)} pega fogo!`,
    youDie: (k) => `Você morre: ${killer(k)} acabou com você.`,
    missed: 'errou',
    free: 'livre',

    wardenWakes: 'O Guardião acorda e vem buscar a Brasa!',
    embersStir: 'As brasas do salão começam a se mexer.',
    wardenFollowed: 'Um rugido de chamas na escada: o Guardião seguiu você!',
    wardenRises: 'As brasas se inflamam, e o Guardião se ergue de novo!',
    wardenRisen: 'Em algum lugar, um rugido de chamas: o Guardião se ergueu.',
    wardenComing: 'Lá embaixo, um rugido de chamas: o Guardião se ergueu, e está vindo.',
    flamesWash: (b) => `As chamas passam sobre ${o(b)} sem ferir.`,
    fallsToEmbers: (b) => `${O(b)} desaba em um monte de brasas. Elas ainda brilham.`,
    flamesReturn: (b) => `${O(b)} volta a arder.`,
    dousedNow: (b) => `${O(b)} chia quando a água apaga suas chamas! Agora anda mais devagar.`,

    youCatchFire: 'Você pega fogo!',
    waterPutsOut: 'A água apaga as chamas.',
    burningOver: 'Você não está mais em chamas.',
    gasBurns: 'O gás cáustico queima seus pulmões!',
    lessSick: 'O veneno perde o efeito.',
    methaneExplodes: 'O metano explode!',
    explosionHeard: 'Você ouve uma explosão.',
    seeFlames: 'Você vê chamas.',
    seeGas: 'Você vê uma nuvem de gás cáustico.',
    burnsUp: (t) => `${Some(t)} ${isMany(t) ? 'viram' : 'vira'} cinzas.`,
    floatsAway: (t) =>
        isMany(t)
            ? `${Some(t)} escorregam da sua mochila e saem boiando!`
            : `${Some(t)} escorrega da sua mochila e sai boiando!`,

    packFull: (t) => `Sua mochila está cheia demais para ${some(t)}.`,
    youHave: (t, letter) => `Agora você tem ${some(t)} (${letter}).`,
    liftEmber: 'Você tira a Brasa Eterna da lareira. Ela está quente, mas não queima.',
    cagesDown: 'As jaulas caem sobre os outros altares.',
    cagesHow: 'Devolva o item ao altar para erguê-las de novo.',
    cagesLift: 'Você devolve o item ao altar, e as jaulas se erguem.',
    putAway: (id) => `Você guarda ${yours(id)}.`,
    takeOff: (id) => `Você tira ${yours(id)}.`,
    wielding: (t) => `Agora você empunha ${some(t)}.`,
    wearing: (t) => `Agora você veste ${some(t)}.`,
    malevolent: 'Você sente uma aura maligna.',
    knowWell: (t) => `Agora você conhece bem ${yours(t.id)}: é ${some(t)}.`,
    keepEmber: 'Você não vai largar a Brasa.',
    somethingThere: 'Já tem alguma coisa aí.',
    notForAltar: 'Nestes altares só vai o que saiu deste cofre.',
    youDrop: (t) => `Você larga ${some(t)}.`,
    itIs: (t) => `${isMany(t) ? 'São' : 'É'} ${some(t)}.`,
    itWas: (t) => `${isMany(t) ? 'Eram' : 'Era'} ${some(t)}.`,
    rollUp: 'Você enrola o pergaminho de novo.',

    muchBetter: 'Você se sente muito melhor.',
    newLife: 'Uma vida nova corre por você.',
    senseMinds: 'Você sente a mente das criaturas ao redor.',
    senseNone: 'Você não sente nenhuma mente neste nível.',
    speedUp: 'Você sente que está mais rápido.',
    darknessCloses: 'Sua lanterna vacila, e a escuridão se fecha.',
    cosmic: 'Uau, tudo parece tão cósmico!',
    flaskFlame: 'Você destampa o frasco, e ele explode em chamas!',
    flaskGas: 'Gás cáustico sai do frasco aberto!',
    sinkLittle: 'Você afunda um pouco, mas aqui o chão é duro demais.',
    sinkThrough: 'Você afunda através do chão!',
    effectEnds: {
        haste: 'Você sente a rapidez passar.',
        telepathy: 'Seus sentidos se fecham de novo.',
        darkness: 'Sua lanterna volta a brilhar.',
        hallucination: 'O mundo volta a parecer normal.',
    },
    shattersFlame: 'O frasco se quebra e explode em chamas!',
    shattersGas: 'O frasco se quebra, e sai gás cáustico!',
    shatters: (colour) =>
        colour
            ? `O frasco se quebra, e a poção ${COLOURS[colour][0]} se espalha sem efeito.`
            : 'O frasco se quebra, e a poção se espalha sem efeito.',

    allKnown: 'Você já conhece tudo o que leva.',
    mapForms: 'Uma imagem do nível se forma na sua mente.',
    staffsGlow: 'Seus cajados brilham de energia.',
    noStaff: 'Você sente uma onda de energia, mas não tem nenhum cajado.',
    shriek: 'O pergaminho solta um grito agudo que ecoa pelo nível inteiro!',
    staffGlows: (id) => `Seu cajado de ${STAFFS[id]} brilha, mais forte.`,
    gearGleams: (id) => `${capital(yours(id))} reluz no escuro.`,
    blink: 'Você pisca, e está em outro lugar.',
    tug: 'Você sente um puxão, mas nada acontece.',
    callsUp: (id, n) => `O pergaminho invoca ${n === 1 ? um(id) : `${n} ${SEVERAL[id]}`}!`,
    callsNothing: 'O pergaminho estala, mas nada vem.',

    noCharges: (t) => `Sem cargas: ${some(t)}.`,
    fizzles: 'Seu cajado só faísca: não tem mais cargas.',
    boltNothing: 'O disparo não acerta nada.',
    fireHits: (b) => `O raio de fogo acerta ${o(b)}.`,
    lightningHits: (b) => `O relâmpago acerta ${o(b)}.`,
    slowsDown: (b) => `${O(b)} fica mais devagar.`,
};
