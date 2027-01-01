// The tune and the sounds, by their names in music.json and sfx.json. The tune has channels 0 and 1
export type Sound =
    'step' | 'read' | 'key' | 'locked' | 'lever' | 'gate' | 'hurt' | 'faint' | 'win';

let muted = false;
export function mute(): void {
    muted = !muted;
    sys.setVolume(muted ? 0 : 1);
}

export function play(name: Sound, channel = 2): void {
    sfx.play(name, channel);
}

export function tune(): void {
    mus.play('night');
}
