// What the game sounds like. The sounds and the music are in sfx.json and music.json,
// made on the editor's SFX and Music tabs, and played by their names. The music keeps to
// two channels, so that two are always free for sound effects.

/** The names of the sound effects in sfx.json. */
export type Sound =
    | 'hit'
    | 'hurt'
    | 'miss'
    | 'kill'
    | 'door'
    | 'down'
    | 'up'
    | 'pickup'
    | 'drink'
    | 'read'
    | 'zap fire'
    | 'zap lightning'
    | 'zap slow'
    | 'throw'
    | 'shatter'
    | 'boom'
    | 'fire'
    | 'douse'
    | 'unlock'
    | 'cage'
    | 'freed'
    | 'warden'
    | 'ember'
    | 'death'
    | 'win'
    | 'alert'
    | 'summon'
    | 'shot'
    | 'blink'
    | 'bump';

/** The patterns in music.json that each piece starts from. */
export type Tune = 'title' | 'deep' | 'escape';

const MUSIC_KEY = 'music';

// A sound is heard once a frame, however many times a turn asks for it
const playedAt = new Map<Sound, number>();
let tune: Tune | null = null;
let musicOn = true;

export function initSound(): void {
    musicOn = cart.load(MUSIC_KEY) !== 'off';
    evt.on('hit', (e: { monster: boolean; harm: string }) => {
        if (e.harm === 'poison') return;
        play(e.monster ? 'hit' : 'hurt');
    });
    evt.on('miss', () => play('miss'));
    evt.on('kill', () => play('kill'));
    evt.on('shot', () => play('shot'));
    evt.on('summon', () => play('summon'));
    evt.on('blast', () => play('boom'));
    evt.on('alert', () => play('alert'));
    evt.on('douse', () => play('douse'));
    evt.on('freed', () => play('freed'));
    evt.on('death', () => play('death'));
}

export function play(name: Sound): void {
    const now = sys.time();
    if (playedAt.get(name) === now) return;
    playedAt.set(name, now);
    sfx.play(name);
}

/** Play a piece of music from its start, unless it is playing already. null stops it. */
export function setTune(next: Tune | null): void {
    const wanted = musicOn ? next : null;
    if (wanted === tune) return;
    tune = wanted;
    if (wanted === null) mus.stop();
    else mus.play(wanted);
}

/** The piece the game is in, heard when the music is on. */
let scene: Tune | null = null;

export function setScene(next: Tune | null): void {
    scene = next;
    setTune(next);
}

export function musicIsOn(): boolean {
    return musicOn;
}

/** Turn the music on or off, which is kept for the next time. */
export function toggleMusic(): void {
    musicOn = !musicOn;
    cart.save(MUSIC_KEY, musicOn ? 'on' : 'off');
    setTune(scene);
}
