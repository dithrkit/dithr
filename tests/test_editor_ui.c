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
#include "console.h"
#include "graphics.h"
#include "host.h"
#include "mouse.h"
#include "runtime.h"
#include "test_harness.h"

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

// The editor bundle's cart.json. The window is as large as the framebuffer,
// so one window pixel is one pixel.
static const char *const EDITOR_JSON = "{\n"
                                       "  \"title\": \"dithr editor ui test\",\n"
                                       "  \"display\": {\n"
                                       "    \"width\": 800,\n"
                                       "    \"height\": 450,\n"
                                       "    \"windowWidth\": 800,\n"
                                       "    \"windowHeight\": 450,\n"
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

// Files the editor can leave in the cart folder
static const char *const CART_FILES[] = {
    "cart.json",
    "dist/main.js",
    "src/main.ts",
    "editor-prefs.json",
    "sprites.hex",
    "flags.hex",
    "map.json",
    "sfx.json",
    "music.json",
};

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

// Write the editor bundle and a project whose cart.json is the text given
static void prv_write_project(const char *cart_json)
{
    char   path[1024];
    size_t idx;

    for (idx = 0; idx < sizeof(CART_FILES) / sizeof(CART_FILES[0]); ++idx) {
        snprintf(path, sizeof(path), "%s/%s", EDITOR_UI_CART_DIR, CART_FILES[idx]);
        (void)SDL_RemovePath(path);
    }
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_EDITOR_DIR));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_EDITOR_DIR "/cart.json", EDITOR_JSON, strlen(EDITOR_JSON)));
    DTR_ASSERT(SDL_CopyFile(EDITOR_UI_BUNDLE, EDITOR_UI_EDITOR_DIR "/main.js"));

    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/src"));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/cart.json", cart_json, strlen(cart_json)));
    DTR_ASSERT(SDL_SaveFile(EDITOR_UI_CART_DIR "/src/main.ts", SOURCE, strlen(SOURCE)));
}

// Start the editor on a project whose cart.json is the text given
static dtr_console_t *prv_open_project(const char *cart_json)
{
    const dtr_console_options_t options = {.editor_dir = EDITOR_UI_EDITOR_DIR};
    dtr_console_t              *con;

    prv_write_project(cart_json);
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

static void prv_close(dtr_console_t *con)
{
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

// The rect of an area the editor asked ui.press about on an earlier frame
static void prv_area(dtr_console_t *con, const char *name, int rect[4])
{
    char code[256];

    snprintf(code,
             sizeof(code),
             "[areas.%s.x, areas.%s.y, areas.%s.w, areas.%s.h].join(' ')",
             name,
             name,
             name,
             name);
    DTR_ASSERT_EQ_INT(
        sscanf(prv_js(con, code), "%d %d %d %d", &rect[0], &rect[1], &rect[2], &rect[3]), 4);
    DTR_ASSERT(rect[2] > 0 && rect[3] > 0);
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

    for (idx = 0; idx < sizeof(OWN_FILES) / sizeof(OWN_FILES[0]); ++idx) {
        prv_remove_project_dir(OWN_FILES[idx]);
    }
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/art"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/sound"));
    DTR_ASSERT(SDL_CreateDirectory(EDITOR_UI_CART_DIR "/levels"));

    con = prv_open_project(JSON);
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

static void test_png_sheet_is_not_overwritten(void)
{
    static const char *const JSON = "{ \"sprites\": { \"sheet\": \"sheet.png\" } }\n";
    dtr_console_t           *con;

    prv_remove_project_dir("sheet.png");
    con = prv_open_project(JSON);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_S);
    DTR_ASSERT(!prv_project_has("sheet.png"));
    DTR_ASSERT(!prv_project_has("sprites.hex"));
    prv_close(con);
    DTR_PASS();
}

static void test_tabs_switch_by_key_and_click(void)
{
    dtr_console_t *con = prv_open();
    int            tab[4];

    prv_ctrl(con, SDL_SCANCODE_3);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "2");
    prv_ctrl(con, SDL_SCANCODE_5);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "4");

    prv_area(con, "tab1", tab);
    prv_click(con, tab[0] + tab[2] / 2, tab[1] + tab[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "1");
    prv_area(con, "tab3", tab);
    prv_click(con, tab[0] + tab[2] / 2, tab[1] + tab[3] / 2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.activeTab"), "3");

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Prompts
// ------------------------------------------------------------------

static void test_sfx_rename(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_4);
    prv_tap(con, SDL_SCANCODE_N);
    // The N that opens the prompt is not typed into it
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxRenaming, st.sfxRenameTxt].join()"), "true,");

    prv_type(con, "abc");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abc");
    // Eight characters at most
    prv_type(con, "defghij");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abcdefgh");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abcdef");

    // Enter keeps the name
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxRenaming, st.sfxDirty].join()"), "false,true");
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abcdef");

    // Escape drops the change
    prv_type(con, "x");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenaming"), "false");
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abcdef");

    // A shortcut types nothing
    prv_key(con, SDL_SCANCODE_LCTRL, true);
    prv_type(con, "s");
    prv_key(con, SDL_SCANCODE_LCTRL, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sfxRenaming, st.sfxRenameTxt].join()"), "true,abcdef");

    prv_close(con);
    DTR_PASS();
}

static void test_prompt_caret(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_4);
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "abcd");

    // Typing and deleting happen at the caret
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_tap(con, SDL_SCANCODE_LEFT);
    prv_type(con, "X");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abXcd");
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "abXd");
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_type(con, "12");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "12abXd");
    prv_tap(con, SDL_SCANCODE_RIGHT);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "12bXd");
    prv_tap(con, SDL_SCANCODE_END);
    prv_type(con, "9");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "12bXd9");
    prv_tap(con, SDL_SCANCODE_RETURN);

    // A prompt that opens again has its caret at the end, not where it was left
    prv_tap(con, SDL_SCANCODE_N);
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_tap(con, SDL_SCANCODE_N);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sfxRenameTxt"), "12bXd");

    prv_close(con);
    DTR_PASS();
}

static void test_music_rename(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_5);
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "tune 1!xyz");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musRenaming, st.musRenameTxt].join()"), "true,tune 1!x");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.musRenaming, st.musDirty].join()"), "false,true");
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.musRenameTxt"), "tune 1!x");

    prv_close(con);
    DTR_PASS();
}

static void test_map_resize(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    DTR_ASSERT_EQ_STR(
        prv_js(con, "[st.mapResizeMode, st.mapResizeW, st.mapResizeH, st.mapResizeField].join()"),
        "true,64,64,0");

    // Digits only, four at most
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "4a8x123");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapResizeW, st.mapResizeH].join()"), "4812,64");

    // Each field has its own caret: Home in one leaves the other at its end
    prv_tap(con, SDL_SCANCODE_HOME);
    prv_tap(con, SDL_SCANCODE_DELETE);
    prv_tap(con, SDL_SCANCODE_DELETE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapResizeW"), "12");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "0");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapResizeW, st.mapResizeH, st.mapResizeField].join()"),
                      "12,60,1");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "8");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapResizeW"), "128");

    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapResizeMode, map.width(), map.height()].join()"),
                      "false,128,60");

    // Escape leaves the size alone
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LSHIFT, SDL_SCANCODE_R);
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.mapResizeMode, map.width()].join()"), "false,128");

    prv_close(con);
    DTR_PASS();
}

static void test_map_rename_layer(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_tap(con, SDL_SCANCODE_F2);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapRenameMode"), "true");
    (void)prv_js(con, "globalThis.before = st.mapRenameTxt");
    prv_type(con, " two");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapRenameMode"), "false");
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers()[st.mapLayer] === before + ' two'"), "true");

    // A name stops at 31 characters
    prv_tap(con, SDL_SCANCODE_F2);
    prv_type(con, "0123456789012345678901234567890123456789");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.mapRenameTxt.length"), "31");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "map.layers()[st.mapLayer] === before + ' two'"), "true");

    prv_close(con);
    DTR_PASS();
}

static void test_sprite_goto(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_2);
    prv_tap(con, SDL_SCANCODE_N);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprGoto, st.sprGotoTxt].join()"), "true,");
    prv_type(con, "1x7");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprGotoTxt"), "17");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    prv_type(con, "2");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprGoto, st.sprSel].join()"), "false,12");

    // A keypad digit counts when the system sends its text (Num Lock on)
    prv_tap(con, SDL_SCANCODE_N);
    prv_key(con, SDL_SCANCODE_KP_5, true);
    prv_text(con, "5");
    prv_frames(con, 1);
    prv_key(con, SDL_SCANCODE_KP_5, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprGotoTxt"), "5");
    // and not when it sends none
    prv_tap(con, SDL_SCANCODE_KP_3);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprGotoTxt"), "5");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprSel"), "5");

    // Escape keeps the sprite
    prv_tap(con, SDL_SCANCODE_N);
    prv_type(con, "9");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.sprGoto, st.sprSel, st.sprGotoTxt].join()"), "false,5,");

    prv_close(con);
    DTR_PASS();
}

static void test_find(void)
{
    dtr_console_t *con = prv_open();
    int            match_colour;
    int            before;

    match_colour = 12; // MATCHBG in the editor's config.ts (UI_ORANGE)
    before       = prv_count_colour(con, match_colour);

    prv_ctrl(con, SDL_SCANCODE_F);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findMode, st.findReplace].join()"), "true,false");
    prv_type(con, "scorex");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.findText"), "score");
    // Nothing typed into the prompt reaches the code
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[0]"), "// score keeper");

    // Matches are highlighted while the prompt is open
    DTR_ASSERT(prv_count_colour(con, match_colour) > before);

    // Enter goes to the next match and selects it
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.anchor.x, st.cx].join()"), "0,3,8");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.anchor.x, st.cx].join()"), "1,4,9");

    // Escape closes the prompt and the highlights go with it
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findMode, st.anchor].join()"), "false,");
    DTR_ASSERT_EQ_INT(prv_count_colour(con, match_colour), before);

    // The prompt opens again with its text
    prv_ctrl(con, SDL_SCANCODE_F);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findMode, st.findText].join()"), "true,score");

    prv_close(con);
    DTR_PASS();
}

static void test_replace(void)
{
    dtr_console_t *con = prv_open();

    // Ctrl+H opens it, and so does Ctrl+Alt+F (Cmd+Option+F on macOS)
    prv_ctrl(con, SDL_SCANCODE_H);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findMode, st.findReplace, st.findField].join()"),
                      "true,true,0");
    prv_tap(con, SDL_SCANCODE_ESCAPE);
    prv_chord(con, SDL_SCANCODE_LCTRL, SDL_SCANCODE_LALT, SDL_SCANCODE_F);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findMode, st.findReplace, st.findField].join()"),
                      "true,true,0");

    // Tab moves between the two fields, each with its own text
    prv_type(con, "points");
    prv_tap(con, SDL_SCANCODE_TAB);
    prv_type(con, "n");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.findField, st.findText, st.replaceText].join()"),
                      "1,points,n");

    // Enter replaces the selected match and goes to the next
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(points) {");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[3]"), "function addScore(n) {");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + points;");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.buf[4]"), "    score = score + n;");

    prv_close(con);
    DTR_PASS();
}

static void test_goto_line(void)
{
    dtr_console_t *con = prv_open();

    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "x8y");
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.gotoMode, st.gotoText].join()"), "true,8");
    prv_tap(con, SDL_SCANCODE_RETURN);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.gotoMode, st.cy, st.cx].join()"), "false,7,0");

    // Backspace in an empty field closes it
    prv_ctrl(con, SDL_SCANCODE_G);
    prv_type(con, "3");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.gotoMode, st.gotoText].join()"), "true,");
    prv_tap(con, SDL_SCANCODE_BACKSPACE);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.gotoMode, st.cy].join()"), "false,7");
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

static void test_code_click_places_cursor(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];

    // Characters are 5 pixels wide and lines 10 pixels tall
    prv_area(con, "codeText", text);
    prv_click(con, text[0] + 4 * 5 + 2, text[1] + 1 * 10 + 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "1,4");
    // Past the end of a line, the cursor goes to its end
    prv_click(con, text[0] + 60 * 5, text[1] + 5 * 10 + 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "5,1");

    // A drag selects from where it started
    prv_move(con, text[0] + 4 * 5 + 2, text[1] + 3 * 10 + 3);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, true);
    prv_frames(con, 1);
    prv_move(con, text[0] + 9 * 5 + 2, text[1] + 4 * 10 + 3);
    prv_frames(con, 1);
    prv_button(con, SDL_BUTTON_LEFT, false);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy, st.cx].join()"), "3,4,4,9");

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
    const char    *sel = "st.anchor ? [st.anchor.y, st.anchor.x, st.cy, st.cx].join() : 'none'";

    // Line 3 is "function addScore(points) {": point at the S of addScore
    prv_area(con, "codeText", text);
    prv_move(con, text[0] + 12 * 5 + 2, text[1] + 3 * 10 + 3);
    prv_frames(con, 1);

    // Holding still selects nothing: the selection starts and ends at the cursor
    prv_press_nth(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,12,3,12");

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
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,12,3,12");

    // Dragging after a double click selects by whole words: on to "points"
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 2);
    prv_frames(con, 1);
    prv_move(con, text[0] + 20 * 5 + 2, text[1] + 3 * 10 + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,9,3,24");
    // back to "function", which turns the selection round
    prv_move(con, text[0] + 2 * 5 + 2, text[1] + 3 * 10 + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,3,0");
    // and to a line above, "let score = 0;"
    prv_move(con, text[0] + 5 * 5 + 2, text[1] + 1 * 10 + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,1,4");
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 2);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,17,1,4");

    // Dragging after a triple click selects by whole lines
    prv_move(con, text[0] + 12 * 5 + 2, text[1] + 3 * 10 + 3);
    prv_frames(con, 1);
    prv_button_nth(con, SDL_BUTTON_LEFT, true, 3);
    prv_frames(con, 1);
    prv_move(con, text[0] + 2 * 5 + 2, text[1] + 4 * 10 + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.anchor.y, st.anchor.x, st.cy].join()"), "3,0,4");
    DTR_ASSERT_EQ_STR(prv_js(con, "st.cx === st.buf[4].length"), "true");
    prv_move(con, text[0] + 2 * 5 + 2, text[1] + 2 * 10 + 3);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, sel), "3,27,2,0");
    prv_button_nth(con, SDL_BUTTON_LEFT, false, 3);
    prv_frames(con, 1);

    prv_close(con);
    DTR_PASS();
}

static void test_code_click_when_scrolled(void)
{
    dtr_console_t *con = prv_open();
    int            text[4];

    // Sixty more lines, shown from line 20 and column 3
    prv_area(con, "codeText", text);
    (void)prv_js(con,
                 "for (let i = 0; i < 60; i++) st.buf.push('line number ' + i);"
                 "st.oy = st.targetOy = 20; st.ox = 3; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.oy, st.ox].join()"), "20,3");
    prv_click(con, text[0] + 4 * 5 + 2, text[1] + 6 * 10 + 9);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "26,7");
    // The first pixel of the text is its first cell
    prv_click(con, text[0], text[1]);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "20,3");

    // A click in the line numbers leaves the cursor alone
    prv_click(con, text[0] - 1, text[1] + 8 * 10 + 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx].join()"), "20,3");

    // Scrolled far to the right, a click goes to the end of its line
    (void)prv_js(con, "st.ox = 40; 0");
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.oy, st.ox].join()"), "16,40");
    prv_click(con, text[0] + text[2] - 20, text[1] + 8 * 10 + 3);
    DTR_ASSERT_EQ_STR(prv_js(con, "[st.cy, st.cx, st.buf[24]].join()"), "24,14,line number 14");

    prv_close(con);
    DTR_PASS();
}

static void test_sprite_palette_and_canvas(void)
{
    dtr_console_t *con = prv_open();
    int            pal[4];
    int            canvas[4];

    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 1);
    prv_area(con, "sprPal", pal);
    prv_area(con, "sprCanvas", canvas);

    // Swatches are 10 pixels, 16 to a row
    prv_click(con, pal[0] + 3 * 10 + 5, pal[1] + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "3");
    prv_click(con, pal[0] + 6 * 10 + 5, pal[1] + 1 * 10 + 5);
    DTR_ASSERT_EQ_STR(prv_js(con, "st.sprCol"), "22");

    // A drag that starts on the palette does not paint on the canvas
    (void)prv_js(con, "globalThis.before = gfx.sheetData()");
    prv_move(con, pal[0] + 6 * 10 + 5, pal[1] + 1 * 10 + 5);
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
    int                   pal[4];
    int                   canvas[4];
    int                   swatch;

    prv_ctrl(con, SDL_SCANCODE_2);
    (void)prv_js(con, "gfx.sset(0, 0, 5), st.sprSel = 0, st.sprCol = 1, 0");
    prv_frames(con, 1);
    prv_area(con, "sprPal", pal);
    prv_area(con, "sprCanvas", canvas);
    screen = con->graphics;
    layer  = con->graphics->overlay;
    DTR_ASSERT_NOT_NULL(layer);

    // A swatch is a window in the interface onto its colour in the content layer
    swatch = (pal[1] + 5) * screen->width + pal[0] + 3 * 10 + 5;
    DTR_ASSERT_EQ_INT(layer->framebuffer[swatch], 0);
    DTR_ASSERT_EQ_INT(screen->framebuffer[swatch], 3);

    // The sprite's pixels are drawn in the project's colours, under the interface
    DTR_ASSERT(prv_count_in(screen, canvas, 5) > 4);
    DTR_ASSERT(prv_count_in(layer, canvas, 0) > 0);

    prv_close(con);
    DTR_PASS();
}

static void test_help_covers_the_content(void)
{
    dtr_console_t *con = prv_open();

    // Help over the sprite tab: no window onto the sprites below
    prv_ctrl(con, SDL_SCANCODE_2);
    prv_frames(con, 1);
    DTR_ASSERT(prv_count_colour(con, 0) > 0);
    prv_tap(con, SDL_SCANCODE_F1);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_INT(prv_count_colour(con, 0), 0);

    prv_close(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Playing the game beside the editor (the dev runtime's host)
// ------------------------------------------------------------------

// Run host frames, every program stepping each one
static void prv_host_frames(dtr_host_t *host, int count)
{
    for (int idx = 0; idx < count; ++idx) {
        for (int prog = 0; prog < DTR_HOST_MAX_PROGRAMS; ++prog) {
            host->programs[prog].next_due_ns = 0;
        }
        DTR_ASSERT(dtr_host_iterate(host));
        for (int prog = 0; prog < DTR_HOST_MAX_PROGRAMS; ++prog) {
            const dtr_console_t *con = host->programs[prog].con;

            if (con != NULL && con->runtime->error_active) {
                fprintf(stderr, "  JS error in program %d: %s\n", prog, con->runtime->error_msg);
            }
            DTR_ASSERT(con == NULL || !con->runtime->error_active);
        }
    }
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

static void test_play_edit_and_stop(void)
{
    const dtr_console_options_t options = {.editor_dir = EDITOR_UI_EDITOR_DIR, .mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *editor;
    dtr_console_t              *game;
    int                         canvas[4];
    int                         game_view[4];
    size_t                      size;

    prv_write_project(CART_JSON);
    host = dtr_host_create(EDITOR_UI_CART_DIR "/cart.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);
    DTR_ASSERT(editor->is_editor);
    prv_host_frames(host, 3);
    DTR_ASSERT_EQ_STR(prv_js(editor, "map.create(8, 8, 'one'), map.set(2, 2, 3), 0"), "0");

    // F5 plays the project beside the editor, and the game takes the keyboard
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_F5, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_F5, 0);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_INT(host->focus, host->game);
    DTR_ASSERT_EQ_STR(prv_js(editor, "dev.playing() && dev.gameFocused()"), "true");

    // The game panel is in the side column, and the game starts with the editor's assets
    prv_host_frames(host, 2);
    prv_area(editor, "gamePlay", game_view);
    DTR_ASSERT(game_view[0] >= 480);
    DTR_ASSERT(host->programs[host->game].view.rect.x >= 480.0f);
    DTR_ASSERT(host->programs[host->game].view.rect.w > 0.0f);
    DTR_ASSERT_EQ_INT(game->graphics->sheet.width, editor->graphics->sheet.width);
    DTR_ASSERT_EQ_STR(prv_js(game, "map.get(2, 2)"), "3");

    // A click on the sprite canvas gives the editor the keys back and paints; the game sees it
    (void)prv_js(editor, "st.activeTab = 1; st.sprSel = 0; st.sprCol = 9; 0");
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

    // The game changes its map; Esc, while the game has the keys, stops it
    DTR_ASSERT_EQ_STR(prv_js(game, "map.set(2, 2, 7), map.get(2, 2)"), "7");
    dtr_host_set_focus(host, host->game);
    prv_host_send(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE, 0);
    prv_host_send(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_ESCAPE, 0);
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

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_music_through_engine(void)
{
    static const char MUSIC[]           = "[{\"i\": 0, \"ch\": [5, 99, 1.5], \"f\": 7},"
                                          " {\"i\": \"x\", \"ch\": [2]}, {\"i\": 1, \"ch\": \"no\"}]";
    const dtr_console_options_t options = {.editor_dir = EDITOR_UI_EDITOR_DIR, .mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *editor;
    dtr_console_t              *game;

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
    (void)prv_js(editor, "st.activeTab = 4; st.musSel = 0; st.musCol = 0; 0");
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

// The console panel's messages, as source:level:text, joined by '|'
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
    const dtr_console_options_t options   = {.editor_dir = EDITOR_UI_EDITOR_DIR, .mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *editor;
    FILE                       *input;
    dtr_dev_msg_t               msg;
    int                         clear[4];
    int                         list[4];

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

    // Type errors from dithrkit, drawn in red below the game panel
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
    prv_area(editor, "consoleClear", clear);
    DTR_ASSERT(clear[0] >= 480);
    list[0] = 480;
    list[1] = clear[1] + clear[3];
    list[2] = 320;
    list[3] = 450 - list[1];
    DTR_ASSERT(prv_count_in(editor->graphics->overlay, list, 11) > 0); // UI_RED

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

    dtr_host_destroy(host);
    (void)fclose(input);
    (void)SDL_RemovePath("test_editor_ui_input.txt");
    (void)SDL_RemovePath(EDITOR_UI_CART_DIR "/dist/main.js");
    DTR_PASS();
}

static void test_map_slow_drag_pans(void)
{
    dtr_console_t *con = prv_open();
    int            view[4];
    int            pos_x;
    int            pos_y;
    int            step;

    prv_ctrl(con, SDL_SCANCODE_3);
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

    prv_ctrl(con, SDL_SCANCODE_3);
    prv_frames(con, 1);
    prv_area(con, "mapView", view);

    // Tiles are 8 pixels at zoom 1
    prv_move(con, view[0] + 3 * 8 + 2, view[1] + 2 * 8 + 7);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "3,2");
    prv_move(con, view[0], view[1]);
    prv_frames(con, 1);
    DTR_ASSERT_EQ_STR(prv_js(con, hover), "0,0");

    // The last pixel column and row of the view still belong to a tile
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

int main(void)
{
    DTR_TEST_BEGIN("editor_ui");

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_opens_the_cart_source);
    DTR_RUN_TEST(test_saves_to_project_files);
    DTR_RUN_TEST(test_png_sheet_is_not_overwritten);
    DTR_RUN_TEST(test_tabs_switch_by_key_and_click);
    DTR_RUN_TEST(test_sfx_rename);
    DTR_RUN_TEST(test_prompt_caret);
    DTR_RUN_TEST(test_music_rename);
    DTR_RUN_TEST(test_map_resize);
    DTR_RUN_TEST(test_map_rename_layer);
    DTR_RUN_TEST(test_sprite_goto);
    DTR_RUN_TEST(test_find);
    DTR_RUN_TEST(test_replace);
    DTR_RUN_TEST(test_goto_line);
    DTR_RUN_TEST(test_no_vim_mode);
    DTR_RUN_TEST(test_code_click_places_cursor);
    DTR_RUN_TEST(test_code_double_and_triple_click);
    DTR_RUN_TEST(test_code_click_when_scrolled);
    DTR_RUN_TEST(test_sprite_palette_and_canvas);
    DTR_RUN_TEST(test_sprite_content_layer);
    DTR_RUN_TEST(test_help_covers_the_content);
    DTR_RUN_TEST(test_play_edit_and_stop);
    DTR_RUN_TEST(test_console_panel);
    DTR_RUN_TEST(test_music_through_engine);
    DTR_RUN_TEST(test_map_slow_drag_pans);
    DTR_RUN_TEST(test_map_hover_tile);

    SDL_Quit();
    DTR_TEST_END();
}
