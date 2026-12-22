/**
 * \file            test_editor_ui.c
 * \brief           The editor (packages/editor) driven through the console with scripted
 *                  keyboard and mouse events
 *
 * Each test starts the editor on a fresh project, as `dithr-dev --editor`
 * does, sends SDL events the way a keyboard and mouse would, runs frames, and
 * reads the editor's state back with JavaScript. The bundle comes from
 * tests/editor_ui/entry.ts.
 */

#include "api/api_common.h"
#include "cart_fs.h"
#include "console.h"
#include "graphics.h"
#include "host.h"
#include "mouse.h"
#include "runtime.h"
#include "test_harness.h"
#include "test_save_dir.h"

#include <SDL3/SDL.h>
#include <stdio.h>
#include <string.h>

// Defined by CMake: the bundled editor, a folder for the editor bundle, and
// the project folder it edits
#ifndef EDITOR_UI_BUNDLE
#error "EDITOR_UI_BUNDLE must be defined at compile time"
#endif
#ifndef EDITOR_UI_EDITOR_DIR
#error "EDITOR_UI_EDITOR_DIR must be defined at compile time"
#endif
#ifndef EDITOR_UI_CART_DIR
#error "EDITOR_UI_CART_DIR must be defined at compile time"
#endif
#ifndef EDITOR_UI_EXAMPLE_DIR
#error "EDITOR_UI_EXAMPLE_DIR must be defined at compile time"
#endif

// The editor bundle's cart.json. The window is as large as the framebuffer,
// so one window pixel is one pixel.
static const char *const EDITOR_JSON = "{\n"
                                       "  \"title\": \"dithr editor ui test\",\n"
                                       "  \"display\": {\n"
                                       "    \"width\": 960,\n"
                                       "    \"height\": 500,\n"
                                       "    \"windowWidth\": 960,\n"
                                       "    \"windowHeight\": 500,\n"
                                       "    \"pauseKey\": false\n"
                                       "  },\n"
                                       "  \"timing\": { \"fps\": 60 },\n"
                                       "  \"code\": \"main.js\"\n"
                                       "}\n";

// The project's cart.json: a game whose code is built into dist/main.js
static const char *const CART_JSON = "{\n"
                                     "  \"title\": \"Score keeper\",\n"
                                     "  \"code\": \"dist/main.js\"\n"
                                     "}\n";

// The file the editor opens: src/main.ts of the cart, ten lines
static const char *const SOURCE = "// score keeper\n"
                                  "let score = 0;\n"
                                  "\n"
                                  "function addScore(points) {\n"
                                  "    score = score + points;\n"
                                  "}\n"
                                  "\n"
                                  "function resetScore() {\n"
                                  "    score = 0;\n"
                                  "}";

// ------------------------------------------------------------------
// Starting and stopping the editor
// ------------------------------------------------------------------

static void prv_frames(dtr_console_t *con, int count)
{
    int idx;

    for (idx = 0; idx < count; ++idx) {
        dtr_console_iterate(con);
        if (con->runtime->error_active) {
            fprintf(stderr, "  JS error: %s\n", con->runtime->error_msg);
        }
        DTR_ASSERT(!con->runtime->error_active);
    }
}

/*
 * Write the project's palette.hex: count greys, colour n being 0x080808 * n.
 * Carts that do not name a palette get it too, as the default file the
 * editor reads.
 */
static void prv_write_palette(int count)
{
    char text[64 * 7 + 1];
    int  len;

    len = 0;
    for (int idx = 0; idx < count; ++idx) {
        len += snprintf(text + len, sizeof(text) - (size_t)len, "%06x\n", idx * 0x080808);
    }
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/palette.hex", text, (size_t)len));
}

// Delete all that an earlier test left in the project's folder
static void prv_empty_project(void)
{
    char   path[1024];
    char **names;
    int    count;

    names = SDL_GlobDirectory(EDITOR_UI_CART_DIR, NULL, 0, &count);
    if (names == NULL) {
        return; // the first test: there is no folder yet
    }
    // A folder is listed before what is in it
    for (int idx = count - 1; idx >= 0; --idx) {
        snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, names[idx]);
        (void)SDL_RemovePath(path);
    }
    SDL_free((void *)names);
}

// Write the editor bundle and a project whose cart.json is the text given
static void prv_write_project(const char *cart_json)
{
    prv_empty_project();
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_EDITOR_DIR));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_EDITOR_DIR "/cart.json", EDITOR_JSON, strlen(EDITOR_JSON)));
    DTR_ASSERT(SDL_CopyFile(EDITOR_UI_BUNDLE, EDITOR_UI_EDITOR_DIR "/main.js"));
    // Each test starts with the editor's personal settings at their defaults
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_SETTINGS_DIR));
    (void)SDL_RemovePath(EDITOR_UI_SETTINGS_DIR "/editor.json");

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/src"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", cart_json, strlen(cart_json)));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/src/main.ts", SOURCE, strlen(SOURCE)));
    prv_write_palette(32);
}

// Start the editor on a project whose cart.json is the text given
static dtr_console_t *prv_open_project(const char *cart_json)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con;

    prv_write_project(cart_json);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT(con != NULL);
    DTR_ASSERT(con->is_editor);
    con->running = true;
    prv_frames(con, 3);
    return con;
}

// Start the editor on the project as prv_write_project and the test's own files left it
static dtr_console_t *prv_open_written(void)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con;

    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT(con != NULL);
    DTR_ASSERT(con->is_editor);
    con->running = true;
    prv_frames(con, 3);
    return con;
}

static dtr_console_t *prv_open(void)
{
    return prv_open_project(CART_JSON);
}

static const char    *prv_file(const char *rel);
static long           prv_file_len(const char *rel);
static const char    *prv_json_file(const char *rel);
static bool           prv_until(dtr_console_t *con, const char *code);
static const char    *prv_tour(dtr_console_t *con);
static void           prv_save(const char *rel, const char *text);
static dtr_console_t *prv_open_tiled(int tile_w, int tile_h, int sheet_w, int sheet_h);
static void           prv_host_tap(dtr_host_t *host, SDL_Scancode code);
static void           prv_host_ctrl(dtr_host_t *host, SDL_Scancode code, bool shift);

static const char *prv_js(dtr_console_t *con, const char *code);

/*
 * The editor catches what its own code throws and lists it in the console, so
 * that the session goes on: a test has to look for it.
 */
#define EDITOR_ERRORS                                                                              \
    "typeof consoleEntries === 'undefined' ? '' : consoleEntries().map((entry) => entry.text)"     \
    ".filter((text) => /^editor (init|update|draw):/.test(text)).join()"

static void prv_close(dtr_console_t *con)
{
    DTR_ASSERT_EQ_STR(prv_js(con, EDITOR_ERRORS), "");
    dtr_console_destroy(con);
}

// ------------------------------------------------------------------
// Reading the editor
// ------------------------------------------------------------------

/*
 * Run JavaScript in the cart and return the result as text. The buffer is
 * reused by the next call.
 */
static const char *prv_js(dtr_console_t *con, const char *code)
{
    static char out[2048];
    JSContext  *ctx;
    JSValue     val;
    const char *str;

    ctx = con->runtime->ctx;
    val = JS_Eval(ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(val)) {
        val = JS_GetException(ctx);
        str = JS_ToCString(ctx, val);
        fprintf(stderr, "  JS exception in `%s`: %s\n", code, str != NULL ? str : "?");
        JS_FreeCString(ctx, str);
        JS_FreeValue(ctx, val);
        DTR_ASSERT(false);
    }
    str = JS_ToCString(ctx, val);
    DTR_ASSERT(str != NULL);
    snprintf(out, sizeof(out), "%s", str);
    JS_FreeCString(ctx, str);
    JS_FreeValue(ctx, val);
    return out;
}

/** The number the editor draws a role of its theme in */
static int prv_role(dtr_console_t *con, const char *role)
{
    char code[64];

    snprintf(code, sizeof(code), "uikit.theme.%s", role);
    return SDL_atoi(prv_js(con, code));
}

// The rect of an area the editor asked ui.press about on an earlier frame
static void prv_area(dtr_console_t *con, const char *name, int rect[4])
{
    char code[256];

    snprintf(code,
             sizeof(code),
             "(() => { const a = areas['%s']; return [a.x, a.y, a.w, a.h].join(' '); })()",
             name);
    DTR_ASSERT_EQ_INT(
        sscanf(prv_js(con, code), "%d %d %d %d", &rect[0], &rect[1], &rect[2], &rect[3]), 4);
    DTR_ASSERT(rect[2] > 0 && rect[3] > 0);
}

// The middle of a colour's swatch in the sprite tab's palette, which must show it
static void prv_swatch(dtr_console_t *con, int colour, int *pos_x, int *pos_y)
{
    char code[384];

    snprintf(code,
             sizeof(code),
             "(() => { const a = areas.sprPal, g = palGrid(); "
             "return [a.x + (%d %% g.cols) * g.cellW + (g.cellW >> 1), "
             "a.y + (Math.floor(%d / g.cols) - st.sprPalScrollY) * g.cellH + (g.cellH >> 1)]"
             ".join(' '); })()",
             colour,
             colour);
    DTR_ASSERT_EQ_INT(sscanf(prv_js(con, code), "%d %d", pos_x, pos_y), 2);
}

/*
 * The middle of a sprite's cell in the sheet of the tab that shows. `area` is the press
 * on the sheet's sprites: "sprGrid" in the sprite tab, "mapTiles" in the map tab. The strip
 * must have been drawn, and show the sprite.
 */
static void prv_strip_cell(dtr_console_t *con, const char *area, int sprite, int *pos_x, int *pos_y)
{
    char code[768];
    int  rect[4];

    prv_area(con, area, rect);
    snprintf(code,
             sizeof(code),
             "(() => { const a = areas.%s, spr = '%s' === 'sprGrid'; "
             "const cols = sheetStrip.sheetCols(); "
             "const cw = sheetStrip.stripCellW(), ch = sheetStrip.stripCellH(); "
             "const view = sheetStrip.sheetViewOpen() ? sheetStrip.viewScroll : null; "
             "const sx = view ? view.x : spr ? st.sprScrollX : st.mapPickScrollX; "
             "const sy = view ? view.y : spr ? st.sprScrollY : st.mapPickScrollY; "
             "return [a.x + (%d %% cols - sx) * cw + (cw >> 1), "
             "a.y + (Math.floor(%d / cols) - sy) * ch + (ch >> 1)].join(' '); })()",
             area,
             area,
             sprite,
             sprite);
    DTR_ASSERT_EQ_INT(sscanf(prv_js(con, code), "%d %d", pos_x, pos_y), 2);
    DTR_ASSERT(*pos_x >= rect[0] && *pos_x < rect[0] + rect[2]);
    DTR_ASSERT(*pos_y >= rect[1] && *pos_y < rect[1] + rect[3]);
}

// How many pixels of the editor's interface layer have an editor palette colour
static int prv_count_colour(dtr_console_t *con, int colour)
{
    const dtr_graphics_t *layer;
    int                   total;
    int                   count;
    int                   idx;

    layer = con->graphics->overlay;
    DTR_ASSERT_NOT_NULL(layer);
    total = layer->width * layer->height;
    count = 0;
    for (idx = 0; idx < total; ++idx) {
        if (layer->framebuffer[idx] == (uint8_t)colour) {
            ++count;
        }
    }
    return count;
}

// How many pixels in a rect of a layer have a colour
static int prv_count_in(const dtr_graphics_t *layer, const int rect[4], int colour)
{
    int count;

    count = 0;
    for (int pos_y = rect[1]; pos_y < rect[1] + rect[3]; ++pos_y) {
        for (int pos_x = rect[0]; pos_x < rect[0] + rect[2]; ++pos_x) {
            if (layer->framebuffer[pos_y * layer->width + pos_x] == (uint8_t)colour) {
                ++count;
            }
        }
    }
    return count;
}

// ------------------------------------------------------------------
// Keyboard
// ------------------------------------------------------------------

static void prv_key(dtr_console_t *con, SDL_Scancode code, bool down)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type         = down ? SDL_EVENT_KEY_DOWN : SDL_EVENT_KEY_UP;
    evt.key.scancode = code;
    dtr_console_event(con, &evt);
}

static void prv_text(dtr_console_t *con, const char *str)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type      = SDL_EVENT_TEXT_INPUT;
    evt.text.text = str;
    dtr_console_event(con, &evt);
}

// Press and release a key, a frame for each
static void prv_tap(dtr_console_t *con, SDL_Scancode code)
{
    prv_key(con, code, true);
    prv_frames(con, 1);
    prv_key(con, code, false);
    prv_frames(con, 1);
}

// Tap a key with one or two modifiers held
static void prv_chord(dtr_console_t *con, SDL_Scancode mod, SDL_Scancode extra, SDL_Scancode code)
{
    prv_key(con, mod, true);
    if (extra != SDL_SCANCODE_UNKNOWN) {
        prv_key(con, extra, true);
    }
    prv_tap(con, code);
    if (extra != SDL_SCANCODE_UNKNOWN) {
        prv_key(con, extra, false);
    }
    prv_key(con, mod, false);
    prv_frames(con, 1);
}

static void prv_ctrl(dtr_console_t *con, SDL_Scancode code)
{
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_UNKNOWN, code);
}

// Give the project a map if it has none: its tab shows only a button that makes one then
static void prv_give_map(dtr_console_t *con)
{
    (void)prv_js(con, "if (map.width() === 0) map.create(64, 64, 'default'); 0");
}

/*
 * Open the map tab with the view at zoom 1, which the map tests' places are
 * worked out for; test_map_opens_with_larger_tiles covers the zoom it opens at.
 */
static void prv_map_tab(dtr_console_t *con)
{
    prv_give_map(con);
    prv_ctrl(con, SDL_SCANCODE_4);
    (void)prv_js(con, "st.mapZoom = 1; 0");
}

/*
 * Type text the way a keyboard sends it, one character a frame: the key goes
 * down, the text arrives, the key comes up. Letters and digits have a key;
 * anything else arrives as text only.
 */
static void prv_type(dtr_console_t *con, const char *str)
{
    SDL_Scancode code;
    char         chr[2];
    size_t       idx;

    chr[1] = '\0';
    for (idx = 0; str[idx] != '\0'; ++idx) {
        chr[0] = str[idx];
        code   = SDL_SCANCODE_UNKNOWN;
        if (chr[0] >= 'a' && chr[0] <= 'z') {
            code = (SDL_Scancode)(SDL_SCANCODE_A + (chr[0] - 'a'));
        } else if (chr[0] >= '1' && chr[0] <= '9') {
            code = (SDL_Scancode)(SDL_SCANCODE_1 + (chr[0] - '1'));
        } else if (chr[0] == '0') {
            code = SDL_SCANCODE_0;
        }
        if (code != SDL_SCANCODE_UNKNOWN) {
            prv_key(con, code, true);
        }
        prv_text(con, chr);
        prv_frames(con, 1);
        if (code != SDL_SCANCODE_UNKNOWN) {
            prv_key(con, code, false);
        }
        prv_frames(con, 1);
    }
}

// ------------------------------------------------------------------
// Mouse
// ------------------------------------------------------------------

/*
 * Move the pointer to a framebuffer position. The event names no window, so
 * SDL leaves its coordinates as they are.
 */
static void prv_move(dtr_console_t *con, int pos_x, int pos_y)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type     = SDL_EVENT_MOUSE_MOTION;
    evt.motion.x = (float)pos_x;
    evt.motion.y = (float)pos_y;
    dtr_console_event(con, &evt);
    DTR_ASSERT_EQ_INT((int)con->mouse->x, pos_x);
    DTR_ASSERT_EQ_INT((int)con->mouse->y, pos_y);
}

/*
 * `clicks` is the system's count of presses in a row: 2 makes the press the
 * second of a double click.
 */
static void prv_button_nth(dtr_console_t *con, int button, bool down, int clicks)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type          = down ? SDL_EVENT_MOUSE_BUTTON_DOWN : SDL_EVENT_MOUSE_BUTTON_UP;
    evt.button.button = (Uint8)button;
    evt.button.clicks = (Uint8)clicks;
    dtr_console_event(con, &evt);
}

static void prv_button(dtr_console_t *con, int button, bool down)
{
    prv_button_nth(con, button, down, 1);
}

static void prv_click(dtr_console_t *con, int pos_x, int pos_y)
{
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
}

// Click the middle of a tool button, named as its press is
static void prv_click_button(dtr_console_t *con, const char *name)
{
    int rect[4];

    prv_area(con, name, rect);
    prv_click(con, rect[0] + rect[2] / 2, rect[1] + rect[3] / 2);
    prv_frames(con, 1);
}

// Type a number into the value of a stepper
static void prv_set_stepper(dtr_console_t *con, const char *name, const char *text)
{
    prv_click_button(con, name);
    prv_frames(con, 1);
    for (int idx = 0; idx < 4; ++idx) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_type(con, text);
    prv_frames(con, 1);
}

// Click the middle of a colour's swatch in the sprite tab's palette
static void prv_click_swatch(dtr_console_t *con, int colour)
{
    int pos_x;
    int pos_y;

    prv_swatch(con, colour, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
}

// Press at one point, move to another a frame later, and let go there
static void prv_drag(dtr_console_t *con, int from_x, int from_y, int to_x, int to_y)
{
    prv_move(con, from_x, from_y);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, to_x, to_y);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
}

// ------------------------------------------------------------------
// Start-up and tabs
// ------------------------------------------------------------------

static void test_opens_the_cart_source(void)
{
    dtr_console_t *con = prv_open();

    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.length"), "10");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(points) {");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "0,0");

    // Typing goes into the code
    prv_type(con, "ab");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "ab// score keeper");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The editor saves into the files the project's cart.json names
// ------------------------------------------------------------------

static bool prv_project_has(const char *rel)
{
    char path[1024];

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    return SDL_GetPathInfo(path, NULL);
}

static void prv_remove_project_dir(const char *rel)
{
    char path[1024];

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    (void)SDL_RemovePath(path);
}

static void test_saves_to_project_files(void)
{
    static const char *const OWN_FILES[] = {
        "art/sheet.hex",
        "art/flags.hex",
        "sound/fx.json",
        "sound/tunes.json",
        "levels/one.json",
    };
    static const char *const JSON = "{\n"
                                    "  \"code\": \"dist/main.js\",\n"
                                    "  \"sprites\": { \"sheet\": \"art/sheet.hex\", \"flags\": "
                                    "\"art/flags.hex\" },\n"
                                    "  \"audio\": { \"sfx\": \"sound/fx.json\", \"music\": "
                                    "\"sound/tunes.json\" },\n"
                                    "  \"maps\": [\"levels/one.json\"]\n"
                                    "}\n";
    dtr_console_t           *con;
    size_t                   idx;

    prv_write_project(JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/art"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/sound"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/levels"));

    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "0");
    // The project has no map yet: make one, as opening the map tab does
    DTR_ASSERT_EQ_STR(prv_js(con, "map.create(8, 8, 'one'), map.width()"), "8");
    // Save all: Ctrl+Shift+S
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    for (idx = 0; idx < sizeof(OWN_FILES) / sizeof(OWN_FILES[0]); ++idx) {
        if (!prv_project_has(OWN_FILES[idx])) {
            fprintf(stderr, "  not saved: %s\n", OWN_FILES[idx]);
        }
        DTR_ASSERT(prv_project_has(OWN_FILES[idx]));
    }
    DTR_ASSERT(!prv_project_has("sprites.hex"));
    DTR_ASSERT(!prv_project_has("sfx.json"));
    prv_close(con);

    for (idx = 0; idx < sizeof(OWN_FILES) / sizeof(OWN_FILES[0]); ++idx) {
        prv_remove_project_dir(OWN_FILES[idx]);
    }
    prv_remove_project_dir("art");
    prv_remove_project_dir("sound");
    prv_remove_project_dir("levels");
    DTR_PASS();
}

// Frames until autosave has nothing left to write
static void prv_autosaved(dtr_console_t *con)
{
    prv_frames(con, 1);
    SDL_Delay(600);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[st.palDirty, st.fontDirty, st.sprDirty, st.flagsDirty, st.mapDirty, st.sfxDirty, "
               "st.musDirty]"
               ".some(Boolean)"),
        "false");
}

/*
 * cart.json of a new project names no asset but the palette, and the player
 * loads only what it names: the editor adds the files it saves
 */
static void test_names_files_in_cart_json(void)
{
    // As dithrkit create writes it, but for the parts that do not matter here
    static const char *const JSON = "{\n"
                                    "    \"display\": { \"palette\": \"palette.hex\" },\n"
                                    "    \"sprites\": {\n"
                                    "        \"tileW\": 8,\n"
                                    "        \"tileH\": 8\n"
                                    "    },\n"
                                    "    \"audio\": { \"channels\": 4 },\n"
                                    "    \"code\": \"dist/main.js\",\n"
                                    "    \"maps\": []\n"
                                    "}\n";
    static const char *const ONE  = "{\n"
                                    "    \"display\": { \"palette\": \"palette.hex\" },\n"
                                    "    \"sprites\": {\n"
                                    "        \"tileW\": 8,\n"
                                    "        \"tileH\": 8,\n"
                                    "        \"sheet\": \"sprites.hex\"\n"
                                    "    },\n"
                                    "    \"audio\": { \"channels\": 4 },\n"
                                    "    \"code\": \"dist/main.js\",\n"
                                    "    \"maps\": []\n"
                                    "}\n";
    static const char *const ALL  = "{\n"
                                    "    \"display\": { \"palette\": \"palette.hex\" },\n"
                                    "    \"sprites\": {\n"
                                    "        \"tileW\": 8,\n"
                                    "        \"tileH\": 8,\n"
                                    "        \"sheet\": \"sprites.hex\",\n"
                                    "        \"flags\": \"flags.hex\"\n"
                                    "    },\n"
                                    "    \"audio\": { \"channels\": 4, \"sfx\": \"sfx.json\", "
                                    "\"music\": \"music.json\" },\n"
                                    "    \"code\": \"dist/main.js\",\n"
                                    "    \"maps\": [\"map.json\"]\n"
                                    "}\n";
    dtr_console_t           *con;

    // Opened and closed: left as it was, though a file it does not name is there
    prv_write_project(JSON);
    prv_save("sfx.json", "[{\"i\": 4, \"n\": [[30, 0, 5, 0]], \"s\": 9}]");
    con = prv_open_written();
    prv_frames(con, 5);
    (void)prv_js(con, "st.activeTab = 4; 0");
    prv_frames(con, 5);
    dtr_console_event(con, &(SDL_Event){.type = SDL_EVENT_QUIT});
    prv_close(con);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), JSON);
    // ... until it is played, as a project from before the editor named its files is
    con = prv_open_written();
    (void)prv_js(con, "game.play(); 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"channels\": 4, \"sfx\": \"sfx.json\" }") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "sprites.hex") == NULL);
    prv_close(con);
    prv_remove_project_dir("sfx.json");
    prv_save("cart.json", JSON);

    // A file is named once it is saved, and the rest of cart.json stays as it was
    con = prv_open_written();
    (void)prv_js(con, "gfx.sset(1, 2, 7); st.sprDirty = true; st.msg = ''; 0");
    prv_autosaved(con);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), ONE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Saved, and named in cart.json: sprites.hex");

    // Not while cart.json has edits that are not saved: at the next save after that
    (void)prv_js(con, "openFile('cart.json'); st.buf[0] = '{ '; st.dirty = true; 0");
    (void)prv_js(con, "gfx.fset(1, 5); st.flagsDirty = true; 0");
    prv_autosaved(con);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), ONE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0] + '|' + st.dirty"), "{ |true");
    (void)prv_js(con, "st.buf[0] = '{'; st.dirty = false; 0");

    // ... one saved by hand, at once
    (void)prv_js(con,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); st.sfxDirty = true; "
                 "st.activeTab = 4; 0");
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxDirty"), "false");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"sfx\": \"sfx.json\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"flags\": \"flags.hex\"") != NULL);

    // ... and the rest
    (void)prv_js(con,
                 "st.musPatterns[0].ch[0] = 2; st.musDirty = true; "
                 "map.create(8, 8, 'cave'); map.set(1, 1, 3, 0); st.mapDirty = true; 0");
    prv_autosaved(con);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), ALL);
    // The open copy is the file
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('\\n') === fileio.readText('cart.json')"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemCounts().errors"), "0");
    prv_close(con);

    // The player has them all
    con = dtr_console_create(EDITOR_UI_CART_DIR "/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[gfx.sget(1, 2), gfx.fget(1), synth.get(2).notes[0].pitch, "
                             "map.get(1, 1)].join()"),
                      "7,5,44,3");
    prv_close(con);
    DTR_PASS();
}

// What cart.json would not load is not named: the game would lose by it
static void test_names_no_file_that_does_not_load(void)
{
    static const char *const JSON =
        "{ \"code\": \"dist/main.js\", \"display\": { \"palette\": \"palette.hex\" }, "
        "\"sprites\": { \"sheetW\": 256 } }\n";
    enum { SHEET_CHARS = 128 * 128 * 2 };
    dtr_console_t *con;
    char          *sheet;

    prv_write_project(JSON);
    prv_save("music.json", "{not json");
    prv_save("flags.hex", "\n");
    con = prv_open_written();
    // All on one line, a sheet 128 wide is not what the cart would read
    sheet = (char *)SDL_malloc(SHEET_CHARS + 1);
    DTR_ASSERT_NOT_NULL(sheet);
    SDL_memset(sheet, '0', SHEET_CHARS);
    sheet[SHEET_CHARS] = '\0';
    prv_save("sprites.hex", sheet);
    SDL_free(sheet);
    (void)prv_js(con, "st.sfxDirty = true; 0");
    prv_autosaved(con);
    DTR_ASSERT(prv_project_has("sfx.json"));
    DTR_ASSERT(strstr(prv_file("cart.json"), "sprites.hex") == NULL);
    prv_close(con);

    // As the editor writes it, with a line for each row, it has its own size
    prv_write_project(JSON);
    con = prv_open_written();
    (void)prv_js(con, "gfx.sset(1, 2, 7); st.sprDirty = true; 0");
    prv_autosaved(con);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"sprites.hex\"") != NULL);
    prv_close(con);
    con = dtr_console_create(EDITOR_UI_CART_DIR "/cart.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sheetW(), gfx.sheetH(), gfx.sget(1, 2)].join()"),
                      "128,128,7");
    prv_close(con);
    DTR_PASS();
}

static void test_png_sheet_saves_as_png(void)
{
    static const char *const JSON            = "{ \"sprites\": { \"sheet\": \"sheet.png\" } }\n";
    static const uint8_t     PNG_SIGNATURE[] = {0x89, 'P', 'N', 'G'};
    dtr_console_t           *con;
    char                     path[1024];
    uint8_t                 *data;
    size_t                   len;

    prv_remove_project_dir("sheet.png");
    con = prv_open_project(JSON);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(!prv_project_has("sprites.hex"));
    snprintf(path, sizeof(path), "%s/sheet.png", EDITOR_UI_CART_DIR);
    data = (uint8_t *)SDL_LoadFile(path, &len);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT(len > sizeof(PNG_SIGNATURE));
    DTR_ASSERT(memcmp(data, PNG_SIGNATURE, sizeof(PNG_SIGNATURE)) == 0);
    SDL_free(data);
    prv_close(con);
    prv_remove_project_dir("sheet.png");
    DTR_PASS();
}

// ------------------------------------------------------------------
// The flagship example is an editor project
// ------------------------------------------------------------------

// The example's files that the editor reads and writes
static const char *const EXAMPLE_FILES[] = {
    "palette.hex",
    "sprites.hex",
    "flags.hex",
    "map.json",
    "sfx.json",
    "music.json",
};

static bool prv_same_file(const char *path_a, const char *path_b)
{
    void  *data_a;
    void  *data_b;
    size_t len_a;
    size_t len_b;
    bool   same;

    data_a = SDL_LoadFile(path_a, &len_a);
    data_b = SDL_LoadFile(path_b, &len_b);
    same = data_a != NULL && data_b != NULL && len_a == len_b && memcmp(data_a, data_b, len_a) == 0;
    SDL_free(data_a);
    SDL_free(data_b);
    return same;
}

// Start the editor on a copy of examples/lamplighter
static dtr_console_t *prv_open_lamplighter(void)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con;
    char                        from[1024];
    char                        to[1024];
    size_t                      idx;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CopyFile(EDITOR_UI_EXAMPLE_DIR "/cart.json", EDITOR_UI_CART_DIR "/cart.json"));
    DTR_ASSERT(
        SDL_CopyFile(EDITOR_UI_EXAMPLE_DIR "/src/main.ts", EDITOR_UI_CART_DIR "/src/main.ts"));
    DTR_ASSERT(SDL_CopyFile(EDITOR_UI_EXAMPLE_DIR "/src/darkness.ts",
                            EDITOR_UI_CART_DIR "/src/darkness.ts"));
    for (idx = 0; idx < sizeof(EXAMPLE_FILES) / sizeof(EXAMPLE_FILES[0]); ++idx) {
        snprintf(from, sizeof(from), "%s/%s", EDITOR_UI_EXAMPLE_DIR, EXAMPLE_FILES[idx]);
        snprintf(to, sizeof(to), "%s/%s", EDITOR_UI_CART_DIR, EXAMPLE_FILES[idx]);
        DTR_ASSERT(SDL_CopyFile(from, to));
    }
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT(con != NULL);
    DTR_ASSERT(con->is_editor);
    con->running = true;
    prv_frames(con, 3);
    return con;
}

/*
 * Open examples/lamplighter in the editor: its sheet, flags, map, sound and
 * music load, every tab draws, and saving writes the same files back.
 */
static void test_opens_the_flagship_example(void)
{
    dtr_console_t *con;
    char           from[1024];
    char           to[1024];
    size_t         idx;
    int            tab;

    con = prv_open_lamplighter();

    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// Lamplighter");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), map.height()].join()"), "61,34");
    // The start is on a floor cell: sprite 3, stored as 4
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(4, 2)"), "4");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.objects('moth').length"), "6");
    // A lamp is solid; a lit lamp's glass is orange
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.fget(6)"), "1");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sget(58, 2)"), "9");
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(8).speed"), "16");
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.get(0).sfx.join()"), "8,9,-1,-1");

    // Every tab draws it
    for (tab = 0; tab < 6; ++tab) {
        prv_ctrl(con, (SDL_Scancode)(SDL_SCANCODE_1 + tab));
        prv_frames(con, 2);
    }

    // Save all writes back what it read
    for (idx = 0; idx < sizeof(EXAMPLE_FILES) / sizeof(EXAMPLE_FILES[0]); ++idx) {
        snprintf(to, sizeof(to), "%s/%s", EDITOR_UI_CART_DIR, EXAMPLE_FILES[idx]);
        (void)SDL_RemovePath(to);
    }
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    for (idx = 0; idx < sizeof(EXAMPLE_FILES) / sizeof(EXAMPLE_FILES[0]); ++idx) {
        if (SDL_strcmp(EXAMPLE_FILES[idx], "palette.hex") == 0) {
            continue;
        }
        snprintf(from, sizeof(from), "%s/%s", EDITOR_UI_EXAMPLE_DIR, EXAMPLE_FILES[idx]);
        snprintf(to, sizeof(to), "%s/%s", EDITOR_UI_CART_DIR, EXAMPLE_FILES[idx]);
        if (!prv_same_file(from, to)) {
            fprintf(stderr, "  saved differently: %s\n", EXAMPLE_FILES[idx]);
        }
        DTR_ASSERT(prv_same_file(from, to));
    }

    prv_close(con);
    DTR_PASS();
}

static void test_tabs_switch_by_key_and_click(void)
{
    dtr_console_t *con = prv_open();
    int            tab[4];

    prv_map_tab(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "3");
    prv_ctrl(con, SDL_SCANCODE_6);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "5");

    // The GAME tab is the sixth
    prv_ctrl(con, SDL_SCANCODE_7);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "6");

    prv_area(con, "tab:2", tab);
    prv_click(con, tab[0] + tab[2] / 2, tab[1] + tab[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "2");
    prv_area(con, "tab:4", tab);
    prv_click(con, tab[0] + tab[2] / 2, tab[1] + tab[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "4");
    prv_area(con, "tab:6", tab);
    prv_click(con, tab[0] + tab[2] / 2, tab[1] + tab[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "6");

    // The top bar is 20 pixels tall and the tabs fill it, after BACK and FORWARD
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[areas['top:back'].x, areas['tab:0'].x - areas['top:forward'].x - "
                             "areas['top:forward'].w, areas['tab:0'].y, areas['tab:0'].h].join()"),
                      "4,4,0,20");
    // The six that edit stand side by side; GAME is set apart, with RUN beside it, past the
    // room for the game's mark. The
    // commands are at the other end of the bar: undo, redo, SAVE ALL, HELP, SETTINGS
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "{ const end = (id) => areas[id].x + areas[id].w; "
                             "[areas['tab:5'].x - end('tab:4'), areas['tab:6'].x - end('tab:5'), "
                             "areas['top:run'].x - end('tab:6'), "
                             "areas['top:undo'].x - end('top:run') > 300, "
                             "areas['top:undo'].x < areas['top:redo'].x, "
                             "areas['top:redo'].x < areas['top:saveAll'].x, "
                             "areas['top:saveAll'].x < areas.help.x, "
                             "areas.help.x < areas.settings.x, "
                             "sys.width() - end('settings')].join(); }"),
                      "0,13,20,true,true,true,true,true,4");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Prompts
// ------------------------------------------------------------------

static void test_sfx_rename(void)
{
    dtr_console_t *con  = prv_open();
    const char    *name = "sfxData.sfxNames[st.sfxSel]";

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    // The letters are the name's now, not the piano's
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "sfxName");
    prv_type(con, "abc");
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abc");
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.hasNotes(0)"), "false");
    prv_type(con, "defghijkl");
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abcdefghijkl");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abcdefghijk");

    // Enter keeps the name: the letters are the piano's again
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abcdefghijk");

    // Escape drops the change
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, name), "x");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abcdefghijk");
    // It is one step back, however long it took to type, and the dropped one is none
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxUndoStack.length"), "1");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, name), "");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, name), "abcdefghijk");

    // A name is written to the file
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"nm\":\"abcdefghijk\"") != NULL);

    prv_close(con);
    DTR_PASS();
}

// Two sounds with one name: which of them a cart plays is said while it is typed, and
// shown for as long as it is so. The patterns' names are theirs
static void test_name_clash(void)
{
    dtr_console_t *con   = prv_open();
    const char    *clash = "(() => { const c = soundNames.nameClash('sfx', st.sfxSel);"
                           " return c ? [c.other, c.hidden, c.text].join() : 'none'; })()";

    (void)prv_js(con,
                 "sfxData.sfxNames[2] = 'hop'; sfxData.sfxNames[7] = 'hop'; st.sfxSel = 4;"
                 "musNames[1] = 'cave'; st.musSel = 3; 0");
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, clash), "none");
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_type(con, "ho");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg.includes('sfx.play')"), "false");
    prv_type(con, "p");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "sfx.play(\"hop\") plays 002, not this one");
    DTR_ASSERT_EQ_STR(prv_js(con, clash), "2,true,sfx.play(\"hop\") plays 002, not this one");
    // It may be on the way to another name: nothing is wrong any more
    prv_type(con, "s");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg + '|' + soundNames.nameClash('sfx', 4)"), "|null");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);

    // The one that plays says so of the next, and a sound with no name clashes with none
    (void)prv_js(con, "st.sfxSel = 2; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, clash), "7,false,sfx.play(\"hop\") plays this, not 007");
    (void)prv_js(con, "st.sfxSel = 0; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, clash), "none");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(soundNames.nameClash('music', 2))"), "null");

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_type(con, "hop");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(soundNames.nameClash('music', 3))"), "null");
    for (int32_t idx = 0; idx < 3; ++idx) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_type(con, "cave");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "mus.play(\"cave\") plays 001, not this one");

    prv_close(con);
    DTR_PASS();
}

// A song has its chorus more than once: SONG does not warn of a name it has again, and
// PATTERN says it of the pattern that is chosen. SOUNDS does warn, as two sounds are meant apart
static void test_song_repeats_a_name(void)
{
    dtr_console_t *con  = prv_open();
    int            warn = prv_role(con, "warning");
    int            before;

    (void)prv_js(con, "musNames[1] = 'cave'; musNames[2] = 'cove'; st.musSel = 5; 0");
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    before = prv_count_colour(con, warn);
    (void)prv_js(con, "musNames[2] = 'cave'; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "soundNames.nameClash('music', 2).hidden"), "true");
    DTR_ASSERT_EQ_INT(prv_count_colour(con, warn), before);
    (void)prv_js(con, "st.musSel = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_count_colour(con, warn) > before);

    (void)prv_js(con,
                 "sfxData.sfxNames[2] = 'cave'; sfxData.sfxNames[7] = 'cove'; st.sfxSel = 4; 0");
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    before = prv_count_colour(con, warn);
    (void)prv_js(con, "sfxData.sfxNames[7] = 'cave'; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_count_colour(con, warn) > before);

    prv_close(con);
    DTR_PASS();
}

// A sound and a pattern have names of 31 characters at most, cut where they do not fit: the
// whole of one is then its tip
static void test_long_sound_names(void)
{
    const char    *whole = "abcdefghijklmnopqrstuvwxyz01234";
    const char    *tip   = "uikit.tipShown()?.lines.join('|')";
    dtr_console_t *con   = prv_open();
    int            list[4];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_type(con, "abcdefghijklmnopqrstuvwxyz0123456789");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.sfxNames[0]"), whole);
    prv_area(con, "sfxList", list);
    prv_move(con, list[0] + 50, list[1] + 5);
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, tip), whole);

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_type(con, "abcdefghijklmnopqrstuvwxyz0123456789");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "musNames[0]"), whole);
    prv_area(con, "musSong", list);
    prv_move(con, list[0] + 50, list[1] + 5);
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, tip), whole);
    prv_close(con);
    DTR_PASS();
}

static void test_prompt_caret(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "1234");

    // Typing and deleting happen at the caret
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_type(con, "5");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "12534");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "1254");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_type(con, "67");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "671254");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "67254");
    prv_tap(con, SDL_SCANCODE_END);
    prv_type(con, "9");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "672549");

    // One that opens again is empty, with its caret at the end of what is typed
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.tabAskOpen()"), "false");
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "12");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "1");

    prv_close(con);
    DTR_PASS();
}

static void test_music_rename(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    (void)prv_js(con, "st.musPatterns[0].ch[0] = 5; 0");
    prv_tap(con, SDL_SCANCODE_F2);
    // The keys are the name's: Space plays nothing, and digits are no sound
    prv_type(con, "tune 1!xyzab");
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[musNames[0], mus.current(), st.musPatterns[0].ch[0]].join()"),
                      "tune 1!xyzab,-1,5");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.current()"), "0");
    prv_tap(con, SDL_SCANCODE_SPACE);
    // It is one step back
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "musNames[0]"), "");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "musNames[0]"), "tune 1!xyzab");

    prv_close(con);
    DTR_PASS();
}

// The pop-up of the map tab that is open: its name, its size and what is wrong with it
#define MAP_FORM                                                                                   \
    "(() => { const f = tabAsk.shownForm(); return f ? [f.name, f.w, f.h, f.error].join() : "      \
    "'none'; })()"

static void test_map_resize(void)
{
    dtr_console_t *con = prv_open();

    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "default,64,64,");

    // Tab goes to the width, all of it chosen: what is typed takes its place, digits only, four
    // at most
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "4a8x123");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_tap(con, SDL_SCANCODE_DELETE);
    // ... then to the height; what was typed in the width is kept
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "default,12,64,");
    prv_type(con, "60");
    // ... and Shift+Tab back: End leaves the number to be added to
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_tap(con, SDL_SCANCODE_END);
    prv_type(con, "8");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.width(), map.height()].join()"),
                      "false,128,60");

    // A number typed is used by a press on APPLY too, with no Enter before it
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_set_stepper(con, "tabAsk:h:value", "50");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.width(), map.height()].join()"),
                      "false,128,50");
    // ... and by a press on its own button, which steps on from it
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_set_stepper(con, "tabAsk:h:value", "59");
    prv_click_button(con, "tabAsk:h:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "default,128,60,");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.width(), map.height()].join()"),
                      "false,128,60");

    // Escape leaves the size alone: once for the field, once for the pop-up
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.width()].join()"), "false,128");

    // While it is open the keys are its own: B in the name chooses no tool, and the view stays
    (void)prv_js(con, "st.mapTool = 1; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_type(con, "bad");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapTool, st.mapCamX].join() + " MAP_FORM), "1,0bad,128,60,");
    prv_click_button(con, "tabAsk:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.current()].join()"), "false,default");

    prv_close(con);
    DTR_PASS();
}

static void test_map_rename_layer(void)
{
    dtr_console_t *con = prv_open();

    prv_map_tab(con);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "Layer 1,0,0,");
    // The whole name is chosen: what is typed takes its place
    prv_type(con, "ground two");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.layers().join()].join()"),
                      "false,ground two");

    // It can be undone and done again
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join()"), "Layer 1");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join()"), "ground two");

    // A name stops at 31 characters, and an empty one is not taken
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    prv_type(con, "0123456789012345678901234567890123456789");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name.length"), "31");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), ",0,0,Give it a name");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), map.layers().join()].join()"),
                      "false,ground two");

    prv_close(con);
    DTR_PASS();
}

static void test_sprite_goto(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "");
    prv_type(con, "1x7");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "17");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "2");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.sprSel].join()"), "false,12");

    // A keypad digit counts when the system sends its text (Num Lock on)
    prv_tap(con, SDL_SCANCODE_N);
    prv_key(con, SDL_SCANCODE_KP_5, true);
    prv_text(con, "5");
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_KP_5, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "5");
    // and not when it sends none
    prv_tap(con, SDL_SCANCODE_KP_3);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "5");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "5");

    // A number past the last sprite is not taken, and it says which that is
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "99999");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprSel, tabAsk.shownForm().error].join()"),
                      "5,The last sprite is 255");
    prv_tap(con, SDL_SCANCODE_ESCAPE);

    // Escape keeps the sprite
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.sprSel].join()"), "false,5");

    // SHEET's menu asks the same, for who does not know the key
    prv_click_button(con, "sprSheet:more");
    prv_click_button(con, "sprSheet:more:menu:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.tabAskOpen()"), "true");
    prv_type(con, "7");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.sprSel].join()"), "false,7");
    // Its other line writes the sheet as a PNG, as Ctrl+Shift+E does
    prv_click_button(con, "sprSheet:more");
    prv_click_button(con, "sprSheet:more:menu:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Exported spritesheet.png");
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/spritesheet.png"));

    prv_close(con);
    DTR_PASS();
}

// Ctrl+F is the SEARCH pane: what is typed is looked for, and Enter goes from match to match
static void test_find(void)
{
    const char    *place = "[st.fname, st.cy, st.anchor ? st.anchor.x : -1, st.cx].join()";
    dtr_console_t *con   = prv_open();
    int            match_colour;
    int            before;

    match_colour = prv_role(con, "focus"); // MATCHBG in the editor's config.ts
    before       = prv_count_colour(con, match_colour);

    // The pane shows, with the keys in its field and no replace field
    prv_ctrl(con, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sideTab, uikit.focus(), searchPane.searchChange().open].join()"),
        "1,search:text,false");
    prv_type(con, "pointsx");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "searchPane.searchQuery().text"), "points");
    // Nothing typed into the field reaches the code
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// score keeper");

    // Matches are marked while the pane shows
    prv_frames(con, 20);
    DTR_ASSERT(prv_count_colour(con, match_colour) > before);

    // Enter goes to the next match and chooses it
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "src/main.ts,3,18,24");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "src/main.ts,4,20,26");

    // Esc gives the keys to the code, with the pane as it is; another drops what is chosen
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideTab, String(uikit.focus())].join()"), "1,null");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st.anchor)"), "null");
    // On FILES nothing is marked
    prv_click_button(con, "files:pane:tab:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_count_colour(con, match_colour), before);

    // The pane opens again with its text, chosen: what is typed takes its place
    prv_ctrl(con, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sideTab, uikit.focus(), searchPane.searchQuery().text].join()"),
        "1,search:text,points");
    prv_type(con, "keeper");
    DTR_ASSERT_EQ_STR(prv_js(con, "searchPane.searchQuery().text"), "keeper");

    prv_close(con);
    DTR_PASS();
}

/*
 * Replacing from the SEARCH pane: Enter in the replace field replaces the
 * match chosen and goes on, the button on a line replaces that line's, ALL
 * every match in every file. Each is an edit that undo takes back, and
 * nothing is written
 */
static void test_replace(void)
{
    const char    *place = "[st.cy, st.anchor ? st.anchor.x : -1, st.cx].join()";
    const char    *state = "[st.sideTab, uikit.focus(), searchPane.searchChange().open].join()";
    dtr_console_t *con   = prv_open();
    int            list[4];
    int            line;

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    line = SDL_atoi(prv_js(con, "uikit.size.line"));

    // Ctrl+H shows the pane with its replace field, and so does Ctrl+Alt+F
    // (Cmd+Option+F on macOS); the arrow beside the field shuts and opens it
    prv_ctrl(con, SDL_SCANCODE_H);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "1,search:text,true");
    prv_click_button(con, "search:more");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "1,search:text,false");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LALT, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "1,search:text,true");

    // Tab moves between the two fields, each with its own text
    prv_type(con, "points");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "n");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[uikit.focus(), searchPane.searchQuery().text, "
                             "searchPane.searchChange().text].join()"),
                      "search:replace,points,n");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// score keeper");

    // Enter replaces the match chosen and goes to the next: the first only goes
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(points) {");
    DTR_ASSERT_EQ_STR(prv_js(con, place), "3,18,24");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(n) {");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + points;");
    DTR_ASSERT_EQ_STR(prv_js(con, place), "4,20,26");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + n;");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, uikit.focus()].join()"), "true,search:replace");
    // ... and each is one edit to undo; the file on disk is as it was
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[3], st.buf[4]].join('|')"),
                      "function addScore(n) {|    score = score + points;");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(points) {");
    DTR_ASSERT_EQ_STR(prv_file("src/main.ts"), SOURCE);

    // A line of the list shows what it becomes, and the button on the line under the pointer
    // replaces that line's matches
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "searchPane.searchFound().files.join()"), "src/main.ts");
    prv_area(con, "search:list", list);
    prv_move(con, list[0] + 60, list[1] + (2 * line) + 6);
    prv_frames(con, 2);
    prv_click_button(con, "search:one");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[3], st.buf[4], st.cy].join('|')"),
                      "function addScore(points) {|    score = score + n;|4");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + points;");
    // A line that is another since the list was made is left alone: the list is made again
    prv_frames(con, 20);
    (void)prv_js(con, "st.buf.unshift('// top'); st.invalidateCaches(); 0");
    prv_click_button(con, "search:one");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[4], st.buf[5], st.msg].join('|')"),
                      "function addScore(points) {|    score = score + points;|"
                      "That line has changed: the list is made again");
    (void)prv_js(con, "st.buf.shift(); st.invalidateCaches(); 0");
    prv_frames(con, 20);

    // ALL replaces every match. With matches in the file shown alone, it does not ask;
    // one undo takes all of them back
    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.buf[3], st.buf[4]].join('|')"),
                      "false|function addScore(n) {|    score = score + n;");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[3], st.buf[4]].join('|')"),
                      "function addScore(points) {|    score = score + points;");
    // ... and so does Ctrl+Enter in the replace field
    prv_ctrl(con, SDL_SCANCODE_H);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_ctrl(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + n;");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + points;");

    // The new text takes the case of the old with AB on, and a regular expression's groups
    prv_click_button(con, "search:keep");
    (void)prv_js(con, "searchPane.searchFor('POINTS'); searchPane.replaceWith('Total'); 0");
    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + total;");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_click_button(con, "search:keep");
    prv_click_button(con, "search:regex");
    (void)prv_js(con,
                 "searchPane.searchFor('(add|reset)Score'); searchPane.replaceWith('$1Total'); 0");
    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[3], st.buf[7]].join('|')"),
                      "function addTotal(points) {|function resetTotal() {");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_click_button(con, "search:regex");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('\\n') === fileio.readText('src/main.ts')"), "true");

    // With matches in a file that is not shown, ALL asks first, and CANCEL changes nothing
    prv_save("notes/a.txt", "points here\npoints there\n");
    (void)prv_js(con,
                 "filesPane.filesChanged(); searchPane.searchFor('points'); "
                 "searchPane.replaceWith('n'); 0");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "searchPane.searchFound().files.join()"),
                      "src/main.ts,notes/a.txt");
    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.buf[4]].join('|')"),
                      "true|    score = score + points;");
    // ... nor does what is typed under the question
    prv_type(con, "q");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], searchPane.searchQuery().text].join('|')"),
                      "// score keeper|points");
    prv_click_button(con, "fileAsk:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[fileOps.fileOpOpen(), st.buf[4], st.openFiles.length].join('|')"),
        "false|    score = score + points;|1");
    // Asked from the replace field, the field has the keys again after the answer
    prv_ctrl(con, SDL_SCANCODE_H);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_ctrl(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpOpen()"), "true");
    prv_click_button(con, "fileAsk:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), uikit.focus(), st.buf[4]].join('|')"),
                      "false|search:replace|    score = score + points;");
    // (its text is chosen, as when it is given the keys: what is typed takes its place)
    prv_type(con, "m");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], searchPane.searchChange().text].join('|')"),
                      "// score keeper|m");
    (void)prv_js(con, "searchPane.replaceWith('n'); 0");
    prv_frames(con, 2);
    // REPLACE ALL changes each file as an edit: the other is opened, not saved, and the
    // file that was shown is shown again
    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    prv_click_button(con, "fileAsk:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(f => [st.fname, st.dirty, st.buf[4], f.path, f.dirty, "
                             "f.buf.join('+')].join('|'))(st.openFiles[1])"),
                      "src/main.ts|true|    score = score + n;|notes/a.txt|true|n here+n there+");
    DTR_ASSERT_EQ_STR(prv_file("notes/a.txt"), "points here\npoints there\n");
    DTR_ASSERT_EQ_STR(prv_file("src/main.ts"), SOURCE);
    // ... and nothing is left to find
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "searchPane.searchFound().matches"), "0");

    // Under the help the replace field takes no key, and has the keys again after
    prv_ctrl(con, SDL_SCANCODE_H);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    prv_type(con, "q");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, searchPane.searchChange().text].join()"),
                      "true,n");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, uikit.focus()].join()"),
                      "false,search:replace");

    prv_close(con);
    DTR_PASS();
}

/*
 * Edits kept for a file from the last run are what opening it shows: they
 * are what is searched and replaced in. A file whose kept edits wait for an
 * answer is left alone.
 */
static void test_replace_with_kept_edits(void)
{
    dtr_console_t *con = prv_open();

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("notes/c.txt", "points one\npoints two\n");
    prv_save("notes/d.txt", "points d\n");
    // Edits to c.txt as it is on disk, with one match where the file has two; and edits to
    // another d.txt than the one on disk
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[fileio.writeText('.dithr/unsaved-notes-c.txt', JSON.stringify({text: "
               "'intro\\npoints one\\n', base: textHash(fileio.readText('notes/c.txt'))})), "
               "fileio.writeText('.dithr/unsaved-notes-d.txt', JSON.stringify({text: "
               "'mine\\n', base: 'another'}))].join()"),
        "true,true");
    prv_ctrl(con, SDL_SCANCODE_H);
    (void)prv_js(con,
                 "filesPane.filesChanged(); searchPane.searchFor('points'); "
                 "searchPane.replaceWith('n'); 0");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(f => [f.matches, f.files.join()].join('|'))"
                             "(searchPane.searchFound())"),
                      "4|src/main.ts,notes/c.txt,notes/d.txt");

    prv_click_button(con, "search:all");
    prv_frames(con, 2);
    prv_click_button(con, "fileAsk:1");
    prv_frames(con, 2);
    // The kept edits were replaced in; the file with a question is open, as it is on disk
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(f => [st.fname, st.buf[4], f[1].path, f[1].dirty, "
                             "f[1].buf.join('+'), f[2].path, f[2].dirty, f[2].buf.join('+'), "
                             "f[2].undoStack.length, conflictOpen()].join('|'))(st.openFiles)"),
                      "src/main.ts|    score = score + n;|notes/c.txt|true|intro+n one+|"
                      "notes/d.txt|false|points d+|0|true");
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "Replaced 3 in 2 files") != NULL);
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "1 more waits for your answer") != NULL);
    // K brings its kept edits back, and nothing that was replaced is lost with them
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(f => [conflictOpen(), f.dirty, f.buf.join('+')].join('|'))"
                             "(st.openFiles[2])"),
                      "false|true|mine+");
    DTR_ASSERT_EQ_STR(prv_file("notes/c.txt"), "points one\npoints two\n");

    prv_close(con);
    DTR_PASS();
}

static void test_goto_line(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "x8y");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "8");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.cy, st.cx].join()"), "false,7,0");
    // The Enter that answered it is not the code's
    prv_frames(con, 2);

    // Line 0 is not taken; Enter with nothing typed closes it and stays
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().error"), "The first line is 1");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(tabAsk.shownForm())"),
                      "{\"name\":\"\",\"w\":0,\"h\":0,\"error\":\"\"}");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.cy].join()"), "false,7");
    // GO goes there too, to the last line when there are fewer
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "999");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.cy === st.buf.length - 1].join()"),
                      "false,true");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('').length"), "122");

    prv_close(con);
    DTR_PASS();
}

static void test_no_vim_mode(void)
{
    dtr_console_t *con = prv_open();

    // Vim mode is gone: Ctrl+` toggles nothing and typed letters go into the code
    prv_ctrl(con, SDL_SCANCODE_GRAVE);
    prv_type(con, "jj");
    DTR_ASSERT_EQ_STR(prv_js(con, "typeof st.vimEnabled"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, st.buf[0].slice(0, 2)].join()"), "0,2,jj");

    prv_close(con);
    DTR_PASS();
}

/** The width of a character and the height of a line of code in the editor, in pixels */
static void prv_cell(dtr_console_t *con, int *cw, int *lh)
{
    *cw = SDL_atoi(prv_js(con, "config.CODE_CW"));
    *lh = SDL_atoi(prv_js(con, "config.LINE_H"));
}

static void test_code_click_places_cursor(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];
    int            cw;
    int            lh;

    // Characters are cw pixels wide and lines lh pixels tall
    prv_cell(con, &cw, &lh);
    prv_area(con, "codeText", text);
    prv_click(con, text[0] + (4 * cw) + (cw / 2), text[1] + (1 * lh) + (lh / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "1,4");
    // Past the end of a line, the cursor goes to its end
    prv_click(con, text[0] + (60 * cw), text[1] + (5 * lh) + (lh / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "5,1");

    // A drag selects from where it started
    prv_move(con, text[0] + (4 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, text[0] + (9 * cw) + (cw / 2), text[1] + (4 * lh) + (lh / 2));
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy, st.cx].join()"), "3,4,4,9");

    prv_close(con);
    DTR_PASS();
}

static void test_code_font_size(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];
    int            cw;
    int            lh;

    // The code is in sm, as the rest of the editor, until a size is chosen
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, config.CODE_CW, config.CW].join()"),
                      "sm,6,6");

    // Ctrl+= makes only the code's text larger
    prv_ctrl(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, config.CODE_CW, config.LINE_H].join()"),
                      "md,8,16");
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CW, config.CH].join()"), "6,10");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Code font: md");
    // The gutter widens with it, and a click finds the character in the new size
    prv_cell(con, &cw, &lh);
    prv_area(con, "codeText", text);
    DTR_ASSERT_EQ_INT(text[0], SDL_atoi(prv_js(con, "config.FILES_W + config.PANE_GAP")) + (6 * 8));
    prv_click(con, text[0] + (4 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "3,4");

    // Up to xl, and no further
    prv_ctrl(con, SDL_SCANCODE_EQUALS);
    prv_ctrl(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "config.CODE_FONT"), "xl");
    prv_ctrl(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, st.msg].join()"),
                      "xl,Code font: xl is the largest");

    // Ctrl+- makes it smaller, down to xs; Ctrl+0 puts the default back
    for (int step = 0; step < 4; ++step) {
        prv_ctrl(con, SDL_SCANCODE_MINUS);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, config.CODE_CW, config.LINE_H].join()"),
                      "xs,5,10");
    prv_ctrl(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Code font: xs is the smallest");
    prv_ctrl(con, SDL_SCANCODE_0);
    DTR_ASSERT_EQ_STR(prv_js(con, "config.CODE_FONT"), "sm");
    // The interface's text stayed in sm throughout
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CW, config.CH].join()"), "6,10");

    // On the SFX tab Ctrl+- is the code font's too, not the sound's speed as - is
    (void)prv_js(con, "st.activeTab = 4; globalThis.speed = synth.get(0).speed; 0");
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, synth.get(0).speed === speed].join()"),
                      "xs,true");

    // Without the dev runtime's host there is no settings file
    DTR_ASSERT_EQ_STR(prv_js(con, "String(dev.settings())"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.settings('{}')"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "try { dev.settings(1); 'no' } catch (e) { e.name }"),
                      "TypeError");

    prv_close(con);
    DTR_PASS();
}

/*
 * Press the left button where the pointer is as the `clicks`th press in a row,
 * hold it for a few frames as a hand does, and let go.
 */
static void prv_press_nth(dtr_console_t *con, int clicks)
{
    prv_button_nth(con, SDL_BUTTON_LEFT, true, clicks);
    prv_frames(con, 4);
    prv_button_nth(con, SDL_BUTTON_LEFT, false, clicks);
    prv_frames(con, 1);
}

static void test_code_double_and_triple_click(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];
    int            cw;
    int            lh;
    const char    *sel = "st.anchor ? [st.anchor.y, st.anchor.x, st.cy, st.cx].join() : 'none'";

    // Line 3 is "function addScore(points) {": point at the S of addScore
    prv_cell(con, &cw, &lh);
    prv_area(con, "codeText", text);
    prv_move(con, text[0] + (12 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);

    // Holding still selects nothing
    prv_press_nth(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "none");

    // The second press selects the word, the third the line
    prv_press_nth(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,9,3,17");
    prv_press_nth(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,0,3,27");
    // and further presses keep the line
    prv_press_nth(con, 4);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,0,3,27");

    // A press the system counts as a new one places the cursor again
    prv_press_nth(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor === null, st.cy, st.cx].join()"), "true,3,12");

    // Dragging after a double click selects by whole words: on to "points"
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 2);
    prv_frames(con, 1);
    prv_move(con, text[0] + (20 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,9,3,24");
    // back to "function", which turns the selection round
    prv_move(con, text[0] + (2 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,3,0");
    // and to a line above, "let score = 0;"
    prv_move(con, text[0] + (5 * cw) + (cw / 2), text[1] + (1 * lh) + (lh / 2));
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,1,4");
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,1,4");

    // Dragging after a triple click selects by whole lines
    prv_move(con, text[0] + (12 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 3);
    prv_frames(con, 1);
    prv_move(con, text[0] + (2 * cw) + (cw / 2), text[1] + (4 * lh) + (lh / 2));
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy].join()"), "3,0,4");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cx === st.buf[4].length"), "true");
    prv_move(con, text[0] + (2 * cw) + (cw / 2), text[1] + (2 * lh) + (lh / 2));
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,27,2,0");
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 3);
    prv_frames(con, 1);

    prv_close(con);
    DTR_PASS();
}

/*
 * A click chooses no text, so the first key after it does its own work: Backspace
 * and Delete take a character, and a line that is copied is not left half chosen.
 */
static void test_code_keys_after_a_click(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];
    int            cw;
    int            lh;

    // Line 3 is "function addScore(points) {": a press before the S, held as a hand holds it
    prv_cell(con, &cw, &lh);
    prv_area(con, "codeText", text);
    prv_move(con, text[0] + (12 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 1);
    prv_press_nth(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor === null, st.cy, st.cx].join()"), "true,3,12");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function adScore(points) {");
    prv_press_nth(con, 1);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function adSore(points) {");
    // One step of undo for each
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function adScore(points) {");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(points) {");

    // Ctrl+D after a click copies the line and chooses nothing
    prv_press_nth(con, 1);
    prv_ctrl(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor === null, st.cy, st.buf[4]].join('|')"),
                      "true|4|function addScore(points) {");
    prv_ctrl(con, SDL_SCANCODE_Z);

    // A drag out and back chooses nothing either: Backspace takes one character
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 1);
    prv_frames(con, 2);
    prv_move(con, text[0] + (20 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy, st.cx].join()"), "3,12,3,20");
    prv_move(con, text[0] + (12 * cw) + (cw / 2), text[1] + (3 * lh) + (lh / 2));
    prv_frames(con, 2);
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "3,12");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor === null, st.buf[3]].join('|')"),
                      "true|function adScore(points) {");

    // Shift with an arrow key there and back does the same
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function adcore(points) {");

    prv_close(con);
    DTR_PASS();
}

/**
 * Ctrl+Home and Ctrl+End go to the start of the file and its end, and with
 * Shift they select up to there.
 */
static void test_code_file_start_and_end(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_END);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.anchor === null, st.cy === st.buf.length - 1,"
                             " st.cx === st.buf[st.cy].length, st.cy > 3].join()"),
                      "true,true,true,true");
    prv_ctrl(con, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor === null, st.cy, st.cx].join()"), "true,0,0");

    // With Shift the text from the caret to the end is selected, and typing replaces it
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_END);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy === st.buf.length - 1].join()"),
                      "3,0,true");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf.length, st.buf[3], st.cy].join('|')"), "4||3");
    prv_ctrl(con, SDL_SCANCODE_Z);

    // And back from the end to the start
    prv_ctrl(con, SDL_SCANCODE_END);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y === st.buf.length - 1, st.cy, st.cx].join()"),
                      "true,0,0");
    // A plain Ctrl+Home lets go of the selection
    prv_ctrl(con, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.anchor === null"), "true");

    prv_close(con);
    DTR_PASS();
}

static void test_code_click_when_scrolled(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];
    int            cw;
    int            lh;

    // Sixty more lines, shown from line 20 and column 3
    prv_cell(con, &cw, &lh);
    prv_area(con, "codeText", text);
    (void)prv_js(con,
                 "for (let i = 0; i < 60; i++) st.buf.push('line number ' + i);"
                 "st.oy = st.targetOy = 20; st.ox = 3; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.oy, st.ox].join()"), "20,3");
    prv_click(con, text[0] + (4 * cw) + (cw / 2), text[1] + (6 * lh) + lh - 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "26,7");
    // The first pixel of the text is its first cell
    prv_click(con, text[0], text[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "20,3");

    // A click in the line numbers leaves the cursor alone
    prv_click(con, text[0] - 1, text[1] + (8 * lh) + (lh / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "20,3");

    // Scrolled far to the right, a click goes to the end of its line
    (void)prv_js(con, "st.ox = 40; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.oy, st.ox].join()"), "16,40");
    prv_click(con, text[0] + text[2] - 20, text[1] + (8 * lh) + (lh / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, st.buf[24]].join()"), "24,14,line number 14");

    prv_close(con);
    DTR_PASS();
}

/*
 * SHEET marks each sprite that has nothing drawn with faint lines at its left and top, so an
 * empty sheet shows where its sprites are. No line lies over a sprite that has a drawing.
 */
static void test_sheet_marks_empty_sprites(void)
{
    dtr_console_t *con = prv_open();
    int            cell[4];
    int            pos_x;
    int            pos_y;
    int            sprite;
    char           code[128];

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    // The first sprite of the top row, after the one chosen, with nothing drawn
    sprite =
        SDL_atoi(prv_js(con,
                        "(() => { const z = sheetStrip.stripZoom(); "
                        "const tw = sheetStrip.stripCellW() / z, th = sheetStrip.stripCellH() / z; "
                        "globalThis.tileSize = [tw, th]; "
                        "for (let n = 1; n < sheetStrip.sheetCols(); n++) { let any = false; "
                        "for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) "
                        "if (gfx.sget(n * tw + x, y)) any = true; "
                        "if (!any) return n; } return -1; })()"));
    DTR_ASSERT(sprite > 0);
    cell[2] = SDL_atoi(prv_js(con, "sheetStrip.stripCellW()"));
    cell[3] = SDL_atoi(prv_js(con, "sheetStrip.stripCellH()"));
    prv_strip_cell(con, "sprGrid", sprite, &pos_x, &pos_y);
    cell[0] = pos_x - (cell[2] >> 1);
    cell[1] = pos_y - (cell[3] >> 1);
    // The pointer is elsewhere: the sprite under it is outlined
    prv_move(con, 4, 4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, prv_role(con, "raised")),
                      cell[2] + cell[3] - 1);

    // One pixel drawn in it, and its lines are gone; cleared, and they are back
    snprintf(code, sizeof(code), "gfx.sset(%d * tileSize[0] + 2, 3, 7)", sprite);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, prv_role(con, "raised")), 0);
    snprintf(code, sizeof(code), "gfx.sset(%d * tileSize[0] + 2, 3, 0)", sprite);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, prv_role(con, "raised")),
                      cell[2] + cell[3] - 1);

    prv_close(con);
    DTR_PASS();
}

static void test_sprite_palette_and_canvas(void)
{
    dtr_console_t *con = prv_open();
    int            canvas[4];
    int            pos_x;
    int            pos_y;

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_area(con, "sprCanvas", canvas);

    // The project's 32 colours have the large swatches, four to a row
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(palGrid())"),
                      "{\"cols\":4,\"cellW\":38,\"cellH\":26}");
    prv_click_swatch(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "3");
    prv_click_swatch(con, 22);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "22");

    // A drag that starts on the palette does not paint on the canvas
    (void)prv_js(con, "globalThis.before = gfx.sheetData()");
    prv_swatch(con, 22, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    prv_frames(con, 2);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetData() === before"), "true");

    // A click on the canvas does
    prv_click(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetData() === before"), "false");

    prv_close(con);
    DTR_PASS();
}

static void test_sprite_content_layer(void)
{
    dtr_console_t        *con = prv_open();
    const dtr_graphics_t *screen;
    const dtr_graphics_t *layer;
    int                   canvas[4];
    int                   pos_x;
    int                   pos_y;
    int                   swatch;

    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "gfx.sset(0, 0, 5), st.sprSel = 0, st.sprCol = 1, 0");
    prv_frames(con, 1);
    prv_area(con, "sprCanvas", canvas);
    screen = con->graphics;
    layer  = con->graphics->overlay;
    DTR_ASSERT_NOT_NULL(layer);

    // A swatch is a window in the interface onto its colour in the content layer
    prv_swatch(con, 3, &pos_x, &pos_y);
    swatch = pos_y * screen->width + pos_x;
    DTR_ASSERT_EQ_INT(layer->framebuffer[swatch], 0);
    DTR_ASSERT_EQ_INT(screen->framebuffer[swatch], 3);

    // The sprite's pixels are drawn in the project's colours, under the interface
    DTR_ASSERT(prv_count_in(screen, canvas, 5) > 4);
    DTR_ASSERT(prv_count_in(layer, canvas, 0) > 0);

    prv_close(con);
    DTR_PASS();
}

// setEditorNumber's result for a cart.json's text, as JSON
static const char *prv_edit_json(dtr_console_t *con, const char *text)
{
    char code[512];

    snprintf(code, sizeof(code), "JSON.stringify(setEditorNumber(%s, 'indent', 4))", text);
    return prv_js(con, code);
}

static void test_cart_json_edit(void)
{
    dtr_console_t *con = prv_open();

    // Only the value changes: spacing, order and the other lines are kept
    DTR_ASSERT_EQ_STR(
        prv_edit_json(con, "'{\\n  \"a\": 1,\\n  \"editor\": { \"indent\": 2 }\\n}\\n'"),
        "\"{\\n  \\\"a\\\": 1,\\n  \\\"editor\\\": { \\\"indent\\\": 4 }\\n}\\n\"");
    // A section without the setting gets it last, set apart as the one before
    DTR_ASSERT_EQ_STR(
        prv_edit_json(con,
                      "'{\\n    \"editor\": {\\n        \"x\": [1, {\"y\": \"}\"}]\\n    }\\n}'"),
        "\"{\\n    \\\"editor\\\": {\\n        \\\"x\\\": [1, {\\\"y\\\": \\\"}\\\"}],\\n        "
        "\\\"indent\\\": 4\\n    }\\n}\"");
    // No section: one is added at the end; an empty object gets it inside
    DTR_ASSERT_EQ_STR(prv_edit_json(con, "'{\"a\": \"b\\\\\"c\"}'"),
                      "\"{\\\"a\\\": \\\"b\\\\\\\"c\\\",\\\"editor\\\": { \\\"indent\\\": 4 }}\"");
    DTR_ASSERT_EQ_STR(prv_edit_json(con, "'{}'"), "\"{ \\\"editor\\\": { \\\"indent\\\": 4 } }\"");
    // A section that is not an object is replaced; of two, the last is the one read
    DTR_ASSERT_EQ_STR(prv_edit_json(con, "'{\"editor\": null}'"),
                      "\"{\\\"editor\\\": { \\\"indent\\\": 4 }}\"");
    DTR_ASSERT_EQ_STR(
        prv_edit_json(con, "'{\"editor\": {\"indent\": 1}, \"editor\": {\"indent\": 2}}'"),
        "\"{\\\"editor\\\": {\\\"indent\\\": 1}, \\\"editor\\\": {\\\"indent\\\": 4}}\"");
    // Text that is not a JSON object is left alone
    DTR_ASSERT_EQ_STR(prv_edit_json(con, "'{ oops'"), "null");
    DTR_ASSERT_EQ_STR(prv_edit_json(con, "'[1]'"), "null");

    prv_close(con);
    DTR_PASS();
}

// withValue's result for a cart.json's text, as JSON: a value of the settings' CART page changed
static const char *
prv_cart_value(dtr_console_t *con, const char *text, const char *field, const char *value)
{
    char code[512];

    snprintf(
        code, sizeof(code), "JSON.stringify(cartForm.withValue(%s, '%s', %s))", text, field, value);
    return prv_js(con, code);
}

static void test_cart_json_values(void)
{
    static const char BASE[] = "'{\\n  \"title\": \"A\",\\n  \"code\": \"x\"\\n}\\n'";
    static const char TIMING[] =
        "'{\\n  \"title\": \"A\",\\n  \"timing\": { \"ups\": 120 },\\n  \"code\": \"x\"\\n}\\n'";
    dtr_console_t *con = prv_open();

    // Only the value changes, and what is in it is written as JSON
    DTR_ASSERT_EQ_STR(prv_cart_value(con, BASE, "title", "'B \"q\"'"),
                      "\"{\\n  \\\"title\\\": \\\"B \\\\\\\"q\\\\\\\"\\\",\\n  \\\"code\\\": "
                      "\\\"x\\\"\\n}\\n\"");
    // One the file does not have goes after those that come before it on the page
    DTR_ASSERT_EQ_STR(prv_cart_value(con, BASE, "author", "'Me'"),
                      "\"{\\n  \\\"title\\\": \\\"A\\\",\\n  \\\"author\\\": \\\"Me\\\",\\n  "
                      "\\\"code\\\": \\\"x\\\"\\n}\\n\"");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, BASE, "id", "'com.me'"),
                      "\"{\\n  \\\"title\\\": \\\"A\\\",\\n  \\\"id\\\": \\\"com.me\\\",\\n  "
                      "\\\"code\\\": \\\"x\\\"\\n}\\n\"");
    // ... or last, with none of them there
    DTR_ASSERT_EQ_STR(prv_cart_value(con, "'{\\n  \"code\": \"x\"\\n}\\n'", "title", "'T'"),
                      "\"{\\n  \\\"code\\\": \\\"x\\\",\\n  \\\"title\\\": \\\"T\\\"\\n}\\n\"");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, "'{}'", "title", "'T'"),
                      "\"{ \\\"title\\\": \\\"T\\\" }\"");
    // A value of a section: the section is made for it, or it joins the others there
    DTR_ASSERT_EQ_STR(prv_cart_value(con, BASE, "fps", "30"),
                      "\"{\\n  \\\"title\\\": \\\"A\\\",\\n  \\\"code\\\": \\\"x\\\",\\n  "
                      "\\\"timing\\\": { \\\"fps\\\": 30 }\\n}\\n\"");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, TIMING, "fps", "30"),
                      "\"{\\n  \\\"title\\\": \\\"A\\\",\\n  \\\"timing\\\": { \\\"ups\\\": 120, "
                      "\\\"fps\\\": 30 },\\n  \\\"code\\\": \\\"x\\\"\\n}\\n\"");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, TIMING, "ups", "90"),
                      "\"{\\n  \\\"title\\\": \\\"A\\\",\\n  \\\"timing\\\": { \\\"ups\\\": 90 },"
                      "\\n  \\\"code\\\": \\\"x\\\"\\n}\\n\"");
    // Something else where the section should be, or text that is not a JSON object, is left alone
    DTR_ASSERT_EQ_STR(prv_cart_value(con, "'{ \"timing\": 5 }'", "fps", "30"), "null");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, "'[1]'", "title", "'T'"), "null");
    DTR_ASSERT_EQ_STR(prv_cart_value(con, "'{ oops'", "title", "'T'"), "null");

    // What the page shows is what the game has: the engine's value where the file has none,
    // what the engine makes of one of another kind, a number whole and within its limits
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[cartForm.textOf({}, 'title'), cartForm.textOf({title: null}, 'title'),"
               " cartForm.textOf({title: 5}, 'title'), cartForm.textOf({}, 'author'),"
               " cartForm.textOf({timing: 4}, 'title')].join()"),
        "Untitled,Untitled,5,,Untitled");
    // A text is not cut to what the engine keeps, which is counted in bytes: it is said
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[cartForm.textOf({version: 'v'.repeat(40)}, 'version').length,"
                             " cartForm.tooLong('version', 'v'.repeat(31)),"
                             " cartForm.tooLong('version', 'v'.repeat(32)),"
                             " cartForm.tooLong('version', '\\u00e9'.repeat(15)),"
                             " cartForm.tooLong('version', '\\u00e9'.repeat(16)),"
                             " cartForm.tooLong('version', '\\u{1f600}'.repeat(8))].join()"),
                      "40,false,true,false,true,true");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[{}, {timing: 4}, {timing: {fps: null}}, {timing: {fps: 'x'}},"
                             " {timing: {fps: '30'}}, {timing: {fps: 500}}, {timing: {fps: 2}},"
                             " {timing: {fps: 29.7}}]"
                             ".map((cart) => cartForm.numberOf(cart, 'fps')).join()"),
                      "60,60,60,15,30,60,15,29");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartForm.numberOf({timing: {ups: 500}}, 'ups')"), "240");

    // The game's size and its window's, as the engine settles them: a size that is not
    // allowed is the default one on both sides, either side may be the long one, and a
    // window the file leaves out is three times the game, or follows its other side
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[{}, {display: {width: 640, height: 480}}, {display: {width: 480, height: 640}},"
               " {display: {width: 700, height: 100}}, {display: {width: 641, height: 480}},"
               " {display: {width: {valueOf: 1, toString: 1}, height: 200}},"
               " {display: {width: 63}}, {display: {width: '128', height: 128.9}},"
               " {display: {windowWidth: 640}}, {display: {windowHeight: 90}},"
               " {display: {windowWidth: 99999, windowHeight: -4}},"
               " {display: {width: 64, height: 640, windowHeight: 16384}}]"
               ".map((cart) => Object.values(cartForm.screenOf(cart)).join('x')).join()"),
        "320x180x960x540,640x480x1920x1440,480x640x1440x1920,320x180x960x540,320x180x960x540,"
        "320x200x960x600,320x180x960x540,128x128x384x384,320x180x640x360,320x180x160x90,"
        "320x180x960x540,"
        "64x640x1638x16384");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[cartForm.sideMax(180), cartForm.sideMax(480), cartForm.sideMax(481),"
                             " cartForm.numberOf({display: {width: 700}}, 'width'),"
                             " cartForm.numberOf({display: {windowWidth: 800}}, 'windowHeight')]"
                             ".join()"),
                      "640,640,480,320,450");
    // A switch and a choice, as the engine reads them
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[{}, {display: {vsync: false}}, {display: {vsync: 0}}, {display: {vsync: null}},"
               " {display: {vsync: 'false'}}].map((cart) => cartForm.flagOf(cart, 'vsync')).join()"
               " + ';' + [{}, {display: {fullscreen: 1}}]"
               ".map((cart) => cartForm.flagOf(cart, 'fullscreen')).join()"),
        "true,false,false,true,true;false,true");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[{}, {display: {scaleMode: 'expand'}}, {display: {scaleMode: 'Expand'}},"
               " {display: {scaleMode: 3}}, {display: {scaleMode: 'stretch'}}]"
               ".map((cart) => cartForm.choiceOf(cart, 'scaleMode')).join()"),
        "0,4,0,0,2");
    // Several values are written together, each as it would be alone, or none is
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "JSON.stringify(cartForm.withValues('{ \"display\": { \"vsync\": "
                             "false } }', [['width', 400], ['height', 200], ['vsync', true]]))"),
                      "\"{ \\\"display\\\": { \\\"vsync\\\": true, \\\"width\\\": 400, "
                      "\\\"height\\\": 200 } }\"");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "JSON.stringify(cartForm.withValues('{ \"display\": 4 }',"
                             " [['title', 'T'], ['width', 400]]))"),
                      "null");

    prv_close(con);
    DTR_PASS();
}

static void test_settings_screen(void)
{
    static const char WITH_3[] = "{\n"
                                 "  \"title\": \"Score keeper\",\n"
                                 "  \"code\": \"dist/main.js\",\n"
                                 "  \"editor\": { \"indent\": 3 }\n"
                                 "}\n";
    dtr_console_t    *con      = prv_open();
    int               rect[4];

    // Ctrl+, opens and closes it. SETTINGS at the right of the top bar opens it
    // too, and it fills the window: the top bar is not drawn, nor the tab
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");
    prv_area(con, "settings", rect);
    prv_click(con, rect[0] + 2, rect[1] + 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");

    // The cross at its right closes it, and what it says is not from before
    (void)prv_js(con, "st.msg = 'From the tab'; st.msgT = 3; 0");
    prv_click_button(con, "settings:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");
    prv_frames(con, 1);
    prv_click_button(con, "settings");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsOpen, st.msg].join()"), "true,");

    // While it is open, nothing is typed into the code and the tabs stay
    prv_type(con, "zz");
    prv_ctrl(con, SDL_SCANCODE_3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], st.activeTab].join()"), "// score keeper,0");

    // Up and Down choose a setting, within the list
    prv_tap(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsRow"), "0");
    for (int row = 0; row < 6; ++row) {
        prv_tap(con, SDL_SCANCODE_DOWN);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsRow"), "5");

    // Right on the indent writes it into cart.json, and nothing else changes there
    (void)prv_js(con, "st.settingsRow = 1; 0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), WITH_3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[settings.indentSetting(), st.msg].join()"),
                      "3,Indent: 3 spaces, in cart.json");
    for (int step = 0; step < 4; ++step) {
        prv_tap(con, SDL_SCANCODE_LEFT);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.indentSetting()"), "1");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"editor\": { \"indent\": 1 }") != NULL);

    // Not while cart.json is open with edits that are not saved
    (void)prv_js(con, "openFile('cart.json'); settings.indentSetting()");
    (void)prv_js(con, "st.dirty = true; 0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[settings.indentSetting(), st.msg].join()"),
                      "1,cart.json has edits that are not saved: save it first");
    // With none, the open copy is loaded again with the new value
    (void)prv_js(con, "st.dirty = false; 0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[settings.indentSetting(), st.buf[3]].join()"),
                      "2,  \"editor\": { \"indent\": 2 }");

    // A press on a value chooses it, and its row for the keys: the code's text
    // size, the game's scale
    prv_click_button(con, "settings:0:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "[config.CODE_FONT, st.settingsRow].join()"), "md,0");
    prv_click_button(con, "settings:0:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "config.CODE_FONT"), "sm");
    prv_click_button(con, "settings:2:3");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.gameScale, st.settingsRow].join()"), "3,2");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.gameScale"), "2");
    // So does one on its name, which changes nothing
    prv_area(con, "settings:row:1", rect);
    prv_click(con, rect[0] + 4, rect[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsRow, settings.indentSetting()].join()"), "1,2");

    // The indent goes into cart.json from a press as it does from the keys
    prv_click_button(con, "settings:1:3");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"editor\": { \"indent\": 4 }") != NULL);
    prv_click_button(con, "settings:1:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsRow, settings.indentSetting()].join()"), "1,2");

    // With no host to take it, a scale that cannot be chosen is still refused
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[1.1, 2.5, 9, NaN].map((bad) => { try { dev.uiScale(bad); return 'no' }"
               " catch (e) { return e.name } }).join() + ',' + dev.uiScale(1.5)"),
        "RangeError,RangeError,RangeError,RangeError,1");
    // The UI scale goes as far as the window shows: 1x in 960x500
    (void)prv_js(con, "st.settingsRow = 5; 0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.uiScaleSetting()"), "1");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.uiScaleSetting()"), "0");

    // The open files' tabs do not switch under it either
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_area(con, "file:0", rect);
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click(con, rect[0] + 2, rect[1] + 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fileIdx"), "1");

    // A question about a file changed on disk takes the clicks, though the screen stays
    (void)prv_js(con,
                 "st.sfxDirty = true; globalThis.changes = ['sfx.json'];"
                 "dev.fileChanges = () => changes.splice(0); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), st.settingsOpen].join()"), "true,true");
    prv_click_button(con, "settings:1:4");
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.indentSetting()"), "2");
    prv_click_button(con, "settings:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    prv_tap(con, SDL_SCANCODE_K);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "false");

    // Esc closes it; nothing is typed under the help either
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_type(con, "zz");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.buf[0]].join()"), "true,{");
    prv_tap(con, SDL_SCANCODE_F1);

    // Opened over the sprite canvas, which hides the pointer, it shows it again
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_area(con, "sprCanvas", rect);
    prv_move(con, rect[0] + (rect[2] / 2), rect[1] + (rect[3] / 2));
    prv_frames(con, 2);
    DTR_ASSERT(!con->mouse->visible);
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    DTR_ASSERT(con->mouse->visible);

    prv_close(con);
    DTR_PASS();
}

static void test_help_covers_the_content(void)
{
    dtr_console_t *con = prv_open();
    int            body[4];
    int            help[4];

    // Help over the sprite tab: no window onto the sprites below. The top bar
    // and the status bar stay
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    body[0] = 0;
    body[1] = SDL_atoi(prv_js(con, "config.TAB_H"));
    body[2] = SDL_atoi(prv_js(con, "sys.width()"));
    body[3] = SDL_atoi(prv_js(con, "sys.height() - config.TAB_H - config.FOOT_H"));
    DTR_ASSERT(prv_count_in(con->graphics->overlay, body, 0) > 0);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.helpKeys].join()"), "true,false");
    // The tour dims the sprites, and the list of keys has none of them
    DTR_ASSERT(prv_count_in(con->graphics->overlay, body, 0) > 0);
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.helpKeys].join()"), "true,true");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, body, 0), 0);

    // HELP on the top bar does what F1 does
    prv_area(con, "help", help);
    DTR_ASSERT(help[1] + help[3] <= body[1]);
    prv_click_button(con, "help");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "false");
    prv_click_button(con, "help");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "true");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Playing the game beside the editor (the dev runtime's host)
// ------------------------------------------------------------------

// Run host frames, every program stepping each one. A game that threw fails
// the test unless the test is about one (game_may_throw); the editor always does
static void prv_host_run(dtr_host_t *host, int count, bool game_may_throw)
{
    for (int idx = 0; idx < count; ++idx) {
        for (int prog = 0; prog < DTR_HOST_MAX_PROGRAMS; ++prog) {
            host->programs[prog].next_due_ns = 0;
        }
        DTR_ASSERT(dtr_host_iterate(host));
        for (int prog = 0; prog < DTR_HOST_MAX_PROGRAMS; ++prog) {
            const dtr_console_t *con = host->programs[prog].con;

            if (game_may_throw && prog != DTR_HOST_MAIN) {
                continue;
            }
            if (con != NULL && con->runtime->error_active) {
                fprintf(stderr, "  JS error in program %d: %s\n", prog, con->runtime->error_msg);
            }
            DTR_ASSERT(con == NULL || !con->runtime->error_active);
        }
    }
}

static void prv_host_frames(dtr_host_t *host, int count)
{
    prv_host_run(host, count, false);
}

// An input event through the host, which routes it; then a frame
static void prv_host_send(dtr_host_t *host, SDL_EventType type, int code_or_x, int pos_y)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type = type;
    if (type == SDL_EVENT_KEY_DOWN || type == SDL_EVENT_KEY_UP) {
        evt.key.scancode = (SDL_Scancode)code_or_x;
    } else if (type == SDL_EVENT_MOUSE_MOTION) {
        evt.motion.x = (float)code_or_x;
        evt.motion.y = (float)pos_y;
    } else {
        evt.button.button = SDL_BUTTON_LEFT;
        evt.button.clicks = 1;
        evt.button.x      = (float)code_or_x;
        evt.button.y      = (float)pos_y;
    }
    dtr_host_event(host, &evt);
    prv_host_frames(host, 1);
}

// Click an area of the editor's, through the host
static void prv_host_click(dtr_host_t *host, const char *area)
{
    int rect[4];

    prv_area(dtr_host_main(host), area, rect);
    prv_host_send(host, SDL_EVENT_MOUSE_MOTION, rect[0] + 2, rect[1] + 2);
    prv_host_send(host, SDL_EVENT_MOUSE_BUTTON_DOWN, rect[0] + 2, rect[1] + 2);
    prv_host_send(host, SDL_EVENT_MOUSE_BUTTON_UP, rect[0] + 2, rect[1] + 2);
}

static void test_cart_page(void)
{
    static const char TITLED[] = "{\n"
                                 "  \"title\": \"coin room\",\n"
                                 "  \"code\": \"dist/main.js\"\n"
                                 "}\n";
    static const char AUTHOR[] = "{\n"
                                 "  \"title\": \"coin room\",\n"
                                 "  \"author\": \"me\",\n"
                                 "  \"code\": \"dist/main.js\"\n"
                                 "}\n";
    static const char BROKEN[] = "{ oops";
    static const char LONG[] =
        "{ \"version\": \"01234567890123456789012345678901234567890123456789\" }";
    const char    *said = "uikit.emptyShown().join('|')";
    dtr_console_t *con  = prv_open();

    // CART is the second page of the settings, and stays the one shown
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsPage"), "0");
    prv_click_button(con, "settings:page:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsPage"), "1");
    // The arrows are not the editor's settings' there
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsRow, config.CODE_FONT].join()"), "0,sm");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), CART_JSON);

    // A title typed is written on Enter, not before, and nothing else in the file changes
    prv_click_button(con, "cart:title");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "coin room");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), CART_JSON);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), TITLED);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Title: coin room, in cart.json");

    // Esc in a field puts back what it had and leaves the page open
    prv_click_button(con, "cart:author");
    prv_type(con, "zz");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), TITLED);
    // A text is written too when the keys go to another control
    prv_click_button(con, "cart:author");
    prv_type(con, "me");
    prv_click_button(con, "cart:version");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), AUTHOR);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Author: me, in cart.json");
    // ... or the page closes, by its cross or for the other page, whose bar says so
    prv_type(con, "2");
    prv_click_button(con, "settings:page:0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "  \"version\": \"2\",\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Version: 2, in cart.json");
    prv_click_button(con, "settings:page:1");
    prv_click_button(con, "cart:description");
    prv_type(con, "a room");
    prv_click_button(con, "settings:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");
    DTR_ASSERT(strstr(prv_file("cart.json"), "  \"description\": \"a room\",\n") != NULL);
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsPage"), "1");

    // An app id has no spaces; a title with nothing in it is the one the game would have
    prv_click_button(con, "cart:id");
    prv_type(con, "com.me my");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "  \"id\": \"com.memy\",\n") != NULL);
    prv_click_button(con, "cart:title");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "  \"title\": \"Untitled\",\n") != NULL);

    // The frame rate is stepped or typed, within what the engine takes; Esc while a number is
    // typed is the number's
    prv_click_button(con, "cart:fps:minus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "  \"timing\": { \"fps\": 59 }\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Frames a second: 59, in cart.json");
    prv_set_stepper(con, "cart:fps:value", "30");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"timing\": { \"fps\": 30 }") != NULL);
    prv_set_stepper(con, "cart:fps:value", "5");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"timing\": { \"fps\": 15 }") != NULL);
    prv_set_stepper(con, "cart:ups:value", "999");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"timing\": { \"fps\": 15, \"ups\": 240 }") != NULL);
    prv_set_stepper(con, "cart:ups:value", "20");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"ups\": 240 }") != NULL);

    // While cart.json is open on the code tab with edits that are not saved, the form waits,
    // and has the button that saves them
    (void)prv_js(con, "openFile('cart.json'); st.dirty = true; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "st.msg = ''; 0");
    prv_click_button(con, "cart:fps:plus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"fps\": 15,") != NULL);
    // Its controls take no press: nothing was tried, so nothing is said of it
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "");
    prv_click_button(con, "cart:save");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.dirty"), "false");
    prv_click_button(con, "cart:fps:plus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"fps\": 16,") != NULL);
    // ... and the open copy has what the form wrote
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.some((line) => line.includes('\"fps\": 16'))"), "true");

    // A text the file has longer than the game keeps is shown whole and kept whole: a letter
    // taken from it is one letter fewer in the file
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", LONG, strlen(LONG)));
    prv_frames(con, 40);
    prv_click_button(con, "cart:version");
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{ \"version\": \"0123456789012345678901234567890123456789012345678\" }");

    // A file changed by another program is read again
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", CART_JSON, strlen(CART_JSON)));
    prv_frames(con, 40);
    prv_click_button(con, "cart:fps:minus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"timing\": { \"fps\": 59 }") != NULL);

    // One that is not JSON has no form, but the way to the file
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", BROKEN, strlen(BROKEN)));
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "cart.json does not read as JSON");
    prv_click_button(con, "cart:broken");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsOpen, st.activeTab, st.fname].join()"),
                      "false,0,cart.json");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), BROKEN);

    prv_close(con);
    DTR_PASS();
}

static void test_cart_page_screen(void)
{
    static const char SIZED[] = "{\n"
                                "  \"title\": \"Score keeper\",\n"
                                "  \"code\": \"dist/main.js\",\n"
                                "  \"display\": { \"width\": 320, \"height\": 181 }\n"
                                "}\n";
    static const char BACK[]  = "{\n"
                                "  \"title\": \"Score keeper\",\n"
                                "  \"code\": \"dist/main.js\",\n"
                                "  \"display\": { \"width\": 320, \"height\": 180 }\n"
                                "}\n";
    static const char WRONG[] = "{ \"display\": { \"width\": 700, \"height\": 100 } }";
    const char    *wrong = "problems.problems().some((one) => one.text.includes(\"screen can't\"))";
    const char    *notice = "cartPage.cartNotice()";
    dtr_console_t *con    = prv_open();

    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click_button(con, "settings:page:1");

    // A side of the game stepped writes both, and the page keeps what the size was
    prv_click_button(con, "cart:height:plus");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), SIZED);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Game size: 320x181, in cart.json");
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "The game was 320x180|UNDO");
    // UNDO, on the line under the form, puts it back, and after that the line is gone
    prv_click_button(con, "cart:size:undo");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), BACK);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "");
    // It is gone too when the size is stepped back to what it was
    prv_click_button(con, "cart:height:plus");
    prv_click_button(con, "cart:height:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "The game was 320x180|UNDO");
    prv_click_button(con, "cart:height:minus");
    prv_click_button(con, "cart:height:minus");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "");
    // ... when another program makes the game that size again, whose change UNDO would undo
    prv_click_button(con, "cart:height:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "The game was 320x180|UNDO");
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", BACK, strlen(BACK)));
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "");
    // ... and when the settings are opened again: it is of one visit to the page
    prv_click_button(con, "cart:height:plus");
    prv_click_button(con, "settings:close");
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.settingsOpen, st.settingsPage].join()"), "true,1");
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "");
    prv_click_button(con, "cart:height:minus");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, notice), "The game was 320x181|UNDO");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), BACK);

    // Only one side may be long: with a width over 480, the height stops at 480
    prv_set_stepper(con, "cart:width:value", "640");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    prv_set_stepper(con, "cart:height:value", "999");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "{ \"width\": 640, \"height\": 480 }") != NULL);
    prv_set_stepper(con, "cart:width:value", "9");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "{ \"width\": 64, \"height\": 480 }") != NULL);
    prv_set_stepper(con, "cart:height:value", "640");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "{ \"width\": 64, \"height\": 640 }") != NULL);

    // The window is three times the game until it is given: 4X writes both its sides, and a
    // side stepped does
    prv_click_button(con, "cart:window:4");
    DTR_ASSERT(strstr(prv_file("cart.json"),
                      "\"height\": 640, \"windowWidth\": 256, \"windowHeight\": 2560 }") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Window: 256x2560, in cart.json");
    prv_click_button(con, "cart:windowWidth:plus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"windowWidth\": 257, \"windowHeight\": 2560 }") !=
               NULL);
    prv_click_button(con, "cart:window:3");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"windowWidth\": 192, \"windowHeight\": 1920 }") !=
               NULL);

    // How it fills the window, and the three switches
    prv_click_button(con, "cart:scaleMode:4");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"scaleMode\": \"expand\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Fills the window: EXPAND, in cart.json");
    prv_click_button(con, "cart:scaleMode:0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"scaleMode\": \"integer\"") != NULL);
    prv_click_button(con, "cart:fullscreen:0");
    prv_click_button(con, "cart:pauseKey:1");
    prv_click_button(con, "cart:vsync:1");
    DTR_ASSERT(strstr(prv_file("cart.json"),
                      "\"windowHeight\": 1920, \"fullscreen\": true, \"vsync\": false, "
                      "\"scaleMode\": \"integer\", \"pauseKey\": false }") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Vsync: OFF, in cart.json");
    // The one that is on already writes nothing
    (void)prv_js(con, "st.msg = ''; 0");
    prv_click_button(con, "cart:vsync:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "");

    // A size the game does not get shows as the one it has, and PROBLEMS has it; a side
    // stepped from there writes both, so that the game gets what the page shows
    prv_click_button(con, "settings:close");
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", WRONG, strlen(WRONG)));
    (void)prv_js(
        con, "globalThis.changes = ['cart.json']; dev.fileChanges = () => changes.splice(0); 0");
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, wrong), "true");
    prv_click_button(con, "cart:width:plus");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{ \"display\": { \"width\": 321, \"height\": 180 } }");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, wrong), "false");
    // What it was is the size the game had, not the one the file asked for
    prv_click_button(con, "cart:size:undo");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{ \"display\": { \"width\": 320, \"height\": 180 } }");

    prv_close(con);
    DTR_PASS();
}

static void test_cart_buttons_text(void)
{
    static const char BASE[] =
        "'{\\n  \"title\": \"A\",\\n  \"input\": {\\n    \"default_mappings\": "
        "{\\n      \"left\": [\"KEY_LEFT\", \"PAD_LEFT\"],\\n      \"a \\\\\"b\\\\\"\": "
        "[\"KEY_Z\"]\\n    }\\n  }\\n}\\n'";
    dtr_console_t *con = prv_open();
    char           code[1024];

    // The buttons as the engine reads them: a member that is no list is none, and a binding
    // that is no text is the text made of it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "JSON.stringify([{}, {input: 4}, {input: {default_mappings: [1]}},"
                             " {input: {default_mappings: {a: ['KEY_Z', 5], b: 'KEY_X', c: []}}}]"
                             ".map((cart) => cartButtons.buttonsOf(cart)))"),
                      "[[],[],[],[{\"name\":\"a\",\"bindings\":[\"KEY_Z\",\"5\"]},{\"name\":\"c\","
                      "\"bindings\":[]}]]");
    // The bindings the engine knows, and how the page shows one
    DTR_ASSERT_EQ_STR(
        prv_js(
            con,
            "['KEY_LEFT', 'KEY_0', 'KEY_NUM0', 'KEY_left', 'KEY_', 'PAD_A', 'PAD_GUIDE', 'PAD_L4',"
            " 'PAD_AXIS_LX', 'PAD_AXIS_L2', 'MOUSE_MIDDLE', 'MOUSE_4', 'TOUCH_0', 'TOUCH_9',"
            " 'TOUCH_10', 'TOUCH_-1', 'TOUCH_x', 'LEFT', '']"
            ".map((one) => (cartButtons.knownBinding(one) ? 1 : 0)).join('')"),
        "1100011010101100100");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['KEY_LEFT', 'PAD_A', 'PAD_AXIS_LX', 'MOUSE_LEFT', 'TOUCH_0', 'odd']"
                             ".map(cartButtons.bindingText).join()"),
                      "LEFT,PAD A,STICK LX,MOUSE LEFT,TOUCH 0,odd");
    // A name: not empty, not another's, and no longer than the engine keeps
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[cartButtons.nameProblem('jump', ['left']),"
               " cartButtons.nameProblem('', []), cartButtons.nameProblem('left', ['left']),"
               " cartButtons.nameProblem('x'.repeat(31), []),"
               " cartButtons.nameProblem('x'.repeat(32), []),"
               " cartButtons.newName([]), cartButtons.newName(['button1', 'button3'])]"
               ".join('|')"),
        "|A button needs a name|There is a button called left already||"
        "A name is 31 characters at the most|button1|button2");
    // Things laid out in a row go to the next line when they do not fit
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "JSON.stringify([cartButtons.flow([10, 10, 10], 34, 2),"
               " cartButtons.flow([10, 10, 10], 33, 2), cartButtons.flow([50], 20, 2),"
               " cartButtons.flow([], 20, 2)].map((one) =>"
               " one.places.map((place) => place.x + '/' + place.line).join(' ') + ' in '"
               " + one.lines))"),
        "[\"0/0 12/0 24/0 in 1\",\"0/0 12/0 0/1 in 2\",\"0/0 in 1\",\" in 1\"]");

    // A new button goes after the others, and the sections it needs are made
    snprintf(code, sizeof(code), "JSON.stringify(cartButtons.withButton(%s, 'jump'))", BASE);
    DTR_ASSERT(strstr(prv_js(con, code), "[\\\"KEY_Z\\\"],\\n      \\\"jump\\\": []\\n    }") !=
               NULL);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "cartButtons.withButton('{ \"title\": \"A\" }', 'jump')"),
        "{ \"title\": \"A\", \"input\": { \"default_mappings\": { \"jump\": [] } } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartButtons.withButton('{ \"input\": {} }', 'jump')"),
                      "{ \"input\": { \"default_mappings\": { \"jump\": [] } } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(cartButtons.withButton('{ \"input\": 4 }', 'jump'))"),
                      "null");
    // A binding more, and one fewer: the list is written on one line, the rest is as it was
    snprintf(
        code, sizeof(code), "JSON.stringify(cartButtons.withBinding(%s, 'left', 'KEY_A'))", BASE);
    DTR_ASSERT(strstr(prv_js(con, code),
                      "\\\"left\\\": [\\\"KEY_LEFT\\\", \\\"PAD_LEFT\\\", \\\"KEY_A\\\"],\\n      "
                      "\\\"a \\\\\\\"b\\\\\\\"\\\": [\\\"KEY_Z\\\"]\\n") != NULL);
    snprintf(code,
             sizeof(code),
             "JSON.stringify(cartButtons.withoutBinding(%s, 'left', 0, 'KEY_LEFT'))",
             BASE);
    DTR_ASSERT(strstr(prv_js(con, code), "\\\"left\\\": [\\\"PAD_LEFT\\\"],\\n") != NULL);
    snprintf(code,
             sizeof(code),
             "[cartButtons.withoutBinding(%s, 'left', 2, 'KEY_LEFT'),"
             " cartButtons.withoutBinding(%s, 'up', 0, 'KEY_LEFT'),"
             " cartButtons.withoutBinding(%s, 'left', 0, 'PAD_LEFT'),"
             " cartButtons.withBinding(%s, 'up', 'KEY_A')].map(String).join()",
             BASE,
             BASE,
             BASE,
             BASE);
    // ... and not one that is no longer where the page showed it
    DTR_ASSERT_EQ_STR(prv_js(con, code), "null,null,null,null");
    // A button is named again where it is, whatever its name had in it, and taken out whole
    snprintf(code,
             sizeof(code),
             "JSON.stringify(cartButtons.withButtonNamed(%s, 'a \"b\"', 'fire'))",
             BASE);
    DTR_ASSERT(strstr(prv_js(con, code),
                      "\\\"PAD_LEFT\\\"],\\n      \\\"fire\\\": [\\\"KEY_Z\\\"]\\n    }") != NULL);
    snprintf(code, sizeof(code), "JSON.stringify(cartButtons.withoutButton(%s, 'left'))", BASE);
    DTR_ASSERT(strstr(prv_js(con, code),
                      "\\\"default_mappings\\\": {\\n      \\\"a \\\\\\\"b\\\\\\\"\\\": "
                      "[\\\"KEY_Z\\\"]\\n    }") != NULL);
    snprintf(code,
             sizeof(code),
             "[cartButtons.withoutButton(%s, 'up'), cartButtons.withButtonNamed(%s, 'up', 'x')]"
             ".map(String).join()",
             BASE,
             BASE);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "null,null");

    // Every name of the list counts, of a member that is no list too: none is given twice,
    // and a new button does not take the place of what has its name
    (void)prv_js(con,
                 "globalThis.ODD = '{\"input\":{\"default_mappings\":{\"a\":[\"KEY_Z\"],"
                 "\"b\":4,\"__proto__\":[\"KEY_C\"]}}}';"
                 "globalThis.DUP = '{\"input\":{\"default_mappings\":{\"a\":[\"KEY_Z\"],"
                 "\"b\":[],\"a\":[\"KEY_X\"]}}}';"
                 "globalThis.ONE = '{\"input\":{\"default_mappings\":{\"a\":[\"KEY_Z\"]}}}'; 0");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[cartButtons.namesOf(JSON.parse(ODD)).join(),"
                             " cartButtons.namesOf({input: {default_mappings: [1]}}).join(),"
                             " cartButtons.withButton(ODD, 'a'), cartButtons.withButton(ODD, 'b'),"
                             " cartButtons.withButtonNamed(ODD, 'a', 'b'),"
                             " cartButtons.withButtonNamed(ONE, 'a', 'a') === ONE].join('|')"),
                      "a,b,__proto__|||||true");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartButtons.withButton(ODD, 'c')"),
                      "{\"input\":{\"default_mappings\":{\"a\":[\"KEY_Z\"],\"b\":4,"
                      "\"__proto__\":[\"KEY_C\"],\"c\": []}}}");
    // A name like `__proto__` is one like another
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[cartButtons.withBinding(ODD, '__proto__', 'KEY_V').slice(-33),"
               " String(cartButtons.withBinding(ODD, 'toString', 'KEY_V'))].join('|')"),
        "\"__proto__\":[\"KEY_C\", \"KEY_V\"]}}}|null");
    // A number alone is no name: the engine would read that button before the others
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[cartButtons.nameProblem('12', []), cartButtons.nameProblem('1a', [])]"
               ".join('|')"),
        "A name is not a number alone|");
    // The only button goes, and the last; of members that share a name every one goes, and
    // the one that is read is the one named again
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[cartButtons.withoutButton(ONE, 'a'),"
                             " cartButtons.withoutButton(DUP, 'a'),"
                             " cartButtons.withButtonNamed(DUP, 'a', 'c')].join('|')"),
                      "{\"input\":{\"default_mappings\":{}}}|"
                      "{\"input\":{\"default_mappings\":{\"b\":[]}}}|"
                      "{\"input\":{\"default_mappings\":{\"b\":[],\"c\":[\"KEY_X\"]}}}");
    snprintf(code, sizeof(code), "JSON.stringify(cartButtons.withoutButton(%s, 'a \"b\"'))", BASE);
    DTR_ASSERT(strstr(prv_js(con, code),
                      "{\\n      \\\"left\\\": [\\\"KEY_LEFT\\\", \\\"PAD_LEFT\\\"]\\n    }") !=
               NULL);

    prv_close(con);
    DTR_PASS();
}

static void test_cart_page_buttons(void)
{
    static const char WITH[] = "{\n"
                               "  \"title\": \"Score keeper\",\n"
                               "  \"code\": \"dist/main.js\",\n"
                               "  \"input\": {\n"
                               "    \"default_mappings\": {\n"
                               "      \"left\": [\"KEY_LEFT\", \"PAD_LEFT\"]\n"
                               "    }\n"
                               "  }\n"
                               "}\n";
    dtr_console_t    *con    = prv_open_project(WITH);
    int               rect[4];
    char              code[2048];

    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click_button(con, "settings:page:1");

    // + NEW adds a button after the others, and its name has the keys: typed over, it is
    // named again where it is
    prv_click_button(con, "cart:btn:new");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"PAD_LEFT\"],\n      \"button1\": []\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), st.msg].join()"),
                      "cart:btn:1:name,New button: button1, in cart.json");
    prv_type(con, "jump");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"PAD_LEFT\"],\n      \"jump\": []\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "button1 is now jump, in cart.json");
    // Not the name of another, nor none: the file stays, and the bar says why
    prv_click_button(con, "cart:btn:1:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "left");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": []") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "There is a button called left already");

    // + in its row waits for what is to press it, and takes the first key
    prv_click_button(con, "cart:btn:1:add");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": [\"KEY_SPACE\"]\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[cartPage.cartPageAsks(), st.msg].join()"),
                      "false,jump: SPACE added, in cart.json");
    // Esc gives the wait up, and leaves the settings open; so does CANCEL
    prv_click_button(con, "cart:btn:1:add");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[cartPage.cartPageAsks(), st.settingsOpen].join()"),
                      "false,true");
    prv_click_button(con, "cart:btn:1:add");
    prv_click_button(con, "cart:capture:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "false");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": [\"KEY_SPACE\"]\n") != NULL);
    // One it has already is not written twice
    prv_click_button(con, "cart:btn:1:add");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": [\"KEY_SPACE\"]\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "SPACE presses jump already");
    // A button of the mouse is pressed in the box of the pop-up; a press beside it is none
    prv_click_button(con, "cart:btn:1:add");
    prv_area(con, "cart:capture:mouse", rect);
    prv_click(con, rect[0] + rect[2] / 2, rect[1] - 6);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
    prv_click(con, rect[0] + rect[2] / 2, rect[1] + rect[3] / 2);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": [\"KEY_SPACE\", \"MOUSE_LEFT\"]\n") !=
               NULL);
    // A button of a pad, and a stick once it is pushed: one pushed as the wait began is not taken
    (void)prv_js(con,
                 "globalThis.padDown = -1; globalThis.sticks = [0, 0, 0, 0];"
                 "pad.count = () => 1; pad.btnp = (code) => code === padDown;"
                 "pad.axis = (axis) => sticks[axis]; 0");
    // The row is where it is now once the pop-up is gone
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:1:add");
    (void)prv_js(con, "padDown = 4; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "padDown = -1; 0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"MOUSE_LEFT\", \"PAD_A\"]\n") != NULL);
    (void)prv_js(con, "sticks[1] = -1; 0");
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:1:add");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
    (void)prv_js(con, "sticks[2] = 0.9; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"PAD_A\", \"PAD_AXIS_RX\"]\n") != NULL);
    (void)prv_js(con, "sticks = [0, 0, 0, 0]; 0");
    prv_frames(con, 2);

    // The cross of a binding takes it out
    prv_click_button(con, "cart:btn:1:1:remove");
    DTR_ASSERT(strstr(prv_file("cart.json"),
                      "\"jump\": [\"KEY_SPACE\", \"PAD_A\", \"PAD_AXIS_RX\"]\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "jump: MOUSE LEFT deleted, in cart.json");

    // The cross of a button asks first when something presses it
    prv_click_button(con, "cart:btn:1:delete");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
    prv_click_button(con, "cart:delete:0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"jump\": [") != NULL);
    prv_click_button(con, "cart:btn:1:delete");
    prv_click_button(con, "cart:delete:1");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), WITH);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "jump deleted, in cart.json");
    // ... and not for one that nothing presses
    prv_click_button(con, "cart:btn:new");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"button1\": []") != NULL);
    prv_click_button(con, "cart:btn:1:delete");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), WITH);

    // A name that is being typed is written before + NEW names a button: the new one does
    // not take its name, and what presses the other stays
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "button1");
    prv_click_button(con, "cart:btn:new");
    DTR_ASSERT(strstr(prv_file("cart.json"),
                      "\"button1\": [\"KEY_LEFT\", \"PAD_LEFT\"],\n      \"button2\": []\n") !=
               NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "cart:btn:1:name");
    // ... and before + of its row waits: the wait is for the button by its new name
    prv_type(con, "fire");
    prv_click_button(con, "cart:btn:1:add");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"fire\": [\"KEY_SPACE\"]\n") != NULL);
    // ... and before its cross asks
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:1:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "gone");
    prv_click_button(con, "cart:btn:1:delete");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"gone\": [\"KEY_SPACE\"]\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
    // The game is not played over the question
    prv_tap(con, SDL_SCANCODE_F5);
    DTR_ASSERT_EQ_STR(prv_js(con, "[cartPage.cartPageAsks(), st.settingsOpen, st.msg].join()"),
                      "true,true,Close the pop-up first: the game would take its place");
    prv_click_button(con, "cart:delete:1");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"PAD_LEFT\"]\n    }") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "gone deleted, in cart.json");
    // A number alone is no name
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "7");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"button1\": [") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "A name is not a number alone");

    // A key that is a shortcut of the editor's is a binding like another while the page waits
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:0:add");
    prv_tap(con, SDL_SCANCODE_F5);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"PAD_LEFT\", \"KEY_F5\"]\n") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[cartPage.cartPageAsks(), st.settingsOpen].join()"),
                      "false,true");
    // A question of the editor's over the wait has the keys: the one that answers it is no
    // binding, and the wait goes on
    prv_frames(con, 2);
    prv_click_button(con, "cart:btn:0:add");
    (void)prv_js(con,
                 "st.sfxDirty = true; globalThis.changes = ['sfx.json'];"
                 "dev.fileChanges = () => changes.splice(0); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), cartPage.cartPageAsks()].join()"), "true,true");
    prv_tap(con, SDL_SCANCODE_K);
    (void)prv_js(con, "st.sfxDirty = false; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), cartPage.cartPageAsks()].join()"),
                      "false,true");
    DTR_ASSERT(strstr(prv_file("cart.json"), "KEY_K") == NULL);
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"KEY_F5\", \"KEY_SPACE\"]\n") != NULL);
    // A binding that is no longer where the page shows it is not the one its cross takes out
    prv_frames(con, 2);
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", WITH, strlen(WITH)));
    prv_click_button(con, "cart:btn:0:0:remove");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), WITH);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Could not change cart.json as it is now");

    // A button holds eight bindings and a game sixteen buttons: + does nothing past that
    snprintf(code,
             sizeof(code),
             "'{\"input\": {\"default_mappings\": {' + Array.from({length: 16}, (_, at) => "
             "'\"b' + at + '\": [' + Array.from({length: at === 0 ? 8 : 0}, () => '\"KEY_Z\"')"
             ".join() + ']').join() + '}}}'");
    {
        const char *full = prv_js(con, code);

        DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", full, strlen(full)));
        prv_frames(con, 40);
        prv_click_button(con, "cart:btn:new");
        prv_click_button(con, "cart:btn:0:add");
        DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "false");
        DTR_ASSERT(strstr(prv_file("cart.json"), "button1") == NULL);
        // The button with eight has a second line, and the rest are under it
        prv_area(con, "cart:btn:0:name", rect);
        code[0] = '\0';
        snprintf(code, sizeof(code), "areas['cart:btn:1:name'].y - %d", rect[1]);
        DTR_ASSERT(atoi(prv_js(con, code)) >= 19);

        // A cart.json that stops reading takes the wait with it: Esc closes the settings
        prv_click_button(con, "cart:btn:1:add");
        DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "true");
        DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", "{", 1));
        prv_frames(con, 40);
        DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartPageAsks()"), "false");
        prv_tap(con, SDL_SCANCODE_ESCAPE);
        DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");
    }

    prv_close(con);
    DTR_PASS();
}

static void test_cart_web_text(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "globalThis.PLAIN = '{\\n  \"title\": \"A\"\\n}\\n'; 0");
    // The toolbar as the export reads it: AUTO with none, and none of the three for another value
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[{}, {web: 4}, {web: {toolbar: 'auto'}}, {web: {toolbar: true}},"
                             " {web: {toolbar: false}}, {web: {toolbar: 'yes'}},"
                             " {web: {toolbar: 1}}, {web: {toolbar: null}}]"
                             ".map(cartWeb.toolbarOf).join()"),
                      "0,0,0,1,2,-1,-1,-1");
    // A page of its own is a text with something in it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[{}, {web: {shell: ''}}, {web: {shell: 4}}, {web: {shell: 'a.html'}}]"
                             ".map(cartWeb.shellOf).map(String).join()"),
                      "null,null,null,a.html");
    // Each is written into a `web` that is made for it, the toolbar after the page
    DTR_ASSERT_EQ_STR(prv_js(con, "cartWeb.withToolbar(PLAIN, 1)"),
                      "{\n  \"title\": \"A\",\n  \"web\": { \"toolbar\": true }\n}\n");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartWeb.withToolbar(cartWeb.withToolbar(PLAIN, 1), 0)"),
                      "{\n  \"title\": \"A\",\n  \"web\": { \"toolbar\": \"auto\" }\n}\n");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "cartWeb.withToolbar(cartWeb.withShell(PLAIN, 'web/shell.html'), 2)"),
        "{\n  \"title\": \"A\",\n  \"web\": { \"shell\": \"web/shell.html\", \"toolbar\": false "
        "}\n}\n");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(cartWeb.withToolbar('{ \"web\": 4 }', 1))"), "null");
    // The built-in page again: every `shell` goes, and a `web` left empty with it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[cartWeb.withoutShell(cartWeb.withShell(PLAIN, 'a.html')) === PLAIN,"
                             " cartWeb.withoutShell(PLAIN) === PLAIN,"
                             " cartWeb.withoutShell('{\"web\":{\"shell\":\"a\",\"toolbar\":true,"
                             "\"shell\":\"b\"}}'), cartWeb.withoutShell('{\"web\":{}}'),"
                             " cartWeb.withoutShell('{\"web\":')].join('|')"),
                      "true|true|{\"web\":{\"toolbar\":true}}|{\"web\":{}}|");
    // ... but not where the file has a second `web`, which would be read in its place
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "cartWeb.withoutShell('{\"web\":{\"toolbar\":false},"
                             "\"web\":{\"shell\":\"b.html\"}}')"),
                      "{\"web\":{\"toolbar\":false},\"web\":{}}");
    // A path is written with / between its names, as the export on every system reads it
    DTR_ASSERT_EQ_STR(prv_js(con, "cartWeb.withShell('{}', 'web\\\\my\\\\page.html')"),
                      "{ \"web\": { \"shell\": \"web/my/page.html\" } }");

    prv_close(con);
    DTR_PASS();
}

static void test_cart_page_web(void)
{
    static const char PLAIN[] = "{\n"
                                "  \"title\": \"Score keeper\",\n"
                                "  \"code\": \"dist/main.js\"\n"
                                "}\n";
    const char       *list    = "problems.problems().map(p => p.text).join('|')";
    dtr_console_t    *con     = prv_open_project(PLAIN);
    size_t            len     = 0;
    char             *page    = (char *)SDL_LoadFile(
        EDITOR_UI_EXAMPLE_DIR "/../../packages/sdk/templates/shell.html", &len);

    DTR_ASSERT_NOT_NULL(page);
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click_button(con, "settings:page:1");

    // The toolbar: one of three, written as the export reads it
    prv_click_button(con, "cart:toolbar:1");
    DTR_ASSERT(strstr(prv_file("cart.json"), ",\n  \"web\": { \"toolbar\": true }\n}") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Toolbar: ON, in cart.json");
    prv_click_button(con, "cart:toolbar:2");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"web\": { \"toolbar\": false }") != NULL);
    prv_click_button(con, "cart:toolbar:0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"web\": { \"toolbar\": \"auto\" }") != NULL);
    // A value that is none of the three has none lit, and a press puts one in its place
    prv_save("cart.json", "{ \"web\": { \"toolbar\": \"yes\" } }");
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "none|Built-in");
    prv_click_button(con, "cart:toolbar:1");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"web\": { \"toolbar\": true } }");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "ON|Built-in");

    // A copy that could not be named in cart.json is not left behind
    (void)prv_js(con,
                 "globalThis.writeWas = sys.writeFile;"
                 "sys.writeFile = (path, text) => path !== 'cart.json' && writeWas(path, text); 0");
    prv_click_button(con, "cart:shell:customize");
    (void)prv_js(con, "sys.writeFile = writeWas; 0");
    DTR_ASSERT_EQ_INT(prv_file_len("web/shell.html"), -1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"web\": { \"toolbar\": true } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "ON|Built-in");

    // CUSTOMIZE gives the project a copy of the built-in page, and cart.json names it
    DTR_ASSERT_EQ_INT(prv_file_len("web/shell.html"), -1);
    prv_click_button(con, "cart:shell:customize");
    DTR_ASSERT_EQ_STR(prv_file("web/shell.html"), page);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{ \"web\": { \"toolbar\": true, \"shell\": \"web/shell.html\" } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"),
                      "web/shell.html is a copy of the built-in page: change it on the CODE tab");
    DTR_ASSERT_EQ_STR(prv_js(con, list), "");
    // The row then has the path, which can name another file: one that is not there is a problem
    prv_frames(con, 2);
    prv_click_button(con, "cart:shell");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "web/none.html");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"shell\": \"web/none.html\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Page: web/none.html, in cart.json");
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "The web export's page, web/none.html, is not there: the web export fails");
    // ... and the field is marked until the project has the file
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "ON|web/none.html|not found");
    prv_save("web/none.html", "<canvas>");
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "ON|web/none.html");
    // A path typed with \ between its names is written with /
    prv_click_button(con, "cart:shell");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "web\\shell.html");
    DTR_ASSERT_EQ_STR(prv_js(con, "cartPage.cartWebShown()"), "ON|web\\shell.html");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"shell\": \"web/shell.html\"") != NULL);
    // DEFAULT is the built-in page again, and the file stays. A text being typed in another
    // field is written first, not dropped
    prv_click_button(con, "cart:title");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "Keeper");
    prv_click_button(con, "cart:shell:default");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"title\": \"Keeper\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "shell") == NULL);
    prv_save("cart.json", "{ \"web\": { \"toolbar\": true, \"shell\": \"web/shell.html\" } }");
    prv_frames(con, 40);
    prv_click_button(con, "cart:shell:default");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"web\": { \"toolbar\": true } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Page: built-in, in cart.json");
    DTR_ASSERT_EQ_STR(prv_file("web/shell.html"), page);
    DTR_ASSERT_EQ_STR(prv_js(con, list), "");

    // A page the project has is not written over: CUSTOMIZE names it as it is
    prv_save("web/shell.html", "mine");
    prv_frames(con, 2);
    prv_click_button(con, "cart:shell:customize");
    DTR_ASSERT_EQ_STR(prv_file("web/shell.html"), "mine");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"shell\": \"web/shell.html\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "The page is web/shell.html, which the project had");
    // ... nor one that is there and cannot be read
    prv_click_button(con, "cart:shell:default");
    (void)prv_js(con,
                 "globalThis.readWas = sys.readFile; sys.readFile = (path) => {"
                 " if (path === 'web/shell.html') throw new Error('no'); return readWas(path); };"
                 " 0");
    prv_frames(con, 2);
    prv_click_button(con, "cart:shell:customize");
    (void)prv_js(con, "sys.readFile = readWas; 0");
    DTR_ASSERT_EQ_STR(prv_file("web/shell.html"), "mine");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"shell\": \"web/shell.html\"") != NULL);
    // A path with nothing in it is the built-in page
    prv_frames(con, 2);
    prv_click_button(con, "cart:shell");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"web\": { \"toolbar\": true } }");

    // A cart.json whose `web` is no section is left, and no page is made for it
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/web/shell.html"));
    prv_save("cart.json", "{ \"web\": 4 }");
    prv_frames(con, 40);
    prv_click_button(con, "cart:shell:customize");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"web\": 4 }");
    DTR_ASSERT_EQ_INT(prv_file_len("web/shell.html"), -1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Could not change cart.json as it is now");

    SDL_free(page);
    prv_close(con);
    DTR_PASS();
}

// What was written to a stream opened to be read too, from its start; writing goes on after it
static const char *prv_written(FILE *stream)
{
    static char text[8192];
    size_t      len;

    (void)fflush(stream);
    (void)fseek(stream, 0, SEEK_SET);
    len       = fread(text, 1, sizeof(text) - 1, stream);
    text[len] = '\0';
    (void)fseek(stream, 0, SEEK_END);
    return text;
}

// An answer of dithrkit dev's, as the channel's reader would have read it; then two frames
static void prv_reply(dtr_host_t *host, const char *line)
{
    DTR_ASSERT(dtr_dev_channel_put(host->channel, line, SDL_strlen(line)));
    prv_host_frames(host, 2);
}

// The last line written to a stream opened to be read too, without its newline
static const char *prv_last_written(FILE *stream)
{
    static char line[8192];
    const char *text = prv_written(stream);
    size_t      len  = SDL_strlen(text);
    size_t      from;

    if (len > 0 && text[len - 1] == '\n') {
        --len;
    }
    for (from = len; from > 0 && text[from - 1] != '\n'; --from) {}
    SDL_memcpy(line, text + from, len - from);
    line[len - from] = '\0';
    return line;
}

/*
 * EXPORT on the CART page: the editor asks dithrkit dev, which is not there
 * until it says so, and each row says how its export went, or what it needs.
 */
static void test_cart_page_export(void)
{
    static const char hello[] =
        "{\"reply\":{\"hello\":[\"export\",\"can-export\",\"show\",\"try\"]}}\n";
    static const char           asked[] = "test_editor_ui_requests.txt";
    const char                 *shown   = "cartPage.cartExportShown()";
    const char                 *cart    = "cartPage.cartExportShown().split('|')[0]";
    const char                 *web     = "cartPage.cartExportShown().split('|')[2]";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    FILE          *input;
    FILE          *output;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    output = fopen(asked, "w+b");
    DTR_ASSERT_NOT_NULL(output);
    dtr_host_ask_on(host, output);
    prv_ctrl(editor, SDL_SCANCODE_COMMA);
    prv_click_button(editor, "settings:page:1");

    // An editor that dithrkit dev did not start says so, and asks for nothing
    DTR_ASSERT_EQ_STR(prv_js(editor, shown),
                      "Start the editor with dithrkit dev to export from here|"
                      "cart:idle:build/|png:idle:build/|web:idle:build/web/|"
                      "desktop:idle:build/desktop/");
    prv_click_button(editor, "cart:export:cart");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_written(output), "");

    // dithrkit dev says what it can be asked for: the line goes
    input = fopen("test_editor_ui_input.txt", "w+b");
    DTR_ASSERT_NOT_NULL(input);
    DTR_ASSERT(fputs(hello, input) >= 0);
    rewind(input);
    DTR_ASSERT(dtr_host_listen(host, input));
    for (int idx = 0; idx < 200 && !dtr_dev_channel_ended(host->channel); ++idx) {
        SDL_Delay(10);
    }
    DTR_ASSERT(dtr_dev_channel_ended(host->channel));
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, shown),
                      "cart:idle:build/|png:idle:build/|web:idle:build/web/|"
                      "desktop:idle:build/desktop/");

    // The page asks, when it opens, what each export needs installed: a row that
    // needs something says what, and exports nothing
    prv_ctrl(editor, SDL_SCANCODE_COMMA);
    prv_ctrl(editor, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_last_written(output), "dithr-request: {\"id\":1,\"do\":\"can-export\"}");
    prv_reply(host,
              "{\"reply\":{\"id\":1,\"ok\":true,"
              "\"needs\":{\"web\":\"npm install @dithrkit/wasm\"}}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, web), "web:needs:Needs npm install @dithrkit/wasm");
    prv_click_button(editor, "cart:export:web");
    DTR_ASSERT_EQ_STR(prv_last_written(output), "dithr-request: {\"id\":1,\"do\":\"can-export\"}");

    // A press writes a title being typed, then asks; no second export starts before the answer
    prv_click_button(editor, "cart:title");
    prv_ctrl(editor, SDL_SCANCODE_A);
    prv_type(editor, "Coins");
    prv_click_button(editor, "cart:export:cart");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"title\": \"Coins\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, cart), "cart:working:Exporting\xE2\x80\xA6");
    prv_click_button(editor, "cart:export:cart");
    prv_click_button(editor, "cart:export:png");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":2,\"do\":\"export\",\"target\":\"cart\"}");

    // An answer to another request changes nothing; its own says what was written
    prv_reply(host, "{\"reply\":{\"id\":9,\"ok\":true,\"dir\":\"x\",\"files\":[\"y\"]}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, cart), "cart:working:Exporting\xE2\x80\xA6");
    prv_reply(host,
              "{\"reply\":{\"id\":2,\"ok\":true,\"dir\":\"build\","
              "\"files\":[\"coins.dithr\"],\"bytes\":14336}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, cart), "cart:done:build/coins.dithr, 14 KB");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "Exported: build/coins.dithr, 14 KB");

    // After an export the page asks again what is needed: the package is there now
    DTR_ASSERT_EQ_STR(prv_last_written(output), "dithr-request: {\"id\":3,\"do\":\"can-export\"}");
    prv_reply(host, "{\"reply\":{\"id\":3,\"ok\":true,\"needs\":{}}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, web), "web:idle:build/web/");

    // What was written can be shown: SHOW asks for its folder, and the bar says when it cannot be
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(areas['cart:export:show:web'] === undefined)"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(areas['cart:export:try:web'] === undefined)"), "true");
    prv_click_button(editor, "cart:export:show:cart");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":4,\"do\":\"show\",\"dir\":\"build\"}");
    (void)prv_js(editor, "st.msg = ''; 0");
    prv_reply(host, "{\"reply\":{\"id\":4,\"ok\":true}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "");
    prv_click_button(editor, "cart:export:show:cart");
    prv_reply(host,
              "{\"reply\":{\"id\":5,\"ok\":false,"
              "\"error\":\"open did not start: spawn ENOENT\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not show build/: open did not start: spawn ENOENT");

    // Several files are named as their folder
    prv_click_button(editor, "cart:export:web");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":6,\"do\":\"export\",\"target\":\"web\"}");
    prv_reply(host,
              "{\"reply\":{\"id\":6,\"ok\":true,\"dir\":\"build/web\","
              "\"files\":[\"index.html\",\"dithr.js\"],\"bytes\":1400000}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, web), "web:done:build/web/, 2 files, 1.3 MB");
    // The cart file's row still says what its own export came to
    DTR_ASSERT_EQ_STR(prv_js(editor, cart), "cart:done:build/coins.dithr, 14 KB");

    // The web page, once written, can be tried, and no other row: TRY asks, and the bar says
    // where the page is, also when no browser opened
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(areas['cart:export:try:cart'] === undefined)"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(areas['cart:export:show:web'] !== undefined)"),
                      "true");
    prv_click_button(editor, "cart:export:try:web");
    DTR_ASSERT_EQ_STR(prv_last_written(output), "dithr-request: {\"id\":8,\"do\":\"try\"}");
    prv_reply(host, "{\"reply\":{\"id\":8,\"ok\":true,\"url\":\"http://127.0.0.1:8080\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "Opening http://127.0.0.1:8080 in the browser");
    prv_click_button(editor, "cart:export:try:web");
    prv_reply(host,
              "{\"reply\":{\"id\":9,\"ok\":false,\"url\":\"http://127.0.0.1:8080\","
              "\"error\":\"xdg-open did not start: spawn ENOENT\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "The page is at http://127.0.0.1:8080, but no browser opened: "
                      "xdg-open did not start: spawn ENOENT");
    prv_click_button(editor, "cart:export:try:web");
    prv_reply(host,
              "{\"reply\":{\"id\":10,\"ok\":false,"
              "\"error\":\"build/web is not there\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not try the web page: build/web is not there");

    // Code that does not build: the row says so, and the bar where the reasons are
    prv_click_button(editor, "cart:export:cart");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":11,\"do\":\"export\",\"target\":\"cart\"}");
    prv_reply(host,
              "{\"reply\":{\"id\":11,\"ok\":false,\"reason\":\"build\","
              "\"error\":\"The build failed, so nothing was exported.\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, cart), "cart:failed:Not exported: the code does not build");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Not exported: PROBLEMS on the CODE tab lists what stops the build");

    // Any other reason is given as it came, and what to do about it on the bar
    prv_click_button(editor, "cart:export:desktop");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":13,\"do\":\"export\",\"target\":\"desktop\"}");
    prv_reply(host,
              "{\"reply\":{\"id\":13,\"ok\":false,"
              "\"error\":\"build/desktop already holds old.dithr: delete it first\","
              "\"hint\":\"The player runs the only cart file in its folder\"}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "cartPage.cartExportShown().split('|')[3]"),
                      "desktop:failed:Not exported: build/desktop already holds old.dithr: "
                      "delete it first");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "The player runs the only cart file in its folder");

    // Sizes as a person reads them
    DTR_ASSERT_EQ_STR(prv_js(editor, "[812, 1024, 1400000].map(cartExport.sizeText).join()"),
                      "812 bytes,1 KB,1.3 MB");

    // No answer: the wait ends, and another export can start
    prv_click_button(editor, "cart:export:png");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":15,\"do\":\"export\",\"target\":\"png\"}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "cartPage.cartExportShown().split('|')[1]"),
                      "png:working:Exporting\xE2\x80\xA6");
    prv_frames(editor, 30 * 60);
    DTR_ASSERT_EQ_STR(prv_js(editor, "cartPage.cartExportShown().split('|')[1]"),
                      "png:failed:Not exported: no answer from dithrkit dev");
    // Its answer, late, is dropped
    prv_reply(host, "{\"reply\":{\"id\":15,\"ok\":true,\"dir\":\"build\",\"files\":[\"z\"]}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "cartPage.cartExportShown().split('|')[1]"),
                      "png:failed:Not exported: no answer from dithrkit dev");
    prv_click_button(editor, "cart:export:png");
    DTR_ASSERT_EQ_STR(prv_last_written(output),
                      "dithr-request: {\"id\":17,\"do\":\"export\",\"target\":\"png\"}");
    prv_reply(host,
              "{\"reply\":{\"id\":17,\"ok\":true,\"dir\":\"build\","
              "\"files\":[\"coins.dithr.png\"],\"bytes\":812}}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "cartPage.cartExportShown().split('|')[1]"),
                      "png:done:build/coins.dithr.png, 812 bytes");

    // dithrkit dev gone, so that the request cannot be written: the row says so at once
    dtr_host_ask_on(host, NULL);
    prv_click_button(editor, "cart:export:cart");
    DTR_ASSERT_EQ_STR(prv_js(editor, cart),
                      "cart:failed:Not exported: dithrkit dev could not be asked");

    dtr_host_destroy(host);
    (void)fclose(input);
    (void)fclose(output);
    (void)SDL_RemovePath("test_editor_ui_input.txt");
    (void)SDL_RemovePath(asked);
    DTR_PASS();
}

static void test_cart_page_text_before_play(void)
{
    dtr_console_t *con = prv_open();

    // The game reads cart.json: a title still being typed is written before it is played
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click_button(con, "settings:page:1");
    prv_click_button(con, "cart:title");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "late");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), CART_JSON);
    (void)prv_js(con, "game.play(); 0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"title\": \"late\"") != NULL);
    prv_close(con);

    // ... and before the window closes
    con = prv_open();
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    prv_click_button(con, "settings:page:1");
    prv_click_button(con, "cart:author");
    prv_type(con, "me");
    (void)prv_js(con, "evt.emit('sys:quit'); 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"author\": \"me\"") != NULL);

    prv_close(con);
    DTR_PASS();
}

static void test_play_edit_and_stop(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int            canvas[4];
    int            game_view[4];
    int            run_was[4];
    int            run_now[4];
    size_t         size;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    DTR_ASSERT(editor->is_editor);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.create(8, 8, 'one'), map.set(2, 2, 3), 0"), "0");

    // On every other tab the game has no room
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "0");

    // F5 plays the project and shows the GAME tab, and the game takes the keyboard
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_INT(host->focus, host->game);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.playing() && dev.gameFocused()"), "true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "6");

    // A step needs a paused game; dev.gameStats counts the frames
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[dev.pause(), dev.step(), dev.pause(true), dev.pause(), dev.step(),"
                             " dev.pause(false), dev.step()].join()"),
                      "false,false,true,true,true,false,false");
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, "dev.gameStats().frame")), (int)game->frame_count);
    // The game has the tab below its bar, and it starts with the editor's assets
    prv_host_frames(host, 2);
    prv_area(editor, "gamePause", game_view);
    DTR_ASSERT(game_view[1] >= 20);
    DTR_ASSERT(host->programs[host->game].view.rect.y >= (float)(game_view[1] + game_view[3]));
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);
    DTR_ASSERT_EQ_INT(game->graphics->sheet.width, editor->graphics->sheet.width);
    DTR_ASSERT_EQ_STR(prv_js(game, "map.get(2, 2)"), "3");

    // A click on another tab gives the editor the keys back; the game stands still, not shown
    prv_host_click(host, "tab:2");
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, dev.playing(), dev.pause()].join()"),
                      "2,true,true");
    DTR_ASSERT(host->programs[host->game].view.rect.w == 0.0f);

    // A click on the sprite canvas paints; the game sees it
    (void)prv_js(editor, "st.sprSel = 0; st.sprCol = 9; 0");
    prv_host_frames(host, 1);
    prv_area(editor, "sprCanvas", canvas);
    prv_host_send(
        host, SDL_EVENT_MOUSE_MOTION, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    prv_host_send(
        host, SDL_EVENT_MOUSE_BUTTON_DOWN, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    prv_host_send(
        host, SDL_EVENT_MOUSE_BUTTON_UP, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sprDirty"), "true");
    prv_host_frames(host, 1);
    size = (size_t)editor->graphics->sheet.width * (size_t)editor->graphics->sheet.height;
    DTR_ASSERT(size > 0);
    DTR_ASSERT(memchr(editor->graphics->sheet.pixels, 9, size) != NULL);
    DTR_ASSERT(memcmp(game->graphics->sheet.pixels, editor->graphics->sheet.pixels, size) == 0);

    // The game changes its map; Shift+F5 stops it
    DTR_ASSERT_EQ_STR(prv_js(game, "map.set(2, 2, 7), map.get(2, 2)"), "7");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LSHIFT, 0);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LSHIFT, 0);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.playing()"), "false");

    // What the game changed is gone: the editor's map is as it was, and so is the next game's
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.get(2, 2)"), "3");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_frames(host, 1);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "map.get(2, 2)"), "3");

    // Shift+F5 stops it
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LSHIFT, 0);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LSHIFT, 0);
    DTR_ASSERT_NULL(dtr_host_game(host));

    // The GAME tab's bar has the scale; RUN, on the top bar, is STOP while the game plays
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.gameScale].join()"), "6,0");
    prv_host_click(host, "gameScale:2");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.gameScale"), "2");
    prv_host_click(host, "top:run");
    prv_host_frames(host, 2);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_INT(host->focus, host->game);
    DTR_ASSERT_NEAR(host->programs[host->game].view.zoom, 2.0f, 0.001f);
    // The help lies over the tab: the host draws the game over the editor, so it is not shown
    prv_host_click(host, "help");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.helpOverlay"), "true");
    DTR_ASSERT(host->programs[host->game].view.rect.w == 0.0f);
    prv_host_click(host, "help");
    prv_host_frames(host, 2);
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);
    // A game that is not shown does not keep the keyboard
    dtr_host_set_focus(host, host->game);
    (void)prv_js(editor, "st.helpOverlay = true; 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.helpOverlay"), "true");
    (void)prv_js(editor, "st.helpOverlay = false; 0");
    prv_host_frames(host, 1);
    prv_host_click(host, "top:run");
    DTR_ASSERT_NULL(dtr_host_game(host));

    // RUN is on the bar of every tab: from another one it plays the game and shows it, and
    // the GAME tab's own bar has neither RUN nor STOP
    prv_host_click(host, "tab:2");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, game.gameRuns()].join()"), "2,false");
    prv_area(editor, "top:run", run_was);
    prv_host_click(host, "top:run");
    prv_host_frames(host, 2);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, game.gameRuns()].join()"), "6,true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(areas.gamePlay)"), "undefined");
    // It is STOP then, as wide as it was, and STOP from another tab leaves you there
    prv_host_click(host, "tab:2");
    prv_area(editor, "top:run", run_now);
    DTR_ASSERT(run_now[0] == run_was[0] && run_now[2] == run_was[2]);
    prv_host_click(host, "top:run");
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, game.gameRuns()].join()"), "2,false");
    prv_host_click(host, "tab:6");

    // F5 under the settings page closes it: the game is seen, and has the keyboard
    prv_host_click(host, "tab:0");
    prv_host_click(host, "settings");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.settingsOpen].join()"), "0,true");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_frames(host, 2);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.settingsOpen].join()"), "6,false");
    DTR_ASSERT_EQ_INT(host->focus, host->game);
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_cart_page_restart(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    const char    *notice = "cartPage.cartNotice()";

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_frames(host, 2);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_INT((int)dtr_host_game(host)->graphics->height, 180);

    // The game's size changed while it plays: the game keeps the one it started with, and the
    // line under the form has the button that starts it again
    prv_host_click(host, "settings");
    prv_host_click(host, "settings:page:1");
    prv_host_click(host, "cart:height:plus");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"height\": 181") != NULL);
    DTR_ASSERT_EQ_INT((int)dtr_host_game(host)->graphics->height, 180);
    DTR_ASSERT_EQ_STR(prv_js(editor, notice), "The game was 320x180|UNDO|RESTART THE GAME");
    prv_host_click(host, "cart:size:restart");
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.settingsOpen].join()"), "6,false");
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_INT((int)dtr_host_game(host)->graphics->height, 181);

    // Opened again, the page has no line: the game has the size the file has
    prv_host_click(host, "settings");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.settingsOpen, st.settingsPage].join()"), "true,1");
    DTR_ASSERT_EQ_STR(prv_js(editor, notice), "");

    // A size changed on a visit before is still not the game's: the line says what plays
    prv_host_click(host, "cart:height:plus");
    prv_host_click(host, "settings:close");
    prv_host_click(host, "settings");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, notice), "The game that plays is 320x181|RESTART THE GAME");
    // Stepped back to the size that plays, the button that starts it again is not needed
    prv_host_click(host, "cart:height:plus");
    DTR_ASSERT_EQ_STR(prv_js(editor, notice), "The game was 320x182|UNDO|RESTART THE GAME");
    prv_host_click(host, "cart:height:minus");
    prv_host_click(host, "cart:height:minus");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, notice), "The game was 320x182|UNDO");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"height\": 181") != NULL);

    // While the page waits for what presses a button, the keys that pause the game and play
    // it are bindings like another: the game goes on, and the settings stay
    prv_host_click(host, "cart:btn:new");
    prv_host_click(host, "cart:btn:0:add");
    (void)prv_js(editor, "globalThis.pausedWas = dev.pause(); 0");
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_frames(host, 3);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"button1\": [\"KEY_F6\"]") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.pause() === pausedWas, st.settingsOpen].join()"),
                      "true,true");
    prv_host_click(host, "cart:btn:0:add");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 3);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"button1\": [\"KEY_F6\", \"KEY_F5\"]") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[cartPage.cartPageAsks(), st.settingsOpen].join()"),
                      "false,true");

    dtr_host_destroy(host);
    DTR_PASS();
}

// A project file's text, or "" if there is none
static const char *prv_file(const char *rel)
{
    static char text[65536];
    char        path[1024];
    char       *data;
    size_t      len;

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    data = (char *)SDL_LoadFile(path, &len);
    if (data == NULL) {
        return "";
    }
    SDL_strlcpy(text, data, sizeof(text));
    SDL_free(data);
    return text;
}

/** A JSON file of the project without the spaces and lines it is laid out with, or "". */
static const char *prv_json_file(const char *rel)
{
    static char s_json[65536];
    const char *text   = prv_file(rel);
    size_t      used   = 0;
    bool        quoted = false;

    for (; *text != '\0'; ++text) {
        if (!quoted && (*text == ' ' || *text == '\n')) {
            continue;
        }
        DTR_ASSERT(used + 2 < sizeof(s_json));
        s_json[used++] = *text;
        if (quoted && *text == '\\') {
            s_json[used++] = *++text;
        } else if (*text == '"') {
            quoted = !quoted;
        }
    }
    s_json[used] = '\0';
    return s_json;
}

// Write a project file, as another program would
static void prv_save(const char *rel, const char *text)
{
    char path[1024];

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    DTR_ASSERT(SDL_SaveFile(path, text, strlen(text)));
}

// Look for files changed on disk now, then run a frame for the editor to see them
static void prv_host_watch(dtr_host_t *host)
{
    (void)dtr_host_watch_files(host);
    prv_host_frames(host, 1);
}

// The size of a project file in bytes, or -1 if there is none
static long prv_file_len(const char *rel)
{
    char   path[1024];
    char  *data;
    size_t len;

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    data = (char *)SDL_LoadFile(path, &len);
    if (data == NULL) {
        return -1;
    }
    SDL_free(data);
    return (long)len;
}

/*
 * A project file that is there but does not load (a merge marker in map.json,
 * a sheet of another size) leaves the editor showing something else. That is
 * not saved over the file: not by autosave, not by Save All and not on quit,
 * when the edits are kept in .dithr instead.
 */
static void test_unreadable_files_are_not_saved_over(void)
{
    static const char BAD_MAP[]   = "<<<<<<< HEAD\n{\"width\":4,\"height\":4,\"name\":\"a\"}\n";
    static const char BAD_SFX[]   = "[{\"i\":0,\"n\":[[40,1,7,0]],\"s\":8},]";
    static const char BAD_MUSIC[] = "{\"patterns\":[]}";
    static const char BAD_SHEET[] = "00ff00ff\n";
    static const char BAD_FLAGS[] = "not flags";
    dtr_console_t    *con;

    prv_write_project(CART_JSON);
    // The host makes the folder of the editor's own files
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("map.json", BAD_MAP);
    prv_save("sfx.json", BAD_SFX);
    prv_save("music.json", BAD_MUSIC);
    prv_save("sprites.hex", BAD_SHEET);
    prv_save("flags.hex", BAD_FLAGS);
    con = prv_open_written();

    // The map tab makes an empty map to show; then an edit to each asset
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width()"), "64");
    (void)prv_js(con,
                 "map.set(1, 1, 5, 0); gfx.sset(0, 0, 3); gfx.fset(0, 1); "
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); "
                 "st.musPatterns[0].ch[0] = 2; "
                 "st.mapDirty = st.sprDirty = st.flagsDirty = st.sfxDirty = st.musDirty = true; 0");

    // Autosave
    prv_frames(con, 1);
    SDL_Delay(600);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_file("map.json"), BAD_MAP);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), BAD_SFX);
    DTR_ASSERT_EQ_STR(prv_file("music.json"), BAD_MUSIC);
    DTR_ASSERT_EQ_STR(prv_file("sprites.hex"), BAD_SHEET);
    DTR_ASSERT_EQ_STR(prv_file("flags.hex"), BAD_FLAGS);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.mapDirty, st.sprDirty, st.flagsDirty, st.sfxDirty, st.musDirty].join()"),
        "true,true,true,true,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg.includes('did not load')"), "true");

    // Save All: says which file, not "All saved"
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("map.json"), BAD_MAP);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), BAD_SFX);
    DTR_ASSERT_EQ_STR(prv_file("sprites.hex"), BAD_SHEET);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg.includes('did not load')"), "true");

    // Quit: the files are as they were, and the edits are in .dithr
    prv_close(con);
    DTR_ASSERT_EQ_STR(prv_file("map.json"), BAD_MAP);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), BAD_SFX);
    DTR_ASSERT_EQ_STR(prv_file("music.json"), BAD_MUSIC);
    DTR_ASSERT_EQ_STR(prv_file("sprites.hex"), BAD_SHEET);
    DTR_ASSERT_EQ_STR(prv_file("flags.hex"), BAD_FLAGS);
    DTR_ASSERT(strstr(prv_json_file(".dithr/asset-unsaved-map.json"), "\"width\":64") != NULL);
    DTR_ASSERT(strstr(prv_json_file(".dithr/asset-unsaved-sfx.json"), "\"i\":2") != NULL);
    DTR_ASSERT(strstr(prv_json_file(".dithr/asset-unsaved-music.json"), "\"ch\":[2,") != NULL);
    DTR_ASSERT(strncmp(prv_file(".dithr/asset-unsaved-sprites.hex"), "03", 2) == 0);
    DTR_ASSERT(strncmp(prv_file(".dithr/asset-unsaved-flags.hex"), "0001", 4) == 0);
    DTR_PASS();
}

/*
 * A sheet and flags file ending in a newline, as a text editor leaves them,
 * load. With no edits nothing is written: not by Save All, and not after an
 * undo that had nothing to undo.
 */
static void test_hex_files_ending_in_a_newline_load(void)
{
    enum { SHEET_CHARS = 128 * 128 * 2, FLAG_CHARS = CONSOLE_MAX_SPRITES * 2 };
    static char    sheet[SHEET_CHARS + 2];
    static char    flags[FLAG_CHARS + 3];
    dtr_console_t *con;

    SDL_memset(sheet, '0', SHEET_CHARS);
    sheet[1]               = 'f';
    sheet[SHEET_CHARS]     = '\n';
    sheet[SHEET_CHARS + 1] = '\0';
    SDL_memset(flags, '0', FLAG_CHARS);
    flags[1]              = '5';
    flags[FLAG_CHARS]     = '\r';
    flags[FLAG_CHARS + 1] = '\n';
    flags[FLAG_CHARS + 2] = '\0';

    prv_write_project(CART_JSON);
    prv_save("sprites.hex", sheet);
    prv_save("flags.hex", flags);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sget(0, 0) + ',' + gfx.fget(0)"), "15,5");

    // Undo and redo with nothing to undo leave the sheet as saved
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprDirty"), "false");
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "false");

    // Save All writes what has no file yet, and leaves these two byte for byte
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "All saved");
    DTR_ASSERT_EQ_INT((int)prv_file_len("sprites.hex"), SHEET_CHARS + 1);
    DTR_ASSERT_EQ_INT((int)prv_file_len("flags.hex"), FLAG_CHARS + 2);
    DTR_ASSERT(prv_project_has("map.json"));
    DTR_ASSERT(prv_project_has("sfx.json"));

    // An edit is saved, as the editor writes the file: a line for each row of pixels
    (void)prv_js(con, "gfx.sset(1, 0, 7); st.sprDirty = true; 0");
    prv_frames(con, 1);
    SDL_Delay(600);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprDirty"), "false");
    DTR_ASSERT(strncmp(prv_file("sprites.hex"), "0f07", 4) == 0);
    DTR_ASSERT_EQ_INT((int)prv_file_len("sprites.hex"), SHEET_CHARS + 128);
    DTR_ASSERT_EQ_INT(prv_file("sprites.hex")[256], '\n');
    // ... and the flags, 16 sprites to a line and four digits to each: the file had two
    (void)prv_js(con, "gfx.fset(16, 0xa5); st.flagsDirty = true; 0");
    prv_autosaved(con);
    DTR_ASSERT_EQ_INT((int)prv_file_len("flags.hex"), FLAG_CHARS * 2 + CONSOLE_MAX_SPRITES / 16);
    DTR_ASSERT(strncmp(prv_file("flags.hex"), "00050000", 8) == 0);
    DTR_ASSERT(strncmp(prv_file("flags.hex") + 64, "\n00a5", 5) == 0);
    prv_close(con);
    DTR_PASS();
}

/*
 * A file that did not load is fixed in the editor's own code tab: saving its
 * text loads it into its editor, and its edits are saved again. The copy of
 * the asset's edits kept at quit is not taken for edits to the file's text.
 */
static void test_unreadable_file_fixed_in_the_code_tab(void)
{
    dtr_console_t *con;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("sfx.json", "{not json");
    prv_save(".dithr/asset-unsaved-sfx.json", "[]");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"),
                      "Could not load sfx.json: the editor will not save over it");

    (void)prv_js(con, "openFile('sfx.json'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0] + ',' + st.dirty"), "{not json,false");
    (void)prv_js(con,
                 "st.buf = ['[{\"i\": 5, \"n\": [[40, 1, 7, 0]], \"s\": 8}]']; "
                 "st.dirty = true; 0");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(5).notes[0].pitch + ',' + st.sfxDirty"), "40,false");

    // An edit to the sounds is saved to the file now
    (void)prv_js(con,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); "
                 "st.sfxDirty = true; 0");
    prv_frames(con, 1);
    SDL_Delay(600);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxDirty"), "false");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":2") != NULL);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":5") != NULL);
    prv_close(con);
    DTR_PASS();
}

static void test_saving(void)
{
    static const char           SFX[]   = "[{\"i\": 5, \"n\": [[40, 1, 7, 0]], \"s\": 8}]";
    static const char           MUSIC[] = "[{\"i\": 2, \"ch\": [5, -1, -1, -1], \"f\": 0}]";
    static const char           CODE[]  = "// changed elsewhere\nlet score = 1;\n";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    bool           focused_before;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);

    // An asset edit is saved half a second after it, and not before
    (void)prv_js(editor,
                 "synth.set(3, [{pitch: 50, waveform: 1, volume: 6}], 12); "
                 "st.sfxDirty = true; 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), "");
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":3") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sfxDirty"), "false");
    // Its own save is not news to it
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    // ... nor a file it makes a second one of, gives another name or deletes
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[dev.copyFile('src/main.ts', 'src/dusk.ts'), "
                             "dev.moveFile('src/dusk.ts', 'src/dawn.ts')].join()"),
                      "true,true");
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "sys.deleteFile('src/dawn.ts')"), "true");
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    // ... nor a folder it makes, moves with a file in it and deletes
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[dev.makeFolder('src/deep'), "
                             "sys.writeFile('src/deep/a.ts', 'a')].join()"),
                      "true,true");
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.moveFolder('src/deep', 'src/lib')"), "true");
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.deleteFolder('src/lib')"), "true");
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);

    // The editor's settings go in .dithr: the game panel's scale too
    (void)prv_js(editor, "st.gameScale = 2; st.activeTab = 4; 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(
        prv_json_file(".dithr/editor.json"),
        "{\"tab\":\"SFX\",\"fontTry\":\"The moths fly to the brightest "
        "light!\",\"fontTryScale\":2,\"gameScale\":2,\"panel\":false,\"panelPage\":0,"
        "\"panelH\":0,\"paneW\":{},"
        "\"stripZoom\":0,\"mapZoom\":3,\"mapFit\":false,\"mapRecent\":[],\"sprite\":0,"
        "\"map\":\"\","
        "\"mapLayer\":0,\"sound\":0,\"brush\":[0,5,0],\"pattern\":0,"
        "\"filesOpen\":[\"src\"],"
        "\"sideShut\":false,\"apiShut\":false,\"outlineShut\":false,\"swatch\":0,"
        "\"animShut\":false,"
        "\"mapSideShut\":false,"
        "\"musSongShut\":false,"
        "\"popOut\":false,\"gameWindow\":null}");

    // A file changed elsewhere with no edits waiting is loaded again, and the
    // game playing gets it
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    prv_save("sfx.json", SFX);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.get(5).notes[0].pitch + ',' + !!synth.get(3)"),
                      "40,true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.get(3).notes[0].pitch"), "0");
    DTR_ASSERT_EQ_STR(prv_js(game, "synth.get(5).notes[0].pitch"), "40");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sfxDirty || conflictOpen()"), "false");

    // Changed while the editor has edits waiting: it asks. L loads the disk's
    (void)prv_js(editor, "st.musPatterns[0].ch[0] = 1; st.musDirty = true; 0");
    prv_save("music.json", MUSIC);
    focused_before = host->focus == host->game;
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    // Nothing is saved over the disk's version while it asks, however long
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_file("music.json"), MUSIC);
    // The question lies over the game's tab: the game, which had the keyboard, is
    // not shown, and the editor has the keys to answer with
    DTR_ASSERT(focused_before);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(host->programs[host->game].view.rect.w == 0.0f);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_L, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_L, 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.musDirty"), "false,false");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musPatterns[0].ch[0] + ',' + st.musPatterns[2].ch[0]"),
                      "-1,5");
    // The engine's player gets the patterns on the next frame, then the game
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(game, "mus.get(2).sfx[0]"), "5");

    // K keeps the editor's version, and writes it
    (void)prv_js(editor, "st.musPatterns[1].ch[0] = 7; st.musDirty = true; 0");
    prv_save("music.json", "[]");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_K, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_K, 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.musDirty"), "false,false");
    DTR_ASSERT(strstr(prv_json_file("music.json"), "\"ch\":[7,") != NULL);
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);

    // An open code file is loaded again; with unsaved edits, K keeps them
    prv_save("src/main.ts", CODE);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.buf[1] + ',' + st.dirty"), "let score = 1;,false");
    (void)prv_js(editor, "st.buf[1] = 'let score = 2;'; st.dirty = true; 0");
    prv_save("src/main.ts", SOURCE);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_K, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_K, 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.buf[1] + ',' + st.dirty"), "let score = 2;,true");
    DTR_ASSERT_EQ_STR(prv_file("src/main.ts"), SOURCE);

    // Edits not yet saved are saved as the editor closes
    (void)prv_js(editor,
                 "synth.set(9, [{pitch: 33, waveform: 2, volume: 5}], 10); "
                 "st.sfxDirty = true; 0");
    dtr_host_destroy(host);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":9") != NULL);

    // The settings are read back
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_host_frames(host, 1);
    // (the game played, so its tab was the one showing: the tab kept is the one before it)
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "st.gameScale + ',' + st.activeTab"), "2,4");
    dtr_host_destroy(host);
    DTR_PASS();
}

// What a sound and a pattern are called is known to the game that plays, at once
static void test_game_plays_by_name(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;

    prv_write_project(CART_JSON);
    prv_save("sfx.json", "[{\"i\": 4, \"n\": [[30, 0, 5, 0]], \"s\": 32, \"nm\": \"jump\"}]");
    prv_save("music.json", "[{\"i\": 2, \"ch\": [4, -1, -1, -1], \"f\": 2, \"nm\": \"cave\"}]");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_STR(prv_js(game, "[sfx.play('jump', 3), mus.play('cave'), mus.current()].join()"),
                      "3,true,2");

    // One typed while the game plays: the music goes on
    (void)prv_js(editor, "st.activeTab = 4; st.sfxSel = 4; st.musSel = 2; 0");
    prv_host_frames(host, 1);
    (void)prv_js(editor, "sfxData.nameSfx('leap'); musNames[2] = 'deep'; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(game, "[sfx.play('jump', 3), sfx.play('leap', 3)].join()"), "-1,3");
    DTR_ASSERT_EQ_STR(prv_js(game, "[mus.current(), mus.play('cave'), mus.play('deep')].join()"),
                      "2,false,true");
    // ... and taken back
    (void)prv_js(editor, "sfxData.undoSfx(); 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(game, "[sfx.play('jump', 3), sfx.play('leap', 3)].join()"), "3,-1");

    // Files changed by another program: the names in them, and no others. Of two
    // entries for one slot the last counts, its name too
    (void)prv_js(editor, "sfxData.saveSfxToDisk(); saveMusToDisk(); 0");
    prv_host_frames(host, 1);
    (void)dtr_host_watch_files(host);
    prv_save("sfx.json",
             "[{\"i\": 4, \"n\": [[30, 0, 5, 0]], \"s\": 32, \"nm\": \"hop\"}, "
             "{\"i\": 5, \"n\": [[30, 0, 5, 0]], \"nm\": \"old\"}, "
             "{\"i\": 5, \"n\": [[30, 0, 5, 0]]}]");
    prv_save("music.json",
             "[{\"i\": 2, \"ch\": [4, -1, -1, -1], \"f\": 2, \"nm\": \"old\"}, "
             "{\"i\": 2, \"ch\": [4, -1, -1, -1], \"f\": 2}, "
             "{\"i\": 3, \"ch\": [4, -1, -1, -1], \"f\": 2, \"nm\": \"deep\"}]");
    prv_host_watch(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(game, "['hop', 'jump', 'old'].map((x) => sfx.play(x, 3)).join()"),
                      "3,-1,-1");
    DTR_ASSERT_EQ_STR(prv_js(game, "[mus.play('old'), mus.play('deep'), mus.current()].join()"),
                      "false,true,3");
    (void)prv_js(editor, "sfxData.nameSfx('jump'); 0");
    prv_host_frames(host, 1);

    // A game that starts has those that are not saved yet
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_STR(prv_js(game, "[sfx.play('jump', 3), mus.play('deep')].join()"), "3,true");

    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "['', 'sprites'].map((kind) => {"
                             "  try { dev.setNames(kind, []); return 'set'; }"
                             "  catch (err) { return err.name; }"
                             "}).join()"),
                      "TypeError,TypeError");
    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_saving_edge_cases(void)
{
    enum { ROWS_W = 64, ROWS_H = 32, LINE_CHARS = 128 * 128 * 2 };
    static char       rows[(ROWS_W * 2 + 1) * ROWS_H + 1];
    char             *line;
    static const char MAP[]   = "{\"width\": 3, \"height\": 2, \"layers\": [{\"name\": \"ground\", "
                                "\"type\": \"tilelayer\", \"data\": [1, 0, 0, 0, 0, 2]}]}";
    static const char SFX[]   = "[{\"i\": 4, \"n\": [[30, 0, 5, 0]], \"s\": 9}]";
    static const char OTHER[] = "[{\"i\": 6, \"n\": [[20, 0, 5, 0]], \"s\": 9}]";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    char          *hex;
    size_t         hex_len;

    // A project as dithrkit create makes it: cart.json names no sheet or map
    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);

    // The map is replaced, not added to, each time it changes on disk
    prv_save("map.json", MAP);
    prv_host_watch(host);
    prv_save("map.json", MAP);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.list().length + ',' + map.width() + ',' + map.get(0, 0)"),
                      "1,3,1");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "map.width() + ',' + map.get(2, 1)"), "3,2");

    // The .hex sheet the editor saves by default is loaded again too
    // (a sheet of zeroes, as long as the editor's, starting with colour 15)
    hex_len = (size_t)SDL_atoi(prv_js(editor, "gfx.sheetData().length"));
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sheetData().slice(0, 2)"), "00");
    hex = (char *)SDL_malloc(hex_len + 1);
    DTR_ASSERT_NOT_NULL(hex);
    SDL_memset(hex, '0', hex_len);
    hex[hex_len] = '\0';
    hex[0]       = '0';
    hex[1]       = 'f';
    prv_save("sprites.hex", hex);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sget(0, 0) + ',' + st.sprDirty"), "15,false");

    // A flag edit waiting to be saved: the sheet still loads without a
    // question, and the flags are saved as before
    (void)prv_js(editor, "gfx.fset(1, 5); st.flagsDirty = true; 0");
    hex[1] = '7';
    prv_save("sprites.hex", hex);
    SDL_free(hex);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + gfx.sget(0, 0)"), "false,7");
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.flagsDirty"), "false");
    DTR_ASSERT(strncmp(prv_file("flags.hex"), "00000005", 8) == 0);

    // A sheet with a line for each row of pixels is loaded at the size they give it
    for (int row = 0; row < ROWS_H; ++row) {
        SDL_memset(&rows[row * (ROWS_W * 2 + 1)], '3', ROWS_W * 2);
        rows[(row + 1) * (ROWS_W * 2 + 1) - 1] = '\n';
    }
    rows[sizeof(rows) - 1] = '\0';
    prv_save("sprites.hex", rows);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[gfx.sheetW(), gfx.sheetH(), gfx.sget(63, 31)].join()"),
                      "64,32,51");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sprDirty"), "false");

    // ... one with a row gone is not loaded, nor saved over
    rows[sizeof(rows) - 1 - (ROWS_W * 2 + 1)] = '\0';
    prv_save("sprites.hex", rows);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not load sprites.hex: the editor will not save over it");
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sheetH()"), "32");

    // ... and one all on one line is of the size cart.json gives, not of the sheet's before it
    line = (char *)SDL_malloc(LINE_CHARS + 1);
    DTR_ASSERT_NOT_NULL(line);
    SDL_memset(line, '0', LINE_CHARS);
    line[LINE_CHARS - 1] = '9';
    line[LINE_CHARS]     = '\0';
    prv_save("sprites.hex", line);
    SDL_free(line);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[gfx.sheetW(), gfx.sheetH(), gfx.sget(127, 127)].join()"),
                      "128,128,9");

    // A file that cannot be read is not taken as loaded
    prv_save("sfx.json", "{not json");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not load sfx.json: the editor will not save over it");

    // What the editor holds is not that file: an edit is not saved over it
    (void)prv_js(editor,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); "
                 "st.sfxDirty = true; 0");
    prv_host_frames(host, 1);
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), "{not json");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sfxDirty"), "true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "sfx.json did not load: not saved over. Fix the file, or remove it");

    // Changed on disk just before an autosave, before the host's next look:
    // asked about, not overwritten
    SDL_Delay(600);
    prv_save("sfx.json", SFX);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), SFX);

    // K keeps the editor's sounds: asked for by name they are written, and
    // the file is no longer one that did not load
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_host_frames(host, 1);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_K, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_K, 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.sfxDirty"), "false,false");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":2") != NULL);

    // A file that does not load, then one that does, with no edits waiting:
    // it is loaded, and edits are saved to it again
    prv_save("sfx.json", "{not json");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not load sfx.json: the editor will not save over it");
    prv_save("sfx.json", SFX);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.get(4).notes[0].pitch"), "30");
    (void)prv_js(editor,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); "
                 "st.sfxDirty = true; 0");
    prv_host_frames(host, 1);
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sfxDirty"), "false");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":2") != NULL);

    // Changed on disk again with an edit waiting: asked about
    (void)prv_js(editor,
                 "synth.set(7, [{pitch: 33, waveform: 0, volume: 5}], 9); "
                 "st.sfxDirty = true; 0");
    prv_save("sfx.json", SFX);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");

    // Closing while it asks keeps both: the disk's file, and the editor's
    // edits in .dithr
    prv_save("sfx.json", OTHER);
    dtr_host_destroy(host);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), OTHER);
    DTR_ASSERT(strstr(prv_json_file(".dithr/asset-unsaved-sfx.json"), "\"i\":2") != NULL);
    prv_remove_project_dir(".dithr/asset-unsaved-sfx.json");
    DTR_PASS();
}

// cart.json names other files for the assets: they are shown, and the next edit goes to them
static void test_cart_json_names_other_files(void)
{
    static const char SOUNDS[] = "[{\"i\": 4, \"n\": [[30, 0, 5, 0]], \"s\": 9}]";
    static const char CART[] =
        "{\"code\": \"dist/main.js\", \"display\": {\"palette\": \"new.hex\"}, "
        "\"audio\": {\"sfx\": \"new.json\", \"music\": \"none.json\"}}";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    prv_save("new.json", SOUNDS);
    prv_save("new.hex", "000000\n112233\n");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);

    // An edit that is not saved yet was made to the old file, and goes there
    (void)prv_js(editor,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); "
                 "st.sfxDirty = true; st.musPatterns[3].ch[0] = 2; 0");
    SDL_Delay(20);
    prv_save("cart.json", CART);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[files.sfx, files.palette, st.sfxDirty].join()"),
                      "new.json,new.hex,false");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":2") != NULL);
    DTR_ASSERT_EQ_STR(prv_file("new.json"), SOUNDS);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[2, 4].map((i) => synth.get(i).notes[0].pitch).join()"),
                      "0,30");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.palette().join()"), "0,1122867");
    // One that is not there yet will hold what there is
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musPatterns[3].ch[0]"), "2");

    (void)prv_js(editor,
                 "synth.set(5, [{pitch: 44, waveform: 0, volume: 5}], 9); st.sfxDirty = true; 0");
    prv_host_frames(host, 1);
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT(strstr(prv_json_file("new.json"), "\"i\":4") != NULL);
    DTR_ASSERT(strstr(prv_json_file("new.json"), "\"i\":5") != NULL);
    DTR_ASSERT(strstr(prv_json_file("new.json"), "\"i\":2") == NULL);

    // With an error in cart.json they stay: the edit does not go to a file of another name
    SDL_Delay(20);
    prv_save("cart.json", "{\"code\": ");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "files.sfx"), "new.json");

    // Saved from the code tab, it is taken in the same way
    (void)prv_js(editor,
                 "openFile('cart.json'); st.buf = ['{\"code\": \"dist/main.js\"}']; "
                 "st.dirty = true; st.activeTab = 0; 0");
    prv_host_frames(host, 1);
    prv_host_ctrl(host, SDL_SCANCODE_S, false);
    DTR_ASSERT_EQ_STR(prv_js(editor, "files.sfx"), "sfx.json");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[2, 4, 5].map((i) => synth.get(i).notes[0].pitch).join()"),
                      "44,0,0");
    dtr_host_destroy(host);
    prv_remove_project_dir("new.json");
    prv_remove_project_dir("new.hex");
    DTR_PASS();
}

// An asset's file that is open in the code tab has the text the asset's tab saved
static void test_code_follows_assets(void)
{
    static const char *const EDITS[][2] = {
        {"sfx.json", "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); st.sfxDirty = true"},
        {"music.json", "st.musPatterns[3].ch[0] = 2; st.musDirty = true"},
        {"map.json", "map.set(1, 1, 9, 0); st.mapDirty = true"},
        {"sprites.hex", "gfx.sset(3, 3, 7); st.sprDirty = true"},
        {"flags.hex", "gfx.fset(3, 5); st.flagsDirty = true"},
    };
    dtr_console_t *con;

    con = prv_open_tiled(8, 8, 16, 16);
    (void)prv_js(con,
                 "map.create(8, 8, 'one'); "
                 "st.sprDirty = st.flagsDirty = st.sfxDirty = st.musDirty = st.mapDirty = true");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    for (size_t idx = 0; idx < SDL_arraysize(EDITS); ++idx) {
        char code[256];

        snprintf(code,
                 sizeof(code),
                 "openFile('%s'); globalThis.was = st.buf.join('\\n'); 0",
                 EDITS[idx][0]);
        (void)prv_js(con, code);
        snprintf(code, sizeof(code), "%s; 0", EDITS[idx][1]);
        (void)prv_js(con, code);
        prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
        snprintf(code,
                 sizeof(code),
                 "[st.buf.join('\\n') === sys.readFile('%s'), st.buf.join('\\n') === was, st.dirty,"
                 " conflictOpen()].join()",
                 EDITS[idx][0]);
        DTR_ASSERT_EQ_STR(prv_js(con, code), "true,false,false,false");
    }
    dtr_console_destroy(con);
    DTR_PASS();
}

// Start the host on the project as it is written
static dtr_host_t *prv_host_open_written(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t *host;

    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_host_frames(host, 2);
    return host;
}

// Edit a sound's first note, as the SFX tab does
static void prv_edit_sound(dtr_console_t *editor, int slot)
{
    char code[128];

    snprintf(code,
             sizeof(code),
             "synth.set(%d, [{pitch: 44, waveform: 0, volume: 5}], 9); st.sfxDirty = true; 0",
             slot);
    (void)prv_js(editor, code);
}

// Let the edits wait long enough to be saved
static void prv_host_autosave(dtr_host_t *host)
{
    prv_host_frames(host, 1);
    SDL_Delay(600);
    prv_host_frames(host, 1);
}

#define SOUND_OF(slot) "[{\"i\": " slot ", \"n\": [[30, 0, 5, 0]], \"s\": 9}]"
#define CART_SFX(path) "{\"code\": \"dist/main.js\", \"audio\": {\"sfx\": \"" path "\"}}"

// What is not saved is not lost, however cart.json and the files it names change
static void test_cart_json_changes_keep_edits(void)
{
    static char    flags[4097];
    dtr_host_t    *host;
    dtr_console_t *editor;

    // Pixels that float are put down before the sprites' history is forgotten
    SDL_memset(flags, '0', sizeof(flags) - 1);
    prv_write_project(CART_JSON);
    prv_save("flags2.hex", flags);
    host   = prv_host_open_written();
    editor = dtr_host_main(host);
    (void)prv_js(editor,
                 "st.activeTab = config.TAB_SPRITES; "
                 "st.sprSelFloat = {x: 0, y: 0, w: 2, h: 1, pixels: [5, 6]}; 0");
    prv_save("cart.json", "{\"code\": \"dist/main.js\", \"sprites\": {\"flags\": \"flags2.hex\"}}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(
        prv_js(editor,
               "[files.flags, st.sprSelFloat === null, gfx.sget(0, 0), gfx.sget(1, 0)].join()"),
        "flags2.hex,true,5,6");
    dtr_host_destroy(host);

    // The old file changed on disk with cart.json: the edits are put beside it
    prv_write_project(CART_SFX("sfx.json"));
    prv_save("sfx.json", SOUND_OF("0"));
    prv_save("new.json", SOUND_OF("1"));
    host   = prv_host_open_written();
    editor = dtr_host_main(host);
    (void)prv_js(editor, "openFile('sfx.json'); 0");
    prv_edit_sound(editor, 2);
    SDL_Delay(20);
    prv_save("sfx.json", SOUND_OF("7"));
    prv_save("cart.json", CART_SFX("new.json"));
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_file("sfx.json"), SOUND_OF("7"));
    DTR_ASSERT(strstr(prv_json_file(".dithr/asset-unsaved-sfx.json"), "\"i\":2") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[conflictOpen(), files.sfx, st.msg].join('|')"),
                      "false|new.json|Your edits to sfx.json are in "
                      ".dithr/asset-unsaved-sfx.json");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.dirty, st.buf.join('') === sys.readFile('sfx.json')]"),
                      "false,true");
    dtr_host_destroy(host);

    // Neither can be written, as a folder is in the way: the edits stay, with their file
    prv_write_project(CART_SFX("sfx.json"));
    prv_save("new.json", SOUND_OF("1"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/sfx.json"));
    host   = prv_host_open_written();
    editor = dtr_host_main(host);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr/asset-unsaved-sfx.json"));
    prv_edit_sound(editor, 2);
    prv_save("cart.json", CART_SFX("new.json"));
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "[files.sfx, st.sfxDirty, synth.get(2).notes[0].pitch].join()"),
        "sfx.json,true,44");
    dtr_host_destroy(host);

    // A file named for the wrong asset is that of its own again once cart.json is put right
    prv_write_project(CART_JSON);
    prv_save("sfx.json", SOUND_OF("0"));
    prv_save("music.json", "[{\"i\": 0, \"ch\": [0, -1, -1, -1], \"f\": 0}]");
    host   = prv_host_open_written();
    editor = dtr_host_main(host);
    prv_save("cart.json", CART_SFX("music.json"));
    prv_host_watch(host);
    SDL_Delay(20);
    prv_save("cart.json", CART_SFX("sfx.json"));
    prv_host_watch(host);
    (void)prv_js(editor, "st.musPatterns[3].ch[0] = 2; st.musDirty = true; 0");
    prv_host_autosave(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musDirty"), "false");
    DTR_ASSERT(strstr(prv_json_file("music.json"), "\"i\":3") != NULL);
    dtr_host_destroy(host);
    prv_empty_project();
    DTR_PASS();
}

// The code tab has edits to the sounds' text while they are edited on their tab: asked once
static void test_code_under_an_asset_asks_once(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    prv_save("sfx.json", SOUND_OF("0"));
    host   = prv_host_open_written();
    editor = dtr_host_main(host);
    (void)prv_js(editor,
                 "openFile('sfx.json'); st.buf = ['[]']; st.dirty = true; "
                 "st.activeTab = config.TAB_SFX; 0");
    for (int slot = 2; slot < 5; ++slot) {
        prv_edit_sound(editor, slot);
        prv_host_autosave(host);
        DTR_ASSERT_EQ_STR(prv_js(editor, "[conflictOpen(), st.sfxDirty, st.dirty].join()"),
                          "false,false,true");
    }
    // The question comes with the text, and K leaves it to be saved
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    prv_host_tap(host, SDL_SCANCODE_K);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[conflictOpen(), st.dirty, st.buf.join('')].join()"),
                      "false,true,[]");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":4") != NULL);
    // L takes what the tab saved
    (void)prv_js(editor, "st.activeTab = config.TAB_SFX; 0");
    prv_edit_sound(editor, 6);
    prv_host_autosave(host);
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_host_frames(host, 2);
    prv_host_tap(host, SDL_SCANCODE_L);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[conflictOpen(), st.dirty, "
                             "st.buf.join('\\n') === sys.readFile('sfx.json')].join()"),
                      "false,false,true");
    dtr_host_destroy(host);
    prv_empty_project();
    DTR_PASS();
}

// F5 does not take a tab's pop-up away with what is drawn in it
static void test_play_keeps_the_pop_up(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    (void)prv_js(editor, "st.activeTab = config.TAB_SFX; 0");
    prv_host_frames(host, 3);
    prv_host_click(host, "sfxWave:9");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "shownWave()?.number"), "9");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[shownWave()?.number, dev.playing(), st.msg].join()"),
                      "9,false,Close the pop-up first: the game would take its place");
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    prv_host_frames(host, 2);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.playing(), st.activeTab === config.TAB_GAME].join()"),
                      "true,true");
    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_music_through_engine(void)
{
    static const char           MUSIC[] = "[{\"i\": 0, \"ch\": [5, 299, 1.5], \"f\": 7},"
                                          " {\"i\": 1, \"ch\": \"no\"}]";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/music.json", MUSIC, strlen(MUSIC)));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);

    // What the engine could not play is left out of a music.json the editor loads
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(st.musPatterns.slice(0, 2))"),
                      "[{\"ch\":[5,-1,-1,-1],\"flags\":0},{\"ch\":[-1,-1,-1,-1],\"flags\":0}]");
    DTR_ASSERT_EQ_STR(prv_js(editor, "mus.get(0).sfx.join()"), "5,-1,-1,-1");

    // An entry with no number there is would be lost at the next save: the file is left alone
    SDL_Delay(20);
    prv_save("music.json", "[{\"i\": 300, \"ch\": [2, -1, -1, -1]}]");
    prv_save("sfx.json", "[{\"i\": 256, \"n\": [], \"s\": 9}]");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(st.musPatterns[0].ch)"), "[5,-1,-1,-1]");
    (void)prv_js(editor, "st.musDirty = st.sfxDirty = true; 0");
    prv_host_frames(host, 1);
    SDL_Delay(600);
    prv_host_frames(host, 1);
    DTR_ASSERT(strstr(prv_file("music.json"), "300") != NULL);
    DTR_ASSERT(strstr(prv_file("sfx.json"), "256") != NULL);
    (void)prv_js(editor, "st.musDirty = st.sfxDirty = false; 0");

    // A pattern edit reaches the editor's own music player
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"),
                      "true");
    (void)prv_js(editor, "st.musPatterns[0].ch[0] = 1; st.musPatterns[0].flags = 2; 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "mus.get(0).sfx[0] + ',' + mus.get(0).flags"), "1,2");

    // The game starts with it, and later edits reach the game as it plays
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_STR(prv_js(game, "mus.get(0).sfx[0]"), "1");
    (void)prv_js(editor, "st.musPatterns[0].ch[1] = 1; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(game, "mus.get(0).sfx.join()"), "1,1,-1,-1");
    dtr_host_stop_game(host);

    // Space plays the pattern with mus.play; M mutes the channel in the engine
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    (void)prv_js(editor, "st.activeTab = 5; st.musSel = 0; st.musCol = 0; 0");
    prv_host_frames(host, 1);
    if (editor->audio != NULL) {
        prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE, 0);
        prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_SPACE, 0);
        DTR_ASSERT_EQ_STR(prv_js(editor, "mus.current() + ',' + st.musPlaying"), "0,true");
        // Pattern 0 loops onto itself: each pass starts the progress bar again
        (void)prv_js(editor, "st.musPlayStart = sys.time() - 60; 0");
        prv_host_frames(host, 1);
        DTR_ASSERT_EQ_STR(prv_js(editor, "sys.time() - st.musPlayStart < 1"), "true");
    }
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_M, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_M, 0);
    DTR_ASSERT(dtr_synth_music_muted(editor->synth, 0));
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_SPACE, 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "mus.playing() + ',' + st.musPlaying"), "false,false");

    dtr_host_destroy(host);
    DTR_PASS();
}

// Send the mouse wheel through the host: notches away from the user are positive
static void prv_host_wheel(dtr_host_t *host, float notches)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type    = SDL_EVENT_MOUSE_WHEEL;
    evt.wheel.y = notches;
    dtr_host_event(host, &evt);
    prv_host_frames(host, 1);
}

// The console's messages, as source:level:text, joined by '|'
// ------------------------------------------------------------------
// Palette editing
// ------------------------------------------------------------------

static void test_palette_editing(void)
{
    dtr_console_t *con = prv_open();
    int            pal[4];
    int            area[4];
    int            canvas[4];
    char           code[256];
    int            hover_x;
    int            hover_y;

    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprCol = 3, 0");
    prv_frames(con, 1);
    // The project's palette.hex, which cart.json does not name, was read
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.paletteSize()"), "32");

    // The add button adds a copy of the current colour, to edit
    prv_click_button(con, "sprColour:add");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[dev.paletteSize(), st.sprCol, shownColour().index, shownColour().hex].join()"),
        "33,32,32,181818");
    // Letters go to its digits, which are chosen as it opens, not to the tools
    // they are shortcuts for
    prv_type(con, "12fe56");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[dev.palette()[32].toString(16), shownColour(), st.sprTool, st.palDirty]"
               ".join()"),
        "12fe56,,0,true");

    // The edit button: a value that is not six digits is not taken; Escape cancels
    prv_click_button(con, "sprColour:edit");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownColour().hex"), "12fe56");
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownColour().hex"), "12fe5");
    prv_click_button(con, "colour:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownColour().hex"), "12fe5");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), dev.palette()[32].toString(16)].join()"),
                      ",12fe56");

    // A stroke in colour 6 over colour 7, for the undo history
    (void)prv_js(con,
                 "gfx.sset(0, 0, 5), gfx.sset(1, 0, 6), gfx.sset(2, 0, 4), "
                 "st.sprSel = 0, st.sprCol = 6, 0");
    prv_frames(con, 1);
    prv_area(con, "sprCanvas", canvas);
    prv_move(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_INT(
        sscanf(prv_js(con, "st.sprHoverX + ' ' + st.sprHoverY"), "%d %d", &hover_x, &hover_y), 2);
    snprintf(code, sizeof(code), "gfx.sset(%d, %d, 7), 0", hover_x, hover_y);
    (void)prv_js(con, code);
    prv_click(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    snprintf(code, sizeof(code), "gfx.sget(%d, %d)", hover_x, hover_y);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "6");

    // The menu's Delete on colour 5: the colour before it is offered, a press on
    // the pop-up's own swatches or an arrow key picks another, and Enter removes it
    (void)prv_js(con, "st.sprCol = 5; globalThis.six = dev.palette()[6]; 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(shownRemoval())"),
                      "{\"index\":5,\"replacement\":4}");
    prv_area(con, "colourGone:grid", pal);
    prv_click(con, pal[0] + (5 * 24) + 4, pal[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "4");
    prv_click(con, pal[0] + (8 * 24) + 4, pal[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "8");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "9");
    // ... past the one removed, and no further than the palette goes
    for (int idx = 0; idx < 4; ++idx) {
        prv_tap(con, SDL_SCANCODE_LEFT);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "4");
    prv_tap(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "4");
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().replacement"), "16");
    prv_click(con, pal[0] + (9 * 24) + 4, pal[1] + 4);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[shownRemoval(), dev.paletteSize(), dev.palette()[5] === six, "
                             "gfx.sget(0, 0), gfx.sget(1, 0), gfx.sget(2, 0), st.sprCol, "
                             "st.sprDirty, st.palDirty].join()"),
                      ",32,true,8,5,4,8,true,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Deleted color 5");
    // The undo history was renumbered with the sheet
    prv_ctrl(con, SDL_SCANCODE_Z);
    snprintf(code, sizeof(code), "gfx.sget(%d, %d)", hover_x, hover_y);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "6");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "5");

    // The question's two buttons, which lie on the canvas and do not paint on it
    (void)prv_js(con, "st.sprCol = 3; globalThis.before = gfx.sheetData(); 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    prv_frames(con, 1);
    // ... and a press beside the pop-up is nothing's
    prv_click(con, canvas[0] + 2, canvas[1] + 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownRemoval() !== null, dev.paletteSize()].join()"),
                      "true,32");
    prv_click_button(con, "colourGone:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[shownRemoval(), dev.paletteSize(), gfx.sheetData() === before]"
                             ".join()"),
                      ",32,true");
    prv_click_button(con, "sprColour:add");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    prv_frames(con, 1);
    prv_click_button(con, "colourGone:go");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[shownRemoval(), dev.paletteSize(), gfx.sheetData() === before]"
                             ".join()"),
                      ",32,true");

    // Escape cancels a removal; colour 0 cannot be removed
    (void)prv_js(con, "st.sprCol = 3, 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval() !== null"), "true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    (void)prv_js(con, "st.sprCol = 0, 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownRemoval() === null, dev.paletteSize()].join()"),
                      "true,32");
    // ... its line is not one to press; Escape shuts the menu, and the tools keep their keys
    prv_tap(con, SDL_SCANCODE_E);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), st.sprTool].join()"), "true,0");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_E);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), st.sprTool].join()"), "false,1");

    // The palette and the renumbered sheet are saved half a second later
    SDL_Delay(600);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "sys.readFile('palette.hex') === dev.palette().map((c) => "
                             "c.toString(16).padStart(6, '0')).join('\\n') + '\\n'"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.palDirty + ',' + st.sprDirty"), "false,false");
    DTR_ASSERT_EQ_STR(prv_js(con, "sys.readFile('sprites.hex').slice(0, 6)"), "080504");

    prv_close(con);
    DTR_PASS();
}

// THEME, in the settings' WINDOW group, changes every colour of the editor at once, and is
// kept for every project. A theme this version does not know is kept, and Dark is used
static void test_theme_setting(void)
{
    dtr_console_t  *con = prv_open();
    dtr_graphics_t *layer;

    prv_frames(con, 1);
    layer = con->graphics->overlay;
    // The settings file, which a console has no host to keep
    (void)prv_js(con,
                 "globalThis.kept = undefined;"
                 "dev.settings = (text) => text === undefined ? kept : ((kept = text), true); 0");
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.themeSetting()"), "dark");
    // THEME is a drop-down: the built-in three, then the line that opens the themes folder
    prv_click_button(con, "settings:4");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "String(['settings:4:menu:0', 'settings:4:menu:4']"
                             ".map((id) => id in areas))"),
                      "true,true");
    prv_click_button(con, "settings:4:menu:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[settings.themeSetting(), st.settingsRow, st.msg].join()"),
                      "light,4,Theme: Light");
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0xFFFFFFFFu);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "text")], (int64_t)0x1A1D24FFu);
    // A number on one of the project's colours keeps the fixed white or black, in every theme
    (void)prv_js(con, "st.settingsOpen = false; st.activeTab = 2; 0");
    prv_frames(con, 1);
    DTR_ASSERT(prv_count_in(layer, (int[4]){0, 0, 960, 500}, 10) > 0);
    (void)prv_js(con, "st.activeTab = 0; st.settingsOpen = true; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(kept).theme"), "light");
    // Right steps to the next, and the last is as far as it goes
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.themeSetting()"), "high-contrast");
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0x000000FFu);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "on")], (int64_t)0xFFFF00FFu);
    DTR_ASSERT(prv_count_in(layer, (int[4]){0, 0, 960, 500}, prv_role(con, "on")) > 0);

    // Read again as the editor starts
    (void)prv_js(con, "themes.useTheme(themes.DARK); settings.loadUserSettings(); 0");
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "on")], (int64_t)0xFFFF00FFu);
    // One it does not know: Dark, and the name is kept when another setting is saved
    (void)prv_js(con, "kept = '{\"theme\": \"dusk\"}'; settings.loadUserSettings(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.themeSetting()"), "dusk");
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0x0B0D12FFu);
    prv_click_button(con, "settings:0:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "[JSON.parse(kept).theme, config.CODE_FONT].join()"), "dusk,md");
    // ... and it shows as Dark, from which Right goes to Light
    (void)prv_js(con, "st.settingsRow = 4; 0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "settings.themeSetting()"), "light");

    prv_close(con);
    DTR_PASS();
}

static const char *prv_settings_file(void);

// What dev.showThemes asked the system to open, in place of opening it
static char prv_opened_url[1024];

static bool SDLCALL prv_open_url(const char *url)
{
    (void)SDL_strlcpy(prv_opened_url, url, sizeof(prv_opened_url));
    return true;
}

// Write a theme file in the themes folder
static void prv_theme_file(const char *name, const char *text)
{
    char path[1024];

    (void)snprintf(path, sizeof(path), "%s/themes/%s", EDITOR_UI_SETTINGS_DIR, name);
    DTR_ASSERT(SDL_SaveFile(path, text, strlen(text)));
}

// Take the themes folder away, and what it holds
static void prv_no_themes(void)
{
    static const char *const names[] = {"dusk.json", "notes.txt", ".hidden.json", "big.json"};
    char                     path[1024];

    for (size_t idx = 0; idx < sizeof(names) / sizeof(names[0]); ++idx) {
        (void)snprintf(path, sizeof(path), "%s/themes/%s", EDITOR_UI_SETTINGS_DIR, names[idx]);
        (void)SDL_RemovePath(path);
    }
    (void)SDL_RemovePath(EDITOR_UI_SETTINGS_DIR "/themes");
}

/*
 * A theme of your own is a file in the themes folder: THEME lists it, saving
 * it changes the editor at once, and what is wrong with it is said beside
 * THEME. The drop-down's last line opens the folder, making it first.
 */
static void test_theme_files(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char     *dusk = "{\"name\": \"Dusk\", \"colors\": {\"back\": \"#102030\"}}";
    char            big[70000];
    char            link[2048];
    dtr_host_t     *host;
    dtr_console_t  *editor;
    dtr_graphics_t *layer;
    SDL_PathInfo    info;
    int             row[4];

    prv_no_themes();
    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    host->open_url = prv_open_url;
    editor         = dtr_host_main(host);
    layer          = editor->graphics->overlay;
    prv_host_frames(host, 2);

    // No folder yet: no files, and the folder is named
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(dev.themeFiles())"),
                      "{\"path\":\"" EDITOR_UI_SETTINGS_DIR "/themes\",\"files\":[]}");
    DTR_ASSERT_EQ_STR(prv_js(editor, "themeFiles.themesFolder()"),
                      EDITOR_UI_SETTINGS_DIR "/themes");
    // Opening it makes it
    prv_opened_url[0] = '\0';
    prv_ctrl(editor, SDL_SCANCODE_COMMA);
    prv_click_button(editor, "settings:4");
    prv_click_button(editor, "settings:4:menu:4");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "Opened the themes folder");
    DTR_ASSERT(dtr_cart_fs_folder_link(EDITOR_UI_SETTINGS_DIR "/themes", link, sizeof(link)));
    DTR_ASSERT_EQ_STR(prv_opened_url, link);
    DTR_ASSERT(SDL_GetPathInfo(EDITOR_UI_SETTINGS_DIR "/themes", &info));
    DTR_ASSERT(info.type == SDL_PATHTYPE_DIRECTORY);

    // Only <name>.json files are listed, and read; one over 64 KiB is not read
    prv_theme_file("dusk.json", dusk);
    prv_theme_file("notes.txt", "{}");
    prv_theme_file(".hidden.json", "{}");
    SDL_memset(big, ' ', sizeof(big) - 1);
    big[sizeof(big) - 1] = '\0';
    big[0]               = '{';
    big[1]               = '}';
    prv_theme_file("big.json", big);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "dev.themeFiles().files.map((f) => `${f.file}:${f.size}`).sort().join()"),
        "big.json:69999,dusk.json:47");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFiles().files[0].modified > 1.7e12)"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.themeFile('dusk.json')"), dusk);
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('big.json'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('notes.txt'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('../editor.json'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('.hidden.json'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('con.json'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "String(dev.themeFile('COM1.json'))"), "undefined");
    DTR_ASSERT_EQ_STR(prv_js(editor, "try { dev.themeFile(1); 'no' } catch (e) { e.name }"),
                      "TypeError");

    // The editor looks at the folder about once a second, and lists Dusk after a line
    prv_host_frames(host, 62);
    DTR_ASSERT_EQ_STR(prv_js(editor, "themeFiles.ownThemes().map((t) => t.name).join()"),
                      "big,Dusk");
    prv_click_button(editor, "settings:4");
    // The open menu casts a shadow in the theme's colour for it
    DTR_ASSERT(prv_count_in(layer, (int[4]){0, 0, 960, 500}, prv_role(editor, "shadow")) > 0);
    prv_click_button(editor, "settings:4:menu:5");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.themeSetting(), st.msg].join()"),
                      "dusk.json,Theme: Dusk");
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(editor, "back")], (int64_t)0x102030FFu);
    // Its text is readable: nothing is said beside THEME
    prv_frames(editor, 1);
    prv_area(editor, "settings:row:4", row);
    DTR_ASSERT_EQ_INT(prv_count_in(layer, row, prv_role(editor, "warning")), 0);

    // Saved again with text too faint to read: used at once, and said
    prv_theme_file("dusk.json",
                   "{\"name\": \"Dusk\", \"colors\": {\"back\": \"#203040\", \"textDim\": "
                   "\"#555555\"}}");
    prv_host_frames(host, 62);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(editor, "back")], (int64_t)0x203040FFu);
    DTR_ASSERT_EQ_STR(prv_js(editor, "themeFiles.themeProblem('dusk.json')"),
                      "Dusk: textDim on back is 1.8 to 1. 4.5 is asked for.");
    prv_frames(editor, 1);
    DTR_ASSERT(prv_count_in(layer, row, prv_role(editor, "warning")) > 0);

    // The choice is kept as the file's name, and read again as the editor starts
    DTR_ASSERT(strstr(prv_settings_file(), "\"theme\": \"dusk.json\"") != NULL);
    dtr_host_destroy(host);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    layer  = editor->graphics->overlay;
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(editor, "back")], (int64_t)0x203040FFu);

    // A file that is gone is Dark until it is back, and the setting says so
    prv_no_themes();
    prv_host_frames(host, 62);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(editor, "back")], (int64_t)0x0B0D12FFu);
    DTR_ASSERT_EQ_STR(prv_js(editor, "themeFiles.themeProblem(settings.themeSetting())"),
                      "dusk.json is not in the themes folder. Dark is used");

    dtr_host_destroy(host);
    (void)SDL_RemovePath(EDITOR_UI_SETTINGS_DIR "/editor.json");
    DTR_PASS();
}

// The interface layer has a colour for each role of the theme, after its fixed 16, and the
// colour picker's own colours come after them
static void test_theme_colours(void)
{
    dtr_console_t  *con = prv_open();
    dtr_graphics_t *layer;
    int             all[4] = {0, 0, 960, 500};

    prv_frames(con, 1);
    layer = con->graphics->overlay;
    DTR_ASSERT(layer != NULL);
    // Thirty roles, each its own number, from 17 on
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[uikit.ROLES.length, new Set(uikit.ROLES.map((r) => uikit.theme[r])).size,"
               " Math.min(...Object.values(uikit.theme)), themes.FIRST_FREE].join()"),
        "30,30,17,47");
    DTR_ASSERT_EQ_INT(layer->palette_count, 47);
    // Dark is the wireframes' colours, and the editor is drawn in them
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0x0B0D12FFu);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "text")], (int64_t)0xE8E8E8FFu);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "shadow")], (int64_t)0x000000FFu);
    DTR_ASSERT(prv_count_in(layer, all, prv_role(con, "text")) > 0);
    DTR_ASSERT(prv_count_in(layer, all, prv_role(con, "bar")) > 0);
    // None of the fixed colours but black is drawn: a theme changes all the rest
    for (int col = 2; col < 17; col++) {
        DTR_ASSERT_EQ_INT(prv_count_in(layer, all, col), 0);
    }

    // The picker's colours follow the theme's, which stay
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:edit");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_INT(layer->palette_count, 47 + (13 * 13) + 26 + 2);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0x0B0D12FFu);
    // Another theme changes the roles' colours and keeps the picker's
    (void)prv_js(con, "themes.useTheme({ ...themes.DARK, back: 0x102030 }); 0");
    DTR_ASSERT_EQ_INT(layer->palette_count, 47 + (13 * 13) + 26 + 2);
    DTR_ASSERT_EQ_INT((int64_t)layer->colors[prv_role(con, "back")], (int64_t)0x102030FFu);
    DTR_ASSERT_EQ_STR(prv_js(con, "themes.themeInUse().back.toString(16)"), "102030");

    prv_close(con);
    DTR_PASS();
}

// The colour picker: its square, its bar of hues, its sliders and its digits are one colour
static void test_colour_picker(void)
{
    dtr_console_t *con   = prv_open();
    const char    *shown = "shownColour().hex";
    int            area[4];

    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprCol = 4; globalThis.was = dev.palette()[4]; 0");
    prv_frames(con, 1);
    // The pointer is hidden over the canvas, and back for the pop-up
    prv_area(con, "sprCanvas", area);
    prv_move(con, area[0] + (area[2] / 2), area[1] + (area[3] / 2));
    prv_frames(con, 2);
    DTR_ASSERT(!con->mouse->visible);
    prv_click_button(con, "sprColour:edit");
    prv_frames(con, 1);
    DTR_ASSERT(con->mouse->visible);

    // Six digits are the colour at once, and the sliders follow
    prv_type(con, "ff0000");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownColour().rgb.toString(16)"), "ff0000");
    // The square: its lower left corner is black, its upper right one the hue itself
    prv_area(con, "colour:square", area);
    DTR_ASSERT_EQ_INT(area[2], 104);
    prv_click(con, area[0], area[1] + 103);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "000000");
    prv_click(con, area[0], area[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "ffffff");
    // ... and black and white have not lost the hue. A drag stays in the square
    prv_drag(con, area[0] + 50, area[1] + 50, area[0] + 300, area[1] - 60);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "ff0000");
    // The bar: a third of the way down is green
    prv_area(con, "colour:hue", area);
    prv_click(con, area[0] + 4, area[1] + 34);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "0bff00");
    // A slider: its right end is the most. Left and Right then take one step
    prv_area(con, "colour:part2", area);
    prv_click(con, area[0] + area[2] - 1, area[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "0bffff");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "0bfffe");
    // Tab goes from the digits through the sliders, and back round
    prv_tap(con, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "colour:hex");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "colour:part2");
    // HSV: the same sliders are its hue, its strength and its brightness
    prv_click_button(con, "colour:mode:1");
    prv_area(con, "colour:part1", area);
    prv_click(con, area[0], area[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "ffffff");
    prv_area(con, "colour:part2", area);
    prv_click(con, area[0], area[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "000000");

    // Nothing has changed yet; CANCEL leaves it so
    DTR_ASSERT_EQ_STR(prv_js(con, "[dev.palette()[4] === was, st.palDirty].join()"), "true,false");
    prv_click_button(con, "colour:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), dev.palette()[4] === was].join()"), ",true");
    // OK changes it. The sliders show what they showed
    prv_click_button(con, "sprColour:edit");
    prv_type(con, "204060");
    prv_area(con, "colour:part1", area);
    prv_click(con, area[0], area[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "606060");
    prv_click_button(con, "colour:mode:0");
    prv_click_button(con, "colour:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), dev.palette()[4].toString(16)].join()"),
                      ",606060");
    // Enter is OK's with no field that has the keys, and the tab behind took none of it
    prv_click_button(con, "sprColour:edit");
    prv_area(con, "colour:square", area);
    prv_click(con, area[0], area[1]);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), dev.palette()[4].toString(16)].join()"),
                      ",ffffff");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprDirty"), "false");

    // The colour goes from the palette on disk under it: it closes, and so does the other
    prv_click_button(con, "sprColour:edit");
    (void)prv_js(con, "globalThis.all = dev.palette(); dev.setPalette(all.slice(0, 3)); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), tabAsk.tabAskOpen()].join()"), ",false");
    (void)prv_js(con, "dev.setPalette(all); st.sprCol = 4; 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownRemoval().index"), "4");
    (void)prv_js(con, "dev.setPalette(all.slice(0, 3)); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownRemoval(), tabAsk.tabAskOpen()].join()"), ",false");
    (void)prv_js(con, "dev.setPalette(all); 0");

    // A question about a file comes first, with the pointer shown over the canvas;
    // the colour mixed is there after it, and its digits have the keys
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:edit");
    prv_type(con, "123456");
    (void)prv_js(con,
                 "st.sfxDirty = true; globalThis.changes = ['sfx.json'];"
                 "dev.fileChanges = () => changes.splice(0); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), shownColour().hex].join()"), "true,123456");
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), shownColour().hex, uikit.focus()].join()"),
                      "false,123456,colour:hex");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_area(con, "sprCanvas", area);
    prv_move(con, area[0] + (area[2] / 2), area[1] + (area[3] / 2));
    prv_frames(con, 2);
    DTR_ASSERT(!con->mouse->visible);
    (void)prv_js(con, "st.sfxDirty = true; changes.push('sfx.json'); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "true");
    DTR_ASSERT(con->mouse->visible);
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 2);
    DTR_ASSERT(!con->mouse->visible);

    // Another tab drops it
    prv_click_button(con, "sprColour:edit");
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownColour(), tabAsk.tabAskOpen()].join()"), ",false");
    prv_close(con);
    DTR_PASS();
}

// Press and release a key through the host
static void prv_host_tap(dtr_host_t *host, SDL_Scancode code)
{
    prv_host_send(host, SDL_EVENT_KEY_DOWN, code, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, code, 0);
}

// Write sheet.png again as it is, as another program saving it would
static void prv_touch_sheet(dtr_host_t *host)
{
    char   path[1024];
    void  *data;
    size_t len;

    snprintf(path, sizeof(path), "%s/sheet.png", EDITOR_UI_CART_DIR);
    data = SDL_LoadFile(path, &len);
    DTR_ASSERT_NOT_NULL(data);
    SDL_Delay(20);
    DTR_ASSERT(SDL_SaveFile(path, data, len));
    SDL_free(data);
    prv_host_watch(host);
}

static void test_png_sheet_new_colors(void)
{
    static const char *const    JSON = "{ \"code\": \"dist/main.js\", \"display\": { \"palette\": "
                                       "\"palette.hex\" }, \"sprites\": { \"sheet\": "
                                       "\"sheet.png\" } }\n";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;

    prv_write_project(JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    dtr_host_set_focus(host, DTR_HOST_MAIN);

    // A sheet.png with two colours the palette does not have: 0x123456 and 0xabcdef
    (void)prv_js(editor,
                 "dev.setPalette([...dev.palette(), 0x123456, 0xabcdef]); "
                 "gfx.sset(0, 0, 32); gfx.sset(1, 0, 33); gfx.sset(2, 0, 5); "
                 "gfx.exportPNG('sheet.png'); "
                 "dev.loadPalette(sys.readFile('palette.hex')); 0");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.paletteSize()"), "32");

    // Loaded again, it asks about them; N keeps the nearest colours
    prv_touch_sheet(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen() + ',' + dev.sheetNewColors()"),
                      "true,1193046,11259375");
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sget(2, 0) + ',' + (gfx.sget(0, 0) < 32)"), "5,true");
    // ... not Enter or Esc, which may be meant for the code
    prv_host_tap(host, SDL_SCANCODE_RETURN);
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen()"), "true");
    prv_host_tap(host, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen() + ',' + dev.paletteSize()"), "false,32");

    // A palette.hex changed on disk is loaded, and the PNG sheet again in its colours
    {
        char text[34 * 7 + 1];
        int  len;

        len = 0;
        for (int idx = 0; idx < 32; ++idx) {
            len += snprintf(text + len, sizeof(text) - (size_t)len, "%06x\n", idx * 0x080808);
        }
        (void)snprintf(text + len, sizeof(text) - (size_t)len, "123456\n");
        SDL_Delay(20);
        prv_save("palette.hex", text);
        prv_host_watch(host);
    }
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.paletteSize() + ',' + gfx.sget(0, 0)"), "33,32");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.palDirty + ',' + newColorsOpen()"), "false,false");

    // A question about colours the palette has gained since closes by itself
    prv_touch_sheet(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen()"), "true");
    (void)prv_js(editor, "dev.setPalette([...dev.palette(), 0xabcdef]); 0");
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen()"), "false");
    (void)prv_js(editor, "dev.setPalette(dev.palette().slice(0, 33)); 0");

    // A adds the colours left, and they are used; the game gets the palette
    prv_touch_sheet(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "newColorsOpen() + ',' + dev.sheetNewColors()"),
                      "true,11259375");
    prv_host_tap(host, SDL_SCANCODE_A);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[newColorsOpen(), dev.paletteSize(), gfx.sget(0, 0), "
                             "gfx.sget(1, 0), st.palDirty].join()"),
                      "false,34,32,33,true");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_INT(game->graphics->palette_count, 34);
    DTR_ASSERT_EQ_INT((int32_t)game->graphics->colors[33], (int32_t)0xABCDEFFFu);

    dtr_host_destroy(host);
    prv_remove_project_dir("sheet.png");
    DTR_PASS();
}

// Write a font file of boxes, as another program would
static void prv_save_font(const char *rel, const char *name, int height)
{
    char json[160];

    SDL_Delay(20);
    snprintf(
        json, sizeof(json), "{\"name\": \"%s\", \"height\": %d, \"letters\": {}}\n", name, height);
    prv_save(rel, json);
}

// A font's file that changes is taken in, and the game that plays has the new font
static void test_fonts_reload(void)
{
    static const char     CART[]  = "{\n  \"code\": \"dist/main.js\",\n"
                                    "  \"fonts\": [\"fonts/talk.json\"]\n}\n";
    static const char     BOTH[]  = "{\n  \"code\": \"dist/main.js\",\n"
                                    "  \"fonts\": [\"fonts/talk.json\", \"big.json\"]\n}\n";
    dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    char           path[1024];
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;

    prv_write_project(CART);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    prv_save("dist/main.js", "gfx.font('talk');\n");
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/fonts"));
    prv_save_font("fonts/talk.json", "talk", 9);
    snprintf(path, sizeof(path), "%s/cart.json", EDITOR_UI_CART_DIR);
    host = dtr_host_create(path, &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_host_frames(host, 3);
    editor = dtr_host_main(host);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    prv_host_frames(host, 2);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "9");

    // Saved by another program
    prv_save_font("fonts/talk.json", "talk", 12);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "Loaded fonts/talk.json: it changed on disk");
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "12");

    // One that cannot be loaded is said, and the game keeps what it has
    prv_save_font("fonts/talk.json", "talk", 99);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"),
                      "Could not load fonts/talk.json: the editor will not save over it");
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "12");
    // ... also when the code tab has the file open
    (void)prv_js(editor, "openFile('fonts/talk.json'); 0");
    prv_save_font("fonts/talk.json", "talk", 77);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.buf.join('').includes('77'), st.msg].join()"),
                      "true,Could not load fonts/talk.json: the editor will not save over it");
    // ... nor does it lose them to a cart.json with an error in it
    SDL_Delay(20);
    prv_save("cart.json", "{");
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "12");

    // ... or that is gone for a moment, as while another program writes it
    prv_remove_project_dir("cart.json");
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "12");

    // A font that cart.json lists now
    prv_save_font("fonts/talk.json", "talk", 10);
    prv_save_font("big.json", "big", 30);
    prv_save("cart.json", BOTH);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "10");
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.font('big'), gfx.textHeight('A')"), "30");

    // One that is missing does not hold back the others
    prv_remove_project_dir("big.json");
    prv_save_font("fonts/talk.json", "talk", 13);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.font('talk'), gfx.textHeight('A')"), "13");
    // ... and it is made in the FONT tab, not in the FILES pane
    DTR_ASSERT_EQ_STR(prv_js(editor, "(fileOps.askNewFile(''), fileOps.renameTo('big.json'))"),
                      "big.json is a font: its tab makes it");
    (void)prv_js(editor, "fileOps.cancelFileOp(); 0");
    prv_save_font("big.json", "big", 30);
    prv_host_watch(host);
    prv_host_frames(host, 1);

    // Saved in the editor's own code tab
    (void)prv_js(editor,
                 "fileio.writeText('fonts/talk.json', "
                 "JSON.stringify({name: 'talk', height: 11, letters: {}})); 0");
    (void)prv_js(editor, "codeSaved('fonts/talk.json'); 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.font('talk'), gfx.textHeight('A')"), "11");

    // Renamed in the FILES pane, it is still that font, and its file is still watched
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "(fileOps.askRename('fonts/talk.json', false), "
                             "fileOps.renameTo('say.txt'))"),
                      "The name of a font ends in .json");
    DTR_ASSERT_EQ_STR(prv_js(editor, "fileOps.renameTo('say.json')"), "");
    DTR_ASSERT(strstr(prv_file("cart.json"), "[\"fonts/say.json\", \"big.json\"]") != NULL);
    prv_save_font("fonts/say.json", "talk", 14);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "14");

    // Gone, it is a problem at its line of cart.json, and the game still plays with it
    prv_remove_project_dir("fonts/say.json");
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "fonts/say.json was removed");
    DTR_ASSERT_EQ_STR(prv_js(editor, "problems.problems().map(p => p.text).join()"),
                      "A font, fonts/say.json, is not there: the game does not have that font");
    DTR_ASSERT_EQ_STR(prv_js(game, "gfx.textHeight('A')"), "14");

    // Deleted in the FILES pane, the next game does not have it either
    prv_save_font("big.json", "big", 21);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.font('big'), gfx.font(), 1"), "1");
    prv_host_click(host, "tab:0");
    prv_host_frames(host, 2);
    (void)prv_js(editor, "fileOps.askDelete('big.json', false); 0");
    prv_host_frames(host, 2);
    prv_host_click(host, "fileDelete:1");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "fileio.fileExists('big.json')"), "false");
    DTR_ASSERT_EQ_INT(editor->graphics->font_count, 0);

    dtr_host_destroy(host);
    prv_remove_project_dir("dist/main.js");
    prv_remove_project_dir("big.json");
    prv_remove_project_dir("fonts");
    DTR_PASS();
}

// Resize the window, then hand the host the events that brings
static void prv_resize_window(dtr_host_t *host, int width, int height)
{
    SDL_Event evt;

    DTR_ASSERT(SDL_SetWindowSize(host->window, width, height));
    (void)SDL_SyncWindow(host->window);
    SDL_PumpEvents();
    while (SDL_PollEvent(&evt)) {
        dtr_host_event(host, &evt);
    }
    prv_host_frames(host, 1);
}

static void test_dividers(void)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con     = prv_open();

    // The host makes .dithr, where the settings go; there is no host here
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));

    // The tabs have the whole window: the right column and its dividers are
    // gone, and where an older editor left them is not kept
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/.dithr/editor.json",
                            "{\"tab\":1,\"sideW\":560,\"gameH\":432,\"stripH\":73}",
                            SDL_strlen("{\"tab\":1,\"sideW\":560,\"gameH\":432,\"stripH\":73}")));
    prv_close(con);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.activeTab, areas.dividerSide, areas.dividerGame, st.sideW].join()"),
        "2,,,");
    DTR_ASSERT_EQ_STR(prv_js(con, "areas.sprPal.x < 16 && areas['sprFlag:3'].x > sys.width() - 80"),
                      "true");

    // The sheet is in a pane at the right, in the sprite tab and in the map tab: the strip
    // along the foot of the map tab has gone, with its divider
    prv_give_map(con);
    (void)prv_js(con, "st.activeTab = 3; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[areas.dividerStrip, st.stripH, areas.mapTiles.x === areas.sprGrid.x].join()"),
        ",,true");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "sideW") == NULL);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "stripH") == NULL);
    prv_close(con);
    DTR_PASS();
}

static void test_screen_follows_window(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t                     *host;
    dtr_console_t                  *editor;
    SDL_ScaleMode                   filter;
    SDL_RendererLogicalPresentation fill;
    SDL_FRect                       shown;
    float                           zoom;
    float                           corner;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    (void)prv_js(editor, "globalThis.resizes = 0; evt.on('sys:resize', () => resizes++); 0");
    // The dummy display fits 960x500 at 1x
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "960,500,1");
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[DTR_HOST_MAIN].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_NEAREST);

    // A larger window with no room for 2x: the smallest screen, scaled by the
    // fraction that fills the window, its pixel edges smoothed
    prv_resize_window(host, 1250, 625);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale(), resizes].join()"),
                      "1000,500,1.25,1");
    DTR_ASSERT_EQ_INT((int)editor->graphics->width, 1000);
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, NULL, NULL, &fill));
    DTR_ASSERT_EQ_INT((int)fill, (int)SDL_LOGICAL_PRESENTATION_LETTERBOX);
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[DTR_HOST_MAIN].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_PIXELART);
    prv_resize_window(host, 1366, 705);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "[sys.width(), sys.height(), settings.scaleText(dev.uiScale())].join()"),
        "968,500,1.41x");
    // One pixel short of 2x is not 2x: it is not shown as 2x, nor offered
    prv_resize_window(host, 1279, 1370);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[sys.width(), sys.height(), settings.scaleText(dev.uiScale()),"
                             " settings.scalesUpTo(settings.largestFit()).join(' ')].join()"),
                      "640,685,1.998x,1 1.25 1.5 1.75");
    // Too narrow alone, the screen is narrower at 2x, down to 640; then its pixels shrink
    prv_resize_window(host, 1919, 1000);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[sys.width(), sys.height(), dev.uiScale(),"
                             " settings.scalesUpTo(settings.largestFit()).join(' ')].join()"),
                      "959,500,2,1 1.25 1.5 1.75 2");
    prv_resize_window(host, 1280, 1370);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "640,685,2");
    prv_resize_window(host, 960, 1010);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "640,673,1.5");
    (void)prv_js(editor, "resizes = 0");
    prv_resize_window(host, 1250, 625);

    // At a scale chosen, a larger window gives the editor more pixels
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale(1)"), "1.25");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "1250,625,1");
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, NULL, NULL, &fill));
    DTR_ASSERT_EQ_INT((int)fill, (int)SDL_LOGICAL_PRESENTATION_INTEGER_SCALE);
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[DTR_HOST_MAIN].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_NEAREST);

    // A scale the window cannot fit at 640x480 gives way to the fraction that fits
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale(2)"), "1");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "1000,500,1.25");
    // With room for it: fewer, larger editor pixels
    (void)prv_js(editor, "resizes = 0");
    prv_resize_window(host, 2000, 1100);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale(), resizes].join()"),
                      "1000,550,2,1");
    // The game's room follows: its tab is 1000 by 490 editor pixels below the
    // bars, 2000 by 980 of the window's, where a 320 by 180 game fits five times
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 3);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "6");
    DTR_ASSERT_NEAR(host->programs[host->game].view.zoom, 5.0f, 0.001f);

    // Automatic again: whole editor pixels while 2x fits
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale(0)"), "2");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), dev.uiScale()].join()"), "1000,2");

    // A quarter step below 2 can be chosen. The game keeps whole window pixels
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale(1.5)"), "2");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "1333,733,1.5");
    zoom = host->programs[host->game].view.zoom;
    DTR_ASSERT(zoom >= 1.0f);
    DTR_ASSERT_NEAR(zoom, SDL_floorf(zoom), 0.001f);
    DTR_ASSERT(SDL_GetRenderLogicalPresentationRect(host->renderer, &shown));
    corner = shown.x + host->programs[host->game].view.rect.x * shown.w / (float)editor->fb_width;
    DTR_ASSERT_NEAR(corner, SDL_roundf(corner), 0.01f);
    corner = shown.y + host->programs[host->game].view.rect.y * shown.h / (float)editor->fb_height;
    DTR_ASSERT_NEAR(corner, SDL_roundf(corner), 0.01f);

    // Any other scale is refused
    DTR_ASSERT_EQ_STR(
        prv_js(
            editor,
            "[9, 1.1, 2.5, 0.5, -1, NaN, Infinity]"
            ".map((bad) => { try { dev.uiScale(bad); return 'no' } catch (e) { return e.name } })"
            ".join()"),
        "RangeError,RangeError,RangeError,RangeError,RangeError,RangeError,RangeError");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale(0)"), "1.5");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), dev.uiScale()].join()"), "1000,2");

    // Moved to another display: its minimum size and automatic scale again
    {
        SDL_Event evt;
        int       min_w;
        int       min_h;

        DTR_ASSERT(SDL_SetWindowMinimumSize(host->window, 100, 100));
        host->ui_scale_auto = 3.0f;
        SDL_memset(&evt, 0, sizeof(evt));
        evt.type = SDL_EVENT_WINDOW_DISPLAY_CHANGED;
        dtr_host_event(host, &evt);
        prv_host_frames(host, 1);
        DTR_ASSERT(SDL_GetWindowMinimumSize(host->window, &min_w, &min_h));
        DTR_ASSERT_EQ_INT(min_w, 640);
        DTR_ASSERT_EQ_INT(min_h, 480);
        DTR_ASSERT_NEAR(host->ui_scale_auto, 1.0f, 0.0001f);
        DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), dev.uiScale()].join()"), "1000,2");
    }

    dtr_host_destroy(host);
    DTR_PASS();
}

// Whether a place in the editor's screen is a whole number of panel pixels from the display's edge
static bool prv_on_panel_pixel(float win_px, float at, float place, const dtr_host_t *host)
{
    float panel_px;

    panel_px = (win_px + (at + place) * host->panel_zoom) * host->panel_ratio;
    return SDL_fabsf(panel_px - SDL_roundf(panel_px)) < 0.01f;
}

// A display whose panel has fewer pixels than the system draws, as a Mac's at "More Space"
static void test_editor_on_shrunk_display(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    SDL_RendererLogicalPresentation fill;
    SDL_ScaleMode                   filter;
    dtr_host_t                     *host;
    dtr_console_t                  *editor;
    const dtr_host_view_t          *view;
    SDL_Event                       evt;
    float                           was_x;
    float                           scale_x;

    prv_write_project("{ \"title\": \"Shrunk\", \"code\": \"dist/main.js\" }\n");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    // No test display shrinks its picture
    DTR_ASSERT_NEAR(host->panel_ratio, 1.0f, 0.0f);
    DTR_ASSERT_NEAR(host->panel_zoom, 0.0f, 0.0f);

    // 3600 by 2100 window pixels shown on 3024 by 1764 of the panel's: the largest whole
    // scale is 3 panel pixels, 3.57 of the window's, with their edges smoothed
    DTR_ASSERT(SDL_SetWindowPosition(host->window, 101, 53));
    host->panel_ratio = 0.84f;
    prv_resize_window(host, 3600, 2100);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "1008,588,3");
    DTR_ASSERT_NEAR(host->panel_zoom, 3.0f / 0.84f, 0.0001f);
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, NULL, NULL, &fill));
    DTR_ASSERT_EQ_INT((int)fill, (int)SDL_LOGICAL_PRESENTATION_DISABLED);
    DTR_ASSERT(SDL_GetRenderScale(host->renderer, &scale_x, NULL));
    DTR_ASSERT_NEAR(scale_x, 3.0f / 0.84f, 0.0001f);
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[DTR_HOST_MAIN].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_PIXELART);
    DTR_ASSERT(prv_on_panel_pixel(101.0f, host->panel_at.x, 0.0f, host));
    DTR_ASSERT(prv_on_panel_pixel(53.0f, host->panel_at.y, 0.0f, host));

    // The pointer is where the picture is
    SDL_memset(&evt, 0, sizeof(evt));
    evt.type            = SDL_EVENT_MOUSE_MOTION;
    evt.motion.windowID = SDL_GetWindowID(host->window);
    evt.motion.x        = (host->panel_at.x + 300.5f) * host->panel_zoom;
    evt.motion.y        = (host->panel_at.y + 200.5f) * host->panel_zoom;
    dtr_host_event(host, &evt);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[Math.floor(mouse.x()), Math.floor(mouse.y())].join()"),
                      "300,200");

    // Moved, the screen stays on whole panel pixels
    was_x = host->panel_at.x;
    DTR_ASSERT(SDL_SetWindowPosition(host->window, 104, 53));
    SDL_memset(&evt, 0, sizeof(evt));
    evt.type = SDL_EVENT_WINDOW_MOVED;
    dtr_host_event(host, &evt);
    prv_host_frames(host, 1);
    DTR_ASSERT(SDL_fabsf(host->panel_at.x - was_x) > 0.01f);
    DTR_ASSERT(prv_on_panel_pixel(104.0f, host->panel_at.x, 0.0f, host));

    // The game has whole panel pixels too
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 3);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    view = &host->programs[host->game].view;
    DTR_ASSERT(view->zoom >= 1.0f);
    DTR_ASSERT_NEAR(view->zoom, SDL_floorf(view->zoom), 0.001f);
    DTR_ASSERT_NEAR(view->rect.w * 3.0f, view->zoom * 320.0f, 0.01f);
    DTR_ASSERT(prv_on_panel_pixel(104.0f, host->panel_at.x, view->rect.x, host));
    DTR_ASSERT(prv_on_panel_pixel(53.0f, host->panel_at.y, view->rect.y, host));
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[host->game].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_PIXELART);

    // The display set to its panel's own size: whole window pixels again
    SDL_memset(&evt, 0, sizeof(evt));
    evt.type = SDL_EVENT_DISPLAY_CURRENT_MODE_CHANGED;
    dtr_host_event(host, &evt);
    prv_host_frames(host, 1);
    DTR_ASSERT_NEAR(host->panel_zoom, 0.0f, 0.0f);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), dev.uiScale()].join()"), "1200,3");
    DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, NULL, NULL, &fill));
    DTR_ASSERT_EQ_INT((int)fill, (int)SDL_LOGICAL_PRESENTATION_INTEGER_SCALE);
    DTR_ASSERT(SDL_GetRenderScale(host->renderer, &scale_x, NULL));
    DTR_ASSERT_NEAR(scale_x, 1.0f, 0.0f);
    DTR_ASSERT(SDL_GetTextureScaleMode(host->programs[host->game].texture, &filter));
    DTR_ASSERT_EQ_INT((int)filter, (int)SDL_SCALEMODE_NEAREST);

    dtr_host_destroy(host);
    DTR_PASS();
}

// Tap a key through the host with Ctrl, and Shift if shift
static void prv_host_ctrl(dtr_host_t *host, SDL_Scancode code, bool shift)
{
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LCTRL, 0);
    if (shift) {
        prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LSHIFT, 0);
    }
    prv_host_tap(host, code);
    if (shift) {
        prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LSHIFT, 0);
    }
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LCTRL, 0);
}

// The editor's personal settings file's text (editor.json), or "" if there is none
static const char *prv_settings_file(void)
{
    static char text[1024];
    char       *data;
    size_t      len;

    data = (char *)SDL_LoadFile(EDITOR_UI_SETTINGS_DIR "/editor.json", &len);
    if (data == NULL) {
        return "";
    }
    SDL_strlcpy(text, data, sizeof(text));
    SDL_free(data);
    return text;
}

static void test_editor_settings(void)
{
    static const char           SHARED[] = "{\n"
                                           "  \"title\": \"Score keeper\",\n"
                                           "  \"code\": \"dist/main.js\",\n"
                                           "  \"editor\": { \"indent\": 4 }\n"
                                           "}\n";
    static const char           KEPT[] = "{ \"codeFont\": \"lg\", \"uiScale\": 3, \"later\": [1] }";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    // The indent comes from the editor section of cart.json
    prv_write_project(SHARED);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.indentSetting()"), "4");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.cx = 0; st.cy = 2; 0"), "0");
    prv_host_tap(host, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(st.buf[2])"), "\"    \"");

    // ... and follows it when cart.json changes on disk; a number out of range is 2
    SDL_Delay(20);
    prv_save("cart.json", "{\"code\": \"dist/main.js\", \"editor\": {\"indent\": 3}}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.indentSetting()"), "3");
    SDL_Delay(20);
    prv_save("cart.json", "{\"code\": \"dist/main.js\", \"editor\": {\"indent\": 9}}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.indentSetting()"), "2");
    // ... and when the editor itself saves cart.json, which the host does not report
    (void)prv_js(editor,
                 "st.fname = 'cart.json';"
                 "st.dirty = true;"
                 "st.buf = ['{\"code\": \"dist/main.js\", \"editor\": {\"indent\": 4}}']; 0");
    prv_host_ctrl(host, SDL_SCANCODE_S, false);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.indentSetting(), st.msg].join()"),
                      "4,Saved cart.json");

    // The settings page shows where the file is
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.settingsPath()"), EDITOR_UI_SETTINGS_DIR "/editor.json");

    // No settings file yet: nothing is written until a setting changes
    DTR_ASSERT_EQ_STR(prv_settings_file(), "");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, false);
    DTR_ASSERT_EQ_STR(prv_js(editor, "config.CODE_FONT"), "md");
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(JSON.parse(dev.settings()))"),
                      "{\"codeFont\":\"md\",\"uiScale\":0}");

    // Ctrl+Shift+= steps the UI scale up from the automatic one, as far as
    // the window can show: in a 960x500 window, 1x is the largest
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale()"), "1");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "0,UI scale: 1x is the largest that fits");
    // A 1700x885 window is filled at a fraction, 1.77x: no larger scale fits
    prv_resize_window(host, 1700, 885);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height()].join()"), "960,500");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "0,UI scale: 1.77x is the largest that fits");
    // A step down from it is the quarter step below, and is kept
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "1.75,UI scale: 1.75x");
    DTR_ASSERT(strstr(prv_settings_file(), "\"uiScale\": 1.75") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "971,505,1.75");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "1.75,UI scale: 1.75x is the largest that fits");
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.uiScaleSetting()"), "1.5");
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.uiScaleSetting()"), "1.25");
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, true);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), dev.uiScale()].join()"), "1,1");
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "settings.uiScaleSetting()"), "1");
    // From a whole scale a step up is the next whole one, when the window has room
    prv_resize_window(host, 2000, 1100);
    (void)prv_js(editor, "settings.setUiScale(1.75), 0");
    prv_host_frames(host, 1);
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "2,UI scale: 2x");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "2,UI scale: 2x is the largest that fits");
    // A scale that does not divide the window still steps up to the largest:
    // 3900x2100 at 3x is a 1300x700 screen, and 4x fits
    prv_resize_window(host, 3900, 2100);
    (void)prv_js(editor, "settings.setUiScale(3), 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[sys.width(), sys.height(), dev.uiScale()].join()"),
                      "1300,700,3");
    prv_host_ctrl(host, SDL_SCANCODE_EQUALS, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[settings.uiScaleSetting(), st.msg].join()"),
                      "4,UI scale: 4x");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.uiScale()"), "4");
    // Ctrl+Shift+0 is automatic again
    prv_host_ctrl(host, SDL_SCANCODE_0, true);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "[settings.uiScaleSetting(), config.CODE_FONT, st.msg].join()"),
        "0,md,UI scale: automatic");
    DTR_ASSERT(strstr(prv_settings_file(), "\"uiScale\": 0") != NULL);
    dtr_host_destroy(host);

    // The settings are the same in every project; keys this version does not
    // know are kept when it writes the file
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_SETTINGS_DIR "/editor.json", KEPT, strlen(KEPT)));
    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_SETTINGS_DIR "/editor.json", KEPT, strlen(KEPT)));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(editor,
               "[config.CODE_FONT, settings.uiScaleSetting(), settings.indentSetting()].join()"),
        "lg,3,2");
    prv_host_ctrl(host, SDL_SCANCODE_MINUS, false);
    DTR_ASSERT_EQ_STR(prv_js(editor, "JSON.stringify(JSON.parse(dev.settings()))"),
                      "{\"codeFont\":\"md\",\"uiScale\":3,\"later\":[1]}");
    dtr_host_destroy(host);

    // A file that cannot be read gives the defaults
    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_SETTINGS_DIR "/editor.json", "{ oops", 6));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[config.CODE_FONT, settings.uiScaleSetting()].join()"),
                      "sm,0");
    dtr_host_destroy(host);
    DTR_PASS();
}

// A click through the host on an area the editor drew, by id
// Click an area of the editor's, through the host, while the game may have thrown
static void prv_host_click_past_error(dtr_host_t *host, const char *area)
{
    static const SDL_EventType steps[] = {
        SDL_EVENT_MOUSE_MOTION, SDL_EVENT_MOUSE_BUTTON_DOWN, SDL_EVENT_MOUSE_BUTTON_UP};
    SDL_Event evt;
    int       rect[4];

    prv_area(dtr_host_main(host), area, rect);
    for (size_t idx = 0; idx < sizeof(steps) / sizeof(steps[0]); ++idx) {
        SDL_memset(&evt, 0, sizeof(evt));
        evt.type = steps[idx];
        if (steps[idx] == SDL_EVENT_MOUSE_MOTION) {
            evt.motion.x = (float)(rect[0] + 2);
            evt.motion.y = (float)(rect[1] + 2);
        } else {
            evt.button.button = SDL_BUTTON_LEFT;
            evt.button.clicks = 1;
            evt.button.x      = (float)(rect[0] + 2);
            evt.button.y      = (float)(rect[1] + 2);
        }
        dtr_host_event(host, &evt);
        prv_host_run(host, 1, true);
    }
}

/*
 * What the GAME tab shows: a line and RUN while nothing plays; why an F5
 * played nothing when the build has errors; and the error of a game whose
 * code threw, with RESTART.
 */
static void test_game_states(void)
{
    static const char           game_js[] = "let frames = 0;\n"
                                            "export function _update() {\n"
                                            "    frames++;\n"
                                            "    if (frames > 30) throw new Error('boom');\n"
                                            "}\n";
    const dtr_console_options_t options   = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char    *started = "consoleEntries().filter(e => e.text === 'The game started').length";
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/dist/main.js", game_js, sizeof(game_js) - 1));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    // Nothing plays: the tab says so. RESTART is for a game that plays
    (void)prv_js(editor, "st.activeTab = 6; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[game.gameState(), dev.gameStats()].join()"), "stopped,");
    prv_host_click(host, "gameRestart");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.playing()"), "false");

    // A build with errors: F5 does not play the code of the build before it,
    // and the GAME tab says why
    (void)prv_js(editor,
                 "st.activeTab = 0; consoleEntries().push("
                 "{source: 'build', level: 'error', text: 'Expected ;', file: 'src/main.ts',"
                 " line: 4, col: 3},"
                 "{source: 'build', level: 'error', text: 'Unexpected }'}); 0");
    prv_host_frames(host, 2);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.playing(), game.gameState(), st.activeTab].join()"),
                      "false,notStarted,6");
    // Its button opens the panel on the problems
    prv_host_click(host, "gameStateButton");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage].join()"), "true,0");
    prv_host_frames(host, 1);
    // ... and the first error's place is a link to it
    prv_host_click(host, "gameErrorLink");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/main.ts,3,2");
    // Once the build is whole there is nothing left to say
    (void)prv_js(editor, "st.activeTab = 6; consoleEntries().length = 0; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "stopped");

    // RUN in the middle of the tab plays, as the top bar's does
    prv_host_click(host, "gameStateButton");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[game.gameState(), dev.gameStats().error].join()"),
                      "playing,");
    // Its frames a second are the game's own count of them: none in its first second
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.gameStats().fps"), "0");
    dtr_host_game(host)->fps_run = 30.0f;
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.gameStats().fps"), "30");
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "1");

    // Its code throws: the tab shows the error in place of the game, which
    // no longer has the keyboard
    prv_host_run(host, 40, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "threw");
    DTR_ASSERT(strstr(prv_js(editor, "dev.gameStats().error.split('\\n')[0]"), "boom") != NULL);
    DTR_ASSERT_EQ_INT((int)host->programs[host->game].view.rect.w, 0);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    // The place its stack names first is a link: the game's code is its bundle
    prv_host_click_past_error(host, "gameErrorLink");
    prv_host_run(host, 1, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,dist/main.js,3,31");
    prv_host_click_past_error(host, "tab:6");
    prv_host_run(host, 1, true);
    // SHOW CONSOLE opens the panel there, where the whole error is; it is then of no more use
    (void)prv_js(editor, "st.panelOpen = false; st.panelPage = 0; 0");
    prv_host_run(host, 1, true);
    prv_host_click_past_error(host, "gameShowConsole");
    prv_host_run(host, 1, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage, game.gameState()].join()"),
                      "true,1,threw");
    (void)prv_js(editor, "st.panelOpen = false; 0");
    prv_host_run(host, 1, true);
    // RESTART plays it from the start
    prv_host_click_past_error(host, "gameStateButton");
    prv_host_run(host, 3, true);
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "2");
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "playing");
    // ... and so does the bar's, while a game plays
    prv_host_click(host, "tab:6");
    prv_host_click(host, "gameRestart");
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "3");

    // Stopped by hand, it is only stopped
    prv_host_click(host, "tab:6");
    prv_host_click(host, "top:run");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.playing(), game.gameState()].join()"), "false,stopped");

    dtr_host_destroy(host);
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/dist/main.js");
    DTR_PASS();
}

// Change the first line of the code file shown, as typing does, without saving it
static void prv_edit_code(dtr_console_t *editor, const char *line)
{
    char code[256];

    SDL_snprintf(code, sizeof(code), "st.buf[0] = '%s'; st.dirty = true; 0", line);
    (void)prv_js(editor, code);
}

// A build of dithrkit dev's ends: its first message clears the one before
static void prv_build_ends(dtr_host_t *host)
{
    dtr_dev_msg_t msg;

    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_BUILD, DTR_DEV_INFO, "");
    msg.clear = true;
    dtr_host_message(host, &msg);
}

/*
 * F5 saves the code too, and plays once dithrkit dev has built it: not the
 * code from before. Where nothing builds, or the file is in no build, it does
 * not wait, or not for long.
 */
static void test_play_saves_the_code(void)
{
    static const char           game_js[] = "export function _update() {}\n";
    const dtr_console_options_t options   = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char    *started = "consoleEntries().filter(e => e.text === 'The game started').length";
    const char    *state   = "[game.gameState(), dev.playing(), st.activeTab, st.dirty].join()";
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_dev_msg_t  msg;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/dist/main.js", game_js, sizeof(game_js) - 1));
    prv_save("src/types.d.ts", "declare const one: number;\n");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);
    (void)prv_js(editor, "st.activeTab = 0; openFile('src/main.ts'); 0");
    prv_host_frames(host, 2);

    // Nothing has built here: the code is saved, and the game plays at once
    prv_edit_code(editor, "// one");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,true,6,false");
    DTR_ASSERT(strncmp(prv_file("src/main.ts"), "// one\n", 7) == 0);
    (void)prv_js(editor, "game.stop(); 0");
    prv_host_frames(host, 2);

    // With dithrkit dev it waits for the build, and the tab says so
    prv_build_ends(host);
    prv_host_frames(host, 2);
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_edit_code(editor, "// two");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 5);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "building,false,6,false");
    DTR_ASSERT(strncmp(prv_file("src/main.ts"), "// two\n", 7) == 0);
    // ... whose errors may come a frame after its first message
    prv_build_ends(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "building");
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_BUILD, DTR_DEV_ERROR, "Expected ;");
    dtr_host_message(host, &msg);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "notStarted,false,6,false");

    // Put right, it is not told by the errors of the build before
    prv_edit_code(editor, "// three");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "building");
    prv_build_ends(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,true,6,false");
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "2");

    // A game that is playing plays on until the new one is built
    prv_edit_code(editor, "// four");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[game.gameState(), st.msg].join()"),
                      "playing,Building the code");
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "2");
    prv_build_ends(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, started), "3");

    // STOP gives the wait up: the end of the build then starts nothing
    prv_host_click(host, "top:run");
    prv_host_frames(host, 2);
    prv_edit_code(editor, "// five");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "building");
    prv_host_click(host, "top:run");
    prv_build_ends(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "stopped,false,6,false");

    // Code saved by hand a moment ago is waited for too
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_edit_code(editor, "// six");
    prv_host_ctrl(host, SDL_SCANCODE_S, false);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "building");
    // ... though not for ever: a file can be one that no build reads
    for (int idx = 0; idx < 600 && dtr_host_game(host) == NULL; ++idx) {
        SDL_Delay(10);
        prv_host_frames(host, 1);
    }
    DTR_ASSERT_EQ_STR(prv_js(editor, "game.gameState()"), "playing");
    (void)prv_js(editor, "game.stop(); 0");
    prv_host_frames(host, 2);

    // Declarations are in none, so they are not waited for
    (void)prv_js(editor, "st.activeTab = 0; openFile('src/types.d.ts'); 0");
    prv_host_frames(host, 1);
    prv_edit_code(editor, "// seven");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,true,6,false");
    (void)prv_js(editor, "game.stop(); 0");
    prv_host_frames(host, 2);

    // A file that changed on disk too is asked about, and nothing plays
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_edit_code(editor, "// mine");
    SDL_Delay(20);
    prv_save("src/types.d.ts", "// theirs, which is longer\n");
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "stopped,false,0,true");
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    DTR_ASSERT(strncmp(prv_file("src/types.d.ts"), "// theirs", 9) == 0);

    dtr_host_destroy(host);
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/dist/main.js");
    DTR_PASS();
}

static void test_game_pop_out(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t         *host;
    dtr_console_t      *editor;
    dtr_host_program_t *prog;
    SDL_Event           evt;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    // POP OUT, on the GAME tab, before playing: the game then plays in its own window
    prv_host_ctrl(host, SDL_SCANCODE_7, false);
    prv_host_frames(host, 1);
    prv_host_click(host, "gamePopOut");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.popOut(), st.msg].join()"),
                      "true,The game will play in its own window");
    // ...and F5 on another tab leaves that tab showing
    prv_host_ctrl(host, SDL_SCANCODE_4, false);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    prog = &host->programs[host->game];
    DTR_ASSERT_NOT_NULL(prog->window);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "3");

    // A game that starts while a wave is drawn has it, and loses it when it is not kept
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_host_ctrl(host, SDL_SCANCODE_5, false);
    prv_host_frames(host, 2);
    prv_host_click(host, "sfxWave:9");
    prv_host_frames(host, 2);
    prv_host_click(host, "waveEdit:shape:3");
    prv_host_frames(host, 2);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "synth.getWave(9)[0]"), "64");
    prv_host_click(host, "waveEdit:cancel");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "synth.getWave(9)[0]"), "0");
    prv_host_ctrl(host, SDL_SCANCODE_4, false);
    prv_host_frames(host, 2);
    prog = &host->programs[host->game];

    // The scale chosen applies in the window
    (void)prv_js(editor, "st.gameScale = 2; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_INT(prog->view.scale, 2);
    DTR_ASSERT_NEAR(prog->view.zoom, 2.0f, 0.001f);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"popOut\":true") != NULL);

    // Closing its window docks the game on its tab, where it keeps playing,
    // and its tab is shown
    SDL_zero(evt);
    evt.type            = SDL_EVENT_WINDOW_CLOSE_REQUESTED;
    evt.window.windowID = SDL_GetWindowID(prog->window);
    dtr_host_event(host, &evt);
    prv_host_frames(host, 2);
    DTR_ASSERT_NULL(prog->window);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.popOut()"), "false");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "6");
    DTR_ASSERT(prog->view.panel.w > 0.0f && prog->view.panel.y >= 20.0f);
    DTR_ASSERT(SDL_GetRendererFromTexture(prog->texture) == host->renderer);
    // ...and where its window was is kept in .dithr with the choice
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"),
                      "\"popOut\":false,\"gameWindow\":{\"x\":") != NULL);

    // POP OUT while it plays opens the window at once; DOCK brings it back
    prv_host_click(host, "gamePopOut");
    DTR_ASSERT_NOT_NULL(prog->window);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "The game is in its own window");
    prv_host_click(host, "gamePopOut");
    DTR_ASSERT_NULL(prog->window);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "The game is on the GAME tab");

    // The settings page chooses it too
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_host_ctrl(host, SDL_SCANCODE_COMMA, false);
    (void)prv_js(editor, "st.settingsRow = 3; 0");
    prv_host_tap(host, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_NOT_NULL(prog->window);
    prv_host_tap(host, SDL_SCANCODE_LEFT);
    DTR_ASSERT_NULL(prog->window);
    prv_host_tap(host, SDL_SCANCODE_RIGHT);
    prv_host_frames(host, 1);
    dtr_host_destroy(host);

    // The next editor on the project has both back, before the game plays
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(host->pop_out);
    DTR_ASSERT(host->pop_rect.w > 0);
    // Where its window was, unless that is nonsense
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "dev.gameWindow({ x: 1, y: 2, w: 0, h: 3 })"),
                      "false");
    DTR_ASSERT_EQ_STR(
        prv_js(dtr_host_main(host), "try { dev.gameWindow({ x: 1 }); 'no' } catch (e) { e.name }"),
        "RangeError");
    DTR_ASSERT_EQ_STR(
        prv_js(dtr_host_main(host), "try { dev.popOut(1); 'no' } catch (e) { e.name }"),
        "TypeError");
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host),
                             "dev.gameWindow({ x: 5, y: 6, w: 300, h: 200 }) && "
                             "JSON.stringify(dev.gameWindow())"),
                      "{\"x\":5,\"y\":6,\"w\":300,\"h\":200}");
    dtr_host_destroy(host);
    DTR_PASS();
}

static const char *prv_console(dtr_console_t *editor)
{
    return prv_js(editor,
                  "consoleEntries().map(e => `${e.source}:${e.level}:${e.text}`).join('|')");
}

static void test_console_panel(void)
{
    static const char           game_js[] = "export function _init() {\n"
                                            "    sys.log('hello from the game');\n"
                                            "    sys.warn('careful');\n"
                                            "}\n";
    static const char           types[]   = "{\"source\":\"types\",\"clear\":true}\n"
                                            "{\"source\":\"types\",\"level\":\"error\","
                                            "\"text\":\"Bad type\",\"file\":\"src/main.ts\","
                                            "\"line\":2,\"col\":5}\n";
    const dtr_console_options_t options   = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    FILE          *input;
    dtr_dev_msg_t  msg;
    int            clear[4];
    int            list[4];

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/dist/main.js", game_js, sizeof(game_js) - 1));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_console(editor), "");

    // Playing lists the note that the game started, then what the game logs
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.play(), 0"), "0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_console(editor),
                      "dev:info:The game started|game:info:hello from the game|"
                      "game:warning:careful");

    // Type errors from dithrkit, drawn in red in the panel
    input = fopen("test_editor_ui_input.txt", "w+b");
    DTR_ASSERT_NOT_NULL(input);
    DTR_ASSERT(fputs(types, input) >= 0);
    rewind(input);
    DTR_ASSERT(dtr_host_listen(host, input));
    for (int idx = 0; idx < 200 && !dtr_dev_channel_ended(host->channel); ++idx) {
        SDL_Delay(10);
    }
    DTR_ASSERT(dtr_dev_channel_ended(host->channel));
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "consoleEntries()[3].file + ':' + consoleEntries()[3].line"),
                      "src/main.ts:2");
    // The panel never opens by itself: Ctrl+J opens it, above the status bar,
    // and the tab makes room for it
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, config.FOOT_H].join()"), "false,18");
    list[0] = 0;
    list[1] = 500 - 18 - 112;
    list[2] = 960;
    list[3] = 112;
    DTR_ASSERT_EQ_INT(prv_count_in(editor->graphics->overlay, list, prv_role(editor, "error")), 0);
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    (void)prv_js(editor, "st.activeTab = 0; 0");
    prv_host_ctrl(host, SDL_SCANCODE_J, false);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, config.FOOT_H].join()"), "true,130");
    DTR_ASSERT_EQ_STR(prv_js(editor, "areas.codeText.y + areas.codeText.h <= 500 - 130"), "true");
    // It opens on PROBLEMS, which lists the type error; CLEAR is the CONSOLE page's
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelPage, String(areas.consoleClear)].join()"),
                      "0,undefined");
    DTR_ASSERT(prv_count_in(editor->graphics->overlay, list, prv_role(editor, "error")) > 0);
    prv_host_click(host, "panelPage:1");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.panelPage"), "1");
    prv_area(editor, "consoleClear", clear);
    DTR_ASSERT(clear[1] >= list[1] && clear[1] + clear[3] <= list[1] + 18);
    DTR_ASSERT(prv_count_in(editor->graphics->overlay, list, prv_role(editor, "error")) > 0);

    // A game that logs every frame does not push the type error out
    for (int idx = 0; idx < 600; ++idx) {
        dtr_host_log(host, dtr_host_game(host), DTR_DEV_INFO, "tick");
        if (idx % 100 == 99) {
            prv_host_frames(host, 1);
        }
    }
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "consoleEntries().length === 500 && "
                             "consoleEntries().some(e => e.text === 'Bad type')"),
                      "true");

    // The wheel over the panel scrolls the console, which then stays where it
    // is put, and not the code under the pointer's column
    DTR_ASSERT_EQ_STR(prv_js(editor, "[consoleFollows(), st.targetOy].join()"), "true,0");
    prv_host_send(host, SDL_EVENT_MOUSE_MOTION, 200, list[1] + 60);
    // ... but not under the help's tour
    prv_host_tap(host, SDL_SCANCODE_F1);
    prv_host_wheel(host, 1.0f);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.helpOverlay, consoleFollows()].join()"), "true,true");
    prv_host_tap(host, SDL_SCANCODE_F1);
    prv_host_wheel(host, 1.0f);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[consoleFollows(), st.targetOy].join()"), "false,0");
    prv_host_wheel(host, -100.0f);
    DTR_ASSERT_EQ_STR(prv_js(editor, "consoleFollows()"), "true");

    // Clear drops what the game and the dev runtime said; the type error stays
    prv_host_send(host, SDL_EVENT_MOUSE_MOTION, clear[0] + 2, clear[1] + 2);
    prv_host_send(host, SDL_EVENT_MOUSE_BUTTON_DOWN, clear[0] + 2, clear[1] + 2);
    prv_host_send(host, SDL_EVENT_MOUSE_BUTTON_UP, clear[0] + 2, clear[1] + 2);
    DTR_ASSERT_EQ_STR(prv_console(editor), "types:error:Bad type");

    // A new check replaces the last one's messages
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_TYPES, DTR_DEV_INFO, "No type errors");
    msg.clear = true;
    dtr_host_message(host, &msg);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_console(editor), "types:info:No type errors");

    // The PANEL button on the status bar shuts the panel and opens it, and so
    // does the panel's cross; which it is, is kept with the project
    prv_host_click(host, "panel");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, config.FOOT_H].join()"), "false,18");
    prv_host_click(host, "panel");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.panelOpen"), "true");
    prv_host_frames(host, 1);
    prv_host_click(host, "panelShut");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.panelOpen"), "false");
    prv_host_click(host, "panel");
    prv_host_ctrl(host, SDL_SCANCODE_S, true);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"panel\":true,\"panelPage\":1") !=
               NULL);

    dtr_host_destroy(host);
    (void)fclose(input);
    (void)SDL_RemovePath("test_editor_ui_input.txt");
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/dist/main.js");
    DTR_PASS();
}

/** What the marks of the code are, as "level line:col+len" of each. */
#define CODE_MARKS                                                                                 \
    "[...codeMarks().values()].flat().map((mark) =>"                                               \
    " `${mark.msg.level[0]} ${mark.line}:${mark.col}+${mark.len}`).join('|')"

// The problems of the file shown are marked in its code, and the marks go along with its edits
static void test_marks_in_the_code(void)
{
    dtr_console_t *con;
    char           probe[256];
    int            gutter;
    int            left;
    int            line_h;
    int            char_w;
    int            top;

    prv_write_project(CART_JSON);
    prv_save("src/main.ts", "let one = 1;\nlet two = 2;\nprint(lamps, 3);\nlet four;\n");
    prv_save("src/other.ts", "let other;\n");
    con = prv_open_written();
    (void)prv_js(con, "openFile('src/main.ts'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "");
    (void)prv_js(con,
                 "consoleEntries().push("
                 "{source: 'build', level: 'warning', text: 'Odd name', file: './src/main.ts',"
                 " line: 3, col: 1},"
                 "{source: 'types', level: 'error', text: 'Not a string (TS2345)\\nIt is a list',"
                 " file: 'src/main.ts', line: 3, col: 7},"
                 "{source: 'types', level: 'error', text: 'Not here', file: 'src/other.ts',"
                 " line: 1, col: 5},"
                 "{source: 'game', level: 'error', text: 'Thrown', file: 'src/main.ts', line: 1,"
                 " col: 1}); 0");
    prv_frames(con, 2);
    // The line's error comes before its warning; what the game says is not a problem of the code
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "e 2:6+5|w 2:0+5");

    gutter = SDL_atoi(prv_js(con, "codeShell().gutter.x"));
    left   = SDL_atoi(prv_js(con, "codeShell().text.x"));
    top    = SDL_atoi(prv_js(con, "codeShell().edit.y"));
    line_h = SDL_atoi(prv_js(con, "config.LINE_H"));
    char_w = SDL_atoi(prv_js(con, "config.CODE_CW"));

    // The pointer on the word brings up its message, and on the line's number all of them
    prv_move(con, left + 8 * char_w, top + 2 * line_h + 4);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines.join('|')"),
                      "TS2345 \xc2\xb7 main.ts:3|Not a string|It is a list");
    prv_move(con, left + 2 * char_w, top + 2 * line_h + 4);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines.join('|')"),
                      "Warning \xc2\xb7 main.ts:3|Odd name");
    prv_move(con, gutter + 3, top + 2 * line_h + 4);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines.join('|')"),
                      "TS2345 \xc2\xb7 main.ts:3|Not a string|It is a list|Odd name");
    // ... but not under a question
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.tipShown()?.id.startsWith('tip@'))"), "undefined");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    // ... nor where there is none
    prv_move(con, left + 2 * char_w, top + 4);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.tipShown())"), "null");

    // The wavy line and the mark on the small picture are in the colour of an error
    (void)snprintf(probe,
                   sizeof(probe),
                   "[gfx.pget(%d, %d), gfx.pget(%d, %d)].includes(uikit.theme.error)",
                   left + 6 * char_w,
                   top + 3 * line_h - 1,
                   left + 6 * char_w,
                   top + 3 * line_h - 2);
    DTR_ASSERT_EQ_STR(prv_js(con, probe), "true");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "gfx.pget(codeShell().minimap.x + 9, codeShell().edit.y + 2) ==="
                             " uikit.theme.error"),
                      "true");

    // The status bar says it while the caret is on the line
    (void)prv_js(con,
                 "globalThis.printed = []; { const print = gfx.print; gfx.print = (...args) =>"
                 " { printed.push(args[0]); return print(...args); }; } st.msg = ''; st.cy = 2;"
                 " st.cx = 8; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "printed.includes('TS2345: Not a string')"), "true");
    (void)prv_js(con, "printed.length = 0; st.cx = 2; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[printed.includes('Odd name'), printed.includes('TS2345: Not a string')].join()"),
        "true,false");
    // ... unless it has news of its own
    (void)prv_js(con, "printed.length = 0; st.msg = 'Saved'; st.msgT = 5; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[printed.includes('Saved'), printed.includes('Odd name')].join()"),
        "true,false");
    (void)prv_js(con, "printed.length = 0; st.msg = ''; st.cy = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "printed.includes('Odd name')"), "false");

    // Edits above and before it move it; F8 goes to where it is now
    (void)prv_js(con, "st.cy = 0; st.cx = 0; 0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    (void)prv_js(con, "st.cy = 3; st.cx = 0; 0");
    prv_type(con, "go.");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "e 3:9+5|w 3:3+5");
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "3,3");
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "3,9");
    // What the game says meanwhile leaves them where they are
    (void)prv_js(con, "consoleEntries().push({source: 'game', level: 'info', text: 'hi'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "e 3:9+5|w 3:3+5");
    // Another file has its own, and they are there on coming back
    (void)prv_js(con, "openFile('src/other.ts'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "e 0:4+5");
    (void)prv_js(con, "openFile('src/main.ts'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "e 3:9+5|w 3:3+5");

    // The word taken out, its mark goes
    (void)prv_js(con, "st.cy = 3; st.cx = 14; 0");
    for (int idx = 0; idx < 5; ++idx) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "w 3:3+5");
    // A build that finds a problem names the file as it was saved, before these edits
    (void)prv_js(con,
                 "consoleEntries().push({source: 'types', level: 'error', text: 'Again',"
                 " file: 'src/main.ts', line: 4, col: 5}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, CODE_MARKS), "w 3:3+5|e 4:4+4");
    prv_close(con);
    DTR_PASS();
}

/*
 * What a build or a type check finds wrong is counted on the status bar and
 * listed on the panel's PROBLEMS page. A press on one, or F8, opens its file
 * at its line; a console line that names a place ends in a link to it. The
 * panel's top edge drags.
 */
static void test_problems(void)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    const char    *place = "[st.activeTab, st.fname, st.cy, st.cx, problems.problemAt()].join()";
    dtr_console_t *con   = prv_open();
    int            list[4];
    int            edge;

    // The host makes .dithr, where the settings go; there is no host here
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("src/darkness.ts", "const one = 1;\nconst two = 2;\nconst three = 3;\n");

    // With none, the counts are there at 0, and F8 says so
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(problems.problemCounts())"),
                      "{\"errors\":0,\"warnings\":0}");
    DTR_ASSERT_EQ_STR(prv_js(con, "areas.problemCounts.w === st.statusEndW - config.STATUS_END_W"),
                      "true");
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "No problems");

    // A check and a build: three errors and a warning. What the game says is not a problem
    (void)prv_js(con,
                 "consoleEntries().push("
                 "{source: 'build', level: 'info', text: 'Built'},"
                 "{source: 'types', level: 'error', text: 'Bad type', file: 'src/darkness.ts',"
                 " line: 2, col: 7},"
                 "{source: 'types', level: 'error', text: 'No inputs'},"
                 "{source: 'build', level: 'warning', text: 'Odd compare', file: './src//main.ts',"
                 " line: 4, col: 10},"
                 "{source: 'types', level: 'error', text: 'Lost', file: 'src/gone.ts', line: 1,"
                 " col: 1},"
                 "{source: 'game', level: 'error', text: 'Thrown', file: 'src/main.ts', line: 9,"
                 " col: 5}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(problems.problemCounts())"),
                      "{\"errors\":3,\"warnings\":1}");
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(p => p.text).join()"),
                      "Bad type,No inputs,Odd compare,Lost");
    // The panel does not open by itself. A press on the counts opens it on PROBLEMS,
    // from any tab and whichever page it showed last
    DTR_ASSERT_EQ_STR(prv_js(con, "st.panelOpen"), "false");
    (void)prv_js(con, "st.activeTab = 2; st.panelPage = 1; 0");
    prv_frames(con, 2);
    prv_click_button(con, "problemCounts");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelOpen, st.panelPage, st.activeTab].join()"), "true,0,2");

    // A press on a row shows the code tab with the file at the line and column
    prv_area(con, "problems", list);
    prv_click(con, list[0] + 200, list[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/darkness.ts,1,6,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "1 of 4: Bad type");
    // The keys stay the code's
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[1]"), "const xtwo = 2;");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[1]"), "const two = 2;");
    // ... and a press on the row again goes back to it
    (void)prv_js(con, "st.cy = 0; st.cx = 0; 0");
    prv_click(con, list[0] + 200, list[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/darkness.ts,1,6,0");

    // F8 goes to the next: one with no place is only named
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/darkness.ts,1,6,1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "2 of 4: No inputs");
    // ... from any tab; a file has one name, however a message spells it
    (void)prv_js(con, "st.activeTab = 3; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,2");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "2");
    // ... a file that is not there is not opened
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "src/gone.ts is not a file of this project");
    // ... and round the end of the list; Shift+F8 goes the other way
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/darkness.ts,1,6,0");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemAt()"), "3");
    // Alt+Up and Alt+Down do the same, once for as long as they are held, and
    // move neither the caret of the code nor the row of the tree
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_key(con, SDL_SCANCODE_UP, true);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,2");
    // ... nor when Alt comes up first
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,2");
    prv_key(con, SDL_SCANCODE_UP, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,2");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_UP);
    (void)prv_js(con, "st.cx = 9; 0");
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_key(con, SDL_SCANCODE_DOWN, true);
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "files");
    prv_key(con, SDL_SCANCODE_DOWN, false);
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,3");
    // A pop-up has the keys: F8 is not asked about under it
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), problems.problemAt()].join()"), "true,3");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "0,src/main.ts,3,9,2");

    // The CONSOLE page: the line that names a place ends in a link to it
    prv_click_button(con, "panelPage:1");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.panelPage"), "1");
    (void)prv_js(con, "st.activeTab = 4; 0");
    prv_frames(con, 2);
    prv_click_button(con, "consoleLink:5");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/main.ts,8,4");

    // The panel's top edge drags: up to where the tab keeps its smallest height,
    // down to the panel's own
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelH, config.FOOT_H].join()"), "0,130");
    edge = SDL_atoi(prv_js(con, "areas.dividerPanel.y + 2"));
    DTR_ASSERT_EQ_INT(edge, 500 - 130);
    prv_drag(con, 300, edge, 300, edge - 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelH, config.FOOT_H, st.cy].join()"), "152,170,8");
    DTR_ASSERT_EQ_STR(prv_js(con, "areas.codeText.y + areas.codeText.h <= 500 - 170"), "true");
    prv_drag(con, 300, edge - 40, 300, 0);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "st.panelH === 500 - config.TAB_H - config.STATUS_H - config.MIN_TAB_H"),
        "true");
    edge = SDL_atoi(prv_js(con, "areas.dividerPanel.y + 2"));
    prv_drag(con, 300, edge, 300, 499);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelH, config.MIN_PANEL_H].join()"), "54,54");

    // Its page and its height are kept with the project's editor settings
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"),
                      "\"panel\":true,\"panelPage\":1,\"panelH\":54") != NULL);
    prv_close(con);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelOpen, st.panelPage, st.panelH, config.FOOT_H].join()"),
                      "true,1,54,72");

    // A double click on the edge puts it back
    edge = SDL_atoi(prv_js(con, "areas.dividerPanel.y + 2"));
    prv_move(con, 300, edge);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "hints.currentHint()"), "Drag: resize  Double click: reset");
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 2);
    prv_frames(con, 1);
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelH, config.FOOT_H].join()"), "0,130");

    // A new check that finds nothing: the list is empty again
    (void)prv_js(con, "consoleEntries().length = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problems().length, problems.problemAt()].join()"),
                      "0,-1");
    prv_close(con);
    DTR_PASS();
}

static void test_map_slow_drag_pans(void)
{
    dtr_console_t *con = prv_open();
    int            view[4];
    int            pos_x;
    int            pos_y;
    int            step;

    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY, st.mapZoom].join()"), "0,0,1");

    // 40 pixels up with the middle button, 2 pixels a frame: 5 tiles of 8 pixels
    pos_x = view[0] + view[2] / 2;
    pos_y = view[1] + view[3] / 2;
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_MIDDLE, true);
    prv_frames(con, 1);
    for (step = 0; step < 20; ++step) {
        pos_y -= 2;
        prv_move(con, pos_x, pos_y);
        prv_frames(con, 1);
    }
    prv_button(con, SDL_BUTTON_MIDDLE, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY].join()"), "0,5");

    prv_close(con);
    DTR_PASS();
}

static void test_map_hover_tile(void)
{
    dtr_console_t *con = prv_open();
    int            view[4];
    char           want[32];
    const char    *hover = "[st.mapHoverX, st.mapHoverY].join()";

    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);

    // Tiles are 8 pixels at zoom 1
    prv_move(con, view[0] + 3 * 8 + 2, view[1] + 2 * 8 + 7);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "3,2");
    prv_move(con, view[0], view[1]);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "0,0");

    // The last pixel column and row of the view still belong to a tile; under the minimap and
    // the zoom there is none
    prv_move(con, view[0] + view[2] - 10, view[1] + view[3] - 10);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "-1,-1");
    prv_move(con, view[0] + view[2] - 10, view[1] + 10);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "-1,-1");
    (void)prv_js(con, "st.mapMinimap = false; 0");
    prv_frames(con, 1);
    prv_move(con, view[0] + view[2] - 1, view[1] + view[3] - 1);
    prv_frames(con, 1);
    DTR_ASSERT(snprintf(want, sizeof(want), "%d,%d", (view[2] - 1) / 8, (view[3] - 1) / 8) > 0);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), want);

    // Outside the view there is none
    prv_move(con, view[0] + 3 * 8 + 2, view[1] - 1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "-1,-1");
    prv_move(con, view[0] + 3 * 8 + 2, view[1] + view[3]);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "-1,-1");

    // The camera position and the zoom count
    (void)prv_js(con, "st.mapCamY = 5; st.mapZoom = 2; 0");
    prv_move(con, view[0] + 3 * 8 + 2, view[1] + 2 * 8 + 7);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY, st.mapZoom].join()"), "0,5,2");
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "1,6");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Lost work (0.10.1)
// ------------------------------------------------------------------

static const char LEVEL_A[] =
    "{\"name\":\"alpha\",\"width\":3,\"height\":2,\"tileW\":8,\"tileH\":8,"
    "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\","
    "\"data\":[1,2,3,0,0,4]}]}";

// Each level saves to its own file; a new level gets a file and a cart.json entry
static void test_levels_have_their_own_files(void)
{
    dtr_console_t *con;
    char           before[65536];
    int            list[4];

    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json", LEVEL_A);
    {
        const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                               .settings_dir = EDITOR_UI_SETTINGS_DIR};

        con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
        DTR_ASSERT_NOT_NULL(con);
        con->running = true;
        prv_frames(con, 3);
    }
    prv_map_tab(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.list().join()"), "alpha");

    // + NEW, with the name and the size it offers
    prv_frames(con, 2);
    prv_click_button(con, "mapNew");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "map_1,64,64,");
    prv_type(con, "level_1");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.list().join()"), "alpha,level_1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "false");
    DTR_ASSERT_EQ_STR(prv_file("a.json"), LEVEL_A);
    DTR_ASSERT(strstr(prv_file("level_1.json"), "\"level_1\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "[\"a.json\",\"level_1.json\"]") != NULL);

    // Painting in the new level, then back to the first: neither file is the other's
    (void)prv_js(con, "map.set(1, 1, 9, 0); st.mapDirty = true; 0");
    prv_area(con, "mapList", list);
    prv_click(con, list[0] + 30, list[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current() + ',' + st.mapDirty"), "alpha,false");
    DTR_ASSERT(strstr(prv_file("level_1.json"), "9") != NULL);
    DTR_ASSERT_EQ_STR(prv_file("a.json"), LEVEL_A);

    // An edit in the first level is written to a.json, not level_1.json
    snprintf(before, sizeof(before), "%s", prv_file("level_1.json"));
    (void)prv_js(con, "map.set(0, 1, 7, 0); st.mapDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strstr(prv_json_file("a.json"), "[1,2,3,7,0,4]") != NULL);
    DTR_ASSERT_EQ_STR(prv_file("level_1.json"), before);

    // Resizing can be undone, tiles and all
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    for (int field = 0; field < 2; ++field) {
        prv_tap(con, SDL_SCANCODE_TAB);
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
        prv_type(con, "1");
    }
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + 'x' + map.height()"), "1x1");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + 'x' + map.height() + ',' + map.get(2, 0, 0)"),
                      "3x2,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(2, 1, 0)"), "4");

    prv_close(con);
    DTR_PASS();
}

// Undo of a sprite edit is saved; Escape reverts a stroke; a float is put down
static void test_sprite_undo_escape_and_float(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_3);
    // An undone edit is an edit to save
    (void)prv_js(con, "gfx.sset(0, 0, 0); 0");
    prv_js(con, "st.sprDirty = false; 0");
    // A float put down by settleSprites: its pixels go back into the sheet
    (void)prv_js(con,
                 "st.sprSelFloat = {x: 0, y: 0, w: 2, h: 1, pixels: [5, 6]}; settleSprites(); 0");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[gfx.sget(0, 0), gfx.sget(1, 0), st.sprDirty, !st.sprSelFloat].join()"),
        "5,6,true,true");
    // Undo marks the sheet unsaved
    (void)prv_js(con, "st.sprDirty = false; 0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sget(0, 0), st.sprDirty].join()"), "0,true");

    // A float is put down on leaving the tab
    (void)prv_js(con, "st.sprSelFloat = {x: 2, y: 0, w: 1, h: 1, pixels: [7]}; 0");
    prv_ctrl(con, SDL_SCANCODE_1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sget(2, 0), !st.sprSelFloat].join()"), "7,true");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Undo and code editing fixes
// ------------------------------------------------------------------

// Write a.json as an empty level of the size given, and open the editor on it
static dtr_console_t *prv_open_level(const char *name, int width, int height)
{
    static char json[8192];
    int         len;
    int         idx;

    len = snprintf(json,
                   sizeof(json),
                   "{\"name\":\"%s\",\"width\":%d,\"height\":%d,\"tileW\":8,\"tileH\":8,"
                   "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\",\"data\":[",
                   name,
                   width,
                   height);
    for (idx = 0; idx < width * height && len < (int)sizeof(json) - 16; ++idx) {
        len += snprintf(json + len, sizeof(json) - (size_t)len, idx > 0 ? ",0" : "0");
    }
    snprintf(json + len, sizeof(json) - (size_t)len, "]}]}");
    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json", json);
    return prv_open_written();
}

// Where the mouse has to be to point at a pixel of the sprite canvas
static void prv_sprite_pixel_pos(dtr_console_t *con, int pix_x, int pix_y, int pos[2])
{
    int canvas[4];
    int mid_x;
    int mid_y;
    int edge[2];
    int found;
    int base_x;
    int base_y;
    int step;

    prv_area(con, "sprCanvas", canvas);
    mid_x = canvas[0] + canvas[2] / 2;
    mid_y = canvas[1] + canvas[3] / 2;
    prv_move(con, mid_x, mid_y);
    prv_frames(con, 1);
    base_x = SDL_atoi(prv_js(con, "st.sprHoverX"));
    base_y = SDL_atoi(prv_js(con, "st.sprHoverY"));
    // The pixel's width on screen: the distance between two of its edges
    found = 0;
    for (step = 1; step < 128 && found < 2; ++step) {
        prv_move(con, mid_x + step, mid_y);
        prv_frames(con, 1);
        if (SDL_atoi(prv_js(con, "st.sprHoverX")) == base_x + found + 1) {
            edge[found++] = step;
        }
    }
    DTR_ASSERT_EQ_INT(found, 2);
    pos[0] = mid_x + (pix_x - base_x) * (edge[1] - edge[0]);
    pos[1] = mid_y + (pix_y - base_y) * (edge[1] - edge[0]);
}

// Undoing the delete of an object brings it back whole and in its place
static void test_map_object_delete_undo(void)
{
    dtr_console_t *con = prv_open_level("t", 20, 12);
    int            view[4];
    const char    *objs = "JSON.stringify(map.layerObjects(1).map(function (o) { return "
                          "[o.name, o.x, o.gid, o.props.k]; }))";

    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    (void)prv_js(con,
                 "map.addObject(1, {name: 'A', x: 16, y: 16, w: 16, h: 16, gid: 3, "
                 "props: {k: 'v'}}); "
                 "map.addObject(1, {name: 'B', x: 64, y: 16, w: 16, h: 16}); "
                 "st.mapLayer = 1; st.mapTool = 5; 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);

    // Move A, delete it
    prv_drag(con, view[0] + 20, view[1] + 20, view[0] + 36, view[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"A\",32,3,\"v\"],[\"B\",64,0,null]]");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"B\",64,0,null]]");

    // A is back at the front with all of it
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"A\",32,3,\"v\"],[\"B\",64,0,null]]");
    // The step before it moves A, not B
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"A\",16,3,\"v\"],[\"B\",64,0,null]]");

    // Redoing goes forward the same way, to the delete again
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"A\",32,3,\"v\"],[\"B\",64,0,null]]");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"B\",64,0,null]]");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, objs), "[[\"A\",16,3,\"v\"],[\"B\",64,0,null]]");

    prv_close(con);
    DTR_PASS();
}

// Undo with a selection floating takes it back to where it was lifted from
static void test_map_float_undo(void)
{
    dtr_console_t *con = prv_open_level("t", 20, 12);
    int            view[4];
    int            x_2;
    int            x_3;
    int            x_6;
    int            y_2;
    int            y_5;
    const char    *tiles = "[map.get(2, 2, 0), map.get(3, 2, 0), map.get(6, 5, 0), "
                           "map.get(7, 5, 0)].join()";

    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);
    x_2 = view[0] + 2 * 8 + 4;
    x_3 = view[0] + 3 * 8 + 4;
    x_6 = view[0] + 6 * 8 + 4;
    y_2 = view[1] + 2 * 8 + 4;
    y_5 = view[1] + 5 * 8 + 4;
    (void)prv_js(con, "map.set(2, 2, 5, 0); map.set(3, 2, 6, 0); st.mapTool = 4; 0");

    // Select two tiles, then lift them and move them
    prv_drag(con, x_2, y_2, x_3, y_2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.mapSelRect)"),
                      "{\"x0\":2,\"y0\":2,\"x1\":3,\"y1\":2}");
    prv_drag(con, x_2, y_2, x_6, y_5);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "!!st.mapSelFloat + ',' + st.mapSelFloat.x + ',' + st.mapSelFloat.y"),
        "true,6,5");
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "0,0,0,0");

    // A float is not saved: its source is a hole in the map
    SDL_Delay(600);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "true");
    DTR_ASSERT(strstr(prv_file("a.json"), "5,6") == NULL);

    // One undo is the state before the lift: the tiles are back, nothing floats, and
    // a click elsewhere puts nothing down
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "5,6,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "!!st.mapSelFloat + ',' + JSON.stringify(st.mapSelRect)"),
                      "false,{\"x0\":2,\"y0\":2,\"x1\":3,\"y1\":2}");
    prv_click(con, view[0] + 10 * 8 + 4, view[1] + 8 * 8 + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "5,6,0,0");
    // and there is no step left to undo
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "5,6,0,0");

    // A float put down is saved, and is a step of its own
    prv_drag(con, x_2, y_2, x_3, y_2);
    prv_drag(con, x_2, y_2, x_6, y_5);
    prv_click(con, view[0] + 12 * 8 + 4, view[1] + 8 * 8 + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "0,0,5,6");
    SDL_Delay(600);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "false");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "0,0,0,0");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "0,0,5,6");

    prv_close(con);
    DTR_PASS();
}

// The same for the sprite sheet
static void test_sprite_float_undo(void)
{
    dtr_console_t *con = prv_open();
    int            pos[2];
    int            dst[2];
    const char *pixels = "[gfx.sget(1, 1), gfx.sget(2, 1), gfx.sget(5, 5), gfx.sget(6, 5)].join()";

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    (void)prv_js(con, "gfx.sset(1, 1, 5); gfx.sset(2, 1, 6); st.sprDirty = false; 0");
    prv_tap(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprTool"), "6");

    prv_sprite_pixel_pos(con, 1, 1, pos);
    prv_sprite_pixel_pos(con, 2, 1, dst);
    prv_drag(con, pos[0], pos[1], dst[0], dst[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.sprSelRect)"),
                      "{\"x0\":1,\"y0\":1,\"x1\":2,\"y1\":1}");
    prv_sprite_pixel_pos(con, 5, 5, dst);
    prv_drag(con, pos[0], pos[1], dst[0], dst[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "!!st.sprSelFloat + ',' + st.sprSelFloat.x"), "true,5");
    DTR_ASSERT_EQ_STR(prv_js(con, pixels), "0,0,0,0");

    // Not saved while it floats
    SDL_Delay(600);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprDirty"), "true");
    DTR_ASSERT_EQ_STR(prv_file("sprites.hex"), "");

    // One undo is the state before the lift, and a click elsewhere stamps nothing
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, pixels), "5,6,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "!!st.sprSelFloat + ',' + JSON.stringify(st.sprSelRect)"),
                      "false,{\"x0\":1,\"y0\":1,\"x1\":2,\"y1\":1}");
    prv_sprite_pixel_pos(con, 3, 6, dst);
    prv_click(con, dst[0], dst[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, pixels), "5,6,0,0");

    // A float put down is saved, and is one step
    (void)prv_js(con, "st.sprSelRect = null; 0");
    prv_sprite_pixel_pos(con, 1, 1, pos);
    prv_sprite_pixel_pos(con, 2, 1, dst);
    prv_drag(con, pos[0], pos[1], dst[0], dst[1]);
    prv_sprite_pixel_pos(con, 5, 5, dst);
    prv_drag(con, pos[0], pos[1], dst[0], dst[1]);
    prv_sprite_pixel_pos(con, 3, 6, dst);
    prv_click(con, dst[0], dst[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, pixels), "0,0,5,6");
    SDL_Delay(600);
    prv_frames(con, 2);
    DTR_ASSERT(prv_file("sprites.hex")[0] != '\0');
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, pixels), "0,0,0,0");

    prv_close(con);
    DTR_PASS();
}

// A file loaded again from disk is not undone into: its history is dropped
static void test_reload_clears_undo(void)
{
    static const char           SFX[]   = "[{\"i\": 0, \"n\": [[40, 1, 7, 0]], \"s\": 8}]";
    static const char           MUSIC[] = "[{\"i\": 0, \"ch\": [5, -1, -1, -1], \"f\": 0}]";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    char           path[1024];
    char          *sheet;
    size_t         len;
    int            pos[2];
    int            view[4];

    prv_close(prv_open_level("t", 20, 12));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);

    // Sprites: a pixel drawn, saved, then the file changed by another program
    prv_ctrl(editor, SDL_SCANCODE_3);
    prv_frames(editor, 1);
    prv_sprite_pixel_pos(editor, 3, 3, pos);
    prv_click(editor, pos[0], pos[1]);
    DTR_ASSERT(SDL_atoi(prv_js(editor, "gfx.sget(3, 3)")) != 0);
    prv_ctrl(editor, SDL_SCANCODE_S);
    snprintf(path, sizeof(path), "%s/sprites.hex", EDITOR_UI_CART_DIR);
    sheet = (char *)SDL_LoadFile(path, &len);
    DTR_ASSERT_NOT_NULL(sheet);
    DTR_ASSERT(sheet[0] == '0' && sheet[1] == '0');
    sheet[1] = '3';
    SDL_Delay(20);
    DTR_ASSERT(SDL_SaveFile(path, sheet, len));
    SDL_free(sheet);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sget(0, 0)"), "3");
    prv_ctrl(editor, SDL_SCANCODE_Z);
    DTR_ASSERT(SDL_atoi(prv_js(editor, "gfx.sget(3, 3)")) != 0);
    DTR_ASSERT_EQ_STR(prv_js(editor, "gfx.sget(0, 0)"), "3");

    // Map: a tile drawn, saved, the level file changed
    prv_map_tab(editor);
    prv_frames(editor, 1);
    prv_area(editor, "mapView", view);
    (void)prv_js(editor, "st.mapTool = 0; st.mapTile = 4; 0");
    prv_click(editor, view[0] + 2 * 8 + 4, view[1] + 1 * 8 + 4);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.get(2, 1, 0)"), "5");
    prv_ctrl(editor, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.mapDirty"), "false");
    SDL_Delay(20);
    prv_save("a.json",
             "{\"name\":\"t\",\"width\":4,\"height\":2,\"tileW\":8,\"tileH\":8,"
             "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\","
             "\"data\":[0,0,0,0,0,0,7,0]}]}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.width() + ',' + map.get(2, 1, 0)"), "4,7");
    prv_ctrl(editor, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.get(2, 1, 0) + ',' + st.mapDirty"), "7,false");

    // Sounds: an edit saved, the file changed
    prv_ctrl(editor, SDL_SCANCODE_5);
    prv_frames(editor, 1);
    prv_tap(editor, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.sfxUndoStack.length"), "1");
    prv_ctrl(editor, SDL_SCANCODE_S);
    SDL_Delay(20);
    prv_save("sfx.json", SFX);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.get(0).notes[0].pitch"), "40");
    prv_ctrl(editor, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(editor, "synth.get(0).notes[0].pitch"), "40");

    // Music: the same
    prv_ctrl(editor, SDL_SCANCODE_6);
    prv_frames(editor, 1);
    prv_tap(editor, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musUndoStack.length"), "1");
    prv_ctrl(editor, SDL_SCANCODE_S);
    SDL_Delay(20);
    prv_save("music.json", MUSIC);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musPatterns[0].ch[0]"), "5");
    prv_ctrl(editor, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.musPatterns[0].ch[0]"), "5");

    dtr_host_destroy(host);
    DTR_PASS();
}

// A file of very many lines keeps fewer steps, a layer filled twice keeps one
static void test_undo_history_is_bounded(void)
{
    dtr_console_t *con = prv_open_level("t", 300, 200);
    int            view[4];

    // Code: 20000 lines and a step for each key
    (void)prv_js(con,
                 "st.buf = new Array(20000).fill('x'); st.undoStack = []; st.cx = 0; st.cy = 0; 0");
    prv_type(con, "abcdefghijklmnopqrstuvwxyz");
    DTR_ASSERT(SDL_atoi(prv_js(con, "st.undoStack.length")) >= 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.undoStack.length * 20000 <= UNDO_MAX_SLOTS + 20000"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.undoStack.length < 26"), "true");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.redoStack.length"), "1");
    (void)prv_js(con, "st.buf = ['']; st.undoStack = []; st.redoStack = []; 0");

    // Map: a fill of the whole layer is 60000 edits; two do not both stay
    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);
    prv_tap(con, SDL_SCANCODE_F);
    (void)prv_js(con, "st.mapTile = 1; 0");
    prv_click(con, view[0] + 4, view[1] + 4);
    (void)prv_js(con, "st.mapTile = 2; 0");
    prv_click(con, view[0] + 4, view[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(5, 5, 0) + ',' + map.get(299, 199, 0)"), "3,3");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(5, 5, 0) + ',' + map.get(299, 199, 0)"), "2,2");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(5, 5, 0) + ',' + map.get(299, 199, 0)"), "0,0");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(5, 5, 0) + ',' + map.get(299, 199, 0)"), "2,2");

    prv_close(con);
    DTR_PASS();
}

// The largest map can be filled, changed, undone, resized and saved, in the editor's own heap
static void test_the_largest_map(void)
{
    dtr_console_t *con = prv_open();
    int            view[4];
    const char    *ends = "[map.get(0, 0, 5), map.get(1023, 1023, 5)].join()";
    char           path[32];

    SDL_strlcpy(path, prv_js(con, "currentLevelFile()"), sizeof(path));
    prv_map_tab(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.newMap('huge', 1024, 1024)"), "");
    (void)prv_js(con, "while (map.addLayer('more') >= 0); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().length"), "6");
    // Every layer full of the longest numbers, its file as large as one gets
    (void)prv_js(con,
                 "for (let li = 0; li < 6; li++) "
                 "dev.setLayerTiles(li, new Int32Array(1048576).fill(1023), 1024); 0");
    (void)prv_js(con, "st.mapLayer = 5; st.mapCamX = st.mapCamY = 0; 0");
    prv_frames(con, 1);
    prv_area(con, "mapView", view);

    // Fills: the newest ones can be undone, and the oldest makes room for them
    prv_tap(con, SDL_SCANCODE_F);
    for (int32_t tile = 1; tile <= 3; ++tile) {
        char code[48];

        SDL_snprintf(code, sizeof(code), "st.mapTile = %d; 0", (int)tile);
        (void)prv_js(con, code);
        prv_click(con, view[0] + 4, view[1] + 4);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "4,4");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "3,3");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "2,2");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "2,2");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "3,3");

    // Cleared through a selection of all of it, tile by tile
    (void)prv_js(con,
                 "st.mapSelRect = {x0: 0, y0: 0, x1: 1023, y1: 1023}; "
                 "map.set(9, 9, 77, 5); 0");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(9, 9, 5)"), "0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "3,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(9, 9, 5)"), "77");

    // Resized in its pop-up: 1024 to 1000
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    for (int32_t idx = 0; idx < 4; ++idx) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_type(con, "1000");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + ',' + map.get(1023, 1023, 5)"), "1000,undefined");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width()"), "1024");
    DTR_ASSERT_EQ_STR(prv_js(con, ends), "3,3");

    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapDirty, dev.mapName(currentLevelFile())].join()"),
                      "false,huge");
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.loadMap(currentLevelFile(), 1) + ',' + map.get(9, 9, 5)"),
                      "true,77");
    DTR_ASSERT(!con->runtime->error_active);

    prv_close(con);
    DTR_PASS();
}

// A large stroke on a layer narrower than the map: past its edge there is
// nothing to change, and nothing to put back
static void test_undo_on_a_narrow_layer(void)
{
    dtr_console_t *con = prv_open();

    prv_map_tab(con);
    (void)prv_js(con,
                 "sys.writeFile(currentLevelFile(), JSON.stringify({width: 300, height: 200, "
                 "layers: [{name: 'a', type: 'tilelayer', width: 200, height: 200, "
                 "data: new Array(40000).fill(5)}]}))");
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.loadMap(currentLevelFile())"), "true");
    (void)prv_js(
        con,
        "st.mapLayer = 0; st.mapSelRect = {x0: 0, y0: 0, x1: 299, y1: 199}; "
        "globalThis.left = () => dev.layerTiles(0).tiles.filter((t) => t === 5).length; 0");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "left()"), "0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "left()"), "40000");

    prv_close(con);
    DTR_PASS();
}

// A cursor is never left between the two halves of a character outside the BMP
static void test_cursor_stays_off_split_characters(void)
{
    dtr_console_t *con = prv_open();
    int            pos_x;
    int            pos_y;

    prv_save("src/darkness.ts",
             "abcd\nabcd\na\xF0\x9F\x98\x80"
             "b\nabcd");
    (void)prv_js(con, "openFile('src/darkness.ts'); st.cy = 1; st.cx = 2; 0");

    // Down onto the line with the emoji, from the column in its middle
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "2,1");
    prv_type(con, "x");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("src/darkness.ts"),
                      "abcd\nabcd\nax\xF0\x9F\x98\x80"
                      "b\nabcd");
    // and Up
    (void)prv_js(con, "st.cy = 3; st.cx = 3; 0");
    prv_tap(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "2,2");
    (void)prv_js(con,
                 "st.buf[3] = 'abcd'; st.buf[2] = 'a\\ud83d\\ude00b'; st.cy = 3; st.cx = 2; 0");
    prv_tap(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "2,1");

    // Page Down and Page Up
    (void)prv_js(con, "st.buf = ['abcd', 'x', 'y', 'a\\ud83d\\ude00b']; st.cy = 0; st.cx = 2; 0");
    prv_tap(con, SDL_SCANCODE_PAGEDOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "3,1");
    (void)prv_js(con, "st.buf = ['a\\ud83d\\ude00b', 'x', 'y', 'abcd']; st.cy = 3; st.cx = 2; 0");
    prv_tap(con, SDL_SCANCODE_PAGEUP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "0,1");

    // A click on the second half of the character
    (void)prv_js(con, "st.cy = 3; st.cx = 0; 0");
    prv_frames(con, 2);
    pos_x = SDL_atoi(prv_js(con, "areas.codeText.x + config.CODE_CW * 2 + 1"));
    pos_y = SDL_atoi(prv_js(con, "areas.codeText.y + 2"));
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.cx"), "0,1");

    prv_close(con);
    DTR_PASS();
}

// Moving lines keeps a selection made upwards, so a second press moves it again
static void test_move_lines_with_an_upward_selection(void)
{
    dtr_console_t *con = prv_open();

    prv_save("src/darkness.ts", "a\nb\nc\nd\ne\nf");
    (void)prv_js(con, "openFile('src/darkness.ts'); st.cy = 4; st.cx = 0; 0");
    // Shift+Up twice: lines c to e, the cursor at the top end
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_UP);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.anchor.y"), "2,4");

    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UP);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('')"), "cdeabf");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.anchor.y"), "0,2");
    // and down again
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_DOWN);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('')"), "abcdef");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy + ',' + st.anchor.y"), "2,4");

    prv_close(con);
    DTR_PASS();
}

// N is a piano key in the sounds tab
static void test_sfx_n_is_a_note(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    // A, in octave 2 until another is chosen
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes[0].pitch"), "58");

    prv_close(con);
    DTR_PASS();
}

// A level whose name is 64 bytes or more is found by the name the engine keeps
static void test_long_level_name_keeps_its_file(void)
{
    char           name[128];
    dtr_console_t *con;
    int            idx;

    for (idx = 0; idx < 70; ++idx) {
        name[idx] = 'n';
    }
    name[70] = '\0';
    con      = prv_open_level(name, 20, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current().length"), "63");
    DTR_ASSERT_EQ_STR(prv_js(con, "currentLevelFile()"), "a.json");
    prv_close(con);

    // Cut inside a character of two bytes: the half of it reads as U+FFFD
    for (idx = 0; idx < 40; ++idx) {
        memcpy(name + 2 * idx, "\xC3\xA9", 2);
    }
    name[80] = '\0';
    con      = prv_open_level(name, 20, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "engineLevelName('\\u00e9'.repeat(40)) === map.current()"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "currentLevelFile()"), "a.json");
    DTR_ASSERT_EQ_STR(prv_js(con, "files.maps.length"), "1");
    prv_close(con);
    DTR_PASS();
}

// Closing a file with unsaved edits asks; Save All saves every file
static void test_close_asks_and_save_all(void)
{
    dtr_console_t *con = prv_open();

    prv_save("src/darkness.ts", "let dark = 1;\n");
    (void)prv_js(con, "openFile('src/darkness.ts'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "2");

    // Typing makes it unsaved; Ctrl+W asks, Esc keeps it open
    prv_type(con, "ab");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.dirty"), "true");
    prv_ctrl(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.closeAsk + ',' + st.openFiles.length"), "src/darkness.ts,2");
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "ablet dark = 1;");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.closeAsk + ',' + st.openFiles.length"), ",2");

    // Save All writes this file and the other one
    (void)prv_js(con, "st.openFiles[0].buf[0] = '// changed'; st.openFiles[0].dirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strncmp(prv_file("src/darkness.ts"), "abl", 3) == 0);
    DTR_ASSERT(strncmp(prv_file("src/main.ts"), "// changed", 10) == 0);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "All saved");

    // CANCEL has the keys first; Enter gives it, and is not the code's
    prv_type(con, "q");
    prv_ctrl(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "closeAsk:0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.closeAsk, st.openFiles.length, st.buf.length].join()"),
                      ",2,2");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);

    // D closes without saving
    prv_type(con, "q");
    prv_ctrl(con, SDL_SCANCODE_W);
    prv_tap(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length + ',' + st.closeAsk"), "1,");
    DTR_ASSERT(strncmp(prv_file("src/darkness.ts"), "abl", 3) == 0);

    // S saves and closes
    (void)prv_js(con, "st.buf[0] = '// s'; st.dirty = true; 0");
    prv_ctrl(con, SDL_SCANCODE_W);
    prv_tap(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "0");
    DTR_ASSERT(strncmp(prv_file("src/main.ts"), "// s", 4) == 0);

    prv_close(con);
    DTR_PASS();
}

// Unsaved code is kept as the editor closes, and comes back
static void test_quit_keeps_unsaved_code(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    (void)prv_js(editor, "st.buf[0] = '// kept'; st.dirty = true; 0");
    dtr_host_destroy(host);
    DTR_ASSERT(strncmp(prv_file("src/main.ts"), "// score keeper", 15) == 0);
    DTR_ASSERT(strstr(prv_file(".dithr/unsaved-src-main.ts"), "\"text\":\"// kept") != NULL);

    // Opened again, the edits are back and still unsaved
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.buf[0] + ',' + st.dirty"), "// kept,true");
    // Saving removes the kept copy
    prv_host_ctrl(host, SDL_SCANCODE_S, false);
    DTR_ASSERT_EQ_STR(prv_file(".dithr/unsaved-src-main.ts"), "");
    dtr_host_destroy(host);
    DTR_PASS();
}

// An exception costs the frame, not the editor; a question is not answered by typing
static void test_exceptions_and_questions(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "st.__buf = st.buf; st.buf = null; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_console(con), "dev:error:editor ") != NULL);
    (void)prv_js(con, "st.buf = st.__buf; 0");
    prv_frames(con, 2);
    prv_type(con, "z");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0][0]"), "z");
    (void)prv_js(con, "clearConsole(); 0");
    prv_close(con);

    // A path outside the project in an editor setting is a missing file, not a crash
    con = prv_open_project("{\"code\": \"dist/main.js\", \"audio\": {\"sfx\": \"../x.json\"},"
                           " \"sprites\": {\"flags\": \"c:/y.hex\"}}");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "1");
    prv_close(con);
    DTR_PASS();
}

static void test_conflict_is_not_answered_by_typing(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;
    SDL_Event      evt;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);

    // Unsaved edits, the L key held, and the file changes on disk
    (void)prv_js(editor, "st.buf[1] = 'let score = 2;'; st.dirty = true; 0");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_L, 0);
    SDL_Delay(20);
    prv_save("src/main.ts", "// other\n");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen()"), "true");
    // The text of the held key does not go into the code
    SDL_memset(&evt, 0, sizeof(evt));
    evt.type      = SDL_EVENT_TEXT_INPUT;
    evt.text.text = "l";
    dtr_host_event(host, &evt);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[1]"), "true,let score = 2;");
    // Let go, and press again: now it answers
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_L, 0);
    prv_host_tap(host, SDL_SCANCODE_L);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[0]"), "false,// other");
    dtr_host_destroy(host);
    DTR_PASS();
}

// Edits kept at quit come back only to the file they were made to; else the person is asked
static void test_kept_edits_follow_their_file(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    (void)prv_js(editor, "st.buf[0] = '// kept'; st.dirty = true; 0");
    dtr_host_destroy(host);
    DTR_ASSERT(strstr(prv_file(".dithr/unsaved-src-main.ts"), "\"base\":") != NULL);

    // The file changed in the meantime: its text is shown, and the kept edits are offered
    prv_save("src/main.ts", "// from git\nlet score = 3;\n");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[0] + ',' + st.dirty"),
                      "true,// from git,false");
    // L loads the disk's text for good: the kept copy is gone
    prv_host_tap(host, SDL_SCANCODE_L);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[0] + ',' + st.dirty"),
                      "false,// from git,false");
    DTR_ASSERT_EQ_STR(prv_file(".dithr/unsaved-src-main.ts"), "");
    // Edited again and left, the file changed again: K brings the kept edits back, unsaved
    (void)prv_js(editor, "st.buf[0] = '// kept again'; st.dirty = true; 0");
    dtr_host_destroy(host);
    prv_save("src/main.ts", "// from git again\n");
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[0]"), "true,// from git again");
    prv_host_tap(host, SDL_SCANCODE_K);
    DTR_ASSERT_EQ_STR(prv_js(editor, "conflictOpen() + ',' + st.buf[0] + ',' + st.dirty"),
                      "false,// kept again,true");
    dtr_host_destroy(host);
    DTR_PASS();
}

static const char LEVEL_B[] = "{\"name\":\"beta\",\"width\":2,\"height\":2,\"tileW\":8,\"tileH\":8,"
                              "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\","
                              "\"data\":[1,1,1,1]}]}";

// A level other than the first is loaded again when its file changes on disk
static void test_level_file_changes_on_disk(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\", \"b.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json", LEVEL_B);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.list().join()"), "alpha,beta");

    // The second level, renamed and made bigger by another program
    prv_save("b.json",
             "{\"name\":\"gamma\",\"width\":4,\"height\":1,\"tileW\":8,\"tileH\":8,"
             "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\","
             "\"data\":[2,2,2,2]}]}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.list().join()"), "alpha,gamma");
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.load('gamma') + ',' + map.width()"), "true,4");
    // The editor saves it to the file it came from, under the new name
    DTR_ASSERT_EQ_STR(prv_js(editor, "currentLevelFile()"), "b.json");

    // Level files are never named for a file of the project
    DTR_ASSERT_EQ_STR(prv_js(editor, "reserveLevelFile('music')"), "music_2.json");
    DTR_ASSERT_EQ_STR(prv_js(editor, "reserveLevelFile('cart')"), "cart_2.json");
    dtr_host_destroy(host);
    DTR_PASS();
}

// What was chosen on each tab is chosen again when the project is next opened
static void test_reopen_keeps_what_was_chosen(void)
{
    static const char LEVEL_C[] =
        "{\"name\":\"gamma\",\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\",\"data\":[1,1]},"
        "{\"name\":\"top\",\"type\":\"tilelayer\",\"data\":[0,2]}]}";
    static const char GONE[] = "{\"tab\":\"MAP\",\"sprite\":99999,\"map\":\"delta\",\"mapLayer\":1,"
                               "\"sound\":256,\"brush\":[16,2,4],\"pattern\":-1}";
    static const char ODD[]  = "{\"sprite\":1.5,\"map\":7,\"mapLayer\":\"1\",\"sound\":\"9\","
                               "\"brush\":[3,2],\"pattern\":null}";
    const char       *chosen = "[st.sprSel, map.current(), st.mapLayer, st.sfxSel, st.sfxWave, "
                               "st.sfxVol, st.sfxFx, st.musSel].join()";
    dtr_console_t    *con;

    prv_write_project(
        "{\"code\": \"dist/main.js\", \"maps\": [\"a.json\", \"b.json\", \"c.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json", LEVEL_B);
    prv_save("c.json", LEVEL_C);
    // The host makes .dithr, where the settings go; there is no host here
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,alpha,0,0,0,5,0,0");

    // A sprite, the third map and its second layer, a sound, a brush and a pattern
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    (void)prv_js(con,
                 "mapFiles.showMap(2); st.mapLayer = 1; st.sprSel = 37; st.sfxSel = 9; "
                 "st.sfxWave = 3; st.sfxVol = 2; st.sfxFx = 4; st.musSel = 6; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "37,gamma,1,9,3,2,4,6");
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "37,gamma,1,9,3,2,4,6");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, map.width(), st.mapDirty].join()"), "3,2,false");

    // A pattern that only follows the music as it plays is not the one kept
    (void)prv_js(con, "st.musPlaying = true; st.musSel = 20; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"pattern\":6") != NULL);
    (void)prv_js(con, "st.musPlaying = false; st.musSel = 6; 0");
    // Another map chosen: its first layer, as it is shown when chosen
    (void)prv_js(con, "mapFiles.showMap(1); 0");
    prv_frames(con, 2);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "37,beta,0,9,3,2,4,6");
    prv_close(con);

    // What is no longer there, or is past what there can be, leaves the first chosen
    prv_save(".dithr/editor.json", GONE);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,alpha,0,0,0,5,0,0");
    prv_close(con);
    // And so does what is not a number or a name at all
    prv_save(".dithr/editor.json", ODD);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,alpha,0,0,0,5,0,0");
    prv_close(con);
    DTR_PASS();
}

// The sheet is scrolled to the sprite a project opens with
static void test_reopen_shows_the_sprite(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 1024);

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    (void)prv_js(con, "st.activeTab = 2; st.sprSel = 1920; 0");
    prv_frames(con, 2);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel, st.sprScrollY > 0].join()"),
                      "2,1920,true");
    // Only as it opens: the sheet stays where it is scrolled to after that
    (void)prv_js(con, "st.sprScrollY = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprScrollY"), "0");
    prv_close(con);
    DTR_PASS();
}

// A layer narrower than its map is put back by undoing a resize with its own row length
static void test_resize_undo_with_a_narrow_layer(void)
{
    dtr_console_t              *con;
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};

    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json",
             "{\"name\":\"narrow\",\"width\":4,\"height\":2,\"tileW\":8,\"tileH\":8,"
             "\"layers\":[{\"name\":\"ground\",\"type\":\"tilelayer\",\"width\":2,\"height\":2,"
             "\"data\":[1,2,3,4]}]}");
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    prv_map_tab(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + 'x' + map.height()"), "4x2");

    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "3");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + 'x' + map.height()"), "3x2");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.width() + 'x' + map.height()"), "4x2");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "map.get(0, 0, 0) + ',' + map.get(1, 0, 0) + ',' + "
                             "map.get(0, 1, 0) + ',' + map.get(1, 1, 0)"),
                      "1,2,3,4");
    prv_close(con);
    DTR_PASS();
}

/*
 * The map as drawn: tile id 2 of a cart with 16 pixel tiles and no sheet on disk is the
 * sprite whose image is at x 16 to 31 of the sheet, at zoom 1, which the engine draws,
 * and zoomed, which the editor draws
 */
static void test_map_draw_shows_the_tile_the_game_draws(void)
{
    static const char *const COUNT =
        "globalThis.drawn = 0; const orig = map.draw; "
        "map.draw = (...a) => { globalThis.drawn++; return orig(...a); }; 0";
    dtr_console_t *con;
    int            view[4];

    con = prv_open();
    prv_map_tab(con);
    (void)prv_js(con, COUNT);
    prv_frames(con, 2);
    DTR_ASSERT(SDL_atoi(prv_js(con, "globalThis.drawn")) > 0);
    prv_close(con);

    con = prv_open_project(
        "{\"code\": \"dist/main.js\", \"sprites\": {\"tileW\": 16, \"tileH\": 16}}");
    prv_map_tab(con);
    (void)prv_js(con,
                 "for (let y = 0; y < 16; y++) for (let x = 16; x < 32; x++) gfx.sset(x, y, 5); "
                 "map.set(0, 0, 2, 0); map.set(1, 0, 1, 0); 0");
    (void)prv_js(con, COUNT);
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    DTR_ASSERT(SDL_atoi(prv_js(con, "globalThis.drawn")) > 0);

    // The game draws sprite 1 for tile id 2: the lit cell is the first one, 16 pixels wide
    DTR_ASSERT_EQ_INT(
        con->graphics->framebuffer[(view[1] + 8) * con->graphics->width + view[0] + 8], 5);
    DTR_ASSERT_EQ_INT(
        con->graphics->framebuffer[(view[1] + 8) * con->graphics->width + view[0] + 15], 5);
    DTR_ASSERT(con->graphics->framebuffer[(view[1] + 8) * con->graphics->width + view[0] + 24] !=
               5);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetW() / 16 + ',' + (gfx.sget(16, 0) === 5)"), "8,true");

    // Zoomed in, the editor draws the tiles itself, and the same ones
    (void)prv_js(con, "st.mapZoom = 2; globalThis.drawn = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "globalThis.drawn"), "0");
    DTR_ASSERT_EQ_INT(
        con->graphics->framebuffer[(view[1] + 20) * con->graphics->width + view[0] + 20], 5);
    DTR_ASSERT(con->graphics->framebuffer[(view[1] + 20) * con->graphics->width + view[0] + 40] !=
               5);
    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Tiles that are not 8 by 8
// ------------------------------------------------------------------

/*
 * Write a project whose sprites are tile_w by tile_h pixels, on a blank .hex
 * sheet of sheet_w by sheet_h.
 */
static void prv_write_tiled(int tile_w, int tile_h, int sheet_w, int sheet_h)
{
    char   cart[256];
    char  *hex;
    size_t len;

    snprintf(cart,
             sizeof(cart),
             "{\"code\": \"dist/main.js\", \"sprites\": {\"sheet\": \"sprites.hex\", "
             "\"tileW\": %d, \"tileH\": %d, \"sheetW\": %d, \"sheetH\": %d}}",
             tile_w,
             tile_h,
             sheet_w,
             sheet_h);
    prv_write_project(cart);
    len = (size_t)sheet_w * (size_t)sheet_h * 2;
    hex = (char *)SDL_malloc(len + 1);
    DTR_ASSERT_NOT_NULL(hex);
    SDL_memset(hex, '0', len);
    hex[len] = '\0';
    prv_save("sprites.hex", hex);
    SDL_free(hex);
}

// Start the editor on such a project
static dtr_console_t *prv_open_tiled(int tile_w, int tile_h, int sheet_w, int sheet_h)
{
    prv_write_tiled(tile_w, tile_h, sheet_w, sheet_h);
    return prv_open_written();
}

// The sizes tried: square 16 and a size that does not divide the sheet
static const int TILED[][4] = {{16, 16, 64, 64}, {12, 8, 50, 32}};

// Picking a tile of the picker paints the tile id the engine draws as that picture
static void test_map_tile_ids_follow_the_tile_size(void)
{
    enum { PICKED = 5 };
    size_t idx;

    for (idx = 0; idx < sizeof(TILED) / sizeof(TILED[0]); ++idx) {
        const int      tile_w = TILED[idx][0];
        const int      tile_h = TILED[idx][1];
        dtr_console_t *con    = prv_open_tiled(tile_w, tile_h, TILED[idx][2], TILED[idx][3]);
        int            view[4];
        int            pick_x;
        int            pick_y;
        char           code[400];

        prv_map_tab(con);
        prv_frames(con, 1);
        prv_area(con, "mapView", view);

        // The sheet strip shows the sheet's tiles in its own columns
        prv_strip_cell(con, "mapTiles", PICKED, &pick_x, &pick_y);
        prv_click(con, pick_x, pick_y);
        DTR_ASSERT_EQ_INT(SDL_atoi(prv_js(con, "st.mapTile")), PICKED);

        // A cell of the map is one tile wide and high
        prv_click(con, view[0] + tile_w + tile_w / 2, view[1] + 2 * tile_h + tile_h / 2);
        snprintf(code,
                 sizeof(code),
                 "let n = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) "
                 "n += map.get(x, y, 0) ? 1 : 0; n + ',' + map.get(1, 2, 0)");
        DTR_ASSERT_EQ_STR(prv_js(con, code), "1,6");

        // The image of the picked tile is the one the map shows, in the strip and at zoom 1
        snprintf(code,
                 sizeof(code),
                 "const TW = %d, TH = %d; "
                 "const sx = (st.mapTile %% Math.floor(gfx.sheetW() / TW)) * TW; "
                 "const sy = Math.floor(st.mapTile / Math.floor(gfx.sheetW() / TW)) * TH; "
                 "for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) "
                 "gfx.sset(sx + x, sy + y, 5); 0",
                 tile_w,
                 tile_h);
        (void)prv_js(con, code);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_INT(con->graphics->framebuffer[pick_y * con->graphics->width + pick_x], 5);
        DTR_ASSERT_EQ_INT(
            con->graphics->framebuffer[(view[1] + 2 * tile_h + tile_h / 2) * con->graphics->width +
                                       view[0] + tile_w + tile_w / 2],
            5);

        // Zoomed in and scrolled, a click is on the cell under it, a tile of 2 by 2 pixels each
        (void)prv_js(con, "st.mapZoom = 2; st.mapCamX = 1; st.mapCamY = 2; 0");
        prv_frames(con, 1);
        prv_click(con, view[0] + 3 * 2 * tile_w + tile_w, view[1] + 2 * 2 * tile_h + tile_h);
        DTR_ASSERT_EQ_STR(prv_js(con,
                                 "map.get(4, 4, 0) + ',' + map.get(3, 4, 0) + ',' + "
                                 "map.get(4, 3, 0) + ',' + map.get(5, 4, 0)"),
                          "6,0,0,0");
        prv_close(con);
    }
    DTR_PASS();
}

// Press a row of a list, at its text
static void prv_click_row(dtr_console_t *con, const char *area, int row)
{
    int list[4];
    int line;

    prv_area(con, area, list);
    line = SDL_atoi(prv_js(con, "uikit.size.line"));
    prv_click(con, list[0] + 30, list[1] + row * line + line / 2);
    prv_frames(con, 2);
}

// The map shown, and the project's maps
#define MAPS_NOW "[map.current(), map.list().join('/')].join()"

// MAPS: a press shows a map; its menu and buttons make, copy, name and delete one
static void test_maps_pane(void)
{
    dtr_console_t *con;

    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\", \"b.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json",
             "{\"name\":\"beta\",\"width\":5,\"height\":4,\"tileW\":8,\"tileH\":8,"
             "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\","
             "\"data\":[7,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]}]}");
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "alpha,alpha/beta");

    // An edit is written before the other map shows
    (void)prv_js(con, "map.set(0, 1, 6, 0); st.mapDirty = true; 0");
    prv_click_row(con, "mapList", 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.width(), st.mapDirty].join()"),
                      "beta,5,false");
    DTR_ASSERT(strstr(prv_json_file("a.json"), "[1,2,3,6,0,4]") != NULL);

    // Rename, in the menu: the file keeps its name. One that is taken is not taken
    prv_click_button(con, "mapMaps:more");
    prv_click_button(con, "mapMaps:more:menu:0");
    prv_frames(con, 2);
    prv_type(con, "alpha");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "alpha,0,0,There is a map alpha");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "cave");
    prv_click_button(con, "tabAsk:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "cave,alpha/cave");
    DTR_ASSERT(strstr(prv_file("b.json"), "\"cave\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"b.json\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), map.get(0, 0, 0)].join()"), "5,7");

    // Duplicate: the same tiles under another name, in a file of its own
    prv_click_button(con, "mapMaps:more");
    prv_click_button(con, "mapMaps:more:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "cave_copy,alpha/cave/cave_copy");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), map.get(0, 0, 0)].join()"), "5,7");
    DTR_ASSERT(strstr(prv_file("cave_copy.json"), "\"cave_copy\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"cave_copy.json\"") != NULL);

    // + NEW, with the size set by the steppers of the pop-up
    prv_click_button(con, "mapNew");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:w:minus");
    prv_click_button(con, "tabAsk:h:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "map_3,63,65,");
    prv_click_button(con, "tabAsk:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.width(), map.height()].join()"),
                      "map_3,63,65");

    // Delete asks first, and takes the file and its line in cart.json
    prv_click_button(con, "mapMaps:more");
    prv_click_button(con, "mapMaps:more:menu:3");
    prv_frames(con, 2);
    prv_click_button(con, "tabSure:0");
    DTR_ASSERT(prv_project_has("map_3.json"));
    prv_click_button(con, "mapMaps:more");
    prv_click_button(con, "mapMaps:more:menu:3");
    prv_frames(con, 2);
    prv_click_button(con, "tabSure:1");
    prv_frames(con, 2);
    DTR_ASSERT(!prv_project_has("map_3.json"));
    DTR_ASSERT(strstr(prv_file("cart.json"), "map_3") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "cave_copy,alpha/cave/cave_copy");

    // ... but never the last one
    (void)prv_js(con, "mapFiles.deleteMap(); mapFiles.deleteMap(); mapFiles.deleteMap(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.list().length"), "1");
    DTR_ASSERT(strstr(prv_file("cart.json"), prv_js(con, "currentLevelFile()")) != NULL);
    prv_close(con);
    DTR_PASS();
}

// A map of two tiles by one with a name, for a file
#define NAMED_MAP(name)                                                                            \
    "{\"name\":\"" name "\",\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"                     \
    "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[5,0]}]}"

// MAP SETTINGS has the map that the game starts on, which cart.json keeps by its file
static void test_start_map(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char    *form = "String(tabAsk.shownForm()?.starts)";
    dtr_host_t    *host;
    dtr_console_t *con;

    prv_write_project("{\n  \"code\": \"dist/main.js\",\n"
                      "  \"maps\": [\"a.json\", \"b.json\", \"c.json\"],\n"
                      "  \"title\": \"T\"\n}\n");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", NAMED_MAP("two"));
    prv_save("c.json", NAMED_MAP("three"));
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);

    // The first map is where a game starts when nothing is said: that cannot be turned off
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, form), "true");
    prv_click_button(con, "tabAsk:start:1");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "true");
    prv_click_button(con, "tabAsk:cancel");

    // Another is turned on, and nothing is written before APPLY
    prv_click_row(con, "mapList", 1);
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, form), "false");
    prv_click_button(con, "tabAsk:start:0");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "true");
    DTR_ASSERT(strstr(prv_file("cart.json"), "startMap") == NULL);
    prv_click_button(con, "tabAsk:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{\n  \"code\": \"dist/main.js\",\n"
                      "  \"maps\": [\"a.json\", \"b.json\", \"c.json\"],\n"
                      "  \"startMap\": \"b.json\",\n"
                      "  \"title\": \"T\"\n}\n");
    DTR_ASSERT_EQ_STR(prv_js(con, "[startOfShown().on, st.msg].join()"),
                      "true,The game starts on two");
    // APPLY with nothing changed writes nothing
    (void)prv_js(con, "mapFiles.startOn(true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "The game starts on two");

    // It goes by the map's file: another name for the map changes nothing, for the file it does
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.renameMap('cave')"), "");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"b.json\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('b.json'), fileOps.renameTo('d.json'))"), "");
    DTR_ASSERT(strstr(prv_file("cart.json"), "[\"a.json\", \"d.json\", \"c.json\"]") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"d.json\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "startOfShown().on"), "true");
    // ... and the file of another map leaves it alone
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('c.json'), fileOps.renameTo('e.json'))"), "");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"d.json\"") != NULL);
    prv_close(con);

    // The game starts there, and so does the editor
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "cave");
    (void)prv_js(con, "mapFiles.showMap(2); dev.play(); 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "[map.current(), map.list().join('/')].join()"),
                      "cave,one/cave/three");
    dtr_host_destroy(host);

    // Deleted, another map leaves it alone; deleted itself, the game starts on the first again
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "mapFiles.showMap(0); mapFiles.deleteMap(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), startOfShown().on].join()"), "cave,true");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"d.json\"") != NULL);
    (void)prv_js(con, "mapFiles.showMap(1); mapFiles.startOn(true); 0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"e.json\"") != NULL);
    (void)prv_js(con, "mapFiles.deleteMap(); 0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "startMap") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Deleted three: the game starts on cave now");
    prv_close(con);

    // OFF on one that is not the first: the game starts on the first again
    prv_write_project("{\"maps\": [\"a.json\", \"b.json\"], \"startMap\": \"b.json\"}");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", NAMED_MAP("two"));
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "two");
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:start:1");
    prv_click_button(con, "tabAsk:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{\"maps\": [\"a.json\", \"b.json\"]}");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "The game starts on one");
    // A cart.json with edits that are not saved is not written, and the pop-up says so
    (void)prv_js(con, "openFile('cart.json'); st.activeTab = 0; 0");
    prv_frames(con, 1);
    prv_type(con, " ");
    prv_map_tab(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.startOn(true)"), "cart.json could not be written");
    DTR_ASSERT_EQ_STR(prv_js(con, "startOfShown().on"), "false");
    prv_close(con);

    // One that is not in maps is a problem
    prv_write_project("{\"maps\": [\"a.json\"],\n\"startMap\": \"z.json\"}");
    prv_save("a.json", NAMED_MAP("one"));
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "problems.problems().filter(p => p.level === 'warning')"
                             ".map(p => [p.line, p.col, p.text].join(':')).join('|')"),
                      "2:13:startMap, z.json, is not in maps: the game starts on the first map");
    prv_close(con);
    DTR_PASS();
}

// The map's layer 0 in a file of the project
#define TILES_IN(path) "JSON.parse(fileio.readText('" path "')).layers[0].data.join()"

// A start map that cannot be shown, or shares its name, puts no map in another's file
static void test_start_map_keeps_files(void)
{
    dtr_console_t *con;

    // Its file is not a map: the first is shown, and edited in its own file
    prv_write_project("{\"maps\": [\"a.json\", \"b.json\"], \"startMap\": \"b.json\"}");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", "not a map");
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.list().length, startRow()].join()"),
                      "one,1,1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"),
                      "Could not load b.json: the editor will not save over it");
    (void)prv_js(con, "map.set(1, 0, 9); st.mapDirty = true; saveMapToDisk(true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.renameMap('uno')"), "");
    DTR_ASSERT_EQ_STR(prv_js(con, TILES_IN("a.json")), "5,9");
    DTR_ASSERT_EQ_STR(prv_file("b.json"), "not a map");
    DTR_ASSERT_EQ_STR(prv_js(con, "files.maps.join()"), "a.json,b.json");
    prv_close(con);

    // It has the name of another: the first of the two is shown, as its file is the one found
    prv_write_project("{\"maps\": [\"a.json\", \"b.json\", \"c.json\"],"
                      " \"startMap\": \"c.json\"}");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", NAMED_MAP("same"));
    prv_save("c.json",
             "{\"name\":\"same\",\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
             "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[6,0]}]}");
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.get(0, 0), currentLevelFile(), startRow()].join()"),
                      "5,b.json,2");
    (void)prv_js(con, "map.set(1, 0, 9); st.mapDirty = true; saveMapToDisk(true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, TILES_IN("b.json")), "5,9");
    DTR_ASSERT_EQ_STR(prv_js(con, TILES_IN("c.json")), "6,0");
    prv_close(con);
    DTR_PASS();
}

// The start map is told by its file when cart.json lists the maps in another order than they
// were loaded in
static void test_start_map_after_cart_edit(void)
{
    dtr_console_t *con;

    prv_write_project("{\"maps\": [\"a.json\", \"b.json\", \"c.json\"]}");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", NAMED_MAP("two"));
    prv_save("c.json", NAMED_MAP("three"));
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "mapFiles.showMap(2); 0");

    // One fewer is listed
    prv_save("cart.json", "{\"maps\": [\"b.json\", \"c.json\"]}");
    (void)prv_js(con, "openFile('cart.json'); loadProjectFiles(); resetLevelFiles(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[startRow(), startOfShown().on].join()"), "1,false");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.startOn(true)"), "");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{\"maps\": [\"b.json\", \"c.json\"],\"startMap\": \"c.json\"}");
    DTR_ASSERT_EQ_STR(prv_js(con, "[startRow(), startOfShown().on, st.msg].join()"),
                      "2,true,The game starts on three");
    // Back to the first, nothing is said of it
    (void)prv_js(con, "map.load('two'); mapFiles.startOn(true); 0");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{\"maps\": [\"b.json\", \"c.json\"]}");
    // The one that is not listed cannot be it
    (void)prv_js(con, "map.load('one'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.startOn(true)"), "cart.json does not list it");

    // Another order: the first listed is what the game starts on, with no startMap
    prv_save("cart.json", "{\"maps\": [\"c.json\", \"a.json\", \"b.json\"]}");
    (void)prv_js(con, "loadProjectFiles(); resetLevelFiles(); map.load('three'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(startOfShown()) + startRow()"),
                      "{\"on\":true,\"first\":true}2");
    (void)prv_js(con, "map.load('two'); mapFiles.startOn(true); 0");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"startMap\": \"b.json\"") != NULL);
    prv_close(con);

    // Its file is renamed when cart.json has it in other letters, where the disk takes that
    prv_write_project("{\"maps\": [\"a.json\", \"B.json\"], \"startMap\": \"B.json\"}");
    prv_save("a.json", NAMED_MAP("one"));
    prv_save("b.json", NAMED_MAP("two"));
    if (prv_project_has("B.json")) {
        con = prv_open_written();
        DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('b.json'), fileOps.renameTo('d.json'))"),
                          "");
        DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                          "{\"maps\": [\"a.json\", \"d.json\"], \"startMap\": \"d.json\"}");
        prv_close(con);
    }
    DTR_PASS();
}

// setStartMap changes nothing else in a cart.json
static void test_cart_json_start_map(void)
{
    dtr_console_t *con = prv_open();

    // New, it is after maps; with no maps, at the end
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setStartMap('{\"maps\": [], \"b\": 1}', 'x')"),
                      "{\"maps\": [],\"startMap\": \"x\", \"b\": 1}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setStartMap('{\"b\": 1}', 'x')"),
                      "{\"b\": 1,\"startMap\": \"x\"}");
    // Taken out of the start, the middle and the end, and as the only one
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setStartMap('{ \"startMap\": \"x\", \"b\": 1 }', '')"),
                      "{ \"b\": 1 }");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setStartMap('{\"a\": 1, \"startMap\": \"x\", \"b\": 1}', '')"),
        "{\"a\": 1, \"b\": 1}");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setStartMap('{\\n  \"a\": 1,\\n  \"startMap\": \"x\"\\n}', '')"),
        "{\n  \"a\": 1\n}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setStartMap('{ \"startMap\": \"x\" }', '')"), "{}");
    // Of two, both; and with none, nothing
    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setStartMap('{\"startMap\": 1, \"b\": 2, \"startMap\": \"x\"}', '')"),
        "{\"b\": 2}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setStartMap('{ \"b\": 2 }', '')"), "{ \"b\": 2 }");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(jsonEdit.setStartMap('[1]', 'x'))"), "null");
    prv_close(con);
    DTR_PASS();
}

/*
 * Deleting a map leaves each of the others with its own file: the ones with no name, which are
 * called by their slot, and two of one name, of which the first is the one shown
 */
static void test_map_delete_keeps_files(void)
{
    static const char NAMELESS[] =
        "{\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[5,0]}]}";
    static const char NAMELESS_2[] =
        "{\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[6,0]}]}";
    static const char SAME[] =
        "{\"name\":\"same\",\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[5,0]}]}";
    static const char SAME_2[] =
        "{\"name\":\"same\",\"width\":2,\"height\":1,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"only\",\"type\":\"tilelayer\",\"data\":[6,0]}]}";
    dtr_console_t *con;

    prv_write_project("{\"code\": \"dist/main.js\","
                      " \"maps\": [\"a.json\", \"b.json\", \"map_1.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json", NAMELESS);
    prv_save("map_1.json", NAMELESS_2);
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "alpha,alpha/map_1/map_2");
    (void)prv_js(con, "mapFiles.deleteMap(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, MAPS_NOW), "map_0,map_0/map_1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.get(0, 0, 0), currentLevelFile()].join()"), "5,b.json");
    (void)prv_js(con, "mapFiles.showMap(1); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.get(0, 0, 0), currentLevelFile()].join()"), "6,map_1.json");
    DTR_ASSERT_EQ_STR(prv_file("map_1.json"), NAMELESS_2);
    prv_close(con);

    prv_write_project("{\"code\": \"dist/main.js\","
                      " \"maps\": [\"b.json\", \"map_1.json\", \"a.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json", SAME);
    prv_save("map_1.json", SAME_2);
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "mapFiles.showMap(2); mapFiles.deleteMap(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.get(0, 0, 0), currentLevelFile()].join()"), "5,b.json");
    prv_close(con);

    // A file that is not a map is not shown in the place of the one deleted, nor counted
    prv_write_project("{\"code\": \"dist/main.js\","
                      " \"maps\": [\"a.json\", \"b.json\", \"map_1.json\"]}");
    prv_save("a.json", LEVEL_A);
    prv_save("b.json", "not a map");
    prv_save("map_1.json", SAME_2);
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "mapFiles.deleteMap(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.get(0, 0, 0)].join()"), "same,6");
    (void)prv_js(con, "mapFiles.deleteMap(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "same");
    DTR_ASSERT_EQ_STR(prv_file("map_1.json"), SAME_2);
    DTR_ASSERT_EQ_STR(prv_file("b.json"), "not a map");
    prv_close(con);
    DTR_PASS();
}

#define LAYERS_NOW "[st.mapLayer, map.layers().join('/')].join()"

// LAYERS lists the layer drawn last at the top; what is done to them can be undone
static void test_layers_pane(void)
{
    dtr_console_t *con = prv_open_level("alpha", 8, 8);
    int            list[4];
    int            line;

    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "map.set(2, 2, 5, 0); 0");
    prv_click_button(con, "mapLayerNew");
    prv_click_button(con, "mapLayerNew:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "1,ground/Layer 2");

    // The second row is the first layer
    prv_click_row(con, "mapLayerList", 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapLayer"), "0");

    // Its dot hides it, and does not choose it
    prv_click_button(con, "mapLayerDot:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapLayer, st.mapLayerVis[1]].join()"), "0,false");
    prv_click_button(con, "mapLayerDot:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapLayerVis[1]"), "true");

    // Duplicate goes over the layer, with its tiles, and is chosen
    prv_click_button(con, "mapLayers:more");
    prv_click_button(con, "mapLayers:more:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "1,ground/ground 2/Layer 2");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(2, 2, 1)"), "5");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join('/')"), "ground/Layer 2");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join('/') + map.get(2, 2, 1)"),
                      "ground/ground 2/Layer 25");
    // Undone with another layer chosen, that one stays chosen
    (void)prv_js(con, "st.mapLayer = 2; 0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "1,ground/Layer 2");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "1,ground/ground 2/Layer 2");

    // Move up, in the menu: the layer stays chosen; undone, it is back
    prv_click_row(con, "mapLayerList", 1);
    prv_click_button(con, "mapLayers:more");
    prv_click_button(con, "mapLayers:more:menu:2");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "2,ground/Layer 2/ground 2");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, LAYERS_NOW), "1,ground/ground 2/Layer 2");

    // Dragged: the bottom row to the top
    prv_area(con, "mapLayerList", list);
    line = SDL_atoi(prv_js(con, "uikit.size.line"));
    prv_drag(con, list[0] + 30, list[1] + 2 * line + line / 2, list[0] + 30, list[1] + 1);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join('/')"), "ground 2/Layer 2/ground");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.get(2, 2, 0), map.get(2, 2, 1), map.get(2, 2, 2)].join()"),
                      "5,0,5");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "true");
    prv_close(con);
    DTR_PASS();
}

// The view scrolls past the end of the map, and what lies over it takes its own presses
static void test_map_view_overlays(void)
{
    dtr_console_t *con = prv_open_level("wide", 60, 50);
    int            view[4];
    int            mini[4];

    prv_map_tab(con);
    (void)prv_js(con, "st.mapZoom = 2; st.mapTile = 3; st.mapTool = 0; 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);

    // A drag on the minimap goes along, and paints nothing, also where it leaves the minimap
    prv_area(con, "mapMinimap", mini);
    prv_drag(con, mini[0] + 2, mini[1] + 2, mini[0] + mini[2] - 1, mini[1] + mini[3] - 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX > 30, st.mapCamY > 30].join()"), "true,true");
    // The end of the map is in the middle of the view, and no further
    (void)prv_js(con, "st.mapCamX = 999; st.mapCamY = 999; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(
        SDL_atoi(prv_js(con, "Math.round((60 - st.mapCamX) * 16 / areas.mapView.w * 10)")), 5);
    DTR_ASSERT_EQ_INT(
        SDL_atoi(prv_js(con, "Math.round((50 - st.mapCamY) * 16 / areas.mapView.h * 10)")), 5);
    // A press past the end paints nothing
    prv_click(con, view[0] + view[2] * 3 / 4, view[1] + view[3] / 4);

    // The stepper of the zoom
    prv_click_button(con, "mapZoom:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "3");
    // ... typed into: the press that ends the typing does not paint either
    (void)prv_js(con, "st.mapCamX = 0; st.mapCamY = 0; 0");
    prv_click_button(con, "mapZoom:value");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "2");
    prv_click(con, view[0] + 100, view[1] + 100);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "2");
    DTR_ASSERT_EQ_STR(prv_js(con, "[mapHist.undoStack.length, st.mapDirty].join()"), "0,false");

    // The next press does, and goes on under the zoom, where it began on the map
    prv_drag(con, view[0] + 100, view[1] + 8, view[0] + view[2] - 8, view[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapHist.undoStack.length"), "1");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(Math.floor((areas.mapView.w - 9) / 16), 0, 0)"), "4");

    // A rectangle that ends under the minimap is drawn as it is let go
    (void)prv_js(con, "st.mapTool = 3; 0");
    prv_frames(con, 1);
    prv_area(con, "mapMinimap", mini);
    prv_drag(con, mini[0] - 60, mini[1] - 60, mini[0] + 20, mini[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "[mapHist.undoStack.length, st.mapRectAnchor].join()"), "2,");
    prv_close(con);
    DTR_PASS();
}

// What each tab says when it has nothing to show, and the button that mends it
static void test_empty_states(void)
{
    dtr_console_t *con  = prv_open();
    const char    *said = "uikit.emptyShown().join('|')";
    int            lanes[4];

    // No file is open: nothing is typed, and the button gives the files the keys
    prv_ctrl(con, SDL_SCANCODE_W);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "No file is open");
    prv_type(con, "x");
    prv_ctrl(con, SDL_SCANCODE_D);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf.length, st.buf[0], st.dirty].join()"), "1,,false");
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sideShut"), "true");
    prv_click_button(con, "codeNone");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideShut, filesPane.filesFocused()].join()"), "false,true");
    (void)prv_js(con, "openFile('src/main.ts'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "");

    // Nothing is found: the switch that keeps the matches out can be turned off there
    prv_ctrl(con, SDL_SCANCODE_F);
    prv_frames(con, 2);
    prv_type(con, "SCORE");
    prv_click_button(con, "search:case");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "No matches for \"SCORE\"");
    prv_click_button(con, "search:nomatch");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[searchPane.searchQuery().matchCase, searchPane.searchFound().matches > 0]"),
        "false,true");
    DTR_ASSERT_EQ_STR(prv_js(con, said), "");
    // ... and the same with whole words
    prv_click_button(con, "search:word");
    (void)prv_js(con, "searchPane.searchFor('scor'); 0");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "No matches for \"scor\"");
    prv_click_button(con, "search:nomatch");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[searchPane.searchQuery().word, searchPane.searchFound().matches > 0]"),
        "false,true");
    // With no switch to blame there is no button
    prv_click_button(con, "search:case");
    (void)prv_js(con, "searchPane.searchFor('zebra'); delete areas['search:nomatch']; 0");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "No matches for \"zebra\"");
    DTR_ASSERT_EQ_STR(prv_js(con, "'search:nomatch' in areas"), "false");

    // A sound with no notes, until it has one
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "Sound 000 is empty");
    prv_tap(con, SDL_SCANCODE_Z);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "");

    // A song with no sounds; a click on a lane, where the line is, puts one there
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "No pattern plays a sound yet");
    // It is said once: the lanes say that they are empty only when another is not
    (void)prv_js(con,
                 "globalThis.printed = []; { const print = gfx.print; gfx.print = (...args) =>"
                 " { printed.push(args[0]); return print(...args); }; } 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "printed.filter((text) => text === 'Empty').length"), "0");
    prv_area(con, "musLanes", lanes);
    prv_click(con, lanes[0] + lanes[2] / 2, lanes[1] + 10);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "");
    (void)prv_js(con, "printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "printed.filter((text) => text === 'Empty').length"), "3");
    prv_close(con);
    DTR_PASS();
}

// A project with no map has none until it is asked for, and the first one has a file of its own
static void test_project_without_a_map(void)
{
    dtr_console_t *con     = prv_open();
    const char    *said    = "uikit.emptyShown().join('|')";
    const char    *handles = "[areas['divider:left'].w, areas['divider:right'].w].join()";

    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), st.mapDirty].join()"), "0,false");
    DTR_ASSERT_EQ_STR(prv_js(con, said), "This project has no map");
    // There are no columns at its sides, so no edges to drag
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "0,0");
    // The keys of the tab do nothing, and the help has a card for it
    prv_tap(con, SDL_SCANCODE_EQUALS);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.list().length"), "0");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/1 MAP");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);

    prv_click_button(con, "mapNone");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MAP_FORM), "map_0,64,64,");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.width(), map.height()].join()"),
                      "map_0,64,64");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(fileio.readText('cart.json')).maps.join()"),
                      "map.json");
    DTR_ASSERT(strstr(prv_json_file("map.json"), "\"name\":\"map_0\"") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "");
    // With a map the columns are there, and their edges
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "4,4");
    prv_close(con);

    // One whose map is there but is no map says that, and leaves the file as it is
    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json", "<<<<<<< mine");
    con = prv_open_written();
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, said), "a.json could not be loaded");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_file("a.json"), "<<<<<<< mine");
    // A new map goes in a file beside it, and is there when the project is opened again
    prv_click_button(con, "mapNone");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 3);
    (void)prv_js(con, "map.set(1, 1, 7); st.mapDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_file("a.json"), "<<<<<<< mine");
    prv_close(con);
    con = prv_open_written();
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), map.get(1, 1), files.maps.length].join()"),
                      "64,7,2");
    prv_close(con);
    DTR_PASS();
}

/** Make a map from the Map tab's button, with the name it is offered. */
static void prv_first_map(dtr_console_t *con)
{
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 3);
    prv_click_button(con, "mapNone");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 3);
}

/** A map file of 8x8 tiles, all of them `tile`, named `name` unless it is NULL. */
static void prv_save_small_map(const char *path, const char *name, int tile)
{
    char text[640];
    int  len;

    len = snprintf(text, sizeof(text), "{");
    if (name != NULL) {
        len += snprintf(text + len, sizeof(text) - (size_t)len, "\"name\":\"%s\",", name);
    }
    len += snprintf(text + len,
                    sizeof(text) - (size_t)len,
                    "\"width\":8,\"height\":8,\"layers\":[{\"name\":\"a\",\"type\":"
                    "\"tilelayer\",\"data\":[");
    for (int idx = 0; idx < 64; ++idx) {
        len += snprintf(text + len, sizeof(text) - (size_t)len, "%s%d", idx > 0 ? "," : "", tile);
    }
    (void)snprintf(text + len, sizeof(text) - (size_t)len, "]}]}");
    prv_save(path, text);
}

/** Open the project as written, with the files changed on disk told through `changes`. */
static dtr_console_t *prv_open_watched(void)
{
    dtr_console_t *con = prv_open_written();

    (void)prv_js(con, "globalThis.changes = []; dev.fileChanges = () => changes.splice(0); 0");
    return con;
}

// A map is in the slot its file is listed at, and no map is saved over another's file
static void test_first_map_and_its_file(void)
{
    const char    *slots = "[map.list().map(String).join('|'), files.maps.join('|')].join()";
    dtr_console_t *con;

    // The file listed is not there: the new map is that file's, in its slot
    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    con = prv_open_watched();
    prv_first_map(con);
    DTR_ASSERT_EQ_STR(prv_js(con, slots), "map_0,a.json");
    // ... so that a change on disk is the one seen, and not written over by the next edit
    prv_save_small_map("a.json", "map_0", 5);
    (void)prv_js(con, "changes.push('a.json'); 0");
    DTR_ASSERT(prv_until(con, "map.width() === 8"));
    (void)prv_js(con, "map.set(0, 0, 6); st.mapDirty = true; 0");
    DTR_ASSERT(prv_until(con, "!st.mapDirty"));
    DTR_ASSERT(strstr(prv_json_file("a.json"), "[6,5,5") != NULL);
    prv_close(con);

    // The file listed is broken: the name it will have once it is mended is not given to another
    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json", "<<<<<<< mine");
    con = prv_open_watched();
    prv_first_map(con);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "map_1");
    prv_save_small_map("a.json", NULL, 5);
    (void)prv_js(con, "changes.push('a.json'); 0");
    DTR_ASSERT(prv_until(con, "map.list()[0] === 'map_0'"));
    (void)prv_js(con, "map.set(1, 1, 7); st.mapDirty = true; 0");
    DTR_ASSERT(prv_until(con, "!st.mapDirty"));
    DTR_ASSERT(strstr(prv_json_file("a.json"), "[5,5,5") != NULL);
    // Mended with the name of the other, it is not loaded, nor written over
    prv_save("a.json", "<<<<<<< mine");
    (void)prv_js(con, "changes.push('a.json'); 0");
    DTR_ASSERT(prv_until(con, "st.msg.includes('Could not load a.json')"));
    prv_save_small_map("a.json", "map_1", 5);
    (void)prv_js(con, "changes.push('a.json'); 0");
    DTR_ASSERT(prv_until(con, "st.msg.includes('another map is named map_1')"));
    // ... and not once cart.json is read again either
    prv_save(
        "cart.json",
        "{\"code\": \"dist/main.js\", \"maps\": [\"a.json\", \"map_1.json\"], \"title\": \"x\"}");
    (void)prv_js(con, "changes.push('cart.json'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "currentLevelFile()"), "map_1.json");
    (void)prv_js(con, "map.set(1, 1, 8); st.mapDirty = true; 0");
    DTR_ASSERT(prv_until(con, "!st.mapDirty"));
    DTR_ASSERT(strstr(prv_json_file("a.json"), "[5,5,5") != NULL);
    DTR_ASSERT(strstr(prv_json_file("map_1.json"), "\"width\":64") != NULL);
    prv_close(con);

    // A broken map.json that cart.json does not list is listed after the new map, in no slot yet
    prv_write_project("{\"code\": \"dist/main.js\"}");
    prv_save("map.json", "<<<<<<< mine");
    con = prv_open_watched();
    prv_first_map(con);
    DTR_ASSERT_EQ_STR(prv_js(con, slots), "map_1,map_1.json|map.json");
    prv_save_small_map("map.json", "old", 5);
    (void)prv_js(con, "changes.push('map.json'); 0");
    DTR_ASSERT(prv_until(con, "map.list().length === 2"));
    DTR_ASSERT_EQ_STR(prv_js(con, slots), "map_1|old,map_1.json|map.json");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), map.width()].join()"), "map_1,64");
    prv_close(con);

    // With no map shown, one that is mended is loaded, and cart.json is left as it is
    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\", \"b.json\"]}");
    prv_save("a.json", "<<<<<<< mine");
    prv_save("b.json", "<<<<<<< mine");
    con = prv_open_watched();
    prv_frames(con, 2);
    prv_save_small_map("b.json", "cave", 5);
    (void)prv_js(con, "changes.push('b.json'); 0");
    DTR_ASSERT(prv_until(con, "map.list()[1] === 'cave'"));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(fileio.readText('cart.json')).maps.join()"),
                      "a.json,b.json");
    prv_close(con);
    DTR_PASS();
}

// What could not be saved stays to be saved, with edits or without
static void test_failed_save_with_no_edits(void)
{
    dtr_console_t *con = prv_open();

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/sfx.json"));
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "[failedText().includes('sfx.json'), st.sfxDirty].join()"),
                      "true,true");
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/sfx.json"));
    DTR_ASSERT(prv_until(con, "failedText() === '' && !st.sfxDirty"));

    // A new map whose file cannot be made is not called made
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/map.json"));
    prv_first_map(con);
    prv_frames(con, 5);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[failedText().includes('map.json'), st.mapDirty, st.msg].join()"),
        "true,true,");
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/map.json"));
    DTR_ASSERT(prv_until(con, "failedText() === '' && !st.mapDirty"));
    DTR_ASSERT(strstr(prv_json_file("map.json"), "\"name\":\"map_0\"") != NULL);
    prv_close(con);
    DTR_PASS();
}

/*
 * A file that could not be saved stays on the status bar, with why, until it
 * is saved: by TRY AGAIN, or by the autosave once it can be.
 */
static void test_failed_save_stays(void)
{
    dtr_console_t *con;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    prv_save("notes/a.txt", "one\n");
    con = prv_open_written();
    (void)prv_js(con, "openFile('notes/a.txt'); 0");
    prv_frames(con, 1);
    prv_edit_code(con, "two");

    // A file has the place of its folder
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/notes/a.txt"));
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/notes"));
    prv_save("notes", "in the way");
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "failedText()"),
                      "Could not save notes/a.txt: its folder is not there");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, st.msg].join()"), "true,");
    // It is on every tab, and stays while it is so
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    prv_click_button(con, "saveAgain");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_js(con, "failedText()"), "notes/a.txt") != NULL);
    // Out of the way, it is saved
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/notes"));
    prv_click_button(con, "saveAgain");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[failedText(), st.dirty, st.msg].join('|')"),
                      "|false|Saved notes/a.txt");
    DTR_ASSERT_EQ_STR(prv_file("notes/a.txt"), "two\n");

    // An asset is tried again by itself
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/sfx.json"));
    (void)prv_js(con, "st.activeTab = 4; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_Z);
    DTR_ASSERT(prv_until(con, "failedText() !== ''"));
    DTR_ASSERT(strstr(prv_js(con, "failedText()"), "Could not save sfx.json") != NULL);
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/sfx.json"));
    DTR_ASSERT(prv_until(con, "failedText() === '' && !st.sfxDirty"));
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":0") != NULL);

    // Let go of, a file has nothing left to save
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/notes/a.txt"));
    DTR_ASSERT(SDL_RemovePath(EDITOR_UI_CART_DIR "/notes"));
    prv_save("notes", "in the way");
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_edit_code(con, "three");
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "failedText() !== ''"), "true");
    (void)prv_js(con, "st.dirty = false; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "failedText()"), "");
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/notes");
    prv_close(con);
    DTR_PASS();
}

// A colour of the theme at a pixel of the frame that the editor drew last
static bool prv_is_colour(dtr_console_t *con, int pos_x, int pos_y, const char *col)
{
    char code[128];

    snprintf(code, sizeof(code), "gfx.pget(%d, %d) === (%s)", pos_x, pos_y, col);
    return strcmp(prv_js(con, code), "true") == 0;
}

// The flags of the tiles, shown on the map: each flag in its colour, and the list of them
static void test_map_flags_shown(void)
{
    dtr_console_t *con    = prv_open_level("world", 60, 32);
    const char    *pink   = "mapFlags.flagInk(0)";
    const char    *orange = "mapFlags.flagInk(1)";
    const char    *state  = "[st.mapFlags, st.mapFlagMask, st.mapTool].join()";
    int            view[4];
    int            line[4];
    int            cell[4];
    int            pink_ink;
    int            inside;

    prv_map_tab(con);
    (void)prv_js(con, "st.mapZoom = 3; st.mapGridOn = false; st.mapTool = 0; 0");
    // Sprite 4 has flag 0, sprite 5 flag 8, sprite 6 flags 0 and 1, and sprite 7 has none
    (void)prv_js(con,
                 "gfx.fset(4, 1); gfx.fset(5, 0x100); gfx.fset(6, 3); gfx.fset(7, 0);"
                 "map.set(2, 2, 5); map.set(4, 2, 6); map.set(6, 2, 7); map.set(8, 2, 8); 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    pink_ink = SDL_atoi(prv_js(con, pink));
    cell[1]  = view[1] + 2 * 24;
    cell[2]  = 24;
    cell[3]  = 24;

    // How a tile is divided among its flags, and which of a sprite's flags are shown
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(mapFlags.flagBands(24, 1))"),
                      "[{\"x\":0,\"w\":24}]");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFlags.flagBands(8, 3).map((b) => b.x + ':' + b.w).join()"),
                      "0:2,2:3,5:3");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFlags.flagBands(4, 5).map((b) => b.x + ':' + b.w).join()"),
                      "0:2,2:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFlags.flagsIn(0x8105, 0xfffe).join()"), "2,8,15");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFlags.flagsIn(0x8105, 0).join()"), "");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[mapFlags.flagInk(8) === mapFlags.flagInk(0),"
                             " mapFlags.flagHollow(7), mapFlags.flagHollow(8)].join()"),
                      "true,false,true");

    // Nothing is marked until the switch is on
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,65535,0");
    DTR_ASSERT(!prv_is_colour(con, view[0] + 2 * 24, cell[1], pink));
    prv_click_button(con, "mapTools:flags");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,65535,0");

    // Flag 0: an edge round the tile and dots in it
    cell[0] = view[0] + 2 * 24;
    DTR_ASSERT(prv_is_colour(con, cell[0], cell[1], pink));
    DTR_ASSERT(prv_is_colour(con, cell[0] + 23, cell[1] + 23, pink));
    inside = prv_count_in(con->graphics->overlay, cell, pink_ink);
    DTR_ASSERT(inside > 92);
    DTR_ASSERT(inside < 24 * 24 / 2);
    // Flag 8 has the same colour, and the edge alone
    cell[0] = view[0] + 4 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 92);
    // Two flags share the tile: the first has its left half
    cell[0] = view[0] + 6 * 24;
    DTR_ASSERT(prv_is_colour(con, cell[0], cell[1] + 5, pink));
    DTR_ASSERT(prv_is_colour(con, cell[0] + 11, cell[1], pink));
    DTR_ASSERT(prv_is_colour(con, cell[0] + 12, cell[1], orange));
    DTR_ASSERT(prv_is_colour(con, cell[0] + 23, cell[1] + 5, orange));
    // A tile whose sprite has no flag, and a cell with no tile, have no mark
    cell[0] = view[0] + 8 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);
    cell[0] = view[0] + 10 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);

    // The line at the foot of the view opens the list, and a press on it paints nothing
    prv_area(con, "mapFlagLine", line);
    DTR_ASSERT(line[2] > 0);
    DTR_ASSERT_EQ_INT(line[0], view[0]);
    DTR_ASSERT_EQ_INT(line[1] + line[3], view[1] + view[3]);
    prv_click(con, line[0] + 4, line[1] + line[3] / 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const v = areas.mapView; const size = 24;"
                             "return map.get(0, Math.floor((v.h - 4) / size)); })()"),
                      "0");
    // A flag picked there is no longer shown, and the list stays for the next
    prv_click_button(con, "mapFlagList:2");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,65534,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "true");
    cell[0] = view[0] + 2 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);
    // ... and the tile with two flags is the other's alone
    DTR_ASSERT(prv_is_colour(con, view[0] + 6 * 24, cell[1] + 5, orange));
    // Flag 8 is still shown: it is another flag with the same colour
    cell[0] = view[0] + 4 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 92);
    // ALL FLAGS shows them all, and none when all are shown
    prv_click_button(con, "mapFlagList:0");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,65535,0");
    prv_click_button(con, "mapFlagList:0");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,0,0");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);
    prv_click_button(con, "mapFlagList:10");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,256,0");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 92);
    // Esc closes the list, and the map is painted on again
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,256,0");
    prv_click(con, view[0] + 12 * 24 + 5, view[1] + 6 * 24 + 5);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(12, 6)"), "1");
    // A list left open on the way to another tab is not open on the way back
    prv_click(con, line[0] + 4, line[1] + line[3] / 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "true");
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "false");
    prv_map_tab(con);
    (void)prv_js(con, "st.mapZoom = 3; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "false");

    // The tiles of a selection that is being moved have their own flags, over the map's
    // (it is three rows, so that its outline is not on the row looked at)
    (void)prv_js(con,
                 "st.mapFlagMask = 0xffff;"
                 "(() => { const tiles = new Int32Array(33); tiles[12] = 8; tiles[20] = 5;"
                 " st.mapSelFloat = { x: 1, y: 1, w: 11, h: 3, tiles }; })(); 0");
    prv_frames(con, 2);
    cell[0] = view[0] + 2 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);
    cell[0] = view[0] + 10 * 24;
    DTR_ASSERT(prv_count_in(con->graphics->overlay, cell, pink_ink) > 92);
    // ... and where it has no tile, the map's tile shows with its flags
    cell[0] = view[0] + 4 * 24;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 92);
    (void)prv_js(con, "st.mapSelFloat = null; st.mapFlagMask = 256; 0");
    prv_frames(con, 2);

    // Shift+F is the switch's key, and not the fill tool's
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_F);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,256,0");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, pink_ink), 0);
    // Without the line, a press where it was paints
    prv_click(con, line[0] + 4, line[1] + line[3] / 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const v = areas.mapView; const size = 24;"
                             "return map.get(0, Math.floor((v.h - 4) / size)); })()"),
                      "1");
    prv_tap(con, SDL_SCANCODE_F);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,256,2");

    // What is shown is kept when the editor's code is loaded again
    (void)prv_js(con, "st.mapFlags = true; globalThis.kept = _save(); st.mapFlags = false; 0");
    (void)prv_js(con, "st.mapFlagMask = 1; _restore(kept); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapFlags, st.mapFlagMask].join()"), "true,256");

    // A name too long for the line is cut: it does not run on over the minimap beside it
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    (void)prv_js(con,
                 "files.flagNames[15] = 'a'.repeat(60); st.mapFlagMask = 0x8000;"
                 "st.mapTool = 0; st.mapMinimap = true; 0");
    prv_move(con, 5, 5);
    prv_frames(con, 3);
    prv_area(con, "mapView", view);
    prv_area(con, "mapFlagLine", line);
    DTR_ASSERT(line[2] > 100);
    DTR_ASSERT(line[2] < view[2]);
    DTR_ASSERT(
        prv_count_in(con->graphics->overlay, line, SDL_atoi(prv_js(con, "uikit.theme.text"))) > 0);
    cell[0] = line[0] + line[2];
    cell[1] = line[1];
    cell[2] = 4;
    cell[3] = line[3];
    DTR_ASSERT_EQ_INT(
        prv_count_in(con->graphics->overlay, cell, SDL_atoi(prv_js(con, "uikit.theme.text"))), 0);

    // The rail has room for all its buttons where the tab is low: none lies on the view
    DTR_ASSERT(dtr_console_resize(con, 960, 360));
    (void)prv_js(con, "st.panelOpen = true; st.panelH = 160; 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['pen', 'object', 'grid', 'flags', 'minimap'].every((id) => {"
                             " const b = areas['mapTools:' + id];"
                             " return b.x + b.w <= areas.mapView.x; })"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "sys.height() - areas.mapView.h > 190"), "true");
    prv_close(con);
    DTR_PASS();
}

// A room size of the map: where its rooms are shown
static void test_map_rooms_shown(void)
{
    dtr_console_t *con   = prv_open_level("world", 60, 32);
    const char    *green = "uikit.theme.ok";
    const char    *undo  = "[mapHist.undoStack.length, st.mapDirty].join()";
    int            view[4];
    int            mini[4];

    prv_map_tab(con);
    (void)prv_js(con, "st.mapZoom = 3; st.mapGridOn = false; 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);

    // A map has none: no lines, nothing in the status bar, and the switch says where they are from
    DTR_ASSERT(!prv_is_colour(con, view[0] + 240, view[1] + 100, green));
    prv_click_button(con, "mapTools:rooms");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapRooms, st.msg].join()"),
                      "false,This map has no rooms: SETTINGS… gives it some");
    prv_click_button(con, "mapTools:rooms");

    // 10 by 8 tiles are 240 by 192 pixels: a line where each room ends, and none at the map's start
    (void)prv_js(con, "dev.setRoomSize(10, 8); 0");
    prv_move(con, view[0] + 300, view[1] + 250);
    prv_frames(con, 2);
    DTR_ASSERT(prv_is_colour(con, view[0] + 240, view[1] + 100, green));
    DTR_ASSERT(!prv_is_colour(con, view[0] + 239, view[1] + 100, green));
    DTR_ASSERT(!prv_is_colour(con, view[0] + 241, view[1] + 100, green));
    DTR_ASSERT(prv_is_colour(con, view[0] + 100, view[1] + 192, green));
    DTR_ASSERT(!prv_is_colour(con, view[0], view[1] + 100, green));
    DTR_ASSERT(!prv_is_colour(con, view[0] + 100, view[1], green));
    // ... with the number of the room beside its corner
    DTR_ASSERT(prv_is_colour(con, view[0] + 242, view[1] + 194, "uikit.theme.back"));
    // ... and in the status bar
    DTR_ASSERT_EQ_STR(prv_js(con, "whereText()"), "room 1,1 · tile 12,10");
    prv_move(con, view[0] + 239, view[1] + 191);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "whereText()"), "room 0,0 · tile 9,7");
    // Scrolled, the lines go along
    (void)prv_js(con, "st.mapCamX = 3; st.mapCamY = 1; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_is_colour(con, view[0] + 168, view[1] + 100, green));
    DTR_ASSERT(prv_is_colour(con, view[0] + 100, view[1] + 168, green));

    // A press on the minimap shows the whole of a room, in the middle of the view
    prv_area(con, "mapMinimap", mini);
    prv_click(con, mini[0] + mini[2] * 45 / 60, mini[1] + mini[3] * 20 / 32);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "(() => { const a = areas.mapView; const cols = Math.ceil(a.w / 24); "
               "const rows = Math.ceil(a.h / 24); return [st.mapCamX === 40 - ((cols - 10) >> 1), "
               "st.mapCamY === 16 - ((rows - 8) >> 1)].join(); })()"),
        "true,true");
    // ... wherever in the room it is
    (void)prv_js(con, "globalThis.cam = [st.mapCamX, st.mapCamY].join(); st.mapCamX = 0; 0");
    prv_click(con, mini[0] + mini[2] * 48 / 60, mini[1] + mini[3] * 23 / 32);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "cam === [st.mapCamX, st.mapCamY].join()"), "true");
    // ... and the minimap marks it, also at the map's edge, where it is not in the middle
    prv_click(con, mini[0] + 3, mini[1] + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY].join()"), "0,0");
    DTR_ASSERT(prv_is_colour(con, mini[0] + mini[2] * 10 / 60, mini[1] + 5, green));
    DTR_ASSERT(!prv_is_colour(con, mini[0] + mini[2] * 20 / 60, mini[1] + 5, green));
    // A room larger than the view is shown from its corner
    (void)prv_js(con, "dev.setRoomSize(30, 32); 0");
    prv_click(con, mini[0] + mini[2] * 45 / 60, mini[1] + mini[3] / 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY].join()"), "30,0");
    // A drag takes the view along, a tile at a time
    (void)prv_js(con, "dev.setRoomSize(10, 8); 0");
    prv_drag(con, mini[0] + mini[2] / 2, mini[1] + 8, mini[0] + mini[2] / 2 + 5, mini[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const mid = st.mapCamX + (areas.mapView.w / 24 >> 1); "
                             "return mid >= 32 && mid <= 34; })()"),
                      "true");

    // Shift+G hides them, and is not the grid's key; the rooms are still named
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_G);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    (void)prv_js(con, "st.mapCamX = 0; st.mapCamY = 0; 0");
    prv_move(con, view[0] + 300, view[1] + 250);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapRooms, st.mapGridOn].join()"), "false,false");
    DTR_ASSERT(!prv_is_colour(con, view[0] + 240, view[1] + 100, green));
    DTR_ASSERT_EQ_STR(prv_js(con, "whereText()"), "room 1,1 · tile 12,10");
    // ... and the minimap goes to where the press is
    prv_click(con, mini[0] + mini[2] * 45 / 60, mini[1] + mini[3] * 20 / 32);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "cam === [st.mapCamX, st.mapCamY].join()"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, undo), "0,false");
    prv_close(con);
    DTR_PASS();
}

// MAP SETTINGS gives a map its rooms, and makes it larger by one at any side
static void test_map_rooms_grow(void)
{
    dtr_console_t *con  = prv_open_level("world", 20, 16);
    const char    *form = "(() => { const f = tabAsk.shownForm(); return f ? [f.w, f.h, "
                          "f.rooms.size.w, f.rooms.size.h, f.rooms.shift.x, f.rooms.shift.y, "
                          "f.error].join() : 'none'; })()";
    // The size, the rooms, where the tile 3,2 is now, and where the object is
    const char *now = "(() => { const r = dev.roomSize(); let at = ''; "
                      "for (let y = 0; y < map.height(); y++) for (let x = 0; x < map.width(); x++)"
                      " if (map.get(x, y, 0) !== 0) at += `${x},${y}=${map.get(x, y, 0)};`; "
                      "const o = map.layerObjects(1)[0]; return [map.width(), map.height(), r.w, "
                      "r.h].join() + ' ' + at + ' ' + o.x + ',' + o.y; })()";

    prv_map_tab(con);
    (void)prv_js(con,
                 "map.set(3, 2, 7, 0); map.set(19, 15, 8, 0); map.addObjectLayer('things'); "
                 "map.addObject(1, {name: 'a', x: 10.3, y: 8, w: 8, h: 8}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "20,16,0,0 3,2=7;19,15=8; 10.300000190734863,8");

    // With no rooms the map cannot grow by one
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:grow:left");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "20,16,0,0,0,0,");
    // A room has both sides: nothing is done with one, not even the name
    prv_type(con, "new");
    prv_set_stepper(con, "tabAsk:roomW:value", "10");
    prv_click_button(con, "tabAsk:grow:left");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "20,16,10,0,0,0,A room needs a width and a height");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "world");
    // Tab goes from one side to the other
    prv_click_button(con, "tabAsk:roomW:value");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "8");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "tabAsk:name");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "20,16,10,8,0,0,");
    prv_click_button(con, "tabAsk:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, now), "20,16,0,0 3,2=7;19,15=8; 10.300000190734863,8");

    // The size alone, and back
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_set_stepper(con, "tabAsk:roomW:value", "10");
    prv_set_stepper(con, "tabAsk:roomH:value", "8");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[tabAsk.tabAskOpen(), mapHist.undoStack.length, st.mapDirty]"
                             ".join()"),
                      "false,1,true");
    DTR_ASSERT_EQ_STR(prv_js(con, now), "20,16,10,8 3,2=7;19,15=8; 10.300000190734863,8");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "20,16,0,0 3,2=7;19,15=8; 10.300000190734863,8");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "20,16,10,8 3,2=7;19,15=8; 10.300000190734863,8");

    // At the right and the bottom nothing moves
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:grow:right");
    prv_click_button(con, "tabAsk:grow:down");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "30,24,10,8,0,0,");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, now), "30,24,10,8 3,2=7;19,15=8; 10.300000190734863,8");

    // At the left and the top what is on it moves along, and so does the view: one step
    (void)prv_js(con,
                 "st.mapCamX = 2; st.mapCamY = 1; st.mapZoom = 8; "
                 "st.mapSelRect = {x0: 3, y0: 2, x1: 5, y1: 4}; 0");
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:grow:left");
    prv_click_button(con, "tabAsk:grow:left");
    prv_click_button(con, "tabAsk:grow:up");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "50,32,10,8,20,8,");
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.width(), map.height()].join()"), "30,24");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, now), "50,32,10,8 23,10=7;39,23=8; 170.3000030517578,72");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY, mapHist.undoStack.length].join()"),
                      "22,9,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "Object.values(st.mapSelRect).join()"), "23,10,25,12");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "30,24,10,8 3,2=7;19,15=8; 10.300000190734863,8");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapCamX, st.mapCamY].join()"), "2,1");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "50,32,10,8 23,10=7;39,23=8; 170.3000030517578,72");
    prv_ctrl(con, SDL_SCANCODE_Z);

    // The size and the rooms together are one step; made narrower as well, what is past the end
    // goes
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_click_button(con, "tabAsk:grow:left");
    prv_set_stepper(con, "tabAsk:w:value", "14");
    prv_set_stepper(con, "tabAsk:roomH:value", "6");
    prv_click_button(con, "tabAsk:go");
    DTR_ASSERT_EQ_STR(prv_js(con, now), "14,24,10,6 13,2=7; 90.30000305175781,8");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, now), "30,24,10,8 3,2=7;19,15=8; 10.300000190734863,8");

    // No larger than a map can be
    prv_click_button(con, "mapSettings");
    prv_frames(con, 2);
    prv_set_stepper(con, "tabAsk:w:value", "1014");
    prv_click_button(con, "tabAsk:grow:right");
    prv_click_button(con, "tabAsk:grow:right");
    DTR_ASSERT_EQ_STR(prv_js(con, form), "1024,24,10,8,0,0,");
    prv_click_button(con, "tabAsk:cancel");

    // It is saved with the map, and is there when the file is read again
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file("a.json"), "\"tileH\":8,\"roomW\":10,\"roomH\":8,") != NULL);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, now), "30,24,10,8 3,2=7;19,15=8; 10.300000190734863,8");
    prv_close(con);

    // ... also from a map.json that cart.json does not list
    prv_write_project("{\"code\": \"dist/main.js\"}");
    prv_save("map.json",
             "{\"name\":\"m\",\"width\":4,\"height\":4,\"tileW\":8,\"tileH\":8,\"roomW\":2,"
             "\"roomH\":3,\"layers\":[{\"name\":\"a\",\"type\":\"tilelayer\"}]}");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), dev.roomSize().w, dev.roomSize().h].join()"),
                      "m,2,3");
    prv_close(con);
    DTR_PASS();
}

// The minimap hides while all of the map is in the view, and stays while it is dragged on
static void test_map_minimap_hides(void)
{
    dtr_console_t *con   = prv_open_level("small", 45, 40);
    const char    *shown = "[areas.mapMinimap.w > 0, st.mapCamX, st.mapCamY].join()";
    int            view[4];
    int            mini[4];

    prv_map_tab(con);
    (void)prv_js(con, "st.mapZoom = 1; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "false,0,0");
    // Its corner is the map's then: a press there chooses a tile of it, or is past its end
    prv_area(con, "mapView", view);
    prv_move(con, view[0] + view[2] - 10, view[1] + view[3] - 10);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapHoverX > 0"), "true");

    // Scrolled off its start, part of the map is out of view
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[areas.mapMinimap.w > 0, st.mapCamX > 0].join()"), "true,true");
    // A drag on it that brings the map back does not take it away
    prv_area(con, "mapMinimap", mini);
    prv_move(con, mini[0] + mini[2] - 2, mini[1] + mini[3] - 2);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, mini[0] + 1, mini[1] + 1);
    prv_frames(con, 1);
    for (int idx = 0; idx < 4; ++idx) {
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_js(con, shown), "true,0,0");
    }
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "false,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[mapHist.undoStack.length, st.mapDirty].join()"), "0,false");

    // So large that it does not fit, it is there from the start
    (void)prv_js(con, "st.mapZoom = 8; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "true,0,0");
    prv_close(con);
    DTR_PASS();
}

// The left column folds away, what has no room goes, and TILE sets the size of the stamp
static void test_map_panes_and_room(void)
{
    dtr_console_t *con;
    int            view[4];
    int            wide;
    int            pos_x;
    int            pos_y;

    con = prv_open_tiled(8, 8, 128, 64);
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    wide = view[2];
    prv_click_button(con, "mapMaps:fold");
    (void)prv_js(con, "delete areas.mapList; delete areas.mapLayerList; 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    DTR_ASSERT(view[2] > wide + 100);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapSideShut, areas.mapList, areas.mapLayerList].join()"),
                      "true,,");
    prv_click_button(con, "unfold:left");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    DTR_ASSERT_EQ_INT(view[2], wide);

    // The stamp by its size; it ends where the sheet does
    (void)prv_js(con, "st.mapTile = 14; st.mapStampRect = null; 0");
    prv_frames(con, 1);
    prv_click_button(con, "mapStampW:plus");
    prv_click_button(con, "mapStampW:plus");
    prv_click_button(con, "mapStampH:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.mapStampRect)"),
                      "{\"x0\":14,\"y0\":0,\"x1\":15,\"y1\":1}");
    prv_click_button(con, "mapStampW:minus");
    prv_click_button(con, "mapStampH:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapStampRect, st.mapTile].join()"), ",14");
    // The press on the sheet that ends the typing of a size chooses nothing: the size is the tile's
    prv_click_button(con, "mapStampW:value");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "2");
    prv_strip_cell(con, "mapTiles", 0, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.mapStampRect)"),
                      "{\"x0\":14,\"y0\":0,\"x1\":15,\"y1\":0}");
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapStampRect, st.mapTile].join()"), ",0");
    (void)prv_js(con, "st.mapTile = 14; 0");

    // With the panel dragged up the panes used least make room, and come back after it
    (void)prv_js(con,
                 "st.panelOpen = true; st.panelH = 330; "
                 "for (const id of ['mapList', 'mapStampW:plus']) delete areas[id]; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[areas.mapList, areas['mapStampW:plus'], areas.mapMinimap.w, !!areas.mapLayerList,"
               " !!areas['mapLayers:fold'], !!areas.mapTiles].join()"),
        ",,0,true,true,true");
    (void)prv_js(con, "st.panelOpen = false; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "!!areas.mapList"), "true");

    // EDIT IN SPRITES goes there with the tile, and so does its key
    prv_click_button(con, "mapEditTile");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel].join()"), "2,14");
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    (void)prv_js(con, "st.sprSel = 0; 0");
    prv_ctrl(con, SDL_SCANCODE_E);
    prv_frames(con, 2);
    // ... which is not E alone: the eraser is not chosen
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel, st.mapTool !== 1].join()"),
                      "2,14,true");
    prv_close(con);
    DTR_PASS();
}

// The tile size the next three tests use: wide tiles, and a sheet of seven of them in a row
enum { WIDE_W = 16, WIDE_H = 8, WIDE_SHEET_W = 112, WIDE_SHEET_H = 32 };

// Start the editor on a project of 16 by 8 tiles with a blank sprites.hex
static dtr_console_t *prv_open_wide(void)
{
    return prv_open_tiled(WIDE_W, WIDE_H, WIDE_SHEET_W, WIDE_SHEET_H);
}

// The same project with its blank sheet as a PNG file
static dtr_console_t *prv_open_wide_png(void)
{
    char           cart[256];
    dtr_console_t *con = prv_open_wide();

    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.exportPNG('sheet.png')"), "true");
    prv_close(con);
    snprintf(cart,
             sizeof(cart),
             "{\"code\": \"dist/main.js\", \"sprites\": {\"sheet\": \"sheet.png\", "
             "\"tileW\": %d, \"tileH\": %d}}",
             WIDE_W,
             WIDE_H);
    prv_save("cart.json", cart);
    return prv_open_written();
}

/*
 * A PNG sheet of 16 by 8 tiles: the map's tiles, the sprite's pixels and the picture saved as
 * the PNG are those of the tile size, and the PNG loads again as it was drawn
 */
static void test_png_sheet_follows_the_tile_size(void)
{
    enum { CHOSEN = 9 };
    dtr_console_t *con;
    int            canvas[4];
    int            view[4];
    int            pick_x;
    int            pick_y;
    int            hover_x;
    int            hover_y;
    char           want[64];
    char           code[256];

    con = prv_open_wide_png();
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetW() + 'x' + gfx.sheetH()"), "112x32");

    // The map: tile 9 is the third of the strip's second row of seven
    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);
    prv_strip_cell(con, "mapTiles", CHOSEN, &pick_x, &pick_y);
    prv_click(con, pick_x, pick_y);
    DTR_ASSERT_EQ_INT(SDL_atoi(prv_js(con, "st.mapTile")), CHOSEN);
    prv_click(con, view[0] + 3 * WIDE_W + WIDE_W / 2, view[1] + 2 * WIDE_H + WIDE_H / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.get(3, 2, 0)"), "10");

    // The sprite editor: a pixel lands in tile 9, which is at column 2, row 1 of the sheet
    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprSel = 9; st.sprCol = 7; 0");
    prv_frames(con, 1);
    prv_area(con, "sprCanvas", canvas);
    prv_move(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    prv_frames(con, 1);
    hover_x = SDL_atoi(prv_js(con, "st.sprHoverX"));
    hover_y = SDL_atoi(prv_js(con, "st.sprHoverY"));
    DTR_ASSERT(hover_x >= 0 && hover_x < WIDE_W);
    DTR_ASSERT(hover_y >= 0 && hover_y < WIDE_H);
    prv_click(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
    DTR_ASSERT(snprintf(want, sizeof(want), "%d,%d,7", 2 * WIDE_W + hover_x, WIDE_H + hover_y) > 0);
    snprintf(code,
             sizeof(code),
             "let lit = []; for (let y = 0; y < gfx.sheetH(); y++) "
             "for (let x = 0; x < gfx.sheetW(); x++) "
             "if (gfx.sget(x, y)) lit.push(x + ',' + y + ',' + gfx.sget(x, y)); lit.join(';')");
    DTR_ASSERT_EQ_STR(prv_js(con, code), want);

    // Saved as a PNG of the same size and loaded again by the engine, the pixel is in its place
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetW() + 'x' + gfx.sheetH()"), "112x32");
    DTR_ASSERT_EQ_STR(prv_js(con, code), want);
    prv_close(con);
    prv_remove_project_dir("sheet.png");
    DTR_PASS();
}

// Pick a stamp in the sheet strip, from the cell of one sheet tile to the cell of another
static void prv_pick_stamp(dtr_console_t *con, int from, int to)
{
    int from_x;
    int from_y;
    int to_x;
    int to_y;

    prv_strip_cell(con, "mapTiles", from, &from_x, &from_y);
    prv_strip_cell(con, "mapTiles", to, &to_x, &to_y);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_drag(con, from_x, from_y, to_x, to_y);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 1);
}

// A stamp of tiles 8 and 9 over 15 and 16 (2 by 2 of the sheet's 7 by 4) paints whole, at the
// cell clicked, and a tile is as wide and high as the cart's
static void test_map_stamps_follow_the_tile_size(void)
{
    dtr_console_t *con;
    int            view[4];

    con = prv_open_wide();
    prv_map_tab(con);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);

    prv_pick_stamp(con, 8, 16);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.mapStampRect)"),
                      "{\"x0\":1,\"y0\":1,\"x1\":2,\"y1\":2}");
    DTR_ASSERT_EQ_INT(SDL_atoi(prv_js(con, "st.mapTile")), 8);

    prv_click(con, view[0] + 2 * WIDE_W + 3, view[1] + 1 * WIDE_H + 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "let n = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) "
                             "n += map.get(x, y, 0) ? 1 : 0; "
                             "n + ',' + map.get(2, 1, 0) + ',' + map.get(3, 1, 0) + ',' + "
                             "map.get(2, 2, 0) + ',' + map.get(3, 2, 0)"),
                      "4,9,10,16,17");

    // Zoomed in and scrolled: the same stamp at the cell under the pointer
    (void)prv_js(con, "st.mapZoom = 2; st.mapCamX = 1; st.mapCamY = 2; 0");
    prv_frames(con, 1);
    prv_click(con, view[0] + 2 * WIDE_W * 2 + 3, view[1] + 1 * WIDE_H * 2 + 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "map.get(3, 3, 0) + ',' + map.get(4, 3, 0) + ',' + "
                             "map.get(3, 4, 0) + ',' + map.get(4, 4, 0)"),
                      "9,10,16,17");

    // Alt+click picks one tile back, and ends the stamp
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_move(con, view[0] + 2 * WIDE_W * 2 + 3, view[1] + 1 * WIDE_H * 2 + 2);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_LALT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTile + ',' + st.mapStampRect"), "8,null");
    prv_close(con);
    DTR_PASS();
}

/*
 * A stamp dragged over a rectangle of the sheet is the tiles shown in it, in the sheet's
 * own columns: dragged from right to left on a sheet of 16, at 16 by 8, and on a sheet of an
 * odd width
 */
static void test_map_stamps_are_what_the_sheet_shows(void)
{
    static const struct {
        int tile_w;
        int tile_h;
        int sheet_w;
        int sheet_h;
        int from;
        int to;
    } CASES[] = {
        {8, 8, 128, 64, 12, 27},
        {16, 8, 64, 32, 5, 9},
        {8, 8, 40, 40, 12, 14},
    };
    size_t idx;

    for (idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        const int      tile_w = CASES[idx].tile_w;
        const int      tile_h = CASES[idx].tile_h;
        const int      cols   = CASES[idx].sheet_w / tile_w;
        const int      from_x = CASES[idx].from % cols;
        const int      from_y = CASES[idx].from / cols;
        const int      to_x   = CASES[idx].to % cols;
        const int      to_y   = CASES[idx].to / cols;
        const int      left   = from_x < to_x ? from_x : to_x;
        const int      top    = from_y < to_y ? from_y : to_y;
        const int      wide   = (from_x > to_x ? from_x : to_x) - left + 1;
        const int      high   = (from_y > to_y ? from_y : to_y) - top + 1;
        dtr_console_t *con = prv_open_tiled(tile_w, tile_h, CASES[idx].sheet_w, CASES[idx].sheet_h);
        int            view[4];
        char           code[640];
        char           want[32];

        prv_map_tab(con);
        prv_frames(con, 1);
        prv_area(con, "mapView", view);
        prv_pick_stamp(con, CASES[idx].from, CASES[idx].to);
        snprintf(want, sizeof(want), "Stamp %dx%d", wide, high);
        DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), want);

        prv_click(con, view[0] + 2 * tile_w + 1, view[1] + 1 * tile_h + 1);

        // Each cell of the stamp is the sprite at that column and row of the sheet; the map
        // holds those and no other tile
        snprintf(code,
                 sizeof(code),
                 "const cols = %d, left = %d, top = %d, w = %d, h = %d; "
                 "const count = Math.floor(gfx.sheetW() / %d) * Math.floor(gfx.sheetH() / %d); "
                 "let bad = 0; let painted = 0; "
                 "for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { "
                 "const dx = x - 2, dy = y - 1; "
                 "const inside = dx >= 0 && dx < w && dy >= 0 && dy < h; "
                 "const spr = (top + dy) * cols + left + dx; "
                 "const want = inside && spr < count ? spr + 1 : 0; "
                 "if (want) painted++; if (map.get(x, y, 0) !== want) bad++; } "
                 "bad + ',' + painted",
                 cols,
                 left,
                 top,
                 wide,
                 high,
                 tile_w,
                 tile_h);
        snprintf(want, sizeof(want), "0,%d", wide * high);
        DTR_ASSERT_EQ_STR(prv_js(con, code), want);
        prv_close(con);
    }
    DTR_PASS();
}

// Shift-clicking in an object layer adds an object at the corner of the tile under the pointer,
// of two tiles' size, at zoom 1 and zoomed and scrolled
static void test_map_objects_snap_to_the_tile_size(void)
{
    static const char *const OBJS = "JSON.stringify(map.layerObjects(1).map(function (o) { "
                                    "return [o.x, o.y, o.w, o.h]; }))";
    dtr_console_t           *con;
    int                      view[4];

    con = prv_open_wide();
    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    (void)prv_js(con, "st.mapLayer = 1; st.mapTool = 5; 0");
    prv_frames(con, 2);
    prv_area(con, "mapView", view);

    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click(con, view[0] + 3 * WIDE_W + 5, view[1] + 2 * WIDE_H + 3);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJS), "[[48,16,32,16]]");

    // Zoom 2, the view scrolled one tile across and two down: pixel 53,43 of the map
    (void)prv_js(con, "st.mapZoom = 2; st.mapCamX = 1; st.mapCamY = 2; st.mapObjSel = -1; 0");
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click(con, view[0] + (53 - WIDE_W) * 2, view[1] + (43 - 2 * WIDE_H) * 2);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJS), "[[48,16,32,16],[48,40,32,16]]");
    prv_close(con);
    DTR_PASS();
}

// Choosing a sprite and a flag in the sprite editor changes that sprite's flag, and no other
static void test_sprite_flags_follow_the_tile_size(void)
{
    enum { CHOSEN = 5 };
    size_t idx;

    for (idx = 0; idx < sizeof(TILED) / sizeof(TILED[0]); ++idx) {
        const int      tile_w = TILED[idx][0];
        const int      tile_h = TILED[idx][1];
        dtr_console_t *con    = prv_open_tiled(tile_w, tile_h, TILED[idx][2], TILED[idx][3]);
        int            pick_x;
        int            pick_y;

        prv_ctrl(con, SDL_SCANCODE_3);
        prv_frames(con, 1);
        // The sheet has the sheet's columns
        prv_strip_cell(con, "sprGrid", CHOSEN, &pick_x, &pick_y);
        prv_click(con, pick_x, pick_y);
        DTR_ASSERT_EQ_INT(SDL_atoi(prv_js(con, "st.sprSel")), CHOSEN);

        // The third flag
        prv_click_button(con, "sprFlag:2");
        DTR_ASSERT_EQ_STR(
            prv_js(con,
                   "let all = []; for (let i = 0; i < 16; i++) all.push(gfx.fget(i)); all.join()"),
            "0,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0");
        prv_close(con);
    }
    DTR_PASS();
}

// A pixel drawn in the sprite editor lands in the chosen sprite's own tile of the sheet
static void test_sprite_pixels_follow_the_tile_size(void)
{
    enum { CHOSEN = 5 };
    size_t idx;

    for (idx = 0; idx < sizeof(TILED) / sizeof(TILED[0]); ++idx) {
        const int      tile_w     = TILED[idx][0];
        const int      tile_h     = TILED[idx][1];
        const int      sheet_cols = TILED[idx][2] / tile_w;
        dtr_console_t *con        = prv_open_tiled(tile_w, tile_h, TILED[idx][2], TILED[idx][3]);
        int            canvas[4];
        int            hover_x;
        int            hover_y;
        char           want[64];

        prv_ctrl(con, SDL_SCANCODE_3);
        (void)prv_js(con, "st.sprSel = 5; st.sprCol = 7; 0");
        prv_frames(con, 1);
        prv_area(con, "sprCanvas", canvas);
        prv_move(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);
        prv_frames(con, 1);
        hover_x = SDL_atoi(prv_js(con, "st.sprHoverX"));
        hover_y = SDL_atoi(prv_js(con, "st.sprHoverY"));
        DTR_ASSERT(hover_x >= 0 && hover_x < tile_w);
        DTR_ASSERT(hover_y >= 0 && hover_y < tile_h);
        prv_click(con, canvas[0] + canvas[2] / 2, canvas[1] + canvas[3] / 2);

        // The one lit pixel of the sheet is at that place of the chosen tile
        DTR_ASSERT(snprintf(want,
                            sizeof(want),
                            "%d,%d,7",
                            (CHOSEN % sheet_cols) * tile_w + hover_x,
                            (CHOSEN / sheet_cols) * tile_h + hover_y) > 0);
        DTR_ASSERT_EQ_STR(
            prv_js(con,
                   "let lit = []; for (let y = 0; y < gfx.sheetH(); y++) "
                   "for (let x = 0; x < gfx.sheetW(); x++) "
                   "if (gfx.sget(x, y)) lit.push(x + ',' + y + ',' + gfx.sget(x, y)); "
                   "lit.join(';')"),
            want);
        prv_close(con);
    }
    DTR_PASS();
}

// Send the mouse wheel: notches away from the user are positive
static void prv_wheel(dtr_console_t *con, float notches)
{
    SDL_Event evt;

    SDL_memset(&evt, 0, sizeof(evt));
    evt.type    = SDL_EVENT_MOUSE_WHEEL;
    evt.wheel.y = notches;
    dtr_console_event(con, &evt);
    prv_frames(con, 1);
}

/*
 * The sheet strip on a sheet of 32 columns and rows of 4 by 4 sprites: a click chooses the
 * sprite under it or the block it lies in, the strip scrolls both ways to the sprite chosen,
 * and Ctrl+wheel zooms it
 */
static void test_sprite_strip_picks_scrolls_and_zooms(void)
{
    dtr_console_t   *con = prv_open_tiled(4, 4, 128, 128);
    int              grid[4];
    char             code[64];
    int              pos_x;
    int              pos_y;
    int              fg;
    int              idx;
    static const int PICKS[][2] = {
        // the sprite clicked, and the sprite chosen when a block is 2 by 2
        {20, 20}, // an even column and row: the block starts there
        {21, 20},
        {53, 20}, // row 1 is in the block of row 0
        {36, 4},
        {31, 30}, // the sheet's last column is in the block of the one before
    };

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_area(con, "sprGrid", grid);
    fg = SDL_atoi(prv_js(con, "config.FG"));
    // Every column shows in the pane, at the largest zoom that lets them
    DTR_ASSERT_EQ_STR(prv_js(con, "[sheetStrip.stripZoom(), sheetStrip.stripCellW()].join()"),
                      "2,8");

    // One tile: the sprite under the pointer
    prv_strip_cell(con, "sprGrid", 20, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "20");
    prv_strip_cell(con, "sprGrid", 52, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "52");

    // A block of 2 by 2 tiles starts on an even column and row of the sheet
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; st.sprSel = 0; 0");
    prv_frames(con, 1);
    for (idx = 0; idx < (int)(sizeof(PICKS) / sizeof(PICKS[0])); ++idx) {
        prv_strip_cell(con, "sprGrid", PICKS[idx][0], &pos_x, &pos_y);
        prv_click(con, pos_x, pos_y);
        snprintf(code, sizeof(code), "%d", PICKS[idx][1]);
        DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), code);
    }

    // Far down the sheet, the strip scrolls to the sprite and outlines it
    (void)prv_js(con, "st.sprSizeW = 1; st.sprSizeH = 1; 0");
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "1000");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel + ',' + (st.sprScrollY > 0)"), "1000,true");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, grid, fg) > 0);
    // ... and the arrow keys take it along: up 31 rows to the top of the sheet
    for (idx = 0; idx < 31; ++idx) {
        prv_tap(con, SDL_SCANCODE_UP);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprSel, st.sprScrollY].join()"), "8,0");

    // The wheel scrolls the strip a row a notch
    prv_move(con, grid[0] + 5, grid[1] + 5);
    prv_wheel(con, -2.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprScrollX, st.sprScrollY].join()"), "0,2");
    prv_wheel(con, 2.0f);

    // Ctrl+wheel over the sheet zooms it a step (2x to 3x), as the stepper in its title does. At
    // 8x not every column shows, and it scrolls sideways to the sprite chosen
    prv_key(con, SDL_SCANCODE_LCTRL, true);
    prv_wheel(con, 1.0f);
    prv_key(con, SDL_SCANCODE_LCTRL, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.stripZoom, sheetStrip.stripCellW()].join()"), "3,12");
    prv_click_button(con, "sprSheetZoom:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.stripZoom, sheetStrip.stripCellW()].join()"), "4,16");
    prv_move(con, grid[0] + 5, grid[1] + 5);
    (void)prv_js(con, "st.stripZoom = 8; 0");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "31");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel + ',' + (st.sprScrollX > 0)"), "31,true");
    prv_strip_cell(con, "sprGrid", 30, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "30");
    // Shift turns the wheel sideways
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_wheel(con, 100.0f);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprScrollX"), "0");

    // The zoom is kept with the project's editor settings, and the same in the map tab
    prv_map_tab(con);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripCellW()"), "32");
    prv_close(con);
    DTR_PASS();
}

/*
 * The sprite under the pointer in the sheet shows enlarged in a box, left of its pane, with
 * its number and flags; not while a button is down or a prompt is open
 */
static void test_sheet_strip_hover(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            box[4];
    int            grid[4];
    int            pic[4];
    int            pos_x;
    int            pos_y;
    int            tab;

    prv_give_map(con);
    (void)prv_js(con, "gfx.sset(21 % 16 * 8 + 4, 8 + 4, 6); gfx.fset(21, 5); 0");
    for (tab = 2; tab <= 3; ++tab) {
        const char *area = tab == 2 ? "sprGrid" : "mapTiles";

        prv_ctrl(con, tab == 2 ? SDL_SCANCODE_3 : SDL_SCANCODE_4);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "String(sheetStrip.stripHover)"), "null");
        prv_strip_cell(con, area, 21, &pos_x, &pos_y);
        prv_move(con, pos_x, pos_y);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripHover.index"), "21");
        DTR_ASSERT_EQ_STR(prv_js(con, "flags.flagList(gfx.fget(21), 'none')"), "0, 2");
        DTR_ASSERT_EQ_INT(
            sscanf(prv_js(con,
                          "(() => { const h = sheetStrip.stripHover; return [h.box.x, "
                          "h.box.y, h.box.w, h.box.h, h.pic.x, h.pic.y, h.pic.w, "
                          "h.pic.h].join(' '); })()"),
                   "%d %d %d %d %d %d %d %d",
                   &box[0],
                   &box[1],
                   &box[2],
                   &box[3],
                   &pic[0],
                   &pic[1],
                   &pic[2],
                   &pic[3]),
            8);
        // The box does not cover the sheet and is within the tab area, the picture 8x and inside
        prv_area(con, area, grid);
        DTR_ASSERT(box[0] + box[2] <= grid[0] && box[1] > 0);
        DTR_ASSERT_EQ_INT(pic[2], 64);
        DTR_ASSERT_EQ_INT(pic[3], 64);
        DTR_ASSERT(pic[0] > box[0] && pic[0] + pic[2] < box[0] + box[2]);
        // The sprite's lit pixel, 4,4, is drawn 8 pixels a side in the content layer
        DTR_ASSERT_EQ_INT(prv_count_in(con->graphics, pic, 6), 64);
        DTR_ASSERT_EQ_INT(
            con->graphics->framebuffer[(pic[1] + 4 * 8 + 3) * con->graphics->width + pic[0] + 36],
            6);
        // The frame is in the interface layer
        DTR_ASSERT(prv_count_in(con->graphics->overlay, box, SDL_atoi(prv_js(con, "config.FG"))) >=
                   2 * (box[2] + box[3]) - 4);

        // A button held hides it; so does leaving the strip
        prv_button(con, SDL_BUTTON_LEFT, true);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "String(sheetStrip.stripHover)"), "null");
        prv_button(con, SDL_BUTTON_LEFT, false);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripHover.index"), "21");
        prv_move(con, 400, 100);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "String(sheetStrip.stripHover)"), "null");
    }

    // A prompt has the tab: no box over it
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_strip_cell(con, "sprGrid", 3, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripHover.index"), "3");
    prv_tap(con, SDL_SCANCODE_N);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), String(sheetStrip.stripHover)].join()"),
                      "true,null");
    prv_close(con);
    DTR_PASS();
}

// Tab opens the sheet view: the strip alone, filling the tab at a zoom that shows the whole
// sheet. A sprite, tile or stamp chosen there closes it, and so do Tab and Escape.
static void test_sheet_view(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            grid[4];
    int            box[4];
    int            pos_x;
    int            pos_y;
    int            cell_y;

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    // The pane shows the whole sheet, here at zoom 1
    (void)prv_js(con, "st.stripZoom = 1; 0");
    prv_frames(con, 2);
    prv_area(con, "sprGrid", grid);
    DTR_ASSERT(grid[2] == 256 && grid[3] >= 8 * 8);

    // The view fills the tab, from the tab bar to the footer, at 7x: 128 by 64
    // whole
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, sheetStrip.stripZoom(), st.stripZoom].join()"),
                      "true,7,1");
    prv_area(con, "sprGrid", grid);
    DTR_ASSERT_EQ_INT(grid[1], SDL_atoi(prv_js(con, "config.TAB_H")));
    DTR_ASSERT_EQ_INT(grid[3],
                      SDL_atoi(prv_js(con, "sys.height() - config.TAB_H - config.FOOT_H")));
    DTR_ASSERT_EQ_STR(prv_js(con, "[sheetStrip.viewScroll.x, sheetStrip.viewScroll.y].join()"),
                      "0,0");

    // The box of the sprite under the pointer is below a sprite of the first row, and above
    // one of the last: it does not cover the sprite
    prv_strip_cell(con, "sprGrid", 5, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripHover.index"), "5");
    cell_y = grid[1];
    DTR_ASSERT(SDL_atoi(prv_js(con, "sheetStrip.stripHover.box.y")) >= cell_y + 56);
    prv_strip_cell(con, "sprGrid", 117, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "sheetStrip.stripHover.index"), "117");
    cell_y = grid[1] + 7 * 56;
    DTR_ASSERT_EQ_INT(sscanf(prv_js(con,
                                    "(() => { const b = sheetStrip.stripHover.box; "
                                    "return [b.x, b.y, b.w, b.h].join(' '); })()"),
                             "%d %d %d %d",
                             &box[0],
                             &box[1],
                             &box[2],
                             &box[3]),
                      4);
    DTR_ASSERT(box[1] > grid[1] && box[1] + box[3] <= cell_y);

    // A click chooses the sprite and closes the view; the strip has scrolled to show it,
    // and the press paints nothing on the canvas that is under it again
    prv_strip_cell(con, "sprGrid", 100, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, st.sprSel, st.sprDirty].join()"),
                      "false,100,false");
    prv_strip_cell(con, "sprGrid", 100, &pos_x, &pos_y);

    // Escape and Tab close it and choose nothing
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, st.sprSel].join()"), "false,100");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "true");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, st.sprSel].join()"), "false,100");

    // A prompt has the keys: Tab opens nothing
    prv_tap(con, SDL_SCANCODE_N);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.sheetView].join()"), "true,false");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);

    // The map tab: a click chooses a tile and closes the view
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, sheetStrip.stripZoom()].join()"), "true,7");
    prv_strip_cell(con, "mapTiles", 50, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sheetView, st.mapTile].join()"), "false,50");
    prv_strip_cell(con, "mapTiles", 50, &pos_x, &pos_y);

    // A stamp dragged with Shift closes it when the button is let go
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    prv_pick_stamp(con, 97, 114);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sheetView, st.mapTile].join() + JSON.stringify(st.mapStampRect)"),
        "false,97{\"x0\":1,\"y0\":6,\"x1\":2,\"y1\":7}");
    prv_strip_cell(con, "mapTiles", 114, &pos_x, &pos_y);
    // Nothing was painted on the map under the view
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "let n = 0; for (let y = 0; y < map.height(); y++) "
                             "for (let x = 0; x < map.width(); x++) "
                             "n += map.get(x, y, 0) ? 1 : 0; n"),
                      "0");

    // Another tab closes it
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "true");
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "false");
    prv_close(con);
    DTR_PASS();
}

// The tool buttons of the sprite and map tabs do what their keys do, and name themselves
static void test_tool_buttons(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            btn[4];
    int            canvas[4];

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);

    // A tool: the buttons are a rail beside the canvas, and a press on one paints nothing
    prv_click_button(con, "sprTools:rect");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprTool, st.sprDirty].join()"), "3,false");
    prv_click_button(con, "sprTools:select");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprTool, st.sprDirty].join()"), "6,false");
    prv_click_button(con, "sprTools:pen");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprTool"), "0");
    prv_area(con, "sprTools:pen", btn);
    prv_area(con, "sprCanvas", canvas);
    DTR_ASSERT(btn[0] + btn[2] <= canvas[0] && btn[2] == 18 && btn[3] == 18);
    // The keys go on working
    prv_tap(con, SDL_SCANCODE_E);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprTool"), "1");

    // The switches
    prv_click_button(con, "sprTools:filled");
    prv_click_button(con, "sprTools:mirrorX");
    prv_click_button(con, "sprTools:mirrorY");
    prv_click_button(con, "sprTools:dither");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sprFilled, st.sprMirrorX, st.sprMirrorY, st.sprDither].join()"),
        "true,true,true,1");
    prv_click_button(con, "sprTools:filled");
    prv_click_button(con, "sprTools:mirrorX");
    prv_click_button(con, "sprTools:mirrorY");
    (void)prv_js(con, "st.sprDither = 0; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprFilled, st.sprMirrorX, st.sprMirrorY].join()"),
                      "false,false,false");

    // The changes to the sprite: a pixel of sprite 0 goes where a flip and a turn take it
    (void)prv_js(con, "gfx.sset(1, 2, 6); 0");
    prv_click_button(con, "sprTurn:flipH");
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sget(1, 2), gfx.sget(6, 2)].join()"), "0,6");
    prv_click_button(con, "sprTurn:flipV");
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sget(6, 2), gfx.sget(6, 5)].join()"), "0,6");
    prv_click_button(con, "sprTurn:rotate");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "let n = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) "
                             "n += gfx.sget(x, y) === 6 ? 1 : 0; [n, gfx.sget(6, 5)].join()"),
                      "1,0");

    // The tip names the button under the pointer and its key
    prv_area(con, "sprTools:line", btn);
    prv_move(con, btn[0] + 4, btn[1] + 4);
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.tipShown().id, uikit.tipShown().lines[0]].join()"),
                      "sprTools:line,Line \xc2\xb7 L");

    // The rail is one column, and stays in its place with the panel open too, in two when the
    // panel leaves it little room
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[areas['sprTools:mirrorY'].x - areas['sprTools:pen'].x, "
                             "areas['sprTools:fill'].y - areas['sprTools:pen'].y].join()"),
                      "0,36");
    (void)prv_js(con, "st.panelOpen = true; 0");
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", canvas);
    prv_area(con, "sprTools:mirrorY", btn);
    DTR_ASSERT(btn[1] + btn[3] <= canvas[1] + canvas[3] + 8);
    (void)prv_js(con, "st.panelH = 330; 0");
    prv_frames(con, 2);
    prv_area(con, "sprTools:mirrorY", btn);
    prv_area(con, "sprCanvas", canvas);
    DTR_ASSERT(btn[1] + btn[3] <= canvas[1] + canvas[3] + 8);
    DTR_ASSERT(btn[0] + btn[2] <= canvas[0]);
    DTR_ASSERT_EQ_STR(prv_js(con, "areas['sprTools:eraser'].x > areas['sprTools:pen'].x"), "true");
    // Every button of it is between the palette and the canvas, whatever the height
    for (int high = 60; high <= 420; high += 20) {
        char code[64];

        SDL_snprintf(code, sizeof(code), "st.panelH = %d; 0", high);
        (void)prv_js(con, code);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(
            prv_js(con,
                   "{ const rail = Object.keys(areas).filter((id) => id.startsWith('sprTools:'))"
                   ".map((id) => areas[id]); const cv = areas.sprCanvas; "
                   "[rail.length, new Set(rail.map((at) => at.x + ',' + at.y)).size, "
                   "rail.every((at) => at.x + at.w <= cv.x && at.x >= 175 && "
                   "at.y + at.h <= cv.y + cv.h + 8)].join(); }"),
            "13,13,true");
    }
    (void)prv_js(con, "st.panelH = 330; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprTools:mirrorY");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprMirrorY"), "true");
    prv_click_button(con, "sprTools:mirrorY");
    (void)prv_js(con, "st.panelOpen = false; st.panelH = 0; 0");
    prv_frames(con, 2);

    // A prompt has the tab: its buttons take no press
    prv_tap(con, SDL_SCANCODE_N);
    prv_frames(con, 2);
    prv_click_button(con, "sprTools:fill");
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), st.sprTool].join()"), "true,1");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);

    // The map tab has a rail of its own: the tools, then the switches
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_click_button(con, "mapTools:fill");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTool"), "2");
    prv_click_button(con, "mapTools:select");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTool"), "4");
    prv_click_button(con, "mapTools:rect");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTool"), "3");
    prv_click_button(con, "mapTools:pen");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTool"), "0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapGridOn, st.mapGhostLayers, st.mapMinimap].join()"),
                      "true,false,true");
    prv_click_button(con, "mapTools:grid");
    prv_click_button(con, "mapTools:ghost");
    prv_click_button(con, "mapTools:minimap");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapGridOn, st.mapGhostLayers, st.mapMinimap].join()"),
                      "false,true,false");
    prv_area(con, "mapTools:minimap", btn);
    prv_move(con, btn[0] + 4, btn[1] + 4);
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines[0]"), "Minimap \xc2\xb7 M");
    prv_close(con);
    DTR_PASS();
}

// The recent tiles as the map tab keeps them: "tile:w:h" of each, the latest first
static const char *const RECENT_TILES =
    "st.mapRecent.map((used) => [used.tile, used.w, used.h].join(':')).join()";

// The map tab lists the tiles and stamps painted with, the latest first; a click chooses one
static void test_map_recent_tiles(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    char           code[96];
    int            view[4];
    int            list[4];
    int            pos_x;
    int            pos_y;
    int            tile;

    prv_map_tab(con);
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    prv_area(con, "mapRecent", list);
    // The folder of the editor's settings, which the host makes
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));

    // A tile chosen is not yet used; it is once it is painted with
    prv_strip_cell(con, "mapTiles", 5, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "");
    prv_click(con, view[0] + 12, view[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "5:1:1");
    prv_strip_cell(con, "mapTiles", 9, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_click(con, view[0] + 20, view[1] + 20);
    prv_click(con, view[0] + 28, view[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "9:1:1,5:1:1");

    // A stamp is listed whole
    prv_pick_stamp(con, 17, 34);
    prv_click(con, view[0] + 44, view[1] + 44);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "17:2:2,9:1:1,5:1:1");

    // A click on the list chooses again, and uses nothing: the order stays
    prv_area(con, "mapRecent", list);
    prv_click(con, list[0] + 2 * 16 + 8, list[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapTile, String(st.mapStampRect)].join()"), "5,null");
    prv_click(con, list[0] + 8, list[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTile + JSON.stringify(st.mapStampRect)"),
                      "17{\"x0\":1,\"y0\":1,\"x1\":2,\"y1\":2}");
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "17:2:2,9:1:1,5:1:1");
    // Past the last of the list is nothing to choose
    prv_click(con, list[0] + 3 * 16 + 8, list[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTile"), "17");

    // The eraser uses no tile
    prv_tap(con, SDL_SCANCODE_E);
    prv_frames(con, 1);
    prv_click(con, view[0] + 12, view[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "17:2:2,9:1:1,5:1:1");
    prv_tap(con, SDL_SCANCODE_B);
    prv_frames(con, 1);

    // The list keeps the last twelve, and they are saved with the editor's settings
    for (tile = 40; tile < 53; ++tile) {
        snprintf(code, sizeof(code), "st.mapTile = %d; st.mapStampRect = null; 0", tile);
        (void)prv_js(con, code);
        prv_click(con, view[0] + 12, view[1] + 60);
    }
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.mapRecent.length, st.mapRecent[0].tile, "
                             "st.mapRecent[11].tile].join()"),
                      "12,52,41");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"mapRecent\":[[52,1,1],[51,1,1],") !=
               NULL);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"mapRecent\":[[52,1,1],[51,1,1],") !=
               NULL);

    // A tile or stamp that is no longer on the sheet is not listed
    (void)prv_js(con,
                 "st.mapRecent = [{ tile: 500, w: 1, h: 1 }, { tile: 15, w: 2, h: 1 }, "
                 "{ tile: 7, w: 1, h: 1 }]; 0");
    prv_frames(con, 1);
    prv_click(con, list[0] + 8, list[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapTile"), "7");
    prv_close(con);

    // The list is read back with the settings, without what is no tile and a size
    prv_save(".dithr/editor.json",
             "{\"mapRecent\":[[3,1,1],[4,0,1],\"x\",[5,2,2,2],[-1,1,1],[6,1,2],[7,1.5,1]]}");
    con = prv_open_written();
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, RECENT_TILES), "3:1:1,6:1:2");
    prv_close(con);
    DTR_PASS();
}

// The map view opens with tiles large enough to see and to hit, and keeps the zoom chosen
/*
 * FIT shows the whole map with its tiles as large as that lets them be, which
 * need not be a whole zoom, and - and = pass through it between the whole ones.
 */
static void test_map_fit_zoom(void)
{
    const char *zoom   = "[st.mapFit, st.mapZoom, mapView.tileSizeW(), mapView.tileSizeH()].join()";
    const char *cam    = "[st.mapCamX, st.mapCamY].join()";
    dtr_console_t *con = prv_open();
    int            view[4];
    int            full[4];
    int            box[4];
    int            fit;
    char           fitted[64];
    char           text[64];

    (void)prv_js(con, "map.create(40, 22, 'default'); 0");
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    prv_area(con, "mapView", full);
    prv_area(con, "mapZoom:value", box);
    fit = SDL_min(full[2] / 40, full[3] / 22);
    // The window the tests have shows this map whole between two of the zooms, and so
    // wide that its corner would lie behind the zoom's box
    DTR_ASSERT(fit > 8 && fit < 16);
    DTR_ASSERT(full[0] + (40 * fit) > box[0]);
    snprintf(fitted, sizeof(fitted), "true,2,%d,%d", fit, fit);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,3,24,24");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapView.canFit()"), "true");

    // - goes from 3 to 2, to the fit, to 1, and stays there
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,2,16,16");
    (void)prv_js(con, "st.mapCamX = 6; st.mapCamY = 4; 0");
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), fitted);
    DTR_ASSERT_EQ_STR(prv_js(con, cam), "0,0");
    // The view starts under the zoom's box, which would hide the map's corner
    prv_frames(con, 1);
    prv_area(con, "mapView", view);
    DTR_ASSERT(view[1] >= box[1] + box[3]);
    DTR_ASSERT_EQ_INT(view[1] + view[3], full[1] + full[3]);
    // All of it shows, so there is no minimap
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[40 * mapView.tileSizeW() <= areas.mapView.w, "
                             "22 * mapView.tileSizeH() <= areas.mapView.h, "
                             "(areas.mapMinimap?.w ?? 0)].join()"),
                      "true,true,0");
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,1,8,8");
    // ... and has that room back at another zoom
    prv_frames(con, 1);
    snprintf(text, sizeof(text), "%d", full[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "areas.mapView.y"), text);
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,1,8,8");
    // = comes back the same way
    prv_tap(con, SDL_SCANCODE_EQUALS);
    snprintf(fitted, sizeof(fitted), "true,1,%d,%d", fit, fit);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), fitted);
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,2,16,16");

    // The FIT button, from a view that is scrolled; the stepper steps on from the fit
    (void)prv_js(con, "st.mapCamX = 6; st.mapCamY = 4; 0");
    prv_click_button(con, "mapFit");
    snprintf(fitted, sizeof(fitted), "true,2,%d,%d", fit, fit);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), fitted);
    DTR_ASSERT_EQ_STR(prv_js(con, cam), "0,0");
    prv_click_button(con, "mapZoom:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,2,16,16");
    prv_click_button(con, "mapZoom:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), fitted);
    prv_click_button(con, "mapZoom:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,1,8,8");

    // 0 is its key. A press paints the cell that is under the pointer at that size
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_tap(con, SDL_SCANCODE_0);
    snprintf(fitted, sizeof(fitted), "true,1,%d,%d", fit, fit);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), fitted);
    (void)prv_js(con, "st.mapTile = 3; st.mapTool = 0; 0");
    prv_click(con, view[0] + (5 * fit) + 1, view[1] + (3 * fit) + 1);
    prv_click(con, view[0] + (39 * fit) + fit - 1, view[1] + (21 * fit) + fit - 1);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[map.get(5, 3), map.get(4, 3), map.get(5, 2), map.get(39, 21)].join()"),
        "4,0,0,4");

    // An object drawn there has the cells the pointer went over, in the map's own pixels
    (void)prv_js(con, "map.addObjectLayer('things'); st.mapLayer = 1; 0");
    prv_frames(con, 2);
    prv_drag(
        con, view[0] + (10 * fit), view[1] + (5 * fit), view[0] + (12 * fit), view[1] + (7 * fit));
    DTR_ASSERT_EQ_STR(
        prv_js(
            con,
            "(() => { const o = map.layerObjects(1)[0]; return [o.x, o.y, o.w, o.h].join(); })()"),
        "80,40,24,24");
    (void)prv_js(con, "st.mapLayer = 0; 0");

    // It is kept with the editor's settings, and Home goes back to the zoom the view opens at
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"mapFit\":true") != NULL);
    prv_tap(con, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,3,24,24");
    prv_close(con);

    // A map that does not fit at zoom 1 has no fit: 0 says so, and - goes straight to 1
    con = prv_open();
    prv_give_map(con);
    prv_ctrl(con, SDL_SCANCODE_4);
    (void)prv_js(con, "st.mapZoom = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapView.canFit()"), "false");
    prv_tap(con, SDL_SCANCODE_0);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapFit, st.msg].join()"),
                      "false,The map is larger than the view at zoom 1");
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,1,8,8");
    // One that was fitted, in a window it no longer fits, is shown at zoom 1
    (void)prv_js(con, "st.mapFit = true; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[mapView.tileSizeW(), mapView.mapScale()].join()"), "8,1");
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, zoom), "false,2,16,16");
    prv_close(con);
    DTR_PASS();
}

static void test_map_opens_with_larger_tiles(void)
{
    dtr_console_t *con = prv_open();

    prv_give_map(con);
    // 8-pixel tiles open at 3x, 24 pixels; Home goes back there
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "3");
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_MINUS);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "2");
    // The zoom chosen is kept with the editor's settings
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_tap(con, SDL_SCANCODE_MINUS);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"mapZoom\":1") != NULL);
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "3");
    prv_close(con);

    // ... and read back; one that is no zoom is not
    prv_save(".dithr/editor.json", "{\"mapZoom\":2}");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "2");
    prv_close(con);
    prv_save(".dithr/editor.json", "{\"mapZoom\":9}");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "3");
    prv_close(con);

    // Larger tiles open at a smaller zoom: 12 by 8 at 2x, 16 by 16 at 1x
    con = prv_open_tiled(12, 8, 48, 32);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "2");
    prv_close(con);
    con = prv_open_tiled(16, 16, 64, 64);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapZoom"), "1");
    prv_close(con);
    DTR_PASS();
}

// The status bar's right end says what the pointer can do where it is
static void test_hint_line(void)
{
    dtr_console_t *con  = prv_open_tiled(8, 8, 128, 64);
    const char    *hint = "hints.currentHint()";
    int            area[4];
    int            foot[4];
    int            pos_x;
    int            pos_y;
    int            grey;

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    (void)prv_js(con, "st.msg = ''; 0");
    grey = SDL_atoi(prv_js(con, "config.GUTFG"));
    // The right end of the tab's part of the status bar: its last 160 pixels, where no tab
    // writes, left of the PANEL button
    foot[0] = SDL_atoi(prv_js(con, "sys.width() - st.statusEndW - 160"));
    foot[1] = SDL_atoi(prv_js(con, "sys.height() - config.STATUS_H"));
    foot[2] = 160;
    foot[3] = SDL_atoi(prv_js(con, "config.STATUS_H"));

    // Nothing under the pointer has a hint: nothing is written
    prv_move(con, 100, 320);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, foot, grey), 0);

    // The palette, the sheet strip, a pixel of the sprite
    prv_area(con, "sprPal", area);
    prv_move(con, area[0] + 3, area[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "Click: the color on L  Right-click: on R");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, foot, grey) > 40);
    prv_strip_cell(con, "sprGrid", 3, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_js(con, hint), "Tab: whole sheet") != NULL);
    prv_area(con, "sprCanvas", area);
    prv_move(con, area[0] + area[2] / 2, area[1] + area[3] / 3);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_js(con, hint), "Alt+click: pick color") != NULL);

    // A status message is news: it is shown in the hint's place
    (void)prv_js(con, "st.msg = 'Saved'; st.msgT = 3; 0");
    prv_frames(con, 1);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, foot, grey) > 0);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, foot, grey) < 80);
    (void)prv_js(con, "st.msg = ''; 0");

    // The sheet view says how it closes
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "Click: choose  Tab or Esc: close");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);

    // The map tab: the view, the layer list, the strip
    prv_give_map(con);
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    prv_area(con, "mapView", area);
    prv_move(con, area[0] + area[2] / 2, area[1] + 10);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "Alt+click: pick up  Space+drag: pan");
    prv_area(con, "mapLayerList", area);
    prv_move(con, area[0] + 4, area[1] + 4);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_js(con, hint), "F2: rename") != NULL);
    prv_strip_cell(con, "mapTiles", 3, &pos_x, &pos_y);
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_js(con, hint), "Shift+drag: stamp") != NULL);

    // The panel's top edge says that it drags
    (void)prv_js(con, "st.panelOpen = true; 0");
    prv_frames(con, 2);
    prv_area(con, "dividerPanel", area);
    prv_move(con, area[0] + 40, area[1] + area[3] / 2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "Drag: resize  Double click: reset");
    prv_close(con);
    DTR_PASS();
}

// The top bar's buttons undo and redo in the tab shown, and save everything; SAVE is the code's
static void test_top_bar_buttons(void)
{
    dtr_console_t *con   = prv_open_tiled(8, 8, 128, 64);
    const char    *lit   = "(() => { let n = 0; for (let y = 0; y < 8; y++) "
                           "for (let x = 0; x < 8; x++) n += gfx.sget(x, y) ? 1 : 0; return n; })()";
    const char    *tiles = "(() => { let n = 0; for (let y = 0; y < 8; y++) "
                           "for (let x = 0; x < 8; x++) n += map.get(x, y, 0) ? 1 : 0; return n; })()";
    int            area[4];
    int            btn[4];
    int            code[4];
    int            undo[4];

    // The code tab: a letter typed is undone and redone
    prv_frames(con, 2);
    prv_type(con, "q");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0][0]"), "q");
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);
    DTR_ASSERT(prv_js(con, "st.buf[0][0]")[0] != 'q');
    prv_click_button(con, "top:redo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0][0]"), "q");
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);

    // The sprite tab: a pixel painted
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    (void)prv_js(con, "st.sprCol = 6; 0");
    prv_area(con, "sprCanvas", area);
    prv_click(con, area[0] + area[2] / 2, area[1] + area[3] / 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, lit), "1");
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, lit), "0");
    prv_click_button(con, "top:redo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, lit), "1");

    // SAVE ALL writes the sheet and the code. With nothing left to save it takes no press
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprDirty, st.dirty].join()"), "true,true");
    prv_click_button(con, "top:saveAll");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprDirty, st.dirty, st.msg].join()"),
                      "false,false,All saved");
    (void)prv_js(con, "st.msg = ''; 0");
    prv_click_button(con, "top:saveAll");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "");

    // A button names itself and its key below the bar, once the pointer rests on it.
    // This comes after the saves: an edit saves itself while the pointer rests
    prv_area(con, "top:saveAll", btn);
    prv_move(con, btn[0] + 4, btn[1] + 4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.tipShown())"), "null");
    prv_frames(con, 32);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().id"), "top:saveAll");
    DTR_ASSERT(strstr(prv_js(con, "uikit.tipShown().lines[0]"), "SAVE ALL \xc2\xb7 ") != NULL);
    DTR_ASSERT(strstr(prv_js(con, "uikit.tipShown().lines[0]"), "+Shift+S") != NULL);
    DTR_ASSERT(SDL_atoi(prv_js(con, "uikit.tipShown().box.y")) >=
               SDL_atoi(prv_js(con, "config.TAB_H")));

    // The map tab: a tile painted
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "st.mapTile = 5; 0");
    prv_area(con, "mapView", area);
    prv_click(con, area[0] + 12, area[1] + 12);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "1");
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "0");
    prv_click_button(con, "top:redo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "1");

    // The settings page has the whole window: where the buttons of the bar and
    // the tabs were takes no press
    prv_area(con, "top:undo", undo);
    prv_area(con, "tab:0", code);
    prv_click_button(con, "settings");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    prv_click(con, undo[0] + 2, undo[1] + 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "1");
    prv_click(con, code[0] + 2, code[1] + 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "3");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "false");

    // The GAME tab has nothing to undo
    prv_click_button(con, "tab:6");
    prv_frames(con, 1);
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "6");
    DTR_ASSERT_EQ_STR(prv_js(con, tiles), "1");

    // SAVE, at the end of the row of open files, saves the file shown. With nothing to
    // save it takes no press. Other tabs have no SAVE: what they hold saves itself
    DTR_ASSERT_EQ_STR(prv_js(con, "String(areas['top:save'])"), "undefined");
    // The tile painted above has saved itself by then: nothing is left for SAVE ALL
    DTR_ASSERT(prv_until(con, "!st.mapDirty"));
    DTR_ASSERT_EQ_STR(prv_js(con, "somethingToSave()"), "false");
    prv_click_button(con, "tab:0");
    prv_frames(con, 2);
    prv_type(con, "q");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, somethingToSave()].join()"), "true,true");
    prv_area(con, "file:save", btn);
    prv_area(con, "file:0", code);
    DTR_ASSERT(btn[1] >= code[1] && btn[1] + btn[3] <= code[1] + code[3]);
    DTR_ASSERT(btn[0] > code[0] + code[2]);
    prv_click_button(con, "file:save");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, somethingToSave()].join()"), "false,false");
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "Saved") != NULL);
    (void)prv_js(con, "st.msg = ''; 0");
    prv_click_button(con, "file:save");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "");
    prv_close(con);
    DTR_PASS();
}

// A sheet smaller than one tile has no sprites: nothing to select or draw on
static void test_sheet_smaller_than_a_tile(void)
{
    dtr_console_t *con = prv_open_tiled(64, 64, 32, 32);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetW() + 'x' + gfx.sheetH()"), "32x32");
    (void)prv_js(con, "st.sprCol = 7; 0");
    prv_click(con, 300, 200);
    prv_click(con, 400, 225);
    prv_click(con, 200, 100);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "let lit = 0; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) "
               "if (gfx.sget(x, y)) lit++; lit + ',' + st.sprSel"),
        "0,0");
    // The map tab has no tiles to pick, and keeps running
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_close(con);
    DTR_PASS();
}

// A level that cannot be made does not stay listed in cart.json
static void test_failed_level_is_not_listed(void)
{
    dtr_console_t              *con;
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};

    prv_write_project("{\"code\": \"dist/main.js\", \"maps\": [\"a.json\"]}");
    prv_save("a.json", LEVEL_A);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    prv_map_tab(con);
    (void)prv_js(con, "map.create = () => false; 0");
    prv_frames(con, 2);
    prv_click_button(con, "mapNew");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    // The pop-up stays and says why
    DTR_ASSERT(strstr(prv_js(con, MAP_FORM), "too large") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.current()"), "alpha");
    DTR_ASSERT(strstr(prv_file("cart.json"), "map_1") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "files.maps.join()"), "a.json");
    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Other editor bugs (0.10.1)
// ------------------------------------------------------------------

/*
 * The code tab's FILES pane lists the project's folders and files as a tree,
 * without tool folders and dot names. A press opens a file or shuts a folder;
 * Ctrl+O gives the tree the keys. The open files are tabs that close.
 */
static void test_files_pane(void)
{
    const char    *has = "(n => filesPane.fileRows().some(r => r.path === n))";
    const char    *row = "filesPane.fileRows().findIndex(r => r.path === '%s')";
    dtr_console_t *con = prv_open();
    char           code[1024];
    char           lines[1024];
    int            list[4];
    int            text[4];
    int            tab[4];
    int            line;
    int            at;

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/node_modules"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.hidden"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("node_modules/dep.js", "x");
    prv_save(".hidden/h.txt", "x");
    prv_save("dist/main.js", "x");
    prv_save("notes/a.txt", "one\ntwo\n");
    prv_save("notes/b.txt", "three\nfour\n");
    lines[0] = '\0';
    for (at = 0; at < 200; ++at) {
        SDL_strlcat(lines, "row\n", sizeof(lines));
    }
    prv_save("notes/c.txt", lines);

    // The tree has the column: the outline under it is folded down
    (void)prv_js(con, "st.outlineShut = true; 0");
    // The tree is read again when a file changes on disk. A folder is shut
    // until it is opened: the one the file shown is in is open
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    snprintf(code,
             sizeof(code),
             "[%s('notes'), %s('notes/a.txt'), %s('src'), %s('src/main.ts'), st.filesOpen].join()",
             has,
             has,
             has,
             has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,false,true,true,src");
    prv_area(con, "files", list);
    prv_click(con, list[0] + 40, list[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.join()"), "notes,src");
    // Folders first, each with what is in it, and no tool folder or dot name
    snprintf(code,
             sizeof(code),
             "[%s('notes'), %s('notes/a.txt'), %s('src/main.ts'), %s('cart.json'), "
             "%s('node_modules'), %s('node_modules/dep.js'), %s('.hidden'), %s('dist'), "
             "%s('dist/main.js')].join()",
             has,
             has,
             has,
             has,
             has,
             has,
             has,
             has,
             has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,true,true,true,false,false,false,false,false");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(r => [r[0].path, r[1].path, r[2].path, r[1].depth, "
                             "r.findIndex(x => !x.dir && x.depth === 0) > "
                             "r.findIndex(x => x.path === 'src')].join())(filesPane.fileRows())"),
                      "notes,notes/a.txt,notes/b.txt,1,true");
    // ... each once, where it is: a file in a folder is not one of the project's own too
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['src/main.ts', 'notes/a.txt', 'cart.json'].map(p => "
                             "filesPane.fileRows().filter(r => r.path === p || r.name === p)"
                             ".map(r => r.depth).join('+')).join()"),
                      "1,1,0");
    line = SDL_atoi(prv_js(con, "uikit.size.line"));
    // The pane has the left of the tab, and the code the rest
    prv_area(con, "files", list);
    prv_area(con, "codeText", text);
    DTR_ASSERT(list[0] + list[2] < text[0]);
    DTR_ASSERT_EQ_STR(prv_js(con, "areas.files.w < config.FILES_W"), "true");

    // A press on a file opens it; the keys are the code's
    prv_click(con, list[0] + 40, list[1] + (2 * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.openFiles.length, String(uikit.focus())].join()"),
                      "notes/b.txt,2,null");
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "xthree");
    // ... and a press on one that is open shows it
    snprintf(code, sizeof(code), row, "src/main.ts");
    at = SDL_atoi(prv_js(con, code));
    prv_click(con, list[0] + 40, list[1] + (at * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.openFiles.length].join()"), "src/main.ts,2");

    // A press below the last row opens nothing and does not take the keys
    prv_click(con, list[0] + 40, list[1] + list[3] - 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, String(uikit.focus())].join()"), "src/main.ts,null");

    // A press on a folder shuts it, and another opens it
    prv_click(con, list[0] + 40, list[1] + 6);
    prv_frames(con, 2);
    snprintf(code, sizeof(code), "[%s('notes'), %s('notes/a.txt')].join()", has, has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,false");
    prv_click(con, list[0] + 40, list[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,true");
    // ... the one the file shown is in too: it stays shut until another of its files is shown
    snprintf(code, sizeof(code), row, "src");
    at = SDL_atoi(prv_js(con, code));
    prv_click(con, list[0] + 40, list[1] + (at * line) + 6);
    prv_frames(con, 4);
    snprintf(code, sizeof(code), "[%s('src/main.ts'), st.fname, st.filesOpen].join()", has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "false,src/main.ts,notes");
    prv_click(con, list[0] + 40, list[1] + (2 * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "false,notes/b.txt,notes");
    prv_click_button(con, "file:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,src/main.ts,notes,src");

    // Ctrl+O gives the tree the keys, on the file shown: the arrows choose,
    // and what is typed is not the code's
    prv_click(con, list[0] + 40, list[1] + (2 * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "notes/b.txt");
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), filesPane.filesFocused()].join()"),
                      "files,true");
    prv_type(con, "z");
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], st.cy].join()"), "xthree,0");
    // Enter opens the choice, and the keys go to the code with it
    prv_tap(con, SDL_SCANCODE_UP);
    prv_tap(con, SDL_SCANCODE_UP);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, String(uikit.focus())].join()"), "notes/a.txt,null");
    // Esc gives the keys back without opening anything
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, String(uikit.focus())].join()"), "notes/a.txt,null");
    // A chord of the code's is the code's from the tree, and takes the keys with it
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), tabAsk.tabAskOpen()].join()"),
                      "tabAsk:name,true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    // The Esc that shuts the help is the help's: the tree keeps the keys
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, uikit.focus()].join()"), "true,files");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, uikit.focus()].join()"), "false,files");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    // ... and so does going to a problem's place, as F8 does
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.goToPlace({ file: 'notes/a.txt', line: 1, col: 1 })"),
                      "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[String(uikit.focus()), st.fname, st.cy].join()"),
                      "null,notes/a.txt,0");
    // ... and so does a press in the code, which is the code's
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_click(con, text[0] + 2, text[1] + 20);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[String(uikit.focus()), st.cy].join()"), "null,1");

    // The wheel over the tree is not the code's; over the code it is, whoever has the keys
    snprintf(code, sizeof(code), row, "notes/c.txt");
    at = SDL_atoi(prv_js(con, code));
    prv_click(con, list[0] + 40, list[1] + (at * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.buf.length].join()"), "notes/c.txt,201");
    prv_move(con, list[0] + 40, list[1] + 6);
    prv_wheel(con, -2.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.targetOy"), "0");
    prv_move(con, text[0] + 40, text[1] + 40);
    prv_wheel(con, -2.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.targetOy"), "6");
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_wheel(con, -1.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), st.targetOy].join()"), "files,9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);

    // A file the editor writes is in the tree with no word from the host
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('notes/d.txt', 'x')"), "true");
    prv_frames(con, 1);
    snprintf(code, sizeof(code), "%s('notes/d.txt')", has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true");

    // One folder is listed, and nothing below it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(l => [l.files.sort().join('+'), l.dirs.join('+')].join())"
                             "(dev.listFolder('notes'))"),
                      "a.txt+b.txt+c.txt+d.txt,");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(l => [l.dirs.includes('src'), l.dirs.includes('node_modules'), "
                             "l.files.includes('cart.json'), l.files.includes('main.ts'), "
                             "l.files.includes('src')].join())(dev.listFolder())"),
                      "true,true,true,false,false");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[dev.listFolder('nowhere'), dev.listFolder('../x'), "
                             "dev.listFolder('cart.json')].map(String).join()"),
                      "null,null,null");

    // The open files are tabs: a press shows one, its cross closes it. One
    // with edits is asked about first
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.map(f => f.path).join()"),
                      "src/main.ts,notes/b.txt,notes/a.txt,notes/c.txt");
    prv_click_button(con, "file:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "src/main.ts");
    prv_area(con, "file:0:close", tab);
    prv_click(con, tab[0] + 3, tab[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.openFiles.length, st.fname].join()"), "3,notes/b.txt");
    prv_area(con, "file:0:close", tab);
    prv_click(con, tab[0] + 3, tab[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.openFiles.length, st.closeAsk].join()"), "3,notes/b.txt");

    // The open folders are kept with the editor's settings, and are open the next time
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"filesOpen\":[\"notes\",\"src\"]") !=
               NULL);
    prv_close(con);
    con = prv_open_written();
    prv_frames(con, 2);
    snprintf(code,
             sizeof(code),
             "[%s('notes/a.txt'), %s('src/main.ts'), st.filesOpen].join()",
             has,
             has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,true,notes,src");
    prv_close(con);
    // ... without what is no folder of the project, and each once
    prv_save(".dithr/editor.json",
             "{\"filesOpen\":[\"notes\",\"gone\",7,\"notes\",\"\",\"../x\",\"cart.json\"]}");
    con = prv_open_written();
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,true,notes,src");
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"filesOpen\":[\"notes\",\"src\"]") !=
               NULL);

    // A file in a folder the tree leaves out opens the folders above it once: they shut by hand
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/src/build"));
    prv_save("src/build/gen.ts", "x\n");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "problems.goToPlace({ file: 'src/build/gen.ts', line: 1, col: 1 })"), "true");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.filesOpen].join()"), "src/build/gen.ts,notes,src");
    prv_area(con, "files", list);
    snprintf(code, sizeof(code), row, "src");
    at = SDL_atoi(prv_js(con, code));
    prv_click(con, list[0] + 40, list[1] + (at * line) + 6);
    prv_frames(con, 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.join()"), "notes");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.join()"), "notes");
    // ... and a folder made since the tree was read is opened when the tree has it
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/later"));
    prv_save("later/x.txt", "x\n");
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.goToPlace({ file: 'later/x.txt', line: 1, col: 1 })"),
                      "true");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.filesOpen].join()"), "later/x.txt,notes");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.join()"), "later,notes");
    prv_close(con);
    DTR_PASS();
}

/*
 * The SEARCH pane, beside FILES in the code tab's left column: what is typed
 * is looked for in every file, the matches are listed, and Enter, F3 and a
 * press go to them. The column folds away
 */
static void test_search_pane(void)
{
    const char    *found = "(f => [f.matches, f.files.join('+'), f.error].join())"
                           "(searchPane.searchFound())";
    const char    *place = "[st.fname, st.cy, st.anchor ? st.anchor.x : -1, st.cx].join()";
    dtr_console_t *con   = prv_open();
    int            list[4];
    int            head[4];
    int            text[4];
    int            line;

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save("notes/a.txt", "glowworm one\nno\n  Glowworm two glowworm\n");
    prv_save("notes/b.txt", "x glowworms\n");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    line = SDL_atoi(prv_js(con, "uikit.size.line"));

    // Ctrl+Shift+F shows the pane in the place of FILES, wider, with the keys in its field
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideTab, codeShell().files.w === config.FILES_W].join()"),
                      "0,true");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sideTab, uikit.focus(), codeShell().files.w === config.SEARCH_W].join()"),
        "1,search:text,true");
    // What is typed is looked for in every file, a moment after the last key: any case
    prv_type(con, "glowworm");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// score keeper");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "4,notes/a.txt+notes/b.txt,");

    // Enter goes to the next match, through the files and round; the keys stay in the field
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,0,0,8");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,2,2,10");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,2,15,23");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/b.txt,0,2,10");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,0,0,8");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "search:text");
    // ... and Shift+Enter to the one before, and F3 and Shift+F3 do the same
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/b.txt,0,2,10");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_F3);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,2,15,23");
    prv_tap(con, SDL_SCANCODE_F3);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/b.txt,0,2,10");
    // The order of the files is as it was: stepping through them does not change it
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "4,notes/a.txt+notes/b.txt,");

    // The matches in the file shown are marked in the code
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "searchPane.searchMarks().map(l => l.map(h => h.x + ':' + h.len)"
                             ".join('+')).join()"),
                      "0:8,,2:8+15:8,");

    // The switches: the same case, a whole word, a regular expression
    prv_click_button(con, "search:case");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "3,notes/a.txt+notes/b.txt,");
    // ... and the keys are still the field's
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "search:text");
    prv_click_button(con, "search:case");
    prv_click_button(con, "search:word");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "3,notes/a.txt,");
    prv_click_button(con, "search:word");
    prv_click_button(con, "search:regex");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "gl.wworms?$");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "2,notes/a.txt+notes/b.txt,");
    // What is no regular expression is said so, and Enter goes nowhere
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "glow(");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "0,,Not a regular expression");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "notes/a.txt");
    prv_click_button(con, "search:regex");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "glowworm");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "4,notes/a.txt+notes/b.txt,");

    // A press on a line of the list shows it in the code, and the keys are the code's
    prv_area(con, "search:list", list);
    prv_click(con, list[0] + 60, list[1] + (2 * line) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,2,2,10");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    // ... where F3 goes on to the next
    prv_tap(con, SDL_SCANCODE_F3);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "notes/a.txt,2,15,23");
    // A press on a file's row folds its lines away, and another brings them back
    prv_area(con, "search:file:1", head);
    DTR_ASSERT_EQ_INT(head[1], list[1] + (3 * line));
    prv_click_button(con, "search:file:0");
    prv_frames(con, 2);
    prv_area(con, "search:file:1", head);
    DTR_ASSERT_EQ_INT(head[1], list[1] + line);
    prv_click_button(con, "search:file:0");
    prv_frames(con, 2);
    prv_area(con, "search:file:1", head);
    DTR_ASSERT_EQ_INT(head[1], list[1] + (3 * line));

    // An open file is searched as it is in the editor, edits and all
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_type(con, "glowworm ");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, searchPane.searchFound().matches].join()"), "true,5");
    // ... and a file made since is searched too
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('notes/c.txt', 'a glowworm')"), "true");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "6,notes/a.txt+notes/b.txt+notes/c.txt,");
    // ... and one that is not open is read again when it changes on disk, as the host reports
    prv_save("notes/c.txt", "none\n");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 20);
    DTR_ASSERT_EQ_STR(prv_js(con, found), "5,notes/a.txt+notes/b.txt,");

    // Under the help the field takes no key, and has the keys again when the help is shut
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "search:text");
    // A chord that is no one's leaves the keys where they are
    prv_ctrl(con, SDL_SCANCODE_E);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "search:text");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    prv_type(con, "q");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, searchPane.searchQuery().text].join()"),
                      "true,glowworm");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, uikit.focus()].join()"), "false,search:text");
    // Esc gives the keys to the code, and what is looked for stays
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[String(uikit.focus()), st.sideTab, searchPane.searchQuery().text].join()"),
        "null,1,glowworm");
    // A press on the pane's own tab gives them back to the field
    prv_click_button(con, "files:pane:tab:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideTab, uikit.focus()].join()"), "1,search:text");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);

    // Ctrl+Shift+F looks for what the code has chosen
    (void)prv_js(con, "st.cy = 1; st.anchor = { x: 0, y: 1 }; st.cx = 2; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), searchPane.searchQuery().text].join()"),
                      "search:text,no");

    // A press on FILES shows the tree again, and one on SEARCH the search with the keys
    prv_click_button(con, "files:pane:tab:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[st.sideTab, String(uikit.focus()), "
               "codeShell().files.w === config.FILES_W, searchPane.searchMarks()].join()"),
        "0,null,true,");
    prv_click_button(con, "files:pane:tab:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideTab, uikit.focus()].join()"), "1,search:text");

    // Ctrl+B folds the column away to a strip, and that is kept with the editor's settings
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.sideShut, String(uikit.focus()), "
                             "codeShell().files.w === config.SIDE_SHUT_W].join()"),
                      "true,null,true");
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"sideShut\":true") != NULL);
    // ... where the code is typed in as ever
    prv_area(con, "codeText", text);
    prv_click(con, text[0] + 2, text[1] + 2);
    prv_type(con, "z");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0][0]"), "z");
    // The arrow on the strip brings it back, and the one at its head folds it
    prv_click_button(con, "unfold:left");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideShut, st.sideTab].join()"), "false,1");
    prv_click_button(con, "files:pane:fold");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sideShut"), "true");
    // Ctrl+Shift+E shows FILES with the keys in the tree, from wherever
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_E);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideShut, st.sideTab, uikit.focus()].join()"),
                      "false,0,files");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_frames(con, 2);
    // ... as Ctrl+O does, and Ctrl+Shift+F the search
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideShut, st.sideTab, uikit.focus()].join()"),
                      "false,0,files");
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_frames(con, 2);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_F);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sideShut, st.sideTab, uikit.focus()].join()"),
                      "false,1,search:text");
    prv_close(con);

    // The column opens folded if it was left so
    prv_save(".dithr/editor.json", "{\"sideShut\":true}");
    con = prv_open_written();
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sideShut, codeShell().files.w === config.SIDE_SHUT_W].join()"),
        "true,true");
    prv_close(con);
    DTR_PASS();
}

/*
 * The outline of the file shown, under FILES: what it lists, the entry the
 * caret is in, a press on one, and when it is not there
 */
static void test_code_outline(void)
{
    dtr_console_t *con  = prv_open();
    const char    *rows = "outlinePane.outlineShown().map(e => e.kind[0] + e.name + e.line).join()";
    const char    *drawn = "['outline', 'outline:pane:fold'].map(n => n in areas).join()";
    const char    *clear = "delete areas.outline; delete areas['outline:pane:fold']; 0";
    const char    *on    = "uikit.theme.on";
    char           code[64];
    int            list[4];
    int            files[4];
    int            tall;
    int            line;
    int            at;

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    // The file the editor opens with has its functions listed, and not its variable
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "src/main.ts");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "faddScore3,fresetScore7");

    // A text that is typed is read when the typing rests, not at every key
    (void)prv_js(con,
                 "st.buf.length = 0; st.buf.push('// head', \"type Mode = 'a';\", "
                 "'const TILE = 8;', 'function one() {', '    return TILE;', '}', "
                 "'function two() {}', 'const three = () => 3;', ...Array(60).fill(''), "
                 "'class Last {}'); "
                 "st.cy = 0; st.cx = 0; st.oy = 0; st.targetOy = 0; st.invalidateCaches(); 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "faddScore3,fresetScore7");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "tMode1,fone3,ftwo6,fthree7,cLast68");

    // The pane is under FILES, in its column, and has what FILES leaves
    prv_area(con, "outline", list);
    prv_area(con, "files", files);
    line = SDL_atoi(prv_js(con, "uikit.size.line"));
    DTR_ASSERT(list[1] > files[1] + files[3]);
    DTR_ASSERT_EQ_INT(list[0], files[0]);
    DTR_ASSERT_EQ_INT(list[2], files[2]);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(s => [s.files.y === 0, s.files.h + config.PANE_GAP + s.outline.h, "
                             "s.outline.y + s.outline.h].join())"
                             "(outlinePane.splitSide({ x: 0, y: 0, w: 150, h: 300 }))"),
                      "true,300,300");

    // ... in whole rows. When the two need more than the column has, the one
    // that needs less than half has what it needs, and neither has fewer
    // rows than its least
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[150, 152, 200, 301, 500].map(h => (s => (s.outline.h - "
                             "uikit.size.title - uikit.size.inner) % uikit.size.line)"
                             "(outlinePane.splitSide({ x: 0, y: 0, w: 150, h: h + 2 }))).join()"),
                      "0,0,0,0,0");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "(() => { const rows = (h) => (s => [Math.floor((s.files.h - 42) / 12), "
               "(s.outline.h - 24) / 12].join('+'))"
               "(outlinePane.splitSide({ x: 0, y: 0, w: 150, h })); "
               "const keep = st.buf; const out = [rows(500), rows(170)]; "
               "st.buf = Array.from({ length: 40 }, (_, i) => `function f${i}() {}`); "
               "st.invalidateCaches(); st.fname = 'src/long.ts'; "
               "out.push(rows(500), rows(200), rows(170)); "
               "st.fname = 'src/main.ts'; st.buf = keep; st.invalidateCaches(); "
               "outlinePane.outlineShown(); return out.join(); })()"),
        "4+32,4+4,4+32,4+7,4+4");

    // The entry the caret is in is lit: none over the first, then the last
    // that starts at the caret's line or above it
    for (at = 0; at < 5; ++at) {
        DTR_ASSERT(!prv_is_colour(con, list[0] + 1, list[1] + (at * line) + 1, on));
    }
    (void)prv_js(con, "st.cy = 4; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_is_colour(con, list[0] + 1, list[1] + line + 1, on));
    DTR_ASSERT(!prv_is_colour(con, list[0] + 1, list[1] + 1, on));
    DTR_ASSERT(!prv_is_colour(con, list[0] + 1, list[1] + (2 * line) + 1, on));
    (void)prv_js(con, "st.cy = 30; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_is_colour(con, list[0] + 1, list[1] + (3 * line) + 1, on));
    DTR_ASSERT(!prv_is_colour(con, list[0] + 1, list[1] + line + 1, on));

    // A press on an entry puts the caret at its line, with a few lines over
    // one that was out of sight; the keys stay the code's
    (void)prv_js(con, "st.cy = 0; st.cx = 3; st.anchor = { x: 0, y: 0 }; 0");
    prv_click(con, list[0] + 30, list[1] + (4 * line) + 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.cy, st.cx, st.anchor, st.oy === 68 - config.SCROLL_MARGIN, "
                             "String(uikit.focus())].join()"),
                      "68,0,,true,null");
    DTR_ASSERT(prv_is_colour(con, list[0] + 1, list[1] + (4 * line) + 1, on));
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[68]"), "xclass Last {}");
    // ... and the text typed is read again: the outline has it from the frame it rests in
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "tMode1,fone3,ftwo6,fthree7,cLast68");
    (void)prv_js(con, "st.buf[68] = 'class Other {}'; st.invalidateCaches(); 0");
    prv_frames(con, 4);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "tMode1,fone3,ftwo6,fthree7,cLast68");
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "tMode1,fone3,ftwo6,fthree7,cOther68");
    // ... but lines that are others, as after the file is read again from
    // disk, are read at once
    (void)prv_js(con,
                 "st.buf = st.buf.slice(); st.buf[68] = 'class Last {}'; "
                 "st.invalidateCaches(); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "tMode1,fone3,ftwo6,fthree7,cLast68");
    prv_click(con, list[0] + 30, list[1] + 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, st.oy].join()"), "1,0,0");
    // One in sight is gone to where it is: the code does not move
    prv_click(con, list[0] + 30, list[1] + (2 * line) + 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, st.oy].join()"), "6,0,0");

    // The arrow at its head folds it down to its title, which FILES has the
    // room of, and that is kept with the editor's settings
    tall = files[3];
    prv_click_button(con, "outline:pane:fold");
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.outlineShut"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,true");
    prv_area(con, "files", files);
    DTR_ASSERT(files[3] > tall);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(s => s.outline.h === uikit.size.title)"
                             "(outlinePane.splitSide(codeShell().files))"),
                      "true");
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"outlineShut\":true") != NULL);
    prv_click_button(con, "outline:pane:fold");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.outlineShut"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "true,true");
    prv_area(con, "files", files);
    DTR_ASSERT_EQ_INT(files[3], tall);

    // SEARCH has the column to itself
    prv_click_button(con, "files:pane:tab:1");
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,false");
    prv_click_button(con, "files:pane:tab:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "true,true");

    // A column too low for both has FILES alone
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "(least => [least, outlinePane.splitSide({ x: 0, y: 0, w: 150, h: least - 1 })"
               ".outline, outlinePane.splitSide({ x: 0, y: 0, w: 150, h: least }).outline.h > 0]"
               ".join())((2 * uikit.size.title) + (7 * uikit.size.line) + uikit.size.gap + "
               "uikit.size.ctrl + (2 * uikit.size.inner) + config.PANE_GAP)"),
        "152,,true");
    // ... as when the panel is dragged tall in a low window
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    (void)prv_js(con, "st.panelOpen = true; st.panelH = 300; 0");
    prv_frames(con, 2);
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "codeShell().files.h < 152"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,false");
    prv_area(con, "files", files);
    DTR_ASSERT_EQ_STR(prv_js(con, "areas['files:pane:new'].y > areas.files.y"), "true");
    (void)prv_js(con, "st.panelOpen = false; 0");
    DTR_ASSERT(dtr_console_resize(con, 960, 500));
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "true,true");

    // A file that is not code has nothing to list, and says so
    prv_save("words.txt", "function inWords() {}\n");
    (void)prv_js(con, "filesPane.filesChanged(); openFile('words.txt'); 0");
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "No functions or types");
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,true");
    // ... and another file's outline is read at once
    prv_save("src/other.ts", "// other\nexport function inOther(): void {}\n");
    (void)prv_js(con, "filesPane.filesChanged(); openFile('src/other.ts'); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "finOther1");

    // A tree longer than the column, over an outline of one entry: the
    // outline has its least rows and the tree the rest
    for (at = 0; at < 16; ++at) {
        snprintf(code, sizeof(code), "note%d.txt", at);
        prv_save(code, "x\n");
    }
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(s => [filesPane.fileRows().length > 16, "
                             "Math.floor((s.files.h - 42) / 12), (s.outline.h - 24) / 12].join())"
                             "(outlinePane.splitSide({ x: 0, y: 0, w: 150, h: 200 }))"),
                      "true,8,3");

    // With no file open there is no outline
    (void)prv_js(con, "st.openFiles.forEach(f => { f.dirty = false; }); st.dirty = false; 0");
    for (at = 0; at < 3; ++at) {
        prv_ctrl(con, SDL_SCANCODE_W);
        prv_frames(con, 2);
    }
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "0");
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,false");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "No file is open");

    prv_close(con);
    DTR_PASS();
}

// GO TO (Ctrl+P): a function, a file or a line, by its name or its number, from every tab
static void test_goto(void)
{
    dtr_console_t *con   = prv_open();
    const char    *shown = "JSON.stringify(gotoPop.shownGoto())";
    const char    *rows  = "gotoPop.shownGoto().rows.join('|')";
    const char    *code  = "gotoPop.shownGoto().rows.filter(r => r.startsWith('CODE')).join('|')";
    const char    *where =
        "[st.activeTab, st.fname, st.cy, st.settingsOpen, gotoPop.gotoOpen()].join()";

    prv_save("src/more.ts", "// more\n\nexport function scoreBoard() {}\nclass Score {}\n");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);

    // Ctrl+P opens it, empty
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "{\"text\":\"\",\"rows\":[],\"count\":0,\"chosen\":0}");
    DTR_ASSERT_EQ_STR(prv_js(con, "'goto:list' in areas"), "true");
    // What is typed is looked for in every file, and does not go into the code: the
    // whole name first, then its start, then the rest
    prv_type(con, "score");
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "CODE Score · more.ts:4|CODE scoreBoard · more.ts:3|"
                      "CODE addScore · main.ts:4|CODE resetScore · main.ts:8");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// score keeper");

    // Down chooses the next row, and Enter goes there: the file opens at its line
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().chosen"), "1");
    // Page Down and Page Up stop at the ends
    prv_tap(con, SDL_SCANCODE_PAGEDOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().chosen"), "3");
    prv_tap(con, SDL_SCANCODE_PAGEUP);
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().chosen"), "0");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, where), "0,src/more.ts,2,false,false");
    // The Enter that went there is not the code's
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.length"), "5");

    // A number is a line of the file shown; there is none past its last
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "4");
    DTR_ASSERT_EQ_STR(prv_js(con, code), "CODE line 4 · more.ts");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "9");
    DTR_ASSERT_EQ_STR(prv_js(con, code), "");
    // A file that comes on disk while it is open is read; a picture is not listed
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "fresh");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "");
    prv_save("src/fresh.ts", "function freshScore() {}\n");
    prv_save("fresh.png", "not text");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "CODE freshScore · fresh.ts:1|CODE fresh.ts · src/");
    // Esc closes it, and nothing moves
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, where), "0,src/more.ts,2,false,false");

    // Ctrl+P does not open over another question
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gotoPop.gotoOpen(), tabAsk.tabAskOpen()].join()"),
                      "false,true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.tabAskOpen()"), "false");

    // From another tab, over the settings: a press on a row goes there, and the settings close
    (void)prv_js(con, "st.activeTab = 4; 0");
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.settingsOpen"), "true");
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "main");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "CODE main.ts · src/");
    for (int gone = 0; gone < 4; ++gone) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_type(con, "reset");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "CODE resetScore · main.ts:8");
    prv_click_row(con, "goto:list", 0);
    DTR_ASSERT_EQ_STR(prv_js(con, where), "0,src/main.ts,7,false,false");

    prv_close(con);
    DTR_PASS();
}

/*
 * The FILES pane's + NEW and its three dots: a new file and a new name are
 * asked for in a pop-up, a copy is made at once, and a delete always asks.
 * Only cart.json keeps its name
 */
static void test_files_new_rename_delete(void)
{
    const char    *has   = "(n => filesPane.fileRows().some(r => r.path === n))";
    const char    *state = "[fileOps.fileOpOpen(), st.fname, st.openFiles.length].join()";
    dtr_console_t *con   = prv_open();
    char           code[512];
    int            steps;
    int            idx;

    // + NEW asks for a name, in the folder of the file shown
    prv_click_button(con, "files:pane:new");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:new:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/main.ts,1");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "fileOp:name");
    // What is typed is the name's, not the code's; Enter makes the file and shows it
    prv_type(con, "enemy.ts");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('\\n') === fileio.readText('src/main.ts')"), "true");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/enemy.ts,2");
    snprintf(
        code, sizeof(code), "[%s('src/enemy.ts'), fileio.readText('src/enemy.ts')].join()", has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,");
    // ... and the keys are the code's again
    prv_type(con, "let a");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], st.dirty].join()"), "let a,true");

    // A name that is taken, or is not a name, is said so, and nothing is made
    prv_click_button(con, "files:pane:new");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:new:menu:0");
    prv_frames(con, 2);
    prv_type(con, "enemy.ts");
    prv_click_button(con, "fileOp:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/enemy.ts,2");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, ".env");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "a/b.ts");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "nul.ts");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "main.ts");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/enemy.ts,2");
    // A press on a button of the pop-up does not choose the whole name again: what is
    // typed next is added to it
    prv_type(con, "enemy.ts.");
    prv_click_button(con, "fileOp:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/enemy.ts,2");
    prv_type(con, "x");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/enemy.ts.x,3");
    (void)prv_js(con, "fileOps.askDelete('src/enemy.ts.x'); 0");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/enemy.ts,2");
    prv_click_button(con, "files:pane:new");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:new:menu:0");
    prv_frames(con, 2);
    // CANCEL, like Esc, shuts it
    prv_click_button(con, "fileOp:cancel");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/enemy.ts,2");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.fileExists('src/.env'), fileio.fileExists('src/a/b.ts'), "
                             "fileio.fileExists('src/nul.ts'), st.buf[0]].join()"),
                      "false,false,false,let a");

    // Rename, from the three dots, gives the file shown another name: its
    // edits stay edits, and its file is as it was under the new name
    prv_click_button(con, "files:pane:more");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:more:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/enemy.ts,2");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "fileOp:name");
    prv_type(con, "foe.ts");
    prv_click_button(con, "fileOp:go");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/foe.ts,2");
    snprintf(code,
             sizeof(code),
             "[%s('src/foe.ts'), %s('src/enemy.ts'), fileio.fileExists('src/enemy.ts'), "
             "fileio.readText('src/foe.ts'), st.buf[0], st.dirty, st.openFiles[1].path].join()",
             has,
             has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "true,false,false,,let a,true,src/foe.ts");

    // F2 renames the row chosen while the tree has the keys; Esc drops the question
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/foe.ts,2");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), String(uikit.focus())].join()"),
                      "false,null");
    // A name that differs only in the case of a letter is another name, on any disk
    (void)prv_js(con, "fileOps.askRename('src/foe.ts'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('Foe.ts')"), "");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileOps.fileOpOpen(), st.fname, "
                             "dev.listFolder('src').files.filter(n => /^foe/i.test(n)).join('+')]"
                             ".join()"),
                      "false,src/Foe.ts,Foe.ts");
    (void)prv_js(con, "fileOps.askRename('src/Foe.ts'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('foe.ts')"), "");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/foe.ts,2");

    // The three dots are about the row the keys chose, not the file shown
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('src/old.ts', 'old')"), "true");
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    steps = SDL_atoi(prv_js(con,
                            "(r => r.findIndex(x => x.path === 'src/old.ts') - "
                            "r.findIndex(x => x.path === st.fname))(filesPane.fileRows())"));
    for (idx = 0; idx < SDL_abs(steps); ++idx) {
        prv_tap(con, steps > 0 ? SDL_SCANCODE_DOWN : SDL_SCANCODE_UP);
    }
    prv_click_button(con, "files:pane:more");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:more:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/old-copy.ts,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.readText('src/old-copy.ts')"), "old");
    (void)prv_js(con, "fileOps.askDelete('src/old-copy.ts'); 0");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    prv_click_button(con, "file:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/foe.ts,2");

    // Edits kept for a file that is not open go with its name, and with the file
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.writeText('.dithr/unsaved-src-old.ts', 'kept'), "
                             "(fileOps.askRename('src/old.ts'), fileOps.renameTo('older.ts'))]"
                             ".join()"),
                      "true,");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.readText('.dithr/unsaved-src-older.ts'), "
                             "fileio.fileExists('.dithr/unsaved-src-old.ts'), "
                             "fileio.readText('src/older.ts')].join()"),
                      "kept,false,old");
    (void)prv_js(con, "fileOps.askDelete('src/older.ts'); 0");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.fileExists('.dithr/unsaved-src-older.ts'), "
                             "fileio.fileExists('src/older.ts')].join()"),
                      "false,false");

    // Duplicate makes a second file of the one on disk, and shows it
    prv_click_button(con, "files:pane:more");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:more:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,src/foe-copy.ts,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileio.readText('src/foe-copy.ts'), st.dirty].join()"),
                      ",false");

    // Delete asks first: CANCEL keeps the file
    prv_click_button(con, "file:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "src/foe.ts");
    prv_click_button(con, "files:pane:more");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:more:menu:4");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,src/foe.ts,3");
    prv_click_button(con, "fileDelete:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), fileio.fileExists('src/foe.ts')].join()"),
                      "false,true");
    // ... and DELETE removes it and closes it, edits and all
    prv_click_button(con, "files:pane:more");
    prv_frames(con, 2);
    prv_click_button(con, "files:pane:more:menu:4");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    snprintf(code,
             sizeof(code),
             "[fileOps.fileOpOpen(), fileio.fileExists('src/foe.ts'), %s('src/foe.ts'), "
             "st.openFiles.map(f => f.path).join('+')].join()",
             has);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "false,false,false,src/main.ts+src/foe-copy.ts");

    // Only cart.json keeps its name and is not deleted here
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['cart.json', './Cart.json', 'src/cart.json', 'palette.hex', "
                             "files.sheet, 'src/main.ts'].map(p => fileOps.fixedFile(p)).join()"),
                      "true,true,false,false,false,false");
    prv_close(con);
    DTR_PASS();
}

// The middle of a row of the FILES pane
static void prv_file_row(dtr_console_t *con, const char *path, int pos[2])
{
    char code[512];

    snprintf(code,
             sizeof(code),
             "(() => { const a = areas.files, r = filesPane.fileRows()"
             ".findIndex(x => x.path === '%s'); return [a.x + 60, "
             "r < 0 ? -1 : a.y + r * uikit.size.line + 6].join(' '); })()",
             path);
    DTR_ASSERT_EQ_INT(sscanf(prv_js(con, code), "%d %d", &pos[0], &pos[1]), 2);
    DTR_ASSERT(pos[1] >= 0);
}

static void prv_click_file(dtr_console_t *con, const char *path)
{
    int pos[2];

    prv_file_row(con, path, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
}

// Drag a row of the FILES pane onto another
static void prv_drag_file(dtr_console_t *con, const char *path, const char *onto)
{
    int from[2];
    int dest[2];

    prv_file_row(con, path, from);
    prv_file_row(con, onto, dest);
    prv_drag(con, from[0], from[1], dest[0], dest[1]);
    prv_frames(con, 2);
}

// Pick a line of one of the FILES pane's menus: "new" or "more"
static void prv_files_menu(dtr_console_t *con, const char *menu, int line)
{
    char name[64];

    snprintf(name, sizeof(name), "files:pane:%s", menu);
    prv_click_button(con, name);
    prv_frames(con, 2);
    snprintf(name, sizeof(name), "files:pane:%s:menu:%d", menu, line);
    prv_click_button(con, name);
    prv_frames(con, 2);
}

// The paths of the FILES pane's rows
static const char *const ROWS = "filesPane.fileRows().map(r => r.path).join()";

/*
 * Folders are made, renamed, moved and deleted as files are: what is open of
 * one goes with it, and a delete says how many files go
 */
static void test_files_folders(void)
{
    dtr_console_t *con = prv_open();

    // + NEW offers a file or a folder: here in src, the folder of the file shown
    prv_files_menu(con, "new", 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), uikit.focus()].join()"),
                      "true,fileOp:name");
    // A name the tools use is not taken, nor one that is there
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['build', 'main.ts', '.x', 'a/b', ''].map(n => "
                             "fileOps.renameTo(n)).join('|')"),
                      "That is a name of a folder the tools fill|main.ts is there already|"
                      "A name does not start with a dot|A name has no slash in it|Give it a name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "deep");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.fname].join()"), "false,src/main.ts");
    DTR_ASSERT_EQ_STR(prv_js(con, ROWS), "src,src/deep,src/main.ts,cart.json,palette.hex");
    // It is the row chosen: what is made next goes in it
    prv_files_menu(con, "new", 0);
    prv_type(con, "a.ts");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.filesOpen].join()"), "src/deep/a.ts,src,src/deep");
    prv_type(con, "let a");

    // A press on a folder shuts it and chooses it: the three dots are about it. What is open of
    // it keeps its edits under the new path, and so do edits kept from another time
    prv_save("src/deep/b.ts", "b\n");
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_save(".dithr/unsaved-src-deep-b.ts", "kept");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    prv_click_file(con, "src/deep");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.join()"), "src");
    prv_click_file(con, "src/deep");
    prv_files_menu(con, "more", 0);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('lib')"), "");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.fname, st.dirty, st.buf[0], st.filesOpen.join('+'), "
                             "fileio.fileExists('src/deep/a.ts'), fileio.readText('src/lib/a.ts'), "
                             "fileio.readText('.dithr/unsaved-src-lib-b.ts'), "
                             "fileio.fileExists('.dithr/unsaved-src-deep-b.ts')].join()"),
                      "src/lib/a.ts,true,let a,src+src/lib,false,,kept,false");
    // ... saved where it is now
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("src/lib/a.ts"), "let a");
    // Only the case of a letter is another name too
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('src/lib', true), fileOps.renameTo('Lib'))"),
                      "");
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.listFolder('src').dirs.join()"), "Lib");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('src/Lib', true), fileOps.renameTo('lib'))"),
                      "");
    prv_frames(con, 2);

    // Move to… lists every folder but the one moved and those in it
    prv_click_file(con, "src/lib");
    prv_files_menu(con, "more", 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "fileOp:folders");
    // ... the one it is in chosen, where MOVE does nothing
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpOpen()"), "true");
    prv_tap(con, SDL_SCANCODE_UP);
    prv_click_button(con, "fileOp:go");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.fname].join()"), "false,lib/a.ts");
    DTR_ASSERT_EQ_STR(prv_js(con, ROWS),
                      "lib,lib/a.ts,lib/b.ts,src,src/main.ts,cart.json,palette.hex");
    // Esc drops the question
    prv_files_menu(con, "more", 2);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), String(uikit.focus())].join()"),
                      "false,null");
    // Not into itself, nor deeper than the tree shows
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('lib', true, 'lib')"),
                      "A folder cannot go into itself");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('lib', true, 'a/b/c/d/e/f/g')"),
                      "Folders go no deeper than that");

    // Delete asks, says how many files go and how many have edits, and closes what is open
    prv_type(con, "x");
    prv_files_menu(con, "more", 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpText()"),
                      "Delete the folder lib and the 2 files in it? It cannot be brought back. "
                      "Edits to 1 of them are not saved, and go too.");
    prv_click_button(con, "fileDelete:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('lib/b.ts')"), "true");
    prv_files_menu(con, "more", 4);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.fname, st.openFiles.length, dev.listFolder('').dirs.includes("
                             "'lib'), fileio.fileExists('.dithr/unsaved-lib-b.ts')].join()"),
                      "src/main.ts,1,false,false");
    // F2 is for a folder too, when the tree has the keys
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('source')"), "");
    prv_frames(con, 2);
    // ... and one with where the code starts in it is said to be missing
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, problems.problems().map(p => p.text)].join()"),
                      "source/main.ts,Where the code starts, src/main.ts, is not there: "
                      "the game is not built");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('source', true), fileOps.renameTo('src'))"),
                      "");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "0");
    prv_close(con);
    DTR_PASS();
}

// A row of the FILES pane dragged onto a folder, or onto a file in one, goes there
static void test_files_drag(void)
{
    dtr_console_t *con;
    int            from[2];
    int            dest[2];
    int            list[4];

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    prv_save("notes/a.txt", "a\n");
    prv_save("notes/b.txt", "b\n");
    con = prv_open_written();

    // Let go on a file it goes to the folder that is in; nothing is opened on the way
    (void)prv_js(con, "st.filesOpen = ['notes', 'src']; 0");
    prv_frames(con, 2);
    prv_file_row(con, "notes/a.txt", from);
    prv_file_row(con, "src/main.ts", dest);
    prv_move(con, from[0], from[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.openFiles.length"), "1");
    prv_move(con, dest[0], dest[1]);
    prv_frames(con, 2);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.openFiles.length, fileio.readText('src/a.txt'), "
                             "fileio.fileExists('notes/a.txt'), st.msg].join('|')"),
                      "1|a\n|false|notes/a.txt is now src/a.txt");
    // Below the last row it goes to the project's own folder
    prv_area(con, "files", list);
    prv_file_row(con, "src/a.txt", from);
    prv_drag(con, from[0], from[1], from[0], list[1] + list[3] - 4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('a.txt')"), "true");
    // Where it is already, cart.json, and a folder into itself: nothing is done
    prv_drag_file(con, "a.txt", "cart.json");
    prv_drag_file(con, "cart.json", "notes");
    prv_drag_file(con, "notes", "notes/b.txt");
    DTR_ASSERT_EQ_STR(prv_js(con, ROWS),
                      "notes,notes/b.txt,src,src/main.ts,a.txt,cart.json,palette.hex");
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.openFiles.length].join()"), "false,1");
    // Esc gives a drag up
    prv_file_row(con, "a.txt", from);
    prv_file_row(con, "notes", dest);
    prv_move(con, from[0], from[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, dest[0], dest[1]);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileio.fileExists('a.txt'), st.openFiles.length].join()"),
                      "true,1");
    // A name that is there already stops it, and says so
    prv_save("notes/a.txt", "other\n");
    prv_drag_file(con, "a.txt", "notes");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.msg, fileio.readText('a.txt'), "
                             "fileio.readText('notes/a.txt')].join('|')"),
                      "a.txt is there already|a\n|other\n");
    // A folder goes with what is in it
    prv_drag_file(con, "notes", "src");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.readText('src/notes/b.txt')"), "b\n");

    // One of the cart's own is asked about first
    prv_drag_file(con, "palette.hex", "src/notes");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpText()"),
                      "Move palette.hex to src/notes/? It is the palette: cart.json will have "
                      "its new path.");
    prv_click_button(con, "fileAsk:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('palette.hex')"), "true");
    prv_drag_file(con, "palette.hex", "src/notes");
    prv_click_button(con, "fileAsk:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[files.palette, fileio.fileExists('palette.hex')].join()"),
                      "src/notes/palette.hex,false");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{\n"
                      "  \"title\": \"Score keeper\",\n"
                      "  \"code\": \"dist/main.js\",\n"
                      "  \"display\": { \"palette\": \"src/notes/palette.hex\" }\n"
                      "}\n");
    prv_close(con);
    DTR_PASS();
}

/*
 * The cart's own files are renamed and moved as any other: cart.json gets the
 * new path, with the rest of it as it was, and the editor saves there
 */
static void test_files_of_the_cart(void)
{
    static const char JSON[] = "{\n"
                               "  \"code\": \"dist/main.js\",\n"
                               "  \"maps\": [ \"a.json\",\n"
                               "            \"b.json\" ],\n"
                               "  \"audio\": {\"sfx\": \"sfx.json\" },\n"
                               "  \"x\": [1,2]\n"
                               "}\n";
    static const char MAP[] =
        "{\"name\":\"%s\",\"width\":4,\"height\":4,\"tileW\":8,\"tileH\":8,"
        "\"layers\":[{\"name\":\"g\",\"type\":\"tilelayer\",\"data\":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,"
        "0,0]}]}";
    char           text[512];
    dtr_console_t *con;

    prv_write_project(JSON);
    snprintf(text, sizeof(text), MAP, "one");
    prv_save("a.json", text);
    snprintf(text, sizeof(text), MAP, "two");
    prv_save("b.json", text);
    prv_save("sfx.json", "[{\"i\": 5, \"n\": [[40, 1, 7, 0]], \"s\": 8}]");
    con = prv_open_written();
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/art"));
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);

    // The pop-ups say so first
    (void)prv_js(con, "fileOps.askRename('b.json'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpText()"),
                      "It is a map: cart.json will have its new path.");
    prv_frames(con, 2);
    // It keeps the end of its name, and does not take another's
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['b.txt', 'a.json', 'music.json', 'cart.json'].map(n => "
                             "fileOps.renameTo(n)).join('|')"),
                      "The name of a map ends in .json|a.json is there already|"
                      "music.json is the name of the music|cart.json is there already");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('cave.json')"), "");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('sfx.json', false, 'art')"), "");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{\n"
                      "  \"code\": \"dist/main.js\",\n"
                      "  \"maps\": [ \"a.json\",\n"
                      "            \"cave.json\" ],\n"
                      "  \"audio\": {\"sfx\": \"art/sfx.json\" },\n"
                      "  \"x\": [1,2]\n"
                      "}\n");
    // A folder with two of them in it: both
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('cave.json', false, 'art')"), "");
    (void)prv_js(con, "fileOps.askRename('art', true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpText()"),
                      "cart.json names 2 files in it, and will have their new paths.");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('data')"), "");
    DTR_ASSERT_EQ_STR(prv_js(con, "[files.sfx, files.maps].join()"),
                      "data/sfx.json,a.json,data/cave.json");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "0");

    // What the tabs change is saved where they are now
    (void)prv_js(con,
                 "synth.set(2, [{pitch: 44, waveform: 0, volume: 5}], 9); st.sfxDirty = true; "
                 "map.load('two'); map.set(1, 1, 5, 0); st.mapDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strstr(prv_json_file("data/sfx.json"), "\"i\":2") != NULL);
    DTR_ASSERT(strstr(prv_json_file("data/cave.json"), "[0,0,0,0,0,5,0") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['sfx.json', 'b.json', 'cave.json'].map(p => "
                             "fileio.fileExists(p)).join()"),
                      "false,false,false");

    // With edits to cart.json that are not saved, nothing is moved
    (void)prv_js(con, "openFile('cart.json'); 0");
    prv_frames(con, 1);
    prv_type(con, " ");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('data', true, 'src')"),
                      "Save your edits to cart.json first");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('data/sfx.json')"), "true");
    // ... but a file that cart.json does not name is
    prv_save("a.txt", "a");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('a.txt', false, 'data')"), "");
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 1);
    // An open cart.json shows its new text
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('data', true, 'src')"), "");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.fname, st.dirty, st.buf.join().includes('src/data/sfx.json')]"
                             ".join()"),
                      "cart.json,false,true");

    // cart.json stays where it is, and where the code starts is said to
    (void)prv_js(con, "fileOps.askRename('cart.json'); fileOps.askDelete('./cart.json'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.fileOpOpen()"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('src/main.ts'), fileOps.fileOpText())"),
                      "It is where the code starts: from another path, the game is not built.");

    // A delete says what the file is to the cart, and the editor does not make it again
    (void)prv_js(con, "st.sfxDirty = true; fileOps.askDelete('src/data/sfx.json'); 0");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "fileOps.fileOpText()"),
        "Delete src/data/sfx.json? It is the sounds: without it, the game has no "
        "sounds. It cannot be brought back. Its edits that are not saved go with it.");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('src/data/sfx.json')"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askDelete('src/data', true), fileOps.fileOpText())"),
                      "Delete the folder src/data and the 2 files in it? cave.json in it is a map: "
                      "without it, the game does not have that map. The MAP tab takes a map out of "
                      "the cart. It cannot be brought back.");
    prv_close(con);
    DTR_PASS();
}

/* A screen that the game would not get is a problem, at the side that is wrong */
static void test_screen_size_is_a_problem(void)
{
    static const char list[] = "problems.problems().filter(p => p.file === 'cart.json')"
                               ".map(p => [p.level, p.line, p.col, p.text].join(':')).join('|')";
    dtr_console_t    *con;

    prv_write_project("{\"display\": {\n\"width\": 1280,\n\"height\": 720}}\n");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "error:2:10:The game's screen can't be 1280x720: it can be 64x64 to 640x480, "
                      "either way up. The game plays at 320x180");
    // The side that is too long is the one gone to, and the other has its default
    DTR_ASSERT_EQ_STR(
        prv_js(con, "fileio.writeText('cart.json', '{\"display\":\\n {\"height\": 641}}')"),
        "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "error:2:13:The game's screen can't be 320x641: it can be 64x64 to 640x480, "
                      "either way up. The game plays at 320x180");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "fileio.writeText('cart.json', '{\"display\": {\"width\": 480, \"height\": 640}}')"),
        "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, list), "");
    // One that is no number at all is the default, as in the game
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "fileio.writeText('cart.json', "
                             "'{\"display\": {\"width\": {\"valueOf\": 1, \"toString\": 1}}}')"),
                      "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, list), "");
    prv_close(con);
    DTR_PASS();
}

/* The art that cart.json names for the cartridge's picture goes by its path too */
static void test_label_art_is_a_cart_file(void)
{
    dtr_console_t *con;

    prv_write_project("{\"code\": \"dist/main.js\", \"label\": \"box.png\"}\n");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(p => p.text).join('|')"),
                      "The cartridge's art, box.png, is not there: dithrkit export --png fails");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('box.png', 'x')"), "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "0");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_frames(con, 2);
    (void)prv_js(con, "fileOps.askRename('box.png'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('cover.txt')"),
                      "The name of the cartridge's art ends in .png");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.renameTo('cover.png')"), "");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"label\": \"cover.png\"") != NULL);
    prv_close(con);
    DTR_PASS();
}

/*
 * What may go wrong around a file that is moved or deleted: nothing is saved
 * to another file than its own, and no edits are lost
 */
static void test_files_edge_cases(void)
{
    static const char JSON[] = "{\n"
                               "  \"code\": \"dist/main.js\",\n"
                               "  \"sprites\": { \"sheet\": \"art/sprites.hex\" },\n"
                               "  \"maps\": [\"lv/a.json\", \"lv/b.json\"]\n"
                               "}\n";
    static const char MAP[]  = "{\"name\":\"%s\",\"width\":2,\"height\":2,\"tileW\":8,\"tileH\":8,"
                               "\"layers\":[{\"name\":\"g\",\"type\":\"tilelayer\","
                               "\"data\":[0,0,0,0]}]}";
    char              text[512];
    dtr_console_t    *con;
    int               from[2];
    int               dest[2];

    prv_write_project(JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/lv"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/art"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    snprintf(text, sizeof(text), MAP, "one");
    prv_save("lv/a.json", text);
    snprintf(text, sizeof(text), MAP, "two");
    prv_save("lv/b.json", text);
    con = prv_open_written();
    prv_map_tab(con);

    // The engine takes .json alone
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('lv/a.json'), fileOps.renameTo('a.JSON'))"),
                      "The name of a map ends in .json");
    // A map deleted in FILES is not made again because another is shown
    (void)prv_js(con, "st.activeTab = 0; fileOps.askDelete('lv', true); 0");
    prv_frames(con, 2);
    prv_click_button(con, "fileDelete:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "(mapFiles.showMap(1), map.current())"), "two");
    DTR_ASSERT(!prv_project_has("lv"));
    // ... an edit makes it again, and the folder it is in; and so for the sheet
    (void)prv_js(con, "map.set(1, 1, 7, 0); st.mapDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strstr(prv_json_file("lv/b.json"), "[0,0,0,7]") != NULL);
    DTR_ASSERT(!prv_project_has("lv/a.json"));
    (void)prv_js(con, "dev.deleteFolder('art'); gfx.sset(0, 0, 3); st.sprDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strncmp(prv_file("art/sprites.hex"), "03", 2) == 0);

    // A map that cart.json lists before its file is made does not take the place of another
    prv_save("cart.json",
             "{\n  \"code\": \"dist/main.js\",\n  \"maps\": [\"n.json\", \"m.json\", "
             "\"lv/b.json\"]\n}\n");
    (void)prv_js(con, "openFile('cart.json'); 0");
    prv_frames(con, 1);
    prv_type(con, " ");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), files.maps[1], currentLevelFile()].join()"),
                      "two,m.json,lv/b.json");

    // The row dragged is the file it was when the press went down, whatever comes above it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.writeText('m.txt', 'm'), fileio.writeText('n.txt', 'n')]"
                             ".join()"),
                      "true,true");
    prv_frames(con, 2);
    prv_file_row(con, "n.txt", from);
    prv_file_row(con, "art", dest);
    prv_move(con, from[0], from[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('a.txt', 'a')"), "true");
    prv_move(con, dest[0], dest[1]);
    prv_frames(con, 2);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "dev.listFolder('art').files.join()"), "sprites.hex");
    DTR_ASSERT_EQ_STR(prv_js(con, "['m.txt', 'n.txt'].map(fileio.fileExists).join()"), "true,true");

    // Kept edits: those of another file are not taken, and each file of a folder keeps its own
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[dev.makeFolder('k'), dev.makeFolder('k/b'), "
                             "fileio.writeText('k/x.ts', ''), fileio.writeText('k/b/x.ts', ''), "
                             "fileio.writeText('.dithr/unsaved-k-x.ts', 'one'), "
                             "fileio.writeText('.dithr/unsaved-k-b-x.ts', 'two')].every(Boolean)"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('m.txt'), fileOps.renameTo('k-x.ts'))"),
                      "x.ts has edits to save first");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askNewFile(''), fileOps.renameTo('k-x.ts'))"),
                      "x.ts has edits to save first");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('k', true), fileOps.renameTo('k-b'))"), "");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['k-b-x.ts', 'k-b-b-x.ts', 'k-x.ts'].map(n => "
                             "fileio.readText('.dithr/unsaved-' + n)).join()"),
                      "one,two,");

    // The case of a letter is told as the disk tells it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.isFileAt('SRC/Main.ts', 'src/main.ts') === "
                             "fileio.fileExists('SRC/Main.ts'), "
                             "fileio.isFileAt('./src//main.ts', 'src/main.ts'), "
                             "fileio.isFileAt('src/main.js', 'src/main.ts')].join()"),
                      "true,true,false");

    // Code written as it runs, with no TypeScript, has nothing missing
    DTR_ASSERT_EQ_STR(prv_js(con, "(dev.deleteFolder('src'), problems.problems().length)"), "3");
    (void)prv_js(con, "dev.deleteFolder('k-b'); dev.makeFolder('dist'); 0");
    (void)prv_js(con, "fileio.writeText('dist/main.js', '//'); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(p => p.text.slice(0, 5)).join()"),
                      "A map,A map");

    // What a cart.json with an error in it names is not known: nothing is moved
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('cart.json', '{')"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileOps.moveTo('n.txt', false, 'art')"),
                      "cart.json has an error in it: fix that first");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askDelete('n.txt'), fileOps.fileOpText())"),
                      "Delete n.txt? cart.json has an error in it: the cart may use this. "
                      "It cannot be brought back.");
    prv_close(con);
    DTR_PASS();
}

/*
 * PROBLEMS lists what is wrong in the maps and the music, after the code's
 * problems and the files': a tile that is not on the sprite sheet, an object
 * drawn with one, a pattern that plays a sound with no notes. A press on a
 * row, or F8, goes to its place on its tab.
 */
static void test_asset_problems(void)
{
    dtr_console_t *con  = prv_open_tiled(8, 8, 128, 64);
    const char    *rows = "problems.problems().map(p => [problems.kindOf(p), "
                          "problems.placeText(p), p.text].join('|')).join('\\n')";
    const char    *at   = "[st.activeTab, map.current(), st.mapLayer, st.mapObjSel, "
                          "JSON.stringify(mapView.markedCell())].join(' ')";
    // Whether the corner of the mark round cell 40,30 is drawn, and the corner across from it
    const char *lit = "(() => { const v = mapShell().view; "
                      "const x = v.x + (40 - st.mapCamX) * mapView.tileSizeW(); "
                      "const y = v.y + (30 - st.mapCamY) * mapView.tileSizeH(); "
                      "return gfx.pget(x - 1, y - 1) === uikit.theme.warning && "
                      "gfx.pget(x + mapView.tileSizeW(), y + mapView.tileSizeH()) === "
                      "uikit.theme.warning; })()";
    int         list[4];

    prv_map_tab(con);
    prv_frames(con, 30);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "");

    // The sheet has 128 sprites, so 128 is its last tile: 129 is not on it
    (void)prv_js(con,
                 "map.set(2, 1, 128, 0); map.set(40, 30, 129, 0); map.set(41, 30, 500, 0); "
                 "live.pushAsset('map'); 0");
    // Not at once: the maps are read again when their changes have rested
    prv_frames(con, 5);
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "MAP|default \xc2\xb7 40,30|Tile 128 on layer Layer 1 is not on the sprite "
                      "sheet, nor is 1 more cell of the layer");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(problems.problemCounts())"),
                      "{\"errors\":0,\"warnings\":1}");
    // What a row says a problem is in: an asset's tab, CART for cart.json, CODE
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[{ file: 'cart.json' }, { file: 'src/main.ts' }, {}]"
                             ".map(problems.kindOf).join()"),
                      "CART,CODE,");

    // A press on the row shows the cell from any tab: on the MAP tab, in
    // the view, with a mark that lasts a few seconds
    (void)prv_js(con, "st.mapFit = false; st.mapZoom = 2; st.mapCamX = 0; st.mapCamY = 0; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 2);
    prv_click_button(con, "problemCounts");
    prv_frames(con, 2);
    prv_area(con, "problems", list);
    prv_click(con, list[0] + 200, list[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 0 -1 {\"x\":40,\"y\":30}");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"),
                      "1 of 1: Tile 128 on layer Layer 1 is not on the sprite sheet, nor is 1 "
                      "more cell of the layer");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const v = mapView.viewTiles(); "
                             "return [st.mapCamX === 40 - (v.cols >> 1), "
                             "st.mapCamY === 30 - (v.rows >> 1), st.mapCamX > 0].join(); })()"),
                      "true,true,true");
    // The mark is drawn round the cell, over the grid, and is gone when it has lasted
    DTR_ASSERT_EQ_STR(prv_js(con, lit), "true");
    prv_frames(con, 185);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(mapView.markedCell())"), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, lit), "false");

    // An object drawn with a tile that is not on the sheet has a row of its
    // own: one drawn with the last tile, or with none, has not
    (void)prv_js(con,
                 "map.addObjectLayer('things'); "
                 "map.addObject(1, { name: 'ok', x: 8, y: 8, w: 8, h: 8, gid: 128 }); "
                 "map.addObject(1, { name: 'door', x: 80, y: 16, w: 8, h: 8, gid: 700 }); "
                 "map.addObject(1, { name: 'plain', x: 0, y: 0, w: 8, h: 8 }); "
                 "live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "problems.problems().slice(1).map(p => [problems.kindOf(p), "
                             "problems.placeText(p), p.text].join('|')).join('\\n')"),
                      "MAP|default \xc2\xb7 10,2|Object door on layer things is drawn with tile "
                      "699, which is not on the sprite sheet");
    // F8 goes to it from another tab: its layer, and the object chosen
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 1 1 {\"x\":10,\"y\":2}");
    // Its row leads to the object where it is now: one before it in the layer is gone
    (void)prv_js(con, "map.removeObject(1, 0); live.pushAsset('map'); st.mapObjSel = -1; 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemAt()"), "1");
    (void)prv_js(con, "problems.showProblem(1); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 1 0 {\"x\":10,\"y\":2}");

    // A pattern that plays a sound with no notes: sound 2 has one, sound 9 has none
    (void)prv_js(con,
                 "synth.set(2, [{ pitch: 44, waveform: 0, volume: 5 }], 9); "
                 "st.musPatterns[3].ch = [2, -1, 9, -1]; 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "problems.problems().slice(2).map(p => [problems.kindOf(p), "
                             "problems.placeText(p), p.text].join('|')).join('\\n')"),
                      "MUSIC|pattern 003 \xc2\xb7 CH2|Plays sound 009, which has no notes");
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemCounts().warnings"), "3");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel, st.msg].join()"),
                      "5,3,3 of 3: Plays sound 009, which has no notes");
    // The one gone to is still the one marked in the list when another row leaves
    (void)prv_js(con, "map.removeObject(1, 0); live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problems().length, problems.problemAt()].join()"),
                      "2,1");
    // ... and leaves the list itself when the pattern plays the sound no more
    (void)prv_js(con, "st.musPatterns[3].ch = [2, -1, -1, -1]; 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problems().length, problems.problemAt()].join()"),
                      "1,-1");

    // A map that is not the one shown is checked too, its layers by their own
    // kinds, and a press on a row of it shows it
    (void)prv_js(con, "st.activeTab = 3; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.newMap('attic', 16, 16)"), "");
    prv_frames(con, 2);
    (void)prv_js(con,
                 "map.set(3, 4, 200, 0); map.addLayer('upper'); map.addObjectLayer('lights'); "
                 "map.addObject(2, { name: 'lamp', x: 16, y: 8, w: 8, h: 8, gid: 300 }); "
                 "live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 40,30,attic \xc2\xb7 3,4,attic \xc2\xb7 2,1");
    // ... looked through again while another map is the one shown
    (void)prv_js(con, "mapFiles.showMap(0); live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), problems.problems().length].join()"),
                      "default,3");
    (void)prv_js(con, "problems.showProblem(1); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 attic 0 -1 {\"x\":3,\"y\":4}");
    (void)prv_js(con, "mapFiles.showMap(0); 0");
    prv_frames(con, 2);
    (void)prv_js(con, "problems.showProblem(2); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 attic 2 0 {\"x\":2,\"y\":1}");
    // A row leaves when its tiles are on the sheet again
    (void)prv_js(con, "map.set(3, 4, 5, 0); live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 40,30,attic \xc2\xb7 2,1");

    // Two rows that read the same are two: F8 goes through both, each to its own object
    (void)prv_js(con,
                 "map.addObject(2, { name: 'lamp', x: 16, y: 8, w: 8, h: 8, gid: 300 }); "
                 "live.pushAsset('map'); 0");
    prv_frames(con, 25);
    (void)prv_js(con, "live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[problems.problems().length, new Set(problems.problems()).size, "
                             "problems.problemAt()].join()"),
                      "3,3,1");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problemAt(), st.mapObjSel].join()"), "2,1");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problemAt(), map.current()].join()"), "0,default");

    // While a button is held on the map, a stroke goes on: F8 leaves its map and layer alone
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[problems.problemAt(), map.current(), st.mapLayer].join()"),
                      "1,attic,2");
    prv_move(con,
             SDL_atoi(prv_js(con, "mapShell().view.x + 20")),
             SDL_atoi(prv_js(con, "mapShell().view.y + 20")));
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.current(), st.mapLayer, st.msg].join()"),
                      "attic,2,Let go of the map first");
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    (void)prv_js(con, "map.removeObject(2, 1); live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "2");

    // A sprite past the engine's limit is not drawn either: its tiles are not on the sheet
    (void)prv_js(
        con,
        "globalThis.keptLimit = sys.limit; "
        "sys.limit = (name) => (name === 'max_sprites' ? 100 : globalThis.keptLimit(name)); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 2,1,attic \xc2\xb7 2,1");
    // The size of a tile is where an object's cell is: with another size it is looked at again
    (void)prv_js(con,
                 "globalThis.keptConfig = sys.config; "
                 "sys.config = (name) => (name === 'sprites.tile_w' ? 4 : "
                 "globalThis.keptConfig(name)); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 2,1,attic \xc2\xb7 4,1");
    (void)prv_js(con, "sys.config = globalThis.keptConfig; 0");
    prv_frames(con, 25);
    (void)prv_js(con, "sys.limit = globalThis.keptLimit; 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 40,30,attic \xc2\xb7 2,1");

    // With no sheet at all no tile is on one: that is the files' one problem, not a row a layer
    (void)prv_js(con, "st.activeTab = 0; globalThis.keptW = gfx.sheetW; gfx.sheetW = () => 0; 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "0");
    (void)prv_js(con, "gfx.sheetW = globalThis.keptW; 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "2");

    /* A row is of a map by its name: once another map has its slot, and until the maps are
     * looked at again, the row leads nowhere */
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.newMap('cellar', 16, 16)"), "");
    prv_frames(con, 25);
    (void)prv_js(con, "mapFiles.showMap(0); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "default \xc2\xb7 40,30,attic \xc2\xb7 2,1");
    DTR_ASSERT_EQ_STR(prv_js(con, "mapFiles.deleteMap(); st.activeTab = 0; map.list().join()"),
                      "attic,cellar");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, mapView.markedCell()].join()"), "0,");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().map(problems.placeText).join()"),
                      "attic \xc2\xb7 2,1");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, map.current(), st.mapObjSel].join()"),
                      "3,attic,0");

    /* A map with edits whose file changed on disk is asked about before another is shown: the
     * row of the other map leads nowhere until that is answered */
    (void)prv_js(con, "mapFiles.showMap(1); 0");
    prv_frames(con, 2);
    (void)prv_js(con,
                 "map.set(1, 1, 2, 0); st.mapDirty = true; st.activeTab = 0; "
                 "globalThis.changes = [files.maps[1]]; "
                 "dev.fileChanges = (now) => (now ? changes.splice(0) : []); 0");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.activeTab, map.current(), mapView.markedCell(), "
                             "conflictOpen()].join()"),
                      "0,cellar,,true");

    prv_close(con);
    DTR_PASS();
}

// The funnel of each of the panel's pages chooses what the page lists, and nothing else
static void test_panel_filters(void)
{
    const char    *listed = "problems.problemsListed().map((at) => "
                            "problems.problems()[at].text).join()";
    const char    *place  = "[st.fname, st.cy, problems.problemAt()].join()";
    dtr_console_t *con    = prv_open();
    int            rect[4];

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    // What a build, a check and the game say comes as the host's messages do
    (void)prv_js(con,
                 "globalThis.said = ["
                 "{source: 'build', level: 'info', text: 'Built'},"
                 "{source: 'types', level: 'error', text: 'Bad type', file: 'src/main.ts',"
                 " line: 2, col: 7},"
                 "{source: 'build', level: 'warning', text: 'Odd compare', file: 'src/main.ts',"
                 " line: 4, col: 10},"
                 "{source: 'types', level: 'error', text: 'Worse type', file: 'src/main.ts',"
                 " line: 5, col: 1},"
                 "{source: 'game', level: 'error', text: 'Thrown before'},"
                 "{source: 'dev', level: 'info', text: 'The game started'},"
                 "{source: 'game', level: 'info', text: 'Logged'},"
                 "{source: 'game', level: 'warning', text: 'Warned'},"
                 "{source: 'game', level: 'error', text: 'Thrown'}];"
                 "globalThis.keptMessages = dev.messages;"
                 "dev.messages = () => said.splice(0).concat(keptMessages()); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, listed), "Bad type,Odd compare,Worse type");

    // The funnel of PROBLEMS: two lines, both ticked. A pick takes a line's tick away
    prv_click_button(con, "problemCounts");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "JSON.stringify(panelFilter.filterLines('problems'))"),
        "[{\"label\":\"Errors\",\"tick\":true},{\"label\":\"Warnings\",\"tick\":true}]");
    prv_click_button(con, "panelFilter:problems");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:problems:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[panelFilter.filtering('problems'), "
                             "panelFilter.filtering('console'), "
                             "panelFilter.filterLines('problems')[0].tick].join()"),
                      "true,false,false");
    DTR_ASSERT_EQ_STR(prv_js(con, listed), "Odd compare");
    // The counts are of all the problems there are, and so are the steps of F8
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(problems.problemCounts())"),
                      "{\"errors\":2,\"warnings\":1}");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "src/main.ts,1,0");
    // A press on a row goes to the problem of that row, not to the one that was there
    prv_area(con, "problems", rect);
    prv_click(con, rect[0] + 200, rect[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "src/main.ts,3,1");

    // With every line unticked the page says why it is empty, and can list all again
    prv_click_button(con, "panelFilter:problems");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:problems:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "["
                             "problems.problemsListed().length, "
                             "uikit.emptyShown().join('|')].join()"),
                      "0,None of these");
    // In a panel too low for its second line and its button it says the first line alone
    (void)prv_js(con, "st.panelH = 1; delete areas.problemsOut; 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "['problemsOut' in areas, uikit.emptyShown().join('|')].join()"),
                      "false,None of these");
    (void)prv_js(con, "st.panelH = 0; 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "'problemsOut' in areas"), "true");
    prv_click_button(con, "problemsOut");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[panelFilter.filtering('problems'), "
                             "problems.problemsListed().length].join()"),
                      "false,3");
    // The row gone to is marked where it is in the list now: the third problem, on the second row
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, place), "src/main.ts,4,2");
    prv_click_button(con, "panelFilter:problems");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:problems:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, listed), "Bad type,Worse type");
    prv_move(con, 10, 10);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[0, 1, 2].map((row) => gfx.pget(areas.problems.x + 500, "
                             "areas.problems.y + row * uikit.size.line + 3) === "
                             "uikit.theme.over).join()"),
                      "false,true,false");
    prv_click_button(con, "panelFilter:problems");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:problems:menu:1");
    prv_frames(con, 2);

    /* CONSOLE counts on its tab, and the status bar shows with a dot, the errors the game
     * has thrown since it started: a press on the dot opens the page */
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "globalThis.countsW = areas.problemCounts.w; "
                             "[gameErrors(), st.panelPage, st.statusEndW - config.STATUS_END_W - "
                             "areas.problemCounts.w - uikit.MARK_W].join()"),
                      "1,0,4");
    prv_click_button(con, "gameErrors");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelOpen, st.panelPage].join()"), "true,1");
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().join()"),
                      "Built,Bad type,Odd compare,Worse type,Thrown before,The game started,"
                      "Logged,Warned,Thrown");

    // Its funnel has the levels and who said it; the page before keeps its own
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:2");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().join()"),
                      "Bad type,Odd compare,Worse type,Thrown before,Warned,Thrown");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[panelFilter.filtering('problems'), "
                             "panelFilter.filtering('console')].join()"),
                      "false,true");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:5");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().join()"), "Thrown before,Warned,Thrown");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().join()"), "Warned");
    // A message that comes while a line is unticked is left out too; the count is of all
    (void)prv_js(con, "said.push({source: 'game', level: 'error', text: 'Thrown again'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[consoleRows().join(), gameErrors()].join()"), "Warned,2");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:1");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:4");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[consoleRows().length, uikit.emptyShown().join('|')].join()"),
                      "0,None of these");
    prv_click_button(con, "consoleOut");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[panelFilter.filtering('console'), "
                             "consoleRows().length].join()"),
                      "false,10");
    // What the dev runtime notes of the game goes with what the game says
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:4");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().join()"), "Built,Bad type,Odd compare,Worse type");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:4");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "consoleRows().length"), "10");

    // A list scrolled up shows its newest again when the funnel makes it another list
    (void)prv_js(con,
                 "for (let at = 0; at < 40; at++) said.push("
                 "{source: 'game', level: 'warning', text: 'w' + at},"
                 "{source: 'game', level: 'info', text: 'i' + at}); 0");
    prv_frames(con, 2);
    prv_move(con, 200, SDL_atoi(prv_js(con, "areas.problems.y + 30")));
    prv_frames(con, 1);
    prv_wheel(con, 20.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "[consoleFollows(), consoleRows().length].join()"), "false,90");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:2");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[consoleFollows(), consoleRows().length].join()"), "true,47");
    prv_click_button(con, "panelFilter:console");
    prv_frames(con, 2);
    prv_click_button(con, "panelFilter:console:menu:2");
    prv_frames(con, 2);

    // The game starts again: what it threw before is not counted any more
    (void)prv_js(con, "said.push({source: 'dev', level: 'info', text: 'The game started'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gameErrors()"), "0");
    (void)prv_js(con, "said.push({source: 'game', level: 'error', text: 'Once more'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gameErrors()"), "1");
    // New code taken as the game runs starts the count again too, and so does a note that
    // messages were dropped: the start may be among them. Other notes do not
    (void)prv_js(con,
                 "said.push({source: 'dev', level: 'info', text: 'Code reloaded in 12 ms'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gameErrors()"), "0");
    (void)prv_js(con,
                 "said.push({source: 'game', level: 'error', text: 'Twice'},"
                 "{source: 'dev', level: 'warning', text: '3 earlier messages were dropped'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gameErrors()"), "0");
    (void)prv_js(con,
                 "said.push({source: 'game', level: 'error', text: 'Thrice'},"
                 "{source: 'dev', level: 'info', text: 'The game stopped'},"
                 "{source: 'game', level: 'info', text: 'The game started'},"
                 "{source: 'dev', level: 'error', text: 'The game could not restart'}); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gameErrors()"), "1");
    // CLEAR takes what the game said away, and its count
    prv_click_button(con, "consoleClear");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gameErrors(), consoleRows().join()].join()"),
                      "0,Built,Bad type,Odd compare,Worse type");
    // The dot's room goes with it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.statusEndW - config.STATUS_END_W - areas.problemCounts.w, "
                             "areas.problemCounts.w === countsW].join()"),
                      "0,true");
    (void)prv_js(con, "dev.messages = keptMessages; 0");

    prv_close(con);
    DTR_PASS();
}

// The PERFORMANCE page on a game that plays: once it is started every frame is counted once,
// and the bar opens it
static void test_performance_of_a_game(void)
{
    static const char           game_js[] = "export function _update() {\n"
                                            "    sys.perfBegin('work');\n"
                                            "    sys.perfEnd('work');\n"
                                            "}\n"
                                            "export function _draw() {\n"
                                            "    gfx.cls(1);\n"
                                            "}\n";
    const dtr_console_options_t options   = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char    *count = "perfPage.perfShown().count";
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int            before;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/dist/main.js", game_js, sizeof(game_js) - 1));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    // With no game the bar has no numbers; its button is there all the same
    (void)prv_js(editor, "st.activeTab = 6; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[perfPage.perfBarText(), !!areas.gamePerf].join()"),
                      "- fps,true");

    // F5: nothing is measured yet, and the bar has the frames a second alone
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    prv_host_frames(host, 12);
    DTR_ASSERT(game->frame_count >= 6);
    DTR_ASSERT_EQ_STR(prv_js(editor, count), "0");
    game->fps_run = 0.0f;
    DTR_ASSERT_EQ_STR(prv_js(editor, "perfPage.perfBarText()"), "- fps");
    game->fps_run = 59.6f;
    DTR_ASSERT_EQ_STR(prv_js(editor, "perfPage.perfBarText()"), "60 fps");

    // A press on the bar's button opens the panel on PERFORMANCE, which has START
    (void)prv_js(editor,
                 "globalThis.memory = null; { const read = dev.gameMemory;"
                 " dev.gameMemory = () => (memory = read()); } 0");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage].join()"), "false,0");
    prv_host_click(host, "gamePerf");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[st.panelOpen, st.panelPage, uikit.emptyShown().join(),"
                             " memory === null].join()"),
                      "true,2,Not measuring,true");
    // START, with the game paused: the frames it ran before are not counted
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "true");
    prv_host_frames(host, 2);
    before = (int)game->frame_count;
    prv_host_click(host, "perfStart");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "[perfPage.perfMeasuring(), perfPage.perfShown().count].join()"), "true,0");
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");
    prv_host_frames(host, 12);
    // Paused, it has run no frame the editor has not seen: each was counted, and once
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "true");
    prv_host_frames(host, 2);
    DTR_ASSERT((int)game->frame_count >= before + 6);
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, count)), (int)game->frame_count - before);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "(p => [p.target, p.markerStats().map((one) => one.name).join(),"
                             " p.graphCount() === p.count, p.stat().worst >= p.stat('draw').worst,"
                             " p.stat().worst > 0].join())(perfPage.perfShown())"),
                      "60,work,true,true,true");
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");

    // Measured, the bar says a frame's time after the frames a second
    game->fps_run = 0.0f;
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "/^- fps \\u00b7 \\d+\\.\\d ms$/.test(perfPage.perfBarText())"), "true");
    game->fps_run = 59.6f;
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "/^60 fps \\u00b7 \\d+\\.\\d ms$/.test(perfPage.perfBarText())"), "true");

    // The page counts the memory of the game's code; another press on the bar shuts the panel
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor,
                             "[memory.limit === 64 * 1048576, memory.used > 0,"
                             " memory.used < memory.limit, uikit.emptyShown().join()].join()"),
                      "true,true,true,");
    prv_host_click(host, "gamePerf");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage].join()"), "false,2");
    // Shut, or open on another page, the panel is opened on this one
    (void)prv_js(editor, "st.panelPage = 1; 0");
    prv_host_click(host, "gamePerf");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage].join()"), "true,2");
    (void)prv_js(editor, "st.panelOpen = true; st.panelPage = 1; 0");
    prv_host_frames(host, 1);
    prv_host_click(host, "gamePerf");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.panelOpen, st.panelPage].join()"), "true,2");

    // A game that ran more frames than the host keeps, while the editor ran none: the last
    // ones are counted, and none twice
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "true");
    prv_host_frames(host, 2);
    before = atoi(prv_js(editor, count));
    for (int idx = 0; idx < 100; ++idx) {
        dtr_console_iterate(game);
    }
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, count)), before + 64);
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");

    // Played again, it is measured still, and its numbers start anew: from its first frame
    prv_host_click(host, "gameRestart");
    prv_host_frames(host, 4);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "true");
    prv_host_frames(host, 2);
    DTR_ASSERT(game->frame_count < 64);
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, count)), (int)game->frame_count);

    // STOP in the panel's head: the game plays on, and no frame more is counted
    before = atoi(prv_js(editor, count));
    prv_host_click(host, "perfMeasure");
    prv_host_click(host, "gamePause");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");
    prv_host_frames(host, 8);
    DTR_ASSERT((int)game->frame_count > before);
    game->fps_run = 59.6f;
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, count)), before);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[perfPage.perfMeasuring(), perfPage.perfBarText()].join()"),
                      "false,60 fps");

    // With the game gone, the last numbers stay
    (void)prv_js(editor, "dev.stop(); 0");
    prv_host_frames(host, 3);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_INT(atoi(prv_js(editor, count)), before);
    DTR_ASSERT_EQ_STR(prv_js(editor, "perfPage.perfBarText()"), "- fps");
    DTR_ASSERT_EQ_STR(prv_js(editor, EDITOR_ERRORS), "");

    dtr_host_destroy(host);
    DTR_PASS();
}

// The panel's PERFORMANCE page: what the game's frames took, as the host hands it over
static void test_performance_page(void)
{
    const char    *count = "[perfPage.perfShown().count, perfPage.perfMeasuring()].join()";
    const char    *said  = "printed.map((one) => one[0]).join('|')";
    const char    *warns = "printed.filter((one) => one[1] === uikit.theme.warning)"
                           ".map((one) => one[0]).join('|')";
    const char    *dims  = "[...new Set(printed.filter((one) => ['Frame', '10.0', 'FPS', "
                           "'6.2 of 64 MB', 'dark'].includes(one[0])).map((one) => one[1] === "
                           "uikit.theme.textDim))].join()";
    dtr_console_t *con   = prv_open();
    int            rect[4];

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    // The game, as the host would tell of it: its state, its frames, its memory, and the time
    (void)prv_js(con,
                 "globalThis.fake = {stats: null, frames: [], paused: false, now: 100, reads: 0,"
                 " asked: 0};"
                 "fake.add = (update, fixed, draw, more = {}) => fake.frames.push({frame:"
                 " fake.frames.length + 1, dt: 0.1, fps: 0, update, fixed, draw, markers: {},"
                 " ...more});"
                 "fake.run = (more = {}) => { fake.stats = {fps: 0, target: 50, error: null,"
                 " frame: fake.frames.length, ...more}; };"
                 "dev.gameStats = () => fake.stats;"
                 "dev.gameFrames = (after) => { ++fake.reads;"
                 " return fake.frames.filter((one) => one.frame > after); };"
                 "dev.gameMemory = () => { ++fake.asked;"
                 " return {used: 6.2 * 1048576, limit: 64 * 1048576}; };"
                 "dev.pause = () => fake.paused; sys.time = () => fake.now;"
                 "globalThis.printed = []; { const print = gfx.print; gfx.print = (...args) =>"
                 " { printed.push([String(args[0]), args[3]]); return print(...args); }; } 0");

    // Nothing is measured until it is asked for: the page says so, over START, and its head
    // has its own two buttons
    (void)prv_js(con, "st.panelOpen = true; st.panelPage = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "Not measuring");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[!!areas.perfStart, !!areas.perfMeasure, !!areas.perfReset,"
                             " !!areas.panelShut, !!areas['panelFilter:problems'],"
                             " !!areas['panelFilter:console'], !!areas.consoleClear, fake.reads,"
                             " fake.asked].join()"),
                      "true,true,true,true,false,false,false,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfBarText()"), "- fps");
    // A game that plays is not read: the bar has its frames a second, once it has counted them,
    // and no more
    (void)prv_js(con, "fake.add(9, 9, 9); fake.add(9, 9, 9); fake.run(); 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,false");
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfBarText()"), "- fps");
    (void)prv_js(con, "fake.run({fps: 47.4}); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[perfPage.perfBarText(), fake.reads, fake.asked,"
                             " uikit.emptyShown().join('|')].join()"),
                      "47 fps,0,0,Not measuring");
    // RESET has nothing to count anew
    prv_click_button(con, "perfReset");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,false");
    // START measures from the game's next frame: the two it ran before are not counted
    (void)prv_js(con, "fake.run(); 0");
    prv_click_button(con, "perfStart");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.emptyShown().join('|'), fake.reads].join()"),
                      "No frames yet,0");

    // Two frames: each time as it is now, on average and at its worst; the first second of a
    // game has no count of frames a second; the memory is asked for once
    (void)prv_js(con, "fake.add(3, 1, 4); fake.add(5, 1, 6); fake.run(); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "2,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 12.0 ms|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|20.0 ms | one frame|ms|now|avg|worst|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said),
                      "|Frame|10.0|10.0|12.0|update|4.0|4.0|5.0|fixed|1.0|1.0|1.0|draw|5.0|5.0|6.0|"
                      "FPS|-|-|-|Memory|6.2 of 64 MB") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "Markers") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, warns), "");
    DTR_ASSERT_EQ_STR(prv_js(con, dims), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfBarText()"), "- fps \xc2\xb7 10.0 ms");
    DTR_ASSERT_EQ_STR(prv_js(con, "[fake.reads, fake.asked].join()"), "1,1");
    /*
     * The graph: a bar two pixels wide for each frame, the newest at the right, stacked from its
     * update, its fixed steps and its draw. One frame's time, 20 ms, is two thirds of the way up
     * its 78 pixels: the newest bar is 13, 3 and 15 pixels, the one before 8, 2 and 11
     */
    (void)prv_js(con,
                 "globalThis.bars = perfPage.perfBars({x: 0, y: sys.height() - config.FOOT_H +"
                 " uikit.size.title, w: sys.width(), h: config.FOOT_H - config.STATUS_H -"
                 " uikit.size.title});"
                 "globalThis.bar = (back, up) => gfx.pget(bars.x + bars.w - 1 - 2 * back,"
                 " bars.y + bars.h - 1 - up);"
                 "globalThis.role = (col) => uikit.ROLES[col - uikit.FIRST_OWN]; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[bars.x, bars.h, bars.x + bars.w < areas.panelShut.x].join()"),
                      "6,78,true");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[bar(0, 0), bar(0, 12), bar(0, 13), bar(0, 15), bar(0, 16),"
               " bar(0, 30), bar(0, 31), bar(0.5, 30), bar(0.5, 31)].map(role).join()"),
        "mark2,mark2,mark4,mark4,mark1,mark1,panel,mark1,panel");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[bar(1, 7), bar(1, 8), bar(1, 9), bar(1, 10), bar(1, 20), bar(1, 21),"
                             " bar(2, 0), bar(2, 77)].map(role).join()"),
                      "mark2,mark4,mark4,mark1,mark1,panel,panel,panel");
    // ... under a line at that time, with its name at the left
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[bar(0, 51), bar(40, 51), bar(40, 50), bar(40, 52)]"
                             ".map((col) => col === uikit.theme.textDim).join()"),
                      "true,true,false,false");

    // While the game runs no frame, nothing is read; the memory is counted once a second
    prv_frames(con, 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fake.reads, fake.asked].join()"), "1,1");
    (void)prv_js(con, "fake.now += 0.75; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "1");
    (void)prv_js(con, "fake.now += 0.25; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "2");
    // ... and not at all while the page does not show, though its frames are counted
    (void)prv_js(con, "st.panelPage = 0; fake.now += 5; fake.add(1, 1, 8); fake.run(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fake.reads, fake.asked].join()"), "2,2");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "3,true");
    (void)prv_js(con, "st.panelOpen = false; fake.now += 5; fake.add(1, 1, 8); fake.run(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fake.reads, fake.asked].join()"), "3,2");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "4,true");

    // A frame over the time one may take is told in the warning's colour; the frames a second
    // once the game has counted them; and its own markers, under a heading
    (void)prv_js(con,
                 "st.panelOpen = true; st.panelPage = 2;"
                 "fake.add(20, 2, 9, {fps: 47.4, markers: {dark: 14.2, moths: 1}});"
                 "fake.run({fps: 47.4}); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "5,true");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 31.0 ms|") != NULL);
    // Half a second of the game's time has passed: "now" is its mean
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|14.2|14.2|31.0|update|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said),
                      "|FPS|47|47|47|Memory|6.2 of 64 MB|Markers|dark|14.2|14.2|moths|1.0|1.0") !=
               NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, warns), "worst 31.0 ms|31.0");
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfBarText()"), "47 fps \xc2\xb7 14.2 ms");
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "3");

    // The table's lines scroll under its heads when they do not all fit
    prv_area(con, "panelShut", rect);
    prv_move(con, rect[0] - 60, rect[1] + 60);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('perfTable')"), "0");
    prv_wheel(con, -3.0f);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('perfTable') > 0"), "true");
    (void)prv_js(con, "uikit.scrollTo('perfTable', 0); 0");

    /* STOP leaves the numbers as they are, in their colours: the game's frames are not read,
     * its memory is not counted, and the bar has no time of a frame */
    prv_click_button(con, "perfMeasure");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "5,false");
    (void)prv_js(con,
                 "for (let at = 0; at < 5; ++at) fake.add(1, 1, 1); fake.run({fps: 47.4});"
                 "fake.now += 3; printed.length = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "5,false");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time, stopped|worst 31.0 ms|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|14.2|14.2|31.0|update|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, warns), "worst 31.0 ms|31.0") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[perfPage.perfBarText(), fake.reads, fake.asked].join()"),
                      "47 fps,4,3");
    // ... whatever becomes of the game
    (void)prv_js(con, "fake.paused = true; printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time, stopped|worst 31.0 ms|") != NULL);
    (void)prv_js(con, "fake.paused = false; 0");
    // RESET is for numbers that are counted
    prv_click_button(con, "perfReset");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "5,false");

    // START again begins anew, from the game's next frame: those it ran meanwhile are not counted
    prv_click_button(con, "perfMeasure");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,true");
    (void)prv_js(con,
                 "fake.add(20, 2, 9, {fps: 50, markers: {moths: 1}}); fake.run({fps: 50});"
                 "printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "1,true");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 31.0 ms|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|31.0|31.0|31.0|update|20.0|20.0|20.0|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|FPS|50|50|50|Memory|6.2 of 64 MB|Markers|moths|") !=
               NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "dark") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "4");

    // RESET counts from now: the worst is the worst since, and the markers are those ended since
    prv_click_button(con, "perfReset");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,true");
    (void)prv_js(con,
                 "fake.add(2, 2, 6, {markers: {dark: 3}}); fake.run({fps: 50});"
                 "printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "1,true");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 10.0 ms|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|10.0|10.0|10.0|update|2.0|2.0|2.0|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Markers|dark|3.0|3.0") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "moths") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, warns), "");

    // A game that stands still leaves its last numbers, dim, under a line that says why
    (void)prv_js(con, "fake.paused = true; fake.now += 9; printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "The game is paused: its last numbers|worst 10.0 ms|") !=
               NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|10.0|10.0|10.0|") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, dims), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "4");
    // Its bars have no colours either
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[bar(0, 0), bar(0, 25), bar(0, 26)].map((col) => "
                             "col === uikit.theme.held).join()"),
                      "true,true,false");
    (void)prv_js(con, "fake.paused = false; fake.stats.error = 'boom'; printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "The game stopped on an error: its last numbers|") !=
               NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfBarText()"), "- fps");
    (void)prv_js(con, "fake.stats = null; printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "The game is not running: its last numbers|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|10.0|10.0|10.0|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "|Markers|dark|3.0|3.0") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, dims), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "1,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "[perfPage.perfBarText(), fake.asked].join()"), "- fps,4");

    /* Another game starts the numbers anew, whether the last one was stopped first or not.
     * After a stop its frame number tells nothing: this one has run for longer than the last */
    (void)prv_js(con,
                 "globalThis.had = fake.frames.length; fake.frames = [];"
                 "for (let at = 0; at < had; ++at) fake.add(1, 0, 1);"
                 "fake.add(1, 0, 3); fake.run(); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[perfPage.perfShown().count - had, had > 1].join()"), "1,true");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 4.0 ms|") != NULL);
    DTR_ASSERT(strstr(prv_js(con, said), "Markers") == NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, dims), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "fake.asked"), "5");
    (void)prv_js(con, "for (let at = 0; at < 6; ++at) fake.add(1, 0, 1); fake.run(); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfShown().count - had"), "7");
    (void)prv_js(con, "fake.frames = []; fake.add(7, 0, 0); fake.run(); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "1,true");
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 7.0 ms|") != NULL);

    // Only the whole frame is held against the time one may take, not a part of it
    (void)prv_js(con, "fake.add(25, 0, 0); fake.run(); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "|Frame|16.0|16.0|25.0|update|16.0|16.0|25.0|") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, warns), "worst 25.0 ms|25.0");

    // A game that asks for no rate has no line to keep under
    (void)prv_js(con, "fake.add(70, 0, 0); fake.run({target: 0}); printed.length = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, said), "Frame time|worst 70.0 ms|ms|now|") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, warns), "");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[...Array(78).keys()].some((up) => bar(40, up) ==="
                             " uikit.theme.textDim)"),
                      "false");

    // Started with no game, it waits for one, and counts that from its first frame
    prv_click_button(con, "perfMeasure");
    (void)prv_js(con, "fake.stats = null; 0");
    prv_frames(con, 1);
    prv_click_button(con, "perfMeasure");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "0,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "No frames yet");
    (void)prv_js(con,
                 "fake.frames = []; for (let at = 0; at < 3; ++at) fake.add(1, 1, 1);"
                 "fake.run(); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, count), "3,true");

    // A panel as low as it gets still has its table's heads, and nothing goes wrong
    (void)prv_js(con, "st.panelH = config.MIN_PANEL_H; printed.length = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, EDITOR_ERRORS), "");
    DTR_ASSERT(strstr(prv_js(con, said), "|ms|now|avg|worst|Frame|") != NULL);

    // The page is kept with the project's editor settings, as the other two are
    (void)prv_js(con, "st.panelH = 0; st.activeTab = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"panel\":true,\"panelPage\":2,") !=
               NULL);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.panelOpen, st.panelPage].join()"), "true,2");
    // ... and measuring is not: the editor starts with it off, and START fits the lowest panel
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[perfPage.perfMeasuring(), uikit.emptyShown().join('|')].join()"),
        "false,Not measuring");
    (void)prv_js(con, "st.panelH = config.MIN_PANEL_H; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.emptyShown().join('|'), !!areas.perfStart].join()"),
                      "Not measuring,true");
    prv_click_button(con, "perfStart");
    DTR_ASSERT_EQ_STR(prv_js(con, "perfPage.perfMeasuring()"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, EDITOR_ERRORS), "");

    prv_close(con);
    DTR_PASS();
}

/*
 * The panel's USES page: USES beside a sprite, a tile, a sound or a pattern
 * lists where it is used, in groups that fold, and a press on a row goes there
 */
static void test_uses_page(void)
{
    static const char CODE[] = "const S_MOTH = 20;\n"
                               "const HOP = 'hop';\n"
                               "function _draw(): void {\n"
                               "    gfx.spr(S_MOTH + frame, 0, 0);\n"
                               "    gfx.spr(21, 8, 8);\n"
                               "    gfx.spr(2, 8, 8);\n"
                               "    sfx.play(HOP);\n"
                               "    sfx.play(2);\n"
                               "    mus.play('cave');\n"
                               "}\n"
                               "const S_BAT = 30;\n";
    static const char MORE[] = "function later(): void {\n"
                               "    gfx.spr(S_MOTH, 1, 1);\n"
                               "    sfx.play('hop');\n"
                               "    gfx.spr(S_BAT, 3, 3);\n"
                               "}\n";
    static const char LAST[] = "const S_BAT = 31;\n"
                               "function last(): void {\n"
                               "    gfx.spr(S_BAT, 2, 2);\n"
                               "}\n";
    const char       *shown  = "(() => { const u = usesPage.usesShown(); return [u.subject, "
                               "u.summary, ...u.groups.map((g) => [g.kind, g.name, g.count, "
                               "g.open ? 'open' : 'shut', ...g.rows].join('/'))].join('\\n'); })()";
    const char       *at     = "[st.activeTab, map.current(), st.mapLayer, st.mapObjSel, "
                               "JSON.stringify(mapView.markedCell())].join(' ')";
    const char       *page   = "[st.panelOpen, st.panelPage].join()";
    dtr_console_t    *con;
    int               rect[4];

    prv_write_tiled(8, 8, 128, 64);
    prv_save("src/main.ts", CODE);
    prv_save("src/more.ts", MORE);
    prv_save("src/zlast.ts", LAST);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    con = prv_open_written();
    prv_map_tab(con);
    prv_frames(con, 4);

    // With nothing asked for, the page says how to ask
    DTR_ASSERT_EQ_STR(prv_js(con, page), "false,0");
    (void)prv_js(con, "st.panelOpen = true; st.panelPage = 3; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "Nothing asked for");
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().made"), "0");
    // A panel high enough for nine rows under the first line
    (void)prv_js(con, "st.panelOpen = false; st.panelPage = 0; st.panelH = 180; 0");

    /* A map with sprite 20 in two cells and as an object's picture, its neighbours 21 and 36
     * in a cell each, and rooms of 16 by 8 tiles. A tile is a sprite's number and one */
    (void)prv_js(con,
                 "map.set(3, 2, 21, 0); map.set(40, 30, 21, 0); map.set(41, 30, 22, 0); "
                 "map.set(5, 5, 37, 0); map.addObjectLayer('things'); "
                 "map.addObject(1, { name: 'other', x: 0, y: 0, w: 8, h: 8, gid: 9 }); "
                 "map.addObject(1, { name: 'door', x: 80, y: 16, w: 8, h: 8, gid: 21 }); "
                 "map.addObject(1, { name: '', x: 8, y: 72, w: 8, h: 8, gid: 22 }); "
                 "dev.setRoomSize(16, 8); live.pushAsset('map'); 0");
    prv_frames(con, 2);

    // USES beside the sprite's number opens the panel on its uses: cells, an object, lines
    (void)prv_js(con, "st.activeTab = 2; st.sprSel = 20; st.sprSizeW = 1; st.sprSizeH = 1; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, page), "true,3");
    DTR_ASSERT_EQ_STR(prv_js(con, shown),
                      "Sprite 20\n"
                      "5 uses in 2 map layers and 2 code files\n"
                      "MAP/default \xc2\xb7 Layer 1/2/open/3,2|room 0,0/40,30|room 2,3\n"
                      "MAP/default \xc2\xb7 things/1/open/10,2|room 0,0 \xc2\xb7 object door\n"
                      "CODE/src/main.ts/1/open/line 4|gfx.spr(S_MOTH + frame, 0, 0);\n"
                      "CODE/src/more.ts/1/open/line 2|gfx.spr(S_MOTH, 1, 1);");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[uikit.emptyShown().join('|'), usesPage.usesShown().made]"
                             ".join()"),
                      ",1");

    // A press on a cell's row shows the cell on the MAP tab, and the list stays
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 2 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 0 -1 {\"x\":40,\"y\":30}");
    DTR_ASSERT_EQ_STR(prv_js(con, page), "true,3");
    // ... on an object's row its layer, with the object chosen
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 4 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 1 1 {\"x\":10,\"y\":2}");
    // ... and on a line's row the line of the code, at what is drawn
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 6 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/main.ts,3,12");
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 8 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/more.ts,1,12");
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().made"), "1");
    // A press on a row is a jump: BACK goes to where it left from, and FORWARD again
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/main.ts,3,12");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/more.ts,1,12");

    // A press on a group's head folds it, and the rows under it move up; another opens it
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().groups.map((g) => g.open).join()"),
                      "false,true,true,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "0");
    prv_click(con, rect[0] + 200, rect[1] + 2 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, at), "3 default 1 1 {\"x\":10,\"y\":2}");
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().groups.map((g) => g.open).join()"),
                      "true,true,true,true");

    // The first line goes back to the sprite, from any tab
    (void)prv_js(con, "st.sprSel = 3; st.sprSizeW = 2; 0");
    prv_click_button(con, "usesSubject");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel, st.sprSizeW, st.sprSizeH].join()"),
                      "2,20,1,1");

    // A block of sprites is used where any of them is, and a row says which
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown),
                      "Sprite 20 \xc2\xb7 2x2\n"
                      "9 uses in 2 map layers and 2 code files\n"
                      "MAP/default \xc2\xb7 Layer 1/4/open/3,2|room 0,0 \xc2\xb7 sprite 20/"
                      "5,5|room 0,0 \xc2\xb7 sprite 36/40,30|room 2,3 \xc2\xb7 sprite 20/"
                      "41,30|room 2,3 \xc2\xb7 sprite 21\n"
                      "MAP/default \xc2\xb7 things/2/open/10,2|room 0,0 \xc2\xb7 object door "
                      "\xc2\xb7 sprite 20/1,9|room 0,1 \xc2\xb7 an object \xc2\xb7 sprite 21\n"
                      "CODE/src/main.ts/2/open/line 4|gfx.spr(S_MOTH + frame, 0, 0);/"
                      "line 5|gfx.spr(21, 8, 8);\n"
                      "CODE/src/more.ts/1/open/line 2|gfx.spr(S_MOTH, 1, 1);");

    // The list follows the map, once its changes have rested, and a map with no rooms has none
    (void)prv_js(con,
                 "globalThis.madeAt = usesPage.usesShown().made; st.sprSizeW = 1; "
                 "st.sprSizeH = 1; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    (void)prv_js(con, "map.set(1, 1, 21, 0); dev.setRoomSize(0, 0); live.pushAsset('map'); 0");
    prv_frames(con, 5);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[usesPage.usesShown().made - madeAt, "
                             "usesPage.usesShown().groups[0].count].join()"),
                      "1,2");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[usesPage.usesShown().made - madeAt, "
                             "usesPage.usesShown().groups[0].rows.join('/')].join()"),
                      "2,1,1|/3,2|/40,30|");
    // ... and is not made again while nothing is another
    prv_frames(con, 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().made - madeAt"), "2");
    // ... but at once when it shows again after a change made while it was not shown
    (void)prv_js(con, "st.panelPage = 0; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "map.set(2, 1, 21, 0); live.pushAsset('map'); st.panelPage = 3; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[usesPage.usesShown().made - madeAt, "
                             "usesPage.usesShown().groups[0].count].join()"),
                      "3,4");
    (void)prv_js(con, "map.set(2, 1, 0, 0); live.pushAsset('map'); 0");
    prv_frames(con, 25);

    // A group of more than 20 rows starts folded; a press on its head opens it
    (void)prv_js(con,
                 "for (let y = 40; y < 43; ++y) for (let x = 0; x < 7; ++x) map.set(x, y, 50, 0);"
                 "live.pushAsset('map'); st.sprSel = 49; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const u = usesPage.usesShown(); return [u.subject, "
                             "u.summary, u.groups.length, u.groups[0].count, u.groups[0].open, "
                             "u.groups[0].rows.length].join(); })()"),
                      "Sprite 49,21 uses in 1 map layer,1,21,false,21");
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().groups[0].open"), "true");
    // ... and it stays open when the list is made again
    (void)prv_js(con,
                 "globalThis.madeAt = usesPage.usesShown().made; map.set(9, 9, 5, 0); "
                 "live.pushAsset('map'); 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[usesPage.usesShown().made - madeAt, "
                             "usesPage.usesShown().groups[0].open].join()"),
                      "1,true");
    // ... and with 20 it starts open. Asked for again, the list is at its top
    (void)prv_js(con, "map.set(0, 40, 0, 0); live.pushAsset('map'); uikit.scrollTo('uses', 36); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('uses')"), "36");
    prv_click_button(con, "sprUses");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('uses')"), "0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[usesPage.usesShown().groups[0].count, "
                             "usesPage.usesShown().groups[0].open].join()"),
                      "20,true");

    // Of a layer's cells the first 500 are listed, under the count of all, and a row for the rest
    (void)prv_js(con,
                 "for (let y = 44; y < 64; ++y) for (let x = 0; x < 30; ++x) map.set(x, y, 60, 0);"
                 "live.pushAsset('map'); st.sprSel = 59; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const u = usesPage.usesShown(); const g = u.groups[0]; "
                             "return [u.summary, g.count, g.open, g.rows.length, g.rows[0], "
                             "g.rows[499], g.rows[500]].join(); })()"),
                      "600 uses in 1 map layer,600,false,501,0,44|,19,60|,|and 100 more");

    /* A constant of another file counts while it has one value in all the files: S_BAT is 30 in
     * one and 31 in another, so it tells nothing in a third, and each of the two has its own */
    (void)prv_js(con, "st.sprSel = 31; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown),
                      "Sprite 31\n"
                      "1 use in 1 code file\n"
                      "CODE/src/zlast.ts/1/open/line 3|gfx.spr(S_BAT, 2, 2);");
    (void)prv_js(con, "st.sprSel = 30; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "Sprite 30\nNo uses");

    // Of a layer's objects, too, the first 500 are listed
    (void)prv_js(con,
                 "map.addObjectLayer('many'); for (let at = 0; at < 503; ++at) "
                 "map.addObject(2, { name: '', x: 0, y: 0, w: 8, h: 8, gid: 71 }); "
                 "live.pushAsset('map'); st.sprSel = 70; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const g = usesPage.usesShown().groups[0]; return "
                             "[g.name, g.count, g.rows.length, g.rows[500]].join(); })()"),
                      "default \xc2\xb7 many,503,501,|and 3 more");
    (void)prv_js(con, "map.removeLayer(2); live.pushAsset('map'); 0");
    prv_frames(con, 2);

    // The TILE panel of the MAP tab, which a layer of tiles has, asks for the tile it paints with
    (void)prv_js(con,
                 "st.activeTab = 3; st.mapLayer = 0; st.mapObjSel = -1; st.mapLeft = 'sheet'; "
                 "st.mapTile = 20; "
                 "st.mapStampRect = null; st.panelOpen = false; 0");
    prv_frames(con, 2);
    prv_click_button(con, "mapTileUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, page), "true,3");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[usesPage.usesShown().subject, usesPage.usesShown().summary].join()"),
        "Sprite 20,6 uses in 2 map layers and 2 code files");

    // A sound: the patterns that play it, by their channels, and the code that does by its
    // name or by its number
    (void)prv_js(con,
                 "sfxData.sfxNames[2] = 'hop'; st.musPatterns[3].ch = [2, -1, 2, -1]; "
                 "st.musPatterns[5].ch = [-1, 2, -1, 9]; st.activeTab = 4; st.sfxSel = 2; "
                 "st.panelH = 0; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sfxUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown),
                      "Sound 002 \xc2\xb7 hop\n"
                      "5 uses in 2 patterns and 2 code files\n"
                      "MUSIC/patterns/2/open/pattern 003|CH1, CH3/pattern 005|CH2\n"
                      "CODE/src/main.ts/2/open/line 7|sfx.play(HOP);/line 8|sfx.play(2);\n"
                      "CODE/src/more.ts/1/open/line 3|sfx.play('hop');");
    // ... a press on a pattern's row shows the pattern
    prv_area(con, "uses", rect);
    prv_click(con, rect[0] + 200, rect[1] + 2 * 12 + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel].join()"), "5,5");
    // ... the list follows the music, and the first line goes back to the sound
    (void)prv_js(con, "st.musPatterns[5].ch = [-1, -1, -1, 9]; st.sfxSel = 0; 0");
    prv_frames(con, 25);
    DTR_ASSERT_EQ_STR(prv_js(con, "usesPage.usesShown().summary"),
                      "4 uses in 1 pattern and 2 code files");
    prv_click_button(con, "usesSubject");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sfxSel].join()"), "4,2");

    // A pattern: the code that plays it; one that nothing plays has no uses
    (void)prv_js(con, "musNames[1] = 'cave'; st.activeTab = 5; st.musSel = 1; 0");
    prv_frames(con, 2);
    prv_click_button(con, "musUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown),
                      "Pattern 001 \xc2\xb7 cave\n"
                      "1 use in 1 code file\n"
                      "CODE/src/main.ts/1/open/line 9|mus.play('cave');");
    (void)prv_js(con, "st.musSel = 7; 0");
    prv_frames(con, 2);
    prv_click_button(con, "musUses");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "Pattern 007\nNo uses");
    prv_click_button(con, "usesSubject");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel].join()"), "5,7");

    // A panel as low as it gets, and nothing went wrong
    (void)prv_js(con, "st.panelH = config.MIN_PANEL_H; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, EDITOR_ERRORS), "");

    // The page is kept with the project's editor settings, and what was asked for is not
    (void)prv_js(con, "st.panelH = 0; st.activeTab = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"panel\":true,\"panelPage\":3,") !=
               NULL);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, page), "true,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join('|')"), "Nothing asked for");

    prv_close(con);
    DTR_PASS();
}

// PROBLEMS lists the names the code asks for that no sound, pattern, map or font has
static void test_names_nothing_has_are_problems(void)
{
    static const char CODE[] = "function _init(): void {\n"
                               "    sfx.play('hop');\n"
                               "    sfx.play('hopp');\n"
                               "    mus.play(\"caves\");\n"
                               "    map.load('attic');\n"
                               "    gfx.font('tall');\n"
                               "    gfx.font('sm');\n"
                               "    sfx.play(3);\n"
                               "}\n";
    const char       *rows   = "problems.problems().map(p => [problems.kindOf(p), "
                               "problems.placeText(p), p.level, p.text].join('|')).join('\\n')";
    const char       *marks  = "[...codeMarks().values()].flat().map((mark) => "
                               "[mark.line, mark.col, mark.len].join(':')).sort().join()";
    dtr_console_t    *con;
    int               rect[4];

    prv_write_project(CART_JSON);
    prv_save("src/main.ts", CODE);
    con = prv_open_written();
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "CODE|src/main.ts:2:15|warning|No sound is named hop\n"
                      "CODE|src/main.ts:3:15|warning|No sound is named hopp\n"
                      "CODE|src/main.ts:4:15|warning|No pattern is named caves\n"
                      "CODE|src/main.ts:5:15|warning|No map is named attic\n"
                      "CODE|src/main.ts:6:15|warning|No font is named tall");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[problems.problemCounts().errors, problems.problemCounts().warnings, "
                             "problems.buildErrors().length].join()"),
                      "0,5,0");

    // A sound and a pattern get the names: the names near them are offered for the others
    (void)prv_js(con, "sfxData.sfxNames[2] = 'hop'; musNames[1] = 'cave'; 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(
        prv_js(con, rows),
        "CODE|src/main.ts:3:15|warning|No sound is named hopp: did you mean hop?\n"
        "CODE|src/main.ts:4:15|warning|No pattern is named caves: did you mean cave?\n"
        "CODE|src/main.ts:5:15|warning|No map is named attic\n"
        "CODE|src/main.ts:6:15|warning|No font is named tall");

    // A press on a row goes to the name, which is marked in the code
    prv_click_button(con, "problemCounts");
    prv_frames(con, 2);
    prv_area(con, "problems", rect);
    prv_click(con, rect[0] + 200, rect[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fname, st.cy, st.cx].join()"),
                      "0,src/main.ts,2,14");
    DTR_ASSERT_EQ_STR(prv_js(con, marks), "2:14:4,3:14:5,4:14:5,5:14:4");
    prv_tap(con, SDL_SCANCODE_F8);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, problems.problemAt()].join()"), "3,14,1");

    /* The code is read as it is saved, as the build reads it: a name that is put right is
     * listed until then, and the row gone to stays the one gone to */
    (void)prv_js(con,
                 "st.buf[2] = \"    sfx.play('hop');\"; st.dirty = true; st.invalidateCaches(); 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "4");
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(
        prv_js(con, rows),
        "CODE|src/main.ts:4:15|warning|No pattern is named caves: did you mean cave?\n"
        "CODE|src/main.ts:5:15|warning|No map is named attic\n"
        "CODE|src/main.ts:6:15|warning|No font is named tall");
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemAt()"), "0");

    // A file of a tool's settings is not the game's code, and nor is a file that is not code
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fileio.writeText('eslint.config.js', \"sfx.play('zzz');\"), "
                             "fileio.writeText('notes.txt', \"sfx.play('zzz');\")].join()"),
                      "true,true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "3");
    // Another file of the game's is read too, in the order of the files
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('src/level.ts', \"\\nmus.play('boss');\\n\")"),
                      "true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(
        prv_js(con, rows),
        "CODE|src/level.ts:2:11|warning|No pattern is named boss\n"
        "CODE|src/main.ts:4:15|warning|No pattern is named caves: did you mean cave?\n"
        "CODE|src/main.ts:5:15|warning|No map is named attic\n"
        "CODE|src/main.ts:6:15|warning|No font is named tall");
    // The row gone to is still the one gone to, though the list is another
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problemAt()"), "1");

    // A game that makes maps gives them their names: the names of maps are not looked at then
    DTR_ASSERT_EQ_STR(
        prv_js(con, "fileio.writeText('src/level.ts', \"map.create(8, 8, 'attic');\")"), "true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(
        prv_js(con, rows),
        "CODE|src/main.ts:4:15|warning|No pattern is named caves: did you mean cave?\n"
        "CODE|src/main.ts:6:15|warning|No font is named tall");
    // A map of the project with the name: nothing is wrong with it either
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('src/level.ts', '')"), "true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "3");
    (void)prv_js(con, "map.create(8, 8, 'attic'); 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "2");
    /* Nothing is looked for again while the code and the names are what they were: the files
     * are read for their calls, and the names gone through for one that is near, when one of
     * them is another. Counted: the scans of a text for its calls, and the looks for a name
     * near "caves" */
    (void)prv_js(con,
                 "globalThis.scans = []; globalThis.nears = 0; "
                 "globalThis.keptExec = RegExp.prototype.exec; "
                 "globalThis.keptLow = String.prototype.toLowerCase; "
                 "RegExp.prototype.exec = function (text) { "
                 "  if (this.source.includes('sfx|mus') && this.lastIndex === 0) "
                 "    scans.push(text.length); "
                 "  return keptExec.call(this, text); }; "
                 "String.prototype.toLowerCase = function () { "
                 "  if (String(this) === 'caves') nears++; "
                 "  return keptLow.call(this); }; 0");
    prv_frames(con, 35);
    DTR_ASSERT_EQ_STR(prv_js(con, "[scans.length, nears].join()"), "0,0");
    // A file that is not code is written: no code is read for its calls again
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('notes.txt', 'more')"), "true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "[scans.length, nears].join()"), "0,0");
    // One file of code is written: it alone is read, and the names are gone through once
    // for a name, however often the code asks for it
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "fileio.writeText('src/level.ts', "
                             "\"mus.play('caves'); mus.play('caves');\")"),
                      "true");
    prv_frames(con, 35);
    DTR_ASSERT_EQ_STR(prv_js(con, "[scans.join(), nears, problems.problems().length].join('|')"),
                      "25|1|4");
    // A name is another: the code is not read again, the names are gone through again
    (void)prv_js(con, "sfxData.sfxNames[9] = 'drip'; 0");
    prv_frames(con, 35);
    DTR_ASSERT_EQ_STR(prv_js(con, "[scans.join(), nears].join('|')"), "25|2");
    (void)prv_js(con,
                 "RegExp.prototype.exec = keptExec; String.prototype.toLowerCase = keptLow; 0");
    // A file that is deleted takes its rows with it
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.removeText('src/level.ts')"), "true");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "2");

    // A name taken from the pattern again is one that nothing has
    (void)prv_js(con, "musNames[1] = ''; 0");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "CODE|src/main.ts:4:15|warning|No pattern is named caves\n"
                      "CODE|src/main.ts:6:15|warning|No font is named tall");

    // A font of the cart's own has a name; one near the name asked for is offered
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.makeFont('talk')"), "");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "CODE|src/main.ts:4:15|warning|No pattern is named caves\n"
                      "CODE|src/main.ts:6:15|warning|No font is named tall: did you mean talk?");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.makeFont('tall')"), "");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "1");
    // A font whose file is gone has a name all the same: the fonts' names are not looked at
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[fontData.reloadFont(files.fonts[1], undefined), "
                             "fontData.fontList().map((entry) => entry.font?.name).join()].join()"),
                      "true,talk,");
    prv_frames(con, 12);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "1");
    DTR_ASSERT_EQ_STR(prv_js(con, EDITOR_ERRORS), "");

    prv_close(con);
    DTR_PASS();
}

// PROBLEMS lists each file that cart.json names and that is not there, at its line
static void test_missing_files_are_problems(void)
{
    static const char JSON[] = "{\n"
                               "  \"code\": \"dist/main.js\",\n"
                               "  \"maps\": [\n"
                               "    \"a.json\"\n"
                               "  ],\n"
                               "  \"web\": { \"shell\": \"page.html\" },\n"
                               "  \"audio\": { \"sfx\": \"sfx.json\" }\n"
                               "}\n";
    const char       *list   = "problems.problems().map(p => [p.line, p.col, p.text].join(':'))"
                               ".join('|')";
    dtr_console_t    *con;
    int               rect[4];

    prv_write_project(JSON);
    prv_save("sfx.json", "[]");
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "4:5:A map, a.json, is not there: the game does not have that map|"
                      "6:21:The web export's page, page.html, is not there: the web export fails");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[problems.problemCounts().errors, problems.buildErrors().length]"
                             ".join()"),
                      "2,0");
    // A press on one goes to its line of cart.json
    prv_click_button(con, "problemCounts");
    prv_frames(con, 2);
    prv_area(con, "problems", rect);
    prv_click(con, rect[0] + 200, rect[1] + SDL_atoi(prv_js(con, "uikit.size.line")) + 6);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.cy, st.cx].join()"), "cart.json,5,20");

    // It is looked at again when the editor writes a file, and when cart.json is another
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('page.html', 'x')"), "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "1");
    (void)prv_js(con, "sys.deleteFile('src/main.ts'); sys.deleteFile('sfx.json'); 0");
    (void)prv_js(con, "fileio.writeText('cart.json', fileio.readText('cart.json')); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "7:21:The sounds, sfx.json, is not there: the game has no sounds|"
                      "4:5:A map, a.json, is not there: the game does not have that map|"
                      "2:11:Where the code starts, src/main.ts, is not there: the game is not "
                      "built");
    // The one gone to is gone to next: the list starts again
    prv_tap(con, SDL_SCANCODE_F8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.cy].join()"), "cart.json,6");
    // Where the code starts can be made again, from the pane: its tab, which has the name, is
    // closed first
    prv_click_button(con, "file:0");
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askNewFile('src'), fileOps.renameTo('main.ts'))"), "");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "2");
    // ... but the sounds are the SFX tab's to make
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askNewFile(''), fileOps.renameTo('sfx.json'))"),
                      "sfx.json is the sounds: its tab makes it");
    // A file that gets the name of one that is missing is that one now
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "fileio.writeText('old.json', JSON.stringify([{i: 5, "
                             "n: [[40, 1, 7, 0]], s: 8}]))"),
                      "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "(fileOps.askRename('old.json'), fileOps.renameTo('sfx.json'))"),
                      "");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[synth.get(5).notes[0].pitch, problems.problems().length]"
                             ".join()"),
                      "40,1");
    // A cart.json that is not JSON names nothing
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.writeText('cart.json', '{')"), "true");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "problems.problems().length"), "0");
    prv_close(con);
    DTR_PASS();
}

// setPath changes one path of a cart.json, or adds it
static void test_cart_json_path(void)
{
    dtr_console_t *con = prv_open();

    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setPath('{\"maps\": [\"a\",  \"b\" , 3]}', ['maps', 1], 'c')"),
        "{\"maps\": [\"a\",  \"c\" , 3]}");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "jsonEdit.setPath('{\"audio\": {\"sfx\": \"s\" }}', "
                             "['audio', 'music'], 'm\"n')"),
                      "{\"audio\": {\"sfx\": \"s\",\"music\": \"m\\\"n\" }}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setPath('{}', ['sprites', 'sheet'], 's')"),
                      "{ \"sprites\": { \"sheet\": \"s\" } }");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(jsonEdit.setPath('{}', ['maps', 0], 's')).maps"),
                      "s");
    // No place for it, or no JSON
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setPath('{\"audio\": 3}', ['audio', 'sfx'], 's')"),
                      "null");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setPath('{', ['audio', 'sfx'], 's')"), "null");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "JSON.stringify([jsonEdit.placeIn('{\\n  \"a\": [1,\\n 2]}', ['a', 1]), "
               "jsonEdit.placeIn('{\\n\"a\": 1}', ['b']), jsonEdit.placeIn('{', ['b'])])"),
        "[{\"line\":3,\"col\":2},{\"line\":1,\"col\":1},{\"line\":1,\"col\":1}]");
    prv_close(con);
    DTR_PASS();
}

// Backspace and the arrows never split a surrogate pair
static void test_non_ascii_text(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "st.buf[0] = 'a\\uD83D\\uDE00b'; st.cy = 0; st.cx = 3; 0");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cx"), "1");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0] + ',' + st.cx"), "ab,1");
    (void)prv_js(con, "st.buf[0] = 'a\\uD83D\\uDE00b'; st.cx = 1; 0");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "ab");
    prv_close(con);
    DTR_PASS();
}

// A removed layer comes back as it was, where it was
static void test_layer_removal_undo(void)
{
    dtr_console_t *con = prv_open();

    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerType(1)"), "objectgroup");
    (void)prv_js(con,
                 "map.addObject(1, {name: 'door', x: 8, y: 8, w: 8, h: 8, props: {to: 'x2'}}); "
                 "map.addLayer('Top'); st.mapLayer = 1; "
                 "st.mapLayerVis = [true, false, false]; 0");
    prv_frames(con, 2);
    // Delete, in the pane's menu, asks first
    prv_click_button(con, "mapLayers:more");
    prv_click_button(con, "mapLayers:more:menu:5");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().length"), "3");
    prv_click_button(con, "tabSure:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join()"), "Layer 1,Top");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers().join()"), "Layer 1,Objects,Top");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "map.layerType(1) + ',' + map.layerObjects(1).length + ',' + "
                             "map.layerObjects(1)[0].name + ',' + map.layerObjects(1)[0].props.to"),
                      "objectgroup,1,door,x2");
    // Each layer is shown or hidden as it was
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapLayerVis.join()"), "true,false,false");
    prv_close(con);
    DTR_PASS();
}

// Saving a clean file writes nothing; a CRLF file keeps its line endings
static void test_save_keeps_line_endings(void)
{
    dtr_console_t *con = prv_open();

    prv_save("src/darkness.ts", "let a = 1;\r\nlet b = 2;\r\n");
    (void)prv_js(con, "openFile('src/darkness.ts'); 0");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "No changes to save in src/darkness.ts");
    DTR_ASSERT_EQ_STR(prv_file("src/darkness.ts"), "let a = 1;\r\nlet b = 2;\r\n");
    prv_type(con, "x");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("src/darkness.ts"), "xlet a = 1;\r\nlet b = 2;\r\n");
    // A clean file that has gone from disk is written back by Ctrl+S, not skipped
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.dirty"), "false");
    (void)prv_js(con, "sys.deleteFile('src/darkness.ts'); 0");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("src/darkness.ts"), "xlet a = 1;\r\nlet b = 2;\r\n");
    prv_close(con);
    DTR_PASS();
}

/*
 * A file's line ending is the one most of its lines have, and a save keeps it: a stray line of
 * the other kind does not turn the whole file over
 */
static void test_save_keeps_the_majority_line_ending(void)
{
    static const struct {
        const char *text;
        const char *saved;
    } CASES[] = {
        // Mostly LF with one CRLF
        {"let a = 1;\nlet b = 2;\r\nlet c = 3;\n", "xlet a = 1;\nlet b = 2;\nlet c = 3;\n"},
        // Mostly CRLF with one LF
        {"let a = 1;\r\nlet b = 2;\nlet c = 3;\r\n", "xlet a = 1;\r\nlet b = 2;\r\nlet c = 3;\r\n"},
        // As many of each: the first one found
        {"let a = 1;\r\nlet b = 2;\n", "xlet a = 1;\r\nlet b = 2;\r\n"},
        {"let a = 1;\nlet b = 2;\r\n", "xlet a = 1;\nlet b = 2;\n"},
        // No line break at all: LF
        {"let a = 1;", "xlet a = 1;"},
        // A carriage return alone is not a line ending, and stays where it is
        {"let a = 1;\r\nlet b\r= 2;\r\n", "xlet a = 1;\r\nlet b\r= 2;\r\n"},
        {"let a = 1;\nlet b\r= 2;\r", "xlet a = 1;\nlet b\r= 2;\r"},
    };
    size_t         idx;
    dtr_console_t *con = prv_open();

    for (idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        char name[64];
        char code[128];
        char want[64];

        snprintf(name, sizeof(name), "src/mixed%d.ts", (int)idx);
        snprintf(code, sizeof(code), "openFile('%s'); 0", name);
        snprintf(want, sizeof(want), "No changes to save in %s", name);
        prv_save(name, CASES[idx].text);
        (void)prv_js(con, code);
        // Opened and not changed: saving writes nothing
        prv_ctrl(con, SDL_SCANCODE_S);
        DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), want);
        DTR_ASSERT_EQ_STR(prv_file(name), CASES[idx].text);
        prv_type(con, "x");
        prv_ctrl(con, SDL_SCANCODE_S);
        DTR_ASSERT_EQ_STR(prv_file(name), CASES[idx].saved);
    }
    prv_close(con);
    DTR_PASS();
}

// Patterns take their names along when one is put in or taken out; Ctrl+Shift+Delete clears one
static void test_music_rows_and_names(void)
{
    const char    *both = "[3, 4].map((at) => musNames[at] + st.musPatterns[at].ch[0]).join()";
    dtr_console_t *con  = prv_open();

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    (void)prv_js(con, "st.musPatterns[3].ch[0] = 7; musNames[3] = 'verse'; st.musSel = 2; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_I);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "-1,verse7");
    prv_click_button(con, "musPattern:more");
    prv_frames(con, 2);
    prv_click_button(con, "musPattern:more:menu:2");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "verse7,-1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Deleted pattern 002: those after it moved up");
    // Undo brings back the pattern with its name, and the one it was inserted as before
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "-1,verse7");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "verse7,-1");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "-1,verse7");

    // Nothing is pushed off the end
    (void)prv_js(con, "st.musPatterns[255].ch[0] = 1; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_I);
    DTR_ASSERT_EQ_STR(prv_js(con, "[musNames[4], st.musPatterns[255].ch[0]].join()"), "verse,1");
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "No room") != NULL);

    // Clearing asks first, moves nothing, and shows the pattern again when taken back
    (void)prv_js(con, "st.musSel = 4; st.musPatterns[4].flags = 3; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_DELETE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), musNames[4]].join()"), "true,verse");
    prv_click_button(con, "tabSure:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "JSON.stringify([musNames[4], st.musPatterns[4], st.musPatterns[255].ch[0]])"),
        "[\"\",{\"ch\":[-1,-1,-1,-1],\"flags\":0},1]");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[musNames[4], st.musPatterns[4].flags, st.musSel].join()"),
                      "verse,3,4");

    // A copy goes to the next empty pattern, without the name
    prv_ctrl(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[st.musSel, musNames[5], st.musPatterns[5].ch[0], st.musPatterns[5].flags]"
               ".join()"),
        "5,,7,3");
    prv_close(con);
    DTR_PASS();
}

// A reload from disk does not make sfx.json grow to every slot
static void test_sfx_reload_does_not_grow(void)
{
    dtr_console_t *con;

    prv_write_project(CART_JSON);
    prv_save("sfx.json", "[{\"i\": 5, \"n\": [[40, 1, 7, 0]], \"s\": 8}]");
    con = dtr_console_create_ex(
        EDITOR_UI_CART_DIR "/cart.json",
        &(const dtr_console_options_t){.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                       .settings_dir = EDITOR_UI_SETTINGS_DIR});
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    (void)prv_js(con, "loadSfxFromDisk(true); st.sfxDirty = true; 0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":5") != NULL);
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"i\":6") == NULL);
    prv_close(con);
    DTR_PASS();
}

// The files cart.json names for the assets are read again when it changes
static void test_cart_json_renames_assets(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "files.sfx"), "sfx.json");
    SDL_Delay(20);
    prv_save("cart.json", "{\"code\": \"dist/main.js\", \"audio\": {\"sfx\": \"sounds.json\"}}");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(editor, "files.sfx"), "sounds.json");
    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Frame times: DTR_EDITOR_PERF=1 prints them (nothing is asserted about time)
// ------------------------------------------------------------------

// Run `count` frames and return the average milliseconds each took
static double prv_ms_per_frame(dtr_console_t *con, int count)
{
    uint64_t start;
    uint64_t end;

    start = SDL_GetPerformanceCounter();
    prv_frames(con, count);
    end = SDL_GetPerformanceCounter();
    return (double)(end - start) * 1000.0 / (double)SDL_GetPerformanceFrequency() / (double)count;
}

// A checksum (FNV-1a) of both layers of the editor's frame
static uint32_t prv_frame_hash(dtr_console_t *con)
{
    const dtr_graphics_t *layers[2];
    uint32_t              hash;

    layers[0] = con->graphics;
    layers[1] = con->graphics->overlay;
    hash      = 2166136261u;
    for (int lay = 0; lay < 2; ++lay) {
        DTR_ASSERT_NOT_NULL(layers[lay]);
        for (int pos = 0; pos < layers[lay]->width * layers[lay]->height; ++pos) {
            hash = (hash ^ layers[lay]->framebuffer[pos]) * 16777619u;
        }
    }
    return hash;
}

/*
 * Check that a view of the content layer is what the editor's earlier drawing made of it. The
 * reference is JavaScript, `code`, which clears the view's rect and draws it the way the editor
 * did before, per tile or per pixel; it runs after the frame, into the same layer. The first pixel
 * that differs is reported.
 */
static void
prv_check_view(dtr_console_t *con, const char *name, const char *code, const int rect[4])
{
    static uint8_t        saved[960 * 500];
    const dtr_graphics_t *screen;
    int                   count;

    screen = con->graphics;
    DTR_ASSERT(screen->width * screen->height <= (int)sizeof(saved));
    SDL_memcpy(saved, screen->framebuffer, (size_t)(screen->width * screen->height));
    (void)prv_js(con, code);
    count = 0;
    for (int pos_y = rect[1]; pos_y < rect[1] + rect[3]; ++pos_y) {
        for (int pos_x = rect[0]; pos_x < rect[0] + rect[2]; ++pos_x) {
            int idx;

            idx = pos_y * screen->width + pos_x;
            if (saved[idx] != screen->framebuffer[idx]) {
                if (count == 0) {
                    fprintf(stderr,
                            "  %s: first difference at %d,%d: drawn %d, reference %d\n",
                            name,
                            pos_x,
                            pos_y,
                            saved[idx],
                            screen->framebuffer[idx]);
                }
                ++count;
            }
        }
    }
    DTR_ASSERT_EQ_INT(count, 0);
}

// The map view as it was drawn tile by tile: JavaScript for prv_check_view
static const char *const MAP_REFERENCE =
    "(() => { const v = areas.mapView; const ts = 8 * st.mapZoom; "
    "const cols = Math.floor(gfx.sheetW() / 8); "
    "dev.layer('content'); gfx.clip(v.x, v.y, v.w, v.h); "
    "gfx.rectfill(v.x, v.y, v.x + v.w - 1, v.y + v.h - 1, 0); "
    "const drawTiles = (li) => { "
    "for (let r = 0; r < Math.ceil(v.h / ts) + 1; r++) "
    "for (let c = 0; c < Math.ceil(v.w / ts) + 1; c++) { "
    "const tx = st.mapCamX + c, ty = st.mapCamY + r; "
    "if (tx >= map.width() || ty >= map.height()) continue; "
    "const tile = map.get(tx, ty, li); "
    "if (tile > 0) { const spr = tile - 1; "
    "gfx.sspr((spr % cols) * 8, Math.floor(spr / cols) * 8, 8, 8, "
    "v.x + c * ts, v.y + r * ts, ts, ts); } } }; "
    "const vis = (li) => li >= st.mapLayerVis.length || st.mapLayerVis[li]; "
    "const tiles = (li) => map.layerType(li) === 'tilelayer'; "
    "for (let li = 0; li < map.layers().length; li++) "
    "if (li !== st.mapLayer && vis(li) && tiles(li)) drawTiles(li); "
    "if (vis(st.mapLayer) && tiles(st.mapLayer)) drawTiles(st.mapLayer); "
    "gfx.clip(); dev.layer('ui'); return 0; })()";

// The sprite canvas as it was drawn pixel by pixel: JavaScript for prv_check_view
static const char *const SPRITE_REFERENCE =
    "(() => { const cv = areas.sprCanvas; const cw = st.sprSizeW * 8, ch = st.sprSizeH * 8; "
    "const zoom = st.sprZoom > 0 ? st.sprZoom : "
    "Math.max(1, Math.floor(Math.min((cv.w - 2) / cw, (cv.h - 2) / ch))); "
    "const ox = cv.x + Math.floor((cv.w - zoom * cw) / 2) + st.sprPanX; "
    "const oy = cv.y + Math.floor((cv.h - zoom * ch) / 2) + st.sprPanY; "
    "const x0 = Math.max(ox, cv.x), y0 = Math.max(oy, cv.y); "
    "const x1 = Math.min(ox + zoom * cw, cv.x + cv.w), y1 = Math.min(oy + zoom * ch, cv.y + cv.h); "
    "const cols = Math.floor(gfx.sheetW() / 8); "
    "const bx = (st.sprSel % cols) * 8, by = Math.floor(st.sprSel / cols) * 8; "
    "dev.layer('content'); gfx.clip(x0, y0, x1 - x0, y1 - y0); "
    "gfx.rectfill(x0, y0, x1 - 1, y1 - 1, 0); "
    "for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) "
    "gfx.rectfill(ox + px * zoom, oy + py * zoom, ox + (px + 1) * zoom - 1, "
    "oy + (py + 1) * zoom - 1, gfx.sget(bx + px, by + py)); "
    "gfx.clip(); dev.layer('ui'); return 0; })()";

/*
 * The map view of lamplighter with a visible second layer, a hidden third, at each zoom:
 * the frame must be what it was when each tile took its own gfx.sspr call.
 */
static void test_map_view_pixels_at_zoom(void)
{
    dtr_console_t *con;
    uint32_t       zoom4_hash;
    int            view[4];
    int            zoom_h;

    con = prv_open_lamplighter();
    prv_map_tab(con);
    (void)prv_js(con,
                 "map.addLayer('top'); map.addLayer('hidden'); "
                 "for (let y = 0; y < 34; y++) for (let x = 0; x < 61; x++) "
                 "{ if ((x * 3 + y) % 5 === 0) map.set(x, y, 7 + (x % 5), 2); "
                 "map.set(x, y, 20 + (x + y) % 9, 3); } "
                 "st.mapLayerVis = [true, true, true, false]; st.mapLayer = 0; "
                 "st.mapCamX = 3; st.mapCamY = 2; st.mapMinimap = false; 0");
    for (int zoom = 2; zoom <= 4; ++zoom) {
        char code[64];

        snprintf(code, sizeof(code), "st.mapZoom = %d; 0", zoom);
        (void)prv_js(con, code);
        prv_frames(con, 2);
        prv_area(con, "mapView", view);
        // The zoom lies over the view's top
        zoom_h = SDL_atoi(prv_js(con, "uikit.size.ctrl + 8"));
        view[1] += zoom_h;
        view[3] -= zoom_h;
        prv_check_view(con, code, MAP_REFERENCE, view);
    }
    zoom4_hash = prv_frame_hash(con);
    // The hidden layer shows when it is let show
    (void)prv_js(con, "st.mapLayerVis[3] = true; 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_frame_hash(con) != zoom4_hash);
    prv_close(con);
    DTR_PASS();
}

/*
 * The zoomed canvas of the sprite editor on lamplighter's sheet: a one-tile sprite, a block of
 * 2x2 tiles with a transparent pixel, and one with a floating selection.
 */
static void test_sprite_canvas_pixels(void)
{
    dtr_console_t *con;
    int            canvas[4];

    con = prv_open_lamplighter();
    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprSel = 3; 0");
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", canvas);
    prv_check_view(con, "sprite 3", SPRITE_REFERENCE, canvas);
    (void)prv_js(con, "gfx.sset(2, 2, 0); gfx.sset(5, 1, 0); st.sprSel = 4; 0");
    prv_frames(con, 2);
    prv_check_view(con, "sprite 4, colour 0 pixels", SPRITE_REFERENCE, canvas);
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; st.sprSel = 2; 0");
    prv_frames(con, 2);
    prv_check_view(con, "sprite block 2x2", SPRITE_REFERENCE, canvas);
    prv_close(con);
    DTR_PASS();
}

// The caches of the code editor follow an edit above the lines shown
static void test_code_caches_follow_edits(void)
{
    dtr_console_t *con = prv_open();

    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st._tokenCache[5].inBlock)"), "false");
    // A block comment opened on line 3 reaches line 5
    (void)prv_js(con, "st.buf[3] = '/* open'; st.invalidateCaches(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st._tokenCache[5].inBlock)"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st._blockStateCache[5])"), "true");
    // ... and closed again, with a line added above
    (void)prv_js(con, "st.buf[3] = 'x'; st.buf.splice(1, 0, 'y'); st.invalidateCaches(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st._tokenCache[5].inBlock)"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "st._tokenCache[2].src + ',' + st._bracketDepthCache[5]"),
                      "let score = 0;,0");
    // Bracket depth: an opening brace on line 3 is open on line 4
    DTR_ASSERT_EQ_STR(prv_js(con, "st._bracketDepthCache[5]"), "0");
    (void)prv_js(con, "st.buf[3] = 'x {'; st.invalidateCaches(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st._bracketDepthCache[5]"), "1");
    prv_close(con);
    DTR_PASS();
}

static void test_perf_report(void)
{
    dtr_console_t *con;
    double         map_ms;
    double         type_ms;
    double         scroll_ms;
    double         console_ms;
    double         lamp_map_ms[3];
    double         sprite_ms;

    if (SDL_getenv("DTR_EDITOR_PERF") == NULL) {
        DTR_PASS();
        return;
    }
    con = prv_open();

    // The map tab on a map as large as the screen shows: 128x128, two layers, all tiles set
    prv_map_tab(con);
    (void)prv_js(con,
                 "map.resize(128, 128); map.addLayer('b'); "
                 "for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) "
                 "{ map.set(x, y, 1 + ((x + y) % 7), 0); map.set(x, y, 2, 1); } "
                 "st.mapZoom = 1; 0");
    prv_frames(con, 5);
    map_ms = prv_ms_per_frame(con, 100);

    // The code tab: typing in a file of 5000 lines
    prv_ctrl(con, SDL_SCANCODE_1);
    (void)prv_js(con,
                 "st.buf = []; for (let i = 0; i < 5000; i++) "
                 "st.buf.push('    const value' + i + ' = compute(' + i + ', \"text\"); // note'); "
                 "st.cy = 2500; st.cx = 0; st.oy = 2490; st.targetOy = 2490; "
                 "st.invalidateCaches(); 0");
    prv_frames(con, 5);
    {
        uint64_t start = SDL_GetPerformanceCounter();
        uint64_t end;

        for (int idx = 0; idx < 60; ++idx) {
            prv_type(con, "a");
        }
        end     = SDL_GetPerformanceCounter();
        type_ms = (double)(end - start) * 1000.0 / (double)SDL_GetPerformanceFrequency() / 120.0;
    }

    // Scrolling the same file: a new first line every frame
    {
        uint64_t start;
        uint64_t end;

        start = SDL_GetPerformanceCounter();
        for (int idx = 0; idx < 100; ++idx) {
            char code[64];

            snprintf(code, sizeof(code), "st.oy = st.targetOy = %d; 0", 1000 + idx * 7);
            (void)prv_js(con, code);
            prv_frames(con, 1);
        }
        end       = SDL_GetPerformanceCounter();
        scroll_ms = (double)(end - start) * 1000.0 / (double)SDL_GetPerformanceFrequency() / 100.0;
    }

    // The console, in the panel, with its 500 messages
    (void)prv_js(
        con,
        "st.panelOpen = true; st.panelPage = 1; for (let i = 0; i < 500; i++) "
        "consoleEntries().push({source: i % 5 ? 'game' : 'types', level: i % 5 ? 'info' : 'error', "
        "file: 'src/main.ts', line: i + 1, text: 'message number ' + i + ' with some words in it "
        "that wrap onto a second row of the panel'}); 0");
    prv_frames(con, 3);
    console_ms = prv_ms_per_frame(con, 100);

    prv_close(con);

    // Lamplighter: the map view at each zoom, and the sprite canvas at its default zoom
    con = prv_open_lamplighter();
    prv_map_tab(con);
    (void)prv_js(con,
                 "map.addLayer('top'); for (let y = 0; y < 34; y++) for (let x = 0; x < 61; x++) "
                 "map.set(x, y, 7 + (x + y) % 5, 2); st.mapCamX = 0; st.mapCamY = 0; 0");
    for (int zoom = 2; zoom <= 4; ++zoom) {
        char code[64];

        snprintf(code, sizeof(code), "st.mapZoom = %d; 0", zoom);
        (void)prv_js(con, code);
        prv_frames(con, 10);
        lamp_map_ms[zoom - 2] = prv_ms_per_frame(con, 300);
    }
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 10);
    sprite_ms = prv_ms_per_frame(con, 300);

    printf("  PERF lamplighter map zoom 2:    %.1f us/frame\n", lamp_map_ms[0] * 1000.0);
    printf("  PERF lamplighter map zoom 3:    %.1f us/frame\n", lamp_map_ms[1] * 1000.0);
    printf("  PERF lamplighter map zoom 4:    %.1f us/frame\n", lamp_map_ms[2] * 1000.0);
    printf("  PERF lamplighter sprite canvas: %.1f us/frame\n", sprite_ms * 1000.0);
    printf("  PERF map tab 128x128 x2 layers: %.3f ms/frame\n", map_ms);
    printf("  PERF code typing, 5000 lines:   %.3f ms/frame\n", type_ms);
    printf("  PERF code scroll, 5000 lines:   %.3f ms/frame\n", scroll_ms);
    printf("  PERF console panel, 500 msgs:   %.3f ms/frame\n", console_ms);
    DTR_PASS();
}

// ------------------------------------------------------------------

// A value the keys change has two buttons beside it, and Play is a button
static void test_steppers(void)
{
    dtr_console_t *con   = prv_open_tiled(8, 8, 128, 64);
    const char    *speed = "synth.get(st.sfxSel).speed";

    // The SFX tab: the sound chosen
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "0");
    prv_click_button(con, "sfxIndex:plus");
    prv_click_button(con, "sfxIndex:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "2");
    prv_click_button(con, "sfxIndex:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "1");
    // With Shift a press goes ten at once, and stops at the ends
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click_button(con, "sfxIndex:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "11");
    prv_click_button(con, "sfxIndex:minus");
    prv_click_button(con, "sfxIndex:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "0");
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 1);

    // Its speed, 16 for a sound not yet made, which one undo puts back
    prv_click_button(con, "sfxSpeed:plus");
    prv_click_button(con, "sfxSpeed:plus");
    prv_click_button(con, "sfxSpeed:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, speed), "17");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxDirty"), "true");
    prv_click_button(con, "top:undo");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, speed), "18");
    // Play starts the sound and turns into Stop
    prv_click_button(con, "sfxPlay");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "true");
    prv_click_button(con, "sfxPlay");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "false");

    // The music tab: the pattern chosen, and Play and Stop
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_click_button(con, "musIndex:plus");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musSel, st.musDirty].join()"), "1,false");
    prv_click_button(con, "musIndex:minus");
    prv_frames(con, 1);
    prv_click_button(con, "musPlay");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musPlaying, st.msg].join()"), "false,Pattern 000 is empty");
    (void)prv_js(con, "st.musPatterns[0].ch[0] = 2; 0");
    prv_click_button(con, "musPlay");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPlaying"), "true");
    prv_click_button(con, "musPlay");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPlaying"), "false");
    prv_close(con);
    DTR_PASS();
}

// The sprite tab's PALETTE: swatches by the palette's size or of the size picked, and its colours
static void test_sprite_palette_pane(void)
{
    dtr_console_t *con  = prv_open_tiled(8, 8, 128, 64);
    const char    *grid = "[palGrid().cols, palGrid().cellW, palGrid().cellH].join()";
    const char *resize  = "((n) => dev.setPalette(Array.from({ length: n }, (_, i) => i * 65793)))";
    char        code[256];
    int         area[4];
    int         cell[4];

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);

    // Until a size is picked a small palette has large swatches, and a large one small
    snprintf(code, sizeof(code), "%s(16), 0", resize);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, grid), "4,38,26");
    prv_area(con, "sprPal", area);
    DTR_ASSERT_EQ_INT(area[2], 4 * 38);
    DTR_ASSERT_EQ_INT(area[3], 4 * 26);
    prv_click_swatch(con, 14);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "14");
    // A swatch this large has its colour's number on it, in the interface layer
    cell[0] = area[0] + 2 * 38 + 1;
    cell[1] = area[1] + 1;
    cell[2] = 12;
    cell[3] = 10;
    DTR_ASSERT(prv_count_in(con->graphics->overlay, cell, 0) < 12 * 10);
    snprintf(code, sizeof(code), "%s(200), 0", resize);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, grid), "8,19,14");
    // ... and one with no room for the largest number has none
    cell[0] = area[0] + 2 * 19 + 1;
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, cell, 0), 12 * 10);

    // A size picked is kept, whatever the palette holds. It scrolls by the wheel and its bar
    prv_click_button(con, "sprPalSize:2");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, grid), "4,38,26");
    prv_area(con, "sprPal", area);
    prv_move(con, area[0] + 5, area[1] + 5);
    prv_wheel(con, -3.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprPalScrollY"), "3");
    prv_click_swatch(con, 14);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "14");
    prv_drag(con, area[0] + 157, area[1] + 5, area[0] + 157, 499);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprPalScrollY > 30, st.sprDirty].join()"), "true,false");
    // The keys go through the colours, and the palette follows
    prv_tap(con, SDL_SCANCODE_PERIOD);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprCol, st.sprPalScrollY].join()"), "15,3");

    // A full palette takes no more
    snprintf(code, sizeof(code), "%s(256), 0", resize);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    prv_click_button(con, "sprColour:add");
    DTR_ASSERT_EQ_STR(prv_js(con, "[dev.paletteSize(), shownColour()].join()"), "256,");
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "256 colors") != NULL);
    // An added colour is scrolled to
    snprintf(code, sizeof(code), "%s(64), st.sprCol = 2, st.sprPalScrollY = 0, 0", resize);
    (void)prv_js(con, code);
    prv_frames(con, 2);
    prv_click_button(con, "sprColour:add");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprCol, shownColour().index].join()"), "64,64");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const row = 16 - st.sprPalScrollY; "
                             "return row >= 0 && (row + 1) * 26 <= areas.sprPal.h; })()"),
                      "true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);

    // The size is one of the project's editor settings
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"swatch\":3") != NULL);
    prv_close(con);
    DTR_PASS();
}

// The SPRITE pane: the number, the size and the flags of the block of tiles chosen
static void test_sprite_pane(void)
{
    dtr_console_t *con    = prv_open_tiled(8, 8, 128, 64);
    const char    *chosen = "[st.sprSel, st.sprSizeW, st.sprSizeH].join()";
    const char    *bits   = "[0, 1, 2, 16, 17, 18].map((i) => gfx.fget(i)).join()";
    int            area[4];
    int            purple;
    int            pos_x;
    int            pos_y;

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);

    // The number: a sprite along, or with Shift a row of the sheet down
    prv_click_button(con, "sprNumber:plus");
    prv_click_button(con, "sprNumber:plus");
    prv_click_button(con, "sprNumber:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "1");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click_button(con, "sprNumber:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "17");
    prv_click_button(con, "sprNumber:minus");
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "1");

    // ... or typed: the keys are the number's, not the tools'
    prv_click_button(con, "sprNumber:value");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "40");
    prv_tap(con, SDL_SCANCODE_E);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.typing(), st.sprTool, st.sprSel].join()"), "true,0,1");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.typing(), st.sprSel].join()"), "false,40");
    // A press on the canvas that ends the typing keeps the number and paints nothing
    prv_click_button(con, "sprNumber:value");
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_area(con, "sprCanvas", area);
    prv_click(con, area[0] + area[2] / 2, area[1] + area[3] / 2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.typing(), st.sprSel, st.sprDirty].join()"),
                      "false,4,false");
    prv_click(con, area[0] + area[2] / 2, area[1] + area[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprDirty"), "true");

    // ... and so does one on the sheet, which does not choose the sprite it lands on
    prv_click_button(con, "sprNumber:value");
    prv_tap(con, SDL_SCANCODE_END);
    prv_type(con, "2");
    prv_strip_cell(con, "sprGrid", 9, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.typing(), st.sprSel].join()"), "false,42");
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "9");
    // A press that shuts the palette's menu does nothing else either
    prv_click_button(con, "sprColour:more");
    prv_strip_cell(con, "sprGrid", 12, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), st.sprSel].join()"), "false,9");

    // The size: up to four tiles a side, and the number then goes a block along
    (void)prv_js(con, "st.sprSel = 0; 0");
    prv_click_button(con, "sprSizeW:plus");
    prv_click_button(con, "sprSizeH:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,2,2");
    prv_click_button(con, "sprNumber:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "2,2,2");
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "34,2,2");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "32,2,2");
    // Along a row of blocks, then the next: not half a block down
    (void)prv_js(con, "st.sprSel = 14; 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprNumber:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "32,2,2");
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "14,2,2");
    // A number typed is the sprite, in the middle of a block too; the first is reached from it
    prv_click_button(con, "sprNumber:value");
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "1,2,2");
    prv_click_button(con, "sprNumber:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,2,2");
    // With Shift a row of blocks, or nowhere
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click_button(con, "sprNumber:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "32,2,2");
    prv_click_button(con, "sprNumber:minus");
    prv_click_button(con, "sprNumber:minus");
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "0,2,2");
    // A block stays on the sheet: nothing below its last row, and a larger one is moved in
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "127");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "110,2,2");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "110,2,2");
    for (int idx = 0; idx < 3; ++idx) {
        prv_click_button(con, "sprSizeW:plus");
    }
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "108,4,2");
    // A block that is not square cannot be rotated
    (void)prv_js(con, "globalThis.before = gfx.sheetData(); 0");
    prv_click_button(con, "sprTurn:rotate");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetData() === before"), "true");
    // M goes through the sizes used most
    prv_tap(con, SDL_SCANCODE_M);
    DTR_ASSERT_EQ_STR(prv_js(con, chosen), "108,1,1");

    // A flag is lit while it is set, and a press sets or clears it on the whole block
    (void)prv_js(con, "st.sprSel = 0; st.sprSizeW = 2; st.sprSizeH = 2; 0");
    prv_frames(con, 2);
    prv_area(con, "sprFlag:5", area);
    purple = SDL_atoi(prv_js(con, "uikit.theme.on"));
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, area, purple), 0);
    prv_click_button(con, "sprFlag:5");
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "32,32,0,32,32,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.flagsDirty"), "true");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, area, purple) > area[2] * area[3] / 2);
    prv_click_button(con, "sprFlag:5");
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "0,0,0,0,0,0");
    // One that only some of its tiles have is hatched, and a button sets it on them all
    DTR_ASSERT_EQ_STR(prv_js(con, "delete areas.sprFlagSame; gfx.fset(1, 2); 0"), "0");
    prv_frames(con, 2);
    prv_area(con, "sprFlag:1", area);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, area, purple) > 50);
    prv_click_button(con, "sprFlagSame");
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "2,2,0,2,2,0");
    // ... which undo takes back, and redo does again, with the sheet left as it is
    (void)prv_js(con, "globalThis.before = gfx.sheetData(); 0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "0,2,0,0,0,0");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "2,2,0,2,2,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetData() === before"), "true");
    (void)prv_js(con, "delete areas.sprFlagSame; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(areas.sprFlagSame)"), "undefined");
    // A press on the hatched flag does the same
    (void)prv_js(con, "gfx.fset(16, 0); 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprFlag:1");
    DTR_ASSERT_EQ_STR(prv_js(con, bits), "2,2,0,2,2,0");
    prv_close(con);
    DTR_PASS();
}

/*
 * Run frames until `done` is so, for two seconds at most, with each step the animation comes
 * to added to the list `seen`. Gives whether it is so.
 */
static const char *prv_play_frames(dtr_console_t *con, const char *done)
{
    for (int idx = 0; idx < 400 && SDL_strcmp(prv_js(con, done), "true") != 0; ++idx) {
        (void)prv_js(con,
                     "if (seen[seen.length - 1] !== st.sprAnimFrame) seen.push(st.sprAnimFrame); "
                     "0");
        prv_frames(con, 1);
        SDL_Delay(5);
    }
    return prv_js(con, done);
}

// Where the sprite canvas draws its sprite of `size` pixels a side: its zoom, and its corner
static void prv_canvas_place(dtr_console_t *con, int size, int span, int place[3])
{
    int canvas[4];
    int zoom_w;
    int zoom_h;

    prv_area(con, "sprCanvas", canvas);
    zoom_w   = (canvas[2] - 2) / (size * span);
    zoom_h   = (canvas[3] - 2) / (size * span);
    place[0] = zoom_w < zoom_h ? zoom_w : zoom_h;
    place[1] = canvas[0] + (canvas[2] - place[0] * size) / 2;
    place[2] = canvas[1] + (canvas[3] - place[0] * size) / 2;
}

// The tiled view and onion skin: what the canvas shows round the sprite, and under it
static void test_sprite_tiled_and_onion(void)
{
    dtr_console_t        *con   = prv_open_tiled(8, 8, 128, 64);
    const dtr_graphics_t *gfx   = con->graphics;
    const char           *state = "[st.sprTiled, st.sprOnion, st.sprTool].join()";
    const char           *under = "[onionUnder().sprite, onionUnder().text].join('|')";
    int                   place[3];
    int                   wide[3];
    int                   cell[4];
    int                   zoom;

    prv_ctrl(con, SDL_SCANCODE_3);
    // Sprite 2 has one pixel of colour 5 in its corner
    (void)prv_js(con,
                 "for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) gfx.sset(x, y, 0);"
                 "gfx.sset(16, 0, 5); st.sprSel = 2; st.sprTool = 0; st.sprZoom = 0; 0");
    prv_move(con, 5, 5);
    prv_frames(con, 2);
    prv_canvas_place(con, 8, 1, wide);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,false,0");
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(wide[2] + 2) * gfx->width + wide[1] + 2], 5);

    // The tiled view: the sprite a third as large, with a copy of it at every side
    prv_click_button(con, "sprTools:tiled");
    prv_move(con, 5, 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,false,0");
    prv_canvas_place(con, 8, 3, place);
    zoom = place[0];
    DTR_ASSERT(zoom >= 2 && zoom <= wide[0] / 3);
    for (int row = -1; row <= 1; ++row) {
        for (int col = -1; col <= 1; ++col) {
            int pos_x = place[1] + col * 8 * zoom;
            int pos_y = place[2] + row * 8 * zoom;

            DTR_ASSERT_EQ_INT(gfx->framebuffer[(pos_y + 1) * gfx->width + pos_x + 1], 5);
            DTR_ASSERT(gfx->framebuffer[(pos_y + 1) * gfx->width + pos_x + zoom + 1] != 5);
        }
    }
    // The one that is drawn on has a line round it, and the copies have none
    DTR_ASSERT(prv_is_colour(con, place[1] - 1, place[2] + 4 * zoom, "uikit.theme.text"));
    DTR_ASSERT(prv_is_colour(con, place[1] + 8 * zoom, place[2] + 4 * zoom, "uikit.theme.text"));
    DTR_ASSERT(
        !prv_is_colour(con, place[1] - 8 * zoom - 1, place[2] + 4 * zoom, "uikit.theme.text"));
    // A press on a copy paints nothing; one on the sprite paints it and all its copies
    (void)prv_js(con, "st.sprCol = 9; 0");
    prv_click(con, place[1] + 8 * zoom + 3 * zoom + 1, place[2] + 3 * zoom + 1);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sget(19, 3), st.sprDirty].join()"), "0,false");
    prv_click(con, place[1] + 3 * zoom + 1, place[2] + 3 * zoom + 1);
    prv_move(con, 5, 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sget(19, 3)"), "9");
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(place[2] + 3 * zoom + 1) * gfx->width + place[1] +
                                       8 * zoom + 3 * zoom + 1],
                      9);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(place[2] - 8 * zoom + 3 * zoom + 1) * gfx->width +
                                       place[1] - 8 * zoom + 3 * zoom + 1],
                      9);
    // A sprite of 4 by 4 tiles is small there: it has no grid over it, which would hide it,
    // and corners in place of the line, which would lie on its copies' pixels
    DTR_ASSERT(!prv_is_colour(con, place[1] + zoom, place[2] + 1, "0"));
    (void)prv_js(con, "st.sprSel = 0; st.sprSizeW = 4; st.sprSizeH = 4; 0");
    prv_move(con, 5, 5);
    prv_frames(con, 2);
    prv_canvas_place(con, 32, 3, place);
    DTR_ASSERT(place[0] >= 1 && place[0] < 4);
    DTR_ASSERT(prv_is_colour(con, place[1] + place[0], place[2] + 1, "0"));
    DTR_ASSERT(prv_is_colour(con, place[1] - 1, place[2] - 1, "uikit.theme.text"));
    DTR_ASSERT(
        prv_is_colour(con, place[1] + 32 * place[0], place[2] + 32 * place[0], "uikit.theme.text"));
    DTR_ASSERT(!prv_is_colour(con, place[1] - 1, place[2] + 12 * place[0], "uikit.theme.text"));
    (void)prv_js(con, "st.sprSel = 2; st.sprSizeW = 1; st.sprSizeH = 1; 0");
    prv_frames(con, 2);
    // T is its key: the sprite fills the canvas again
    prv_tap(con, SDL_SCANCODE_T);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,false,0");
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(wide[2] + 2) * gfx->width + wide[1] + 2], 5);
    DTR_ASSERT(gfx->framebuffer[(wide[2] + 2) * gfx->width + wide[1] - 8 * wide[0] + 2] != 5);

    // Onion skin. Sprites 4 to 6 are an animation: 4 has colour 5 in two pixels of its top
    // row, and 5, the one chosen, has colour 6 in the second of them and in a third
    (void)prv_js(con,
                 "gfx.sset(32, 0, 5); gfx.sset(34, 0, 5); gfx.sset(42, 0, 6); gfx.sset(43, 0, 6);"
                 "st.sprAnimFrom = 4; st.sprAnimTo = 6; st.sprSel = 5; 0");
    prv_frames(con, 2);
    zoom    = wide[0];
    cell[0] = wide[1];
    cell[1] = wide[2];
    cell[2] = zoom;
    cell[3] = zoom;
    DTR_ASSERT_EQ_INT(prv_count_in(gfx, cell, 5), 0);
    prv_click_button(con, "sprTools:onion");
    prv_move(con, 5, 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,true,0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "4|Onion skin · sprite 4 under 5");
    // Where the sprite is empty, the frame before shows as every other pixel
    // (a square of an odd side has a pixel more or less, by where it begins)
    DTR_ASSERT(prv_count_in(gfx, cell, 5) >= zoom * zoom / 2);
    DTR_ASSERT(prv_count_in(gfx, cell, 5) <= (zoom * zoom + 1) / 2);
    // ... and where the sprite has a pixel, nothing of it does
    cell[0] = wide[1] + 2 * zoom;
    DTR_ASSERT_EQ_INT(prv_count_in(gfx, cell, 5), 0);
    DTR_ASSERT_EQ_INT(prv_count_in(gfx, cell, 6), zoom * zoom);
    // Where both are empty there is nothing
    cell[0] = wide[1] + 5 * zoom;
    DTR_ASSERT_EQ_INT(prv_count_in(gfx, cell, 5) + prv_count_in(gfx, cell, 6), 0);

    // The frame before the first is the last of one that goes round, the second of one that
    // goes there and back, and none of one that plays once
    (void)prv_js(con, "st.sprSel = 4; st.sprAnimLoop = true; st.sprAnimBack = false; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "6|Onion skin · sprite 6 under 4");
    (void)prv_js(con, "st.sprAnimBack = true; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "5|Onion skin · sprite 5 under 4");
    (void)prv_js(con, "st.sprAnimLoop = false; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "-1|Onion skin · the first frame");
    // A sprite that is no frame has none, and neither has the only frame
    (void)prv_js(con, "st.sprSel = 9; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "-1|Onion skin · sprite 9 is not a frame");
    prv_frames(con, 2);
    (void)prv_js(con, "st.sprAnimFrom = 9; st.sprAnimTo = 9; 0");
    DTR_ASSERT_EQ_STR(prv_js(con, under), "-1|Onion skin · one frame");
    prv_frames(con, 2);

    // Shift+O is its key, and not the circle's; O alone is the circle's, and not its
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_O);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,false,0");
    prv_tap(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, state), "false,false,5");

    // Both are kept when the editor's code is loaded again
    (void)prv_js(con, "st.sprTiled = true; st.sprOnion = true; globalThis.kept = _save(); 0");
    (void)prv_js(con, "st.sprTiled = false; st.sprOnion = false; _restore(kept); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, state), "true,true,5");
    prv_close(con);
    DTR_PASS();
}

// ANIMATION and PREVIEW: the frames, playing them, and folding the two away
static void test_sprite_animation(void)
{
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con     = prv_open_tiled(8, 8, 128, 64);
    const char                 *range   = "[st.sprAnimFrom, st.sprAnimTo].join()";
    int                         area[4];
    int                         canvas_h;

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);

    // With one frame, PLAY takes the sprite chosen and the three after it
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; st.sprSel = 4; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprAnimPlay");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprAnimPlay, st.sprAnimFrom, st.sprAnimTo].join()"),
                      "true,4,10");
    // It goes through them at its speed, round and round
    (void)prv_js(con, "globalThis.seen = []; st.sprAnimFps = 60; 0");
    DTR_ASSERT_EQ_STR(prv_play_frames(con, "seen.join('').includes('01230')"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "[Math.max(...seen), st.sprAnimPlay].join()"), "3,true");
    // The key stops it, and starts it
    prv_tap(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprAnimPlay"), "false");
    // Not round and round: it stops after the last frame
    prv_click_button(con, "sprAnimLoop");
    prv_click_button(con, "sprAnimBack");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprAnimLoop, st.sprAnimBack].join()"), "false,true");
    // (slow until the frames are listed, so that the first is not over before that)
    (void)prv_js(con, "seen = []; st.sprAnimFps = 1; 0");
    prv_tap(con, SDL_SCANCODE_P);
    (void)prv_js(con, "st.sprAnimFps = 60; 0");
    DTR_ASSERT_EQ_STR(prv_play_frames(con, "!st.sprAnimPlay"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "seen.join('')"), "0123456");
    // A press on a frame chooses its sprite; the last place adds one
    prv_click_button(con, "sprFrame:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "8");
    prv_click_button(con, "sprFrameAdd");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "4,12");
    // The steppers move an end by a frame, and an end does not pass the other
    prv_click_button(con, "sprAnimFrom:plus");
    prv_click_button(con, "sprAnimTo:minus");
    prv_click_button(con, "sprAnimTo:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "6,8");
    for (int idx = 0; idx < 3; ++idx) {
        prv_click_button(con, "sprAnimTo:minus");
    }
    DTR_ASSERT_EQ_STR(prv_js(con, range), "6,6");
    // So do the keys, from the sprite chosen
    (void)prv_js(con, "st.sprSel = 2; 0");
    prv_tap(con, SDL_SCANCODE_A);
    DTR_ASSERT_EQ_STR(prv_js(con, range), "2,6");
    prv_click_button(con, "sprAnimFps:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprAnimFps"), "59");
    // Many frames scroll, by the wheel or the bar
    (void)prv_js(con, "st.sprAnimFrom = 0; st.sprAnimTo = 46; 0");
    prv_frames(con, 2);
    prv_area(con, "sprFrame:0", area);
    prv_move(con, area[0] + 5, area[1] + 5);
    prv_wheel(con, -2.0f);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "areas['sprFrame:3'].x < areas['sprFrame:0'].x + 138"), "true");

    // The arrow of PREVIEW folds the two away, and the canvas has their room
    prv_area(con, "sprCanvas", area);
    canvas_h = area[3];
    prv_click_button(con, "sprPreview:fold");
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", area);
    DTR_ASSERT_EQ_INT(area[3] - canvas_h, 70);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.animShut"), "true");
    // It is one of the project's editor settings
    prv_frames(con, 2);
    prv_close(con);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    prv_frames(con, 3);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.animShut"), "true");
    prv_click_button(con, "sprPreview:fold");
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", area);
    DTR_ASSERT_EQ_INT(area[3], canvas_h);

    // With the panel open high they fold for want of room, which the setting is not told
    (void)prv_js(con, "st.panelOpen = true; st.panelH = 330; 0");
    prv_frames(con, 3);
    prv_area(con, "sprCanvas", area);
    DTR_ASSERT(area[3] > 0);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.animShut"), "false");

    // As the panel is dragged up the animation folds first, then SPRITE goes, and stays away
    (void)prv_js(con, "globalThis.gone = false; 0");
    for (int high = 60; high <= 420; high += 5) {
        char code[64];

        SDL_snprintf(code, sizeof(code), "st.panelH = %d; 0", high);
        (void)prv_js(con, code);
        prv_frames(con, 1);
        (void)prv_js(con, "delete areas['sprNumber:plus']; delete areas.sprAnimPlay; 0");
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_js(con,
                                 "{ const here = 'sprNumber:plus' in areas; "
                                 "const open = 'sprAnimPlay' in areas; const was = gone; "
                                 "gone = !here; (here && !was) || (!here && !open); }"),
                          "true");
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "gone"), "true");

    // Over the end of a row of the sheet the ends still move by a frame
    (void)prv_js(con,
                 "st.panelOpen = false; st.sprSizeW = 2; st.sprSizeH = 2; "
                 "st.sprAnimFrom = 10; st.sprAnimTo = 14; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprAnimTo:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "10,32");
    prv_click_button(con, "sprAnimTo:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "10,14");
    (void)prv_js(con, "st.sprAnimFrom = 14; st.sprAnimTo = 34; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprAnimFrom:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "32,34");
    prv_click_button(con, "sprAnimFrom:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "14,34");
    // A number typed is stepped on from by a press on the button beside it
    (void)prv_js(con, "st.sprSizeW = 1; st.sprSizeH = 1; st.sprAnimFrom = 0; st.sprAnimTo = 10; 0");
    prv_frames(con, 2);
    prv_set_stepper(con, "sprAnimTo:value", "40");
    prv_click_button(con, "sprAnimTo:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, range), "0,41");
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; 0");
    // What is off the sheet, loaded again smaller or cut into larger blocks, is brought onto it
    (void)prv_js(con, "st.sprAnimFrom = 15; st.sprAnimTo = 999; st.sprSel = 999; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprAnimFrom, st.sprAnimTo, st.sprSel].join()"),
                      "14,103,103");

    // Under the help the controls take no press
    (void)prv_js(con, "st.sprSel = 0; 0");
    (void)prv_js(con, "st.panelOpen = false; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    prv_click_button(con, "sprAnimPlay");
    prv_click_button(con, "sprNumber:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.sprAnimPlay, st.sprSel].join()"),
                      "true,false,0");
    prv_close(con);
    DTR_PASS();
}

// Press and release a mouse button at a point
static void prv_click_with(dtr_console_t *con, uint8_t button, int pos_x, int pos_y)
{
    prv_move(con, pos_x, pos_y);
    prv_frames(con, 1);
    prv_button(con, button, true);
    prv_frames(con, 1);
    prv_button(con, button, false);
    prv_frames(con, 1);
}

// A tile of layer 0
static int prv_map_tile(dtr_console_t *con, int col, int row)
{
    char code[48];

    snprintf(code, sizeof(code), "map.get(%d, %d, st.mapLayer)", col, row);
    return SDL_atoi(prv_js(con, code));
}

// What the two buttons paint
#define BRUSHES "[0, 1].map((r) => JSON.stringify(mapTiles.brushOf(!!r))).join(' ')"

// Each mouse button paints a tile of its own; R starts empty, which erases
static void test_map_two_buttons(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            view[4];
    int            list[4];
    int            pos_x;
    int            pos_y;

    prv_map_tab(con);
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    view[0] += 4;
    view[1] += 4;

    // Left paints, right takes it away again, and each is a step of the history
    prv_strip_cell(con, "mapTiles", 5, &pos_x, &pos_y);
    prv_click(con, pos_x, pos_y);
    prv_click(con, view[0] + 8, view[1] + 8);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 1, 1), 6);
    prv_click_with(con, SDL_BUTTON_RIGHT, view[0] + 8, view[1] + 8);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 1, 1), 0);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 1, 1), 6);

    // A right press on the sheet chooses the tile of the right button, with Shift its stamp
    prv_strip_cell(con, "mapTiles", 7, &pos_x, &pos_y);
    prv_click_with(con, SDL_BUTTON_RIGHT, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, BRUSHES),
                      "{\"tile\":5,\"w\":1,\"h\":1} {\"tile\":7,\"w\":1,\"h\":1}");
    prv_click_with(con, SDL_BUTTON_RIGHT, view[0] + 16, view[1] + 8);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 2, 1), 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapRecent[0].tile"), "7");

    // X and SWAP swap them, and a press on R's tile empties it
    prv_tap(con, SDL_SCANCODE_X);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, BRUSHES),
                      "{\"tile\":7,\"w\":1,\"h\":1} {\"tile\":5,\"w\":1,\"h\":1}");
    prv_click_button(con, "mapTileR");
    prv_frames(con, 1);
    prv_click_button(con, "mapTileSwap");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, BRUSHES), "null {\"tile\":7,\"w\":1,\"h\":1}");
    prv_click(con, view[0] + 16, view[1] + 8);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 2, 1), 0);
    // The size and EDIT IN SPRITES are of a tile L does not have
    prv_click_button(con, "mapEditTile");
    prv_click_button(con, "mapStampW:plus");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, String(mapTiles.brushOf(false))].join()"),
                      "3,null");

    // The recent ones are chosen for the button that presses them
    prv_area(con, "mapRecent", list);
    prv_click(con, list[0] + 16 + 8, list[1] + 8);
    prv_click_with(con, SDL_BUTTON_RIGHT, list[0] + 16 + 8, list[1] + 8);
    DTR_ASSERT_EQ_STR(prv_js(con, BRUSHES),
                      "{\"tile\":5,\"w\":1,\"h\":1} {\"tile\":5,\"w\":1,\"h\":1}");

    // Alt+click picks up for its button: nothing from where there is no tile
    (void)prv_js(con, "map.set(4, 4, 31, 0); map.set(5, 4, 12, 0); map.set(5, 5, 40, 0); 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_click_with(con, SDL_BUTTON_RIGHT, view[0] + 32, view[1] + 32);
    prv_click(con, view[0] + 80, view[1] + 80);
    prv_key(con, SDL_SCANCODE_LALT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, BRUSHES), "null {\"tile\":30,\"w\":1,\"h\":1}");
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 4, 4), 31);

    // Alt+drag picks up a stamp, which need not lie together on the sheet. It leaves the map
    // as it is where it has no tile
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_drag(con, view[0] + 40, view[1] + 40, view[0] + 32, view[1] + 32);
    prv_key(con, SDL_SCANCODE_LALT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(mapTiles.brushOf(false).cells)"), "[31,12,0,40]");
    (void)prv_js(con, "map.set(10, 11, 3, 0); 0");
    prv_click(con, view[0] + 80, view[1] + 80);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 10, 10), 31);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 11, 10), 12);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 10, 11), 3);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 11, 11), 40);
    // Esc puts it away for the tile of the sheet
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapLeft"), "sheet");

    // One that does lie together is the block of the sheet
    (void)prv_js(con, "map.set(20, 20, 18, 0); map.set(21, 20, 19, 0); 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_drag(con, view[0] + 160, view[1] + 160, view[0] + 168, view[1] + 160);
    prv_key(con, SDL_SCANCODE_LALT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(mapTiles.brushOf(false))"),
                      "{\"tile\":17,\"w\":2,\"h\":1}");

    // A rectangle and a fill with the right button take its tile
    (void)prv_js(con, "st.mapRight = { tile: 2, w: 1, h: 1 }; 0");
    prv_tap(con, SDL_SCANCODE_R);
    prv_move(con, view[0] + 240, view[1] + 8);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    prv_move(con, view[0] + 256, view[1] + 24);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 30, 1), 3);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 32, 3), 3);
    (void)prv_js(con, "st.mapRight = null; 0");
    prv_tap(con, SDL_SCANCODE_F);
    prv_click_with(con, SDL_BUTTON_RIGHT, view[0] + 248, view[1] + 16);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 30, 1), 0);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 32, 3), 0);

    // A rectangle let go off the map is drawn then, with the tile of the button that drew it
    (void)prv_js(con, "map.set(33, 10, 9, 0); 0");
    prv_tap(con, SDL_SCANCODE_R);
    prv_frames(con, 1);
    prv_move(con, view[0] + 248, view[1] + 72);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    prv_move(con, view[0] + 272, view[1] + 88);
    prv_frames(con, 1);
    prv_move(con, list[0] + 100, list[1] + 8);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_map_tile(con, 33, 10), 0);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st.mapRectAnchor)"), "null");

    // Esc gives up what the press was doing, and the tile of the button stays
    (void)prv_js(con, "st.mapRight = { tile: 2, w: 1, h: 1 }; 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_move(con, view[0] + 8, view[1] + 200);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    prv_move(con, view[0] + 40, view[1] + 220);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 2);
    prv_key(con, SDL_SCANCODE_LALT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapRight.tile"), "2");

    // A stamp picked up may be larger than the sheet
    (void)prv_js(con, "mapTiles.setBrush(false, mapTiles.pickBrush(0, 0, 20, 12)); 0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapLeft.w, st.mapLeft.h].join()"), "20,12");

    // S selects, and the letters that moved the view do not any more
    prv_tap(con, SDL_SCANCODE_D);
    prv_tap(con, SDL_SCANCODE_S);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapTool, st.mapCamX, st.mapCamY].join()"), "4,0,0");
    prv_close(con);
    DTR_PASS();
}

#define OBJECTS                                                                                    \
    "map.layerObjects(1).map((o) => [o.name, o.type, o.x, o.y, o.w, o.h].join(':')).join(' ')"

// The object tool draws, moves, sizes and copies objects, and OBJECT has the fields of one
static void test_map_objects_pane(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            view[4];

    prv_map_tab(con);
    prv_frames(con, 2);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    prv_frames(con, 2);
    prv_area(con, "mapView", view);
    view[0] += 4;
    view[1] += 4;

    // A press on an empty place does nothing, and a drag draws an object of whole tiles
    prv_click(con, view[0] + 16, view[1] + 16);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "");
    prv_drag(con, view[0] + 40, view[1] + 32, view[0] + 16, view[1] + 16);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::16:16:32:24");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapObjSel"), "0");

    // Moved, then sized by its corner: one step of the history each
    prv_drag(con, view[0] + 20, view[1] + 20, view[0] + 30, view[1] + 25);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::26:21:32:24");
    prv_drag(con, view[0] + 53, view[1] + 40, view[0] + 61, view[1] + 48);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::26:21:40:32");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::26:21:32:24");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::16:16:32:24");

    // The fields: what is typed shows at once, and is one step back. The keys are the field's
    prv_click_button(con, "mapObjName");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "xbox");
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "xbox::16:16:32:24");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box::16:16:32:24");
    prv_click_button(con, "mapObjType");
    prv_type(con, "door");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    prv_click_button(con, "mapObjX:plus");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:17:16:32:24");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:32:24");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "obj_0::16:16:32:24");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:32:24");

    // Shift+click puts a copy of it, props and all, at the tile
    (void)prv_js(con,
                 "map.removeObject(1, 0); map.addObject(1, { name: 'box', type: 'door', "
                 "x: 16, y: 16, w: 32, h: 24, props: { key: 3 } }); st.mapObjSel = 0; 0");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_click(con, view[0] + 80, view[1] + 80);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:32:24 box:door:80:80:32:24");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapObjSel, map.layerObjects(1)[1].props.key].join()"),
                      "1,3");

    // DELETE, and the key, take the one chosen; undone, it is back with its props
    prv_click_button(con, "mapObjDelete");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:32:24");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[1].props.key"), "3");
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:32:24");

    // UNDO of the top bar while a number has the keys: the number is not written after it
    prv_click(con, view[0] + 20, view[1] + 20);
    prv_click_button(con, "mapObjW:plus");
    prv_frames(con, 1);
    prv_click_button(con, "mapObjX:value");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_END);
    prv_type(con, "0");
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:160:16:33:24");
    prv_click_button(con, "top:undo");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:33:24");
    // Esc puts back the number it had
    prv_click_button(con, "mapObjX:value");
    prv_frames(con, 1);
    prv_type(con, "5");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, OBJECTS), "box:door:16:16:33:24");

    // An object past what the pane can set is left where it is
    (void)prv_js(con, "map.setObject(1, 0, { x: 120000 }); st.mapDirty = false; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.layerObjects(1)[0].x, st.mapDirty].join()"),
                      "120000,false");
    (void)prv_js(con, "map.setObject(1, 0, { x: 16 }); 0");

    // A name is cut between two characters
    (void)prv_js(con, "mapObjects.editObject({ name: '\u00e9'.repeat(40) }); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].name === '\u00e9'.repeat(31)"), "true");

    // One whose drag ends off the map is drawn as it is let go
    prv_move(con, view[0] + 160, view[1] + 160);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, view[0] + 8, view[1] + 176);
    prv_frames(con, 1);
    prv_move(con, view[0] - 60, view[1] + 176);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.layerObjects(1).length, st.mapObjSel].join()"), "2,1");
    prv_click_button(con, "mapObjDelete");
    prv_frames(con, 1);

    // The right button does nothing here
    prv_click_with(con, SDL_BUTTON_RIGHT, view[0] + 20, view[1] + 20);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapObjSel"), "-1");
    prv_close(con);
    DTR_PASS();
}

#define PROPS "JSON.stringify(map.layerObjects(1)[st.mapObjSel].props)"

/*
 * The properties of an object, in OBJECT: a value typed, a name taken when its
 * field is left, the names and types the cart's other objects use, and undo
 */
static void test_map_object_properties(void)
{
    dtr_console_t *con   = prv_open_tiled(8, 8, 128, 64);
    const char    *drawn = "['mapObjProp:0:name', 'mapObjProp:1:value', 'mapObjTypes']"
                           ".map(n => n in areas).join()";
    const char    *clear = "for (const n of Object.keys(areas)) "
                           "if (n.startsWith('mapObj')) delete areas[n]; 0";
    int            pane[4];
    int            tile;
    int            at;

    prv_map_tab(con);
    prv_frames(con, 2);
    tile = SDL_atoi(prv_js(con, "mapShell().tilePane.h"));
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    prv_frames(con, 2);
    (void)prv_js(con,
                 "map.addObject(1, { name: 'a', type: 'door', x: 16, y: 16, w: 8, h: 8 }); "
                 "map.addObject(1, { name: 'b', type: 'door', x: 32, y: 16, w: 8, h: 8, "
                 "props: { to: 'cave', locked: false } }); "
                 "map.addObject(1, { name: 'c', type: 'moth', x: 48, y: 16, w: 8, h: 8, "
                 "props: { speed: 2, path: [1, 2] } }); "
                 "map.addObject(1, { name: 'd', type: 'moth', x: 64, y: 16, w: 8, h: 8, "
                 "props: { speed: 3 } }); st.mapObjSel = 0; 0");
    prv_frames(con, 2);

    // On a layer of objects the pane is taller than TILE, for the rows
    prv_area(con, "mapObjDelete", pane);
    DTR_ASSERT_EQ_STR(prv_js(con, "mapShell().tilePane.h > 190"), "true");
    DTR_ASSERT(SDL_atoi(prv_js(con, "mapShell().tilePane.h")) > tile);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{}");

    // + NEW offers the names the cart's objects use: those of its type
    // first, then the others, and a name of its own last
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "true");
    prv_click_button(con, "mapObjPropNew:menu:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"\"}");
    // Its value has the keys
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "mapObjProp:0:value");
    prv_type(con, "cave");
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\"}");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    // ... and starts as the others have it: false where they have true or false
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    prv_click_button(con, "mapObjPropNew:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":false}");
    // What is typed over it is true, not the text
    prv_type(con, "true");
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":true}");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    // The names of the other type come after, the one more of them have first
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    prv_click_button(con, "mapObjPropNew:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":true,\"speed\":0}");

    // A number is one while it is typed: the dot stays in the field
    prv_type(con, "1.");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].props.speed"), "1");
    prv_type(con, "5");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].props.speed"), "1.5");
    // Text that would be a number goes in double quotes
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "\"5\"");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(map.layerObjects(1)[0].props.speed)"), "\"5\"");
    // Esc puts back what it had when it took the keys
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(map.layerObjects(1)[0].props.speed)"), "0");

    // A name of its own: the last line makes one to type over
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    prv_click_button(con, "mapObjPropNew:menu:2");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[Object.keys(map.layerObjects(1)[0].props), uikit.focus()].join()"),
        "to,locked,speed,prop,mapObjProp:3:name");
    // Half a name is not the property's: a name another has is refused at Enter
    prv_type(con, "to");
    DTR_ASSERT_EQ_STR(prv_js(con, "Object.keys(map.layerObjects(1)[0].props).join()"),
                      "to,locked,speed,prop");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[Object.keys(map.layerObjects(1)[0].props), st.msg].join()"),
                      "to,locked,speed,prop,The object has a property named to");
    // ... and so is none
    prv_click_button(con, "mapObjProp:3:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[Object.keys(map.layerObjects(1)[0].props), st.msg].join()"),
                      "to,locked,speed,prop,A property needs a name");
    // A free one is taken when the field is left, in the property's place
    prv_click_button(con, "mapObjProp:3:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "hp");
    DTR_ASSERT_EQ_STR(prv_js(con, "Object.keys(map.layerObjects(1)[0].props).join()"),
                      "to,locked,speed,prop");
    prv_click_button(con, "mapObjProp:3:value");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "Object.keys(map.layerObjects(1)[0].props).join()"),
                      "to,locked,speed,hp");
    prv_type(con, "3");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "goes");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS),
                      "{\"goes\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");

    /*
     * A name is one step back. So is what was typed while the keys went from
     * field to field: the name hp and its 3, as the name and the type of the
     * object are
     */
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS),
                      "{\"to\":\"cave\",\"locked\":true,\"speed\":0,\"prop\":\"\"}");
    prv_ctrl(con, SDL_SCANCODE_Y);
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS),
                      "{\"goes\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapDirty"), "true");

    // The cross takes a property away, and undo brings it back where it was
    prv_click_button(con, "mapObjProp:1:delete");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"goes\":\"cave\",\"speed\":0,\"hp\":3}");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS),
                      "{\"goes\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");

    // A value typed and put back by Esc is no step: undo takes back the one before it
    prv_click_button(con, "mapObjProp:3:value");
    prv_type(con, "9");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].props.hp"), "39");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].props.hp"), "3");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"to\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS),
                      "{\"goes\":\"cave\",\"locked\":true,\"speed\":0,\"hp\":3}");

    // The list beside Type has the types of the other objects: the one picked is its type
    prv_click_button(con, "mapObjTypes");
    prv_frames(con, 2);
    prv_click_button(con, "mapObjTypes:menu:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].type"), "moth");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layerObjects(1)[0].type"), "door");

    // A value that is a list is shown and kept as it is: it has no field,
    // and stays when another of the object's is changed
    (void)prv_js(con, "st.mapObjSel = 2; 0");
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "true,false,true");
    DTR_ASSERT_EQ_STR(prv_js(con, "'mapObjProp:0:value' in areas"), "true");
    prv_click_button(con, "mapObjProp:0:value");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "7");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"speed\":7,\"path\":[1,2]}");
    prv_click_button(con, "mapObjProp:1:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "way");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"speed\":7,\"way\":[1,2]}");

    /*
     * A press of a button comes while the field still has the keys. A name
     * being typed is taken before the cross of another row does its work,
     * and both are one step back
     */
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "quick");
    prv_click_button(con, "mapObjProp:1:delete");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"quick\":7}");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"speed\":7,\"way\":[1,2]}");
    // The cross of its own row takes the property away, whatever was typed
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "way");
    prv_click_button(con, "mapObjProp:0:delete");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" PROPS ", st.msg.includes('named way')].join(' ')"),
                      "{\"way\":[1,2]} false");

    /*
     * UNDO in the top bar works while a name is typed. The name is taken and
     * then taken back: it is not left to name the property that the step
     * before brings back into the row
     */
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "quick");
    prv_click_button(con, "top:undo");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"way\":[1,2]}");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"quick\":[1,2]}");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"speed\":7,\"way\":[1,2]}");

    // A name being typed is taken when the tab is left, not when it is come back to
    (void)prv_js(con, "st.mapDirty = false; 0");
    prv_click_button(con, "mapObjProp:1:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "path");
    prv_click_button(con, "tab:0");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[JSON.stringify(map.layerObjects(1)[2].props), st.mapDirty].join(' ')"),
        "{\"speed\":7,\"path\":[1,2]} true");
    prv_map_tab(con);
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapObjSel, " PROPS "].join(' ')"),
                      "2 {\"speed\":7,\"path\":[1,2]}");

    // A number too large to hold is text: the field stays, and no null is saved
    prv_click_button(con, "mapObjProp:0:value");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "1e999");
    DTR_ASSERT_EQ_STR(prv_js(con, "[" PROPS ", uikit.focus()].join(' ')"),
                      "{\"speed\":\"1e999\",\"path\":[1,2]} mapObjProp:0:value");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"speed\":7,\"path\":[1,2]}");

    // A property can be named __proto__, and is kept when another goes
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "__proto__");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"__proto__\":7,\"path\":[1,2]}");
    prv_click_button(con, "mapObjProp:1:delete");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"__proto__\":7}");

    // The text typed for one property is not another's: when the row has
    // another property, as after the map was read again, it is dropped
    prv_click_button(con, "mapObjProp:0:name");
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "fast");
    (void)prv_js(con, "map.setObject(1, 2, { props: { other: 1, speed: 7 } }); 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"other\":1,\"speed\":7}");
    (void)prv_js(con, "uikit.setFocus(null); 0");
    prv_frames(con, 2);

    // An object with as many as the form adds gets no more from it
    (void)prv_js(con,
                 "map.setObject(1, 3, { props: Object.fromEntries("
                 "Array.from({ length: 32 }, (_, i) => ['p' + i, i])) }); st.mapObjSel = 3; 0");
    prv_frames(con, 2);
    // ... and its rows scroll: + NEW is under the last of them
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollTo('mapObjProps', 9999); 0"), "0");
    prv_frames(con, 2);
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[uikit.overlayOpen(), "
                             "Object.keys(map.layerObjects(1)[3].props).length].join()"),
                      "false,32");

    // An object alone in the cart has no list of types, and + NEW makes a name at once
    for (at = 0; at < 3; ++at) {
        (void)prv_js(con, "map.removeObject(1, 1); 0");
    }
    (void)prv_js(con, "map.setObject(1, 0, { props: {} }); st.mapObjSel = 0; 0");
    // What the cart's objects use is read again within half a second
    prv_frames(con, 32);
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, drawn), "false,false,false");
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), uikit.focus()].join()"),
                      "false,mapObjProp:0:name");
    DTR_ASSERT_EQ_STR(prv_js(con, PROPS), "{\"prop\":\"\"}");
    // A name being typed is taken before + NEW adds the next
    prv_type(con, "ax");
    prv_click_button(con, "mapObjPropNew");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" PROPS ", uikit.focus()].join(' ')"),
                      "{\"ax\":\"\",\"prop\":\"\"} mapObjProp:1:name");

    // Where the sheet cannot spare the room the pane is as tall as TILE, and
    // has no rows: the fields of the object are all there
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    (void)prv_js(con, "uikit.setFocus(null); st.panelOpen = true; st.panelH = 200; 0");
    prv_frames(con, 3);
    (void)prv_js(con, clear);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(SDL_atoi(prv_js(con, "mapShell().tilePane.h")), tile);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['mapObjName', 'mapObjDelete', 'mapObjPropNew', "
                             "'mapObjProp:0:name'].map(n => n in areas).join()"),
                      "true,true,false,false");

    prv_close(con);
    DTR_PASS();
}

/*
 * The middle of a note's column on a part of the SFX tab's board: the `loop`, the `numbers`, a
 * row of `rows`, or where the pitch or the volume `value` is on `pitches` or `volumes`
 */
static void prv_sfx_pos(dtr_console_t *con, const char *part, int note, int value, int pos[2])
{
    char        code[512];
    const char *text;

    snprintf(code,
             sizeof(code),
             "globalThis.sfxB = sfxLayout.sfxBoard(sfxLayout.sfxShell().board); "
             "globalThis.sfxR = sfxB.%s; globalThis.sfxAt = { pitches: sfxView.pitchAt, "
             "volumes: sfxView.volumeAt }.%s; globalThis.sfxY = sfxR.y + 4 + 12 * %d; "
             "if (sfxAt) for (sfxY = sfxR.y; sfxAt(sfxR, sfxY) !== %d; sfxY++); "
             "(sfxR.x + %d * sfxB.colW + 6) + ',' + sfxY",
             part,
             part,
             value,
             value,
             note);
    text   = prv_js(con, code);
    pos[0] = SDL_atoi(text);
    pos[1] = SDL_atoi(strchr(text, ',') + 1);
}

/** Drag a button over a part of the board, from one note and value to another */
static void prv_sfx_drag(dtr_console_t *con,
                         uint8_t        button,
                         const char    *part,
                         const int      from[2],
                         const int      to[2])
{
    int pos[2];

    prv_sfx_pos(con, part, from[0], from[1], pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, button, true);
    prv_frames(con, 1);
    prv_sfx_pos(con, part, to[0], to[1], pos);
    prv_move(con, pos[0], pos[1]);
    prv_frames(con, 1);
    prv_button(con, button, false);
    prv_frames(con, 2);
}

#define SFX_PITCHES                                                                                \
    "synth.get(st.sfxSel).notes.map((n) => n.pitch).join().replace(/(,0)+$/, '').replace(/^0$/, "  \
    "'')"
#define SFX_LOOP   "[synth.get(st.sfxSel).loopStart, synth.get(st.sfxSel).loopEnd].join()"
#define SFX_SELECT "[st.sfxSelStart, st.sfxSelEnd, st.sfxNote, st.sfxField].join()"

// The notes of a sound are drawn, with the brush, and cleared with the right button
static void test_sfx_board(void)
{
    dtr_console_t *con  = prv_open_tiled(8, 8, 128, 64);
    const char    *note = "Object.values(synth.get(0).notes[4]).join()";
    int            pos[2];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);

    // BRUSH says what a press draws: its wave, its volume, its effect
    prv_click_button(con, "sfxWave:3");
    prv_click_button(con, "sfxVolume:6");
    prv_click_button(con, "sfxEffect:2");
    prv_frames(con, 1);
    prv_sfx_pos(con, "pitches", 4, 60, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "60,3,6,2");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxDirty, st.sfxNote].join()"), "true,4");

    // A drag leaves no note out, however fast it goes, and is one step back
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "pitches", (int[]){4, 60}, (int[]){8, 64});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "0,0,0,0,60,61,62,63,64");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "0,0,0,0,60");
    prv_ctrl(con, SDL_SCANCODE_Y);

    // A line goes from where the press was to where it ends: what it passed over is as it was
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_sfx_pos(con, "pitches", 0, 40, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_sfx_pos(con, "pitches", 6, 70, pos);
    prv_move(con, pos[0], pos[1]);
    prv_frames(con, 1);
    prv_sfx_pos(con, "pitches", 2, 50, pos);
    prv_move(con, pos[0], pos[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "40,45,50,0,60,61,62,63,64");

    // Esc gives up the press that goes on, with what it drew
    prv_sfx_pos(con, "pitches", 12, 60, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes[12].pitch"), "60");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes[12].pitch"), "0");

    // The volumes: of the notes there are
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "volumes", (int[]){2, 3}, (int[]){4, 3});
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes.slice(0, 6).map((n) => n.volume).join()"),
                      "6,6,3,0,3,6");

    // Alt+click picks a note up into the brush
    (void)prv_js(con, "st.sfxWave = 0; st.sfxVol = 1; st.sfxFx = 0; 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_sfx_pos(con, "pitches", 4, 30, pos);
    prv_click(con, pos[0], pos[1]);
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxWave, st.sfxVol, st.sfxFx, st.sfxOct].join()"),
                      "3,3,2,2");
    DTR_ASSERT_EQ_STR(prv_js(con, note), "60,3,3,2");

    // The right button clears, and so does the left with the eraser
    prv_sfx_drag(con, SDL_BUTTON_RIGHT, "pitches", (int[]){5, 60}, (int[]){7, 60});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "40,45,50,0,60,0,0,0,64");
    prv_click_button(con, "sfxTools:erase");
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "pitches", (int[]){7, 30}, (int[]){9, 30});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "40,45,50,0,60");
    // The line tool needs no key
    prv_click_button(con, "sfxTools:line");
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "pitches", (int[]){10, 50}, (int[]){12, 54});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "40,45,50,0,60,0,0,0,0,0,50,52,54");

    // A drag over the notes' values selects them; BRUSH then shows them and changes them
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "rows", (int[]){10, 3}, (int[]){12, 3});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_SELECT), "10,12,12,3");
    prv_click_button(con, "sfxVolume:2");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes.slice(9, 13).map((n) => n.volume).join()"),
                      "0,2,2,2");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxVol"), "3");
    // A press alone selects none
    prv_sfx_pos(con, "rows", 4, 0, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_SELECT), "-1,-1,4,0");

    // The loop is a drag along its row; then its ends are dragged. A press alone makes none
    prv_sfx_pos(con, "loop", 3, 0, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "0,0");
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "loop", (int[]){4, 0}, (int[]){12, 0});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "4,12");
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "loop", (int[]){12, 0}, (int[]){31, 0});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "4,31");
    prv_sfx_drag(con, SDL_BUTTON_LEFT, "loop", (int[]){4, 0}, (int[]){2, 0});
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "2,31");
    // ... its numbers in SOUND, and OFF and ON, which puts it round the sound
    prv_click_button(con, "sfxLoopTo:minus");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "2,30");
    prv_click_button(con, "sfxLoop:1");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "0,0");
    prv_click_button(con, "sfxLoop:0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "0,12");

    // A name being typed ends with a press on the board, which draws nothing
    prv_click_button(con, "sfxName");
    prv_frames(con, 1);
    prv_type(con, "pip");
    prv_sfx_pos(con, "pitches", 20, 60, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.sfxNames[0], synth.get(0).notes[20].pitch].join()"),
                      "pip,0");
    prv_close(con);
    DTR_PASS();
}

// The keys of the SFX tab: the piano, the cursor, the values and the loop
static void test_sfx_keys(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);

    // Letters write on every row, in the octave of KEYS, and go on
    (void)prv_js(con, "st.sfxField = 4; 0");
    prv_tap(con, SDL_SCANCODE_Z);
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_tap(con, SDL_SCANCODE_S);
    prv_click_button(con, "sfxOctave:minus");
    prv_frames(con, 1);
    prv_click_button(con, "sfxKey:M");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "49,62,60");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxNote, synth.get(0).notes[0].volume].join()"), "3,5");

    // A note written over one keeps its wave, its volume and its effect
    (void)prv_js(con, "st.sfxWave = 4; st.sfxField = 0; 0");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_X);
    DTR_ASSERT_EQ_STR(prv_js(con, "Object.values(synth.get(0).notes[0]).join()"), "51,0,5,0");

    // Enter puts a rest in, Backspace takes a note out, Delete clears it
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "51,0,62,60");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxNote"), "2");
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "51,62,60");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "51,0,60");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "51,62,60");

    // Shift with the arrows selects, and what a key does is done to all of them
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_SELECT), "0,2,2,0");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "52,63,61");
    prv_tap(con, SDL_SCANCODE_0);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[synth.get(0).notes.slice(0, 4).map((n) => n.volume), st.sfxVol].join()"),
        "0,0,0,0,5");
    prv_tap(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[synth.get(0).notes.slice(0, 4).map((n) => n.waveform), st.sfxWave].join()"),
        "1,1,1,0,4");
    // Copied, and pasted at the cursor
    prv_ctrl(con, SDL_SCANCODE_C);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_SELECT), "-1,-1,2,0");
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_ctrl(con, SDL_SCANCODE_V);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes.slice(29).map((n) => n.pitch).join()"),
                      "0,52,63");

    // A digit is the volume at the cursor and of the brush, or the value of the cursor's row
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_7);
    DTR_ASSERT_EQ_STR(prv_js(con, "[synth.get(0).notes[0].volume, st.sfxVol].join()"), "7,7");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_0);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes[0].pitch"), "28");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_6);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(0).notes[0].waveform"), "6");

    // The loop starts here, ends here with that note in it, and the same again takes it away
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_ctrl(con, SDL_SCANCODE_L);
    DTR_ASSERT(strncmp(prv_js(con, SFX_LOOP), "1,", 2) == 0);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_L);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "1,3");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_L);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_LOOP), "0,0");

    // Space plays it, and Shift+Space from the cursor on
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "true");
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "false");
    (void)prv_js(con, "synth.set(0, synth.get(0).notes, 32, 0, 0); st.sfxNote = 9; 0");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, synth.noteIdx(0) >= 9].join()"), "true,true");
    // Another sound chosen: it stops
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSel, st.sfxPlaying].join()"), "1,false");
    prv_close(con);
    DTR_PASS();
}

// One history for all the sounds; a sound is copied, cleared, and heard in the music
static void test_sfx_sounds(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            link[4];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_Z);
    prv_click_row(con, "sfxList", 2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "2");
    prv_tap(con, SDL_SCANCODE_X);

    // Undo goes back to the sound each change was made to
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSel, sfxData.hasNotes(2)].join()"), "2,false");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSel, sfxData.hasNotes(0), st.msg].join()"),
                      "0,false,Undo in sound 000");
    prv_ctrl(con, SDL_SCANCODE_Y);
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.sfxSel, synth.get(0).notes[0].pitch, "
                             "synth.get(2).notes[1].pitch].join()"),
                      "2,49,51");

    // A copy goes to the next sound that is empty, which is chosen. One with a name is not
    (void)prv_js(con, "sfxData.sfxNames[2] = 'two'; sfxData.sfxNames[3] = 'kept'; 0");
    prv_ctrl(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "[st.sfxSel, synth.get(4).notes[1].pitch, "
                             "sfxData.sfxNames[4]].join()"),
                      "4,51,");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.hasNotes(4)"), "false");

    // Clear... in SOUND's menu asks first. Undone, the sound is back with its name
    prv_click_row(con, "sfxList", 2);
    prv_frames(con, 2);
    prv_click_button(con, "sfxSound:more");
    prv_frames(con, 2);
    prv_click_button(con, "sfxSound:more:menu:3");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.tabAskOpen()"), "true");
    prv_click_button(con, "tabSure:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.hasNotes(2)"), "true");
    prv_click_button(con, "sfxSound:more");
    prv_frames(con, 2);
    prv_click_button(con, "sfxSound:more:menu:3");
    prv_frames(con, 2);
    prv_click_button(con, "tabSure:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.hasNotes(2), sfxData.sfxNames[2]].join()"), "false,");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.hasNotes(2), sfxData.sfxNames[2]].join()"), "true,two");

    // The music patterns that use the sound: heard in the first, and shown on their tab
    DTR_ASSERT_EQ_STR(prv_js(con, "String(areas.sfxUsedBy)"), "undefined");
    (void)prv_js(con, "st.musPatterns[5].ch[1] = 2; st.musPatterns[7].ch[0] = 2; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sfxInPattern");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.current()"), "5");
    prv_click_button(con, "sfxPlay");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.current()"), "-1");
    prv_area(con, "sfxUsedBy", link);
    prv_click(con, link[0] + 4, link[1] + 4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel].join()"), "5,5");
    prv_close(con);
    DTR_PASS();
}

#define SFX_ENV                                                                                    \
    "((s) => [s.envAttack, s.envDecay, s.envSustain, s.envRelease]"                                \
    ".map((v) => Math.round(v / 2.55)).join())(synth.get(0))"

/** Drag on the envelope's line, between places in percent of it: from its left, and from its floor.
 */
static void prv_env_drag(dtr_console_t *con, const int from[2], const int to[2])
{
    int box[4];

    // The line is 3 pixels inside its box
    prv_area(con, "sfxEnv", box);
    prv_drag(con,
             box[0] + 3 + (box[2] - 7) * from[0] / 100,
             box[1] + box[3] - 4 - (box[3] - 7) * from[1] / 100,
             box[0] + 3 + (box[2] - 7) * to[0] / 100,
             box[1] + box[3] - 4 - (box[3] - 7) * to[1] / 100);
    prv_frames(con, 2);
}

/** A place on the board of the pop-up that draws a wave: a step, and its height in percent */
static void prv_wave_pos(dtr_console_t *con, int step, int percent, int pos[2])
{
    int box[4];

    prv_area(con, "waveEdit:board", box);
    pos[0] = box[0] + step * 4 + 1;
    pos[1] = box[1] + (box[3] - 1) / 2 - (box[3] - 1) / 2 * percent / 100;
}

/** Draw on that board, from one step and height to another */
static void prv_wave_drag(dtr_console_t *con, const int from[2], const int to[2])
{
    int start[2];
    int end[2];

    prv_wave_pos(con, from[0], from[1], start);
    prv_wave_pos(con, to[0], to[1], end);
    prv_drag(con, start[0], start[1], end[0], end[1]);
    prv_frames(con, 2);
}

/** Press a button and let what it opens or does be drawn */
static void prv_press(dtr_console_t *con, const char *name)
{
    prv_click_button(con, name);
    prv_frames(con, 2);
}

#define WAVE_OPEN "String(shownWave() && shownWave().number)"
// The wave at 0, 16, 32 and 48 of its 64 steps
#define WAVE_AT(wave)   "[0, 16, 32, 48].map((at) => synth.getWave(" #wave ")[at]).join()"
#define WAVE_KEPT(wave) "[0, 16, 32, 48].map((at) => sfxData.getWave(" #wave ").steps[at]).join()"

// A wave of the cart's own: drawn in its pop-up, heard as it is drawn, kept or not
static void test_sfx_draw_wave(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            pos[2];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);

    // A press on an empty one opens it, and leaves the brush alone
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "null");
    prv_press(con, "sfxWave:9");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "9");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxWave"), "0");

    // A drag leaves no step out: from the top left to the bottom right
    prv_wave_drag(con, (int[]){0, 100}, (int[]){63, -100});
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "((w) => [w[0], w[63], w.every((v, at) => at === 0 || v < w[at - 1]), "
                             "Math.abs(w[32]) < 5].join())(synth.getWave(9))"),
                      "127,-127,true,true");
    // The tab has it only once it is kept
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_KEPT(9)), "0,0,0,0");
    // A drag out of the board goes on at its edge
    prv_wave_pos(con, 8, 0, pos);
    prv_drag(con, pos[0], pos[1], pos[0], pos[1] - 100);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.getWave(9)[8]"), "127");
    prv_wave_pos(con, 60, 0, pos);
    prv_drag(con, pos[0], pos[1], pos[0] + 60, pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownWave().steps.length, synth.getWave(9)[63]].join()"),
                      "64,0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.getWave(9)[63]"), "-127");
    // Each is one step back
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT(strcmp(prv_js(con, "synth.getWave(9)[8]"), "127") != 0);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.getWave(9)[0]"), "127");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.getWave(9).some((v) => v !== 0)"), "false");
    // With no more to take back, what was done on the tab stays
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "9");

    // From a shape, made smooth, cleared
    prv_press(con, "waveEdit:shape:3");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "64,64,-63,-63");
    prv_press(con, "waveEdit:change:0");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "32,64,-31,-63");
    prv_press(con, "waveEdit:change:1");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "0,0,0,0");
    // What changes nothing is no step back
    prv_press(con, "waveEdit:change:1");
    prv_wave_pos(con, 8, 0, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "32,64,-31,-63");

    // Cancel and Esc put back what was there
    prv_press(con, "waveEdit:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "0,0,0,0");
    prv_press(con, "sfxWave:9");
    prv_press(con, "waveEdit:shape:3");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "0,0,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxDirty, st.sfxUndoStack.length].join()"), "false,0");

    // Named, and kept with Enter: the keys of the pop-up are the name's while it is typed
    (void)prv_js(con,
                 "globalThis.heard = []; globalThis.playWas = synth.playNote; "
                 "synth.playNote = (...args) => { heard.push(args[1]); }; 0");
    prv_press(con, "sfxWave:9");
    prv_press(con, "waveEdit:shape:3");
    prv_press(con, "waveEdit:name");
    prv_type(con, "my");
    prv_key(con, SDL_SCANCODE_SPACE, true);
    prv_text(con, " ");
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_SPACE, false);
    prv_type(con, "hum");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownWave().name + heard.length"), "my hum0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_KEPT(9)), "64,64,-63,-63");
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.getWave(9).name, st.sfxDirty].join()"), "my hum,true");

    // One step back on the tab, and forth
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9) " + sfxData.getWave(9).name"), "0,0,0,0");
    prv_ctrl(con, SDL_SCANCODE_Y);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9) " + sfxData.getWave(9).name"), "64,64,-63,-63my hum");
    // OK with nothing changed is no step
    prv_press(con, "sfxWave:9:pen");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "9");
    prv_press(con, "waveEdit:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxUndoStack.length"), "1");

    // Space plays it, and the pop-up stays
    prv_press(con, "sfxWave:9:pen");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_press(con, "waveEdit:play");
    DTR_ASSERT_EQ_STR(prv_js(con, "heard.join()"), "9,9");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "9");
    (void)prv_js(con, "synth.playNote = playWas; 0");
    // Enter held closes it, and does nothing to the notes behind it
    prv_key(con, SDL_SCANCODE_RETURN, true);
    for (int32_t idx = 0; idx < 12; ++idx) {
        prv_frames(con, 1);
        SDL_Delay(60); // keys repeat by the clock
    }
    prv_key(con, SDL_SCANCODE_RETURN, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownWave(), st.sfxNote, st.sfxUndoStack.length].join()"),
                      ",0,1");

    prv_close(con);
    DTR_PASS();
}

#define WAVE_SHOWN "[0, 16, 32, 48].map((at) => shownWave().steps[at]).join()"

// The sounds are loaded again while a wave is drawn
static void test_sfx_wave_reloaded(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    (void)prv_js(con,
                 "globalThis.flat = (high) => ({ steps: new Array(64).fill(high), name: 'n' + high "
                 "}); globalThis.other = (high) => { fileio.writeText(files.sfx, "
                 "JSON.stringify([{ w: 9, v: flat(high).steps, nm: 'n' + high }])); "
                 "sfxData.loadSfxFromDisk(true); }; other(5); 0");
    prv_frames(con, 1);

    // Nothing was drawn: the wave that came is shown, and OK leaves it
    prv_press(con, "sfxWave:9:pen");
    (void)prv_js(con, "other(7); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_SHOWN " + shownWave().name"), "7,7,7,7n7");
    prv_press(con, "waveEdit:go");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_KEPT(9)), "7,7,7,7");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxDirty, st.sfxUndoStack.length].join()"), "false,0");

    // Something was: it stays, and is heard, and Cancel gives the one that came
    prv_press(con, "sfxWave:9:pen");
    prv_press(con, "waveEdit:shape:3");
    (void)prv_js(con, "other(9); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_SHOWN), "64,64,-63,-63");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "64,64,-63,-63");
    prv_press(con, "waveEdit:cancel");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(9)), "9,9,9,9");

    // The brush leaves a wave that is empty after it
    prv_press(con, "sfxWave:9");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxWave"), "9");
    (void)prv_js(con, "other(0); 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxWave"), "0");

    prv_close(con);
    DTR_PASS();
}

// The waves of the cart's own as the brush, on the notes, and in the file
static void test_sfx_own_waves(void)
{
    dtr_console_t *con  = prv_open_tiled(8, 8, 128, 64);
    const char    *note = "synth.get(0).notes[0].waveform";
    int            pos[2];
    int            box[4];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    (void)prv_js(con,
                 "globalThis.ramp = Array.from({ length: 64 }, (_, at) => at * 2); "
                 "for (const at of [8, 11]) sfxData.changeWave(at, { steps: ramp, name: '' }); 0");
    prv_frames(con, 1);

    // One that has something in it is chosen for the brush, as the engine's are
    prv_press(con, "sfxWave:11");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxWave, shownWave()].join()"), "11,");
    prv_sfx_pos(con, "pitches", 0, 60, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "11");
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.soundsWith(11).join()"), "0");
    // A rest has a wave too, which does not count
    (void)prv_js(con,
                 "{ const s = synth.get(0); s.notes[9].waveform = 8; synth.set(0, s.notes, 8); } "
                 "0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[synth.get(0).notes[9].waveform, sfxData.soundsWith(8)].join()"),
                      "8,");
    // The steps back go over sounds and waves, in the order they were made
    (void)prv_js(con, "sfxData.changeWave(11, { steps: ramp, name: 'mid' }); 0");
    prv_sfx_pos(con, "pitches", 1, 60, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES " + sfxData.getWave(11).name"), "60mid");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES " + sfxData.getWave(11).name"), "60");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "");
    prv_ctrl(con, SDL_SCANCODE_Y);
    prv_ctrl(con, SDL_SCANCODE_Y);
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES " + sfxData.getWave(11).name"), "60,60mid");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    // A double click opens it
    prv_area(con, "sfxWave:11", box);
    prv_move(con, box[0] + 30, box[1] + box[3] / 2);
    prv_press_nth(con, 1);
    prv_press_nth(con, 2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_OPEN), "11");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);

    // W goes through those that are drawn, and from the last to the first
    (void)prv_js(con, "st.sfxField = 2; st.sfxNote = 0; st.sfxWave = 7; 0");
    (void)prv_js(con,
                 "{ const s = synth.get(0); s.notes[0].waveform = 7; synth.set(0, s.notes, 8); } "
                 "0");
    prv_tap(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "8");
    prv_tap(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "11");
    prv_tap(con, SDL_SCANCODE_W);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "0");
    // So do the digits: 9 is empty
    prv_tap(con, SDL_SCANCODE_8);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "8");
    prv_tap(con, SDL_SCANCODE_9);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "8");
    // And Shift with the arrows, which stop at the ends
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "11");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "11");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_DOWN);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, note), "7");
    (void)prv_js(con,
                 "{ const s = synth.get(0); s.notes[0].waveform = 11; synth.set(0, s.notes, 8); } "
                 "0");

    // The file has the waves with something in them, beside the sounds
    (void)prv_js(con, "sfxData.changeWave(11, { steps: ramp, name: 'ramp' }); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.saveSfxToDisk()"), "true");
    (void)prv_js(con, "globalThis.saved = fileio.readText(files.sfx); 0");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "JSON.parse(saved).filter((e) => 'w' in e).map((e) => e.w + (e.nm ?? '')).join()"),
        "8,11ramp");
    (void)prv_js(con,
                 "sfxData.changeWave(11, { steps: ramp.map(() => 0), name: '' }); "
                 "sfxData.changeWave(12, { steps: ramp, name: 'gone' }); "
                 "sfxData.loadSfxFromDisk(true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(11) " + sfxData.getWave(11).name"), "0,32,64,96ramp");
    DTR_ASSERT_EQ_STR(prv_js(con, WAVE_AT(12) " + sfxData.getWave(12).name"), "0,0,0,0");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "sfxData.saveSfxToDisk() && fileio.readText(files.sfx) === saved"), "true");

    prv_close(con);
    DTR_PASS();
}

// The envelope in SOUND: put on and off, its numbers and its handles, saved and read back
static void test_sfx_envelope(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            box[4];
    int            attack;
    int            decay;
    int            sustain;
    int            release;

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(areas.sfxEnv)"), "undefined");
    prv_click_button(con, "sfxEnvOn:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,60,20");

    // A number, and then back and forth: each is a step of its own
    prv_click_button(con, "sfxEnv:envDecay:plus");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,26,60,20");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,60,20");

    // The first handle is the attack alone
    prv_env_drag(con, (int[]){10, 100}, (int[]){40, 50});
    DTR_ASSERT(sscanf(prv_js(con, SFX_ENV), "%d,%d,%d,%d", &attack, &decay, &sustain, &release) ==
               4);
    DTR_ASSERT(attack >= 39 && attack <= 41);
    DTR_ASSERT(decay == 25 && sustain == 60 && release == 20);
    // A drag is one step back
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,60,20");
    // The second is the decay and the sustain, the third the release and the sustain
    prv_env_drag(con, (int[]){35, 60}, (int[]){50, 30});
    DTR_ASSERT(sscanf(prv_js(con, SFX_ENV), "%d,%d,%d,%d", &attack, &decay, &sustain, &release) ==
               4);
    DTR_ASSERT(attack == 10 && release == 20);
    DTR_ASSERT(decay >= 39 && decay <= 41 && sustain >= 28 && sustain <= 32);
    prv_env_drag(con, (int[]){80, sustain}, (int[]){70, 80});
    DTR_ASSERT(sscanf(prv_js(con, SFX_ENV), "%d,%d,%d,%d", &attack, &decay, &sustain, &release) ==
               4);
    DTR_ASSERT(attack == 10 && decay >= 39 && decay <= 41);
    DTR_ASSERT(sustain >= 78 && sustain <= 82 && release >= 29 && release <= 31);

    // Three handles in one place: each side takes the one that can come to it
    (void)prv_js(con, "synth.set(0, synth.get(0).notes, 16, 0, 0, 0, 0, 255, 255); 0");
    prv_frames(con, 1);
    prv_env_drag(con, (int[]){1, 95}, (int[]){60, 100});
    DTR_ASSERT(sscanf(prv_js(con, SFX_ENV), "%d,%d,%d,%d", &attack, &decay, &sustain, &release) ==
               4);
    DTR_ASSERT(attack == 0 && decay == 0 && sustain == 100 && release >= 39 && release <= 41);

    // Off and on again gives it back, and the file has it
    (void)prv_js(con, "synth.set(0, synth.get(0).notes, 16, 0, 0, 26, 64, 153, 51); 0");
    prv_frames(con, 1);
    prv_click_button(con, "sfxEnv:envSustain:minus");
    prv_frames(con, 2);
    prv_click_button(con, "sfxEnvOn:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "0,0,0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.saveSfxToDisk()"), "true");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"env\"") == NULL);
    prv_click_button(con, "sfxEnvOn:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,59,20");
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.saveSfxToDisk()"), "true");
    DTR_ASSERT(strstr(prv_json_file("sfx.json"), "\"env\":[26,64,150,51]") != NULL);
    (void)prv_js(con, "synth.set(0, [], 8); sfxData.loadSfxFromDisk(true); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,59,20");

    // A number typed counts when the press that ends it is on another number: both do their part,
    // and each number is a step of its own
    prv_click_button(con, "sfxEnv:envAttack:value");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "30");
    prv_click_button(con, "sfxEnv:envDecay:plus");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "30,26,59,20");
    prv_click_button(con, "sfxEnv:envRelease:value");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "15");
    prv_click_button(con, "sfxEnv:envSustain:value");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "70");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "30,26,70,15");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "30,26,59,15");
    // ... and when it is on OFF, which stays off
    prv_click_button(con, "sfxEnv:envAttack:value");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_END);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "5");
    prv_click_button(con, "sfxEnvOn:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "0,0,0,0");
    prv_click_button(con, "sfxEnvOn:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "35,26,59,15");

    // While a handle is dragged the keys wait, and Esc gives the drag up
    prv_area(con, "sfxEnv", box);
    prv_move(con, box[0] + 3 + (box[2] - 7) * 35 / 100, box[1] + 3);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, box[0] + 20, box[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT(strcmp(prv_js(con, SFX_ENV), "35,26,59,15") != 0);
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "0");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_move(con, box[0] + 60, box[1] + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "35,26,59,15");
    // Another sound chosen under it, as the game or a reload may do: that one is left alone
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    (void)prv_js(con, "synth.set(1, synth.get(0).notes, 16, 0, 0, 26, 64, 153, 51); 0");
    prv_move(con, box[0] + 3 + (box[2] - 7) * 35 / 100, box[1] + 3);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 2);
    (void)prv_js(con, "st.sfxSel = 1; 0");
    prv_move(con, box[0] + 60, box[1] + 3);
    prv_frames(con, 2);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "synth.get(1).envAttack"), "26");

    // A sound put off and then replaced: ON gives a new envelope, not that of the old sound
    prv_click_button(con, "sfxEnvOn:1");
    prv_frames(con, 2);
    (void)prv_js(con,
                 "sfxData.loadSfxFromDisk(true); st.sfxSel = 0; sfxData.switchEnv(false); "
                 "sfxData.replaceSfx(0, sfxData.getSfx(0), ''); 0");
    prv_frames(con, 2);
    prv_click_button(con, "sfxEnvOn:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_ENV), "10,25,60,20");

    // A panel pulled up leaves it no room, and the rest of SOUND stays
    (void)prv_js(con, "delete areas.sfxEnv; st.panelOpen = true; st.panelH = 150; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(areas.sfxEnv)"), "undefined");
    (void)prv_js(con, "st.panelOpen = false; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "typeof areas.sfxEnv"), "object");
    prv_close(con);
    DTR_PASS();
}

// What is one step back, when one change comes right after another
static void test_sfx_steps(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            pos[2];

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);

    // A name typed, and the speed pressed with no Enter between them
    prv_tap(con, SDL_SCANCODE_F2);
    prv_type(con, "pip");
    prv_click_button(con, "sfxSpeed:plus");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.sfxNames[0], synth.get(0).speed].join()"), "pip,17");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sfxData.sfxNames[0], synth.get(0).speed].join()"), "pip,16");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "sfxData.sfxNames[0]"), "");

    // The left button goes down in the frame the right one comes up. The line it draws leaves
    // what the right cleared
    (void)prv_js(con,
                 "{ const d = synth.get(0); for (const i of [4, 10]) d.notes[i] = { pitch: 60, "
                 "waveform: 0, volume: 5, effect: 0 }; synth.set(0, d.notes, 16, 0, 0); } "
                 "st.sfxTool = 1; 0");
    prv_sfx_pos(con, "pitches", 4, 60, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, SFX_PITCHES), "0,0,0,0,0,0,0,0,0,0,60");
    prv_sfx_pos(con, "pitches", 6, 50, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 3);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[4, 5, 6, 10].map((i) => synth.get(0).notes[i].pitch).join()"),
                      "0,0,50,60");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[4, 5, 6, 10].map((i) => synth.get(0).notes[i].pitch).join()"),
                      "0,0,0,60");

    // All selected, the cursor is at the end: the selection goes on from there
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSelStart, st.sfxSelEnd].join()"), "0,30");
    prv_close(con);
    DTR_PASS();
}

// Run frames until some code says "true". Sound fades out in real time, whatever a frame takes
static bool prv_until(dtr_console_t *con, const char *code)
{
    for (int32_t i = 0; i < 2000; ++i) {
        if (strcmp(prv_js(con, code), "true") == 0) {
            return true;
        }
        SDL_Delay(1);
        prv_frames(con, 1);
    }
    return false;
}

// When a sound that plays stops, and when "keep playing" starts it again
static void test_sfx_keep_playing(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_X);
    (void)prv_js(con,
                 "for (const i of [0, 1]) synth.set(i, synth.get(i).notes, 64, 0, 0); "
                 "st.musPatterns[0].ch[1] = 1; st.musSel = 0; 0");
    prv_click_button(con, "sfxTools:repeat");
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxRepeat, st.sfxPlaying].join()"), "true,true");
    // It ended, and starts again
    (void)prv_js(con,
                 "globalThis.sfxPlays = 0; globalThis.sfxPlay0 = dev.playSfx; "
                 "dev.playSfx = (...args) => { sfxPlays++; return sfxPlay0(...args); }; "
                 "synth.stop(0); 0");
    DTR_ASSERT(prv_until(con, "sfxPlays === 1"));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, synth.playing(0)].join()"), "true,true");

    // Not on another tab, nor on coming back
    prv_ctrl(con, SDL_SCANCODE_6);
    (void)prv_js(con, "synth.stop(0); 0");
    DTR_ASSERT(prv_until(con, "!synth.playing(0)"));
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, sfxPlays].join()"), "false,1");

    // Music takes its place, and is left alone
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, mus.current()].join()"), "false,0");
    prv_ctrl(con, SDL_SCANCODE_5);
    DTR_ASSERT(prv_until(con, "!synth.playing(0)"));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, mus.current()].join()"), "false,0");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, mus.current()].join()"), "false,-1");

    // Undo goes to another sound: the one that played stops
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "true");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSel, st.sfxPlaying].join()"), "0,false");
    prv_close(con);
    DTR_PASS();
}

// What has no room goes when the panel is dragged up over the SFX tab, and the rest still works
static void test_sfx_small(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    prv_ctrl(con, SDL_SCANCODE_5);
    (void)prv_js(con, "st.panelOpen = true; st.panelH = 9999; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['keysPane', 'soundPane'].map((id) => "
                             "sfxLayout.sfxShell()[id].h).join()"),
                      "0,0");
    prv_tap(con, SDL_SCANCODE_Z);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[synth.get(0).notes[0].pitch, uikit.focus()].join()"), "49,");
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "No room for SOUND") != NULL);
    (void)prv_js(con, "st.panelH = 112; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "['keysPane', 'soundPane'].every((id) => "
                             "sfxLayout.sfxShell()[id].h > 0)"),
                      "true");
    prv_close(con);
    DTR_PASS();
}

/** The middle of a pattern's cell in SONG; channel -1 is the pattern's number */
static void prv_mus_cell(dtr_console_t *con, int pattern, int channel, int pos[2])
{
    char        code[512];
    const char *text;

    snprintf(code,
             sizeof(code),
             "globalThis.mg = musLayout.songGrid(musLayout.musShell().songPane); "
             "globalThis.mr = musSong.songRows(st.musPatterns).findIndex((row) => "
             "row.at === %d && !row.run); "
             "(%d < 0 ? mg.list.x + 6 : mg.cells.x + %d * 24 + 12) + ',' + "
             "(mg.list.y + mr * 12 + 6 - uikit.scrollPos('musSong'))",
             pattern,
             channel,
             channel);
    text   = prv_js(con, code);
    pos[0] = SDL_atoi(text);
    pos[1] = SDL_atoi(strchr(text, ',') + 1);
}

/** The middle of a channel's lane */
static void prv_mus_lane(dtr_console_t *con, int channel, int pos[2])
{
    char        code[256];
    const char *text;

    snprintf(code,
             sizeof(code),
             "globalThis.ml = musLayout.musBoard(musLayout.musShell().board).lanes[%d]; "
             "(ml.x + (ml.w >> 1)) + ',' + (ml.y + (ml.h >> 1))",
             channel);
    text   = prv_js(con, code);
    pos[0] = SDL_atoi(text);
    pos[1] = SDL_atoi(strchr(text, ',') + 1);
}

#define MUS_COLUMN "st.musPatterns.slice(0, 6).map((pattern) => pattern.ch[2]).join()"
#define MUS_CELL   "[st.musSel, st.musCol].join()"

// The sound chosen goes into the cells of SONG and into the lanes
static void test_music_cells(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            pos[2];

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_click_row(con, "musSoundList", 7);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "7");
    prv_mus_cell(con, 1, 2, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "-1,7,-1,-1,-1,-1");
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_CELL), "1,2");

    // A drag fills those it passes, however fast and over a heading too, in the one column
    prv_mus_cell(con, 0, 2, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_mus_cell(con, 4, 0, pos);
    prv_move(con, pos[0], pos[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "7,7,7,7,7,-1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[4].ch.join()"), "-1,-1,7,-1");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "-1,7,-1,-1,-1,-1");
    prv_ctrl(con, SDL_SCANCODE_Y);

    // The right button clears, and Esc gives the drag up
    prv_mus_cell(con, 1, 2, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "7,-1,7,7,7,-1");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "7,7,7,7,7,-1");
    prv_mus_cell(con, 3, 2, pos);
    prv_click_with(con, SDL_BUTTON_RIGHT, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "7,7,7,-1,7,-1");

    // The number and a run's heading choose a pattern, and change nothing
    prv_mus_cell(con, 2, -1, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel"), "2");
    prv_mus_cell(con, 4, -1, pos);
    prv_click(con, pos[0], pos[1] - 12);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel"), "4");
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_COLUMN), "7,7,7,-1,7,-1");

    // Alt+click picks a sound up, from a cell or from a lane
    (void)prv_js(con, "st.musPatterns[4].ch[0] = 12; 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_mus_lane(con, 0, pos);
    prv_click(con, pos[0], pos[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "12");
    prv_mus_cell(con, 0, 2, pos);
    prv_click(con, pos[0], pos[1]);
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxSel, st.musSel, st.musPatterns[0].ch[2]].join()"),
                      "7,0,7");

    // A lane takes the sound chosen, and the right button clears it
    prv_mus_lane(con, 3, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[0].ch.join() + ' ' + " MUS_CELL),
                      "-1,-1,7,7 0,3");
    prv_mus_lane(con, 2, pos);
    prv_click_with(con, SDL_BUTTON_RIGHT, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[0].ch.join()"), "-1,-1,-1,7");

    // A press that ends the typing of a name puts nothing in
    prv_tap(con, SDL_SCANCODE_F2);
    prv_type(con, "x");
    prv_mus_lane(con, 0, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[musNames[0], st.musPatterns[0].ch[0]].join()"), "x,-1");
    prv_close(con);
    DTR_PASS();
}

// What a press fills in can take a run's heading away: the rows stay under the pointer
static void test_music_cells_stay(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            pos[2];
    int            end[2];

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    (void)prv_js(con,
                 "st.sfxSel = 7; for (const at of [0, 2, 4, 6, 7, 8]) st.musPatterns[at].ch[2] = "
                 "3; 0");
    prv_mus_cell(con, 1, 2, pos);
    prv_mus_cell(con, 5, 2, end);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, end[0], end[1]);
    prv_frames(con, 5);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "st.musPatterns.slice(0, 9).map((pattern) => pattern.ch[2]).join()"),
        "3,7,7,7,7,7,3,3,3");
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_CELL), "5,2");

    // A run of one, cleared: the pattern stays the one chosen, however long the press
    (void)prv_js(con,
                 "for (const pattern of st.musPatterns) pattern.ch[2] = -1; "
                 "st.musPatterns[3].ch[2] = 3; st.musPatterns[4].ch[0] = 3; "
                 "st.musPatterns[3].flags = 3; 0");
    prv_mus_cell(con, 3, 2, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 5);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_CELL " + ' ' + st.musPatterns[3].ch[2]"), "3,2 -1");
    prv_close(con);
    DTR_PASS();
}

// The keys of the Music tab, what comes after a pattern, and the heads of the lanes
static void test_music_keys(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_1);
    prv_tap(con, SDL_SCANCODE_2);
    DTR_ASSERT_EQ_STR(prv_js(con, MUS_CELL " + ' ' + st.musPatterns[1].ch.join()"),
                      "1,1 -1,12,-1,-1");
    prv_tap(con, SDL_SCANCODE_EQUALS);
    prv_tap(con, SDL_SCANCODE_MINUS);
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "11");
    // Three digits, up to the last sound, which has none after it
    (void)prv_js(con, "st.musPatterns[1].ch[1] = -1; 0");
    prv_tap(con, SDL_SCANCODE_2);
    prv_tap(con, SDL_SCANCODE_5);
    prv_tap(con, SDL_SCANCODE_5);
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "255");
    // A number typed over another starts anew, and not after the one that is there
    (void)prv_js(con, "st.musPatterns[1].ch[1] = 1; 0");
    prv_tap(con, SDL_SCANCODE_1);
    prv_tap(con, SDL_SCANCODE_2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "12");
    // ... also in a cell that was left and come back to
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_5);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "5");
    // ... and after a pause
    SDL_Delay(1600);
    prv_tap(con, SDL_SCANCODE_7);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "7");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "-1");
    // An empty cell has nothing below it
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "-1");
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].ch[1]"), "0");

    // What comes after it: F goes through them, and a press on one chooses it
    prv_tap(con, SDL_SCANCODE_F);
    prv_tap(con, SDL_SCANCODE_F);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].flags"), "2");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_F);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[1].flags"), "0");
    prv_click_button(con, "musEnd:3");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musPatterns[1].flags, mus.get(1).flags].join()"), "3,3");

    // Copied whole to another pattern
    prv_ctrl(con, SDL_SCANCODE_C);
    prv_tap(con, SDL_SCANCODE_PAGEDOWN);
    prv_ctrl(con, SDL_SCANCODE_V);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel + JSON.stringify(st.musPatterns[9])"),
                      "9{\"ch\":[-1,0,-1,-1],\"flags\":3}");
    // Page Up and Page Down go eight patterns; Ctrl and an arrow choose the sound that a click
    // puts in, as on the SFX tab, and leave the pattern where it is
    prv_tap(con, SDL_SCANCODE_PAGEUP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel"), "1");
    prv_tap(con, SDL_SCANCODE_PAGEDOWN);
    (void)prv_js(con, "st.sfxSel = 4; 0");
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musSel, st.sfxSel].join()"), "9,5");
    prv_ctrl(con, SDL_SCANCODE_UP);
    prv_ctrl(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musSel, st.sfxSel].join()"), "9,3");
    (void)prv_js(con, "st.sfxSel = 0; 0");
    prv_ctrl(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxSel"), "0");

    // MUTE and SOLO on a lane, and its menu
    prv_click_button(con, "musSolo:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musMute.join() + st.musCol"), "true,true,false,true2");
    prv_tap(con, SDL_SCANCODE_S);
    prv_click_button(con, "musMute:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musMute.join() + st.musCol"), "false,true,false,false1");
    DTR_ASSERT(dtr_synth_music_muted(con->synth, 1));
    prv_click_button(con, "musLane:1:more");
    prv_frames(con, 2);
    prv_click_button(con, "musLane:1:more:menu:3");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[9].ch.join()"), "-1,-1,-1,-1");

    // Ctrl+E shows the channel's sound on the SFX tab, and so does the button under SOUNDS.
    // Tab does not: it leaves no tab
    (void)prv_js(con, "st.musPatterns[9].ch[1] = 21; 0");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "5");
    prv_ctrl(con, SDL_SCANCODE_E);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sfxSel].join()"), "4,21");
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_click_button(con, "musEditSound");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sfxSel].join()"), "4,21");
    prv_close(con);
    DTR_PASS();
}

// The music plays on, or one pattern round and round, and the choice goes along with it or not
static void test_music_playing(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);

    // Patterns a quarter of a second long, and a sound that is heard for 8 s
    (void)prv_js(con,
                 "globalThis.mn = (speed) => [Array.from({ length: 32 }, () => ({ pitch: 49, "
                 "waveform: 0, volume: 5, effect: 0 })), speed, 0, 0]; synth.set(0, ...mn(1)); "
                 "synth.set(1, ...mn(32)); for (const at of [0, 1, 2]) st.musPatterns[at].ch[0] "
                 "= 0; st.musPatterns[2].flags = 2; st.musPatterns[5].ch[0] = 1; 0");
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musPlaying, st.musRound].join()"), "true,false");
    DTR_ASSERT(prv_until(con, "mus.current() === 2 && st.musSel === 2"));
    DTR_ASSERT(prv_until(con, "mus.current() === 0 && st.musSel === 0"));

    // Another pattern chosen: the choice stays there
    prv_tap(con, SDL_SCANCODE_END);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musFollow, st.musSel].join()"), "false,255");
    DTR_ASSERT(prv_until(con, "mus.current() === 1"));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel"), "255");
    prv_click_button(con, "musFollow:0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSel < 3"), "true");
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musPlaying, mus.current()].join()"), "false,-1");

    // One pattern alone: it comes after itself, though it goes on to the next
    (void)prv_js(con, "st.musSel = 1; 0");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "[mus.current(), st.musRound].join()"), "1,true");
    (void)prv_js(con, "globalThis.ms = st.musPlayStart; globalThis.mo = 0; 0");
    for (int pass = 0; pass < 3; ++pass) {
        DTR_ASSERT(prv_until(
            con,
            "if (mus.current() !== 1) mo++; st.musPlayStart !== ms ? (ms = st.musPlayStart, "
            "true) : false"));
    }
    DTR_ASSERT_EQ_STR(prv_js(con, "mo"), "0");
    prv_click_button(con, "musRound");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.current()"), "-1");

    // Shift+Space does what the button does while the music plays: that pattern alone, then Stop
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[mus.current() >= 0, st.musRound].join()"), "true,true");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "mus.current()"), "-1");

    // The pattern chosen already, chosen again while another plays, is not followed away from
    (void)prv_js(con, "st.musSel = 5; st.musFollow = true; 0");
    prv_tap(con, SDL_SCANCODE_SPACE);
    prv_ctrl(con, SDL_SCANCODE_5);
    (void)prv_js(con, "st.musPatterns[7].ch[1] = st.sfxSel = 3; st.musSel = 7; 0");
    prv_frames(con, 2);
    prv_click_button(con, "sfxUsedBy");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel, mus.current(), st.musFollow].join()"),
                      "5,7,5,false");
    prv_tap(con, SDL_SCANCODE_SPACE);

    // A sound is heard alone, from SOUNDS or from the cell; the music stops it, and it the music
    prv_click_button(con, "musSoundList:hear:1");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, st.sfxSel].join()"), "true,3");
    prv_click_button(con, "musPlay");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, st.musPlaying].join()"), "false,true");
    (void)prv_js(con, "st.musFollow = false; st.musSel = 5; 0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxPlaying, mus.current()].join()"), "true,-1");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxPlaying"), "false");
    prv_close(con);
    DTR_PASS();
}

// SONG folds away, and what has no room goes when the panel is dragged up
static void test_music_small(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            pos[2];

    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_click_button(con, "musSongPane:fold");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musSongShut, musLayout.musShell().songPane.w].join()"),
                      "true,0");
    prv_click_button(con, "unfold:left");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musSongShut"), "false");

    (void)prv_js(con, "st.panelOpen = true; st.panelH = 9999; st.sfxSel = 4; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "musLayout.musShell().patternPane.h"), "0");
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT(strstr(prv_js(con, "st.msg"), "No room for PATTERN") != NULL);
    prv_mus_lane(con, 3, pos);
    prv_click(con, pos[0], pos[1]);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musPatterns[0].ch.join()"), "-1,-1,-1,4");
    prv_close(con);
    DTR_PASS();
}

// Each mouse button draws in a colour of its own, and the keys of the colours and the zoom
static void test_sprite_two_colours(void)
{
    dtr_console_t *con   = prv_open_tiled(8, 8, 128, 64);
    const char    *both  = "[st.sprCol, st.sprColR].join()";
    const char    *under = "gfx.sget(st.sprHoverX, st.sprHoverY)";
    int            canvas[4];
    int            mid[2];
    int            pos_x;
    int            pos_y;

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", canvas);
    mid[0] = canvas[0] + canvas[2] / 2 + 5;
    mid[1] = canvas[1] + canvas[3] / 2 + 5;

    // A press on a swatch is of the button pressed
    prv_swatch(con, 3, &pos_x, &pos_y);
    prv_click_with(con, SDL_BUTTON_LEFT, pos_x, pos_y);
    prv_swatch(con, 9, &pos_x, &pos_y);
    prv_click_with(con, SDL_BUTTON_RIGHT, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "3,9");

    // The pen draws in the colour of its button, and undo takes each back
    prv_click_with(con, SDL_BUTTON_LEFT, mid[0], mid[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "3");
    prv_click_with(con, SDL_BUTTON_RIGHT, mid[0], mid[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "9");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "3");
    // So do the fill and the shapes
    prv_tap(con, SDL_SCANCODE_F);
    prv_click_with(con, SDL_BUTTON_RIGHT, mid[0], mid[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "9");
    prv_tap(con, SDL_SCANCODE_R);
    prv_move(con, mid[0], mid[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    // ... and the other button does nothing while one is down
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, mid[0] + 100, mid[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "9");
    // One button up and the other down in one frame: the first shape is drawn, then the second
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "3");
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "9");

    // A shape held as another tab is shown, or a prompt opens, is not drawn later
    (void)prv_js(con, "globalThis.before = gfx.sheetData(); 0");
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetData() === before"), "true");
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_N);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[tabAsk.tabAskOpen(), gfx.sheetData() === before].join()"),
                      "false,true");

    // The select tool is the left button's, and the eraser is one with either
    prv_tap(con, SDL_SCANCODE_S);
    prv_button(con, SDL_BUTTON_RIGHT, true);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st.sprSelAnchor)"), "null");
    prv_button(con, SDL_BUTTON_RIGHT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprSelRect, gfx.sheetData() === before].join()"), ",true");
    prv_tap(con, SDL_SCANCODE_E);
    prv_click_with(con, SDL_BUTTON_RIGHT, mid[0] + 100, mid[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, under), "0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_tap(con, SDL_SCANCODE_B);

    // Alt and a press pick the colour up for that button, and draw nothing
    (void)prv_js(con, "globalThis.before = gfx.sheetData(); st.sprColR = 1; 0");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_click_with(con, SDL_BUTTON_LEFT, mid[0] + 100, mid[1]);
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "9,1");
    prv_key(con, SDL_SCANCODE_LALT, true);
    prv_click_with(con, SDL_BUTTON_RIGHT, canvas[0] + canvas[2] / 2 - 100, canvas[1] + 10);
    prv_key(con, SDL_SCANCODE_LALT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "9,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[gfx.sheetData() === before, st.sprTool].join()"), "true,0");

    // X swaps them, as the button does; , and . go through the colours on the left
    prv_tap(con, SDL_SCANCODE_X);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "0,9");
    prv_click_button(con, "sprColour:swap");
    DTR_ASSERT_EQ_STR(prv_js(con, both), "9,0");
    prv_tap(con, SDL_SCANCODE_COMMA);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "8,0");
    prv_tap(con, SDL_SCANCODE_PERIOD);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "9,0");
    prv_tap(con, SDL_SCANCODE_3);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "3,0");
    // With Shift, X is the mirror's; and a number being typed has the keys
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_X);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprCol, st.sprColR, st.sprMirrorX].join()"), "3,0,true");
    (void)prv_js(con, "st.sprMirrorX = false; 0");
    prv_click_button(con, "sprNumber:value");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.typing()"), "true");
    prv_tap(con, SDL_SCANCODE_X);
    prv_tap(con, SDL_SCANCODE_MINUS);
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprCol, st.sprColR, st.sprZoom, st.sprAnimPlay].join()"),
                      "3,0,0,false");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);

    // - and = zoom the canvas about its middle, and Home fits it again
    (void)prv_js(con, "globalThis.fits = null; 0");
    prv_tap(con, SDL_SCANCODE_EQUALS);
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "fits = st.sprZoom, [st.sprPanX, st.sprPanY].join()"), "0,0");
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "fits - st.sprZoom"), "1");
    prv_tap(con, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprZoom"), "0");
    // The wheel zooms about the pointer: the pixel there stays under it
    prv_move(con, canvas[0] + canvas[2] / 2 + 70, canvas[1] + canvas[3] / 2 - 60);
    prv_frames(con, 1);
    (void)prv_js(con, "globalThis.at = [st.sprHoverX, st.sprHoverY].join(); 0");
    prv_wheel(con, 5.0f);
    prv_wheel(con, 5.0f);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sprZoom > fits, at === [st.sprHoverX, st.sprHoverY].join()].join()"),
        "true,true");

    // With the panel up the canvas's own zoom is less: = does not make the one chosen smaller
    (void)prv_js(con, "st.sprZoom = 160; st.panelOpen = true; st.panelH = 330; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_EQUALS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprZoom"), "160");
    prv_tap(con, SDL_SCANCODE_MINUS);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprZoom"), "159");
    (void)prv_js(con, "st.sprZoom = 0; st.panelOpen = false; st.panelH = 0; 0");
    prv_frames(con, 2);

    // Space plays the animation and stops it
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprAnimPlay"), "true");
    prv_tap(con, SDL_SCANCODE_SPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprAnimPlay"), "false");

    // A colour removed renumbers both
    (void)prv_js(con, "st.sprCol = 4; st.sprColR = 9; 0");
    prv_frames(con, 1);
    prv_click_button(con, "sprColour:more");
    prv_click_button(con, "sprColour:more:menu:0");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, both), "3,8");
    prv_close(con);
    DTR_PASS();
}

/*
 * NAMES… in the SPRITE pane names the 16 flags, in cart.json: the keys go from name to name, Esc
 * leaves them as they were, and what cart.json has of them otherwise is kept
 */
static void test_sprite_flag_names(void)
{
    static const char CART[] = "{\"sprites\": {\"flags\": \"flags.hex\", "
                               "\"flagNames\": [\"solid\", 3, \"oil \\n rig\"]}}";
    const char       *names  = "shownFlagNames().names.slice(0, 4).join('|')";
    const char       *focus  = "String(uikit.focus())";
    const char       *note   = "shownFlagNames().note";
    dtr_console_t    *con;

    prv_write_project(CART);
    con = prv_open_written();
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    // A name is one line, and what is not text is none
    DTR_ASSERT_EQ_STR(prv_js(con, "flags.flagList(0x8007, '-')"), "0 solid, 1, 2 oil rig, 15");
    DTR_ASSERT_EQ_STR(prv_js(con, "flags.flagList(0, '-')"), "-");

    // Opened, the first name has the keys, chosen whole
    DTR_ASSERT_EQ_STR(prv_js(con, "String(shownFlagNames())"), "null");
    prv_click_button(con, "sprFlagNames");
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, names), "solid||oil rig|");
    DTR_ASSERT_EQ_STR(prv_js(con, focus), "flagNames:0");
    // The note shows how code asks for the flag that is being named
    DTR_ASSERT_EQ_STR(
        prv_js(con, note),
        "Code tests flag 0 by its number: gfx.fget(n, 0), or map.flag(cx, cy, 0) on a map");
    prv_type(con, "wall");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "lamp");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, focus), "flagNames:3");
    DTR_ASSERT_EQ_STR(
        prv_js(con, note),
        "Code tests flag 3 by its number: gfx.fget(n, 3), or map.flag(cx, cy, 3) on a map");
    prv_tap(con, SDL_SCANCODE_UP);
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    for (int idx = 0; idx < 3; ++idx) {
        prv_tap(con, SDL_SCANCODE_TAB);
    }
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    DTR_ASSERT_EQ_STR(prv_js(con, focus), "flagNames:15");
    prv_tap(con, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(con, focus), "flagNames:0");
    DTR_ASSERT_EQ_STR(prv_js(con, names), "wall|lamp|oil rig|");

    // Esc leaves them as they were, and so does CANCEL
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownFlagNames(), files.flagNames[0]].join()"), ",solid");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), CART);
    prv_click_button(con, "sprFlagNames");
    prv_frames(con, 3);
    prv_type(con, "wall");
    prv_click_button(con, "flagNames:cancel");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownFlagNames(), files.flagNames[0]].join()"), ",solid");
    // Enter with nothing changed writes nothing
    prv_click_button(con, "sprFlagNames");
    prv_frames(con, 3);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(shownFlagNames())"), "null");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), CART);

    // Enter keeps them; one that cart.json was given since it opened is not lost
    prv_click_button(con, "sprFlagNames");
    prv_frames(con, 3);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_type(con, " lamp ");
    prv_save("cart.json", "{\"sprites\": {\"flagNames\": [\"floor\", \"x\"]}}");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(shownFlagNames())"), "null");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"),
                      "{\"sprites\": {\"flagNames\": [\"floor\", \"lamp\"]}}");
    DTR_ASSERT_EQ_STR(prv_js(con, "flags.flagLabel(0) + flags.flagLabel(1)"), "0 floor1 lamp");

    // With edits to cart.json in the code tab it says why not, and stays open
    (void)prv_js(con, "openFile('cart.json'); 0");
    prv_frames(con, 1);
    (void)prv_js(con, "st.activeTab = 0; 0");
    prv_frames(con, 1);
    prv_type(con, " ");
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    prv_click_button(con, "sprFlagNames");
    prv_frames(con, 3);
    prv_type(con, "wall");
    prv_click_button(con, "flagNames:go");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownFlagNames().error"), "cart.json could not be written");
    DTR_ASSERT_EQ_STR(prv_js(con, "files.flagNames[0]"), "floor");
    prv_close(con);
    DTR_PASS();
}

// TILE of the Map tab names the flags of the tiles painted with, and says when not all have them
static void test_map_tile_flags(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "files.flagNames = ['solid']; gfx.fset(5, 0x8001); gfx.fset(6, 0x8001); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "flagText({tile: 5, w: 2, h: 1})"), "0 solid, 15");
    (void)prv_js(con, "gfx.fset(6, 1); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "flagText({tile: 5, w: 2, h: 1})"),
                      "0 solid, 15  (not on every tile)");
    DTR_ASSERT_EQ_STR(prv_js(con, "flagText({tile: 7, w: 1, h: 1})"), "none");
    prv_close(con);
    DTR_PASS();
}

// setFlagNames changes nothing else in a cart.json
static void test_cart_json_flag_names(void)
{
    dtr_console_t *con = prv_open();

    // After flags, at the end of sprites, or with a sprites of its own; none at the end
    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setFlagNames('{\"sprites\":{\"flags\":\"f\", \"b\":1}}', ['x'])"),
        "{\"sprites\":{\"flags\":\"f\",\"flagNames\": [\"x\"], \"b\":1}}");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "jsonEdit.setFlagNames('{\"sprites\":{\"b\":1}}', ['x', '', 'y', ''])"),
        "{\"sprites\":{\"b\":1,\"flagNames\": [\"x\", \"\", \"y\"]}}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setFlagNames('{\"a\":1}', ['x'])"),
                      "{\"a\":1,\"sprites\": { \"flagNames\": [\"x\"] }}");
    // In place, and taken out when there is none
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "jsonEdit.setFlagNames('{\"sprites\":{ \"flagNames\" : [1 ], \"b\":1}}', ['x'])"),
        "{\"sprites\":{ \"flagNames\" : [\"x\"], \"b\":1}}");
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "jsonEdit.setFlagNames('{\"sprites\":{\"flagNames\":[1], \"b\":1}}', ['', ''])"),
        "{\"sprites\":{\"b\":1}}");
    DTR_ASSERT_EQ_STR(prv_js(con, "jsonEdit.setFlagNames('{\"a\":1}', [])"), "{\"a\":1}");
    // No place for them
    DTR_ASSERT_EQ_STR(prv_js(con, "String(jsonEdit.setFlagNames('{\"sprites\":1}', ['x']))"),
                      "null");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(jsonEdit.setFlagNames('[1]', ['x']))"), "null");
    prv_close(con);
    DTR_PASS();
}

// The canvas outlines the tiles that have a flag which others of the block do not
static void test_sprite_flag_tiles(void)
{
    dtr_console_t *con = prv_open_tiled(8, 8, 128, 64);
    int            canvas[4];
    int            pink;

    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprSizeW = 2; st.sprSizeH = 2; 0");
    prv_frames(con, 2);
    prv_area(con, "sprCanvas", canvas);
    pink = SDL_atoi(prv_js(con, "uikit.theme.mark4"));
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, canvas, pink), 0);
    (void)prv_js(con, "gfx.fset(1, 4); 0");
    prv_frames(con, 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, canvas, pink) > 400);
    // ... for a flag of two digits too, of which the pointer asks on its button
    (void)prv_js(con, "gfx.fset(1, 1 << 13); 0");
    prv_frames(con, 2);
    prv_click_button(con, "sprFlag:13");
    DTR_ASSERT_EQ_STR(prv_js(con, "[0, 1, 16, 17].map((i) => gfx.fget(i)).join()"),
                      "8192,8192,8192,8192");
    prv_frames(con, 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, canvas, pink) > 400);
    prv_click_button(con, "sprFlag:13");
    (void)prv_js(con, "gfx.fset(1, 4); 0");
    prv_frames(con, 2);
    // With the flag on them all there is nothing to tell apart, until the pointer asks
    prv_click_button(con, "sprFlagSame");
    prv_move(con, 400, 480);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, canvas, pink), 0);
    prv_click_button(con, "sprFlag:2");
    prv_click_button(con, "sprFlag:2");
    prv_frames(con, 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, canvas, pink) > 400);
    prv_close(con);
    DTR_PASS();
}

/*
 * The control kit (packages/editor/src/uikit) in the engine: entry.ts shows a
 * screen of its controls, kit_scene.ts, in place of the editor. Each control
 * is found by the name of its press, as the editor's own areas are.
 */
static void test_uikit_controls(void)
{
    dtr_console_t *con = prv_open();
    int            rect[4];
    int            box[4];

    (void)prv_js(con, "kitScene.on = true; 0");
    prv_frames(con, 2);

    // A button acts on its press; a disabled one does not
    prv_click_button(con, "kit:save");
    prv_click_button(con, "kit:off");
    prv_click_button(con, "kit:play");
    prv_click_button(con, "kit:pen");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.presses.join()"), "kit:save,kit:play,kit:pen");

    // It is drawn in the interface's colours: lit while it is on, bright when it is the accent
    prv_move(con, 900, 480);
    prv_frames(con, 1);
    prv_area(con, "kit:follow", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "on")) >
               rect[2] * rect[3] / 2);
    prv_area(con, "kit:play", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "ok")) >
               rect[2] * rect[3] / 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "back")) > 0); // its text
    prv_area(con, "kit:save", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "raised")) >
               rect[2] * rect[3] / 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "text")) > 0);
    // ... and lighter under the pointer
    prv_move(con, rect[0] + 3, rect[1] + 3);
    prv_frames(con, 1);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "over")) >
               rect[2] * rect[3] / 2);

    // The toggle, the choice and the tick boxes
    prv_click_button(con, "kit:hear");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.hear"), "true");
    prv_click_button(con, "kit:solo");
    prv_click_button(con, "kit:scale:2");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.scale"), "2");
    prv_click_button(con, "kit:used:1");
    prv_click_button(con, "kit:all");
    prv_click_button(con, "kit:solid");
    prv_click_button(con, "kit:door");
    prv_click_button(con, "kit:twelve");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.all, kitScene.solid, kitScene.door].join()"),
                      "true,false,true");

    // The stepper: its buttons, its limits, and a number typed into it
    prv_click_button(con, "kit:sprite:plus");
    prv_click_button(con, "kit:sprite:plus");
    prv_click_button(con, "kit:sprite:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "65");
    prv_click_button(con, "kit:low:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.low"), "1");
    prv_click_button(con, "kit:tile:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.tile"), "12");
    prv_click_button(con, "kit:stepOff:plus");
    // Held, a button goes on stepping
    prv_area(con, "kit:sprite:plus", rect);
    prv_move(con, rect[0] + 3, rect[1] + 3);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 40);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 2);
    DTR_ASSERT(SDL_atoi(prv_js(con, "kitScene.sprite")) > 68);
    // A press on the number, and it is typed: it has the keys until Enter
    prv_click_button(con, "kit:sprite:value");
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), uikit.hasKeys()].join()"),
                      "kit:sprite:value,true");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "1x2");
    prv_frames(con, 1);
    prv_area(con, "kit:sprite:value", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "focus")) >
               0); // it has the keys
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sprite, uikit.focus()].join()"), "12,");
    // Esc puts the old number back, and a number too large stops at the limit
    prv_click_button(con, "kit:sprite:value");
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "12");
    // A press chooses the whole number: what is typed takes its place
    prv_click_button(con, "kit:sprite:value");
    prv_frames(con, 1);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "held")) >
               0); // it is chosen
    prv_type(con, "9");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "held")) == 0);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "9");
    // A second press on it, or a key that moves the caret, leaves the number to be changed
    prv_click_button(con, "kit:sprite:value");
    prv_click_button(con, "kit:sprite:value");
    prv_type(con, "1");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "91");
    prv_click_button(con, "kit:sprite:value");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_type(con, "1");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "191");
    // Ctrl+A chooses it again, and so does a double press
    prv_click_button(con, "kit:sprite:value");
    prv_tap(con, SDL_SCANCODE_END);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "12");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "12");
    prv_click_button(con, "kit:sprite:value");
    prv_tap(con, SDL_SCANCODE_END);
    prv_press_nth(con, 1);
    prv_press_nth(con, 2);
    prv_type(con, "34");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "34");
    // A number that fills its box can still be typed over, and Backspace empties one chosen
    prv_click_button(con, "kit:sprite:value");
    prv_type(con, "129");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_click_button(con, "kit:sprite:value");
    prv_type(con, "5");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "5");
    prv_click_button(con, "kit:sprite:value");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "129");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sprite"), "129");
    prv_click_button(con, "kit:sprite:value");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "999");
    // A press elsewhere keeps what was typed
    prv_click(con, 900, 480);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sprite, uikit.focus()].join()"), "255,");

    // The slider: a press, a drag, then the arrow keys while it has them
    prv_area(con, "kit:hue", rect);
    prv_click(con, rect[0] + 2 + (rect[2] - 5) / 2, rect[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.hue, uikit.focus()].join()"), "50,kit:hue");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.hue"), "51");
    prv_drag(con, rect[0] + 20, rect[1] + 4, rect[0] + rect[2] + 40, rect[1] + 60);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.hue"), "100");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    prv_click_button(con, "kit:hueOff");
    // Pips: a press lights up to the pip, and puts out the last one lit
    prv_click_button(con, "kit:power:4");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.power"), "5");
    prv_click_button(con, "kit:power:4");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.power"), "4");
    prv_area(con, "kit:power:0", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "ok")) ==
               rect[2] * rect[3]);

    // A tip shows when the pointer has rested on a control: its name and key, then what it does
    prv_area(con, "kit:pen", rect);
    prv_move(con, rect[0] + 4, rect[1] + 4);
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.tipShown())"), "null");
    prv_frames(con, 30);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines.join('/')"),
                      "Pen \xC2\xB7 B/Left draws L, right draws R");
    // Under its control, as wide as its longer line and two lines tall
    box[0] = SDL_atoi(prv_js(con, "uikit.tipShown().box.x"));
    box[1] = SDL_atoi(prv_js(con, "uikit.tipShown().box.y"));
    box[2] = SDL_atoi(prv_js(con, "uikit.tipShown().box.w"));
    box[3] = SDL_atoi(prv_js(con, "uikit.tipShown().box.h"));
    DTR_ASSERT_EQ_INT(box[0], rect[0]);
    DTR_ASSERT_EQ_INT(box[1], rect[1] + rect[3] + 3);
    DTR_ASSERT_EQ_INT(box[2], 27 * 6 + 8);
    DTR_ASSERT_EQ_INT(box[3], 2 * 12 + 3);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, box, prv_role(con, "tipBack")) >
               box[2] * box[3] / 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, box, prv_role(con, "tipText")) > 0);
    // ... and goes when the pointer leaves
    prv_move(con, 900, 480);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.tipShown())"), "null");
    // Text that was cut has the whole of it as its tip
    prv_move(con, 600, 141);
    prv_frames(con, 32);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.tipShown().lines.join('/')"), "2 oil refill station");

    // The keys the controls declare, for the list of keys
    DTR_ASSERT_EQ_STR(
        prv_js(con, "uikit.keys().map((entry) => entry.name + '=' + entry.key).join()"),
        "SAVE ALL=Ctrl+Shift+S,PLAY=F5,Pen=B");

    // The editor is back when the screen is put away
    (void)prv_js(con, "kitScene.on = false; 0");
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "2");
    prv_close(con);
    DTR_PASS();
}

/*
 * The second set of uikit's controls, on the second screen of kit_scene.ts:
 * text field, pane, menu, list, fold rows, tabs, scroll area, empty state,
 * pop-up and question.
 */
static void test_uikit_second_set(void)
{
    dtr_console_t *con = prv_open();
    int            rect[4];
    int            list[4];

    (void)prv_js(con, "kitScene.on = true; kitScene.page = 2; 0");
    prv_frames(con, 2);

    // A text field: a press gives it the keys, and what is typed goes in at the caret
    prv_area(con, "kit:name", rect);
    prv_click(con, rect[0] + 4 + (4 * 6), rect[1] + 6);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.focus(), uikit.typing()].join()"), "kit:name,true");
    prv_type(con, "x");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.name"), "lampx_on");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "focus")) >
               0); // it has the keys
    // Esc puts back the text it had
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.name, uikit.focus()].join()"), "lamp_on,");
    // A double press chooses all of it, what is typed takes its place, and Enter keeps it
    prv_move(con, rect[0] + 20, rect[1] + 6);
    prv_frames(con, 1);
    prv_press_nth(con, 1);
    prv_press_nth(con, 2);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "held")) > 7 * 6 * 8);
    prv_type(con, "moth");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.name, uikit.focus()].join()"), "moth,");
    // Shift and an arrow choose, and Backspace takes what is chosen away
    prv_click(con, rect[0] + rect[2] - 8, rect[1] + 6);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.name"), "mo");
    // Text that is not allowed has a red edge, until it is put right
    prv_area(con, "kit:path", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "error")) > 0);
    prv_click(con, rect[0] + 4 + (8 * 6), rect[1] + 6);
    prv_type(con, "l");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.path"), "web/shell.html");
    DTR_ASSERT_EQ_INT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "error")), 0);
    // A disabled field takes no press
    prv_click_button(con, "kit:builtin");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");

    // A pane's button, and its menu: a line picked
    prv_click_button(con, "kit:pane:dup");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.paneButton"), "dup");
    prv_click_button(con, "kit:pane:more");
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), uikit.hasKeys()].join()"), "true,true");
    // It is drawn over the pane beside it, in the colour of what stands on a pane
    prv_area(con, "kit:pane:more:menu:4", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "raised")) >
               rect[2] * rect[3] / 2);
    prv_click_button(con, "kit:pane:more:menu:4");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.picked, uikit.overlayOpen()].join()"), "4,false");
    // A press elsewhere closes a menu, and presses nothing
    prv_click_button(con, "kit:pane:more");
    prv_click_button(con, "kit:newMap");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.presses.join(), uikit.overlayOpen()].join()"),
                      ",false");
    prv_click_button(con, "kit:newMap");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.presses.join()"), "kit:newMap");
    // Down and Enter pick a line; a line that cannot be picked keeps the menu open
    prv_click_button(con, "kit:filter");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.menuAt, uikit.overlayOpen()].join()"), "1,false");
    prv_click_button(con, "kit:filter");
    prv_click_button(con, "kit:filter:menu:5");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.menuAt, uikit.overlayOpen()].join()"), "1,true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "false");

    // The list opens with its chosen row in view, lit
    prv_area(con, "kit:sounds", list);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('kit:sounds')"), "114");
    DTR_ASSERT(prv_count_in(con->graphics->overlay, list, prv_role(con, "on")) > list[2] * 10);
    // A press chooses a row and gives the list the keys
    prv_click(con, list[0] + 20, list[1] + 33);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sound, uikit.focus(), uikit.typing()].join()"),
                      "12,kit:sounds,false");
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.sound"), "13");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sound, uikit.scrollPos('kit:sounds')].join()"), "0,0");
    // The wheel scrolls it and leaves the choice
    prv_move(con, list[0] + 20, list[1] + 33);
    prv_wheel(con, -1.0f);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sound, uikit.scrollPos('kit:sounds')].join()"),
                      "0,36");
    // A double press opens a row
    prv_press_nth(con, 1);
    prv_press_nth(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.sound, kitScene.opened].join()"), "5,5");
    // A row dragged is moved to where it is let go
    (void)prv_js(con, "uikit.scrollTo('kit:sounds', 0); 0");
    prv_frames(con, 1);
    prv_drag(con, list[0] + 20, list[1] + 18, list[0] + 20, list[1] + 49);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.moved"), "1>4");

    // Fold rows open and shut, and their press is theirs, not the list's
    prv_click_button(con, "kit:foldA");
    prv_click_button(con, "kit:foldB");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.foldA, kitScene.foldB, kitScene.found].join()"),
                      "false,true,1");

    // Tabs: a press chooses one, its cross closes one without choosing it
    prv_click_button(con, "kit:top:2");
    prv_click_button(con, "kit:pages:1");
    prv_click_button(con, "kit:files:1:close");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[kitScene.top, kitScene.page2, kitScene.file, kitScene.closed].join()"),
        "2,1,0,1");
    prv_move(con, 900, 480);
    prv_frames(con, 1);
    prv_area(con, "kit:top:2", rect);
    DTR_ASSERT(prv_count_in(con->graphics->overlay, rect, prv_role(con, "back")) >
               rect[2] * rect[3] / 2);

    // A scroll area: the wheel moves what it holds
    prv_move(con, 400, 180);
    prv_wheel(con, -1.0f);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.logPos"), "36");

    // The button of an empty state
    prv_click_button(con, "kit:problems");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.presses.join()"), "kit:newMap,kit:problems");

    // A pop-up: what is under it takes no press
    prv_click_button(con, "kit:flags");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.popup, uikit.overlayOpen()].join()"), "true,true");
    prv_click_button(con, "kit:top:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.top"), "2");
    // Esc takes the keys from a field in it, then closes it
    prv_click_button(con, "kit:flag");
    prv_type(con, "s");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.flag"), "solids");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.flag, kitScene.popup].join()"), "solid,true");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.popup"), "false");
    // Its own button, and its cross
    prv_click_button(con, "kit:flags");
    prv_click_button(con, "kit:popOk");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.popup"), "false");
    prv_click_button(con, "kit:flags");
    prv_click_button(con, "kit:pop:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.popup"), "false");
    // Closed, the screen takes presses again
    prv_click_button(con, "kit:top:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "kitScene.top"), "0");

    // A question: the safe answer has the keys, Right goes to the next, Enter gives it
    prv_click_button(con, "kit:clearAsk");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.asking, uikit.focus()].join()"), "true,kit:ask:0");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.asking, kitScene.answer].join()"), "false,1");
    // Esc gives the safe answer, and a press gives the answer pressed
    prv_click_button(con, "kit:clearAsk");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.asking, kitScene.answer].join()"), "false,0");
    prv_click_button(con, "kit:clearAsk");
    prv_click_button(con, "kit:ask:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[kitScene.asking, kitScene.answer].join()"), "false,1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.overlayOpen(), uikit.hasKeys()].join()"), "false,false");

    (void)prv_js(con, "kitScene.on = false; kitScene.page = 1; 0");
    prv_close(con);
    DTR_PASS();
}

// What a line of the list of keys says the keys do, with Cmd as Ctrl: "<box>: <what>", or "none"
static const char *prv_help_line(dtr_console_t *con, const char *keys)
{
    char code[512];

    snprintf(code,
             sizeof(code),
             "(() => { for (const box of help.helpShown()) for (const [keys, what] of box.lines) "
             "if (keys.replace(/Cmd/g, 'Ctrl') === '%s') return box.title + ': ' + what; "
             "return 'none'; })()",
             keys);
    return prv_js(con, code);
}

/*
 * The list of keys: what the controls of the tab declare, with the keys that
 * have none. It is drawn whole, scrolls where the panel leaves it too little
 * room, and what lies under it takes no press and no wheel.
 */
static void test_help_lists_the_keys(void)
{
    dtr_console_t *con = prv_open();
    int            rect[4];
    char           code[128];

    // The map tab makes a map where there is none, but not under the list. A control's
    // place is known once it has been asked about, which it is not under the list
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_1);

    // The second key opens it and shuts it
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_SLASH);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.buf[0]].join()"), "true,// score keeper");
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_SLASH);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.buf[0]].join()"), "false,// score keeper");
    // ... and without Shift the key is the code's
    prv_ctrl(con, SDL_SCANCODE_SLASH);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.buf[0]].join()"), "false,score keeper");
    prv_ctrl(con, SDL_SCANCODE_Z);

    // A key is on a tab's list once, and every box has lines
    prv_tap(con, SDL_SCANCODE_F1);
    prv_tap(con, SDL_SCANCODE_K);
    for (int tab = 0; tab < 7; ++tab) {
        snprintf(code, sizeof(code), "tab:%d", tab);
        prv_click_button(con, code);
        prv_frames(con, 1);
        snprintf(code, sizeof(code), "%d,EVERY TAB,true", tab);
        DTR_ASSERT_EQ_STR(
            prv_js(con,
                   "(() => { const boxes = help.helpShown(); return [st.activeTab, boxes[0].title, "
                   "boxes.every((box) => box.lines.length > 0 && new Set(box.lines.map("
                   "([keys]) => keys)).size === box.lines.length)].join(); })()"),
            code);
        DTR_ASSERT_EQ_STR(prv_help_line(con, "F5 \xC2\xB7 Ctrl+R"),
                          "EVERY TAB: Save, and play from the start");
        DTR_ASSERT_EQ_STR(prv_help_line(con, "Shift+F5 \xC2\xB7 Ctrl+."),
                          "EVERY TAB: Stop the game");
        DTR_ASSERT_EQ_STR(prv_help_line(con, "F1 \xC2\xB7 Ctrl+?"),
                          "EVERY TAB: What each part of this tab does");
        DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+1 to 7"), "EVERY TAB: Go to a tab");
        DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+1"), "none");
    }
    // On the GAME tab, the last shown, the keys of the game
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Esc"),
                      "EVERY TAB: Shut the help or a pop-up, give up a drag");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "F6"), "EVERY TAB: Pause the game, or go on with it");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "F7"),
                      "EVERY TAB: One frame of the game, while it is paused");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Click the game"),
                      "WHILE THE GAME HAS THE KEYS: The game has them again");

    // What a button, a button of the rail and a line of a menu declare
    prv_click_button(con, "tab:0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "F2"), "CODE: Rename the file, or what is lit in FILES");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+Space"), "WRITING: Complete a name");
    prv_click_button(con, "tab:2");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "B"), "SPRITES: Pen");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "M"), "SPRITES: The next block size");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Space"), "SPRITES: Play the animation, or stop it");
    prv_click_button(con, "tab:3");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "F2"), "MAP: Rename the layer");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+Shift+O"), "MAP: A new object layer");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+E"), "MAP: The tile on the Sprites tab");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+Up and Down"),
                      "LAYERS AND MAPS: The layer above · below");
    // A key of a control that is not on screen is listed all the same
    prv_click_button(con, "tab:5");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+E"), "MUSIC: The cell's sound on the SFX tab");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Tab"), "none");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "PgUp · PgDn"), "THE SONG: Eight patterns up · down");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+Up and Down"),
                      "THE CHANNEL: The sound that a click puts in: before · after");
    (void)prv_js(con, "st.musPatterns[0].ch[0] = 1; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+E"), "MUSIC: The cell's sound on the SFX tab");

    // With room for all of it the list stays; under the open panel it scrolls
    prv_click_button(con, "tab:4");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('helpKeys')"), "0");
    (void)prv_js(con, "st.panelOpen = true; st.panelH = 250; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('helpKeys')"), "12");
    prv_tap(con, SDL_SCANCODE_END);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('helpKeys') > 12"), "true");
    prv_tap(con, SDL_SCANCODE_HOME);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('helpKeys')"), "0");
    // ... with the wheel too, wherever the pointer is: the list of sounds under it stays
    prv_area(con, "sfxList", rect);
    prv_move(con, rect[0] + 10, rect[1] + 10);
    prv_frames(con, 1);
    prv_wheel(con, -1.0f);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[uikit.scrollPos('helpKeys'), uikit.scrollPos('sfxList')].join()"), "36,0");
    // Another tab's list starts at its top
    prv_click_button(con, "tab:3");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('helpKeys')"), "0");
    (void)prv_js(con, "st.panelOpen = false; 0");
    prv_frames(con, 2);

    // The keys of a pane that is folded away work, and are listed
    (void)prv_js(con, "st.mapSideShut = true; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_help_line(con, "F2"), "MAP: Rename the layer");
    DTR_ASSERT_EQ_STR(prv_help_line(con, "Ctrl+Shift+R"), "MAP: Name and size of the map");
    (void)prv_js(con, "st.mapSideShut = false; 0");
    // A channel that is silent does not give M a second line
    (void)prv_js(con, "st.musMute[1] = true; 0");
    prv_click_button(con, "tab:5");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "help.helpShown().flatMap((box) => box.lines)"
                             ".filter(([keys]) => keys === 'M').length"),
                      "1");
    prv_click_button(con, "tab:3");
    prv_frames(con, 1);

    // A menu under the list does not open, and one that was open is shut
    prv_area(con, "mapLayers:more", rect);
    prv_click(con, rect[0] + 5, rect[1] + 5);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "false");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    prv_click_button(con, "mapLayers:more");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.overlayOpen()"), "true");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, uikit.overlayOpen()].join()"), "true,false");

    // The Esc that shuts the list is not for the name being typed, which has no tip under it
    prv_tap(con, SDL_SCANCODE_F1);
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_type(con, "jump");
    prv_move(con, 900, 480);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 40);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, String(uikit.tipShown())].join()"),
                      "true,null");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_type(con, "y");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, sfxData.sfxNames[0]].join()"), "false,jumpy");

    prv_close(con);
    DTR_PASS();
}

// Where the tour is: "<at>/<of> <title>", with "!" when its card or a number is badly placed
static const char *prv_tour(dtr_console_t *con)
{
    return prv_js(
        con,
        "(() => { if (!st.helpOverlay || st.helpKeys) return 'none';"
        "const { index, steps, card, badges } = tourShown();"
        "const on = (a) => a.x >= 0 && a.y >= config.TAB_H && a.x + a.w <= sys.width() "
        "&& a.y + a.h <= sys.height();"
        "const meet = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h "
        "&& b.y < a.y + a.h;"
        "const marks = badges.filter((box) => box);"
        "const good = on(card) && card.y + card.h <= sys.height() - config.STATUS_H "
        "&& steps.every(({ rect }) => rect.w > 0 && rect.h > 0 && on(rect)) "
        "&& badges[index] === null && marks.every((box, at) => on(box) && !meet(box, card) "
        "&& !marks.some((other, by) => by !== at && meet(box, other)));"
        "return `${index + 1}/${steps.length} ${steps[index].title}${good ? '' : '!'}`; })()");
}

// Walk a tab's tour from its first card with Right, and give the titles; "!" marks a bad place
static const char *prv_tour_walk(dtr_console_t *con)
{
    static char all[512];
    int         count;

    all[0] = '\0';
    for (int step = 0; step < 12; ++step) {
        const char *now = prv_tour(con);
        const char *title;

        if (strchr(now, '/') == NULL)
            return now;
        count = SDL_atoi(strchr(now, '/') + 1);
        title = strchr(now, ' ') + 1;
        if (step > 0)
            SDL_strlcat(all, ",", sizeof(all));
        SDL_strlcat(all, title, sizeof(all));
        if (step + 1 >= count)
            break;
        prv_tap(con, SDL_SCANCODE_RIGHT);
    }
    return all;
}

/*
 * The tour of the help: a card for each part of a tab, walked with the keys,
 * the card's buttons and the parts themselves. What lies under it takes no
 * press.
 */
static void test_help_tour(void)
{
    static const char *const titles[] = {
        "FILES AND SEARCH,OPEN FILES,CODE,THE PANEL,API HELP",
        "FONTS",
        "PALETTE,TOOLS,CANVAS,SHEET,SPRITE,ANIMATION,PREVIEW",
        "MAPS,LAYERS,TOOLS,MAP VIEW,MINIMAP,SHEET,TILE",
        "SOUNDS,KEYS,TOOLS,NOTES,PITCHES,VOLUMES,BRUSH,SOUND",
        "SONG,PLAY,CHANNELS,SOUNDS,PATTERN",
        "THE BAR,THE GAME,THE PANEL",
    };
    dtr_console_t *con = prv_open();
    int            rect[4];
    char           code[64];

    // A map for the minimap. A control's place is known once it has been asked about, which
    // it is not under the tour
    prv_map_tab(con);
    prv_frames(con, 2);
    prv_ctrl(con, SDL_SCANCODE_J);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_J);
    // Every tab's cards, each on the screen and clear of the numbers of the other parts
    prv_tap(con, SDL_SCANCODE_F1);
    for (int tab = 0; tab < 7; ++tab) {
        snprintf(code, sizeof(code), "tab:%d", tab);
        prv_click_button(con, code);
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_tour_walk(con), titles[tab]);
    }
    // Right stays on the last card, Left goes back, and stays on the first
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_tour(con), "3/3 THE PANEL");
    for (int step = 0; step < 4; ++step)
        prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/3 THE BAR");

    // Each tab stays where it was. The buttons step too, and DONE ends it: the next starts anew
    prv_click_button(con, "tab:2");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "7/7 PREVIEW");
    prv_click_button(con, "tour:back");
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");
    prv_click_button(con, "tour:next");
    DTR_ASSERT_EQ_STR(prv_tour(con), "7/7 PREVIEW");
    prv_click_button(con, "tour:next");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "false");
    prv_click_button(con, "help");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/7 PALETTE");
    // BACK does nothing there
    prv_click_button(con, "tour:back");
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/7 PALETTE");

    // A press on a number goes to its part, and so does one anywhere on the part
    prv_click_button(con, "tour:badge:4");
    DTR_ASSERT_EQ_STR(prv_tour(con), "5/7 SPRITE");
    prv_area(con, "tour:step:5", rect);
    prv_click(con, rect[0] + 8, rect[1] + rect[3] - 8);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");
    // ... but not one on the card that lies over a part: between its title and the count
    prv_area(con, "tour:card", rect);
    prv_click(con, rect[0] + rect[2] / 2, rect[1] + 10);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");
    // What is lit takes no press either, however it looks
    prv_click_button(con, "sprAnimPlay");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprAnimPlay, st.sprSel, st.sprTool].join()"), "false,0,0");

    // Closed on the way, it goes on from there
    prv_click_button(con, "tour:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "false");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");

    // ALL KEYS, and back; K does both. The arrows are the list's there
    prv_click_button(con, "tour:keys");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.helpKeys].join()"), "true,true");
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_click_button(con, "helpHead:tour");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.helpKeys].join()"), "true,true");
    prv_tap(con, SDL_SCANCODE_K);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, st.helpKeys].join()"), "true,false");
    // Shut from the list, it opens on the tour
    prv_tap(con, SDL_SCANCODE_K);
    prv_frames(con, 1);
    prv_click_button(con, "helpHead:close");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "false");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "6/7 ANIMATION");

    // The card of the panel is of its button while it is shut, and of all of it once it opens
    prv_click_button(con, "tab:0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "5/5 API HELP");
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "4/5 THE PANEL");
    DTR_ASSERT_EQ_STR(prv_js(con, "tourShown().steps[3].rect.h === config.STATUS_H"), "true");
    prv_click_button(con, "panel");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_tour(con), "4/5 THE PANEL");
    DTR_ASSERT_EQ_STR(prv_js(con, "tourShown().steps[3].rect.h"), "112");
    // Nothing in it is pressed, and its edge is not dragged
    prv_click_button(con, "panelShut");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.panelOpen"), "true");
    prv_area(con, "tour:step:3", rect);
    prv_move(con, rect[0] + rect[2] - 40, rect[1]);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, rect[0] + rect[2] - 40, rect[1] - 60);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.panelH"), "0");

    // With the panel over most of the tab, the cards of the parts that have no room are left out
    (void)prv_js(con, "st.panelH = 999; 0");
    for (int tab = 0; tab < 7; ++tab) {
        static const char *const left[] = {
            "FILES AND SEARCH,OPEN FILES,CODE,THE PANEL,API HELP",
            "FONTS",
            "PALETTE,TOOLS,CANVAS,SHEET,ANIMATION,PREVIEW",
            "LAYERS,TOOLS,MAP VIEW,SHEET",
            "SOUNDS,TOOLS,NOTES,BRUSH",
            "SONG,PLAY,CHANNELS,SOUNDS",
            "THE BAR,THE GAME,THE PANEL",
        };

        snprintf(code, sizeof(code), "tab:%d", tab);
        prv_click_button(con, code);
        prv_frames(con, 2);
        for (int step = 0; step < 8; ++step)
            prv_tap(con, SDL_SCANCODE_LEFT);
        DTR_ASSERT_EQ_STR(prv_tour_walk(con), left[tab]);
    }
    (void)prv_js(con, "st.panelOpen = false; st.panelH = 0; 0");

    // A column folded away has its cards on the strip that is left
    (void)prv_js(con, "st.mapSideShut = true; st.musSongShut = true; st.sideShut = true; 0");
    prv_click_button(con, "tab:3");
    prv_frames(con, 2);
    for (int step = 0; step < 8; ++step)
        prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/7 MAPS");
    DTR_ASSERT_EQ_STR(prv_js(con, "tourShown().steps.slice(0, 2).map((one) => one.rect.w).join()"),
                      "14,14");
    prv_click_button(con, "tab:5");
    prv_frames(con, 1);
    for (int step = 0; step < 8; ++step)
        prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/5 SONG");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "tourShown().steps.map((one) => one.text.includes('folded away')).join()"),
        "true,false,false,false,false");
    (void)prv_js(con, "st.mapSideShut = false; st.musSongShut = false; st.sideShut = false; 0");

    // On an object layer, the card is of OBJECT
    prv_tap(con, SDL_SCANCODE_F1);
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 1);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "tourShown().steps.at(-1).title"), "OBJECT");

    // ... and the cards before it are of objects, not of painting
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "tourShown().steps.filter((one) => one.text.includes('paints'))"
                             ".length"),
                      "0");

    // A card that is gone leaves the tour at the one in its place, not at the first
    prv_click_button(con, "tour:badge:4");
    DTR_ASSERT_EQ_STR(prv_tour(con), "5/7 MINIMAP");
    (void)prv_js(con, "st.mapMinimap = false; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour(con), "5/6 SHEET");
    (void)prv_js(con, "st.mapMinimap = true; 0");
    prv_frames(con, 1);
    prv_click_button(con, "tour:badge:0");

    // It is of the tab's parts: the whole sheet over them is shut
    prv_tap(con, SDL_SCANCODE_F1);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "true");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sheetView"), "false");

    // The pointer is on nothing under it, and an animation plays on
    prv_tap(con, SDL_SCANCODE_F1);
    prv_area(con, "mapView", rect);
    prv_move(con, rect[0] + 20, rect[1] + 20);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapHoverX >= 0"), "true");
    prv_tap(con, SDL_SCANCODE_F1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapHoverX, st.mapHoverY].join()"), "-1,-1");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_area(con, "sprCanvas", rect);
    prv_move(con, rect[0] + (rect[2] / 2), rect[1] + (rect[3] / 2));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprHoverX >= 0"), "true");
    (void)prv_js(con,
                 "st.sprAnimFrom = 0; st.sprAnimTo = 3; st.sprAnimFps = 60; st.sprAnimLoop = true;"
                 "st.sprAnimPlay = true; st.sprAnimTimer = 0; st.sprAnimFrame = 0; 0");
    prv_tap(con, SDL_SCANCODE_F1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprHoverX"), "-1");
    (void)prv_js(con, "globalThis.seen = new Set([st.sprAnimFrame]); st.sprAnimTimer = 1; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "seen.add(st.sprAnimFrame).size"), "2");
    (void)prv_js(con, "st.sprAnimPlay = false; 0");

    prv_click_button(con, "tab:3");
    prv_frames(con, 1);

    // A question over the tour has the arrow keys and the presses
    (void)prv_js(con,
                 "st.sfxDirty = true; globalThis.changes = ['sfx.json'];"
                 "dev.fileChanges = () => changes.splice(0); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "true");
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/7 MAPS");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_click_button(con, "tour:next");
    DTR_ASSERT_EQ_STR(prv_tour(con), "1/7 MAPS");

    prv_close(con);
    DTR_PASS();
}

/*
 * F2, and a double press on a row, rename on the code tab and the map tab as
 * they do on the others, and Ctrl+D duplicates what F2 renames.
 */
static void test_rename_and_duplicate_keys(void)
{
    dtr_console_t *con = prv_open();
    const char    *asked =
        "[fileOps.fileOpOpen(), fileOps.fileOpPath(), st.fname, st.buf.length].join()";
    int pos[2];
    int rect[4];

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/notes"));
    prv_save("notes/a.txt", "one\n");
    (void)prv_js(con, "filesPane.filesChanged(); st.filesOpen = ['notes']; 0");
    prv_frames(con, 2);

    // In the code F2 renames the file shown, whether FILES is there or not
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, asked), "true,src/main.ts,src/main.ts,10");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, asked), "true,src/main.ts,src/main.ts,10");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_ctrl(con, SDL_SCANCODE_B);
    prv_frames(con, 1);

    // The second press of a double one renames the row
    prv_click_file(con, "notes/a.txt");
    prv_file_row(con, "notes/a.txt", pos);
    prv_move(con, pos[0], pos[1]);
    prv_press_nth(con, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, asked), "true,notes/a.txt,notes/a.txt,2");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    // ... a folder too, which stays as the first press left it, and F2 then means it
    prv_click_file(con, "notes");
    prv_press_nth(con, 1);
    prv_file_row(con, "notes", pos);
    prv_move(con, pos[0], pos[1]);
    prv_press_nth(con, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, asked), "true,notes,notes/a.txt,2");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.filesOpen.includes('notes')"), "true");
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, asked), "true,notes,notes/a.txt,2");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    // ... but not cart.json, which has one name
    prv_click_file(con, "cart.json");
    prv_file_row(con, "cart.json", pos);
    prv_move(con, pos[0], pos[1]);
    prv_press_nth(con, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fileOps.fileOpOpen(), st.fname].join()"), "false,cart.json");

    // Ctrl+D copies the line in the code, and the file in the tree
    prv_click_file(con, "notes/a.txt");
    prv_ctrl(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf.join('+')"), "one+one+");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_O);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_D);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname, st.buf.join('+')].join()"), "notes/a-copy.txt,one+");

    // On the map, the layer
    prv_map_tab(con);
    prv_frames(con, 2);
    (void)prv_js(con, "map.set(2, 2, 5, 0); 0");
    prv_ctrl(con, SDL_SCANCODE_D);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.layers().length, map.get(2, 2, 1)].join()"), "2,5");
    // ... not while a stroke goes on, which stays on its layer
    prv_area(con, "mapView", rect);
    prv_move(con, rect[0] + 100, rect[1] + 100);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_D);
    prv_tap(con, SDL_SCANCODE_LEFTBRACKET);
    DTR_ASSERT_EQ_STR(prv_js(con, "[map.layers().length, st.mapLayer].join()"), "2,1");
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    // Ctrl and an arrow go to the layer below and above, as [ and ] do, and leave the view
    (void)prv_js(con, "globalThis.camWas = st.mapCamY; 0");
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapLayer, st.mapCamY === camWas].join()"), "0,true");
    prv_ctrl(con, SDL_SCANCODE_UP);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapLayer, st.mapCamY === camWas].join()"), "1,true");
    // ... and a map with as many as it can have says so
    (void)prv_js(con, "while (map.addLayer('x') >= 0); 0");
    prv_ctrl(con, SDL_SCANCODE_D);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg.startsWith('A map has at most')"), "true");

    prv_close(con);
    DTR_PASS();
}

// The list of names under the caret: how many, the first of them, and the one chosen
#define COMPLETION                                                                                 \
    "(() => { const c = completion(); return [c.names.length, c.names[0], c.names[c.at]].join();"  \
    " })()"

// Ctrl+Space lists the names that go on from what is typed, until one is taken or the caret moves
static void test_code_completion(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "st.buf.push('repaint();'); st.cy = 2; st.cx = 0; 0");
    prv_type(con, "sc");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join()"), "score");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[2], st.cx].join()"), "-1,score,5");

    // Typing on makes the list shorter, and closes it when no name is left
    prv_type(con, " re");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join()"), "repaint,resetScore");
    prv_type(con, "s");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join()"), "resetScore");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.length"), "2");
    prv_type(con, "st");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[2]].join()"), "-1,score rest");

    // The caret going through the name closes it too, and so does another thing with the keys
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "0");
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "0");
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");

    prv_close(con);
    DTR_PASS();
}

// A dot after a part of the API lists what it has, with the arguments of each
static void test_complete_the_api(void)
{
    dtr_console_t *con = prv_open();
    int            all;
    int            pos_x;
    int            pos_y;

    (void)prv_js(con, "st.cy = 2; st.cx = 0; 0");
    prv_type(con, "gfx");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.slice(0, 3).join()"), "cls,pset,pget");
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().calls.join()"), "gfx.cls(col?)");
    all = atoi(prv_js(con, "completion().names.length"));
    DTR_ASSERT(all > 40);

    // More than show: the one before the first is the last, and the list scrolls to it
    prv_tap(con, SDL_SCANCODE_UP);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_INT(atoi(prv_js(con, "completion().at")), all - 1);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_frames(con, 1);
    prv_type(con, "SP");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, COMPLETION), "4,spr,spr");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, COMPLETION), "4,spr,sprBatch");
    // The name takes the case it has
    prv_tap(con, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[2], st.cx].join()"),
                      "-1,gfx.sprBatch,12");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[2]"), "gfx.SP");

    // A press on a name takes it, and is not the code's
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    pos_x = atoi(prv_js(con, "completionAt().rows.x + 8"));
    pos_y = atoi(prv_js(con, "completionAt().rows.y + uikit.size.line * 2 + 4"));
    prv_click(con, pos_x, pos_y);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[2], st.cy].join()"), "-1,gfx.sprRot,2");

    // All of the name is there: Enter is a new line
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, COMPLETION), "1,sprRot,sprRot");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[2], st.cy].join()"), "-1,gfx.sprRot,3");

    // Not in a comment, nor in text, nor after a name that the file has for a thing of its own
    prv_type(con, "// the map");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");
    (void)prv_js(con, "st.buf[3] = \"'map'\"; st.cx = 4; 0");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, st.buf[3]].join()"), "-1,'map.'");
    (void)prv_js(con, "st.buf[3] = 'for (const key of keys) key'; st.cx = st.buf[3].length; 0");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");
    // ... until it is asked for
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT(atoi(prv_js(con, "completion().names.length")) > 40);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");

    // On the last line that shows the list is over the line
    (void)prv_js(con,
                 "st.buf = Array(200).fill(''); st.cy = 199; st.cx = 0; st.oy = st.targetOy = 190;"
                 "st.invalidateCaches(); 0");
    prv_frames(con, 2);
    prv_type(con, "gfx");
    prv_type(con, ".");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { const { box, rows } = completionAt();"
                             " const { edit } = codeShell();"
                             " return [box.y >= edit.y, box.y + box.h <= edit.y + edit.h,"
                             " rows.y + rows.h <= box.y + box.h].join(); })()"),
                      "true,true,true");

    prv_close(con);
    DTR_PASS();
}

// What is typed in full stays as it is, and the list keeps out of the way of other keys
static void test_complete_keeps_out(void)
{
    dtr_console_t *con = prv_open();

    // S comes after SPACE in the API
    (void)prv_js(con, "st.cy = 2; st.cx = 0; 0");
    prv_type(con, "key");
    prv_type(con, ".");
    prv_type(con, "S");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names[completion().at]"), "S");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[2], st.cy].join()"), "key.S,3");

    // A name of the file's own that is there already, and one that is only begun
    (void)prv_js(con, "st.buf.push('lamp(); lamps();'); 0");
    prv_type(con, "lam");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join()"), "lamp,lamps");
    prv_type(con, "mp");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, COMPLETION), "2,lamp,lamp");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[3], st.cy].join()"), "lamp,4");

    // Ctrl+Tab goes to the other file, and Shift+Tab takes an indent away
    (void)prv_js(con, "fileio.writeText('src/two.ts', 'two\\n'); openFile('src/two.ts'); 0");
    prv_type(con, "gfx");
    prv_type(con, ".");
    prv_ctrl(con, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fname === 'src/two.ts', completion().at, st.buf[4]].join()"),
                      "false,-1,");
    prv_ctrl(con, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "gfx.two");
    (void)prv_js(con, "st.buf[0] = '  map'; st.cx = 5; 0");
    prv_type(con, ".");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_TAB);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[0], completion().at].join()"), "map.,-1");

    // Another tab was shown: the list does not come back with the code
    prv_type(con, "x");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "0");
    (void)prv_js(con, "st.activeTab = config.TAB_SPRITES; 0");
    prv_frames(con, 3);
    (void)prv_js(con, "st.activeTab = config.TAB_CODE; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "-1");

    // A name taken is not left selected, so that the next character goes after it
    (void)prv_js(con,
                 "st.buf = ['lam', 'lampGlow']; st.cy = 0; st.cx = 3; st.anchor = { x: 0, y: 0 };"
                 "st.invalidateCaches(); 0");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_type(con, ";");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "lampGlow;");

    // The code in a template is code
    (void)prv_js(con, "st.buf = ['a = `${map}`']; st.cx = 10; st.invalidateCaches(); 0");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().at"), "0");

    prv_close(con);
    DTR_PASS();
}

// A call to the API shows its arguments, with the one that the caret is at
static void test_call_hint(void)
{
    const char    *hint = "callHint().join(' | ')";
    dtr_console_t *con  = prv_open();
    int            before;

    // Nothing orange is under the hint: it is over the line
    (void)prv_js(con, "st.buf.splice(0, 2, '', ''); st.cy = 2; st.cx = 0; 0");
    prv_type(con, "gfx.pset");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(>x?, y?, col?)");
    prv_type(con, "1");
    prv_type(con, ",");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(x?, >y?, col?)");

    // One call in another: the inner one while the caret is in it. A function of the cart's
    // own has nothing to show, and the outer call comes back after it
    prv_type(con, "math.flr");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "callHint()[0].startsWith('math.flr(>')"), "true");
    prv_type(con, ")");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(x?, >y?, col?)");
    prv_type(con, " + own");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    prv_type(con, ")");
    prv_type(con, ",");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(x?, y?, >col?)");

    // The caret goes through the arguments, over a new line too, and out of the call
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, callHint()].join()"), "3,gfx.pset(x?, y?, >col?)");
    (void)prv_js(con, "st.cy = 2; st.cx = 10; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(>x?, y?, col?)");
    (void)prv_js(con, "st.cx = 3; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    // Back in it nothing shows until it is asked for, and Esc puts it away
    (void)prv_js(con, "st.cx = 9; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    before = prv_count_colour(con, prv_role(con, "focus")); // the argument
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.pset(>x?, y?, col?)");
    DTR_ASSERT(prv_count_colour(con, prv_role(con, "focus")) > before);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    DTR_ASSERT_EQ_INT(prv_count_colour(con, prv_role(con, "focus")), before);

    // A comma in quotes is text: the hint does not come up for it, and stays when it is up
    (void)prv_js(con,
                 "st.buf = ['', '', 'gfx.print(\\'a', 'gfx.cls(1)']; st.cy = 2; st.cx = 12;"
                 "st.invalidateCaches(); 0");
    prv_type(con, ",");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    prv_type(con, "'");
    prv_type(con, ",");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "gfx.print(text, >x?, y?, col?, scale?)");
    // Another call that the caret comes to is not the one it was up for
    (void)prv_js(con, "st.buf[2] += ')'; st.cy = 3; st.cx = 9; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");

    // An indent taken away moves the call, and the hint with it
    (void)prv_js(con,
                 "st.buf = ['const map = new Map();', '', '  gfx.spr']; st.cy = 2; st.cx = 9;"
                 "st.invalidateCaches(); 0");
    prv_type(con, "(");
    prv_chord(con, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_TAB);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[2], callHint()[0].slice(0, 13)].join()"),
                      "gfx.spr(),gfx.spr(>idx?");
    // In the call too a map of the file's own is not the API's
    prv_type(con, "map.get");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    prv_type(con, ")");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "callHint().length"), "1");
    // Scrolled out of view it does not take the Esc of something else
    (void)prv_js(con,
                 "st.buf.push(...Array(200).fill('')); st.oy = st.targetOy = 100;"
                 "st.anchor = { x: 0, y: 2 }; 0");
    prv_frames(con, 2);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "String(st.anchor)"), "null");

    // With the list open too, Esc shuts the list alone
    (void)prv_js(con, "st.buf = ['', '', '']; st.cy = 2; st.cx = 0; st.invalidateCaches(); 0");
    prv_frames(con, 1);
    prv_type(con, "gfx.cls");
    prv_type(con, "(");
    prv_type(con, "math");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, callHint()].join()"), "0,gfx.cls(>col?)");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[completion().at, callHint()].join()"), "-1,gfx.cls(>col?)");

    // Not in a comment, nor for a map of the file's own, nor after another tab was shown
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 2);
    (void)prv_js(con, "st.activeTab = config.TAB_CODE; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    (void)prv_js(con,
                 "st.buf = ['// gfx.cls', 'const map = new Map();', 'map.set'];"
                 "st.cy = 0; st.cx = 10; st.invalidateCaches(); 0");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");
    (void)prv_js(con, "st.cy = 2; st.cx = 7; 0");
    prv_type(con, "(");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hint), "");

    prv_close(con);
    DTR_PASS();
}

/** The place the API HELP column shows, and the argument of it that is lit. */
static const char *prv_api_shown(dtr_console_t *con)
{
    return prv_js(con, "[apiShown().place, apiShown().now].join(':')");
}

/** Put the caret in a line of the code, and wait until the API HELP column has looked at it. */
static void prv_api_caret(dtr_console_t *con, int row, int col)
{
    char code[64];

    snprintf(code, sizeof(code), "st.cy = %d; st.cx = %d; 0", row, col);
    (void)prv_js(con, code);
    prv_frames(con, 8);
}

/** The API HELP column: it follows the caret, its links and its search go elsewhere, and it folds.
 */
static void test_api_help(void)
{
    dtr_console_t *con = prv_open();
    int            rect[4];
    int            lit;

    // The folder that the settings are kept in
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));

    // Nothing to explain yet
    (void)prv_js(con,
                 "st.buf = ['', 'gfx.print(\\'a\\', math.flr(x), own(2))', 'key.UP; sprite(1)',"
                 "  'function _update(dt) {}', 'cx.map.get(1); cx._draw()', '// done'];"
                 "st.cy = 0; st.cx = 0; st.invalidateCaches(); 0");
    prv_frames(con, 8);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), ":-1");

    // It shows what the caret is on once the caret rests: at neither end of a name is it off it
    (void)prv_js(con, "st.cy = 1; st.cx = 4; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), ":-1");
    prv_frames(con, 6);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.print:-1");
    prv_api_caret(con, 1, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx:-1");
    prv_api_caret(con, 1, 9);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.print:-1");
    // ... or the call that it is in, with the argument lit
    lit = prv_count_colour(con, prv_role(con, "on")); // what is on
    prv_api_caret(con, 1, 10);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.print:0");
    DTR_ASSERT(prv_count_colour(con, prv_role(con, "on")) > lit);
    prv_api_caret(con, 1, 24);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "math.flr:0");
    // A function of the cart's own is not explained, and the call around it is
    prv_api_caret(con, 1, 32);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.print:2");
    prv_api_caret(con, 2, 5);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "key.UP:-1");
    // Where there is nothing of the API, what was shown stays
    prv_api_caret(con, 2, 11);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "key.UP:-1");
    prv_api_caret(con, 3, 12);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "_update:-1");
    prv_api_caret(con, 4, 9);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "_update:-1");
    prv_api_caret(con, 4, 4);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "_update:-1");
    prv_api_caret(con, 4, 21);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "_update:-1");

    // A press on another of its group shows that one, until the caret comes to something else
    prv_api_caret(con, 1, 5);
    prv_click_button(con, "api:4:1");
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.textWidth:-1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[String(uikit.focus()), st.cy, st.cx].join()"), "null,1,5");
    prv_type(con, "x");
    prv_frames(con, 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[1].slice(0, 10)"), "gfx.pxrint");
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.textWidth:-1");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_frames(con, 8);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.print:-1");
    // ... and one on a part, all of that
    prv_click_button(con, "api:6:1");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "map:-1");
    // The wheel moves the page, and not the code; another page starts at its top
    prv_area(con, "api:3:0", rect);
    prv_move(con, rect[0] + 4, rect[1] + 4);
    prv_frames(con, 1);
    prv_wheel(con, -3.0f);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[uikit.scrollPos('api:page') > 0, st.targetOy].join()"),
                      "true,0");
    prv_api_caret(con, 1, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx:-1");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.scrollPos('api:page')"), "0");
    prv_api_caret(con, 2, 5);

    // While names are listed it is the one chosen, at once
    (void)prv_js(con, "st.cy = 5; st.cx = 7; 0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_type(con, "gfx");
    prv_type(con, ".");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.cls:-1");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.pset:-1");
    prv_tap(con, SDL_SCANCODE_ESCAPE);

    // The field looks through all of it: the arrows choose, and Enter shows one
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf[6], apiShown().found].join()"),
                      "gfx.,gfx.circ,gfx.circfill");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.circfill:-1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[apiShown().found.length, String(uikit.focus()), st.cy].join()"),
                      "0,null,6");
    // A press shows one too, and Esc leaves it all as it was
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_frames(con, 1);
    prv_area(con, "api:list", rect);
    prv_click(con, rect[0] + 20, rect[1] + 4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.circ:-1");
    prv_click_button(con, "api:search");
    prv_type(con, "zzz");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.emptyShown().join()"), "Nothing for \"zzz\"");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[apiShown().place, uikit.emptyShown().length].join()"),
                      "gfx.circ,0");
    // A press under what is found takes no keys, and Esc clears a text that was there before
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_frames(con, 1);
    prv_area(con, "api:list", rect);
    prv_click(con, rect[0] + 20, rect[1] + rect[3] - 10);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[apiShown().found.length, String(uikit.focus())].join()"),
                      "2,null");
    prv_click_button(con, "api:search");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "apiShown().found.length"), "0");
    // The arrows do not choose under the help
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.helpOverlay"), "true");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    prv_click_button(con, "api:search");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.circ:-1");
    // A search that was left gives way to what the caret is on, and not to nothing
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_frames(con, 1);
    (void)prv_js(con, "uikit.setFocus(null); 0");
    prv_api_caret(con, 5, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "apiShown().found.length"), "2");
    prv_api_caret(con, 2, 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "[apiShown().found.length, apiShown().place].join()"),
                      "0,key.UP");
    // ... nor one that is being typed as the caret comes to rest
    (void)prv_js(con, "st.cy = 1; st.cx = 5; 0");
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.ci");
    prv_frames(con, 8);
    DTR_ASSERT_EQ_STR(prv_js(con, "[apiShown().found.length, apiShown().place].join()"),
                      "2,gfx.print");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    // A whole part chosen in the list has its page too
    (void)prv_js(con, "st.cy = 6; st.cx = 4; 0");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_type(con, "gf");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx:-1");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_click_button(con, "api:search");
    prv_type(con, "gfx.circ");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    // From the field too, Ctrl+S saves the file
    prv_click_button(con, "api:search");
    prv_ctrl(con, SDL_SCANCODE_S);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.dirty, String(uikit.focus())].join()"), "false,null");

    // Its arrow folds it away, which gives the code its room and is kept with the settings
    prv_click_button(con, "api:fold");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(
        prv_js(con,
               "[st.apiShut, codeShell().api.w === config.SIDE_SHUT_W,"
               " codeShell().text.x + codeShell().text.w + config.PANE_GAP === codeShell().api.x]"
               ".join()"),
        "true,true,true");
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"apiShut\":true") != NULL);
    prv_api_caret(con, 2, 5);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "gfx.circ:-1");
    // Back, it is at what the caret is on now
    prv_click_button(con, "unfold:right");
    prv_frames(con, 10);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.apiShut, apiShown().place].join()"), "false,key.UP");

    // A map of the file's own is not the API's
    (void)prv_js(con,
                 "st.buf = ['const map = new Map();', 'map.get(1)']; st.invalidateCaches(); 0");
    prv_api_caret(con, 1, 6);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "key.UP:-1");
    prv_api_caret(con, 1, 8);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "key.UP:-1");
    prv_api_caret(con, 1, 1);
    DTR_ASSERT_EQ_STR(prv_api_shown(con), "key.UP:-1");
    prv_close(con);

    // It opens folded if it was left so
    prv_save(".dithr/editor.json", "{\"apiShut\":true}");
    con = prv_open_written();
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.apiShut, codeShell().api.w].join()"), "true,14");
    prv_close(con);
    DTR_PASS();
}

// The names of the project's other files are listed with the file each is in
static void test_complete_other_files(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con,
                 "fileio.writeText('src/glow.ts', 'export const lampGlow = 3; // lampComment\\n');"
                 "fileio.writeText('lint.config.js', 'lampRule();'); filesPane.filesChanged();"
                 "st.cy = 2; st.cx = 0; 0");
    prv_frames(con, 1);
    prv_type(con, "lamp");
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join() + '|' + completion().notes.join()"),
                      "lampGlow|glow.ts");
    prv_tap(con, SDL_SCANCODE_ESCAPE);

    // A file that is written again is read again
    (void)prv_js(con, "fileio.writeText('src/glow.ts', 'export const lampLight = 3;\\n'); 0");
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_SPACE);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "completion().names.join()"), "lampLight");

    prv_close(con);
    DTR_PASS();
}

// How many frames the game of the host has run
static int prv_game_frames(const dtr_host_t *host)
{
    return (int)dtr_host_game(host)->frame_count;
}

// A pixel of a project's picture as 0xRRGGBB, and the picture's size; -1 when it is none
static long prv_picture_pixel(const char *rel, int pos_x, int pos_y, int size[2])
{
    char         path[1024];
    SDL_Surface *picture;
    uint8_t      red;
    uint8_t      green;
    uint8_t      blue;
    bool         done;

    snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, rel);
    picture = SDL_LoadPNG(path);
    if (picture == NULL) {
        return -1;
    }
    size[0] = picture->w;
    size[1] = picture->h;
    done    = SDL_ReadSurfacePixel(picture, pos_x, pos_y, &red, &green, &blue, NULL);
    SDL_DestroySurface(picture);
    return done ? ((long)red << 16) | ((long)green << 8) | (long)blue : -1;
}

// SET LABEL saves the picture the game shows as the cartridge's art, and names it in cart.json
static void test_set_label(void)
{
    // Left half one colour, right half another; the editor's test turns them round
    static const char game_js[]         = "globalThis.left = 1; globalThis.spot = 9999;\n"
                                          "export function _update() {\n"
                                          "    spot = Math.min(spot, sys.width() - 8);\n"
                                          "}\n"
                                          "export function _draw() {\n"
                                          "    gfx.cls(3 - left);\n"
                                          "    const w = sys.width() / 2;\n"
                                          "    gfx.rectfill(0, 0, w - 1, sys.height() - 1, left);\n"
                                          "}\n";
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const long      one = 0x080808;
    const long      two = 0x101010;
    dtr_host_t     *host;
    dtr_console_t  *editor;
    int             size[2] = {0, 0};
    dtr_graphics_t *gfx;
    int             wide;
    int             ran;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    prv_save("dist/main.js", game_js);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    // No game, no picture
    prv_host_ctrl(host, SDL_SCANCODE_7, false);
    prv_host_frames(host, 1);
    prv_host_click(host, "gameLabel");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[dev.savePicture('label.png'), dev.saveError()].join()"),
                      "false,No game is playing");
    DTR_ASSERT_EQ_INT(prv_file_len("label.png"), -1);

    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    prv_host_click(host, "gameLabel");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "label.png is now the art of the cartridge");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"label\": \"label.png\"") != NULL);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"title\": \"Score keeper\"") != NULL);
    DTR_ASSERT(prv_picture_pixel("label.png", 159, 179, size) == one);
    DTR_ASSERT(prv_picture_pixel("label.png", 160, 0, size) == two);
    DTR_ASSERT_EQ_INT(size[0], 320);
    DTR_ASSERT_EQ_INT(size[1], 180);

    // One that is there is asked about, and stays when the answer is no
    (void)prv_js(dtr_host_game(host), "left = 2; 0");
    prv_host_frames(host, 2);
    prv_host_click(host, "gamePause");
    prv_host_click(host, "gameLabel");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "tabAsk.tabAskOpen()"), "true");
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, "tabAsk.tabAskOpen()"), "false");
    DTR_ASSERT(prv_picture_pixel("label.png", 0, 0, size) == one);
    prv_host_click(host, "gameLabel");
    prv_host_frames(host, 1);
    prv_host_click(host, "tabSure:1");
    prv_host_frames(host, 1);
    DTR_ASSERT(prv_picture_pixel("label.png", 0, 0, size) == two);
    // What is laid over the game is not its picture, and the game still has it
    (void)dtr_gfx_overlay(dtr_host_game(host)->graphics);
    SDL_memset(dtr_host_game(host)->graphics->overlay->framebuffer, DTR_OVERLAY_WHITE, 320 * 180);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.savePicture('label.png')"), "true");
    DTR_ASSERT(prv_picture_pixel("label.png", 0, 0, size) == two);
    DTR_ASSERT(dtr_host_game(host)->graphics->overlay_used);

    // The file cart.json names is the one, in a folder that is not there yet
    prv_save("cart.json",
             "{ \"code\": \"dist/main.js\", \"label\": \"art/cover.png\", \"title\": \"T\" }\n");
    prv_host_watch(host);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    prv_host_click(host, "gameLabel");
    DTR_ASSERT(prv_picture_pixel("art/cover.png", 0, 0, size) == one);
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"label\": \"art/cover.png\"") != NULL);
    DTR_ASSERT(prv_picture_pixel("label.png", 0, 0, size) == two);

    // One that an export can't hold is not kept to, and one is named as the disk spells it
    prv_save("cart.json", "{ \"label\": \"build/cover.png\" }\n");
    (void)prv_js(editor, "fileio.removeText('label.png')");
    prv_host_click(host, "gameLabel");
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"label\": \"label.png\" }\n");
    prv_save("cart.json", "{ \"label\": \"Art/Cover.png\" }\n");
    prv_host_click(host, "gameLabel");
    prv_host_frames(host, 1);
    prv_host_click(host, "tabSure:1");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_file("cart.json"), "{ \"label\": \"art/cover.png\" }\n");

    // In its own window too the game stands still for the question
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.popOut(true)"), "true");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");
    prv_host_click(host, "gameLabel");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[tabAsk.tabAskOpen(), dev.pause()].join()"), "true,true");
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.pause()"), "false");
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.popOut(false)"), "false");
    prv_host_frames(host, 1);

    // A cart.json that can't be read stops it, with nothing written
    prv_save("cart.json", "{ \"label\": ");
    DTR_ASSERT_EQ_STR(prv_js(editor, "fileio.removeText('label.png')"), "true");
    prv_host_click(host, "gameLabel");
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.msg"), "Could not read cart.json");
    DTR_ASSERT_EQ_INT(prv_file_len("label.png"), -1);
    DTR_ASSERT_EQ_STR(
        prv_js(editor, "try { dev.savePicture('../label.png'); 'no' } catch (e) { e.name }"),
        "RangeError");
    dtr_host_destroy(host);

    // A screen larger than a label is made smaller, in its own shape
    prv_write_project("{\"code\": \"dist/main.js\", \"display\": "
                      "{\"width\": 640, \"height\": 480}}\n");
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    prv_save("dist/main.js", game_js);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_host_frames(host, 3);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "dev.savePicture('label.png')"), "true");
    DTR_ASSERT(prv_picture_pixel("label.png", 238, 359, size) == one);
    DTR_ASSERT(prv_picture_pixel("label.png", 241, 0, size) == two);
    DTR_ASSERT_EQ_INT(size[0], 480);
    DTR_ASSERT_EQ_INT(size[1], 360);
    dtr_host_destroy(host);

    // One that fills the tab draws a frame for the picture at its cart's size, paused or not,
    // and is shown on as it was
    prv_write_project("{\"code\": \"dist/main.js\", \"display\": {\"width\": 320, "
                      "\"height\": 180, \"scaleMode\": \"expand\"}}\n");
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    prv_save("dist/main.js", game_js);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_host_frames(host, 3);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_frames(host, 2);
    gfx = dtr_host_game(host)->graphics;
    DTR_ASSERT(gfx->width > 320);
    wide = gfx->width;
    ran  = prv_game_frames(host);
    // Its screen colours as it drew them last, which it draws otherwise at another size
    gfx->screen_pal[5] = 6;
    (void)prv_js(dtr_host_game(host),
                 "const draw = _draw; globalThis._draw = () => { draw(); gfx.pal(5, 7, 1); }; 0");
    prv_host_click(host, "gameLabel");
    DTR_ASSERT(prv_picture_pixel("label.png", 159, 179, size) == one);
    DTR_ASSERT(prv_picture_pixel("label.png", 160, 0, size) == two);
    DTR_ASSERT_EQ_INT(size[0], 320);
    DTR_ASSERT_EQ_INT(size[1], 180);
    // It did not run on: what its _update keeps on the screen is where it was
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "spot === sys.width() - 8"), "true");
    DTR_ASSERT_EQ_INT(gfx->screen_pal[5], 6);
    DTR_ASSERT_EQ_INT(gfx->width, wide);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(wide / 2) - 1], 1);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[wide / 2], 2);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran);
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "dev.savePicture('label.png')"), "true");
    DTR_ASSERT(prv_picture_pixel("label.png", 160, 0, size) == two);
    DTR_ASSERT_EQ_INT(size[0], 320);
    DTR_ASSERT_EQ_INT(gfx->width, wide);
    // A frame that throws gives no picture, and the tab shows the error
    (void)prv_js(dtr_host_game(host), "globalThis._draw = () => { throw new Error('no'); }; 0");
    prv_save("cart.json", "{\"code\": \"dist/main.js\", \"label\": \"art/other.png\"}\n");
    (void)prv_js(dtr_host_main(host), "labelArt.takeLabel(); 0");
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "st.msg"),
                      "Could not save art/other.png: The game stopped on an error");
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "dev.savePicture('art/other.png')"), "false");
    DTR_ASSERT_EQ_INT(prv_file_len("art/other.png"), -1);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_main(host), "game.gameState()"), "threw");
    dtr_host_destroy(host);
    DTR_PASS();
}

// PAUSE and STEP, the game standing still while it is not on screen, and the keys the editor
// keeps while the game has the keyboard
static void test_pause_and_step(void)
{
    static const char           game_js[] = "globalThis.f7 = 0; globalThis.esc = 0;\n"
                                            "globalThis.ones = 0;\n"
                                            "export function _update() {\n"
                                            "    if (key.btnp(key.F7)) f7++;\n"
                                            "    if (key.btnp(key.ESCAPE)) esc++;\n"
                                            "    if (key.btnp(key.NUM1)) ones++;\n"
                                            "}\n";
    const dtr_console_options_t options   = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    const char *state = "[game.gameState(), st.activeTab, dev.pause(), dev.gameFocused()].join()";
    dtr_host_t *host;
    dtr_console_t *editor;
    int            ran;

    prv_write_project(CART_JSON);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/dist"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/dist/main.js", game_js, sizeof(game_js) - 1));
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    // With no game, nothing to pause or step
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_tap(host, SDL_SCANCODE_F7);
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, dev.playing()].join()"), "0,false");

    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    DTR_ASSERT(prv_game_frames(host) > 0);

    // While it plays F7 is the game's
    prv_host_tap(host, SDL_SCANCODE_F7);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "f7"), "1");

    // Esc takes the keyboard back, and the game, which does not see it, goes on
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    ran = prv_game_frames(host);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,false");
    DTR_ASSERT(prv_game_frames(host) > ran);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "esc"), "0");
    dtr_host_set_focus(host, host->game);

    // F6 pauses it from the game too, which keeps the keyboard; F7 is then a frame each time
    prv_host_tap(host, SDL_SCANCODE_F6);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,6,true,true");
    ran = prv_game_frames(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran);
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);
    prv_host_tap(host, SDL_SCANCODE_F7);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran + 1);
    prv_host_tap(host, SDL_SCANCODE_F7);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran + 2);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "f7"), "1");
    // STEP does the same, and RESUME lets it go on with the keyboard
    prv_host_click(host, "gameStep");
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran + 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,6,true,false");
    prv_host_click(host, "gamePause");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    DTR_ASSERT(prv_game_frames(host) > ran + 3);

    // The keys of the tabs are the editor's, and neither the game nor the code gets the number.
    // Off its tab the game stands still; back on it it goes on, with the keyboard
    prv_host_ctrl(host, SDL_SCANCODE_1, false);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,0,true,false");
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.buf[0], st.dirty].join()"), "// score keeper,false");
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "ones"), "0");
    ran = prv_game_frames(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran);
    prv_host_ctrl(host, SDL_SCANCODE_7, false);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    DTR_ASSERT(prv_game_frames(host) > ran);
    // Without Ctrl the number is the game's
    prv_host_tap(host, SDL_SCANCODE_1);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "ones"), "1");

    // Paused by hand it is still paused on coming back
    prv_host_click(host, "gamePause");
    prv_host_click(host, "tab:3");
    prv_host_click(host, "tab:6");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,6,true,false");
    // F6 on another tab shows the game and lets it go on
    prv_host_ctrl(host, SDL_SCANCODE_3, false);
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    // ... and F7 shows it a frame on, paused
    prv_host_ctrl(host, SDL_SCANCODE_3, false);
    prv_host_frames(host, 1);
    ran = prv_game_frames(host);
    prv_host_tap(host, SDL_SCANCODE_F7);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,6,true,false");
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran + 1);

    // Under the help it stands still, and goes on once that is shut
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_click(host, "help");
    prv_host_frames(host, 1);
    ran = prv_game_frames(host);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_INT(prv_game_frames(host), ran);
    prv_host_tap(host, SDL_SCANCODE_F1);
    prv_host_frames(host, 2);
    DTR_ASSERT(prv_game_frames(host) > ran);
    // ... with the keyboard, which is no longer taken back once it goes on
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,false");

    // F5 runs no more of the game that was paused: not a frame, and so nothing it would save
    prv_host_tap(host, SDL_SCANCODE_F6);
    (void)prv_js(dtr_host_game(host),
                 "cart.delete('late');"
                 "globalThis._update = () => { cart.save('late', 'yes'); }; 0");
    prv_host_tap(host, SDL_SCANCODE_F5);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "String(cart.load('late'))"), "undefined");

    // F5 plays a paused game from the start, not paused, and Shift+F5 stops it from the game
    prv_host_click(host, "gamePause");
    prv_host_frames(host, 1);
    dtr_host_set_focus(host, host->game);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,6,false,true");
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "ones"), "0");
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LSHIFT, 0);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LSHIFT, 0);
    DTR_ASSERT_NULL(dtr_host_game(host));

    // In its own window it plays on whatever the tab, and Ctrl+1 is the game's. So is Esc, which
    // brings up the cart's own pause screen as it does in the player
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.popOut(true)"), "true");
    prv_host_ctrl(host, SDL_SCANCODE_3, false);
    prv_host_tap(host, SDL_SCANCODE_F5);
    prv_host_frames(host, 1);
    ran = prv_game_frames(host);
    prv_host_frames(host, 3);
    DTR_ASSERT(prv_game_frames(host) > ran);
    dtr_host_set_focus(host, host->game);
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(dtr_host_game(host)->paused);
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(!dtr_host_game(host)->paused);
    prv_host_ctrl(host, SDL_SCANCODE_1, false);
    DTR_ASSERT_EQ_STR(prv_js(dtr_host_game(host), "ones"), "1");
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,2,false,true");
    // F6 pauses it there too, and leaves the tab; going on it is not given the keyboard
    prv_host_tap(host, SDL_SCANCODE_F6);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "paused,2,true,true");
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_host_tap(host, SDL_SCANCODE_F6);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(editor, state), "playing,2,false,false");

    dtr_host_destroy(host);
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/dist/main.js");
    DTR_PASS();
}

/*
 * Ctrl+R plays and Ctrl+. stops, as F5 and Shift+F5 do. With Shift they are
 * not the game's: Ctrl+Shift+R is the map's.
 */
static void test_second_play_keys(void)
{
    const dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_host_t    *host;
    dtr_console_t *editor;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    prv_host_frames(host, 3);

    prv_give_map(editor);
    prv_host_ctrl(host, SDL_SCANCODE_4, false);
    prv_host_ctrl(host, SDL_SCANCODE_R, true);
    prv_host_frames(host, 1);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "tabAsk.tabAskOpen()"), "true");
    prv_host_tap(host, SDL_SCANCODE_ESCAPE);

    // Ctrl with Alt is AltGr, which types
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_RALT, 0);
    prv_host_ctrl(host, SDL_SCANCODE_R, false);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_RALT, 0);
    prv_host_frames(host, 1);
    DTR_ASSERT_NULL(dtr_host_game(host));

    prv_host_ctrl(host, SDL_SCANCODE_R, false);
    prv_host_frames(host, 1);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_INT(host->focus, host->game);
    DTR_ASSERT_EQ_STR(prv_js(editor, "st.activeTab"), "6");

    // On another tab, where the editor has the keys. The keys do nothing else there
    prv_host_click(host, "tab:0");
    prv_host_ctrl(host, SDL_SCANCODE_PERIOD, true);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    prv_host_ctrl(host, SDL_SCANCODE_PERIOD, false);
    prv_host_frames(host, 1);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT_EQ_STR(prv_js(editor, "[st.activeTab, st.buf[0], st.dirty].join()"),
                      "0,// score keeper,false");

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The FONT tab
// ------------------------------------------------------------------

// A cart with no font, and one with two
#define FONTLESS "{\n  \"code\": \"dist/main.js\"\n}\n"
#define FONTED                                                                                     \
    "{\n  \"code\": \"dist/main.js\",\n  \"fonts\": [\"fonts/talk.json\", \"big.json\"]\n}\n"
// A font 4 high with an i, an n and a capital N
#define TALK_JSON                                                                                  \
    "{\"name\": \"talk\", \"height\": 4, \"baseline\": 3, \"letters\": {"                          \
    "\"i\": {\"width\": 1, \"rows\": \"80 80 80 00\"}, "                                           \
    "\"n\": {\"width\": 3, \"rows\": \"00 c0 a0 00\"}, "                                           \
    "\"N\": {\"width\": 4, \"rows\": \"90 d0 b0 00\"}}}\n"
#define BIG_JSON                                                                                   \
    "{\"name\": \"big\", \"height\": 6, \"letters\": {\"A\": {\"width\": 2, "                      \
    "\"rows\": \"c0 c0 c0 c0 c0 c0\"}}}\n"

// The letter shown as the font has it: its width, and its rows in hex
#define LETTER_NOW                                                                                 \
    "((l) => l ? l.width + ':' + l.rows.map((row) => (row >>> 24).toString(16)).join(' ') : "      \
    "'none')(fonts.lettersOf(fontData.chosenFont(), st.fontStyle).get(st.fontChar))"
#define FONT_NOW(field) "String(fontData.chosenFont()." field ")"
#define FONT_LIST                                                                                  \
    "fontData.fontList().map((one) => (one.font ? one.font.name : '-') + (one.live ? '' : '!'))"   \
    ".join()"

// Show the FONT tab of a cart with `talk` and `big`
static dtr_console_t *prv_open_fonts(void)
{
    dtr_console_t *con;

    prv_write_project(FONTED);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/fonts"));
    prv_save("fonts/talk.json", TALK_JSON);
    prv_save("big.json", BIG_JSON);
    con = prv_open_written();
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 2);
    return con;
}

static void prv_close_fonts(dtr_console_t *con)
{
    prv_close(con);
    prv_remove_project_dir("fonts");
    prv_remove_project_dir("big.json");
}

/*
 * GO TO finds what the other tabs have: fonts, maps and the objects on them, sounds and
 * patterns, and a sprite, a sound and a pattern by number. The objects of one name on a
 * map are one row, which Right opens and Left shuts
 */
static void test_goto_tabs(void)
{
    dtr_console_t *con   = prv_open_fonts();
    const char    *rows  = "gotoPop.shownGoto().rows.join('|')";
    const char    *count = "gotoPop.shownGoto().count";
    const char    *where = "[st.activeTab, gotoPop.gotoOpen()].join()";
    int            list[4];
    int            line;

    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    (void)prv_js(con,
                 "['bell', 'door', 'bell', 'bell'].forEach((name, at) => map.addObject(1, "
                 "{ name, x: 8 + at * 16, y: 8 * at, w: 8, h: 8 })); "
                 "sfxData.sfxNames[5] = 'bell'; musNames[2] = 'bell tune'; st.mapLayer = 0; 0");
    prv_frames(con, 2);

    // The whole name first, the tab further left first: the map's bells are one row
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "bell");
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "MAP + bell · 3 in default|SFX bell · sound 005|"
                      "MUSIC bell tune · pattern 002");
    DTR_ASSERT_EQ_STR(prv_js(con, count), "5");
    // Right opens it, a row for each, with its tile
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "MAP - bell · 3 in default|  bell · tile 1, 0|  bell · tile 5, 2|"
                      "  bell · tile 7, 3|SFX bell · sound 005|MUSIC bell tune · pattern 002");
    // Left, from a row of it, shuts it and chooses it, and the caret stays at the end
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().chosen"), "0");
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().text"), "bellx");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    // Left on a group that is shut has nothing to shut: it moves the caret
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_type(con, "x");
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().text"), "belxl");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_END);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "MAP + bell · 3 in default|SFX bell · sound 005|"
                      "MUSIC bell tune · pattern 002");
    // A press on its + opens it too
    prv_area(con, "goto:list", list);
    line = SDL_atoi(prv_js(con, "uikit.size.line"));
    prv_click(con, list[0] + 54, list[1] + (line / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[gotoPop.gotoOpen(), gotoPop.shownGoto().rows[0]].join()"),
                      "true,MAP - bell · 3 in default");
    // Enter on one of them shows it on the map, chosen on its layer
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.activeTab, gotoPop.gotoOpen(), st.mapLayer, st.mapObjSel].join()"),
        "3,false,1,2");

    // A sound, from another tab
    prv_ctrl(con, SDL_SCANCODE_1);
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "bell");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, gotoPop.gotoOpen(), st.sfxSel].join()"),
                      "4,false,5");
    // A pattern
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "tune");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "MUSIC bell tune · pattern 002");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.musSel].join()"), "5,2");
    // A font, and a map by its name
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "big");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "FONT big · big.json|CODE big.json · ");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fontPath].join()"), "1,big.json");
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "default");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "MAP default · map");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, where), "3,false");

    // A number: a line, a sprite, a sound and a pattern, by the names they have
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "2");
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "CODE line 2 · main.ts|SPRITES sprite 2 · |SFX sound 002 · |"
                      "MUSIC bell tune · pattern 002");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel].join()"), "2,2");

    // Before anything is typed: where it went, the last first, an object with its map
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "SPRITES sprite 2 · |MAP default · map|FONT big · big.json|"
                      "MUSIC bell tune · pattern 002|SFX bell · sound 005|"
                      "MAP bell · default, tile 5, 2");
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().chosen"), "0");
    // As they are now: a sound with no name is its number, an object taken away is gone
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    (void)prv_js(con, "sfxData.sfxNames[5] = ''; map.removeObject(1, 2); 0");
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "SPRITES sprite 2 · |MAP default · map|FONT big · big.json|"
                      "MUSIC bell tune · pattern 002|SFX sound 005 · ");
    // Going to one again puts it first
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, where), "3,false");
    // Eight are kept
    for (int at = 3; at <= 8; at++) {
        char digit[2] = {(char)('0' + at), '\0'};

        prv_ctrl(con, SDL_SCANCODE_P);
        prv_type(con, digit);
        prv_tap(con, SDL_SCANCODE_DOWN);
        prv_tap(con, SDL_SCANCODE_RETURN);
    }
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, rows),
                      "SPRITES sprite 8 · |SPRITES sprite 7 · |SPRITES sprite 6 · |"
                      "SPRITES sprite 5 · |SPRITES sprite 4 · |SPRITES sprite 3 · |"
                      "MAP default · map|SPRITES sprite 2 · ");
    // Enter goes to the last
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel, gotoPop.gotoOpen()].join()"),
                      "2,7,false");
    // A group is kept as its first object; of two things of one name, the one gone to
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "bell");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_save("src/twin.ts", "interface Ring {}\ninterface Ring {}\n");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "ring");
    DTR_ASSERT_EQ_STR(prv_js(con, rows), "CODE Ring · twin.ts:1|CODE Ring · twin.ts:2");
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_ctrl(con, SDL_SCANCODE_P);
    DTR_ASSERT_EQ_STR(prv_js(con, "gotoPop.shownGoto().rows.slice(0, 2).join('|')"),
                      "CODE Ring · twin.ts:2|MAP bell · default, tile 1, 0");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_remove_project_dir("src/twin.ts");

    prv_close_fonts(con);
    DTR_PASS();
}

/*
 * BACK and FORWARD: a jump, or another tab, leaves a mark where it left from.
 * Alt+Left goes back to it as it was, and Alt+Right forward again, until a new jump
 */
static void test_way_back(void)
{
    dtr_console_t *con   = prv_open();
    const char    *back  = "wayBack.shownWay().back.join('|')";
    const char    *ahead = "wayBack.shownWay().forward.join('|')";
    const char    *code  = "[st.activeTab, st.cy, st.cx].join()";
    const char    *mapView =
        "[st.activeTab, st.mapZoom, st.mapCamX, st.mapCamY, st.mapLayer, st.mapObjSel].join()";
    char *view;
    int   area[4];

    DTR_ASSERT_EQ_STR(prv_js(con, back), "");
    (void)prv_js(con, "st.cy = 0; st.cx = 3; 0");
    prv_frames(con, 1);
    // Ctrl+G is a jump; the caret moved after it is not
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "6");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, back), "CODE src/main.ts:1");
    // Another tab is, from the line the caret had
    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprSel = 5; 0");
    prv_ctrl(con, SDL_SCANCODE_5);
    DTR_ASSERT_EQ_STR(prv_js(con, back), "SPRITES sprite 5|CODE src/main.ts:7|CODE src/main.ts:1");

    // Back, as it was, and back again, with where it came from ahead
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sprSel].join()"), "2,5");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "0,6,0");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "0,0,3");
    DTR_ASSERT_EQ_STR(prv_js(con, ahead), "CODE src/main.ts:7|SPRITES sprite 5|SFX sound 000");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Nowhere to go back to");
    // The arrow went back, and did not move the caret too
    DTR_ASSERT_EQ_STR(prv_js(con, code), "0,0,3");
    // Forward again
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "0,6,0");
    // Left alone moves the caret again
    prv_tap(con, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy === 6 && st.cx === 0 ? 'still' : 'moved'"), "moved");

    // A new jump clears the way forward
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "2");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, ahead), "");
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownWay().back[0]"), "CODE src/main.ts:8");
    // The arrow on the top bar goes back too, and the other forward
    prv_area(con, "top:back", area);
    prv_click(con, area[0] + (area[2] / 2), area[1] + (area[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy"), "7");
    prv_area(con, "top:forward", area);
    prv_click(con, area[0] + (area[2] / 2), area[1] + (area[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy"), "1");

    // GO TO is a jump, and a map is gone back to with its view, layer and object
    prv_map_tab(con);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_O);
    (void)prv_js(con,
                 "map.addObject(1, { name: 'bell', x: 16, y: 8, w: 8, h: 8 }); "
                 "st.mapZoom = 2; st.mapCamX = 1; st.mapCamY = 1; st.mapLayer = 1; "
                 "st.mapObjSel = 0; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapLayer, st.mapObjSel].join()"), "1,0");
    view = SDL_strdup(prv_js(con, mapView));
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "resetScore");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.cy].join()"), "0,7");
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownWay().back[0]"), "MAP default");
    (void)prv_js(con, "st.mapCamX = 0; st.mapLayer = 0; st.mapObjSel = -1; 0");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, mapView), view);
    SDL_free(view);

    // A sound and a pattern are gone back to; a file that is gone is passed over
    prv_save("src/gone.ts", "let gone = 1;\n");
    (void)prv_js(con, "filesPane.filesChanged(); 0");
    prv_ctrl(con, SDL_SCANCODE_P);
    prv_type(con, "gone");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fname"), "src/gone.ts");
    prv_ctrl(con, SDL_SCANCODE_5);
    (void)prv_js(con, "st.sfxSel = 7; 0");
    prv_ctrl(con, SDL_SCANCODE_6);
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownWay().back.slice(0, 3).join('|')"),
                      "SFX sound 007|CODE src/gone.ts:1|MAP default");
    prv_remove_project_dir("src/gone.ts");
    (void)prv_js(con, "closeFile(st.openFiles.findIndex((f) => f.path === 'src/gone.ts')); 0");
    (void)prv_js(con, "st.sfxSel = 0; 0");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.sfxSel].join()"), "4,7");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.msg].join()"),
                      "3,A place passed over is gone");
    DTR_ASSERT_EQ_STR(prv_js(con, ahead), "SFX sound 007|MUSIC pattern 000");

    prv_close(con);
    DTR_PASS();
}

/*
 * The lists of BACK and FORWARD: a right press on an arrow shows its way, where you are
 * first, and a line of it goes as far. SEARCH's results, GO TO SPRITE and GO TO A LETTER
 * leave marks too
 */
static void test_way_lists(void)
{
    dtr_console_t *con     = prv_open();
    const char    *list    = "JSON.stringify(wayBack.shownList())";
    const char    *back    = "wayBack.shownWay().back.join('|')";
    const char    *ahead   = "wayBack.shownWay().forward.join('|')";
    const char    *lines[] = {"3", "5", "7"};
    int            area[4];
    int            row[4];

    // With nowhere to go, a right press shows nothing
    prv_area(con, "top:back", area);
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, list), "null");

    for (int at = 0; at < 3; at++) {
        prv_ctrl(con, SDL_SCANCODE_G);
        prv_type(con, lines[at]);
        prv_tap(con, SDL_SCANCODE_RETURN);
    }
    DTR_ASSERT_EQ_STR(prv_js(con, back),
                      "CODE src/main.ts:5|CODE src/main.ts:3|CODE src/main.ts:1");
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, list),
                      "{\"way\":\"back\",\"lines\":[\"CODE src/main.ts:7\",\"CODE src/main.ts:5\","
                      "\"CODE src/main.ts:3\",\"CODE src/main.ts:1\"]}");
    // The second line under the rule goes two back: the one stepped over is ahead
    prv_area(con, "top:wayList:3", row);
    prv_click(con, row[0] + (row[2] / 2), row[1] + (row[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.cy, wayBack.shownList()].join()"), "0,2,");
    DTR_ASSERT_EQ_STR(prv_js(con, back), "CODE src/main.ts:1");
    DTR_ASSERT_EQ_STR(prv_js(con, ahead), "CODE src/main.ts:5|CODE src/main.ts:7");

    // FORWARD's list, the next first
    prv_area(con, "top:forward", area);
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownList().lines.join('|')"),
                      "CODE src/main.ts:3|CODE src/main.ts:5|CODE src/main.ts:7");
    prv_area(con, "top:wayList:3", row);
    prv_click(con, row[0] + (row[2] / 2), row[1] + (row[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy"), "6");
    DTR_ASSERT_EQ_STR(prv_js(con, back),
                      "CODE src/main.ts:5|CODE src/main.ts:3|CODE src/main.ts:1");
    DTR_ASSERT_EQ_STR(prv_js(con, ahead), "");
    // Esc shuts a list and goes nowhere, and so does the line of where you are
    prv_area(con, "top:back", area);
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, wayBack.shownList()].join()"), "6,");
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    prv_area(con, "top:wayList:0", row);
    prv_click(con, row[0] + (row[2] / 2), row[1] + (row[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, wayBack.shownList()].join()"), "6,");
    // With the files folded away the list lies over the code: a click on it is the list's
    (void)prv_js(con, "fold.setShut(0, 'left', true); 0");
    prv_frames(con, 2);
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    prv_area(con, "top:wayList:2", row);
    prv_click(con, row[0] + (row[2] / 2), row[1] + (row[3] / 2));
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, wayBack.shownList()].join()"), "4,");
    (void)prv_js(con, "fold.setShut(0, 'left', false); 0");
    prv_chord(con, SDL_SCANCODE_LALT, SDL_SCANCODE_UNKNOWN, SDL_SCANCODE_RIGHT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy"), "6");
    // A list under the settings is shut when they close
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    (void)prv_js(con, "st.settingsOpen = true; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "st.settingsOpen = false; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, list), "null");
    // Over the help, Esc shuts the list and leaves the help
    prv_tap(con, SDL_SCANCODE_F1);
    prv_click_with(con, SDL_BUTTON_RIGHT, area[0] + 4, area[1] + 4);
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownList().way"), "back");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.helpOverlay, wayBack.shownList()].join()"), "true,");
    prv_tap(con, SDL_SCANCODE_ESCAPE);

    // A line of SEARCH's results is a jump
    prv_ctrl(con, SDL_SCANCODE_F);
    prv_type(con, "points");
    prv_frames(con, 20);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    prv_click_row(con, "search:list", 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cy"), "4");
    DTR_ASSERT_EQ_STR(prv_js(con, "wayBack.shownWay().back[0]"), "CODE src/main.ts:7");

    // So is GO TO SPRITE, from the sprite chosen
    prv_ctrl(con, SDL_SCANCODE_3);
    (void)prv_js(con, "st.sprSel = 3; 0");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprSel, wayBack.shownWay().back[0]].join()"),
                      "9,SPRITES sprite 3");
    prv_close(con);

    // ... and GO TO A LETTER, from the letter shown
    con = prv_open_fonts();
    (void)prv_js(con, "st.fontChar = 'b'; 0");
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "g");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontChar, wayBack.backMark().char].join()"), "g,b");

    prv_close_fonts(con);
    DTR_PASS();
}

// The middle of a pixel of the letter shown, on the canvas
static void prv_font_pos(dtr_console_t *con, int col, int row, int pos[2])
{
    char code[512];

    snprintf(code,
             sizeof(code),
             "(() => { const f = fontData.chosenFont(); const b = fontView.fontBoard("
             "fontLayout.canvasRect(fontLayout.fontShell(true).canvasPane), "
             "fonts.shownWidth(f, st.fontStyle, st.fontChar), f.height); "
             "return [b.x + %d * b.zoom + (b.zoom >> 1), b.y + %d * b.zoom + (b.zoom >> 1)]"
             ".join(' '); })()",
             col,
             row);
    DTR_ASSERT_EQ_INT(sscanf(prv_js(con, code), "%d %d", &pos[0], &pos[1]), 2);
}

// Press a button on one pixel of the letter, and let go on another
static void prv_font_drag(dtr_console_t *con, int button, const int from[2], const int to[2])
{
    int start[2];
    int end[2];

    prv_font_pos(con, from[0], from[1], start);
    prv_font_pos(con, to[0], to[1], end);
    prv_move(con, start[0], start[1]);
    prv_frames(con, 1);
    prv_button(con, button, true);
    prv_frames(con, 1);
    prv_move(con, end[0], end[1]);
    prv_frames(con, 1);
    prv_button(con, button, false);
    prv_frames(con, 2);
}

// Drag the green edge of the letter by some pixels of it
static void prv_font_edge(dtr_console_t *con, int cols, int by)
{
    int from[2];
    int next[2];
    int zoom;

    prv_font_pos(con, cols, 1, from);
    prv_font_pos(con, cols + 1, 1, next);
    zoom = next[0] - from[0];
    // Its edge is half a pixel before the middle of the first one outside it
    from[0] -= zoom / 2;
    prv_drag(con, from[0] + 1, from[1], from[0] + 1 + by * zoom, from[1]);
}

// A cart's first font, from nothing: named, drawn, saved, and what the game has of it
static void test_font_new(void)
{
    dtr_console_t *con = prv_open_project(FONTLESS);
    char          *text;

    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "");
    // The keys of a letter do nothing with none to draw
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_ctrl(con, SDL_SCANCODE_Z);

    // A name of dithr's own is refused, and said
    prv_press(con, "fontNone");
    prv_type(con, "mavee");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownNewFont().error"), "mavee is a name of dithr's own");
    for (int idx = 0; idx < 5; ++idx) {
        prv_tap(con, SDL_SCANCODE_BACKSPACE);
    }
    prv_type(con, "talk");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "shownNewFont()"), "null");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontPath, st.fontChar, st.fontDirty].join()"),
                      "fonts/talk.json,A,false");
    DTR_ASSERT(strstr(prv_file("cart.json"), "\"fonts\": [\"fonts/talk.json\"]") != NULL);

    // The left button draws, the right one erases, and each press is one step back
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "none");
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 1}, (int[]){0, 7});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 80 80 80 80 80 80 80 0 0");
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 4}, (int[]){4, 4});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 80 80 80 f8 80 80 80 0 0");
    prv_font_drag(con, SDL_BUTTON_RIGHT, (int[]){0, 1}, (int[]){0, 2});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 0 0 80 f8 80 80 80 0 0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 80 80 80 80 80 80 80 0 0");
    prv_ctrl(con, SDL_SCANCODE_Y);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 80 80 80 f8 80 80 80 0 0");
    // One erased to the last pixel is not a letter any more
    (void)prv_js(con, "st.fontChar = 'b'; 0");
    prv_frames(con, 1);
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){1, 1}, (int[]){1, 1});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 40 0 0 0 0 0 0 0 0");
    prv_font_drag(con, SDL_BUTTON_RIGHT, (int[]){1, 1}, (int[]){1, 1});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "none");
    // Escape gives up what a press draws
    {
        int pos[2];

        prv_font_pos(con, 2, 2, pos);
        prv_move(con, pos[0], pos[1]);
        prv_button(con, SDL_BUTTON_LEFT, true);
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 0 20 0 0 0 0 0 0 0");
        prv_tap(con, SDL_SCANCODE_ESCAPE);
        prv_frames(con, 1);
        prv_button(con, SDL_BUTTON_LEFT, false);
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "none");
    }

    // The editor draws with the font as it is drawn: the engine has each change
    (void)prv_js(con, "st.fontChar = 'A'; 0");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "gfx.font('talk'); [gfx.textWidth('A'), gfx.textHeight('A')].join()"), "5,10");
    // It is saved by itself, and by Ctrl+S
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontDirty"), "true");
    prv_autosaved(con);
    DTR_ASSERT(strstr(prv_file("fonts/talk.json"), "\"00 80 80 80 f8 80 80 80 00 00\"") != NULL);
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.msg, st.fontDirty].join()"), "Font talk saved,false");
    text = SDL_strdup(prv_file("fonts/talk.json"));
    DTR_ASSERT_NOT_NULL(text);
    // The step taken back was the last one on b
    DTR_ASSERT(strstr(text, "\"b\"") != NULL);

    // The editor keeps the text to try with the project, and reads its own file back as it wrote it
    (void)prv_js(con, "st.fontTry = 'Moo'; st.fontTryScale = 3; 0");
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    prv_frames(con, 2);
    prv_close(con);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.activeTab, st.fontTry, st.fontTryScale].join()"), "1,Moo,3");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.saveFontToDisk()"), "true");
    DTR_ASSERT_EQ_STR(prv_file("fonts/talk.json"), text);
    SDL_free(text);
    prv_close_fonts(con);
    DTR_PASS();
}

// A font that starts as a copy of one of dithr's own
static void test_font_from_a_copy(void)
{
    dtr_console_t *con = prv_open_project(FONTLESS);
    const char *shown  = "((ask) => [ask.name, ask.from && ask.from.size + ' ' + ask.from.family, "
                         "ask.error].join())(shownNewFont())";

    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 2);
    prv_press(con, "fontNone");
    prv_type(con, "talk");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "talk,,");
    // mavee has no xs: a size that the other has is the smallest there is
    prv_press(con, "fontNew:start:2");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "talk,md mavee mono,");
    prv_press(con, "fontNew:size:0");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "talk,xs mavee mono,");
    prv_press(con, "fontNew:start:1");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "talk,sm mavee,");
    prv_press(con, "fontNew:size:2");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), "talk,lg mavee,");
    prv_press(con, "fontNew:go");
    DTR_ASSERT_EQ_STR(prv_js(con, "shownNewFont()"), "null");

    // It has every letter, the bold, the slant and the widths, and its lines are on its letters
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"), "talk,fonts/talk.json");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "((f) => [f.height, f.mono, f.letters.size, f.bold.size, "
                             "f.italic !== null, f.letters.has('\\x7f')].join())"
                             "(fontData.chosenFont())"),
                      "15,0,95,95,true,false");
    for (int style = 0; style < 3; ++style) {
        char code[320];

        snprintf(code,
                 sizeof(code),
                 "((style, text) => { gfx.font('lg', 'mavee', style); const own = "
                 "gfx.textWidth(text); gfx.font('talk', style); const copy = gfx.textWidth(text); "
                 "gfx.font('sm'); return own === copy; })(['regular', 'bold', 'italic'][%d], "
                 "'Jumpy figs, 12!')",
                 style);
        DTR_ASSERT_EQ_STR(prv_js(con, code), "true");
    }
    // What is written is what is there, so there is nothing to save, and it is read back the same
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontDirty"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "((text) => fonts.fontText(fonts.readFont(text).font) === text)"
                             "(fileio.readText('fonts/talk.json'))"),
                      "true");

    // A mono one, from the pane's button, which is under the list. Esc makes none
    DTR_ASSERT_EQ_STR(prv_js(con, "areas['fontFonts:new'].y > areas['fontFonts:more'].y + 20"),
                      "true");
    prv_press(con, "fontFonts:new");
    prv_press(con, "fontNew:start:2");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[shownNewFont(), " FONT_LIST "].join()"), ",talk");
    prv_press(con, "fontFonts:new");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), ",,");
    prv_press(con, "fontNew:start:2");
    prv_press(con, "fontNew:go");
    DTR_ASSERT_EQ_STR(prv_js(con, shown), ",md mavee mono,Give it a name");
    prv_press(con, "fontNew:name");
    prv_type(con, "rows");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", " FONT_NOW("mono") "].join()"), "talk,rows,8");
    prv_close_fonts(con);
    DTR_PASS();
}

// What is done to one letter: its width, its tools, its keys and the buttons of LETTER
static void test_font_letter(void)
{
    dtr_console_t *con = prv_open_fonts();
    int            rect[4];

    (void)prv_js(con, "st.fontChar = 'n'; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "3:0 c0 a0 0");

    // The edge sets its width. What is cut off is back when it goes back before the button is up
    prv_font_edge(con, 3, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "4:0 c0 a0 0");
    prv_font_edge(con, 4, -2);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "2:0 c0 80 0");
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "3:0 c0 a0 0");
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "5:0 c0 a0 0");
    prv_press(con, "fontLetter:fit");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "3:0 c0 a0 0");
    prv_set_stepper(con, "fontWidth:value", "6");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "6:0 c0 a0 0");

    // Moved, flipped, cleared, copied and pasted
    prv_press(con, "fontLetter:moveRight");
    prv_press(con, "fontLetter:moveUp");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "6:60 50 0 0");
    prv_press(con, "fontLetter:moveUp");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "It is at the edge");
    prv_key(con, SDL_SCANCODE_LSHIFT, true);
    prv_tap(con, SDL_SCANCODE_DOWN);
    prv_tap(con, SDL_SCANCODE_H);
    prv_key(con, SDL_SCANCODE_LSHIFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "6:0 18 28 0");
    prv_press(con, "fontLetter:flipY");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "6:0 28 18 0");
    prv_ctrl(con, SDL_SCANCODE_C);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "none");
    prv_ctrl(con, SDL_SCANCODE_C);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.msg"), "Nothing is drawn to copy");
    prv_ctrl(con, SDL_SCANCODE_V);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "6:0 28 18 0");

    // The arrows go to the next letter, and N to one that is typed
    prv_tap(con, SDL_SCANCODE_LEFT);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontChar"), "m");
    prv_tap(con, SDL_SCANCODE_DOWN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontChar"), "y");
    // ... whose own letter does not go into the field
    prv_type(con, "n");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.shownForm().name"), "");
    prv_type(con, "i");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontChar, tabAsk.tabAskOpen()].join()"), "i,false");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "1:80 80 80 0");
    // So does a press in LETTERS: the second of its third row
    prv_area(con, "fontGrid", rect);
    prv_click(con, rect[0] + rect[2] / 12 + 3, rect[1] + rect[3] / 4 + 3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontChar"), "9");
    // COPY FROM starts it from another, and says when that is not drawn
    prv_press(con, "fontLetter:copy");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.answerForm('z')"), "z is not drawn");
    DTR_ASSERT_EQ_STR(prv_js(con, "tabAsk.answerForm('i')"), "");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "1:80 80 80 0");

    // The tools: a rectangle, filled, and a line; mirrored; and the fill
    (void)prv_js(con, "st.fontChar = 'o'; 0");
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_frames(con, 2);
    // (the width set for one that is not drawn is kept until it is, so this is its second pixel)
    prv_tap(con, SDL_SCANCODE_R);
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 0}, (int[]){0, 0});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "4:40 0 0 0");
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 0}, (int[]){3, 3});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "4:f0 90 90 f0");
    prv_tap(con, SDL_SCANCODE_F);
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){1, 1}, (int[]){1, 1});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "4:f0 f0 f0 f0");
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_tap(con, SDL_SCANCODE_B);
    prv_press(con, "fontTools:mirrorX");
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 0}, (int[]){0, 2});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "4:60 60 60 0");
    prv_close_fonts(con);
    DTR_PASS();
}

// What goes for the whole font: mono, its numbers, bold, italic, and the code to paste
static void test_font_whole(void)
{
    dtr_console_t *con = prv_open_fonts();

    (void)prv_js(con, "st.fontChar = 'i'; 0");
    prv_frames(con, 2);
    // MONO is as wide as the widest, and no letter loses its own width
    prv_press(con, "fontWidths:1");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("mono")), "4");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.font('talk'); gfx.textWidth('i')"), "4");
    prv_font_edge(con, 4, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("mono")), "5");
    prv_press(con, "fontWidths:0");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "1:80 80 80 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.font('talk'); gfx.textWidth('i')"), "1");

    // A lower font that is made higher again in one go is as it was
    prv_press(con, "font:height:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("height")), "3");
    prv_press(con, "font:height:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "1:80 80 80 0");
    prv_press(con, "font:gap:plus");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("gap")), "2");
    prv_press(con, "font:baseline:minus");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("baseline")), "2");

    // Bold starts from the regular ones, a pixel thicker; what is drawn then is bold's alone
    prv_press(con, "fontStyle:1");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("bold")), "null");
    prv_press(con, "fontMake");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "2:c0 c0 c0 0");
    prv_font_drag(con, SDL_BUTTON_RIGHT, (int[]){1, 0}, (int[]){1, 0});
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "2:80 c0 c0 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontStyle = 0, " LETTER_NOW), "1:80 80 80 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.font('talk', 'bold'); gfx.textWidth('i')"), "2");
    (void)prv_js(con, "st.fontStyle = 1; 0");
    prv_frames(con, 2);
    prv_press(con, "fontLetter:regular");
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "2:c0 c0 c0 0");
    // Put off and on again, what was drawn is back
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_press(con, "fontBold:0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_NOW("bold") ", st.fontStyle].join()"), "null,0");
    prv_press(con, "fontBold:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[...fontData.chosenFont().bold.keys()].join()"), "n,N");

    // Italic is the regular letters: nothing is drawn in it
    prv_press(con, "fontItalic:1");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontStyle, " FONT_NOW("italic !== null") "].join()"),
                      "2,true");
    prv_font_drag(con, SDL_BUTTON_LEFT, (int[]){0, 3}, (int[]){0, 3});
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    DTR_ASSERT_EQ_STR(prv_js(con, LETTER_NOW), "1:80 80 80 0");

    // The code to paste has the style shown
    (void)prv_js(con, "st.fontTry = 'Hi \"you\"'; 0");
    prv_press(con, "fontCopyCode");
    DTR_ASSERT_EQ_STR(prv_js(con, "sys.clipboardGet()"),
                      "gfx.font(\"talk\", \"italic\");\ngfx.print(\"Hi \\\"you\\\"\", 8, 8);\n");
    prv_close_fonts(con);
    DTR_PASS();
}

// FONTS: one is shown, named, copied and deleted, each with its file and its line in cart.json
static void test_font_list(void)
{
    dtr_console_t *con = prv_open_fonts();

    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"),
                      "talk,big,fonts/talk.json");
    // Another is shown once the edits of this one are saved
    (void)prv_js(con, "st.fontChar = 'i'; 0");
    prv_tap(con, SDL_SCANCODE_RIGHTBRACKET);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontDirty"), "true");
    prv_click_row(con, "fontList", 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontPath, st.fontDirty].join()"), "big.json,false");
    DTR_ASSERT(strstr(prv_file("fonts/talk.json"), "\"width\": 2") != NULL);
    // Undo goes back to the font that was changed
    prv_ctrl(con, SDL_SCANCODE_Z);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontPath, st.msg, " LETTER_NOW "].join()"),
                      "fonts/talk.json,Undo in talk,1:80 80 80 0");
    prv_ctrl(con, SDL_SCANCODE_DOWN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.fontPath"), "big.json");

    // F2 names it. The font has the name as it is typed, but not once it is one that is taken
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    prv_type(con, "talk");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.nameWrong('talk')"), "There is a font talk");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,tal");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big");
    // ... nor when the tab is left with it
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    prv_type(con, "talk");
    prv_frames(con, 1);
    prv_click_button(con, "tab:0");
    prv_frames(con, 1);
    prv_click_button(con, "tab:1");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big");
    // One that is kept is one step, and its file keeps its name
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 2);
    prv_type(con, "huge");
    prv_tap(con, SDL_SCANCODE_RETURN);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,huge");
    prv_ctrl(con, SDL_SCANCODE_Z);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"), "talk,big,big.json");

    // A copy has a name and a file of its own, and is shown
    prv_ctrl(con, SDL_SCANCODE_D);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"),
                      "talk,big,big copy,fonts/big_copy.json");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(fileio.readText('cart.json')).fonts.join()"),
                      "fonts/talk.json,big.json,fonts/big_copy.json");
    // Deleted, its file and its line go, and the one before it shows
    prv_press(con, "fontFonts:more");
    prv_press(con, "fontFonts:more:menu:3");
    prv_press(con, "tabSure:0");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big,big copy");
    prv_press(con, "fontFonts:more");
    prv_press(con, "fontFonts:more:menu:3");
    prv_press(con, "tabSure:1");
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"), "talk,big,big.json");
    DTR_ASSERT_EQ_STR(prv_js(con, "fileio.fileExists('fonts/big_copy.json')"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.parse(fileio.readText('cart.json')).fonts.join()"),
                      "fonts/talk.json,big.json");
    DTR_ASSERT_EQ_INT(con->graphics->font_count, 2);
    // With the last gone, cart.json has no list
    (void)prv_js(con, "fontData.deleteFont(); fontData.deleteFont(); 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"), ",");
    DTR_ASSERT(strstr(prv_file("cart.json"), "fonts") == NULL);
    // As many as a cart has, and no more
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "(() => { for (let at = 0; at < fontData.fontsMax(); at++) "
                             "fontData.makeFont('f' + at); return fontData.makeFont('more'); })()"),
                      "A cart has at most 16 fonts");
    prv_frames(con, 2);
    prv_close_fonts(con);
    DTR_PASS();
}

// Files that are no font, are not there, or have the name of another
static void test_font_files(void)
{
    static const char    *BAD     = "{\"name\": \"talk\", \"height\": 99, \"letters\": {}}\n";
    dtr_console_options_t options = {
        .editor_dir = EDITOR_UI_EDITOR_DIR, .settings_dir = EDITOR_UI_SETTINGS_DIR, .mute = true};
    dtr_console_t *con;
    dtr_host_t    *host;

    // One with an error in it is said, with what it is, and not saved over
    prv_write_project(FONTED);
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/fonts"));
    prv_save("fonts/talk.json", BAD);
    con = prv_open_written();
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "-!,-!");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.chosenEntry().wrong"),
                      "\"height\" is not a whole number from 1 to 32");
    prv_ctrl(con, SDL_SCANCODE_S);
    DTR_ASSERT_EQ_STR(prv_file("fonts/talk.json"), BAD);
    prv_press(con, "fontBad");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab + st.openFiles[st.fileIdx].path"),
                      "0fonts/talk.json");
    // One that is not there can be made
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 1);
    prv_click_row(con, "fontList", 1);
    prv_press(con, "fontGone");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "-!,big");
    DTR_ASSERT(strstr(prv_file("big.json"), "\"name\": \"big\"") != NULL);
    prv_close(con);

    // Two of one name: the second is not the engine's until it has another
    prv_save("fonts/talk.json", TALK_JSON);
    prv_save("big.json", TALK_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    prv_host_frames(host, 3);
    prv_host_click(host, "tab:1");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,talk!");
    // Either of them can give the name up
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, name: 'say' })); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "say,talk");
    prv_host_ctrl(host, SDL_SCANCODE_Z, false);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk!,talk");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.chooseFont('big.json')"), "true");
    prv_host_frames(host, 2);
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, name: 'big' })); 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big");

    // Changed by another program with edits here: the person is asked, and L loads the file
    SDL_Delay(20);
    prv_save("big.json", BIG_JSON);
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "true");
    prv_host_frames(host, 1);
    prv_host_tap(host, SDL_SCANCODE_L);
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), st.fontDirty, " FONT_NOW("height") "].join()"),
                      "false,false,6");
    // Its steps back were to another font
    prv_host_ctrl(host, SDL_SCANCODE_Z, false);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_NOW("height")), "6");

    // Renamed in FILES with edits, they go along
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, gap: 5 })); 0");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "(fileOps.askRename('big.json', false), fileOps.renameTo('huge.json'))"), "");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontPath, " FONT_NOW("gap") "].join()"), "huge.json,5");
    // The code tab has the file open: it has the new text too, or asks about edits of its own
    (void)prv_js(con, "openFile('huge.json'); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.saveFontToDisk()"), "true");
    DTR_ASSERT(strstr(prv_file("huge.json"), "\"gap\": 5") != NULL);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.buf.join('').includes('\"gap\": 5'), st.dirty].join()"),
                      "true,false");
    (void)prv_js(con, "st.buf[0] = '{ '; st.dirty = true; 0");
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, gap: 6 })); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[fontData.saveFontToDisk(true), conflictOpen()].join()"),
                      "true,false");
    (void)prv_js(con, "globalThis.tabWas = st.activeTab; st.activeTab = 0; 0");
    prv_host_frames(host, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "true");
    prv_host_tap(host, SDL_SCANCODE_L);
    prv_host_frames(host, 2);
    (void)prv_js(con, "st.activeTab = tabWas; 0");
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[conflictOpen(), st.buf[0], " FONT_NOW("gap") "].join()"),
                      "false,{,6");

    // With an error in it now, there is nothing to undo, and another can be shown
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, gap: 7 })); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.saveFontToDisk()"), "true");
    SDL_Delay(20);
    prv_save("huge.json", BAD);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    (void)prv_js(con, "fontData.undoFont(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.fontDirty, st.msg].join()"), "false,Nothing to undo");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.chooseFont('fonts/talk.json')"), "true");
    DTR_ASSERT_EQ_STR(prv_file("huge.json"), BAD);
    SDL_Delay(20);
    prv_save("huge.json", BIG_JSON);
    prv_host_watch(host);
    prv_host_frames(host, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big");

    // Dropped from cart.json while its file changed too: the person is asked about the edits
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, gap: 8 })); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.chooseFont('huge.json')"), "true");
    (void)prv_js(con, "fontData.editFont((font) => ({ ...font, gap: 9 })); 0");
    SDL_Delay(20);
    prv_save("huge.json", BAD);
    SDL_Delay(20);
    prv_save("cart.json",
             "{\n  \"code\": \"dist/main.js\",\n  \"fonts\": [\"fonts/talk.json\"]\n}\n");
    prv_host_watch(host);
    DTR_ASSERT_EQ_STR(prv_js(con, "conflictOpen()"), "true");
    DTR_ASSERT_EQ_STR(prv_file("huge.json"), BAD);
    prv_host_frames(host, 1);
    prv_host_tap(host, SDL_SCANCODE_L);
    prv_host_frames(host, 2);
    // Then it is gone from the list, its file stays, and the first shows, with its steps back
    DTR_ASSERT_EQ_STR(prv_js(con, "[" FONT_LIST ", st.fontPath].join()"), "talk,fonts/talk.json");
    DTR_ASSERT_EQ_STR(prv_file("huge.json"), BAD);
    (void)prv_js(con, "fontData.undoFont(); 0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.msg, " FONT_NOW("gap") "].join()"), "Undo,1");
    dtr_host_destroy(host);
    prv_remove_project_dir("fonts");
    prv_remove_project_dir("big.json");
    prv_remove_project_dir("huge.json");
    DTR_PASS();
}

// The text of TRY IT is drawn in the font, and the tour has a card for each part
static void test_font_shown(void)
{
    dtr_console_t *con = prv_open_fonts();

    // Both buttons of a small window still have their panes
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_tour_walk(con),
                      "FONTS,FONT,TOOLS,CANVAS,LETTERS,LETTER,TRY IT,IN YOUR GAME");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_frames(con, 1);
    prv_close_fonts(con);
    DTR_PASS();
}

/*
 * A screen less than 800 wide has one column of panes beside what is worked
 * on: the other is a strip, and opening it folds the first. The columns of a
 * wide screen stay as they were left.
 */
static void test_narrow_folds_a_column(void)
{
    static const char *const open[] = {"left", "right", "left", "right", "right", "right"};
    dtr_console_t           *con    = prv_open_fonts();
    const char              *folded = "[0, 1, 2, 3, 4, 5].map((tab) => ['left', 'right']"
                                      ".filter((side) => !fold.isShut(tab, side)).join('+')).join()";
    char                     code[256];

    prv_give_map(con);
    DTR_ASSERT_EQ_STR(prv_js(con, folded),
                      "left+right,left+right,left+right,left+right,left+right,left+right");
    DTR_ASSERT(dtr_console_resize(con, 800, 500));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "fold.isNarrow()"), "false");
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, folded), "left,right,left,right,right,right");

    for (int tab = 0; tab < 6; ++tab) {
        const char *other = strcmp(open[tab], "left") == 0 ? "right" : "left";

        // The strip opens its column in place of the one that is open, which can go too
        snprintf(code, sizeof(code), "tab:%d", tab);
        prv_press(con, code);
        snprintf(code, sizeof(code), "unfold:%s", other);
        prv_press(con, code);
        snprintf(code,
                 sizeof(code),
                 "['left', 'right'].filter((side) => !fold.isShut(%d, side)).join()",
                 tab);
        DTR_ASSERT_EQ_STR(prv_js(con, code), other);
        snprintf(code, sizeof(code), "unfold:%s", open[tab]);
        prv_press(con, code);
        snprintf(code,
                 sizeof(code),
                 "['left', 'right'].filter((side) => !fold.isShut(%d, side)).join()",
                 tab);
        DTR_ASSERT_EQ_STR(prv_js(con, code), open[tab]);
    }
    (void)prv_js(con, "Object.keys(areas).forEach((id) => delete areas[id]); 0");
    prv_frames(con, 1);
    prv_press(con, "tab:2");
    // Every control of the tab is on the screen, with the one that folds a column
    DTR_ASSERT_EQ_STR(prv_js(con,
                             "Object.entries(areas).filter(([, a]) => a.w > 0 && (a.x < 0"
                             " || a.x + a.w > 640 || a.y + a.h > 480)).map(([id]) => id).join()"),
                      "");
    prv_press(con, "sprPalette:fold");
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(2, 'left'), fold.isShut(2, 'right')].join()"),
                      "true,true");
    // The swatches are nowhere then: not in the corner of the screen either
    DTR_ASSERT_EQ_STR(prv_js(con, "[areas.sprPal.w, areas.sprPal.h].join()"), "0,0");

    // A wide screen has the columns as they were left on one, and a narrow one its own
    DTR_ASSERT(dtr_console_resize(con, 960, 500));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, folded),
                      "left+right,left+right,left+right,left+right,left+right,left+right");
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.sideShut, st.apiShut, st.mapSideShut, st.musSongShut].join()"),
        "false,false,false,false");
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, folded), "left,right,,right,right,right");
    prv_close_fonts(con);
    DTR_PASS();
}

// What is folded by hand on a wide screen is not opened by a narrow one
static void test_narrow_keeps_what_was_folded(void)
{
    dtr_console_t *con = prv_open();

    (void)prv_js(con, "st.sideShut = true; 0");
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(0, 'left'), fold.isShut(0, 'right')].join()"),
                      "true,false");
    (void)prv_js(con, "st.apiShut = true; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(0, 'left'), fold.isShut(0, 'right')].join()"),
                      "true,true");
    prv_close(con);
    DTR_PASS();
}

// The keys that go to a column that is folded open it, and what was chosen meanwhile shows
static void test_narrow_keys_open_a_column(void)
{
    dtr_console_t *con = prv_open_fonts();

    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    // On the code tab the search opens over the API's help, and takes the keys from its field
    prv_press(con, "tab:0");
    prv_press(con, "unfold:right");
    prv_press(con, "api:search");
    DTR_ASSERT_EQ_STR(prv_js(con, "uikit.focus()"), "api:search");
    prv_press(con, "unfold:left");
    DTR_ASSERT_EQ_STR(prv_js(con, "String(uikit.focus())"), "null");
    prv_ctrl(con, SDL_SCANCODE_B);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(0, 'left'), fold.isShut(0, 'right')].join()"),
                      "true,true");
    prv_press(con, "unfold:right");
    prv_ctrl(con, SDL_SCANCODE_F);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(0, 'left'), st.sideTab, uikit.focus()].join()"),
                      "false,1,search:text");

    // F2 names the font, the sound and the pattern, whose fields are in one of the two
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 1);
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(1, 'left'), uikit.typing()].join()"), "false,true");
    prv_ctrl(con, SDL_SCANCODE_5);
    prv_press(con, "unfold:left");
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(4, 'right'), uikit.typing()].join()"),
                      "false,true");
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_press(con, "unfold:left");
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(5, 'right'), uikit.typing()].join()"),
                      "false,true");

    // A sprite and a colour chosen while their panes are away are scrolled to when they open
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    (void)prv_js(con, "st.sprSel = gfx.sheetW() / 8 * (gfx.sheetH() / 8) - 1; st.stripZoom = 8; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprScrollY"), "0");
    prv_press(con, "unfold:right");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprScrollY > 0 && st.sprScrollX > 0"), "true");
    (void)prv_js(con, "st.sprSwatch = 3; st.sprCol = 31; st.panelOpen = true; st.panelH = 250; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprPalScrollY"), "0");
    prv_press(con, "unfold:left");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprPalScrollY > 0"), "true");
    prv_close_fonts(con);
    DTR_PASS();
}

/*
 * What goes on in a column when it folds ends there: the name of a font being
 * typed, and a press on the song. And a sheet that stayed open stays where it
 * is scrolled to.
 */
static void test_narrow_ends_what_goes_on(void)
{
    dtr_console_t *con = prv_open_fonts();
    int            pos[2];

    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    // A name that the other font has is not this one's, whichever is chosen next
    prv_tap(con, SDL_SCANCODE_F2);
    prv_frames(con, 1);
    prv_ctrl(con, SDL_SCANCODE_A);
    prv_type(con, "big");
    prv_press(con, "unfold:right");
    DTR_ASSERT_EQ_STR(prv_js(con, "fold.isShut(1, 'left')"), "true");
    DTR_ASSERT_EQ_STR(prv_js(con, "fontData.chooseFont('big.json')"), "true");
    prv_frames(con, 1);
    prv_press(con, "unfold:left");
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, FONT_LIST), "talk,big");

    // The fill of a song that a new width folds is over
    DTR_ASSERT(dtr_console_resize(con, 960, 500));
    prv_ctrl(con, SDL_SCANCODE_6);
    prv_frames(con, 2);
    prv_mus_cell(con, 0, 1, pos);
    prv_move(con, pos[0], pos[1]);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(5, 'left'), st.musCol].join()"), "true,1");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musCol"), "2");

    // Folding MAPS leaves the sheet at the other side where it is
    DTR_ASSERT(dtr_console_resize(con, 960, 500));
    prv_map_tab(con);
    (void)prv_js(con, "st.stripZoom = 8; 0");
    prv_frames(con, 2);
    (void)prv_js(con, "st.mapPickScrollX = 8; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapPickScrollX"), "8");
    (void)prv_js(con, "st.mapSideShut = true; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[fold.isShut(3, 'left'), st.mapPickScrollX].join()"), "true,8");
    prv_close_fonts(con);
    DTR_PASS();
}

// The help tour of a narrow screen goes to the strips, and the list of keys has two columns
static void test_narrow_help(void)
{
    static const char *const titles[] = {
        "FILES AND SEARCH,OPEN FILES,CODE,THE PANEL,API HELP",
        "FONTS,FONT,TOOLS,CANVAS,LETTERS,LETTER,TRY IT,IN YOUR GAME",
        "PALETTE,TOOLS,CANVAS,SHEET,SPRITE,ANIMATION,PREVIEW",
        "MAPS,LAYERS,TOOLS,MAP VIEW,MINIMAP,SHEET,TILE",
        "SOUNDS,KEYS,TOOLS,NOTES,PITCHES,VOLUMES,BRUSH,SOUND",
        "SONG,PLAY,CHANNELS,SOUNDS,PATTERN",
    };
    static const char *const away[] = {
        "API HELP", "FONTS,FONT", "SHEET,SPRITE", "MAPS,LAYERS", "SOUNDS,KEYS", "SONG"};
    dtr_console_t *con = prv_open_fonts();
    char           code[64];

    prv_give_map(con);
    DTR_ASSERT(dtr_console_resize(con, 640, 480));
    prv_frames(con, 2);
    for (int tab = 0; tab < 6; ++tab) {
        snprintf(code, sizeof(code), "tab:%d", tab);
        prv_press(con, code);
        prv_tap(con, SDL_SCANCODE_F1);
        prv_frames(con, 1);
        DTR_ASSERT_EQ_STR(prv_tour_walk(con), titles[tab]);
        DTR_ASSERT_EQ_STR(
            prv_js(con,
                   "tourShown().steps.filter((one) => one.rect.w === 14 && "
                   "one.text.includes('folded away')).map((one) => one.title).join()"),
            away[tab]);
        prv_tap(con, SDL_SCANCODE_ESCAPE);
        prv_frames(con, 1);
    }
    prv_close_fonts(con);
    DTR_PASS();
}

/*
 * A screen 1200 wide has room for more than the middle to grow: the sheet
 * shows at 3x, and FILES and API HELP are wider; from 1800 the sheet shows at
 * 4x. A pane gets no wider than makes its sheet larger.
 */
static void test_wide_gives_panes_more(void)
{
    static const struct {
        int         width;
        const char *code;
        const char *sheet;
    } sizes[] = {
        {1199, "150,190", "2,272"},
        {1200, "190,270", "3,400"},
        {1799, "190,270", "3,400"},
        {1800, "190,270", "4,528"},
        {960, "150,190", "2,272"},
    };
    const char    *sheet = "[sheetStrip.stripZoom(), paneWidth.columnW(2, 'right')].join()";
    dtr_console_t *con;

    prv_write_project(CART_JSON);
    con = prv_open_written();
    DTR_ASSERT_EQ_STR(prv_js(con, "gfx.sheetW()"), "128");
    for (size_t idx = 0; idx < sizeof(sizes) / sizeof(sizes[0]); ++idx) {
        DTR_ASSERT(dtr_console_resize(con, sizes[idx].width, 700));
        prv_ctrl(con, SDL_SCANCODE_1);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, "[codeShell().files.w, codeShell().api.w].join()"),
                          sizes[idx].code);
        prv_ctrl(con, SDL_SCANCODE_3);
        prv_frames(con, 2);
        DTR_ASSERT_EQ_STR(prv_js(con, sheet), sizes[idx].sheet);
    }

    // A zoom chosen by hand stays, and moves no edge
    DTR_ASSERT(dtr_console_resize(con, 1200, 700));
    (void)prv_js(con, "st.stripZoom = 2; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "2,400");
    (void)prv_js(con, "st.stripZoom = 6; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "6,400");
    prv_close(con);
    DTR_PASS();
}

// Drag the inner edge of a side column by some pixels across
static void prv_drag_side(dtr_console_t *con, const char *side, int by_x)
{
    char name[32];
    int  area[4];

    snprintf(name, sizeof(name), "divider:%s", side);
    prv_area(con, name, area);
    prv_drag(con, area[0] + 1, area[1] + 100, area[0] + 1 + by_x, area[1] + 130);
    prv_frames(con, 1);
}

static void prv_double_click_side(dtr_console_t *con, const char *side)
{
    char name[32];
    int  area[4];

    snprintf(name, sizeof(name), "divider:%s", side);
    prv_area(con, name, area);
    prv_move(con, area[0] + 1, area[1] + 100);
    prv_frames(con, 1);
    for (int nth = 1; nth <= 2; ++nth) {
        prv_button_nth(con, SDL_BUTTON_LEFT, true, nth);
        prv_frames(con, 1);
        prv_button_nth(con, SDL_BUTTON_LEFT, false, nth);
        prv_frames(con, 1);
    }
}

// The inner edges of the columns at a tab's sides drag, and leave the middle its room
static void test_side_edges_drag(void)
{
    const char    *code    = "[codeShell().files.w, codeShell().api.w].join()";
    const char    *sheet   = "[sheetStrip.stripZoom(), paneWidth.columnW(2, 'right')].join()";
    const char    *handles = "[areas['divider:left'].w, areas['divider:right'].w].join()";
    dtr_console_t *con;
    int            area[4];

    prv_write_project(CART_JSON);
    con = prv_open_written();
    DTR_ASSERT(dtr_console_resize(con, 1280, 685));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "190,270");

    // The edge follows the pointer, and says what it does
    prv_area(con, "divider:left", area);
    prv_move(con, area[0] + 1, area[1] + 100);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "hints.currentHint()"), "Drag: resize  Double click: reset");
    prv_drag_side(con, "left", 100);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,270");
    // Right to left for the other one, to the most it can have
    prv_drag_side(con, "right", -60);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,330");
    prv_drag_side(con, "right", -900);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,520");
    // What is left for FILES then, and its least
    prv_drag_side(con, "left", 600);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "380,520");
    DTR_ASSERT_EQ_STR(prv_js(con, "1280 - codeShell().files.w - codeShell().api.w"), "380");
    prv_drag_side(con, "left", -900);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "110,520");
    // The search has a width of its own
    (void)prv_js(con, "st.sideTab = 1; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "220,520");
    (void)prv_js(con, "st.sideTab = 0; 0");
    prv_frames(con, 2);
    prv_drag_side(con, "left", 180);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,520");

    // A smaller window takes the room back from both, for as long as it is small
    DTR_ASSERT(dtr_console_resize(con, 960, 600));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "221,358");
    // ... and a narrow one has them as they start, with no edge to drag
    DTR_ASSERT(dtr_console_resize(con, 799, 600));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "0,0");
    DTR_ASSERT_EQ_STR(prv_js(con, "codeShell().files.w"), "150");
    DTR_ASSERT(dtr_console_resize(con, 1280, 685));
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,520");

    // A double click puts one back, and leaves the other
    prv_double_click_side(con, "right");
    DTR_ASSERT_EQ_STR(prv_js(con, code), "290,270");
    prv_double_click_side(con, "left");
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.paneW)"), "{}");
    // One folded away has no edge
    (void)prv_js(con, "st.sideShut = true; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "0,4");
    (void)prv_js(con, "st.sideShut = false; 0");

    // A wider SHEET pane shows the sheet larger, on both tabs that have it
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "3,400");
    prv_drag_side(con, "right", -127);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "3,527");
    prv_drag_side(con, "right", -1);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "4,528");
    prv_ctrl(con, SDL_SCANCODE_4);
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "[sheetStrip.stripZoom(), paneWidth.columnW(3, 'right')].join()"),
                      "4,528");
    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 2);
    // A narrower one shows it smaller, and a zoom chosen by hand stays
    prv_drag_side(con, "right", 900);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "2,272");
    (void)prv_js(con, "st.stripZoom = 5; 0");
    prv_drag_side(con, "right", -128);
    DTR_ASSERT_EQ_STR(prv_js(con, sheet), "5,400");
    (void)prv_js(con, "st.stripZoom = 0; 0");
    prv_double_click_side(con, "right");

    // A wider palette has more colours in a row
    DTR_ASSERT_EQ_STR(prv_js(con, "palGrid().cols"), "4");
    prv_drag_side(con, "left", 78);
    DTR_ASSERT_EQ_STR(prv_js(con, "palGrid().cols"), "6");
    // Over the canvas, a drag of an edge draws nothing
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprDirty, st.sprCol].join()"), "false,7");

    // Every tab that edits has two edges; the MAP tab once the project has a map
    (void)prv_js(con, "st.activeTab = 3; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "0,0");
    prv_give_map(con);
    for (int tab = 0; tab <= 5; ++tab) {
        char text[128];

        snprintf(text, sizeof(text), "st.paneW = {}; st.activeTab = %d; 0", tab);
        (void)prv_js(con, text);
        prv_frames(con, 2);
        if (strcmp(prv_js(con, handles), "4,4") != 0) {
            // The FONT tab of a project with no font
            DTR_ASSERT_EQ_INT(tab, 1);
            continue;
        }
        prv_drag_side(con, "left", 24);
        prv_drag_side(con, "right", -24);
        snprintf(text,
                 sizeof(text),
                 "[st.activeTab, Object.keys(st.paneW).length, paneWidth.isDragged(%d, 'left'), "
                 "paneWidth.isDragged(%d, 'right')].join()",
                 tab,
                 tab);
        DTR_ASSERT_EQ_STR(prv_js(con, text) + 1, ",2,true,true");
    }
    (void)prv_js(con, "st.activeTab = 6; 0");
    prv_frames(con, 2);
    DTR_ASSERT_EQ_STR(prv_js(con, handles), "0,0");
    prv_close(con);
    DTR_PASS();
}

// Where the edges were left is kept with the project's editor settings
static void test_side_widths_are_kept(void)
{
    static const char           BAD[] = "{\"paneW\":{\"files\":-5,\"api\":\"wide\",\"maps\":200.5,"
                                        "\"song\":99999,\"sheet\":300}}";
    const dtr_console_options_t options = {.editor_dir   = EDITOR_UI_EDITOR_DIR,
                                           .settings_dir = EDITOR_UI_SETTINGS_DIR};
    dtr_console_t              *con     = prv_open();

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/.dithr"));
    DTR_ASSERT(dtr_console_resize(con, 1280, 685));
    prv_frames(con, 2);
    prv_drag_side(con, "left", 30);
    prv_frames(con, 2);
    DTR_ASSERT(strstr(prv_json_file(".dithr/editor.json"), "\"paneW\":{\"files\":220}") != NULL);
    prv_close(con);
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    DTR_ASSERT(dtr_console_resize(con, 1280, 685));
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "codeShell().files.w"), "220");
    prv_close(con);

    // Widths that cannot be are left out, or brought to the most a column has
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/.dithr/editor.json", BAD, SDL_strlen(BAD)));
    con = dtr_console_create_ex(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    DTR_ASSERT(dtr_console_resize(con, 1280, 685));
    prv_frames(con, 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "JSON.stringify(st.paneW)"), "{\"song\":99999,\"sheet\":300}");
    DTR_ASSERT_EQ_STR(prv_js(con, "paneWidth.columnW(5, 'left')"), "360");
    DTR_ASSERT_EQ_STR(prv_js(con, "codeShell().files.w"), "190");
    prv_close(con);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("editor_ui");
    dtr_test_use_save_dir();

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_opens_the_cart_source);
    DTR_RUN_TEST(test_saves_to_project_files);
    DTR_RUN_TEST(test_unreadable_files_are_not_saved_over);
    DTR_RUN_TEST(test_hex_files_ending_in_a_newline_load);
    DTR_RUN_TEST(test_unreadable_file_fixed_in_the_code_tab);
    DTR_RUN_TEST(test_names_files_in_cart_json);
    DTR_RUN_TEST(test_names_no_file_that_does_not_load);
    DTR_RUN_TEST(test_png_sheet_saves_as_png);
    DTR_RUN_TEST(test_opens_the_flagship_example);
    DTR_RUN_TEST(test_tabs_switch_by_key_and_click);
    DTR_RUN_TEST(test_sfx_rename);
    DTR_RUN_TEST(test_name_clash);
    DTR_RUN_TEST(test_song_repeats_a_name);
    DTR_RUN_TEST(test_long_sound_names);
    DTR_RUN_TEST(test_prompt_caret);
    DTR_RUN_TEST(test_music_rename);
    DTR_RUN_TEST(test_map_resize);
    DTR_RUN_TEST(test_map_rename_layer);
    DTR_RUN_TEST(test_sprite_goto);
    DTR_RUN_TEST(test_find);
    DTR_RUN_TEST(test_replace);
    DTR_RUN_TEST(test_replace_with_kept_edits);
    DTR_RUN_TEST(test_goto_line);
    DTR_RUN_TEST(test_no_vim_mode);
    DTR_RUN_TEST(test_code_click_places_cursor);
    DTR_RUN_TEST(test_code_double_and_triple_click);
    DTR_RUN_TEST(test_code_keys_after_a_click);
    DTR_RUN_TEST(test_code_file_start_and_end);
    DTR_RUN_TEST(test_code_click_when_scrolled);
    DTR_RUN_TEST(test_code_font_size);
    DTR_RUN_TEST(test_sprite_palette_and_canvas);
    DTR_RUN_TEST(test_sprite_content_layer);
    DTR_RUN_TEST(test_sheet_marks_empty_sprites);
    DTR_RUN_TEST(test_palette_editing);
    DTR_RUN_TEST(test_theme_colours);
    DTR_RUN_TEST(test_theme_setting);
    DTR_RUN_TEST(test_theme_files);
    DTR_RUN_TEST(test_colour_picker);
    DTR_RUN_TEST(test_help_covers_the_content);
    DTR_RUN_TEST(test_help_lists_the_keys);
    DTR_RUN_TEST(test_help_tour);
    DTR_RUN_TEST(test_rename_and_duplicate_keys);
    DTR_RUN_TEST(test_pause_and_step);
    DTR_RUN_TEST(test_set_label);
    DTR_RUN_TEST(test_second_play_keys);
    DTR_RUN_TEST(test_code_completion);
    DTR_RUN_TEST(test_complete_the_api);
    DTR_RUN_TEST(test_complete_keeps_out);
    DTR_RUN_TEST(test_call_hint);
    DTR_RUN_TEST(test_api_help);
    DTR_RUN_TEST(test_complete_other_files);
    DTR_RUN_TEST(test_cart_json_edit);
    DTR_RUN_TEST(test_cart_json_values);
    DTR_RUN_TEST(test_settings_screen);
    DTR_RUN_TEST(test_cart_page);
    DTR_RUN_TEST(test_cart_page_screen);
    DTR_RUN_TEST(test_cart_buttons_text);
    DTR_RUN_TEST(test_cart_page_buttons);
    DTR_RUN_TEST(test_cart_web_text);
    DTR_RUN_TEST(test_cart_page_web);
    DTR_RUN_TEST(test_cart_page_export);
    DTR_RUN_TEST(test_cart_page_text_before_play);
    DTR_RUN_TEST(test_play_edit_and_stop);
    DTR_RUN_TEST(test_cart_page_restart);
    DTR_RUN_TEST(test_game_pop_out);
    DTR_RUN_TEST(test_game_states);
    DTR_RUN_TEST(test_play_saves_the_code);
    DTR_RUN_TEST(test_console_panel);
    DTR_RUN_TEST(test_problems);
    DTR_RUN_TEST(test_marks_in_the_code);
    DTR_RUN_TEST(test_music_through_engine);
    DTR_RUN_TEST(test_png_sheet_new_colors);
    DTR_RUN_TEST(test_dividers);
    DTR_RUN_TEST(test_screen_follows_window);
    DTR_RUN_TEST(test_editor_on_shrunk_display);
    DTR_RUN_TEST(test_editor_settings);
    DTR_RUN_TEST(test_saving);
    DTR_RUN_TEST(test_game_plays_by_name);
    DTR_RUN_TEST(test_saving_edge_cases);
    DTR_RUN_TEST(test_map_slow_drag_pans);
    DTR_RUN_TEST(test_map_hover_tile);
    DTR_RUN_TEST(test_levels_have_their_own_files);
    DTR_RUN_TEST(test_maps_pane);
    DTR_RUN_TEST(test_start_map);
    DTR_RUN_TEST(test_start_map_keeps_files);
    DTR_RUN_TEST(test_start_map_after_cart_edit);
    DTR_RUN_TEST(test_cart_json_start_map);
    DTR_RUN_TEST(test_map_delete_keeps_files);
    DTR_RUN_TEST(test_layers_pane);
    DTR_RUN_TEST(test_map_view_overlays);
    DTR_RUN_TEST(test_map_minimap_hides);
    DTR_RUN_TEST(test_map_flags_shown);
    DTR_RUN_TEST(test_map_rooms_shown);
    DTR_RUN_TEST(test_map_rooms_grow);
    DTR_RUN_TEST(test_empty_states);
    DTR_RUN_TEST(test_project_without_a_map);
    DTR_RUN_TEST(test_failed_save_stays);
    DTR_RUN_TEST(test_first_map_and_its_file);
    DTR_RUN_TEST(test_failed_save_with_no_edits);
    DTR_RUN_TEST(test_map_panes_and_room);
    DTR_RUN_TEST(test_map_two_buttons);
    DTR_RUN_TEST(test_map_objects_pane);
    DTR_RUN_TEST(test_map_object_properties);
    DTR_RUN_TEST(test_kept_edits_follow_their_file);
    DTR_RUN_TEST(test_level_file_changes_on_disk);
    DTR_RUN_TEST(test_reopen_keeps_what_was_chosen);
    DTR_RUN_TEST(test_reopen_shows_the_sprite);
    DTR_RUN_TEST(test_resize_undo_with_a_narrow_layer);
    DTR_RUN_TEST(test_failed_level_is_not_listed);
    DTR_RUN_TEST(test_map_draw_shows_the_tile_the_game_draws);
    DTR_RUN_TEST(test_map_view_pixels_at_zoom);
    DTR_RUN_TEST(test_sprite_canvas_pixels);
    DTR_RUN_TEST(test_map_tile_ids_follow_the_tile_size);
    DTR_RUN_TEST(test_sprite_flags_follow_the_tile_size);
    DTR_RUN_TEST(test_sprite_pixels_follow_the_tile_size);
    DTR_RUN_TEST(test_png_sheet_follows_the_tile_size);
    DTR_RUN_TEST(test_map_stamps_follow_the_tile_size);
    DTR_RUN_TEST(test_map_stamps_are_what_the_sheet_shows);
    DTR_RUN_TEST(test_map_objects_snap_to_the_tile_size);
    DTR_RUN_TEST(test_sprite_strip_picks_scrolls_and_zooms);
    DTR_RUN_TEST(test_sheet_strip_hover);
    DTR_RUN_TEST(test_sheet_view);
    DTR_RUN_TEST(test_tool_buttons);
    DTR_RUN_TEST(test_map_recent_tiles);
    DTR_RUN_TEST(test_map_opens_with_larger_tiles);
    DTR_RUN_TEST(test_map_fit_zoom);
    DTR_RUN_TEST(test_hint_line);
    DTR_RUN_TEST(test_top_bar_buttons);
    DTR_RUN_TEST(test_steppers);
    DTR_RUN_TEST(test_sprite_palette_pane);
    DTR_RUN_TEST(test_sprite_pane);
    DTR_RUN_TEST(test_sprite_animation);
    DTR_RUN_TEST(test_sprite_tiled_and_onion);
    DTR_RUN_TEST(test_sprite_two_colours);
    DTR_RUN_TEST(test_sprite_flag_names);
    DTR_RUN_TEST(test_map_tile_flags);
    DTR_RUN_TEST(test_cart_json_flag_names);
    DTR_RUN_TEST(test_sprite_flag_tiles);
    DTR_RUN_TEST(test_uikit_controls);
    DTR_RUN_TEST(test_uikit_second_set);
    DTR_RUN_TEST(test_sheet_smaller_than_a_tile);
    DTR_RUN_TEST(test_sprite_undo_escape_and_float);
    DTR_RUN_TEST(test_map_object_delete_undo);
    DTR_RUN_TEST(test_map_float_undo);
    DTR_RUN_TEST(test_sprite_float_undo);
    DTR_RUN_TEST(test_reload_clears_undo);
    DTR_RUN_TEST(test_undo_history_is_bounded);
    DTR_RUN_TEST(test_the_largest_map);
    DTR_RUN_TEST(test_undo_on_a_narrow_layer);
    DTR_RUN_TEST(test_cursor_stays_off_split_characters);
    DTR_RUN_TEST(test_move_lines_with_an_upward_selection);
    DTR_RUN_TEST(test_sfx_n_is_a_note);
    DTR_RUN_TEST(test_sfx_board);
    DTR_RUN_TEST(test_sfx_keys);
    DTR_RUN_TEST(test_sfx_sounds);
    DTR_RUN_TEST(test_sfx_draw_wave);
    DTR_RUN_TEST(test_sfx_wave_reloaded);
    DTR_RUN_TEST(test_sfx_own_waves);
    DTR_RUN_TEST(test_sfx_envelope);
    DTR_RUN_TEST(test_sfx_steps);
    DTR_RUN_TEST(test_sfx_keep_playing);
    DTR_RUN_TEST(test_sfx_small);
    DTR_RUN_TEST(test_music_cells);
    DTR_RUN_TEST(test_music_cells_stay);
    DTR_RUN_TEST(test_music_keys);
    DTR_RUN_TEST(test_music_playing);
    DTR_RUN_TEST(test_music_small);
    DTR_RUN_TEST(test_long_level_name_keeps_its_file);
    DTR_RUN_TEST(test_close_asks_and_save_all);
    DTR_RUN_TEST(test_quit_keeps_unsaved_code);
    DTR_RUN_TEST(test_exceptions_and_questions);
    DTR_RUN_TEST(test_conflict_is_not_answered_by_typing);
    DTR_RUN_TEST(test_files_pane);
    DTR_RUN_TEST(test_code_outline);
    DTR_RUN_TEST(test_goto);
    DTR_RUN_TEST(test_goto_tabs);
    DTR_RUN_TEST(test_way_back);
    DTR_RUN_TEST(test_way_lists);
    DTR_RUN_TEST(test_files_new_rename_delete);
    DTR_RUN_TEST(test_files_folders);
    DTR_RUN_TEST(test_files_drag);
    DTR_RUN_TEST(test_files_of_the_cart);
    DTR_RUN_TEST(test_screen_size_is_a_problem);
    DTR_RUN_TEST(test_label_art_is_a_cart_file);
    DTR_RUN_TEST(test_files_edge_cases);
    DTR_RUN_TEST(test_panel_filters);
    DTR_RUN_TEST(test_performance_page);
    DTR_RUN_TEST(test_uses_page);
    DTR_RUN_TEST(test_performance_of_a_game);
    DTR_RUN_TEST(test_names_nothing_has_are_problems);
    DTR_RUN_TEST(test_missing_files_are_problems);
    DTR_RUN_TEST(test_asset_problems);
    DTR_RUN_TEST(test_fonts_reload);
    DTR_RUN_TEST(test_font_new);
    DTR_RUN_TEST(test_font_from_a_copy);
    DTR_RUN_TEST(test_font_letter);
    DTR_RUN_TEST(test_font_whole);
    DTR_RUN_TEST(test_font_list);
    DTR_RUN_TEST(test_font_files);
    DTR_RUN_TEST(test_font_shown);
    DTR_RUN_TEST(test_cart_json_path);
    DTR_RUN_TEST(test_search_pane);
    DTR_RUN_TEST(test_non_ascii_text);
    DTR_RUN_TEST(test_layer_removal_undo);
    DTR_RUN_TEST(test_save_keeps_line_endings);
    DTR_RUN_TEST(test_save_keeps_the_majority_line_ending);
    DTR_RUN_TEST(test_music_rows_and_names);
    DTR_RUN_TEST(test_sfx_reload_does_not_grow);
    DTR_RUN_TEST(test_cart_json_renames_assets);
    DTR_RUN_TEST(test_cart_json_names_other_files);
    DTR_RUN_TEST(test_code_follows_assets);
    DTR_RUN_TEST(test_cart_json_changes_keep_edits);
    DTR_RUN_TEST(test_code_under_an_asset_asks_once);
    DTR_RUN_TEST(test_play_keeps_the_pop_up);
    DTR_RUN_TEST(test_code_caches_follow_edits);
    DTR_RUN_TEST(test_narrow_folds_a_column);
    DTR_RUN_TEST(test_narrow_keeps_what_was_folded);
    DTR_RUN_TEST(test_narrow_keys_open_a_column);
    DTR_RUN_TEST(test_narrow_ends_what_goes_on);
    DTR_RUN_TEST(test_narrow_help);
    DTR_RUN_TEST(test_wide_gives_panes_more);
    DTR_RUN_TEST(test_side_edges_drag);
    DTR_RUN_TEST(test_side_widths_are_kept);
    DTR_RUN_TEST(test_perf_report);

    SDL_Quit();
    DTR_TEST_END();
}
