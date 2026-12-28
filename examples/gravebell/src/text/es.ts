import { en } from './en';

export const es: typeof en = {
    language: 'Español',
    swingKey: 'Z',
    swingSign: 'Z',

    nightWillNotEnd: 'La noche no termina',
    continue: 'CONTINUAR',
    newGame: 'NUEVA PARTIDA',
    options: 'OPCIONES',
    done: 'LISTO',
    sound: 'SONIDO',
    music: 'MÚSICA',
    howTo: 'Flechas o WASD para caminar, Z para golpear, P para la pausa',
    howToTouch: 'Arrastra a la izquierda para caminar, Z para usar la pala',
    bestNight: (time) => `Mejor noche: ${time}`,
    bestNightKeeper: (time) => `Mejor noche: ${time}, con el guardián a salvo`,
    dawn: 'AMANECE',
    nightOver: 'La Gravebell dobla, y la noche ha terminado',
    yourTime: (time) => `Tu tiempo: ${time}`,
    newBest: '¡Tu mejor noche!',
    lostNames: (found, all) => `Nombres perdidos: ${found} de ${all}`,
    keeperHome: 'El guardián está en casa',
    keeperMissing: 'El guardián sigue perdido',
    pressKey: 'Pulsa Z',
    tap: 'Toca',

    paused: 'EN PAUSA',
    resume: 'SEGUIR',
    ledger: 'LIBRO DE TUMBAS',
    controls: 'CONTROLES',
    quitToTitle: 'IR AL TÍTULO',
    menuKeys: 'Z elegir   X volver',
    back: 'VOLVER',
    stay: 'SEGUIR',
    quit: 'SALIR',
    quitKept:
        '¿Ir al título? CONTINUAR te lleva de vuelta adonde se guardó la noche por última vez.',
    quitLost: '¿Ir al título? Esta noche acaba de empezar y no está guardada.',

    does: {
        walk: 'Caminar',
        swing: 'Golpear, usar',
        ring: 'Campana',
        pause: 'Pausa',
        music: 'Música',
    },
    keys: { walk: 'Flechas, WASD', swing: 'Z, Espacio', music: 'M' },
    pad: 'Cruceta',
    fingers: {
        walk: 'Arrastra a la izquierda',
        swing: 'Z a la derecha',
        ring: 'X a la derecha',
        pause: 'Las barras de arriba',
    },

    keepersLedger: 'EL LIBRO DE TUMBAS',
    risen: [
        'El Hombre Lobo, en el Túmulo',
        'Lord Mourne, en su mansión',
        'La Banshee, en la torre',
    ],
    graves: { open: 'aún anda suelto', held: 'por enterrar', filled: 'descansa' },
    next: {
        spade: 'Tu pala está junto a la puerta de la cabaña. Tómala antes de salir.',
        bury: [
            'Tienes el colmillo. Es de Aldous Fenn, y va en la tumba izquierda de las tres. Están en el cementerio de abajo, justo al norte de la cabaña.',
            'Tienes el anillo de sello. Es de Lord Mourne, y va en la tumba del medio. Las tres están en el cementerio de abajo, justo al norte de la cabaña.',
            'Tienes el peine de plata. Es de Isolde Vane, y va en la tumba derecha de las tres. Están en el cementerio de abajo, justo al norte de la cabaña.',
        ],
        hammer: 'El martillo de campanero del guardián está con los viejos reyes, en el Túmulo. Desde la campana de la plaza, sigue el camino al oeste hasta el final.',
        werewolf:
            'El Hombre Lobo tiene su guarida en el Túmulo, al final del camino del oeste, tras una gran cerradura. Su gran llave está entre los viejos reyes.',
        mere: 'Lord Mourne está en su mansión, en la laguna del este. Las piedras para cruzar solo están secas en la hora de los muertos: toca la campana de la plaza para cambiar la hora.',
        mourne: 'Lord Mourne espera en el salón de su mansión, tras una gran cerradura. No soporta una sala iluminada, y tú llevas una llama.',
        briar: 'La Banshee canta en el campanario, en la colina al norte de la plaza. Unas zarzas negras cierran la puerta, y tu farol quema las zarzas.',
        banshee:
            'La Banshee canta en lo alto del campanario. Unas escaleras existen en la hora de los vivos, y otras en la hora de los muertos. Las campanas cambian de una a otra.',
        done: 'Las tres tumbas están cubiertas.',
    },

    skip: 'X: saltar',
    skipTouch: 'SALTAR',
    turnPage: 'Z: seguir',
    turnPageTouch: 'Tocar: seguir',
    begin: 'Z: empezar',
    beginTouch: 'Tocar: empezar',
    pages: {
        village: {
            title: 'MOURNWICK',
            says: 'Una gran oscuridad ha caído sobre el pueblo de Mournwick. Horrores sin fin aterran a sus vecinos, pues algo maligno ha sido desenterrado.',
        },
        graves: {
            title: 'LA NOCHE NO TERMINA',
            says: 'Tres tumbas están abiertas en el cementerio de abajo, y lo que salió de ellas no deja llegar el amanecer.',
        },
        rose: {
            title: 'LO QUE SE LEVANTÓ',
            says: 'Estas criaturas se han llevado lo que se enterró con ellas: un colmillo, un anillo de sello y un peine de plata. Todo debe volver a su tumba, o nunca volverá a amanecer.',
        },
        task: {
            title: 'LO QUE DEBES HACER',
            says: 'Eres aprendiz del guardián del cementerio, y el guardián ha desaparecido. Derriba a cada criatura, toma lo que deje y entiérralo en su propia tumba.',
        },
        only: {
            title: '',
            says: 'Solo tú puedes acabar con esta oscuridad\ny devolver la luz al pueblo.',
        },
        before: {
            title: 'ANTES DE SALIR',
            says: 'Tu pala está junto a la puerta de la cabaña. El reloj empieza cuando sales.',
        },
    },
    names: ['El Hombre Lobo', 'Lord Mourne', 'La Banshee'],
    places: ['en el Túmulo', 'en su mansión', 'en el campanario'],
    firstKeys: [
        ['Flechas', 'o WASD: caminar'],
        ['Z', 'golpear con la pala, leer, hablar, abrir'],
        ['X', 'el martillo de campanero, cuando lo encuentres'],
        ['P', 'pausa, y leer el libro de tumbas'],
        ['M', 'quitar o poner la música'],
    ],
    firstTouch: [
        ['Arrastrar', 'a la izquierda de la pantalla: caminar'],
        ['Z', 'golpear con la pala, leer, hablar, abrir'],
        ['X', 'el martillo de campanero, cuando lo encuentres'],
        ['Barras', 'arriba: pausa, y leer el libro de tumbas'],
    ],
    candles: 'tus velas: cada golpe apaga una',

    walkHint: 'Flechas o WASD para caminar',
    walkHintTouch: 'Arrastra a la izquierda para caminar',
    spadeTaken: (key) => `La pala. ${key} para golpear`,
    lidTurns: 'La tapa para el golpe. Rodéalo',
    bellTurns: 'La campana para el golpe',
    bellTurnsRing: 'La campana para el golpe. X: hazla sonar',
    lever: 'La palanca cede. A lo lejos, el hierro chirría sobre la piedra',
    sconceLit: 'El candelabro se enciende, y la oscuridad retrocede',
    sconcesLit: (lit, all) => `${lit} de ${all} encendidos`,
    allLit: 'Ya no le queda oscuridad. ¡Golpea!',
    briarBurns: 'Las zarzas se vuelven ceniza',
    websBurn: 'Las telarañas arden',
    briarNoSpade: 'Zarzas negras, llenas de espinas. Una pala no puede con ellas',
    briarNoFlame: 'Zarzas negras, llenas de espinas. Habría que quemarlas',
    briarBurnIt: (key) => `Zarzas negras, llenas de espinas. ${key}: quemarlas`,
    towerNoSpade: 'Zarzas negras cierran la puerta de la torre. Una pala no puede con ellas',
    towerNoFlame: 'Zarzas negras cierran la puerta de la torre. Habría que quemarlas',
    towerBurnIt: (key) => `Zarzas negras cierran la puerta de la torre. ${key}: quemarlas`,
    websNoSpade: 'Telarañas, espesas como un sudario. Una pala no puede con ellas',
    websNoFlame: 'Telarañas, espesas como un sudario. Habría que quemarlas',
    websBurnIt: (key) => `Telarañas, espesas como un sudario. ${key}: quemarlas`,
    crackFalls: 'La piedra agrietada se derrumba',
    crackRing: 'Piedra agrietada. X: derríbala',
    crackLook: 'La piedra está agrietada de lado a lado',
    deadHour: 'La hora de los muertos',
    wakingHour: 'La hora de los vivos',
    weedsCut: (key) => `Maleza espesa. ${key} para cortarla`,
    weeds: 'Maleza espesa. Una pala la cortaría',
    drowned: 'A esta hora, el agua cubre demasiado las piedras',
    drownedBell:
        'A esta hora, el agua cubre demasiado las piedras. La campana de la plaza la cambia',
    keyTurns: 'La llave gira, y la puerta se abre',
    greatKeyTurns: 'La gran llave gira',
    locked: 'Cerrado. Hace falta una llave',
    greatLock: 'Una gran cerradura, fría al tacto. Hace falta una gran llave',
    bars: 'Barrotes de hierro. Algo tiene que levantarlos',
    aKey: 'Una llave',
    aGreatKey: 'Una gran llave, pesada y fría',
    onlyEarth: 'Nada más que tierra',
    wrongGrave: 'Lo que llevas no es de esta tumba',
    openGrave: 'Una tumba abierta. No hay nada dentro',
    gravebellTolls: 'La Gravebell dobla',
    wolfReels: 'Se tambalea. ¡Golpea!',
    wolfHitsBell: 'Choca contra la campana y se tambalea. ¡Golpea!',
    wolfTooFast: 'Demasiado rápido. Toca la campana cuando embista',
    sconceOut: 'Un candelabro se apaga, y vuelve a ser murciélagos y sombra',
    onlyBats: 'La pala solo da en murciélagos y sombra. Enciende los candelabros',
    songBreaksFlesh: 'Su canto se rompe. En la hora de los vivos es de carne: ¡golpea!',
    songBreaksSpirit: 'Su canto se rompe. Ahora es un espíritu. X: el martillo, junto a ella',
    wails: 'Está gimiendo. ¡Toca una campana!',
    wailThrows: 'Su gemido te echa atrás. X: ahógalo con una campana',
    wailThrough: 'El gemido te atraviesa',
    sheSings: 'Nada la alcanza mientras canta. Toca una campana',
    spadeThrough: 'La pala la atraviesa. X: el martillo, junto a ella',
    noPeal: (key) => `En la hora de los vivos ningún toque la alcanza. ${key}: golpear`,

    hourBell:
        'La campana de las horas. Necesita un martillo, y una pala no lo es. El guardián dejó el suyo con los viejos reyes.',
    oldBell: 'Una campana, verde de vieja. Necesita un martillo.',
    noFlame: 'Un candelabro con la vela fría. No tienes llama para encenderlo.',
    empty: 'Está vacío.',
    shut: 'No se abre.',
    flame: 'Una llama que guardar.',
    wakeInBed:
        'Despiertas en la cama del guardián, con el frío en los huesos. No recuerdas el camino de vuelta.',
    wakeInLoft:
        'Despiertas en las tablas del campanario, bajo la Gravebell. No recuerdas la subida.',
    wakeByDoor:
        'Despiertas en el suelo frío junto a la salida, con el aire de la noche en la cara.',
    plate: (name, found, all) =>
        `Una placa en la tierra: ${name}. Ya son ${found} de los ${all} que perdió el pueblo.`,
    falls: [
        'El Hombre Lobo cae, y es un hombre con el abrigo roto, y luego ya no hay nadie. Su colmillo queda en el polvo. Lo recoges: quiere su tumba. Afuera, en el pueblo, la noche se hace más honda.',
        'Lord Mourne cae, y es polvo en un abrigo elegante, y luego el abrigo está vacío. Su anillo de sello rueda por las tablas. Lo recoges: quiere su tumba. Afuera, en el pueblo, la noche se hace más honda.',
        'El canto se rompe, y la Banshee es una muchacha de vestido gris, y luego solo queda el vestido. Su peine de plata tintinea en las tablas. Lo recoges: quiere su tumba. Afuera, en el pueblo, la noche está en lo más hondo.',
    ],
    laid: [
        'Dejas el colmillo en la tumba y la cubres de tierra.',
        'Dejas el anillo de sello en la tumba y la cubres de tierra.',
        'Dejas el peine de plata en la tumba y la cubres de tierra.',
    ],
    sighs: 'Bajo la tierra algo suspira y se queda quieto.',
    gravesShut: (count) =>
        count === 1
            ? 'Una de las tres tumbas está cerrada.'
            : `${count} de las tres tumbas están cerradas.`,
    lastShut:
        'La tercera tumba está cerrada. En lo alto de la colina, una campana que nadie toca empieza a doblar.',
    candleMore: 'Una vela más arde por ti.',
    stirs: {
        barrow: 'En el campo del túmulo, al oeste, algo aúlla.',
        manor: 'Al otro lado de la laguna se encienden las ventanas de la mansión. En la plaza, la campana de las horas zumba, y nadie la ha tocado.',
        tower: 'En lo alto de la colina, en el campanario, el canto suena más fuerte.',
    },

    epitaphs: [
        'MARGERY PELL. CRIABA ABEJAS.',
        'JOSIAH CRANE. SE FUE A DESCANSAR, Y DE BUENA GANA.',
        'ANNE, ESPOSA DEL MOLINERO. LA RUEDA GIRA SIN ELLA.',
        'THOMAS REDD, DE NUEVE AÑOS. SE LO LLEVÓ LA LAGUNA.',
        'LA VIUDA HARKNESS. SOBREVIVIÓ A TRES MARIDOS Y UNA MALDICIÓN.',
        'El nombre se ha borrado. El resto es del musgo.',
        'EZRA BLOUNT, GUARDIÁN DEL CEMENTERIO. ESTA LA CAVÓ ÉL MISMO.',
        'DUERME, Y NO TE LEVANTES.',
        'ABEL TURNER. TOCÓ LA CAMPANA DURANTE TODA LA GRAN HELADA.',
        'UN SOLDADO DE NINGÚN PAÍS QUE CONOZCAMOS.',
        'MERCY DUNN. FUE BUENA CON LOS MUERTOS.',
        'LA VIEJA NAN. DIJO QUE ESTO ACABARÍA ASÍ.',
    ],

    things: {
        stoneFenn: 'ALDOUS FENN, LEÑADOR. ENTRÓ EN EL CAMPO DEL TÚMULO Y VOLVIÓ FRÍO.',
        stoneMourne: 'EDRIC, LORD MOURNE. DIO AL PUEBLO SU CAMPANA Y LE COBRÓ EL DIEZMO.',
        stoneIsolde: 'ISOLDE VANE, CAMPANERA. SU CANTO LLEVABA A LOS MUERTOS AL DESCANSO.',
        slab: 'Una losa sin nombre. Está fría, y algo más tibia de lo que debería.',
        signVillage: 'MOURNWICK. Al sur: el cementerio de abajo.',
        signWest: 'Al oeste: el campo del túmulo. Que duerman los viejos reyes.',
        signEast: 'Al este: Blackmere. No hay barca.',
        signNorth: 'Al norte: la capilla y la Gravebell.',
        signMere: 'BLACKMERE. La mansión no recibe visitas.',
        signBarrow: 'EL TÚMULO. Aquí yacen los primeros de los nuestros.',
        signMarsh: 'El camino del pantano está cerrado por orden de la guardia.',
        barred: 'Atrancada por dentro.',
        innShut: 'LA CAMPANA AHORCADA. La posada está cerrada, y el letrero chirría.',
        barrowMouth: 'Del montículo sale un aliento frío, y un olor a perro mojado.',

        ledger: 'El libro de tumbas del guardián. La última línea: TRES ABIERTAS. VOY A DEVOLVERLOS. Lo llevarás por él hasta que vuelva: se abre desde la pausa.',
        keeperHome:
            'El guardián aviva el fuego y enciende en él tus velas. «Ve. Yo lo mantendré encendido.»',
        breadNote: 'Pan duro y una nota: ESTAMOS EN LA CAPILLA. ATRANCA LA PUERTA AL SALIR.',
        houseFlame: 'Una vela encendida para alguien que no volvió a casa. Su llama es tuya.',
        burialBook:
            'El libro de entierros. LA GRAVEBELL DOBLA UNA VEZ POR CADA UNO DE NOSOTROS QUE VA AL DESCANSO. Hay tres nombres tachados.',
        nailedLid: 'La tapa está clavada por fuera. Bien.',

        barrowStone: 'AQUÍ YACEN LOS PRIMEROS DE LOS NUESTROS. QUE NINGUNA CAMPANA LOS DESPIERTE.',
        hammerChest:
            'El martillo de campanero de los guardianes. Una campana pide un golpe, y un muro agrietado también. X para usarlo.',
        kingsCoffin:
            'El ataúd de un rey, más viejo que el pueblo. La tapa está arañada, por dentro.',
        axe: 'Un hacha de leñador, con el mango partido a mordiscos. En la hoja está la marca de Aldous Fenn.',

        portraitMourne: 'EDRIC, LORD MOURNE. El pintor no le puso sombra, y acertó.',
        portraitLady: 'Una dama de la casa. Le han recortado la cara del lienzo.',
        portraitHunt:
            'Una cacería en el campo del túmulo. Un jinete mira fuera del cuadro, hacia ti.',
        portraitVillage: 'El pueblo visto desde la colina, antes de que la torre tuviera campana.',
        cup: 'Una copa, oscura hasta el borde. No es vino.',
        emptyCup: 'Otra copa. Esta está vacía, y lamida hasta el fondo.',
        cellarNote:
            'Escrito con tiza en una caja, junto a la escalera del sótano: LAS LÁMPARAS DE ABAJO SE APAGARON LA NOCHE EN QUE VOLVIÓ EL SEÑOR. LO QUE HAY AHÍ ABAJO ODIA LA LLAMA.',
        lanternChest: (key) =>
            `Un farol fúnebre, de los que se dejan ardiendo en una tumba reciente. Se enciende solo en tu mano. Lo que vive en la oscuridad no se le acerca, y prende candelabros y quema telarañas. ${key} para usarlo en lo que tienes delante.`,
        keeperFound:
            '¡El guardián! Flaco y helado, pero vivo. «Yo venía por los tres, y él vino por mí. Ve y termínalo. Me voy a casa a cuidar el fuego.» Te da su propia vela: una vela más.',
        stain: 'Una mancha en las losas, seca hace mucho. Arrastraron algo por aquí, hacia el muro agrietado.',
        coffinAlaric:
            'ALARIC MOURNE. CONSTRUYÓ LA CASA SOBRE EL AGUA PARA QUE NADA PUDIERA LLEGAR A ELLA.',
        coffinMaud: 'MAUD MOURNE. PIDIÓ QUE LA ENTERRARAN EN EL PUEBLO, Y NO LO HICIERON.',
        coffinEmpty: 'Este está vacío. La placa dice EDRIC, y la tapa está en el suelo.',
        coffinMourne: 'Su ataúd. Está forrado de tierra, y la tierra es de tu propio cementerio.',
        daybook:
            'El diario de Lord Mourne, abierto por la última página: NO SOPORTO UNA SALA ILUMINADA. QUE LOS CANDELABROS DE MI SALÓN SIGAN FRÍOS, LOS CUATRO, Y AY DE LA MANO QUE LOS ENCIENDA.',
        readingFlame:
            'Una vela de lectura que no se ha consumido en todos estos años. Su llama es tuya.',

        carving:
            'Grabado en la piedra junto a la escalera: POR DONDE SUBEN LOS VIVOS NO PUEDEN LOS MUERTOS, Y POR DONDE SUBEN LOS MUERTOS NO PUEDEN LOS VIVOS. TOCA, Y SUBE.',
        rope: 'Una cuerda de campana, cortada muy arriba. Quien las tocó por última vez no quería que volvieran a sonar.',
        scratches: 'Cientos de rayas, y debajo: AHORA CANTA A TODAS HORAS.',
        hook: 'Un gancho para la llave del campanario. Los campaneros la colgaban donde un sonámbulo no la alcanzara.',
        gravebell:
            'LA GRAVEBELL. Dobló por cada entierro del pueblo, y por cada amanecer después. Calla desde que empezó la noche, y ningún martillo la hará sonar: espera tres tumbas.',
        ringersFlame: 'La vela de un campanero, que aún arde en su hueco. Su llama es tuya.',
        hatch: 'La escalera de los campaneros, que baja por fuera de la torre hasta su puerta.',
    },

    plates: {
        tam: 'TAM, ARRIERO',
        maud: 'LA HERMANA MAUD',
        king: 'UN REY DE NOMBRE BORRADO',
        wenna: 'LA VIEJA WENNA, QUE CONOCÍA EL BOSQUE',
        child: 'UN NIÑO QUE AÚN NO TENÍA NOMBRE',
        jory: 'JORY THATCHER',
        stranger: 'UN EXTRAÑO, HALLADO EN LOS PEÑASCOS',
        elspeth: 'ELSPETH, QUE NO VOLVIÓ DE LA LAGUNA',
        bran: 'BRAN, EL BARQUERO',
        piper: 'PIPER, QUE TOCÓ EN TODOS LOS ENTIERROS MENOS EN EL SUYO',
        hob: 'HOB, QUE CAVABA AQUÍ ANTES QUE TÚ',
        cormac: 'CORMAC, A QUIEN NEGARON UNA LÁPIDA',
    },

    spoken: (line) => `«${line}»`,
    noAnswer: 'La ventana está a oscuras. Nada responde.',
    villagers: {
        goBack: {
            first: 'Vuelve a tus tumbas, criatura. Esta oscuridad no es para andar por ella.',
            manor: 'Algo está más callado esta noche. No me fío, criatura. Pero te lo agradezco.',
            tower: 'La oscuridad es más fina, criatura. Ya me veo la mano en ella.',
        },
        cockCrow: {
            first: '¿Tres noches? ¿Treinta? El gallo no canta desde que se abrieron las tumbas.',
            manor: 'Aún no canta el gallo. Pero el perro ha salido de debajo de la cama.',
            tower: 'Vi una línea gris sobre la colina. Se fue otra vez. Pero la vi.',
        },
        fennsFriend: {
            first: 'Fenn se fue al campo del túmulo con su hacha. Lo que volvió llevaba puesto su abrigo.',
            manor: 'Así que Fenn está otra vez bajo tierra. Una vez me arregló el tejado. Gracias.',
            tower: 'Dos menos. Fenn te habría dado la mano.',
        },
        oldSayings: {
            first: 'El viejo guardián decía: lo que se saca de una tumba debe volver a ella.',
            manor: 'El viejo guardián decía: los muertos tienen su propio camino, y solo su hora lo muestra.',
            tower: 'El viejo guardián decía: un farol fúnebre quema lo que una pala no corta.',
        },
        manorWatcher: {
            first: 'Vi luz en la mansión, en la laguna. No hay puente. Nunca lo hubo.',
            manor: 'Vuelve a haber luz en la mansión. Toca la campana de las horas, y luego mira a la laguna.',
            tower: 'La mansión está a oscuras. Por una vez me alegro de no ver nada allí.',
        },
        mothersTales: {
            first: 'Cuando la campana de las horas sonaba de noche, mi madre nos escondía. Los muertos también tienen su hora.',
            manor: 'Mi madre hablaba de unas piedras en la laguna, secas en la hora de los muertos y hundidas en la nuestra.',
            tower: 'A mi madre le habrías gustado. No te habría abierto la puerta, pero le habrías gustado.',
        },
        whereIsHe: {
            first: 'Eres el aprendiz del guardián. ¿Dónde está? ¿Quién cuida de los muertos?',
            manor: 'El guardián se fue a la laguna, tras el lord. Llevaba su vela con él.',
            tower: 'Eso es trabajo de guardián, y bien hecho. Ve con cuidado en la colina.',
        },
        theSinger: {
            first: 'Algo canta en el campanario. No escuches el final de la canción.',
            manor: 'Ahora canta más fuerte, arriba en la torre. Nadie pasa esas zarzas sin una llama.',
            tower: 'Solo queda la que canta. Sube a la torre de la colina, y llévate el farol.',
        },
        baker: {
            first: 'Se fueron a la capilla, aquí al lado. No volvieron por su pan.',
            manor: 'He quitado una silla de la puerta. Solo una.',
            tower: 'He horneado. Aún no hay quien se lo coma. Pásate al amanecer.',
        },
        softEarth: {
            first: 'Cava donde la tierra esté blanda y hallarás a los que olvidamos.',
            manor: 'Devolviste a Fenn. Encuentra también a los demás. Cava donde la tierra esté blanda.',
            tower: 'Cuando haya luz saldré a leer todos los nombres que desenterraste.',
        },
        theRing: {
            first: 'A Lord Mourne lo enterraron con su anillo. Dicen que vuelve a estar en una mano.',
            manor: 'Mourne ronda por su salón, en la laguna. Dicen que no soporta una vela encendida.',
            tower: '¿El anillo está otra vez bajo tierra? Pues échale mucha encima.',
        },
        marshRoad: {
            first: 'Cerramos el camino del pantano. Lo que anda por allí solo anda en la hora de los muertos.',
            manor: 'En la hora de los muertos hay luces en el camino del pantano, y nadie que las lleve.',
            tower: 'Cuando esto acabe abriremos otra vez el camino del pantano. Tú primero.',
        },
        theHammer: {
            first: 'Una campana pide un martillo. El guardián dejó el suyo donde yacen los viejos reyes.',
            manor: 'He oído el martillo del guardián. Golpea con él la campana de las horas, en la plaza, y mira quién despierta.',
            tower: 'Hay una campana en cada piso de la torre, y tú tienes el martillo para ellas.',
        },
        aCandle: {
            first: 'Enciende una vela por mí, si encuentras el amanecer.',
            manor: 'Una vela, entonces. La vi desde aquí.',
            tower: 'Dos velas. He vuelto a contar las horas.',
        },
        atTheDoor: {
            first: 'Estuvo toda la noche arañando la puerta. Tenía la paciencia de un perro.',
            manor: 'Nada en la puerta esta noche. Aun así sigo escuchando.',
            tower: 'Abrí un poco el postigo. El aire es dulce. No se lo digas a los demás.',
        },
        isoldesKin: {
            first: 'Mi Isolde tocó esa campana cuarenta años. Ahora no la deja sonar.',
            manor: 'Mi Isolde sigue arriba, en la torre. Las zarzas le han cubierto la puerta.',
            tower: 'Sube a la colina y deja descansar a mi Isolde. Lleva su peine a su tumba.',
        },
        hush: {
            first: 'Chis. Chis. Oye los postigos.',
            manor: 'Ya no oye los postigos. Otra cosa sí.',
            tower: 'Chis. No, escucha. Solo queda una voz.',
        },
        innkeeper: {
            first: 'No hay camas. No hay cerveza. Ve a enterrar algo, sepulturero.',
            manor: 'Sigue sin haber cerveza. Pero te dejaré la lámpara encendida, sepulturero.',
            tower: 'Dos bajo tierra. Entierra al tercero, y la primera cerveza es tuya.',
        },
    },
};
