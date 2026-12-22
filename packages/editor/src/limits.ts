// ─── How much of each limit the project uses ─────────────────────────────────
//
// What the LIMITS page shows and PROBLEMS warns of (limit_rules.ts has the
// thresholds and the words): the sprites the sheet holds, the maps, the largest
// map, the most layers of a map and the most objects of a layer, the sounds and
// patterns in use, the fonts and the game's buttons.
//
// The maps are read only when one may have changed, and once the changes have
// rested, as the asset checks read them: a layer's objects are made into
// values to count them. The rest is small, and counted every few frames.

import { MAX_BUTTONS, buttonsOf } from './cart_buttons.js';
import { readText } from './fileio.js';
import { fontList } from './font_data.js';
import { editsOf } from './live.js';
import { LimitCount } from './limit_rules.js';
import { sheetTileCount } from './map_tiles.js';
import { patterns } from './music_data.js';
import { NUM_PATTERNS, hasSound } from './music_song.js';
import { getSfx } from './sfx_data.js';
import { NUM_SFX } from './sfx_notes.js';

/** How long the maps have not changed for, in frames, before they are counted again. */
const REST = 20;

/** Frames between two counts of the rest. */
const EVERY = 10;

/** Sounds read from the engine each frame, so that all are read every few frames. */
const SOUNDS_A_FRAME = 16;

/** The counts of the maps, and the slot of the map each is of (-1 for none). */
interface MapCounts {
    maps: number;
    size: LimitCount;
    layers: LimitCount;
    objects: LimitCount;
    slots: { mapSize: number; layers: number; objects: number };
}

let ofMaps: MapCounts | null = null;
let mapsFrom: string | null = null;
let wanted = '';
let wantedAt = 0;
let restAt = -EVERY;
let rest: LimitCount[] = [];
let countedAt = -1;
let counts: LimitCount[] = [];
let stamp = 0;
/** Whether each sound has a note, as last read; and the next to read. */
const noted: boolean[] = new Array(NUM_SFX).fill(false);
let nextSound = 0;

/** Count the maps: how many, and the largest, the most layers and the fullest object layer. */
function countMaps(): MapCounts {
    const size: LimitCount = { kind: 'mapSize', used: 0, most: sys.limit('max_map_size') };
    const layers: LimitCount = { kind: 'layers', used: 0, most: sys.limit('max_map_layers') };
    const objects: LimitCount = { kind: 'objects', used: 0, most: sys.limit('max_map_objects') };
    const slots = { mapSize: -1, layers: -1, objects: -1 };
    let maps = 0;

    map.list().forEach((name, slot) => {
        if (!name) return;
        const names = map.layers(slot);
        const side = Math.max(map.width(slot), map.height(slot));
        maps++;
        if (side > size.used) {
            size.used = side;
            size.map = name;
            slots.mapSize = slot;
        }
        if (names.length > layers.used) {
            layers.used = names.length;
            layers.map = name;
            slots.layers = slot;
        }
        names.forEach((layer, at) => {
            if (map.layerType(at, slot) !== 'objectgroup') return;
            const held = map.layerObjects(at, slot).length;
            if (held > objects.used) {
                objects.used = held;
                objects.map = name;
                objects.layer = layer;
                slots.objects = slot;
            }
        });
    });
    return { maps, size, layers, objects, slots };
}

/**
 * Read a few more sounds from the engine. Not through the SOUNDS tab's pitches,
 * which are read again only when the editor changes a sound.
 */
function readSounds(all: boolean): void {
    for (let i = 0; i < (all ? NUM_SFX : SOUNDS_A_FRAME); i++) {
        noted[nextSound] = getSfx(nextSound).notes.some((note) => note.pitch > 0);
        nextSound = (nextSound + 1) % NUM_SFX;
    }
}

/** Count what is small: sounds, patterns, fonts and buttons. */
function countRest(): LimitCount[] {
    const sounds = noted.filter(Boolean).length;
    let buttons = 0;

    try {
        buttons = buttonsOf(JSON.parse(readText('cart.json') ?? '{}')).length;
    } catch {
        // A cart.json that does not read has no buttons to count; PROBLEMS says why
    }
    return [
        { kind: 'sounds', used: sounds, most: NUM_SFX },
        { kind: 'patterns', used: patterns().filter(hasSound).length, most: NUM_PATTERNS },
        { kind: 'fonts', used: fontList().length, most: sys.limit('max_fonts') },
        { kind: 'buttons', used: buttons, most: MAX_BUTTONS },
    ];
}

/** Count again what may have changed. */
function count(frame: number): void {
    const from = `${editsOf('map')}/${map.list().join('|')}`;
    let changed = false;

    // All the sounds at once the first time: the project was just opened
    readSounds(mapsFrom === null);
    if (from !== mapsFrom) {
        if (from !== wanted) {
            wanted = from;
            wantedAt = frame;
        }
        // The first time at once: the project was just opened
        if (mapsFrom === null || frame - wantedAt >= REST || frame < wantedAt) {
            ofMaps = countMaps();
            mapsFrom = from;
            changed = true;
        }
    }
    if (frame - restAt >= EVERY || frame < restAt) {
        restAt = frame;
        const now = countRest();
        if (JSON.stringify(now) !== JSON.stringify(rest)) {
            rest = now;
            changed = true;
        }
    }
    const sprites: LimitCount = {
        kind: 'sprites',
        used: sheetTileCount(),
        most: sys.limit('max_sprites'),
    };
    if (
        changed ||
        counts.length === 0 ||
        counts[0].used !== sprites.used ||
        counts[0].most !== sprites.most
    ) {
        const maps = ofMaps;
        counts = [
            sprites,
            { kind: 'maps', used: maps?.maps ?? 0, most: sys.limit('max_maps') },
            ...(maps ? [maps.size, maps.layers, maps.objects] : []),
            ...rest,
        ];
        stamp++;
    }
}

/** The limits and what the project uses of each, in the order of the page. */
export function projectLimits(): readonly LimitCount[] {
    const frame = sys.frame();

    if (frame !== countedAt) {
        countedAt = frame;
        count(frame);
    }
    return counts;
}

/** A number that is another when the counts are others. */
export function limitsStamp(): number {
    projectLimits();
    return stamp;
}

/** The slot of the map a count is of, or -1. */
export function slotOf(count: LimitCount): number {
    if (
        !ofMaps ||
        (count.kind !== 'mapSize' && count.kind !== 'layers' && count.kind !== 'objects')
    ) {
        return -1;
    }
    return ofMaps.slots[count.kind];
}
