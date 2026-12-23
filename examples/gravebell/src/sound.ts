// What the game sounds like. The sounds and the music are in sfx.json and music.json,
// made for the editor's SFX and MUSIC tabs, and played by their names. Each tune keeps to
// two of the four channels, so that two are always free for sounds.
//
// The village's tune is there twice, as `village` and `village dead`: the same chords,
// step for step, with the bell's notes in the waking hour and one long thin voice in the
// dead hour. When the hour bell tolls, the tune goes on from the same step of the other.

import { keepMusic, keepVolume, readMusic, readVolume } from './save';

/** The names of the sounds in sfx.json. */
export type Sound =
    | 'swing'
    | 'cut'
    | 'dig'
    | 'hit'
    | 'turned'
    | 'hurt'
    | 'chill'
    | 'fall'
    | 'peal'
    | 'toll'
    | 'clang'
    | 'door'
    | 'shut'
    | 'read'
    | 'next'
    | 'key'
    | 'great key'
    | 'flame'
    | 'candle'
    | 'tool'
    | 'name'
    | 'empty'
    | 'unlock'
    | 'great lock'
    | 'lever'
    | 'crack'
    | 'bury'
    | 'sconce'
    | 'snuff'
    | 'burn'
    | 'kill'
    | 'rise'
    | 'spit'
    | 'grasp'
    | 'stun'
    | 'gloom'
    | 'howl'
    | 'charge'
    | 'reel'
    | 'boss hit'
    | 'boss fall'
    | 'bats'
    | 'form'
    | 'lunge'
    | 'draw'
    | 'wail'
    | 'hush'
    | 'move'
    | 'start'
    | 'gravebell';

/** The tunes, each named for the pattern of music.json it starts from. */
export type Tune = 'title' | 'village' | 'dungeon' | 'boss' | 'ending';

/** The first pattern of the village's tune at each hour, and how many steps it has. */
const VILLAGE_WAKING = 2;
const VILLAGE_DEAD = 8;
const VILLAGE_STEPS = 6;

// A sound is heard once a frame, however many things ask for it
const playedAt = new Map<Sound, number>();
let tune: Tune | null = null;
let deadHour = false;
let musicOn = true;

/** The loudest the sounds and the music can be set to: they are that until changed. */
export const VOLUME_MOST = 6;
let soundLevel = VOLUME_MOST;
/** How loud the music is while it is on. */
let musicLevel = VOLUME_MOST;

export function initSound(): void {
    musicOn = readMusic();
    soundLevel = readVolume('sound', VOLUME_MOST);
    musicLevel = readVolume('music', VOLUME_MOST);
    sfx.setVolume(soundLevel / VOLUME_MOST);
    mus.setVolume(musicLevel / VOLUME_MOST);
}

/** How loud the sounds are, from 0 to VOLUME_MOST. */
export function soundVolume(): number {
    return soundLevel;
}

/** Set how loud the sounds are, and keep the choice. */
export function setSoundVolume(level: number): void {
    soundLevel = level;
    sfx.setVolume(level / VOLUME_MOST);
    keepVolume('sound', level);
}

/** How loud the music is, from 0 to VOLUME_MOST: 0 while it is off. */
export function musicVolume(): number {
    return musicOn ? musicLevel : 0;
}

/**
 * Set how loud the music is, and keep the choice. 0 turns it off, and what it was before
 * is what it comes back to when the M key turns it on.
 */
export function setMusicVolume(level: number): void {
    if (level > 0) {
        musicLevel = level;
        mus.setVolume(level / VOLUME_MOST);
        keepVolume('music', level);
    }
    if (musicOn !== level > 0) toggleMusic();
}

/**
 * Play a sound, on a channel the music leaves free unless one is given. Returns the
 * channel it plays on, or -1.
 */
export function play(name: Sound, channel = -1): number {
    const frame = sys.frame();
    if (playedAt.get(name) === frame) return -1;
    playedAt.set(name, frame);
    return sfx.play(name, channel);
}

/**
 * Play a tune from its start, unless it is playing already; null is silence. `dead` is
 * the hour, which only the village's tune follows.
 */
export function setTune(next: Tune | null, dead = false): void {
    const wanted = musicOn ? next : null;
    if (wanted === tune && (wanted !== 'village' || dead === deadHour)) return;

    // The hour turned while the village's tune played: go on from the same step of it
    const step = wanted === 'village' && tune === 'village' ? villageStep() : 0;
    tune = wanted;
    deadHour = dead;
    if (wanted === null) mus.stop();
    else if (wanted === 'village') mus.play((dead ? VILLAGE_DEAD : VILLAGE_WAKING) + step);
    else mus.play(wanted);
}

/** Which step of the village's tune is playing. */
function villageStep(): number {
    const step = mus.current() - (deadHour ? VILLAGE_DEAD : VILLAGE_WAKING);
    return step >= 0 && step < VILLAGE_STEPS ? step : 0;
}

/** Turn the music off or on, and keep the choice. Whoever asked sets the tune again. */
export function toggleMusic(): void {
    musicOn = !musicOn;
    keepMusic(musicOn);
    if (!musicOn) {
        tune = null;
        mus.stop();
    }
}
