// ─── How full a limit is, and what is said of it ─────────────────────────────
//
// The arithmetic and the wording of the LIMITS page (limits_page.ts) and of the
// warnings PROBLEMS lists for a limit that is nearly full: when a bar turns
// amber, when a limit is a problem, and the words of each. limits.ts counts
// what the project holds.

/** From this part of a limit on, its bar is amber: full included. */
export const NEAR = 0.8;

/** From this part of a limit on, PROBLEMS lists it (but see limitWarns). */
export const PROBLEM_AT = 0.9;

/** How a limit is: with room left, nearly or wholly full, or past it. */
export type LimitTone = 'room' | 'near' | 'past';

/** What a limit is counted as. */
export type LimitKind =
    | 'sprites'
    | 'maps'
    | 'mapSize'
    | 'layers'
    | 'objects'
    | 'sounds'
    | 'patterns'
    | 'fonts'
    | 'buttons'
    | 'cartFile'
    | GameLimitKind;

/** What a limit the game reaches while it plays is counted as (sys.usage). */
export type GameLimitKind =
    'drawList' | 'tweens' | 'particles' | 'saveKeys' | 'saveValue' | 'memory';

/** One limit and how much of it the project uses. */
export interface LimitCount {
    kind: LimitKind;
    used: number;
    most: number;
    /** The map, and the layer, the count is of, for a limit of one map or layer. */
    map?: string;
    layer?: string;
    /** Of the cart file: the bytes of the .dithr file, where `used` is the cartridge picture's. */
    alone?: number;
    /** Why the count is not known, when it is not: it counts as nothing used. */
    none?: string;
    /** Of a limit the game reaches: what it uses now, where `used` is the most it has. */
    now?: number;
}

const MIB = 1024 * 1024;

/** Bytes in MiB with two decimals, rounded up as the player rounds them. */
export function mibText(bytes: number): string {
    return (Math.ceil((bytes * 100) / MIB) / 100).toFixed(2);
}

/** The name of each limit, as its row says it. */
export const LIMIT_NAMES: Record<LimitKind, string> = {
    sprites: 'Sprites',
    maps: 'Maps',
    mapSize: 'Largest map',
    layers: 'Layers',
    objects: 'Objects',
    sounds: 'Sounds',
    patterns: 'Patterns',
    fonts: 'Fonts',
    buttons: 'Buttons',
    cartFile: 'Cart file',
    drawList: 'Draw list',
    tweens: 'Tweens',
    particles: 'Particles',
    saveKeys: 'Save names',
    saveValue: 'Save value',
    memory: 'Memory',
};

/** What the game reaches of each, by the name sys.usage gives it. */
export const GAME_LIMITS: readonly (readonly [DevUsageName, GameLimitKind])[] = [
    ['max_draw_cmds', 'drawList'],
    ['max_tweens', 'tweens'],
    ['max_particles', 'particles'],
    ['max_save_keys', 'saveKeys'],
    ['max_save_value', 'saveValue'],
    ['js_heap_mb', 'memory'],
];

/** How a limit is. */
export function limitTone(used: number, most: number): LimitTone {
    if (used > most) return 'past';
    if (used > 0 && used >= most * NEAR) return 'near';
    return 'room';
}

/**
 * The limits of one map: a map may have all of them, as a map of 6 layers has, and the
 * editor gives it no more, so PROBLEMS lists one only past it.
 */
const OF_A_MAP: readonly LimitKind[] = ['mapSize', 'layers', 'objects'];

/** Whether PROBLEMS lists a limit: from 90% on, or only past it for a limit of one map. */
export function limitWarns(count: LimitCount): boolean {
    const { kind, used, most } = count;

    if (count.none !== undefined) return false;
    if (OF_A_MAP.includes(kind)) return used > most;
    return most > 0 && used >= most * PROBLEM_AT;
}

/** The pixels of a bar `w` wide that a limit fills: at least one for any use, at most all. */
export function limitBarW(used: number, most: number, w: number): number {
    if (used <= 0 || w <= 0) return 0;
    if (most <= 0 || used >= most) return w;
    return Math.max(1, Math.round((w * used) / most));
}

/** What a row says of its count: `330 of 2048`, `320 of 1024 tiles`. */
export function limitText(count: LimitCount): string {
    if (count.none !== undefined) return '-';
    if (count.kind === 'cartFile') return `${mibText(count.used)} of ${count.most / MIB} MiB`;
    if (count.kind === 'memory') return `${tenths(count.used)} of ${count.most} MiB`;
    if (count.kind === 'sprites' && count.used > count.most) {
        return `${count.used} cells, ${count.most} drawn`;
    }
    const unit = count.kind === 'mapSize' ? ' tiles' : count.kind === 'saveValue' ? ' bytes' : '';
    return `${count.used} of ${count.most}${unit}`;
}

/** A number with one decimal, rounded up: memory in MiB. */
function tenths(value: number): string {
    return (Math.ceil(value * 10) / 10).toFixed(1);
}

/** What a game row's tip says of now, after what the row counts. */
function nowText(count: LimitCount): string {
    const now = count.now ?? 0;
    const text = count.kind === 'memory' ? `${tenths(now)} MiB` : `${now}`;
    const past = count.used > count.most ? ' Past the limit: some were refused or dropped.' : '';
    return `. The most since the game started; ${text} now.${past}`;
}

/** What a row's tip says the count is. */
export function limitTip(count: LimitCount): string {
    switch (count.kind) {
        case 'drawList':
            return `Sprites queued between gfx.dlBegin and gfx.dlEnd${nowText(count)}`;
        case 'tweens':
            return `Tweens running at once${nowText(count)}`;
        case 'particles':
            return `Particles alive at once${nowText(count)}`;
        case 'saveKeys':
            return `Names cart.save keeps${nowText(count)}`;
        case 'saveValue':
            return `Bytes of the longest value cart.save keeps${nowText(count)}`;
        case 'memory':
            return `What the game's code holds, of runtime.memoryLimitMB${nowText(count)}`;
        case 'sprites':
            return count.used > count.most
                ? `Cells of the sprite sheet: the engine draws the first ${count.most} as sprites. ` +
                      'The rest are shaded on the sheet'
                : 'Sprites the sprite sheet holds, of the most there can be';
        case 'maps':
            return 'Maps in cart.json';
        case 'mapSize':
            return count.map
                ? `The longest side of a map, on ${count.map}`
                : 'The longest side of a map';
        case 'layers':
            return count.map
                ? `The most layers of a map, on ${count.map}`
                : 'The most layers of a map';
        case 'objects':
            return count.map && count.layer
                ? `The most objects of a layer, on ${count.layer} of ${count.map}`
                : 'The most objects of a layer';
        case 'sounds':
            return 'Sounds with notes';
        case 'patterns':
            return 'Music patterns with a sound in them';
        case 'fonts':
            return 'Fonts in cart.json';
        case 'buttons':
            return "The game's buttons, in cart.json";
        case 'cartFile':
            if (count.none !== undefined) return `Not counted: ${count.none}`;
            return (
                'The cart as export packs it, as a cartridge picture: the largest file it ' +
                `makes. As a .dithr file, ${mibText(count.alone ?? 0)} MiB. Counted when a ` +
                'file is saved'
            );
    }
}

/** What PROBLEMS says of a limit that warns. */
export function limitProblemText(count: LimitCount): string {
    const { used, most } = count;

    switch (count.kind) {
        case 'sprites':
            return used > most
                ? `The sprite sheet has ${used} cells, and the engine draws the first ${most}`
                : `The sprite sheet holds ${used} of the ${most} sprites there can be`;
        case 'maps':
            return `The cart has ${used} of the ${most} maps it can have`;
        case 'mapSize':
            return `Map ${count.map} is ${used} tiles long, of the ${most} a map can be`;
        case 'layers':
            return `Map ${count.map} has ${used} of the ${most} layers a map can have`;
        case 'objects':
            return `Layer ${count.layer} of map ${count.map} holds ${used} of the ${most} objects a layer can`;
        case 'sounds':
            return `${used} of the ${most} sounds have notes`;
        case 'patterns':
            return `${used} of the ${most} music patterns play a sound`;
        case 'fonts':
            return `The cart has ${used} of the ${most} fonts it can have`;
        case 'buttons':
            return `The game has ${used} of the ${most} buttons it can have`;
        case 'cartFile':
            return `As a cartridge picture the cart takes ${mibText(used)} of the ${most / MIB} MiB a cart file can`;
        default:
            // The game's limits are not PROBLEMS: the console says what it refused
            return `${LIMIT_NAMES[count.kind]}: ${limitText(count)}`;
    }
}
