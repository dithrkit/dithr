// How well the player knows each key, over all flights. The waves bring the weak ones more often, the
// panel stops showing those that are learned, and the log draws them all.

import { layout } from './layout';
import { loadGroups, saveGroups, short } from './save';

interface Skill {
    tries: number;
    /** The part of the tries that were right, 0 to 1, and seconds it takes. Late tries count more. */
    right: number;
    time: number;
}

/** What a key is to the player. */
export type Strength = 'new' | 'weak' | 'fair' | 'learned';

/** With fewer tries than this nothing can be said of a key. */
const NEW_UNTIL = 8;
/** A key is learned after so many tries, with so many of them right, and no slower than this. */
const LEARNED_TRIES = 40;
const LEARNED_RIGHT = 0.94;
const LEARNED_TIME = 1;
/** And it takes at most this much of the time that the player's keys take on average. */
const LEARNED_SLOWER = 1.25;
const WEAK_RIGHT = 0.88;
const WEAK_SLOWER = 1.6;
/** How much the last try counts. */
const LAST_COUNTS = 0.05;

/** The skills are of one layout: another one starts fresh. */
const NAME = `keys-${layout.name}`;
const skills = new Map<string, Skill>();

export function loadSkills(): void {
    skills.clear();
    for (const [code, tries, right, time] of loadGroups(NAME, 4)) {
        skills.set(String.fromCharCode(code), { tries, right, time });
    }
}

export function saveSkills(): void {
    const all = [...skills].map(([char, { tries, right, time }]) => {
        return [char.charCodeAt(0), tries, short(right), short(time)];
    });
    saveGroups(NAME, all);
}

export function eraseSkills(): void {
    skills.clear();
    saveSkills();
}

/** Count a try at a key. `took` is the seconds it took, if they say something about the key. */
export function learn(char: string, isRight: boolean, took?: number): void {
    const skill = skills.get(char) ?? { tries: 0, right: 0, time: 0 };
    skills.set(char, skill);
    skill.tries++;
    const weight = math.max(1 / skill.tries, LAST_COUNTS);
    skill.right = math.lerp(skill.right, isRight ? 1 : 0, weight);
    if (took === undefined) return;
    skill.time = skill.time > 0 ? math.lerp(skill.time, took, weight) : took;
}

/** Seconds that a key takes on average. */
function usualTime(): number {
    const times = [...skills.values()].map((skill) => skill.time).filter((time) => time > 0);
    return times.length > 0 ? times.reduce((sum, time) => sum + time, 0) / times.length : 1;
}

export function strengthOf(char: string): Strength {
    const skill = skills.get(char);
    if (!skill || skill.tries < NEW_UNTIL) return 'new';
    const slower = skill.time / usualTime();
    if (skill.right < WEAK_RIGHT || slower > WEAK_SLOWER) return 'weak';
    const isLearned =
        skill.tries >= LEARNED_TRIES &&
        skill.right >= LEARNED_RIGHT &&
        slower <= LEARNED_SLOWER &&
        skill.time <= LEARNED_TIME;
    return isLearned ? 'learned' : 'fair';
}

/** How much a key needs practice. A new one does too, though less than one that goes wrong. */
function weakness(char: string, usual: number): number {
    const skill = skills.get(char);
    if (!skill) return 0.6;
    const isNew = math.max(1 - skill.tries / NEW_UNTIL, 0) * 0.6;
    return isNew + (1 - skill.right) * 3 + math.max(skill.time / usual - 1, 0);
}

/** Those of some keys that need practice most, the weakest first. */
export function weakKeys(keys: string, count: number): string[] {
    const usual = usualTime();
    return [...keys]
        .map((char) => ({ char, need: weakness(char, usual) }))
        .filter(({ need }) => need > 0.1)
        .sort((a, b) => b.need - a.need)
        .slice(0, count)
        .map(({ char }) => char);
}
