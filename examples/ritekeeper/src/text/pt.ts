import { en } from './en';

// As it is written in Brazil
export const pt: typeof en = {
    language: 'Português',

    // The title, the pause and the settings
    play: 'Jogar',
    settings: 'Opções',
    quit: 'Sair',
    paused: 'Em pausa',
    resume: 'Continuar',
    menu: 'Menu',
    sounds: 'Sons',
    music: 'Música',
    shaking: 'Tremor',
    numbers: 'Dano',
    fullScreen: 'Tela cheia',
    keys: 'Teclas',
    back: 'Voltar',
    ways: {
        up: 'Cima',
        left: 'Esq.',
        down: 'Baixo',
        right: 'Dir.',
    },
    askKey: 'Aperte uma tecla, ou Esc para manter a atual.',
    keyTaken: 'Essa tecla já tem outro uso. Aperte outra, ou Esc.',
    alwaysWork: 'As setas e o controle sempre funcionam.',
    leaveTitle: 'Deixar o rito?',
    leaveSays: 'Um rito não é salvo. Se você sair agora, este acaba.',
    stay: 'Ficar',
    leave: 'Sair',

    // The fight
    walkKeys: 'Setas, WASD ou analógico para andar.',
    walkTouch: 'Arraste um dedo para andar.',
    byItself: 'A lanterna balança sozinha.',
    lv: 'NV',
    levelUp: 'Subiu de nível',
    treasure: 'Tesouro',
    stagWakes: 'O Cervo desperta',
    holdsOpen: 'Ele mantém o selo aberto',

    // The end of a run
    won: 'O selo se fechou',
    lost: 'A luz se apagou',
    againWon: 'De novo',
    againLost: 'De novo',
    time: 'Tempo',
    level: 'Nível',
    banished: 'Banidos',
    best: 'Recorde',
    newBest: 'Recorde!',

    // The cards. What a level gives has three short lines on them
    chooseOne: 'Escolha uma melhoria',
    levelIs: (level) => `Nível ${level}`,
    isNew: 'Novo',
    isGolden: 'De ouro',
    rest: 'Descanso',
    heals: (health) => `Cura ${health} de vida`,
    blessing: 'Bênção',
    blesses: (health) => `Todas as armas: 10% mais dano. Cura ${health}`,
    cards: {
        lantern: {
            name: 'Lanterna',
            gives: [
                'Golpeia na sua frente e atrás',
                'O arco é um quinto mais largo',
                'Golpeia bem mais forte',
                'Golpeia tão largo atrás quanto na frente',
                'Mais rápida e mais forte',
            ],
            golden: 'Golpeia ao seu redor, mais longe e mais forte',
        },
        embers: {
            name: 'Brasas',
            gives: [
                'Uma faísca voa até o monstro mais próximo',
                'Mais uma faísca',
                'As faíscas batem mais forte',
                'Atravessam um monstro e acertam o próximo',
                'Mais duas faíscas',
            ],
            golden: 'Oito faíscas que atravessam três monstros',
        },
        wisps: {
            name: 'Fogos-fátuos',
            gives: [
                'Duas luzes giram ao seu redor e queimam monstros',
                'Mais um fogo',
                'Os fogos queimam mais',
                'Giram mais longe e mais rápido',
                'Mais dois fogos',
            ],
            golden: 'Nove fogos que queimam em dobro',
        },
        thorns: {
            name: 'Espinhos',
            gives: [
                'Espinhos brotam até o monstro mais próximo',
                'A linha de espinhos é mais longa',
                'Os espinhos batem bem mais forte',
                'Mais uma linha, para o outro lado',
                'Três linhas em leque até o monstro',
            ],
            golden: 'Espinhos brotam ao seu redor',
        },
        bell: {
            name: 'Sino',
            gives: [
                'Uma onda de som empurra os monstros',
                'A onda vai mais longe',
                'A onda bate duas vezes mais forte',
                'O sino toca com mais frequência',
                'Toca duas vezes seguidas',
            ],
            golden: 'Toca três vezes, bem mais longe e mais forte',
        },
        oil: {
            name: 'Óleo',
            gives: [
                'Um frasco lançado deixa uma poça em chamas',
                'As poças são maiores',
                'As poças queimam mais',
                'Mais um frasco',
                'As poças queimam por muito mais tempo',
            ],
            golden: 'Três frascos, e grandes poças de fogo',
        },
        flint: { name: 'Pederneira', gives: 'Todas as armas causam 15% mais dano' },
        wick: { name: 'Pavio', gives: 'Todas as armas atacam 10% mais vezes' },
        lens: { name: 'Lente', gives: 'Todas as armas alcançam 15% mais longe' },
        boots: { name: 'Botas', gives: 'Você anda 8% mais rápido' },
        heartwood: { name: 'Cerne', gives: 'Mais 20 de vida, e cura 20' },
        lodestone: { name: 'Magnetita', gives: 'Os orbes voam até você de 40% mais longe' },
    },
};
