import { en } from './en';

export const fr: typeof en = {
    language: 'Français',
    swingKey: 'Espace',
    swingSign: '␣',

    nightWillNotEnd: 'La nuit ne finit pas',
    continue: 'CONTINUER',
    newGame: 'NOUVELLE PARTIE',
    options: 'OPTIONS',
    done: 'TERMINÉ',
    sound: 'SONS',
    music: 'MUSIQUE',
    howTo: 'Flèches pour marcher, Espace pour frapper, P pour la pause',
    howToTouch: 'Glissez à gauche pour marcher, Z pour frapper de la pelle',
    bestNight: (time) => `Meilleure nuit\u00a0: ${time}`,
    bestNightKeeper: (time) => `Meilleure nuit\u00a0: ${time}, gardien retrouvé`,
    dawn: 'L’AUBE',
    nightOver: 'La Gravebell sonne, et la nuit est finie',
    yourTime: (time) => `Votre temps\u00a0: ${time}`,
    newBest: 'Votre meilleure nuit\u00a0!',
    lostNames: (found, all) => `Noms perdus\u00a0: ${found} sur ${all}`,
    keeperHome: 'Le gardien est rentré',
    keeperMissing: 'Le gardien est introuvable',
    pressKey: 'Appuyez sur Espace',
    tap: 'Touchez',

    paused: 'PAUSE',
    resume: 'REPRENDRE',
    ledger: 'REGISTRE',
    controls: 'COMMANDES',
    quitToTitle: 'ÉCRAN-TITRE',
    menuKeys: 'Espace choisir   X retour',
    back: 'RETOUR',
    stay: 'RESTER',
    quit: 'QUITTER',
    quitKept:
        'Revenir à l’écran-titre\u00a0? CONTINUER vous ramène là où la nuit a été gardée pour la dernière fois.',
    quitLost: 'Revenir à l’écran-titre\u00a0? Cette nuit commence à peine, et n’est pas gardée.',

    does: {
        walk: 'Marcher',
        swing: 'Frapper, agir',
        ring: 'Sonner',
        pause: 'Pause',
        music: 'Musique',
    },
    // The M key has another letter on a French keyboard. The pause box turns the music off too
    keys: { walk: 'Flèches', swing: 'Espace', music: '' },
    pad: 'Croix',
    fingers: {
        walk: 'Glisser à gauche',
        swing: 'Z à droite',
        ring: 'X à droite',
        pause: 'Les barres en haut',
    },

    keepersLedger: 'LE REGISTRE DU GARDIEN',
    risen: [
        'Le Loup-garou, dans le Tumulus',
        'Lord Mourne, dans son manoir',
        'La Banshee, dans le clocher',
    ],
    graves: { open: 'rôde encore', held: 'à enterrer', filled: 'repose en paix' },
    next: {
        spade: 'Votre pelle est à la porte de la cabane. Prenez-la avant de partir.',
        bury: [
            'Vous avez le croc. Il revient à Aldous Fenn, dans la tombe de gauche. Les trois tombes sont au cimetière du bas, juste au nord de la cabane.',
            'Vous avez la chevalière. Elle revient à Lord Mourne, dans la tombe du milieu. Les trois tombes sont au cimetière du bas, juste au nord de la cabane.',
            'Vous avez le peigne d’argent. Il revient à Isolde Vane, dans la tombe de droite. Les trois tombes sont au cimetière du bas, juste au nord de la cabane.',
        ],
        hammer: 'Le marteau de sonneur du gardien est chez les vieux rois, dans le Tumulus. Depuis la cloche de la place, suivez la route vers l’ouest jusqu’au bout.',
        werewolf:
            'Le Loup-garou a sa tanière dans le Tumulus, au bout ouest de la route du village, derrière une grande serrure. Sa grande clé est parmi les vieux rois.',
        mere: 'Lord Mourne est chez lui, dans son manoir, sur l’étang à l’est. Les pierres qui y mènent ne sont à sec qu’à l’heure des morts\u00a0: sonnez la cloche de la place pour changer l’heure.',
        mourne: 'Lord Mourne attend dans la grande salle de son manoir, derrière une grande serrure. Il ne supporte pas une pièce éclairée, et vous portez une flamme.',
        briar: 'La Banshee chante dans le clocher, sur la colline au nord de la place. Des ronces noires en ferment la porte, et votre lanterne brûle les ronces.',
        banshee:
            'La Banshee chante tout en haut du clocher. Certains escaliers existent à l’heure des vivants, d’autres à l’heure des morts. Les cloches font passer de l’une à l’autre.',
        done: 'Les trois tombes sont comblées.',
    },

    skip: 'X\u00a0: passer',
    skipTouch: 'PASSER',
    turnPage: 'Espace\u00a0: suite',
    turnPageTouch: 'Toucher\u00a0: suite',
    begin: 'Espace\u00a0: commencer',
    beginTouch: 'Toucher\u00a0: commencer',
    pages: {
        village: {
            title: 'MOURNWICK',
            says: 'De grandes ténèbres se sont abattues sur le village de Mournwick. Des horreurs sans fin terrorisent les habitants, car quelque chose de maléfique a été déterré.',
        },
        graves: {
            title: 'LA NUIT NE FINIT PAS',
            says: 'Trois tombes sont ouvertes au cimetière du bas, et ce qui en est sorti retient l’aube.',
        },
        rose: {
            title: 'CE QUI S’EST LEVÉ',
            says: 'Ces créatures ont pris ce qui fut enterré avec elles\u00a0: un croc, une chevalière et un peigne d’argent. Chaque objet doit retrouver sa tombe, ou l’aube ne reviendra jamais.',
        },
        task: {
            title: 'VOTRE TÂCHE',
            says: 'Vous êtes l’apprenti du gardien du cimetière, et le gardien a disparu. Abattez chaque créature, prenez ce qu’elle laisse et enterrez-le dans sa tombe.',
        },
        only: {
            title: '',
            says: 'Vous seul pouvez mettre fin aux ténèbres,\net rendre la lumière au village.',
        },
        before: {
            title: 'AVANT DE PARTIR',
            says: 'Votre pelle est à la porte de la cabane. Le temps court dès que vous sortez.',
        },
    },
    names: ['Le Loup-garou', 'Lord Mourne', 'La Banshee'],
    places: ['dans le Tumulus', 'dans son manoir', 'dans le clocher'],
    firstKeys: [
        ['Flèches', 'marcher'],
        ['Espace', 'frapper de la pelle, lire, parler, ouvrir'],
        ['X', 'le marteau de sonneur, une fois trouvé'],
        ['P', 'la pause, et le registre du gardien'],
    ],
    firstTouch: [
        ['Glisser', 'à gauche de l’écran\u00a0: marcher'],
        ['Z', 'frapper de la pelle, lire, parler, ouvrir'],
        ['X', 'le marteau de sonneur, une fois trouvé'],
        ['Barres', 'en haut\u00a0: la pause, et le registre du gardien'],
    ],
    candles: 'vos bougies\u00a0: une blessure en éteint une',

    walkHint: 'Les flèches pour marcher',
    walkHintTouch: 'Glissez à gauche pour marcher',
    spadeTaken: (key) => `La pelle. ${key} pour frapper`,
    lidTurns: 'Le couvercle pare le coup. Contournez-le',
    bellTurns: 'La cloche pare le coup',
    bellTurnsRing: 'La cloche pare le coup. X\u00a0: la faire sonner',
    lever: 'Le levier bascule. Au loin, du fer grince sur la pierre',
    sconceLit: 'Le chandelier s’allume, et l’obscurité recule',
    sconcesLit: (lit, all) => `${lit} sur ${all} allumés`,
    allLit: 'Il n’a plus d’ombre où fuir. Frappez\u00a0!',
    briarBurns: 'Les ronces tombent en cendres',
    websBurn: 'Les toiles d’araignée brûlent',
    briarNoSpade: 'Des ronces noires, pleines d’épines. La pelle n’y peut rien',
    briarNoFlame: 'Des ronces noires, pleines d’épines. Il faudrait les brûler',
    briarBurnIt: (key) => `Des ronces noires, pleines d’épines. ${key}\u00a0: les brûler`,
    towerNoSpade: 'Des ronces noires ferment la porte du clocher. La pelle n’y peut rien',
    towerNoFlame: 'Des ronces noires ferment la porte du clocher. Il faudrait les brûler',
    towerBurnIt: (key) => `Des ronces noires ferment la porte du clocher. ${key}\u00a0: les brûler`,
    websNoSpade: 'Des toiles épaisses comme un linceul. La pelle n’y peut rien',
    websNoFlame: 'Des toiles épaisses comme un linceul. Il faudrait les brûler',
    websBurnIt: (key) => `Des toiles épaisses comme un linceul. ${key}\u00a0: les brûler`,
    crackFalls: 'La pierre fendue s’écroule',
    crackRing: 'Une pierre fendue. X\u00a0: la faire tomber',
    crackLook: 'La pierre est fendue de part en part',
    deadHour: 'L’heure des morts',
    wakingHour: 'L’heure des vivants',
    weedsCut: (key) => `D’épaisses herbes. ${key} pour les couper`,
    weeds: 'D’épaisses herbes. Une pelle les couperait',
    drowned: 'À cette heure, l’eau est trop haute sur les pierres',
    drownedBell:
        'À cette heure, l’eau est trop haute sur les pierres. La cloche de la place change l’heure',
    keyTurns: 'La clé tourne, et la porte s’ouvre',
    greatKeyTurns: 'La grande clé tourne',
    locked: 'Fermé. Il faut une clé',
    greatLock: 'Une grande serrure, froide au toucher. Il faut une grande clé',
    bars: 'Des barreaux de fer. Quelque chose doit les lever',
    aKey: 'Une clé',
    aGreatKey: 'Une grande clé, lourde et froide',
    onlyEarth: 'Rien que de la terre',
    wrongGrave: 'Ce que vous tenez ne vient pas de cette tombe',
    openGrave: 'Une tombe ouverte. Personne n’y repose',
    gravebellTolls: 'La Gravebell sonne',
    wolfReels: 'Il chancelle. Frappez\u00a0!',
    wolfHitsBell: 'Il fonce dans la cloche, et chancelle. Frappez\u00a0!',
    wolfTooFast: 'Trop rapide pour la pelle. Sonnez la cloche quand il charge',
    sconceOut: 'Un chandelier s’éteint, et il redevient ombre et chauves-souris',
    onlyBats: 'La pelle ne touche qu’ombre et chauves-souris. Allumez les chandeliers',
    songBreaksFlesh:
        'Son chant se brise. À l’heure des vivants, elle est de chair\u00a0: frappez\u00a0!',
    songBreaksSpirit: 'Son chant se brise. C’est un esprit. X\u00a0: le marteau, tout près d’elle',
    wails: 'Elle hurle. Sonnez une cloche\u00a0!',
    wailThrows: 'Son hurlement vous repousse. X\u00a0: couvrez-le d’un coup de cloche',
    wailThrough: 'Le hurlement vous traverse',
    sheSings: 'Rien ne l’atteint tant qu’elle chante. Sonnez une cloche',
    spadeThrough: 'La pelle la traverse. X\u00a0: le marteau, tout près d’elle',
    noPeal: (key) => `À l’heure des vivants, aucun son ne la touche. ${key}\u00a0: frapper`,

    hourBell:
        'La cloche des heures. Il lui faut un marteau, et une pelle n’en est pas un. Le gardien a laissé le sien chez les vieux rois.',
    oldBell: 'Une cloche, verte de vieillesse. Il lui faut un marteau.',
    noFlame: 'Un chandelier à la bougie froide. Vous n’avez pas de flamme pour l’allumer.',
    empty: 'C’est vide.',
    shut: 'Ça ne s’ouvre pas.',
    flame: 'Une flamme à garder.',
    wakeInBed:
        'Vous vous réveillez dans le lit du gardien, le froid dans les os. Vous ne vous rappelez pas le retour.',
    wakeInLoft:
        'Vous vous réveillez sur le plancher du clocher, sous la Gravebell. Vous ne vous rappelez pas la montée.',
    wakeByDoor:
        'Vous vous réveillez sur le sol froid près de la sortie, l’air de la nuit sur le visage.',
    plate: (name, found, all) =>
        `Une plaque dans la terre\u00a0: ${name}. Noms perdus du village retrouvés\u00a0: ${found} sur ${all}.`,
    falls: [
        'Le Loup-garou tombe. C’est un homme au manteau déchiré, puis il n’y a plus personne. Son croc gît dans la poussière. Vous le ramassez\u00a0: il réclame sa tombe. Dehors, au village, la nuit s’épaissit.',
        'Lord Mourne tombe. Il n’est que poussière dans un beau manteau, puis le manteau est vide. Sa chevalière roule sur le plancher. Vous la ramassez\u00a0: elle réclame sa tombe. Dehors, au village, la nuit s’épaissit.',
        'Le chant se brise. La Banshee est une jeune fille en robe grise, puis il ne reste que la robe. Son peigne d’argent tinte sur le plancher. Vous le ramassez\u00a0: il réclame sa tombe. Dehors, au village, la nuit est à son plus noir.',
    ],
    laid: [
        'Vous déposez le croc dans la tombe et la comblez.',
        'Vous déposez la chevalière dans la tombe et la comblez.',
        'Vous déposez le peigne d’argent dans la tombe et la comblez.',
    ],
    sighs: 'Sous la terre, quelque chose soupire, puis se tait.',
    gravesShut: (count) =>
        count === 1 ? 'Une tombe sur trois est fermée.' : `${count} tombes sur trois sont fermées.`,
    lastShut:
        'La troisième tombe est fermée. Là-haut, sur la colline, une cloche que nulle main ne touche se met à sonner.',
    candleMore: 'Une bougie de plus brûle pour vous.',
    stirs: {
        barrow: 'À l’ouest, dans le champ du tumulus, quelque chose hurle.',
        manor: 'De l’autre côté de l’étang, les fenêtres du manoir s’allument. Sur la place, la cloche des heures bourdonne, et nulle main ne l’a touchée.',
        tower: 'Là-haut, sur la colline, dans le clocher, le chant se fait plus fort.',
    },

    epitaphs: [
        'MARGERY PELL. ELLE ÉLEVAIT DES ABEILLES.',
        'JOSIAH CRANE. PARTI SE REPOSER, ET FORT CONTENT.',
        'ANNE, FEMME DU MEUNIER. LA ROUE TOURNE SANS ELLE.',
        'THOMAS REDD, NEUF ANS. L’ÉTANG L’A PRIS.',
        'LA VEUVE HARKNESS. ELLE SURVÉCUT À TROIS MARIS ET UNE MALÉDICTION.',
        'Le nom est effacé. La mousse a pris le reste.',
        'EZRA BLOUNT, GARDIEN DU CIMETIÈRE. IL A CREUSÉ CELLE-CI LUI-MÊME.',
        'DORMEZ, ET NE VOUS LEVEZ PAS.',
        'ABEL TURNER. IL SONNA LA CLOCHE PENDANT TOUT LE GRAND GEL.',
        'UN SOLDAT D’AUCUN PAYS CONNU.',
        'MERCY DUNN. ELLE ÉTAIT BONNE POUR LES MORTS.',
        'LA VIEILLE NAN. ELLE AVAIT DIT QUE ÇA FINIRAIT AINSI.',
    ],

    things: {
        stoneFenn: 'ALDOUS FENN, BÛCHERON. IL ENTRA DANS LE CHAMP DU TUMULUS ET EN REVINT FROID.',
        stoneMourne: 'EDRIC, LORD MOURNE. IL DONNA SA CLOCHE AU VILLAGE ET EN PRIT LA DÎME.',
        stoneIsolde: 'ISOLDE VANE, SONNEUSE DE CLOCHES. SON CHANT MENAIT LES MORTS AU REPOS.',
        slab: 'Une dalle sans nom. Elle est froide, et un peu plus tiède qu’elle ne devrait.',
        signVillage: 'MOURNWICK. Au sud\u00a0: le cimetière du bas.',
        signWest: 'À l’ouest\u00a0: le champ du tumulus. Laissez dormir les vieux rois.',
        signEast: 'À l’est\u00a0: Blackmere. Le bac ne passe plus.',
        signNorth: 'Au nord\u00a0: la chapelle, et la Gravebell.',
        signMere: 'BLACKMERE. Le manoir ne reçoit pas.',
        signBarrow: 'LE TUMULUS. Ici reposent les premiers d’entre nous.',
        signMarsh: 'La route du marais est fermée par ordre du guet.',
        barred: 'Barricadé de l’intérieur.',
        innShut: 'LA CLOCHE PENDUE. L’auberge est fermée, et l’enseigne grince.',
        barrowMouth: 'Un souffle froid sort du tertre, avec une odeur de chien mouillé.',

        ledger: 'Le registre du gardien. La dernière ligne\u00a0: TROIS OUVERTES. JE VAIS LES Y REMETTRE. Vous le tiendrez pour lui jusqu’à son retour\u00a0: il s’ouvre depuis le menu de pause.',
        keeperHome:
            'Le gardien ranime le feu et y allume vos bougies. «\u00a0Allez. Je le garderai allumé.\u00a0»',
        breadNote:
            'Du pain rassis, et un mot\u00a0: NOUS SOMMES À LA CHAPELLE. BARRICADE LA PORTE DERRIÈRE TOI.',
        houseFlame:
            'Une bougie laissée allumée pour quelqu’un qui n’est pas rentré. Sa flamme est à vous.',
        burialBook:
            'Le livre des enterrements. LA GRAVEBELL SONNE UNE FOIS POUR CHACUN DE NOUS MIS EN TERRE. Trois noms sont rayés.',
        nailedLid: 'Le couvercle est cloué de l’extérieur. Tant mieux.',

        barrowStone: 'ICI REPOSENT LES PREMIERS D’ENTRE NOUS. QU’AUCUNE CLOCHE NE LES RÉVEILLE.',
        hammerChest:
            'Le marteau de sonneur des gardiens. Une cloche demande qu’on la frappe, un mur fendu aussi. X pour s’en servir.',
        kingsCoffin:
            'Le cercueil d’un roi, plus vieux que le village. Le couvercle est griffé, de l’intérieur.',
        axe: 'Une hache de bûcheron, au manche rompu d’un coup de dents. La marque d’Aldous Fenn est sur le fer.',

        portraitMourne:
            'EDRIC, LORD MOURNE. Le peintre ne lui a pas donné d’ombre, et avait raison.',
        portraitLady: 'Une dame de la maison. Son visage a été découpé dans la toile.',
        portraitHunt:
            'Une chasse au champ du tumulus. Un cavalier regarde hors du tableau, vers vous.',
        portraitVillage: 'Le village vu de la colline, avant que la tour n’ait une cloche.',
        cup: 'Une coupe, sombre jusqu’au bord. Ce n’est pas du vin.',
        emptyCup: 'Une autre coupe. Celle-ci est vide, et léchée jusqu’au fond.',
        cellarNote:
            'Écrit à la craie sur une caisse, près de l’escalier de la cave\u00a0: EN BAS, LES LAMPES SE SONT ÉTEINTES LA NUIT OÙ LE MAÎTRE EST RENTRÉ. CE QUI EST LÀ-DESSOUS HAIT LA FLAMME.',
        lanternChest: (key) =>
            `Une lanterne funéraire, de celles qu’on laisse sur une tombe fraîche. Elle s’allume seule dans votre main. Ce qui vit dans le noir n’en approche pas, et elle allume un chandelier ou brûle une toile. ${key} pour vous en servir sur ce qui est devant vous.`,
        keeperFound:
            'Le gardien\u00a0! Maigre et transi, mais vivant. «\u00a0Je venais pour ces trois-là, et c’est lui qui est venu pour moi. Allez, finissez-en. Je rentre entretenir le feu.\u00a0» Il vous donne sa propre bougie\u00a0: une bougie de plus.',
        stain: 'Une tache sur les dalles, sèche depuis longtemps. On a traîné quelque chose par ici, vers le mur fendu.',
        coffinAlaric:
            'ALARIC MOURNE. IL BÂTIT LA MAISON SUR L’EAU POUR QUE RIEN NE PUISSE Y VENIR.',
        coffinMaud: 'MAUD MOURNE. ELLE DEMANDA À ÊTRE ENTERRÉE AU VILLAGE, ET NE LE FUT PAS.',
        coffinEmpty: 'Celui-ci est vide. La plaque dit EDRIC, et le couvercle est par terre.',
        coffinMourne:
            'Son cercueil. Il est tapissé de terre, et cette terre vient de votre cimetière.',
        daybook:
            'Le journal de Lord Mourne, ouvert à la dernière page\u00a0: JE NE SUPPORTE PAS UNE PIÈCE ÉCLAIRÉE. QUE LES CHANDELIERS DE MA SALLE RESTENT FROIDS, TOUS LES QUATRE, ET MALHEUR À LA MAIN QUI LES ALLUME.',
        readingFlame:
            'Une bougie de lecture qui ne s’est pas consumée en toutes ces années. Sa flamme est à vous.',

        carving:
            'Gravé dans la pierre près de l’escalier\u00a0: OÙ MONTENT LES VIVANTS, LES MORTS NE PEUVENT MONTER, ET OÙ MONTENT LES MORTS, LES VIVANTS NE LE PEUVENT. SONNE, ET MONTE.',
        rope: 'Une corde de cloche, coupée très haut. Qui les a sonnées en dernier ne voulait plus qu’on les sonne.',
        scratches:
            'Des traits par centaines, et dessous\u00a0: ELLE CHANTE À TOUTE HEURE, MAINTENANT.',
        hook: 'Un crochet pour la clé du beffroi. Les sonneurs l’ont mis là où un somnambule ne pourrait l’atteindre.',
        gravebell:
            'LA GRAVEBELL. Elle a sonné chaque mise en terre du village, et chaque aube après elle. Elle s’est tue quand la nuit a commencé, et nul marteau ne l’y forcera\u00a0: elle attend trois tombes.',
        ringersFlame:
            'La bougie d’un sonneur, qui brûle encore dans sa niche. Sa flamme est à vous.',
        hatch: 'L’échelle des sonneurs, qui descend le long de la tour jusqu’à la porte.',
    },

    plates: {
        tam: 'TAM, BOUVIER',
        maud: 'SŒUR MAUD',
        king: 'UN ROI AU NOM EFFACÉ',
        wenna: 'LA VIEILLE WENNA, QUI CONNAISSAIT LES BOIS',
        child: 'UN ENFANT QUI N’AVAIT PAS ENCORE DE NOM',
        jory: 'JORY THATCHER',
        stranger: 'UN ÉTRANGER, TROUVÉ DANS LES ROCHERS',
        elspeth: 'ELSPETH, QUI NE REVINT PAS DE L’ÉTANG',
        bran: 'BRAN, LE PASSEUR',
        piper: 'PIPER, QUI JOUA À TOUS LES ENTERREMENTS SAUF LE SIEN',
        hob: 'HOB, QUI CREUSAIT ICI AVANT VOUS',
        cormac: 'CORMAC, À QUI ON REFUSA UNE PIERRE',
    },

    spoken: (line) => `«\u00a0${line}\u00a0»`,
    noAnswer: 'La fenêtre est noire. Rien ne répond.',
    villagers: {
        goBack: {
            first: 'Retourne à tes tombes, mon enfant. Ce noir n’est pas fait pour qu’on y marche.',
            manor: 'Quelque chose est plus calme ce soir. Je ne m’y fie pas, mon enfant. Mais je te remercie.',
            tower: 'Le noir est moins épais, mon enfant. J’y vois ma propre main.',
        },
        cockCrow: {
            first: 'Trois nuits\u00a0? Trente\u00a0? Le coq n’a pas chanté depuis que les tombes sont ouvertes.',
            manor: 'Toujours pas de chant du coq. Mais le chien est sorti de sous le lit.',
            tower: 'J’ai vu une ligne grise sur la colline. Elle est repartie. Mais je l’ai vue.',
        },
        fennsFriend: {
            first: 'Fenn est parti au champ du tumulus avec sa hache. Ce qui est revenu portait son manteau.',
            manor: 'Voilà donc Fenn de retour en terre. Il a réparé mon toit, une fois. Merci.',
            tower: 'Deux de moins. Fenn vous aurait serré la main.',
        },
        oldSayings: {
            first: 'Le vieux gardien disait\u00a0: ce qu’on prend à une tombe doit y retourner.',
            manor: 'Le vieux gardien disait\u00a0: les morts ont leur propre route, et seule leur heure la montre.',
            tower: 'Le vieux gardien disait\u00a0: une lanterne funéraire brûle ce qu’une pelle ne peut couper.',
        },
        manorWatcher: {
            first: 'J’ai vu le manoir éclairé, sur l’étang. Il n’y a pas de pont. Il n’y en a jamais eu.',
            manor: 'Le manoir est de nouveau éclairé. Sonnez la cloche des heures, puis regardez l’étang.',
            tower: 'Le manoir est noir. Pour une fois, je suis content de ne rien voir là-bas.',
        },
        mothersTales: {
            first: 'Quand la cloche des heures sonnait la nuit, ma mère nous cachait. Les morts aussi ont leur heure.',
            manor: 'Ma mère parlait de pierres en travers de l’étang, à sec à l’heure des morts et noyées à la nôtre.',
            tower: 'Ma mère vous aurait aimé. Elle ne vous aurait pas ouvert, mais elle vous aurait aimé.',
        },
        whereIsHe: {
            first: 'Vous êtes l’apprenti du gardien. Où est-il\u00a0? Qui veille sur les morts\u00a0?',
            manor: 'Le gardien est parti vers l’étang, après le lord. Il avait sa bougie avec lui.',
            tower: 'Ça, c’est du travail de gardien, et bien fait. Prudence sur la colline.',
        },
        theSinger: {
            first: 'Quelque chose chante dans le clocher. N’écoutez pas la fin de la chanson.',
            manor: 'Ça chante plus fort, là-haut dans le clocher. Personne ne passe ces ronces sans une flamme.',
            tower: 'Il ne reste que la chanteuse. Montez au clocher, sur la colline, et prenez votre lanterne.',
        },
        baker: {
            first: 'Ils sont allés à la chapelle, à côté. Ils ne sont pas revenus chercher leur pain.',
            manor: 'J’ai retiré une chaise de devant la porte. Une seule.',
            tower: 'J’ai fait du pain. Il n’y a encore personne pour le manger. Passez à l’aube.',
        },
        softEarth: {
            first: 'Creusez là où la terre est meuble, et vous trouverez ceux qu’on a oubliés.',
            manor: 'Vous avez remis Fenn en terre. Trouvez aussi les autres. Creusez où la terre est meuble.',
            tower: 'Quand il fera jour, je sortirai lire tous les noms que vous avez déterrés.',
        },
        theRing: {
            first: 'Lord Mourne fut enterré avec sa chevalière. On dit qu’elle est de nouveau à un doigt.',
            manor: 'Mourne arpente sa grande salle, sur l’étang. Il ne supporte pas une bougie, dit-on.',
            tower: 'La chevalière est de retour en terre\u00a0? Alors tassez-la bien.',
        },
        marshRoad: {
            first: 'Nous avons barré la route du marais. Ce qui y marche n’y marche qu’à l’heure des morts.',
            manor: 'À l’heure des morts, il y a des lumières sur la route du marais, et personne pour les porter.',
            tower: 'Quand ce sera fini, nous rouvrirons la route du marais. Vous d’abord.',
        },
        theHammer: {
            first: 'Il faut un marteau à une cloche. Le gardien gardait le sien chez les vieux rois.',
            manor: 'J’ai entendu le marteau du gardien. Frappez-en la cloche des heures, sur la place, et voyez qui s’éveille.',
            tower: 'Il y a une cloche à chaque étage du clocher, et vous avez le marteau qu’il faut.',
        },
        aCandle: {
            first: 'Allumez une bougie pour moi, si vous trouvez l’aube.',
            manor: 'Une bougie, donc. Je l’ai vue d’ici.',
            tower: 'Deux bougies. Je me suis remis à compter les heures.',
        },
        atTheDoor: {
            first: 'Ça a gratté à la porte toute la nuit. Avec une patience de chien.',
            manor: 'Rien à la porte ce soir. Je tends l’oreille quand même.',
            tower: 'J’ai entrouvert le volet. L’air est doux. Ne le dites pas aux autres.',
        },
        isoldesKin: {
            first: 'Mon Isolde a sonné cette cloche quarante ans. Maintenant elle l’empêche de sonner.',
            manor: 'Mon Isolde est toujours là-haut, dans le clocher. Les ronces ont couvert sa porte.',
            tower: 'Montez sur la colline, et donnez le repos à mon Isolde. Rapportez son peigne à sa tombe.',
        },
        hush: {
            first: 'Chut. Chut. Ça entend les volets.',
            manor: 'Ça n’entend plus les volets. Autre chose les entend.',
            tower: 'Chut. Non, écoutez. Il ne reste plus qu’une voix.',
        },
        innkeeper: {
            first: 'Pas de lit. Pas de bière. Allez donc enterrer quelque chose, fossoyeur.',
            manor: 'Toujours pas de bière. Mais je vous laisserai la lampe allumée, fossoyeur.',
            tower: 'Deux en terre. Enterrez le troisième, et la première bière est pour vous.',
        },
    },
};
