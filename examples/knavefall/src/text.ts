// What the game says, in one place.

import { isMonster, isPotion, valueOf } from './cards';
import type { Mark } from './daily';
import type { Danger, Relic } from './rules';

const MONSTERS = [
    'rat',
    'bat',
    'toad',
    'snake',
    'imp',
    'spider',
    'wolf',
    'skeleton',
    'ogre',
    'knave',
    'queen',
    'king',
    'reaper',
];
const WEAPONS = [
    'Fork',
    'Cleaver',
    'Cudgel',
    'Sickle',
    'Axe',
    'Spear',
    'Sword',
    'Hammer',
    'Flamberge',
];
const POTIONS = ['Vial', 'Flask', 'Jug'];

export const monsterOf = (value: number): string => MONSTERS[value - 2];

/** What is on a card. Monsters are in lower case, as they come after "the". */
export function nameOf(card: number): string {
    const value = valueOf(card);
    if (isMonster(card)) return monsterOf(value);
    if (isPotion(card)) return POTIONS[value < 5 ? 0 : value < 8 ? 1 : 2];
    return WEAPONS[value - 2];
}

/** What each relic is called, and what it does in one or two short lines. */
export const RELIC_TEXTS: Record<Relic, readonly [name: string, ...lines: string[]]> = {
    grip: ['Firm grip', 'A weapon also hits a', 'monster equal to its last'],
    salt: ['Pinch of salt', 'The first wound in each', 'room is 1 less'],
    cork: ['Cork', 'A second potion waits for', 'the next room'],
    steel: ['Whetstone', 'Weapons under 5', 'count as 5'],
    gloves: ['Thick gloves', 'Fists take 2 off', 'each wound'],
    crowbar: ['Crowbar', 'You can avoid two rooms', 'in a row'],
    lantern: ['Lantern', 'Shows the next two cards', 'of the deck'],
    candle: ['Last candle', 'A deadly wound leaves you', '1 health, once a floor'],
    purse: ['Deep purse', 'Kills in a row', 'pay double'],
    hearth: ['Hearthstone', '5 more health'],
    butcher: ["Butcher's oil", 'Monsters of 5 or less', 'do not dull a weapon'],
};

/** What each danger is called, what it does in two lines, and the same in one line. */
export const DANGER_TEXTS: Record<Danger, readonly [string, string, string, string]> = {
    crypt: ['Restless crypt', 'Spades under 8', 'are 1 stronger', 'Spades under 8 are 1 stronger'],
    sealed: ['Sealed halls', 'Only two rooms', 'can be avoided', 'Only two rooms can be avoided'],
    rust: ['Rusted armory', 'Weapons over 8', 'count as 8', 'Weapons over 8 count as 8'],
    bitter: ['Bitter cellar', 'Potions heal', '1 less', 'Potions heal 1 less'],
    hunger: ['Hungry dark', 'Each room avoided', 'costs 1 health', 'Avoiding costs 1 health'],
};

/** The rooms of a result that can be sent to a friend: a square each, ten in a line. */
const SQUARES: Record<Mark, string> = {
    avoided: '⬛',
    unhurt: '🟩',
    hurt: '🟨',
    badly: '🟥',
    died: '💀',
};
const LINE = 10;

export function resultToCopy(day: number, end: string, marks: readonly Mark[]): string {
    const lines = [`Knavefall, day ${day}`, end];
    for (let i = 0; i < marks.length; i += LINE) {
        lines.push(
            marks
                .slice(i, i + LINE)
                .map((mark) => SQUARES[mark])
                .join(''),
        );
    }
    return lines.join('\n');
}

export const text = {
    title: 'Knavefall',
    go: 'NEW DUNGEON',
    classic: 'CLASSIC',
    daily: 'DAILY',
    stats: 'STATS',
    descent: 'DESCENT',
    settings: 'SETTINGS',
    howTo: 'HOW TO PLAY',
    howDescent: 'HOW A DESCENT GOES',
    next: 'NEXT',
    credits: 'CREDITS',
    back: 'BACK',
    isOpen: 'Carry on',
    classicNew: 'New each time',
    descentNew: 'Three floors',
    descentOpen: (floor: number) => `Carry on: floor ${floor}`,
    wonOf: (won: number, played: number) => `${won} of ${played} won`,
    day: (n: number) => `Day ${n}`,
    dayOpen: (n: number) => `Day ${n}: carry on`,
    dayWon: (n: number, score: number) => `Day ${n}: won with ${score}`,
    dayLost: (n: number) => `Day ${n}: lost`,

    played: 'Played',
    wonCount: 'Won',
    streakNow: 'Won in a row',
    longest: 'Most in a row',
    bestScore: 'Best score',
    slain: (n: number) => (n === 1 ? '1 monster slain' : `${n} monsters slain`),
    fellMost: (name: string, times: number) => `Fell most often to the ${name}: ${times}`,

    cards: (n: number) => (n === 1 ? '1 card' : `${n} cards`),
    noCards: 'No more',
    toCome: 'To come',
    avoided: 'Come last:',
    more: (n: number) => `and ${n} more`,
    ofHealth: (most: number) => `of ${most}`,

    avoid: 'Avoid',
    undo: 'Undo',
    menu: 'Menu',

    bare: 'Fists',
    bareShort: 'No weapon',
    equip: 'Take it',
    drink: 'Drink',
    pour: 'Pour away',
    deadly: 'DEATH',

    sharp: 'Sharp: hits anything',
    hits: (most: number) => `Hits ${most} or less`,
    dull: 'Too dull to hit',
    floorShort: (n: number) => `Floor ${n}`,
    floor: (n: number, of: number) => `Floor ${n} of ${of}`,
    pays: (gold: number) => `Next kill pays ${gold}`,
    ifLeft: 'If left:',
    steals: '-3 gold',
    grows: '+2',
    bars: 'no avoid',
    reaps: '-2 health',
    barred: 'No way around',
    saved: 'The candle!',
    corked: 'For later',

    gift: 'Before you go',
    giftHint: 'Take one of these along',
    market: 'The market',
    marketHint: 'One relic, one monster',
    free: 'Free',
    yours: 'Yours',
    giveBack: 'Give back',
    putBack: 'put back',
    goDown: 'Go down',
    rest: 'Rest',
    restLine: (health: number, most: number) => `${health} of ${most}. 1 gold each`,
    buyOut: 'Buy a monster out',
    boughtOut: (name: string) => `The ${name} is gone`,
    itsValue: 'its value',
    buyOutTitle: 'WHO SHOULD NOT BE DOWN THERE?',
    doorPays: (gold: number) => `Pays ${gold}`,
    down: ['The way down', 'Monsters go up', 'to the knaves'],

    floorDone: (n: number) => `FLOOR ${n} IS DONE`,
    floorLine: (health: number) => `${health} health goes with you.`,
    goldLine: (gold: number) => `You have ${gold} gold to spend.`,
    doorPaid: (gold: number) => `The door paid ${gold} of it.`,
    toMarket: 'TO THE MARKET',
    descentWon: 'All three floors are behind you.',
    descentScore: (health: number, gold: number) => `${health} health and ${gold} gold`,
    diedOn: (n: number, of: number) => `On floor ${n} of ${of}`,

    kills: (n: number) => (n === 1 ? '1 kill' : `${n} kills`),

    face: (n: number) => (n === 1 ? 'Face 1 more card' : `Face ${n} more cards`),
    faceNew: 'Face 3 cards, or avoid the room',
    faceBarred: 'Face 3 cards. No avoiding twice',
    faceKing: 'Face 3 cards. A king bars the way',
    faceSealed: 'Face 3 cards. No more avoiding',
    faceLast: 'The last room: face them all',
    left: (health: number) => (health > 0 ? `${health} health left` : 'It would kill you'),
    heals: (by: number) => (by > 0 ? `${by} more health` : 'You are at full health'),
    second: 'Only one potion a room works',
    swap: (old: string) => `It takes the place of the ${old.toLowerCase()}`,
    first: 'It takes its number off each wound',
    wasted: 'Wasted',

    won: 'YOU ARE OUT',
    wonLine: 'The whole dungeon is behind you.',
    died: 'YOU FELL',
    diedLine: (name: string) => `The ${name} was too much for you.`,
    best: 'Best so far',
    newBest: 'Your best yet',
    dayAlive: (score: number) => `Out alive, score ${score}`,
    dayFell: (name: string, cards: number) => `The ${name} got me, ${text.cards(cards)} to go`,
    nextDay: (hours: number, minutes: number) =>
        `The next one opens in ${hours ? `${hours} h ` : ''}${minutes} min`,
    copy: 'COPY RESULT',
    copied: 'COPIED',
    streak: (n: number) => `${n} won in a row`,
    again: 'AGAIN',
    toTitle: 'TITLE',

    paused: 'PAUSED',
    goBack: 'KEEP PLAYING',
    giveUp: 'GIVE UP',
    giveUpAsk: 'Give up the open dungeon? It counts as lost.',
    no: 'NO',
    sound: 'SOUND',
    music: 'MUSIC',
    shake: 'SHAKE',
    on: 'ON',
    off: 'OFF',

    creditLines: [
        'The rules are based on Scoundrel, a card game by Zach Gage and Kurt Bieg from 2011.',
        'They had no part in making Knavefall, and do not endorse it.',
        'The game, its art and its sound were made for dithr, the fantasy console at dithrkit.com.',
    ],

    descentRules: [
        'Three dungeons, one below the other. The monsters go up to the knaves on the first floor, the kings on the second and the reapers on the third.',
        'Your health goes down with you, but not your weapon.',
        'Kills on one weapon pay gold: nothing for the first, 1 for the second, 2 for the third and so on.',
        'In the market you can rest, buy a relic, and pay to keep a monster out. Then choose a door. Each has a danger, and pays once you are through.',
        'The court does not like to be left for the next room. Knaves steal 3 gold, queens grow 2 stronger, kings let you avoid no room, and reapers cost 2 health.',
    ],

    rules: [
        'Each room has four cards. Face three of them, in the order you like. The fourth stays for the next room.',
        'Black cards are monsters. Their number is the wound they give you.',
        'Blue cards are weapons. A weapon takes its number off each wound, but after a kill it only hits monsters weaker than that one.',
        'Red cards are potions. They heal, but only one works in each room.',
        'You can avoid a room, which puts its cards under the deck. You can never avoid two in a row.',
        'Get through the whole deck alive, and the health you have left is your score.',
    ],
};
