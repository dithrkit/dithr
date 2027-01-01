// The tunes and the sounds, by their names in music.json and sfx.json. Music has channels 0 and 1
// (and 2 on the title), the sounds have 2 and 3
export type Sound =
    | 'cut'
    | 'gem'
    | 'throw'
    | 'sniff'
    | 'hey'
    | 'huh'
    | 'key'
    | 'door'
    | 'zap'
    | 'siren'
    | 'honk'
    | 'step'
    | 'caught'
    | 'win'
    | 'pose'
    | 'tick'
    | 'talk'
    | 'talk low'
    | 'lost'
    | 'engine'
    | 'grand';

let muted = false;
export function mute(): void {
    muted = !muted;
    sys.setVolume(muted ? 0 : 1);
}

let on = '';
function music(name: string): void {
    if (on === name) return;
    on = name;
    if (name) mus.play(name);
    else mus.stop();
}
export const titleTune = () => music('title');
export const sneakTune = () => music('sneak');
export const chaseTune = () => music('chase');
export const quiet = () => music('');

export function play(name: Sound, channel = 2): void {
    sfx.play(name, channel);
}
