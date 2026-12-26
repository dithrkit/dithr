// What stands in the windows of the motherships. As with the words, there is one list, and a sector takes
// the sentences that its known keys can spell. The parts are only for the reader: each needs one more
// sector of QWERTY. The last part, with capitals and marks, is for the sector that teaches those.

import { keyOf } from './layout';

/** The most characters that fit the windows. */
export const SENTENCE_MOST = 24;

const SENTENCES = `
a glad lad had a flask
dad shall ask a lass
a lass has half a salad
all lads had a flag
ask dad as a flag falls
dad has a glass flask
a sad lad asks dad
all flags shall fall

she said he had a flag
she held a silk flag
he hides all his files
his idea is a shield
she likes silk sails
life is like a field
he fled like a leaf
all his skills failed
she sells seashells
a sleigh is like a sled

fire all lasers
a shark guards a skull
her hull is like glass
she rushed ahead like us
a red flare is a figure
her laser is here
guard her rear shield
hard drills are a rush
sugar is rare fuel
his gear is real jade

the ghosts are out there
do the other side first
take the fight to us
go out the left door
trust the old stars
a star fell to the floor
ghosts like the dark
hold the door for us
the last ghost is tired
look out for the tail

launch the white rocket
we are not alone here
the countdown starts now
watch the sun rise again
new worlds wait for us
there is no sound here
no one counts the stars
we landed on a wrong one
follow the north star
a clown stole the crown

my map is upside down
many moons and one sun
your empire is too slow
stay calm and type fast
keep your eyes up here
aliens took my homework
please do not feed me
stop copying my ship
you may type faster
my pet is a comet
company policy says no
only the moon is awake

brave crews never quit
quick foxes love pizza
we have six extra moons
the vortex is very big
zero gravity is bliss
give back our quasar
exit before the blast
even robots need a break
have you seen my zebra
the big bang was loud
bees buzz in a vacuum
quiet voices in a void
`;

const MARKED = `
Set course for Mars.
Who goes there?
We come in peace, maybe.
Captain, are we lost?
Yes, that was the Sun.
Is there life on Titan?
Earth, we have cookies.
Next stop, Andromeda.
Did you try a reboot?
Oh no, not Jupiter.
Moon base, do you copy?
Stay calm, Commander.
`;

function linesOf(text: string): string[] {
    return text.split('\n').filter(Boolean);
}

/** The sentences that some keys can spell, or those with capitals and marks. */
export function sentencesFrom(keys: string, hasCapitals: boolean): string[] {
    if (hasCapitals) return linesOf(MARKED);
    return linesOf(SENTENCES).filter((line) => {
        return [...line].every((char) => char === ' ' || keys.includes(keyOf(char).key));
    });
}
