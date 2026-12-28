// The game's texts in English. The other languages have the same names, and `typeof en` makes sure of
// it. A sentence about a monster or a weapon is given its value, the number on its card.

import type { Danger, Relic } from '../rules';
import { inOrder, type DangerText, type RelicText } from './facts';

const monster = inOrder([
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
]);
const weapon = inOrder([
    'Fork',
    'Cleaver',
    'Cudgel',
    'Sickle',
    'Axe',
    'Spear',
    'Sword',
    'Hammer',
    'Flamberge',
]);

const cards = (n: number): string => (n === 1 ? '1 card' : `${n} cards`);

const relics: Record<Relic, RelicText> = {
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

const dangers: Record<Danger, DangerText> = {
    crypt: ['Restless crypt', 'Spades under 8', 'are 1 stronger', 'Spades under 8 are 1 stronger'],
    sealed: ['Sealed halls', 'Only two rooms', 'can be avoided', 'Only two rooms can be avoided'],
    rust: ['Rusted armory', 'Weapons over 8', 'count as 8', 'Weapons over 8 count as 8'],
    bitter: ['Bitter cellar', 'Potions heal', '1 less', 'Potions heal 1 less'],
    hunger: ['Hungry dark', 'Each room avoided', 'costs 1 health', 'Avoiding costs 1 health'],
};

export const en = {
    language: 'English',

    monster,
    weapon,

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
    fellMost: (value: number, times: number) =>
        `Fell most often to the ${monster(value)}: ${times}`,

    cards,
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
    /** A danger with what it does, in one line. */
    danger: (name: string, line: string) => `${name}: ${line.toLowerCase()}`,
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
    enter: 'Enter',
    rest: 'Rest',
    restLine: (health: number, most: number) => `${health} of ${most}. 1 gold each`,
    buyOut: 'Buy a monster out',
    boughtOut: (value: number) => `The ${monster(value)} is gone`,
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
    swap: (old: number) => `It takes the place of the ${weapon(old).toLowerCase()}`,
    first: 'It takes its number off each wound',
    wasted: 'Wasted',

    won: 'YOU ARE OUT',
    wonLine: 'The whole dungeon is behind you.',
    died: 'YOU FELL',
    diedLine: (value: number) => `The ${monster(value)} was too much for you.`,
    best: (score: number) => `Best so far: ${score}`,
    newBest: 'Your best yet',
    dayAlive: (score: number) => `Out alive, score ${score}`,
    dayFell: (value: number, left: number) => `The ${monster(value)} got me, ${cards(left)} to go`,
    nextDay: (hours: number, minutes: number) =>
        `The next one opens in ${hours ? `${hours} h ` : ''}${minutes} min`,
    /** The first line of a result that is copied. */
    resultOf: (n: number) => `Knavefall, day ${n}`,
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

    relics,
    dangers,

    creditLines: [
        'The rules are based on Scoundrel, a card game by Zach Gage and Kurt Bieg from 2011.',
        'They had no part in making Knavefall, and do not endorse it.',
        'The game, its art and its sound were made for dithr, the pixel-art game engine at dithrkit.com.',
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
