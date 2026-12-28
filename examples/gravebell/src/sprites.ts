// What is where on the sprite sheet, the sprite flags, and the palette's colours.

/** A tile and a sprite are 12 pixels square. Large things are several sprites side by side. */
export const TILE = 12;
/** From the corner of a sprite to its middle. */
export const HALF = TILE / 2;

// Sprites, counted along the sheet's rows of 16
export const S_DUG_HOLE = 7;
export const S_WEEDS_CUT = 9;
/** The four gravestones, in a row on the sheet. */
export const S_STONE_FIRST = 16;
export const S_STONE_LAST = 19;
/** The foot of a lamp post: the ground round it is lit. */
export const S_LAMP = 79;
export const S_SPADE_STUCK = 20;
export const S_SPADE_V = 21;
export const S_FLAME = 23;
export const S_FLAME_OUT = 24;
/** The gravekeeper: a tile of the props layer, so he stands in the way like a stone. */
export const S_KEEPER = 38;
export const S_NAME_PLATE = 157;
export const S_KEY = 137;
export const S_BIG_KEY = 138;
export const S_HAMMER = 139;
export const S_FANG = 140;
export const S_LANTERN = 141;
export const S_RING = 142;
export const S_COMB = 143;
export const S_SWITCH_ON = 260;
export const S_CHEST_OPEN = 262;
export const S_SCONCE_OFF = 277;
export const S_SCONCE_ON = 278;
/** A grave filled in, two sprites wide and four tall on the sheet. */
export const S_GRAVE_FILLED = 323;

/** What is on the wall over the keeper: his head, for he is two tiles tall. */
export const S_KEEPER_TOP = 845;
/** A stone of the way over the mere, drowned: it is there in the waking hour. */
export const S_DROWNED = 325;
/** The earth beside an open grave, two sprites wide. */
export const S_HEAP = 694;
/** The lid of an open grave's coffin, one sprite by two. */
export const S_LID = 687;
/** The foot of each of the three great headstones, two sprites by two, in the order of the graves. */
export const S_MONUMENTS = [48, 685, 688];

// Small things of the night, one sprite each
export const S_POOF = 109;
export const S_SPIT = 111;
export const S_GROTESQUE = 122;
export const S_GROTESQUE_OPEN = 123;
export const S_HOLE = 124;
export const S_HAND_V = 125;
export const S_ARM_V = 126;
export const S_HAND_H = 127;
export const S_ARM_H = 132;

// Figures: a list holds the frames of one of them. `drawArt` draws them

/** How wide and high a figure's picture is, in sprites. */
export const FIGURE = 2;
/** The apprentice each way: a stride, the step between, and the other stride. */
export const S_PLAYER_DOWN = [1238, 1240, 1242];
export const S_PLAYER_UP = [1244, 1246, 1270];
/** Facing right. */
export const S_PLAYER_SIDE = [1272, 1274, 1276];
export const S_PLAYER_SWINGS = 1278;
/** What the moon casts of the apprentice, and of all that walks, three sprites wide. */
export const S_SHADOW = 682;
/** The spade through its swing, four sprites by three: raised, brought down, and at rest. */
export const S_SWING_SIDE = [1080, 1084, 1120];
export const S_SWING_DOWN = [1124, 1128, 1132];
export const SWING_W = 4;
export const SWING_H = 3;

// What the night raises
/** A risen under its mound, on its way out of the ground, the hole it leaves, and its shamble. */
export const S_RISEN_MOUND = 670;
export const S_RISEN_RISE = [1302, 1304, 1306, 1308, 1310, 1328, 1330];
export const S_RISEN_HOLE = 680;
export const S_RISEN = [1296, 1298, 1300];
/** The bat, two sprites wide and one tall: its wings up, level and down. */
export const S_BAT = [664, 666, 668];
export const S_SHADE = [630, 632, 634];
export const S_PALL_FRONT = [1332, 1334, 1336];
export const S_PALL_BACK = [1338, 1340, 1342];
export const S_PALL_SIDE = [624, 626, 628];
export const S_BELLHEAD = [636, 638];
export const S_BELLHEAD_RUNG = [656, 658];
export const S_GLOOM = [660, 662];

/** The Werewolf, facing right. */
export const S_WOLF_PROWL = [1024, 1028];
export const S_WOLF_CHARGE = [1032, 1036];
export const S_WOLF_HOWL = 1072;
export const S_WOLF_STAGGER = 1076;
export const WOLF_ART_W = 4;
export const WOLF_ART_H = 3;
/** Lord Mourne, facing the apprentice, and his cloak thrown wide. */
export const S_MOURNE = [1168, 1171];
export const S_MOURNE_RAISE = 1174;
/** The Banshee: adrift, wailing, and bent. */
export const S_BANSHEE = [1177, 1180];
export const S_BANSHEE_WAIL = 1232;
export const S_BANSHEE_HUSH = 1235;
/** How wide and high Lord Mourne and the Banshee are, in sprites. */
export const TALL_W = 3;
export const TALL_H = 4;

// Sprite flags, as cart.json names them
export const FLAG_SOLID = 0;
export const FLAG_DIG = 1;
export const FLAG_CUT = 2;
export const FLAG_GRAVE = 3;
/** What can be walked on where the ground cannot: a jetty over water. */
export const FLAG_BRIDGE = 4;

// Colours (palette indices)
export const COL_NIGHT = 1;
export const COL_DEEP_NAVY = 2;
export const COL_NAVY = 3;
export const COL_SLATE = 4;
export const COL_GREY_BLUE = 5;
export const COL_LIGHT_SLATE = 6;
export const COL_PALE = 7;
export const COL_WHITE = 8;
export const COL_BLOOD = 22;
export const COL_RED = 23;
export const COL_AMBER = 25;
export const COL_PALE_FLAME = 26;
export const COL_MIST = 20;
export const COL_SPECTRAL = 31;
/** The stone of the graveyard, for the frames of the status strip: from its shade to its lit edge. */
export const COL_INK = 33;
export const COL_STONE_DARK = 51;
export const COL_STONE = 52;
export const COL_STONE_LIGHT = 53;
export const COL_STONE_PALE = 54;
export const COL_STONE_EDGE = 55;
/** What is carved on the three headstones, and the lit lip of it: nothing else is drawn in these. */
export const COL_CARVED = 111;
export const COL_CARVED_LIP = 112;
/** What it glows in once the grave is shut, and what lamps and candles burn with. */
export const COL_GLOW_DIM = 81;
export const COL_GLOW = 82;
export const COL_GLOW_BRIGHT = 83;
export const COL_GLOW_WHITE = 84;
/** The two colours of the apprentice's skin. */
export const COL_FACE = [62, 63];
/** The last colour anything is drawn in: those after it are what the dead hour shows. */
export const COL_LAST = 112;
