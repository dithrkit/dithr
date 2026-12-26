// Keyboard layouts. One is a table: where each letter is, which finger types it, and which keys each
// sector adds. The picture of the keyboard, the finger hints and the lessons all read it, so another
// layout needs only another table. What is typed comes from the system as text, not from here.

/** The keys that one sector adds. */
export interface Lesson {
    name: string;
    keys: string;
    /** Whether its words have capitals and marks, so that Shift is needed. */
    capitals?: boolean;
}

export interface Layout {
    name: string;
    /** The keys of the upper, the home and the lower row, from the left. */
    rows: readonly [string, string, string];
    /** The finger of each of those keys, a digit each: a place in FINGERS. */
    fingers: readonly [string, string, string];
    /** The two keys with a bump, for the index fingers. */
    bumps: string;
    lessons: readonly Lesson[];
}

export const FINGERS = [
    'Left little finger',
    'Left ring finger',
    'Left middle finger',
    'Left index finger',
    'Right index finger',
    'Right middle finger',
    'Right ring finger',
    'Right little finger',
] as const;

const QWERTY: Layout = {
    name: 'QWERTY',
    rows: ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'],
    fingers: ['0123344567', '0123344567', '0123344567'],
    bumps: 'fj',
    lessons: [
        { name: 'Home row', keys: 'asdfghjkl' },
        { name: 'E and I', keys: 'ei' },
        { name: 'R and U', keys: 'ru' },
        { name: 'T and O', keys: 'to' },
        { name: 'N, W and C', keys: 'nwc' },
        { name: 'M, Y and P', keys: 'myp' },
        { name: 'B, V, X, Q and Z', keys: 'bvxqz' },
        { name: 'Capitals and . , ?', keys: '.,/', capitals: true },
    ],
};

/** The layout that is taught. */
export const layout = QWERTY;

/** All keys that are known in a sector: its own and those of the sectors before it. */
export function knownKeys(sector: number): string {
    return layout.lessons
        .slice(0, sector + 1)
        .map((lesson) => lesson.keys)
        .join('');
}

/** The key that types a character, and whether Shift is held for it. */
export function keyOf(char: string): { key: string; shift: boolean } {
    if (char === '?') return { key: '/', shift: true };
    const key = char.toLowerCase();
    return { key, shift: key !== char };
}

/** The finger for a character, as a place in FINGERS, or -1 for one that is not in the layout. */
export function fingerOf(char: string): number {
    const { key } = keyOf(char);
    for (let row = 0; row < layout.rows.length; row++) {
        const at = layout.rows[row].indexOf(key);
        if (at >= 0) return Number(layout.fingers[row][at]);
    }
    return -1;
}
