// The words. There is one list for all sectors and layouts: a sector takes those that its known keys
// can spell. The blank lines are only for the reader: each part needs one more sector of QWERTY.

import { knownKeys, layout } from './layout';

const WORDS = `
add alas alfalfa all ash ask asks dad dads dash fad fads fall falls flag flags flak flash flask
flasks gaff gala gas gash glad glads glass had half hall halls has hash jag jags lad lads lash lass
sad sag saga salad salads sash shall slag slags slash

age ages ahead aisle alike allied ashes aside dead deaf deal desk died dish disk eagle eagles easel
edge eggshell else fail fake faked false falsified feed feeds feel fiddle fiddled field fields file
files fish flashlike fled flesh flies gale geese giggle giggled gilded glee glide head heads heal
hedge heed held hide highlife hike hikes hill hills hillside idea ideal ideas jade jaded jagged jail
jiggle kid kids killed lake lakes lead leads leaf leash ledge legal legs less lid lied lies life
like liked likes saddle saddles safe said sail sake seal seashell seed seeds seek seeks self sell
sells shed shelf shell shells shield shielded side sides sidesaddle sidled sigh sigil silk sill
skedaddled skies skill skis sled sledge sleds sleek sleigh slid slide slides

area areas argue arid aura dare dark dear deer disagree disguise disguised drill due duel dull dusk
failure failures figure figurehead fire fired fireguard flare free freed fresh friar fridge fried
fuel fur fused gear girl girls glare glider gradual grass grudge guard guarded guess guide hard hare
heard hire hull hurled husk issue jeer judge ladder lard large larger laser leader ledger lure lurid
lurk radar radius rags raid raids rail rails rake rare read reads real rear refuel refugee
regardless residual rider rides ridge rigid rugged ruler rules rural rush rushed safeguard safer
share shark sharks shears shred shudder shuffle sir sire skier skull sugar sure surefire surf surfer
surge used user usual

altitude altogether asteroid asteroids data date daughter dirt does door dot dots duet duo dust
eight either fleet floor food foot four freighter ghost goal goat gold good goodies headlights host
hostile hotel hour house illustrated jet jolt joust just late later latitude letter letters light
lighthouse lights little load look looks loose loot lost orders other ought outer outside outsiders
rather rift right road roast rotate rotor route salute satellite settle shoot shuttle solar solitude
south star stars start steel stellar stood stool store stout tail tails target that their there
these this those though throttle through thruster thrusters tight tire tired title toad toast took
tool toolkit tools total tour trust turret

acceleration across around ascend attack canister cannon chain chance change chase check choice
circle clean clear clock close cloud clouds coat cold collision console constellation cool
coordinates corner corridor count countdown counter course crash crew crowd crown cruise dance
danger declaration destination direction distance docking down electron engine ground hangar hatch
ink interstellar island join know known knows land launch lens line lines link neon neutron news
nine noise north now nuclear ocean once one own railgun reconstruct rocket scanner science second
seconds section show shown signal slow snow sonic sound station stone than then tone town tune turn
turned unknown wall wander watch water went were what when which while white wide wind window
windows wing wings winter wise with within without won word words work world worn wreck

arm arms army atmosphere comet component copper cosmos crystal damage damp deploy display emergency
empire empty energy escape gyro happy harp help helps hope hyperspace impact incoming jump keep
keeps kept lamp made major make makes man many map mark market master mayday meet melt memory men
mend mild mile miles milk mind mint mission moment money month moon more morning most mother mouth
myself mystery myth name names party path pay payload penny people person phone photo piece pilot
pilots place places plan plane planet planetarium plans plasma play player plays point points power
present pretty price print proud pull pulse push put ramp ship space spaceship sympathy symphony
system team teams telemetry temperature time times trajectory transmission trophy type typed yard
year years yell yellow yes young your

about above axis baby back bad ball band bank base basic bat beacon bean bear beat because become
been before began begin behind believe bell below best better beyond big bike bird bit black blast
blaze blizzard blue board boat body bold bone book born both bottom bowl box boy branch brave bread
break breakthrough bridge bright bring broken brown bus busy but button buy buzz cabin cobalt cube
curve drive driven eleven equator equilibrium even evening ever every everybody exit expect explain
exploit exploration explosion explosives extra extreme five fix fox frozen galaxy give given gravity
haze heavy investigate invite jinx job jumbo leave level live lives love matrix maximum maybe mix
move movie navigate navigation nebula never number observatory obvious orbit over oxide oxygen pizza
prize probe quantum quasar quest quick quiet quite rabbit relax remember river save seize serve
seven silver six size sizes solve squad squeeze subject suburb supernova taxi text texture travel
twelve vacuum value velocity verb very vex view visit vivid voice void vortex vote voyage wave waves
wax zebra zero zigzag zip zone zoom
`
    .trim()
    .split(/\s+/);

/** The words that some keys can spell. */
function wordsFrom(keys: string): string[] {
    return WORDS.filter((word) => [...word].every((char) => keys.includes(char)));
}

/** The words with capitals and marks, for the sector that teaches those. */
const MARKED = `
Mars Venus Earth Saturn Jupiter Pluto Neptune Mercury Titan Europa Callisto Ganymede Phobos
Orion Vega Rigel Sirius Polaris Andromeda Cassiopeia Betelgeuse Aldebaran Enceladus Captain,
Commander, Hello, Sorry, Okay, Listen, Wait, Yes, No, Well, Now, Then, First, Stop. Fire. Help. Go.
Done. Over. Ready. Clear. Landed. Launch. Goodbye. Who? What? Why? Where? When? How? Ready? Really?
Again? Still? Lost? Anyone? Zero, Quick, Keep, Good. Nice. Lights. Gravity. Beware. Understood.
`
    .trim()
    .split(/\s+/);

/** The words of a sector. */
export function wordsOf(sector: number): string[] {
    return layout.lessons[sector].capitals ? [...MARKED] : wordsFrom(knownKeys(sector));
}
