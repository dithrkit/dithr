// What the game says, in one place.

import { isMonster, isPotion, valueOf } from './cards';
import type { Mark } from './daily';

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
    settings: 'SETTINGS',
    howTo: 'HOW TO PLAY',
    credits: 'CREDITS',
    back: 'BACK',
    isOpen: 'Carry on',
    classicNew: 'A new deck each time',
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
    kills: (n: number) => (n === 1 ? '1 kill' : `${n} kills`),

    face: (n: number) => (n === 1 ? 'Face 1 more card' : `Face ${n} more cards`),
    faceNew: 'Face 3 cards, or avoid the room',
    faceBarred: 'Face 3 cards. No avoiding twice',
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

    rules: [
        'Each room has four cards. Face three of them, in the order you like. The fourth stays for the next room.',
        'Black cards are monsters. Their number is the wound they give you.',
        'Blue cards are weapons. A weapon takes its number off each wound, but after a kill it only hits monsters weaker than that one.',
        'Red cards are potions. They heal, but only one works in each room.',
        'You can avoid a room, which puts its cards under the deck. You can never avoid two in a row.',
        'Get through the whole deck alive, and the health you have left is your score.',
    ],
};
