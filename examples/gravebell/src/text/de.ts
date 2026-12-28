import { en } from './en';

export const de: typeof en = {
    language: 'Deutsch',
    swingKey: 'Leertaste',
    swingSign: '␣',

    nightWillNotEnd: 'Die Nacht will nicht enden',
    continue: 'FORTSETZEN',
    newGame: 'NEUES SPIEL',
    options: 'OPTIONEN',
    done: 'FERTIG',
    sound: 'TÖNE',
    music: 'MUSIK',
    howTo: 'Pfeiltasten oder WASD: gehen, Leertaste: zuschlagen, P: Pause',
    howToTouch: 'Links ziehen, um zu gehen, Z schwingt den Spaten',
    bestNight: (time) => `Beste Nacht: ${time}`,
    bestNightKeeper: (time) => `Beste Nacht: ${time}, Wärter gefunden`,
    dawn: 'MORGEN',
    nightOver: 'Die Gravebell läutet, und die Nacht ist vorbei',
    yourTime: (time) => `Deine Zeit: ${time}`,
    newBest: 'Deine beste Nacht!',
    lostNames: (found, all) => `Verlorene Namen: ${found} von ${all}`,
    keeperHome: 'Der Wärter ist daheim',
    keeperMissing: 'Der Wärter fehlt noch immer',
    pressKey: 'Drücke die Leertaste',
    tap: 'Tippen',

    paused: 'PAUSE',
    resume: 'WEITER',
    ledger: 'GRÄBERBUCH',
    controls: 'STEUERUNG',
    quitToTitle: 'ZUM TITEL',
    menuKeys: 'Leertaste wählen   X zurück',
    back: 'ZURÜCK',
    stay: 'BLEIBEN',
    quit: 'BEENDEN',
    quitKept:
        'Zum Titel zurück? FORTSETZEN bringt dich dorthin, wo die Nacht zuletzt gespeichert wurde.',
    quitLost: 'Zum Titel zurück? Diese Nacht hat gerade erst begonnen und ist nicht gespeichert.',

    does: {
        walk: 'Gehen',
        swing: 'Schlagen',
        ring: 'Glocke läuten',
        pause: 'Pause',
        music: 'Musik',
    },
    keys: { walk: 'Pfeile, WASD', swing: 'Leertaste', music: 'M' },
    pad: 'Kreuz',
    fingers: {
        walk: 'Links ziehen',
        swing: 'Z rechts',
        ring: 'X rechts',
        pause: 'Die Balken oben',
    },

    keepersLedger: 'DAS GRÄBERBUCH',
    risen: [
        'Der Werwolf, im Hügelgrab',
        'Lord Mourne, im Herrenhaus',
        'Die Banshee, im Glockenturm',
    ],
    graves: { open: 'geht noch um', held: 'zu begraben', filled: 'ruht' },
    next: {
        spade: 'Dein Spaten steht an der Tür der Hütte. Nimm ihn mit, bevor du gehst.',
        bury: [
            'Du hast den Reißzahn. Er gehört Aldous Fenn, in das linke der drei Gräber. Sie liegen auf dem unteren Friedhof, gleich nördlich der Hütte.',
            'Du hast den Siegelring. Er gehört Lord Mourne, in das mittlere der drei Gräber. Sie liegen auf dem unteren Friedhof, gleich nördlich der Hütte.',
            'Du hast den Silberkamm. Er gehört Isolde Vane, in das rechte der drei Gräber. Sie liegen auf dem unteren Friedhof, gleich nördlich der Hütte.',
        ],
        hammer: 'Der Glockenhammer des Wärters liegt bei den alten Königen, im Hügelgrab. Folge der Straße von der Glocke auf dem Platz nach Westen bis ans Ende.',
        werewolf:
            'Der Werwolf haust im Hügelgrab, am Westende der Dorfstraße, hinter einem großen Schloss. Der große Schlüssel dazu liegt bei den alten Königen.',
        mere: 'Lord Mourne ist daheim in seinem Herrenhaus, draußen auf dem See im Osten. Die Steine hinüber sind nur in der Stunde der Toten trocken: Läute die Glocke auf dem Platz, um die Stunde zu wenden.',
        mourne: 'Lord Mourne wartet in der Halle seines Herrenhauses, hinter einem großen Schloss. Er erträgt keinen hellen Raum, und du trägst eine Flamme.',
        briar: 'Die Banshee singt im Glockenturm, auf dem Hügel nördlich des Platzes. Schwarze Dornen versperren die Tür, und deine Laterne verbrennt Dornen.',
        banshee:
            'Die Banshee singt oben im Glockenturm. Manche Treppen stehen in der Stunde der Lebenden, manche in der Stunde der Toten. Die Glocken wenden die eine zur anderen.',
        done: 'Alle drei Gräber sind gefüllt.',
    },

    skip: 'X: überspringen',
    skipTouch: 'ÜBERSPRINGEN',
    turnPage: 'Leertaste: weiter',
    turnPageTouch: 'Tippen: weiter',
    begin: 'Leertaste: beginnen',
    beginTouch: 'Tippen: beginnen',
    pages: {
        village: {
            title: 'MOURNWICK',
            says: 'Über das Dorf Mournwick ist eine große Finsternis gekommen. Endlose Schrecken suchen die Bewohner heim, denn etwas Böses wurde ausgegraben.',
        },
        graves: {
            title: 'DIE NACHT WILL NICHT ENDEN',
            says: 'Drei Gräber auf dem unteren Friedhof stehen offen, und was aus ihnen stieg, hält den Morgen fern.',
        },
        rose: {
            title: 'WAS AUFERSTAND',
            says: 'Diese Wesen haben genommen, was mit ihnen begraben war: einen Reißzahn, einen Siegelring und einen Silberkamm. Alles muss zurück in sein Grab, sonst kommt der Morgen nie wieder.',
        },
        task: {
            title: 'WAS DU TUN MUSST',
            says: 'Du bist der Lehrling des Friedhofswärters, und der Wärter ist verschwunden. Bring jedes Wesen zu Fall, nimm, was es zurücklässt, und begrabe es im richtigen Grab.',
        },
        only: {
            title: '',
            says: 'Nur du kannst die ewige Finsternis beenden\nund das Dorf zurück ans Licht bringen.',
        },
        before: {
            title: 'BEVOR DU GEHST',
            says: 'Dein Spaten steht an der Tür der Hütte. Die Zeit läuft, sobald du hinausgehst.',
        },
    },
    names: ['Der Werwolf', 'Lord Mourne', 'Die Banshee'],
    places: ['im Hügelgrab', 'in seinem Herrenhaus', 'im Glockenturm'],
    firstKeys: [
        ['Pfeiltasten', 'oder WASD: gehen'],
        ['Leertaste', 'Spaten schwingen, lesen, reden, öffnen'],
        ['X', 'der Glockenhammer, sobald du ihn findest'],
        ['P', 'Pause, und das Gräberbuch lesen'],
        ['M', 'Musik aus oder an'],
    ],
    firstTouch: [
        ['Ziehen', 'links auf dem Bildschirm: gehen'],
        ['Z', 'Spaten schwingen, lesen, reden, öffnen'],
        ['X', 'der Glockenhammer, sobald du ihn findest'],
        ['Balken', 'oben: Pause, und das Gräberbuch lesen'],
    ],
    candles: 'deine Kerzen: ein Treffer löscht eine',

    walkHint: 'Gehen: Pfeiltasten oder WASD',
    walkHintTouch: 'Links ziehen, um zu gehen',
    spadeTaken: (key) => `Der Spaten. ${key}: zuschlagen`,
    lidTurns: 'Der Deckel wehrt den Schlag ab. Geh um ihn herum',
    bellTurns: 'Die Glocke wehrt den Schlag ab',
    bellTurnsRing: 'Die Glocke wehrt den Schlag ab. X: läute sie',
    lever: 'Der Hebel kippt. Weit weg schleift Eisen über Stein',
    sconceLit: 'Der Leuchter fängt Feuer, und das Dunkel weicht',
    sconcesLit: (lit, all) => `${lit} von ${all} brennen`,
    allLit: 'Kein Dunkel bleibt ihm mehr. Schlag zu!',
    briarBurns: 'Die Dornen verbrennen zu Asche',
    websBurn: 'Die Spinnweben verbrennen',
    briarNoSpade: 'Schwarze Dornen, dicht verwachsen. Ein Spaten hilft hier nicht',
    briarNoFlame: 'Schwarze Dornen, dicht verwachsen. Man müsste sie verbrennen',
    briarBurnIt: (key) => `Schwarze Dornen, dicht verwachsen. ${key}: verbrennen`,
    towerNoSpade: 'Schwarze Dornen vor der Tür des Turms. Ein Spaten hilft hier nicht',
    towerNoFlame: 'Schwarze Dornen vor der Tür des Turms. Man müsste sie verbrennen',
    towerBurnIt: (key) => `Schwarze Dornen vor der Tür des Turms. ${key}: verbrennen`,
    websNoSpade: 'Spinnweben, dick wie ein Leichentuch. Ein Spaten hilft hier nicht',
    websNoFlame: 'Spinnweben, dick wie ein Leichentuch. Man müsste sie verbrennen',
    websBurnIt: (key) => `Spinnweben, dick wie ein Leichentuch. ${key}: verbrennen`,
    crackFalls: 'Der rissige Stein stürzt ein',
    crackRing: 'Rissiger Stein. X: läute ihn nieder',
    crackLook: 'Der Stein ist ganz durchgerissen',
    deadHour: 'Die Stunde der Toten',
    wakingHour: 'Die Stunde der Lebenden',
    weedsCut: (key) => `Dichtes Unkraut. ${key}: Spaten schwingen`,
    weeds: 'Dichtes Unkraut. Ein Spaten käme hindurch',
    drowned: 'In dieser Stunde liegen die Steine zu tief im Wasser',
    drownedBell:
        'In dieser Stunde liegen die Steine zu tief im Wasser. Die Glocke auf dem Platz wendet sie',
    keyTurns: 'Der Schlüssel dreht sich, und die Tür geht auf',
    greatKeyTurns: 'Der große Schlüssel dreht sich',
    locked: 'Verschlossen. Hier fehlt ein Schlüssel',
    greatLock: 'Ein großes Schloss, eiskalt. Hier fehlt ein großer Schlüssel',
    bars: 'Eisenstäbe. Irgendetwas muss sie heben',
    aKey: 'Ein Schlüssel',
    aGreatKey: 'Ein großer Schlüssel, schwer und kalt',
    onlyEarth: 'Nichts als Erde',
    wrongGrave: 'Was du trägst, stammt nicht aus diesem Grab',
    openGrave: 'Ein offenes Grab. Es liegt nichts darin',
    gravebellTolls: 'Die Gravebell läutet',
    wolfReels: 'Er taumelt. Schlag zu!',
    wolfHitsBell: 'Er rennt gegen die Glocke und taumelt. Schlag zu!',
    wolfTooFast: 'Zu schnell für den Spaten. Läute die Glocke, wenn er losstürmt',
    sconceOut: 'Ein Leuchter erlischt, und er ist wieder Fledermäuse und Dunkel',
    onlyBats: 'Der Spaten trifft nur Fledermäuse und Dunkel. Zünde die Leuchter an',
    songBreaksFlesh: 'Ihr Lied bricht. In der Stunde der Lebenden ist sie aus Fleisch: Schlag zu!',
    songBreaksSpirit: 'Ihr Lied bricht. Jetzt ist sie ein Geist. X: der Hammer, dicht bei ihr',
    wails: 'Sie heult. Läute eine Glocke!',
    wailThrows: 'Ihr Heulen wirft dich zurück. X: übertöne es mit einer Glocke',
    wailThrough: 'Das Heulen geht durch dich hindurch',
    sheSings: 'Nichts erreicht sie, solange sie singt. Läute eine Glocke',
    spadeThrough: 'Der Spaten geht durch sie hindurch. X: der Hammer, dicht bei ihr',
    noPeal: (key) => `In der Stunde der Lebenden trifft sie kein Klang. ${key}: zuschlagen`,

    hourBell:
        'Die Stundenglocke. Sie braucht einen Hammer, und ein Spaten ist kein Hammer. Der Wärter ließ seinen bei den alten Königen.',
    oldBell: 'Eine Glocke, grün vor Alter. Sie braucht einen Hammer.',
    noFlame: 'Ein Leuchter mit kalter Kerze. Du hast keine Flamme, um sie anzuzünden.',
    empty: 'Leer.',
    shut: 'Es geht nicht auf.',
    flame: 'Eine Flamme zum Behalten.',
    wakeInBed:
        'Du erwachst im Bett des Wärters, durchgefroren bis auf die Knochen. An den Rückweg erinnerst du dich nicht.',
    wakeInLoft:
        'Du erwachst auf den Dielen der Glockenstube, unter der Gravebell. An den Aufstieg erinnerst du dich nicht.',
    wakeByDoor: 'Du erwachst auf dem kalten Boden beim Ausgang, die Nachtluft im Gesicht.',
    plate: (name, found, all) =>
        `Eine Tafel in der Erde: ${name}. Das sind ${found} von ${all}, die das Dorf verloren hat.`,
    falls: [
        'Der Werwolf fällt und ist ein Mann in einem zerrissenen Mantel, und dann ist da niemand mehr. Sein Reißzahn liegt im Staub. Du hebst ihn auf: Er will in sein Grab. Draußen im Dorf wird die Nacht tiefer.',
        'Lord Mourne fällt und ist Staub in einem feinen Rock, und dann ist der Rock leer. Sein Siegelring rollt über die Dielen. Du hebst ihn auf: Er will in sein Grab. Draußen im Dorf wird die Nacht tiefer.',
        'Das Lied bricht, und die Banshee ist ein Mädchen in einem grauen Kleid, und dann nur noch das Kleid. Ihr Silberkamm klirrt auf die Dielen. Du hebst ihn auf: Er will in sein Grab. Draußen im Dorf ist die Nacht am tiefsten.',
    ],
    laid: [
        'Du legst den Reißzahn ins Grab und schaufelst es zu.',
        'Du legst den Siegelring ins Grab und schaufelst es zu.',
        'Du legst den Silberkamm ins Grab und schaufelst es zu.',
    ],
    sighs: 'Unter der Erde seufzt etwas und ist still.',
    gravesShut: (count) =>
        count === 1 ? 'Eins von drei Gräbern ist zu.' : `${count} von drei Gräbern sind zu.`,
    lastShut:
        'Das dritte Grab ist zu. Oben auf dem Hügel beginnt eine Glocke zu läuten, die keine Hand berührt.',
    candleMore: 'Eine Kerze mehr brennt für dich.',
    stirs: {
        barrow: 'Draußen auf dem Hügelgräberfeld, im Westen, heult etwas.',
        manor: 'Jenseits des Sees werden die Fenster des Herrenhauses hell. Auf dem Platz summt die Stundenglocke, und keine Hand hat sie berührt.',
        tower: 'Oben auf dem Hügel, im Glockenturm, wird der Gesang lauter.',
    },

    epitaphs: [
        'MARGERY PELL. SIE HIELT BIENEN.',
        'JOSIAH CRANE. ZUR RUHE GEGANGEN, UND FROH DARÜBER.',
        'ANNE, FRAU DES MÜLLERS. DAS RAD DREHT SICH OHNE SIE.',
        'THOMAS REDD, NEUN JAHRE ALT. DER SEE NAHM IHN.',
        'WITWE HARKNESS. SIE ÜBERLEBTE DREI MÄNNER UND EINEN FLUCH.',
        'Der Name ist verwittert. Den Rest hat das Moos.',
        'EZRA BLOUNT, FRIEDHOFSWÄRTER. DIESES GRUB ER SELBST.',
        'SCHLAFE, UND STEH NICHT AUF.',
        'ABEL TURNER. ER LÄUTETE DIE GLOCKE DEN GANZEN GROSSEN FROST HINDURCH.',
        'EIN SOLDAT AUS KEINEM LAND, DAS WIR KENNEN.',
        'MERCY DUNN. SIE WAR GUT ZU DEN TOTEN.',
        'DIE ALTE NAN. SIE SAGTE, SO WÜRDE ES KOMMEN.',
    ],

    things: {
        stoneFenn:
            'ALDOUS FENN, HOLZFÄLLER. ER GING AUF DAS HÜGELGRÄBERFELD UND KAM KALT NACH HAUSE.',
        stoneMourne: 'EDRIC, LORD MOURNE. ER GAB DEM DORF SEINE GLOCKE UND NAHM SEINEN ZEHNTEN.',
        stoneIsolde: 'ISOLDE VANE, GLÖCKNERIN. SIE SANG DIE TOTEN ZUR RUHE.',
        slab: 'Eine Platte ohne Namen. Sie ist kalt, und etwas wärmer, als sie sein sollte.',
        signVillage: 'MOURNWICK. Süden: der untere Friedhof.',
        signWest: 'Westen: das Hügelgräberfeld. Lasst die alten Könige schlafen.',
        signEast: 'Osten: Blackmere. Keine Fähre.',
        signNorth: 'Norden: die Kapelle und die Gravebell.',
        signMere: 'BLACKMERE. Das Herrenhaus empfängt keine Gäste.',
        signBarrow: 'DAS HÜGELGRAB. Hier liegen die Ersten von uns.',
        signMarsh: 'Die Moorstraße ist gesperrt, auf Befehl der Wache.',
        barred: 'Von innen verriegelt.',
        innShut: 'ZUR GEHÄNGTEN GLOCKE. Das Wirtshaus ist zu, und das Schild knarrt.',
        barrowMouth: 'Ein kalter Hauch kommt aus dem Hügel, und ein Geruch nach nassem Hund.',

        ledger: 'Das Gräberbuch des Wärters. Die letzte Zeile: DREI OFFEN. ICH BRINGE SIE ZURÜCK. Du führst es für ihn, bis er daheim ist: Du öffnest es in der Pause.',
        keeperHome:
            'Der Wärter schürt das Feuer und zündet deine Kerzen daran an. „Geh nur. Ich lasse es brennen.“',
        breadNote:
            'Hart gewordenes Brot und ein Zettel: WIR SIND IN DER KAPELLE. VERRIEGLE DIE TÜR HINTER DIR.',
        houseFlame:
            'Eine Kerze, die für jemanden brennt, der nicht heimkam. Ihre Flamme gehört dir.',
        burialBook:
            'Das Totenbuch. DIE GRAVEBELL LÄUTET EINMAL FÜR JEDEN VON UNS, DER ZUR RUHE GEHT. Drei Namen sind durchgestrichen.',
        nailedLid: 'Der Deckel ist von außen zugenagelt. Gut.',

        barrowStone: 'HIER LIEGEN DIE ERSTEN VON UNS. KEINE GLOCKE SOLL SIE WECKEN.',
        hammerChest:
            'Der Glockenhammer der Wärter. Eine Glocke will geschlagen werden, eine rissige Wand auch. X schwingt ihn.',
        kingsCoffin:
            'Der Sarg eines Königs, älter als das Dorf. Der Deckel ist zerkratzt, von innen.',
        axe: 'Die Axt eines Holzfällers, der Stiel durchgebissen. Auf der Klinge ist das Zeichen von Aldous Fenn.',

        portraitMourne:
            'EDRIC, LORD MOURNE. Der Maler gab ihm keinen Schatten, und hatte recht damit.',
        portraitLady: 'Eine Dame des Hauses. Ihr Gesicht wurde aus der Leinwand geschnitten.',
        portraitHunt:
            'Eine Jagd auf dem Hügelgräberfeld. Ein Reiter blickt aus dem Bild, auf dich.',
        portraitVillage: 'Das Dorf vom Hügel aus, bevor der Turm eine Glocke hatte.',
        cup: 'Ein Kelch, dunkel bis zum Rand. Es ist kein Wein.',
        emptyCup: 'Noch ein Kelch. Dieser ist leer und sauber ausgeleckt.',
        cellarNote:
            'Mit Kreide auf einer Kiste an der Kellertreppe: DIE LAMPEN UNTEN ERLOSCHEN IN DER NACHT, ALS DER HERR HEIMKAM. WAS DORT UNTEN IST, HASST DIE FLAMME.',
        lanternChest: (key) =>
            `Eine Grablaterne, wie man sie auf einem frischen Grab brennen lässt. In deiner Hand geht sie von selbst an. Was im Dunkeln lebt, kommt ihr nicht nahe, und sie zündet Leuchter an und verbrennt Spinnweben. ${key}: benutze sie an dem, was vor dir ist.`,
        keeperFound:
            'Der Wärter! Mager und kalt, aber am Leben. „Ich kam wegen der drei, und er kam wegen mir. Geh und bring es zu Ende. Ich gehe heim und hüte das Feuer.“ Er gibt dir seine eigene Kerze: eine Kerze mehr.',
        stain: 'Ein Fleck auf den Steinplatten, längst trocken. Etwas wurde hier entlanggeschleift, zu der rissigen Wand.',
        coffinAlaric: 'ALARIC MOURNE. ER BAUTE DAS HAUS AUF DEM WASSER, DAMIT NICHTS HERÜBERKÄME.',
        coffinMaud: 'MAUD MOURNE. SIE BAT UM EIN GRAB IM DORF, UND BEKAM ES NICHT.',
        coffinEmpty: 'Dieser ist leer. Auf der Tafel steht EDRIC, und der Deckel liegt am Boden.',
        coffinMourne:
            'Sein Sarg. Er ist mit Erde ausgelegt, und die Erde stammt von deinem eigenen Friedhof.',
        daybook:
            'Das Tagebuch von Lord Mourne, aufgeschlagen auf der letzten Seite: ICH ERTRAGE KEINEN HELLEN RAUM. DIE LEUCHTER IN MEINER HALLE SOLLEN KALT BLEIBEN, ALLE VIER, UND WEHE DER HAND, DIE SIE ANZÜNDET.',
        readingFlame:
            'Eine Lesekerze, die in all den Jahren nicht heruntergebrannt ist. Ihre Flamme gehört dir.',

        carving:
            'In den Stein am Treppenhaus gehauen: WO DIE LEBENDEN STEIGEN, KÖNNEN ES DIE TOTEN NICHT, UND WO DIE TOTEN STEIGEN, KÖNNEN ES DIE LEBENDEN NICHT. LÄUTE, UND STEIG.',
        rope: 'Ein Glockenseil, weit oben abgeschnitten. Wer hier zuletzt läutete, wollte nicht, dass es noch einmal jemand tut.',
        scratches: 'Striche, Hunderte davon, und darunter: JETZT SINGT SIE ZU JEDER STUNDE.',
        hook: 'Ein Haken für den Schlüssel zur Glockenstube. Die Glöckner hängten ihn dorthin, wo kein Schlafwandler hinkommt.',
        gravebell:
            'DIE GRAVEBELL. Sie läutete jeden im Dorf ins Grab, und danach den Morgen ein. Seit die Nacht begann, schweigt sie, und kein Hammer wird das ändern: Sie wartet auf drei Gräber.',
        ringersFlame:
            'Die Kerze eines Glöckners, die noch in ihrer Nische brennt. Ihre Flamme gehört dir.',
        hatch: 'Die Leiter der Glöckner, außen am Turm hinab bis zur Tür.',
    },

    plates: {
        tam: 'TAM, EIN VIEHTREIBER',
        maud: 'SCHWESTER MAUD',
        king: 'EIN KÖNIG, DER NAME VERWITTERT',
        wenna: 'DIE ALTE WENNA, DIE DEN WALD KANNTE',
        child: 'EIN KIND, NOCH OHNE NAMEN',
        jory: 'JORY THATCHER',
        stranger: 'EIN FREMDER, AN DEN KLIPPEN GEFUNDEN',
        elspeth: 'ELSPETH, DIE NICHT VOM SEE HEIMKAM',
        bran: 'BRAN, DER FÄHRMANN',
        piper: 'PIPER, DER BEI JEDEM BEGRÄBNIS SPIELTE, NUR NICHT BEI SEINEM',
        hob: 'HOB, DER VOR DIR HIER GRUB',
        cormac: 'CORMAC, DEM MAN KEINEN STEIN GÖNNTE',
    },

    spoken: (line) => `„${line}“`,
    noAnswer: 'Das Fenster ist dunkel. Nichts antwortet.',
    villagers: {
        goBack: {
            first: 'Geh zurück zu deinen Gräbern, Kind. In diesem Dunkel geht man nicht umher.',
            manor: 'Etwas ist stiller heute Nacht. Ich traue dem nicht, Kind. Aber ich danke dir dafür.',
            tower: 'Das Dunkel ist dünner, Kind. Ich sehe meine eigene Hand darin.',
        },
        cockCrow: {
            first: 'Drei Nächte? Dreißig? Seit die Gräber offen sind, hat kein Hahn gekräht.',
            manor: 'Noch immer kein Hahnenschrei. Aber der Hund ist unter dem Bett hervorgekommen.',
            tower: 'Ich sah einen grauen Streifen über dem Hügel. Er verschwand wieder. Aber ich sah ihn.',
        },
        fennsFriend: {
            first: 'Fenn ging mit seiner Axt auf das Hügelgräberfeld. Was zurückkam, trug seinen Mantel.',
            manor: 'Also liegt Fenn wieder unter der Erde. Er hat mir mal das Dach geflickt. Danke.',
            tower: 'Zwei sind erledigt. Fenn hätte dir die Hand geschüttelt.',
        },
        oldSayings: {
            first: 'Der alte Wärter sagte: Was man aus einem Grab nimmt, muss wieder hinein.',
            manor: 'Der alte Wärter sagte: Die Toten haben ihren eigenen Weg, und nur ihre Stunde zeigt ihn.',
            tower: 'Der alte Wärter sagte: Eine Grablaterne verbrennt, was kein Spaten schneidet.',
        },
        manorWatcher: {
            first: 'Ich sah Licht im Herrenhaus, draußen auf dem See. Es gibt keine Brücke. Es gab nie eine.',
            manor: 'Im Herrenhaus brennt wieder Licht. Läute die Stundenglocke, und dann schau auf den See.',
            tower: 'Das Herrenhaus ist dunkel. Einmal bin ich froh, dort draußen nichts zu sehen.',
        },
        mothersTales: {
            first: 'Läutete nachts die Stundenglocke, versteckte uns meine Mutter. Auch die Toten haben eine Stunde.',
            manor: 'Meine Mutter sprach von Steinen im See, trocken in der Stunde der Toten und versunken in unserer.',
            tower: 'Meine Mutter hätte dich gemocht. Hereingelassen hätte sie dich nicht, aber gemocht hätte sie dich.',
        },
        whereIsHe: {
            first: 'Du bist der Lehrling des Wärters. Wo ist er? Wer wacht über die Toten?',
            manor: 'Der Wärter ging hinaus zum See, dem Lord nach. Seine Kerze hatte er dabei.',
            tower: 'Das ist Wärterarbeit, und gut gemacht. Sei vorsichtig auf dem Hügel.',
        },
        theSinger: {
            first: 'Etwas singt im Glockenturm. Hör das Lied nicht bis zum Ende an.',
            manor: 'Es singt jetzt lauter, oben im Turm. Ohne Flamme kommt keiner an diesen Dornen vorbei.',
            tower: 'Nur die Sängerin ist noch übrig. Geh den Hügel hinauf zum Turm, und nimm die Laterne mit.',
        },
        baker: {
            first: 'Sie gingen in die Kapelle, nebenan. Ihr Brot haben sie nicht mehr geholt.',
            manor: 'Ich habe einen Stuhl von der Tür weggenommen. Nur den einen.',
            tower: 'Ich habe gebacken. Noch ist keiner da, der es isst. Komm im Morgengrauen vorbei.',
        },
        softEarth: {
            first: 'Grab, wo die Erde weich ist, und du findest, wen wir vergessen haben.',
            manor: 'Du hast Fenn zurückgebracht. Finde auch die anderen. Grab, wo die Erde weich ist.',
            tower: 'Wenn es hell ist, komme ich heraus und lese jeden Namen, den du ausgegraben hast.',
        },
        theRing: {
            first: 'Lord Mourne wurde mit seinem Ring begraben. Man sagt, er steckt wieder an einer Hand.',
            manor: 'Mourne geht in seiner Halle um, draußen auf dem See. Er erträgt keine Kerze, heißt es.',
            tower: 'Der Ring ist wieder unter der Erde? Dann häuf sie hoch auf.',
        },
        marshRoad: {
            first: 'Wir haben die Moorstraße gesperrt. Was dort geht, geht nur in der Stunde der Toten.',
            manor: 'In der Stunde der Toten sind Lichter auf der Moorstraße, und keiner, der sie trägt.',
            tower: 'Wenn das vorbei ist, öffnen wir die Moorstraße wieder. Du zuerst.',
        },
        theHammer: {
            first: 'Eine Glocke braucht einen Hammer. Der Wärter ließ seinen bei den alten Königen.',
            manor: 'Ich hörte den Hammer des Wärters. Schlag damit die Stundenglocke auf dem Platz, und sieh, wer erwacht.',
            tower: 'In jedem Stockwerk des Turms hängt eine Glocke, und du hast den Hammer dafür.',
        },
        aCandle: {
            first: 'Zünde eine Kerze für mich an, wenn du den Morgen findest.',
            manor: 'Eine Kerze also. Ich habe sie von hier gesehen.',
            tower: 'Zwei Kerzen. Ich zähle wieder die Stunden.',
        },
        atTheDoor: {
            first: 'Es kratzte die ganze Nacht an der Tür. Es hatte die Geduld eines Hundes.',
            manor: 'Heute Nacht ist nichts an der Tür. Ich horche trotzdem.',
            tower: 'Ich habe den Laden einen Spalt geöffnet. Die Luft ist mild. Sag es nicht den anderen.',
        },
        isoldesKin: {
            first: 'Meine Isolde läutete diese Glocke vierzig Jahre. Jetzt lässt sie sie nicht mehr läuten.',
            manor: 'Meine Isolde ist noch immer oben im Turm. Die Dornen haben ihre Tür überwuchert.',
            tower: 'Geh den Hügel hinauf und lass meine Isolde ruhen. Bring ihren Kamm heim in ihr Grab.',
        },
        hush: {
            first: 'Still. Still. Es hört die Fensterläden.',
            manor: 'Es hört die Läden nicht mehr. Etwas anderes schon.',
            tower: 'Still. Nein, horch. Da ist nur noch die eine Stimme.',
        },
        innkeeper: {
            first: 'Keine Betten. Kein Bier. Geh und begrab etwas, Totengräber.',
            manor: 'Noch immer kein Bier. Aber ich lasse dir die Lampe brennen, Totengräber.',
            tower: 'Zwei unter der Erde. Begrab die Dritte, und das erste Bier geht auf mich.',
        },
    },
};
