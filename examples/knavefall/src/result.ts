// The result of a daily dungeon, as it is copied to be sent to a friend.

import type { Mark } from './daily';

/** The rooms of a result: a square each, ten in a line. */
const SQUARES: Record<Mark, string> = {
    avoided: '⬛',
    unhurt: '🟩',
    hurt: '🟨',
    badly: '🟥',
    died: '💀',
};
const LINE = 10;

/** `title` names the game and the day, and `end` tells how it ended. */
export function resultToCopy(title: string, end: string, marks: readonly Mark[]): string {
    const lines = [title, end];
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
