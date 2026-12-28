// Every text of the game, in English. The other languages have the type of this one, so the type
// check says which text they lack. What the maps say is here too: a map has only the name of a text,
// such as "stoneFenn". The name on the title is drawn, and stays as it is.

/** One for each of the three that rose: the Werewolf, Lord Mourne, the Banshee. */
type Three = readonly [string, string, string];

/** Where the night leads next, as in guide.ts. */
type ByGoal = Readonly<Record<'barrow' | 'manor' | 'tower', string>>;

/** What someone behind a shutter says at first, and once the night leads to the manor and the tower. */
interface Villager {
    first: string;
    manor: string;
    tower: string;
}

/** A key on the page of keys before the game, and what it does. */
type Key = readonly [string, string];

export const en = {
    language: 'English',

    // The key that swings the spade, and its sign over the apprentice's head. A key is a place, and
    // this one has a W on a French keyboard and a Y on a German one, where they name Space
    swingKey: 'Z',
    swingSign: 'Z',

    // The title, and what is under the night's end
    nightWillNotEnd: 'The night will not end',
    continue: 'CONTINUE',
    newGame: 'NEW GAME',
    options: 'OPTIONS',
    done: 'DONE',
    sound: 'SOUND',
    music: 'MUSIC',
    howTo: 'Arrows or WASD to walk, Z to swing, P to pause',
    howToTouch: 'Drag on the left to walk, Z to swing the spade',
    bestNight: (time: string) => `Best night ${time}`,
    bestNightKeeper: (time: string) => `Best night ${time}, keeper found`,
    dawn: 'DAWN',
    nightOver: 'The Gravebell tolls, and the night is over',
    yourTime: (time: string) => `Your time ${time}`,
    newBest: 'A new best night',
    lostNames: (found: number, all: number) => `Lost names: ${found} of ${all}`,
    keeperHome: 'The keeper is home',
    keeperMissing: 'The keeper is still missing',
    pressKey: 'Press Z',
    tap: 'Tap',

    // The pause box
    paused: 'PAUSED',
    resume: 'RESUME',
    ledger: 'LEDGER',
    controls: 'CONTROLS',
    quitToTitle: 'QUIT TO TITLE',
    menuKeys: 'Z choose   X back',
    back: 'BACK',
    stay: 'STAY',
    quit: 'QUIT',
    quitKept: 'Quit to the title? CONTINUE takes you back to where the night was last kept.',
    quitLost: 'Quit to the title? This night has only begun, and is not kept.',

    // The page of the controls: what each does, then its keys, its button and where a finger goes.
    // A key left empty is not shown
    does: {
        walk: 'Walk',
        swing: 'Swing, use',
        ring: 'Ring the bell',
        pause: 'Pause',
        music: 'Music',
    },
    keys: { walk: 'Arrows, WASD', swing: 'Z, Space', music: 'M' },
    pad: 'D-pad',
    fingers: {
        walk: 'Drag on the left',
        swing: 'Z at the right',
        ring: 'X at the right',
        pause: 'The bars at the top',
    },

    // The keeper's ledger
    keepersLedger: "THE KEEPER'S LEDGER",
    risen: [
        'The Werewolf, in the Barrow',
        'Lord Mourne, in his manor',
        'The Banshee, in the tower',
    ] as Three,
    graves: { open: 'still abroad', held: 'ready to bury', filled: 'at rest' },
    next: {
        spade: 'Your spade stands by the door of the hut. Take it before you go.',
        bury: [
            'You have the fang. It goes back to Aldous Fenn, in the grave on the left of the three. They are in the lower graveyard, just north of the hut.',
            'You have the signet ring. It goes back to Lord Mourne, in the middle grave of the three. They are in the lower graveyard, just north of the hut.',
            'You have the silver comb. It goes back to Isolde Vane, in the grave on the right of the three. They are in the lower graveyard, just north of the hut.',
        ] as Three,
        hammer: "The keeper's bell hammer lies with the old kings, in the Barrow. From the bell in the square, follow the road west to its end.",
        werewolf:
            'The Werewolf dens in the Barrow, at the west end of the village road, behind a great lock. The great key to it lies among the old kings.',
        mere: 'Lord Mourne is home in his manor, out on the mere to the east. The stones across stand dry only in the dead hour: ring the bell in the square to turn it.',
        mourne: 'Lord Mourne waits in the hall of his manor, behind a great lock. He cannot abide a lit room, and you carry a flame.',
        briar: 'The Banshee sings in the bell tower, on the hill north of the square. Black briar has closed its door, and your lantern burns briar.',
        banshee:
            'The Banshee sings at the top of the bell tower. Some of its stairs stand in the waking hour, and some in the dead hour. Its bells turn the one to the other.',
        done: 'All three graves are filled.',
    },

    // The pages before the game
    skip: 'X: skip',
    skipTouch: 'SKIP',
    turnPage: 'Z: next',
    turnPageTouch: 'Tap: next',
    begin: 'Z: begin',
    beginTouch: 'Tap: begin',
    pages: {
        village: {
            title: 'MOURNWICK',
            says: 'In the village of Mournwick, a great darkness has taken root. Endless horrors terrorize the villagers, as something evil has been unearthed.',
        },
        graves: {
            title: 'THE NIGHT WILL NOT END',
            says: 'Three graves in the lower graveyard stand open, and what rose from them keeps the dawn away.',
        },
        rose: {
            title: 'WHAT ROSE',
            says: 'These creatures have taken what was buried with them: a fang, a signet ring and a silver comb. Each must be returned to have any hope of seeing the dawn again.',
        },
        task: {
            title: 'WHAT YOU MUST DO',
            says: "You are the gravekeeper's apprentice, and the keeper is missing. Bring each creature down, take what it leaves and bury it in its own grave.",
        },
        only: {
            title: '',
            says: 'Only you can end the perpetual darkness,\nand bring the village into the light once more.',
        },
        before: {
            title: 'BEFORE YOU GO',
            says: 'Your spade stands by the door of the hut. The clock starts when you step outside.',
        },
    },
    names: ['The Werewolf', 'Lord Mourne', 'The Banshee'] as Three,
    places: ['in the Barrow', 'in his manor', 'in the bell tower'] as Three,
    firstKeys: [
        ['Arrows', 'or WASD: walk'],
        ['Z', 'swing the spade, read, talk, open'],
        ['X', 'the bell hammer, once you find it'],
        ['P', "pause, and read the keeper's ledger"],
        ['M', 'music off or on'],
    ] as readonly Key[],
    firstTouch: [
        ['Drag', 'on the left of the screen: walk'],
        ['Z', 'swing the spade, read, talk, open'],
        ['X', 'the bell hammer, once you find it'],
        ['Bars', "at the top: pause, and read the keeper's ledger"],
    ] as readonly Key[],
    candles: 'your candles: a hurt puts one out',

    // The line at the foot of the screen. `key` is the one that swings the spade
    walkHint: 'Arrows or WASD to walk',
    walkHintTouch: 'Drag on the left to walk',
    spadeTaken: (key: string) => `The spade. ${key} swings it`,
    lidTurns: 'The lid turns the blow. Get round it',
    bellTurns: 'The bell turns the blow',
    bellTurnsRing: 'The bell turns the blow. X: ring it',
    lever: 'The lever goes over. Far off, iron grinds on stone',
    sconceLit: 'The sconce takes the flame, and the dark draws back',
    sconcesLit: (lit: number, all: number) => `${lit} of ${all} lit`,
    allLit: 'No dark is left him. Strike!',
    briarBurns: 'The briar burns to ash',
    websBurn: 'The cobwebs burn away',
    briarNoSpade: 'Black briar, thick with thorns. A spade will not clear it',
    briarNoFlame: 'Black briar, thick with thorns. It wants burning',
    briarBurnIt: (key: string) => `Black briar, thick with thorns. ${key}: burn it`,
    towerNoSpade: 'Black briar, grown over the tower door. A spade will not clear it',
    towerNoFlame: 'Black briar, grown over the tower door. It wants burning',
    towerBurnIt: (key: string) => `Black briar, grown over the tower door. ${key}: burn it`,
    websNoSpade: 'Cobwebs, thick as a shroud. A spade will not clear it',
    websNoFlame: 'Cobwebs, thick as a shroud. It wants burning',
    websBurnIt: (key: string) => `Cobwebs, thick as a shroud. ${key}: burn it`,
    crackFalls: 'The cracked stone comes down',
    crackRing: 'Cracked stone. X: ring it down',
    crackLook: 'The stone is cracked through',
    deadHour: 'The dead hour',
    wakingHour: 'The waking hour',
    weedsCut: (key: string) => `Thick weeds. ${key} swings the spade`,
    weeds: 'Thick weeds. A spade would cut them',
    drowned: 'The stones lie too deep to walk, at this hour',
    drownedBell: 'The stones lie too deep to walk, at this hour. The bell in the square turns it',
    keyTurns: 'The key turns, and the door falls open',
    greatKeyTurns: 'The great key turns',
    locked: 'Locked. It wants a key',
    greatLock: 'A great lock, cold to the touch. It wants a great key',
    bars: 'Iron bars. Something must raise them',
    aKey: 'A key',
    aGreatKey: 'A great key, heavy and cold',
    onlyEarth: 'Nothing but earth',
    wrongGrave: 'What you hold is not from this grave',
    openGrave: 'An open grave. Nothing lies in it',
    gravebellTolls: 'The Gravebell tolls',
    wolfReels: 'He reels. Strike!',
    wolfHitsBell: 'He runs into the bell, and reels. Strike!',
    wolfTooFast: 'Too fast to strike. Ring the bell as he charges',
    sconceOut: 'A sconce goes out, and he is bats and dark again',
    onlyBats: 'The spade meets only bats and dark. Light the sconces',
    songBreaksFlesh: 'Her song breaks. Flesh in the waking hour: strike!',
    songBreaksSpirit: 'Her song breaks. A spirit now. X: the hammer, beside her',
    wails: 'She wails. Ring a bell!',
    wailThrows: 'Her wail throws you back. X: drown it with a bell',
    wailThrough: 'The wail goes through you',
    sheSings: 'Nothing reaches her while she sings. Ring a bell',
    spadeThrough: 'The spade goes through her. X: the hammer, beside her',
    noPeal: (key: string) => `No peal touches her in the waking hour. ${key}: strike`,

    // What is read in the box
    hourBell:
        'The hour bell. It wants a hammer, and a spade is no hammer. The keeper left his with the old kings.',
    oldBell: 'A bell, green with age. It wants a hammer.',
    noFlame: 'A sconce, its candle cold. You have no flame to light it with.',
    empty: 'It is empty.',
    shut: 'It does not open.',
    flame: 'A flame to keep.',
    wakeInBed: "You wake in the keeper's bed, cold to the bone. You do not remember the walk back.",
    wakeInLoft:
        'You wake on the boards of the bell loft, under the Gravebell. You do not remember the climb.',
    wakeByDoor: 'You wake on the cold floor by the way out, with the night air on your face.',
    plate: (name: string, found: number, all: number) =>
        `A plate in the earth: ${name}. That is ${found} of the ${all} the village lost.`,
    falls: [
        'The Werewolf falls, and is a man in a torn coat, and then is not there at all. His fang lies in the dust. You take it up: it wants its grave. Out in the village, the night deepens.',
        'Lord Mourne falls, and is dust in a fine coat, and then the coat is empty. His signet ring rolls across the boards. You take it up: it wants its grave. Out in the village, the night deepens.',
        'The song breaks, and the Banshee is a girl in a grey gown, and then only the gown. Her silver comb rings on the boards. You take it up: it wants its grave. Out in the village, the night is at its deepest.',
    ] as Three,
    // A burial: what is laid in the grave, the sigh, then how many graves are shut and what stirs
    laid: [
        'You lay the fang in the grave and fill it in.',
        'You lay the signet ring in the grave and fill it in.',
        'You lay the silver comb in the grave and fill it in.',
    ] as Three,
    sighs: 'Under the earth something sighs, and is still.',
    gravesShut: (count: number) =>
        count === 1 ? 'One grave of three is shut.' : `${count} graves of three are shut.`,
    lastShut:
        'The third grave is shut. Up on the hill, a bell that no hand is ringing begins to toll.',
    candleMore: 'A candle more burns for you.',
    stirs: {
        barrow: 'Out on the barrow field, to the west, something howls.',
        manor: "Across the mere, the manor's windows light. In the square, the hour bell hums, and no hand has touched it.",
        tower: 'Up on the hill, in the bell tower, the singing grows louder.',
    } as ByGoal,

    // The gravestones of the lower graveyard. Which one a stone has comes from where it stands
    epitaphs: [
        'MARGERY PELL. SHE KEPT BEES.',
        'JOSIAH CRANE. GONE TO HIS REST, AND GLAD OF IT.',
        'ANNE, WIFE OF THE MILLER. THE WHEEL TURNS WITHOUT HER.',
        'THOMAS REDD, AGED NINE. THE MERE TOOK HIM.',
        'WIDOW HARKNESS. SHE OUTLIVED THREE HUSBANDS AND ONE CURSE.',
        'The name is worn away. Moss has the rest.',
        'EZRA BLOUNT, GRAVEKEEPER. HE DUG THIS ONE HIMSELF.',
        'SLEEP, AND DO NOT RISE.',
        'ABEL TURNER. HE RANG THE BELL THROUGH THE GREAT FROST.',
        'A SOLDIER OF NO COUNTRY WE KNOW.',
        'MERCY DUNN. SHE WAS KIND TO THE DEAD.',
        'OLD NAN. SHE SAID IT WOULD COME TO THIS.',
    ],

    // What the things on the maps say, by the name the map has for it
    things: {
        // The village
        stoneFenn: 'ALDOUS FENN, WOODSMAN. HE WALKED INTO THE BARROW FIELD AND CAME HOME COLD.',
        stoneMourne: 'EDRIC, LORD MOURNE. HE GAVE THE VILLAGE ITS BELL AND TOOK ITS TITHE.',
        stoneIsolde: 'ISOLDE VANE, BELL RINGER. SHE SANG THE DEAD TO THEIR REST.',
        slab: 'A slab with no name on it. It is cold, and a little warmer than it should be.',
        signVillage: 'MOURNWICK. South: the lower graveyard.',
        signWest: 'West: the barrow field. Let the old kings sleep.',
        signEast: 'East: Blackmere. No ferry runs.',
        signNorth: 'North: the chapel, and the Gravebell.',
        signMere: 'BLACKMERE. The manor takes no callers.',
        signBarrow: 'THE BARROW. Here the first of us were laid.',
        signMarsh: 'The marsh road is shut by order of the watch.',
        barred: 'Barred from within.',
        innShut: 'THE HANGED BELL. The inn is shut, and the sign creaks.',
        barrowMouth: 'A cold breath comes out of the mound, and a smell of wet dog.',

        // Indoors
        ledger: "The keeper's ledger. The last line: THREE OPEN. I AM GOING TO PUT THEM BACK. You will keep it for him until he is home: it opens from the pause box.",
        keeperHome:
            'The keeper pokes up the fire and lights your candles from it. "Go on. I will keep it burning."',
        breadNote: 'Bread, gone hard, and a note: WE ARE AT THE CHAPEL. BAR THE DOOR BEHIND YOU.',
        houseFlame:
            'A candle left burning for someone who did not come home. Its flame is yours to keep.',
        burialBook:
            'The burial book. THE GRAVEBELL TOLLS ONCE FOR EACH OF US LAID TO REST. Three names are struck out.',
        nailedLid: 'The lid is nailed from the outside. Good.',

        // The Barrow
        barrowStone: 'HERE THE FIRST OF US WERE LAID. LET NO BELL WAKE THEM.',
        hammerChest:
            "The keepers' bell hammer. A bell wants striking, and so does a cracked wall. X swings it.",
        kingsCoffin: "A king's coffin, older than the village. The lid is clawed, from the inside.",
        axe: "A woodsman's axe, the haft bitten through. Aldous Fenn's mark is on the blade.",

        // The manor
        portraitMourne: 'EDRIC, LORD MOURNE. The painter gave him no shadow, and was right.',
        portraitLady: 'A lady of the house. Her face has been cut out of the canvas.',
        portraitHunt: 'A hunt on the barrow field. One rider looks out of the picture, at you.',
        portraitVillage: 'The village from the hill, before the tower had a bell.',
        cup: 'A cup, dark to the brim. It is not wine.',
        emptyCup: 'Another cup. This one is empty, and has been licked clean.',
        cellarNote:
            'Chalked on a crate by the cellar stair: THE LAMPS BELOW WENT OUT THE NIGHT THE MASTER CAME HOME. WHAT IS DOWN THERE HATES A FLAME.',
        lanternChest: (key: string) =>
            `A grave lantern, such as is left burning on a new grave. It lights itself in your hand. What lives in the dark will not come near it, and it will light a sconce or burn a web. ${key} uses it on what you face.`,
        keeperFound:
            'The keeper! Thin and cold, but alive. "I came for the three of them, and he came for me. Go on and finish it. I will go home and keep the fire." He gives you his own candle: one candle more.',
        stain: 'A stain on the flags, long dry. Something was dragged this way, to the cracked wall.',
        coffinAlaric:
            'ALARIC MOURNE. HE BUILT THE HOUSE ON THE WATER SO THAT NOTHING COULD CROSS TO IT.',
        coffinMaud: 'MAUD MOURNE. SHE ASKED TO BE BURIED IN THE VILLAGE, AND WAS NOT.',
        coffinEmpty: 'This one is empty. The plate reads EDRIC, and the lid lies on the floor.',
        coffinMourne:
            'His coffin. It is lined with earth, and the earth is from your own graveyard.',
        daybook:
            "Lord Mourne's daybook, open at the last page: I CANNOT ABIDE A LIT ROOM. THE SCONCES IN MY HALL SHALL STAND COLD, ALL FOUR, AND WOE TO THE HAND THAT LIGHTS THEM.",
        readingFlame:
            'A reading candle that has not burned down in all these years. Its flame is yours to keep.',

        // The bell tower
        carving:
            'Cut in the stone by the stairwell: WHAT THE WAKING CLIMB THE DEAD CANNOT, AND WHAT THE DEAD CLIMB THE WAKING CANNOT. RING, AND CLIMB.',
        rope: 'A bell rope, cut off high up. Whoever rang these last did not mean them to be rung again.',
        scratches: 'Tally marks, hundreds of them, and under them: SHE SINGS AT EVERY HOUR NOW.',
        hook: 'A hook for the belfry key. The ringers hung it where a sleepwalker could not reach it.',
        gravebell:
            'THE GRAVEBELL. It tolled each of the village into the ground, and tolled the dawn after. It has not spoken since the night began, and no hammer will make it: it is waiting for three graves.',
        ringersFlame: "A ringer's candle, still burning in its niche. Its flame is yours to keep.",
        hatch: "The ringers' ladder, down the outside of the tower to its door.",
    },

    // The lost names under soft earth
    plates: {
        tam: 'TAM, A DROVER',
        maud: 'SISTER MAUD',
        king: 'A KING, HIS NAME WORN OFF',
        wenna: 'OLD WENNA, WHO KNEW THE WOODS',
        child: 'A CHILD, NOT YET NAMED',
        jory: 'JORY THATCHER',
        stranger: 'A STRANGER, FOUND ON THE CRAGS',
        elspeth: 'ELSPETH, WHO DID NOT COME BACK FROM THE MERE',
        bran: 'BRAN THE FERRYMAN',
        piper: 'PIPER, WHO PLAYED AT EVERY BURIAL BUT HIS',
        hob: 'HOB, WHO DUG HERE BEFORE YOU',
        cormac: 'CORMAC, WHO WAS NOT ALLOWED A STONE',
    },

    // The villagers, behind their shutters
    spoken: (line: string) => `"${line}"`,
    noAnswer: 'The window is dark. Nothing answers.',
    villagers: {
        goBack: {
            first: 'Go back to your graves, child. The dark is not for walking in.',
            manor: 'Something is quieter tonight. I do not trust it, child. But I thank you for it.',
            tower: 'The dark is thinner, child. I can see my own hand in it.',
        },
        cockCrow: {
            first: 'Three nights? Thirty? The cock has not crowed since the graves opened.',
            manor: 'Still no cock-crow. But the dog has come out from under the bed.',
            tower: 'I saw a grey line over the hill. It went away again. But I saw it.',
        },
        fennsFriend: {
            first: 'Fenn went to the barrow field with his axe. What came back had his coat on.',
            manor: 'So that is Fenn in the ground again. He mended my roof once. Thank you.',
            tower: 'Two of them down. Fenn would have shaken your hand.',
        },
        oldSayings: {
            first: 'The old keeper said: what is taken from a grave must go back in it.',
            manor: 'The old keeper said: the dead keep a road of their own, and only their hour shows it.',
            tower: 'The old keeper said: a grave lantern burns what a spade cannot cut.',
        },
        manorWatcher: {
            first: 'I saw the manor lit, out on the mere. There is no bridge. There never was.',
            manor: 'The manor is lit again. Ring the hour bell, and then look out over the mere.',
            tower: 'The manor is dark. For once I am glad to see nothing out there.',
        },
        mothersTales: {
            first: 'When the hour bell rang at night, my mother hid us. The dead have an hour too.',
            manor: 'My mother spoke of stones across the mere, dry in the dead hour and drowned in ours.',
            tower: 'My mother would have liked you. She would not have let you in, but she would have liked you.',
        },
        whereIsHe: {
            first: "You are the keeper's apprentice. Where is he? Who is minding the dead?",
            manor: 'The keeper went out to the mere, after the lord. He had his candle with him.',
            tower: "A keeper's work, that, and done well. Go careful on the hill.",
        },
        theSinger: {
            first: 'Something sings in the bell tower. Do not listen to the end of the song.',
            manor: 'It sings louder now, up in the tower. Nobody gets by those thorns without a flame.',
            tower: 'There is only the singer left. Go up the hill to the tower, and take your lantern.',
        },
        baker: {
            first: 'They went to the chapel, next door. They did not come back for their bread.',
            manor: 'I have taken one chair away from the door. Only the one.',
            tower: 'I have baked. There is nobody to eat it yet. Come by at dawn.',
        },
        softEarth: {
            first: 'Dig where the earth is soft and you will find who we forgot.',
            manor: 'You put Fenn back. Find the rest of us too. Dig where the earth is soft.',
            tower: 'When it is light I will come out, and read every name you dug up.',
        },
        theRing: {
            first: 'Lord Mourne was buried with his ring on. I hear it is on a hand again.',
            manor: 'Mourne walks his hall, out on the mere. He cannot bear a lit candle, they say.',
            tower: 'The ring is back in the ground? Then pile the earth high.',
        },
        marshRoad: {
            first: 'We barred the marsh road. What walks there walks only in the dead hour.',
            manor: 'There are lights on the marsh road in the dead hour, and nobody carrying them.',
            tower: 'When this is done we will open the marsh road again. You first.',
        },
        theHammer: {
            first: 'A bell wants a hammer. The keeper kept his where the old kings lie.',
            manor: "I heard the keeper's hammer ring. Strike the hour bell with it, in the square, and see who wakes.",
            tower: 'There is a bell on every floor of the tower, and you have the hammer for them.',
        },
        aCandle: {
            first: 'Light a candle for me, if you find the dawn.',
            manor: 'One candle, then. I saw it from here.',
            tower: 'Two candles. I have started to count the hours again.',
        },
        atTheDoor: {
            first: "It scratched at the door all night. It had a dog's patience.",
            manor: 'Nothing at the door tonight. I keep listening for it all the same.',
            tower: 'I opened the shutter a crack. The air is sweet. Do not tell the others.',
        },
        isoldesKin: {
            first: 'My Isolde rang that bell forty years. Now she will not let it ring.',
            manor: 'My Isolde is still up in the tower. The thorns have grown over her door.',
            tower: 'Go up the hill, and let my Isolde rest. Bring her comb home to her grave.',
        },
        hush: {
            first: 'Hush. Hush. It hears the shutters.',
            manor: 'It does not hear the shutters any more. Something else does.',
            tower: 'Hush. No, listen. There is only the one voice left.',
        },
        innkeeper: {
            first: 'No beds. No ale. Go and bury something, gravedigger.',
            manor: 'Still no ale. But I will leave the lamp lit for you, gravedigger.',
            tower: 'Two in the ground. Bury the third, and the first ale is yours.',
        },
    } satisfies Record<string, Villager>,
};
