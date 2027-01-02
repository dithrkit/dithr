/**
 * \file            test_input.c
 * \brief           Unit tests for keyboard state and virtual input mapping
 */

#include "gamepad.h"
#include "input.h"
#include "mouse.h"
#include "test_harness.h"
#include "touch.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

// ------------------------------------------------------------------
// Keyboard state tests
// ------------------------------------------------------------------

static void test_key_btn_default_false(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();
    assert(keys != NULL);
    assert(!dtr_key_btn(keys, DTR_KEY_Z));
    assert(!dtr_key_btn(keys, DTR_KEY_LEFT));
    dtr_key_destroy(keys);
    printf("  PASS test_key_btn_default_false\n");
}

static void test_key_set_and_btn(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();
    dtr_key_set(keys, DTR_KEY_Z, true);
    assert(dtr_key_btn(keys, DTR_KEY_Z));
    assert(!dtr_key_btn(keys, DTR_KEY_X));

    dtr_key_set(keys, DTR_KEY_Z, false);
    assert(!dtr_key_btn(keys, DTR_KEY_Z));
    dtr_key_destroy(keys);
    printf("  PASS test_key_set_and_btn\n");
}

static void test_key_btnp(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Frame 1: press Z
    dtr_key_set(keys, DTR_KEY_Z, true);
    assert(dtr_key_btnp(keys, DTR_KEY_Z)); // first frame pressed → true

    // Frame 2: still held
    dtr_key_update(keys, 0.016f);           // copies current→previous
    assert(!dtr_key_btnp(keys, DTR_KEY_Z)); // held, not newly pressed

    // Frame 3: release
    dtr_key_set(keys, DTR_KEY_Z, false);
    assert(!dtr_key_btnp(keys, DTR_KEY_Z));

    // Frame 4: re-press
    dtr_key_update(keys, 0.016f);
    dtr_key_set(keys, DTR_KEY_Z, true);
    assert(dtr_key_btnp(keys, DTR_KEY_Z)); // new press → true

    dtr_key_destroy(keys);
    printf("  PASS test_key_btnp\n");
}

static void test_key_out_of_range(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();
    dtr_key_set(keys, DTR_KEY_NONE, true);
    assert(!dtr_key_btn(keys, DTR_KEY_NONE));
    assert(!dtr_key_btn(keys, DTR_KEY_COUNT));
    dtr_key_destroy(keys);
    printf("  PASS test_key_out_of_range\n");
}

// ------------------------------------------------------------------
// Parse binding tests
// ------------------------------------------------------------------

static void test_parse_key_binding(void)
{
    dtr_binding_t bind;

    assert(dtr_input_parse_binding("KEY_LEFT", &bind));
    assert(bind.type == DTR_BIND_KEY);
    assert(bind.code == DTR_KEY_LEFT);

    assert(dtr_input_parse_binding("KEY_SPACE", &bind));
    assert(bind.type == DTR_BIND_KEY);
    assert(bind.code == DTR_KEY_SPACE);

    assert(dtr_input_parse_binding("KEY_COMMA", &bind));
    assert(bind.type == DTR_BIND_KEY);
    assert(bind.code == DTR_KEY_COMMA);

    assert(!dtr_input_parse_binding("KEY_BOGUS", &bind));
    printf("  PASS test_parse_key_binding\n");
}

static void test_parse_pad_binding(void)
{
    dtr_binding_t bind;

    assert(dtr_input_parse_binding("PAD_A", &bind));
    assert(bind.type == DTR_BIND_PAD_BTN);
    assert(bind.code == (int32_t)DTR_PAD_A);

    assert(dtr_input_parse_binding("PAD_START", &bind));
    assert(bind.type == DTR_BIND_PAD_BTN);
    assert(bind.code == (int32_t)DTR_PAD_START);

    assert(!dtr_input_parse_binding("PAD_BOGUS", &bind));
    printf("  PASS test_parse_pad_binding\n");
}

static void test_parse_axis_binding(void)
{
    dtr_binding_t bind;

    assert(dtr_input_parse_binding("PAD_AXIS_LX", &bind));
    assert(bind.type == DTR_BIND_PAD_AXIS);
    assert(bind.code == DTR_PAD_AXIS_LX);
    assert(bind.threshold > 0.0f);

    assert(!dtr_input_parse_binding("PAD_AXIS_BOGUS", &bind));
    printf("  PASS test_parse_axis_binding\n");
}

static void test_parse_mouse_binding(void)
{
    dtr_binding_t bind;

    assert(dtr_input_parse_binding("MOUSE_LEFT", &bind));
    assert(bind.type == DTR_BIND_MOUSE_BTN);
    assert(bind.code == DTR_MOUSE_LEFT);

    assert(dtr_input_parse_binding("MOUSE_RIGHT", &bind));
    assert(bind.code == DTR_MOUSE_RIGHT);

    assert(!dtr_input_parse_binding("MOUSE_BOGUS", &bind));
    printf("  PASS test_parse_mouse_binding\n");
}

/**
 * The numbers of the bindings, which games keep in their players' saves: where a key or a button
 * is in these lists. When one is added, add it at the end. Never move one.
 */
static void test_binding_numbers(void)
{
    static const char *const KEYS[] = {
        "NONE",       "UP",       "DOWN",      "LEFT",   "RIGHT",  "Z",      "X",      "C",
        "V",          "SPACE",    "ENTER",     "ESCAPE", "LSHIFT", "RSHIFT", "A",      "B",
        "D",          "E",        "F",         "G",      "H",      "I",      "J",      "K",
        "L",          "M",        "N",         "O",      "P",      "Q",      "R",      "S",
        "T",          "U",        "W",         "Y",      "0",      "1",      "2",      "3",
        "4",          "5",        "6",         "7",      "8",      "9",      "F1",     "F2",
        "F3",         "F4",       "F5",        "F6",     "F7",     "F8",     "F9",     "F10",
        "F11",        "F12",      "BACKSPACE", "DELETE", "TAB",    "HOME",   "END",    "PAGEUP",
        "PAGEDOWN",   "LCTRL",    "RCTRL",     "LALT",   "RALT",   "GRAVE",  "SLASH",  "LGUI",
        "RGUI",       "LBRACKET", "RBRACKET",  "MINUS",  "EQUALS", "COMMA",  "PERIOD", "SEMICOLON",
        "APOSTROPHE", "BACKSLASH"};
    static const char *const PADS[]  = {"UP",
                                        "DOWN",
                                        "LEFT",
                                        "RIGHT",
                                        "A",
                                        "B",
                                        "X",
                                        "Y",
                                        "L1",
                                        "R1",
                                        "L2",
                                        "R2",
                                        "L3",
                                        "R3",
                                        "START",
                                        "SELECT",
                                        "GUIDE"};
    static const char *const AXES[]  = {"LX", "LY", "RX", "RY"};
    static const char *const MOUSE[] = {"LEFT", "MIDDLE", "RIGHT"};
    static const struct {
        const char        *prefix;
        const char *const *names;
        int32_t            count;
        int32_t            type;
    } LISTS[] = {
        {"KEY_", KEYS, DTR_KEY_COUNT, 0},
        {"PAD_", PADS, DTR_PAD_BTN_COUNT, 1},
        {"PAD_AXIS_", AXES, DTR_PAD_AXIS_L2, 2},
        {"MOUSE_", MOUSE, DTR_MOUSE_BTN_COUNT, 3},
    };
    dtr_binding_t bind;
    char          text[32];

    DTR_ASSERT_EQ_INT((int32_t)(sizeof(KEYS) / sizeof(KEYS[0])), DTR_KEY_COUNT);
    DTR_ASSERT_EQ_INT((int32_t)(sizeof(PADS) / sizeof(PADS[0])), DTR_PAD_BTN_COUNT);
    DTR_ASSERT_EQ_INT((int32_t)(sizeof(MOUSE) / sizeof(MOUSE[0])), DTR_MOUSE_BTN_COUNT);
    for (size_t list = 0; list < sizeof(LISTS) / sizeof(LISTS[0]); ++list) {
        for (int32_t idx = 0; idx < LISTS[list].count; ++idx) {
            SDL_snprintf(text, sizeof(text), "%s%s", LISTS[list].prefix, LISTS[list].names[idx]);
            DTR_ASSERT(dtr_input_parse_binding(text, &bind));
            DTR_ASSERT_EQ_INT((int32_t)bind.type, LISTS[list].type);
            DTR_ASSERT_EQ_INT(bind.code, idx);
        }
    }

    // The triggers and the fingers, which have no list
    DTR_ASSERT_EQ_INT(DTR_PAD_AXIS_L2, 4);
    DTR_ASSERT_EQ_INT(DTR_PAD_AXIS_R2, 5);
    DTR_ASSERT_EQ_INT(DTR_BIND_TOUCH, 4);
    DTR_PASS();
}

/** Each button, as cart.json names it and as the player reads it */
static void test_binding_names(void)
{
    static const struct {
        const char        *text;
        const char        *name;
        dtr_binding_type_t type;
        int32_t            code;
    } CASES[] = {
        {"KEY_Z", "Z", DTR_BIND_KEY, DTR_KEY_Z},
        {"KEY_SPACE", "SPACE", DTR_BIND_KEY, DTR_KEY_SPACE},
        {"PAD_UP", "PAD UP", DTR_BIND_PAD_BTN, DTR_PAD_UP},
        {"PAD_DOWN", "PAD DOWN", DTR_BIND_PAD_BTN, DTR_PAD_DOWN},
        {"PAD_LEFT", "PAD LEFT", DTR_BIND_PAD_BTN, DTR_PAD_LEFT},
        {"PAD_RIGHT", "PAD RIGHT", DTR_BIND_PAD_BTN, DTR_PAD_RIGHT},
        {"PAD_A", "PAD A", DTR_BIND_PAD_BTN, DTR_PAD_A},
        {"PAD_B", "PAD B", DTR_BIND_PAD_BTN, DTR_PAD_B},
        {"PAD_X", "PAD X", DTR_BIND_PAD_BTN, DTR_PAD_X},
        {"PAD_Y", "PAD Y", DTR_BIND_PAD_BTN, DTR_PAD_Y},
        {"PAD_L1", "PAD L1", DTR_BIND_PAD_BTN, DTR_PAD_L1},
        {"PAD_R1", "PAD R1", DTR_BIND_PAD_BTN, DTR_PAD_R1},
        {"PAD_L2", "PAD L2", DTR_BIND_PAD_BTN, DTR_PAD_L2},
        {"PAD_R2", "PAD R2", DTR_BIND_PAD_BTN, DTR_PAD_R2},
        {"PAD_L3", "PAD L3", DTR_BIND_PAD_BTN, DTR_PAD_L3},
        {"PAD_R3", "PAD R3", DTR_BIND_PAD_BTN, DTR_PAD_R3},
        {"PAD_START", "PAD START", DTR_BIND_PAD_BTN, DTR_PAD_START},
        {"PAD_SELECT", "PAD SELECT", DTR_BIND_PAD_BTN, DTR_PAD_SELECT},
        {"PAD_GUIDE", "PAD GUIDE", DTR_BIND_PAD_BTN, DTR_PAD_GUIDE},
        {"PAD_AXIS_LX", "LEFT STICK", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_LX},
        {"PAD_AXIS_LY", "LEFT STICK", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_LY},
        {"PAD_AXIS_RX", "RIGHT STICK", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_RX},
        {"PAD_AXIS_RY", "RIGHT STICK", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_RY},
        {"MOUSE_LEFT", "MOUSE LEFT", DTR_BIND_MOUSE_BTN, DTR_MOUSE_LEFT},
        {"MOUSE_MIDDLE", "MOUSE MIDDLE", DTR_BIND_MOUSE_BTN, DTR_MOUSE_MIDDLE},
        {"MOUSE_RIGHT", "MOUSE RIGHT", DTR_BIND_MOUSE_BTN, DTR_MOUSE_RIGHT},
        {"TOUCH_0", "TOUCH", DTR_BIND_TOUCH, 0},
        // cart.json has no name for these, but input.map takes them
        {NULL, "PAD L2", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_L2},
        {NULL, "PAD R2", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_R2},
        // What there is not
        {NULL, "NONE", DTR_BIND_KEY, DTR_KEY_NONE},
        {NULL, "NONE", DTR_BIND_KEY, -1},
        {NULL, "NONE", DTR_BIND_KEY, DTR_KEY_COUNT},
        {NULL, "NONE", DTR_BIND_PAD_BTN, -1},
        {NULL, "NONE", DTR_BIND_PAD_BTN, DTR_PAD_BTN_COUNT},
        {NULL, "NONE", DTR_BIND_PAD_AXIS, -1},
        {NULL, "NONE", DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_COUNT},
        {NULL, "NONE", DTR_BIND_MOUSE_BTN, -1},
        {NULL, "NONE", DTR_BIND_MOUSE_BTN, DTR_MOUSE_BTN_COUNT},
        {NULL, "NONE", DTR_BIND_TOUCH, -1},
        {NULL, "NONE", DTR_BIND_TOUCH, DTR_MAX_FINGERS},
        {NULL, "NONE", (dtr_binding_type_t)99, 1},
    };
    char longest[DTR_INPUT_NAME_LEN];

    for (size_t idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        dtr_binding_t bind = {CASES[idx].type, CASES[idx].code, 0.0f};
        char          name[DTR_INPUT_NAME_LEN];

        if (CASES[idx].text != NULL) {
            DTR_ASSERT(dtr_input_parse_binding(CASES[idx].text, &bind));
            DTR_ASSERT(bind.type == CASES[idx].type);
            DTR_ASSERT(bind.code == CASES[idx].code);
        }
        dtr_input_binding_name(&bind, name, sizeof(name));
        DTR_ASSERT(strcmp(name, CASES[idx].name) == 0);
    }

    // Every key's name fits
    for (int32_t key = 0; key < DTR_KEY_COUNT; ++key) {
        dtr_binding_t bind = {DTR_BIND_KEY, key, 0.0f};

        dtr_input_binding_name(&bind, longest, sizeof(longest));
        DTR_ASSERT(strcmp(longest, dtr_key_name((dtr_key_t)key)) == 0);
    }
    DTR_PASS();
}

static void test_parse_invalid_prefix(void)
{
    dtr_binding_t bind;

    assert(!dtr_input_parse_binding("BOGUS_LEFT", &bind));
    assert(!dtr_input_parse_binding("", &bind));
    printf("  PASS test_parse_invalid_prefix\n");
}

// ------------------------------------------------------------------
// Virtual input mapping tests
// ------------------------------------------------------------------

static void test_input_map_and_query(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    // Map "jump" → KEY_Z
    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_Z;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "jump", binds, 1);

    // Not pressed yet
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    assert(!dtr_input_btn(inp, "jump"));

    // Press the key
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    assert(dtr_input_btn(inp, "jump"));
    assert(dtr_input_btnp(inp, "jump")); // first frame → just pressed

    // Hold
    dtr_key_update(keys, 0.016f);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    assert(dtr_input_btn(inp, "jump"));
    assert(!dtr_input_btnp(inp, "jump")); // held → not just pressed

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    printf("  PASS test_input_map_and_query\n");
}

static void test_input_unknown_action(void)
{
    dtr_input_state_t *inp;

    inp = dtr_input_create();
    assert(!dtr_input_btn(inp, "nonexistent"));
    assert(!dtr_input_btnp(inp, "nonexistent"));
    assert(dtr_input_axis(inp, "nonexistent") == 0.0f);
    dtr_input_destroy(inp);
    printf("  PASS test_input_unknown_action\n");
}

static void test_input_clear(void)
{
    dtr_input_state_t *inp;
    dtr_binding_t      binds[1];

    inp                = dtr_input_create();
    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_A;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "fire", binds, 1);

    assert(dtr_input_axis(inp, "fire") == 0.0f); // action exists
    dtr_input_clear_action(inp, "fire");

    // Clearing should remove bindings but action stays in array
    dtr_input_clear_all(inp);
    assert(!dtr_input_btn(inp, "fire")); // action gone after clear_all

    dtr_input_destroy(inp);
    printf("  PASS test_input_clear\n");
}

static void test_input_map_negative_count(void)
{
    dtr_input_state_t *inp;
    dtr_binding_t      binds[1];

    inp                = dtr_input_create();
    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_A;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "fire", binds, -1);

    assert(inp->action_count == 1);
    assert(inp->actions[0].bind_count == 0);

    dtr_input_destroy(inp);
    printf("  PASS test_input_map_negative_count\n");
}

// ------------------------------------------------------------------
// Key name / scancode mapping
// ------------------------------------------------------------------

static void test_key_name(void)
{
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_UP), "UP") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_Z), "Z") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_SPACE), "SPACE") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_F12), "F12") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_EQUALS), "EQUALS") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_COMMA), "COMMA") == 0);
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_BACKSLASH), "BACKSLASH") == 0);

    // Out-of-range returns "NONE"
    DTR_ASSERT(strcmp(dtr_key_name(DTR_KEY_COUNT), "NONE") == 0);
    DTR_ASSERT(strcmp(dtr_key_name((dtr_key_t)-1), "NONE") == 0);
    DTR_PASS();
}

static void test_key_from_scancode(void)
{
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_UP), DTR_KEY_UP);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_Z), DTR_KEY_Z);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_SPACE), DTR_KEY_SPACE);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RETURN), DTR_KEY_ENTER);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_F1), DTR_KEY_F1);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_F9), DTR_KEY_F9);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_F10), DTR_KEY_F10);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_F11), DTR_KEY_F11);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_F12), DTR_KEY_F12);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_0), DTR_KEY_0);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_9), DTR_KEY_9);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_BACKSPACE), DTR_KEY_BACKSPACE);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_DELETE), DTR_KEY_DELETE);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_TAB), DTR_KEY_TAB);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_HOME), DTR_KEY_HOME);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_END), DTR_KEY_END);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_PAGEUP), DTR_KEY_PAGEUP);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_PAGEDOWN), DTR_KEY_PAGEDOWN);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RSHIFT), DTR_KEY_RSHIFT);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_LCTRL), DTR_KEY_LCTRL);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RCTRL), DTR_KEY_RCTRL);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_LALT), DTR_KEY_LALT);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RALT), DTR_KEY_RALT);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_LGUI), DTR_KEY_LGUI);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RGUI), DTR_KEY_RGUI);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_LEFTBRACKET), DTR_KEY_LBRACKET);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_RIGHTBRACKET), DTR_KEY_RBRACKET);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_COMMA), DTR_KEY_COMMA);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_PERIOD), DTR_KEY_PERIOD);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_SEMICOLON), DTR_KEY_SEMICOLON);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_APOSTROPHE), DTR_KEY_APOSTROPHE);
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_BACKSLASH), DTR_KEY_BACKSLASH);

    // Unmapped scancode returns NONE
    DTR_ASSERT_EQ_INT(dtr_key_from_scancode(SDL_SCANCODE_CAPSLOCK), DTR_KEY_NONE);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Input remap (alias for map)
// ------------------------------------------------------------------

static void test_input_remap(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    // Map "move" → KEY_LEFT
    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_LEFT;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "move", binds, 1);

    dtr_key_set(keys, DTR_KEY_LEFT, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "move"));

    // Remap "move" → KEY_RIGHT
    binds[0].code = DTR_KEY_RIGHT;
    dtr_input_remap(inp, "move", binds, 1);

    // LEFT should no longer fire "move"
    dtr_key_set(keys, DTR_KEY_LEFT, true);
    dtr_key_set(keys, DTR_KEY_RIGHT, false);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "move"));

    // RIGHT should fire "move"
    dtr_key_set(keys, DTR_KEY_RIGHT, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "move"));

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Input axis via gamepad binding
// ------------------------------------------------------------------

static void test_input_axis_with_gamepad(void)
{
    dtr_input_state_t   *inp;
    dtr_key_state_t     *keys;
    dtr_gamepad_state_t *pads;
    dtr_binding_t        binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();
    pads = dtr_gamepad_create();

    // Simulate connected pad
    pads->pads[0].connected = true;
    pads->count             = 1;

    // Map "horizontal" → PAD_AXIS_LX
    binds[0].type      = DTR_BIND_PAD_AXIS;
    binds[0].code      = DTR_PAD_AXIS_LX;
    binds[0].threshold = 0.1f;
    dtr_input_map(inp, "horizontal", binds, 1);

    // Axis at 0 — below threshold
    pads->pads[0].axes[DTR_PAD_AXIS_LX] = 0.0f;
    dtr_input_update(inp, keys, pads, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "horizontal"));
    DTR_ASSERT_NEAR(dtr_input_axis(inp, "horizontal"), 0.0f, 0.001f);

    // Axis above threshold
    pads->pads[0].axes[DTR_PAD_AXIS_LX] = 0.8f;
    dtr_input_update(inp, keys, pads, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "horizontal"));
    DTR_ASSERT_NEAR(dtr_input_axis(inp, "horizontal"), 0.8f, 0.001f);

    // Negative axis
    pads->pads[0].axes[DTR_PAD_AXIS_LX] = -0.6f;
    dtr_input_update(inp, keys, pads, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "horizontal"));
    DTR_ASSERT_NEAR(dtr_input_axis(inp, "horizontal"), -0.6f, 0.001f);

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    dtr_gamepad_destroy(pads);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Input with gamepad button binding
// ------------------------------------------------------------------

static void test_input_pad_button_binding(void)
{
    dtr_input_state_t   *inp;
    dtr_key_state_t     *keys;
    dtr_gamepad_state_t *pads;
    dtr_binding_t        binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();
    pads = dtr_gamepad_create();

    pads->pads[0].connected = true;
    pads->count             = 1;

    // Map "jump" → PAD_A
    binds[0].type      = DTR_BIND_PAD_BTN;
    binds[0].code      = DTR_PAD_A;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "jump", binds, 1);

    // Not pressed
    dtr_input_update(inp, keys, pads, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "jump"));

    // Press pad A
    pads->pads[0].btn_current[DTR_PAD_A] = true;
    dtr_input_update(inp, keys, pads, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "jump"));

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    dtr_gamepad_destroy(pads);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Multiple bindings per action
// ------------------------------------------------------------------

static void test_input_multiple_bindings(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[2];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    // Map "fire" → KEY_Z or KEY_X
    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_Z;
    binds[0].threshold = 0.0f;
    binds[1].type      = DTR_BIND_KEY;
    binds[1].code      = DTR_KEY_X;
    binds[1].threshold = 0.0f;
    dtr_input_map(inp, "fire", binds, 2);

    // Neither pressed
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "fire"));

    // Only second binding pressed
    dtr_key_set(keys, DTR_KEY_X, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "fire"));

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Input clear_action preserves other actions
// ------------------------------------------------------------------

static void test_input_clear_action_preserves_others(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_Z;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "jump", binds, 1);

    binds[0].code = DTR_KEY_X;
    dtr_input_map(inp, "fire", binds, 1);

    // Clear only "jump"
    dtr_input_clear_action(inp, "jump");

    // "fire" should still work
    dtr_key_set(keys, DTR_KEY_X, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "fire"));

    // "jump" should not fire (bindings cleared)
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "jump"));

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Frame-stable btnp tests
// ------------------------------------------------------------------

static void test_key_btnp_frame_stable(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press Z — btnp should return true for multiple reads in same frame
    dtr_key_set(keys, DTR_KEY_Z, true);
    DTR_ASSERT(dtr_key_btnp(keys, DTR_KEY_Z));
    DTR_ASSERT(dtr_key_btnp(keys, DTR_KEY_Z)); // stable: still true

    // Advance frame — btnp should expire
    dtr_key_update(keys, 0.016f);
    DTR_ASSERT(!dtr_key_btnp(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_input_btnp_frame_stable(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_Z;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "jump", binds, 1);

    // Press key and update virtual input
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btnp(inp, "jump"));
    DTR_ASSERT(dtr_input_btnp(inp, "jump")); // stable: still true

    // Advance key frame, update virtual input — btnp should expire
    dtr_key_update(keys, 0.016f);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btn(inp, "jump"));   // still held
    DTR_ASSERT(!dtr_input_btnp(inp, "jump")); // not just pressed

    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

/** An action, once in each frame: whether it was pressed, and whether it is held */
static void prv_expect_action(dtr_input_state_t   *inp,
                              dtr_key_state_t     *keys,
                              dtr_gamepad_state_t *pads,
                              dtr_mouse_state_t   *mouse,
                              dtr_touch_state_t   *touch,
                              bool                 pressed)
{
    dtr_input_update(inp, keys, pads, mouse, touch);
    DTR_ASSERT(dtr_input_btnp(inp, "act") == pressed);
    DTR_ASSERT(!dtr_input_btn(inp, "act"));
    dtr_key_update(keys, 0.016f);
    dtr_mouse_update(mouse);
    dtr_touch_update(touch);
    dtr_gamepad_update(pads);
}

static void test_input_btnp_quick_press(void)
{
    dtr_input_state_t   *inp   = dtr_input_create();
    dtr_key_state_t     *keys  = dtr_key_create();
    dtr_gamepad_state_t *pads  = dtr_gamepad_create();
    dtr_mouse_state_t   *mouse = dtr_mouse_create();
    dtr_touch_state_t   *touch = dtr_touch_create(320, 180);
    dtr_binding_t        binds[4];

    binds[0] = (dtr_binding_t){DTR_BIND_KEY, DTR_KEY_Z, 0.0f};
    binds[1] = (dtr_binding_t){DTR_BIND_MOUSE_BTN, DTR_MOUSE_LEFT, 0.0f};
    binds[2] = (dtr_binding_t){DTR_BIND_TOUCH, 0, 0.0f};
    binds[3] = (dtr_binding_t){DTR_BIND_PAD_BTN, DTR_PAD_A, 0.0f};
    dtr_input_map(inp, "act", binds, 4);
    prv_expect_action(inp, keys, pads, mouse, touch, false);

    // Down and up before the frame: pressed in that frame and no other
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_key_set(keys, DTR_KEY_Z, false);
    prv_expect_action(inp, keys, pads, mouse, touch, true);
    prv_expect_action(inp, keys, pads, mouse, touch, false);

    mouse->btn_current[DTR_MOUSE_LEFT] = false;
    mouse->btn_pressed[DTR_MOUSE_LEFT] = true;
    prv_expect_action(inp, keys, pads, mouse, touch, true);
    prv_expect_action(inp, keys, pads, mouse, touch, false);

    dtr_touch_on_down(touch, 7, 0.5f, 0.5f, 1.0f);
    dtr_touch_on_up(touch, 7);
    prv_expect_action(inp, keys, pads, mouse, touch, true);
    prv_expect_action(inp, keys, pads, mouse, touch, false);

    pads->pads[0].connected              = true;
    pads->pads[0].btn_pressed[DTR_PAD_A] = true;
    prv_expect_action(inp, keys, pads, mouse, touch, true);
    // dtr_gamepad_update does this for a pad that is really there
    pads->pads[0].btn_pressed[DTR_PAD_A] = false;
    prv_expect_action(inp, keys, pads, mouse, touch, false);

    dtr_touch_destroy(touch);
    dtr_mouse_destroy(mouse);
    dtr_gamepad_destroy(pads);
    dtr_key_destroy(keys);
    dtr_input_destroy(inp);
    DTR_PASS();
}

static void test_input_quick_press_reaches_fixed_step(void)
{
    dtr_input_state_t *inp  = dtr_input_create();
    dtr_key_state_t   *keys = dtr_key_create();
    dtr_binding_t      bind = {DTR_BIND_KEY, DTR_KEY_Z, 0.0f};

    dtr_input_map(inp, "act", &bind, 1);
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_key_set(keys, DTR_KEY_Z, false);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    dtr_key_update(keys, 0.004f);
    dtr_input_update(inp, keys, NULL, NULL, NULL);

    // The first fixed step comes a frame later, and still reads it
    inp->in_fixed_update = true;
    DTR_ASSERT(dtr_input_btnp(inp, "act"));
    dtr_input_consume_presses(inp);
    DTR_ASSERT(!dtr_input_btnp(inp, "act"));

    dtr_key_destroy(keys);
    dtr_input_destroy(inp);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Fixed-update pending press tests
// ------------------------------------------------------------------

static void test_key_btnp_pending_survives_frame(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press Z
    dtr_key_set(keys, DTR_KEY_Z, true);

    // Without in_fixed_update, btnp returns true (frame-counter path)
    DTR_ASSERT(dtr_key_btnp(keys, DTR_KEY_Z));

    // Advance frame (simulates end-of-frame update, no fixedUpdate ran)
    dtr_key_update(keys, 0.016f);

    // Frame-counter btnp expires
    DTR_ASSERT(!dtr_key_btnp(keys, DTR_KEY_Z));

    // But in fixedUpdate context, pending_press persists
    keys->in_fixed_update = true;
    DTR_ASSERT(dtr_key_btnp(keys, DTR_KEY_Z));

    // Consume clears it
    dtr_key_consume_presses(keys);
    DTR_ASSERT(!dtr_key_btnp(keys, DTR_KEY_Z));

    keys->in_fixed_update = false;
    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_input_btnp_pending_survives_frame(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_binding_t      binds[1];

    inp  = dtr_input_create();
    keys = dtr_key_create();

    binds[0].type      = DTR_BIND_KEY;
    binds[0].code      = DTR_KEY_Z;
    binds[0].threshold = 0.0f;
    dtr_input_map(inp, "jump", binds, 1);

    // Frame 1: press key, fixedUpdate does NOT run (0 ticks)
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(dtr_input_btnp(inp, "jump")); // visible in _update

    // Frame 2: key still held, fixedUpdate runs this time
    dtr_key_update(keys, 0.016f);
    dtr_input_update(inp, keys, NULL, NULL, NULL);

    // Normal (non-fixed) btnp expired — press was last frame
    DTR_ASSERT(!dtr_input_btnp(inp, "jump"));

    // In fixedUpdate context, pending_press is still live
    inp->in_fixed_update = true;
    DTR_ASSERT(dtr_input_btnp(inp, "jump"));

    // After consuming, second tick should NOT see it
    dtr_input_consume_presses(inp);
    DTR_ASSERT(!dtr_input_btnp(inp, "jump"));

    inp->in_fixed_update = false;
    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Key repeat (btnr) tests
// ------------------------------------------------------------------

static void test_key_btnr_initial_press(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Initial press should fire btnr
    dtr_key_set(keys, DTR_KEY_Z, true);
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_key_btnr_no_repeat_before_delay(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press the key
    dtr_key_set(keys, DTR_KEY_Z, true);

    // Advance time but stay under the repeat delay (0.35s)
    dtr_key_update(keys, 0.016f); // 16ms — frame 1
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_update(keys, 0.016f); // 32ms — frame 2
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));

    // Accumulate to just under the delay
    dtr_key_update(keys, 0.300f); // 332ms total — still under 350ms
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_key_btnr_fires_after_delay(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press the key
    dtr_key_set(keys, DTR_KEY_Z, true);

    // First update starts hold_time
    dtr_key_update(keys, 0.016f);

    // Cross the delay threshold
    dtr_key_update(keys, DTR_KEY_REPEAT_DELAY);
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

// A repeat on a frame with no fixed step reaches the next step, once
static void test_key_btnr_repeat_waits_for_fixed_step(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_key_latch_presses(keys);
    dtr_key_consume_presses(keys); // the press was read by a step
    dtr_key_update(keys, 0.016f);
    dtr_key_update(keys, DTR_KEY_REPEAT_DELAY);

    // This frame repeats but runs no step; the next frame does not repeat
    dtr_key_latch_presses(keys);
    dtr_key_update(keys, 0.001f);
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));
    dtr_key_latch_presses(keys);

    keys->in_fixed_update = true;
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));
    dtr_key_consume_presses(keys);
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));
    keys->in_fixed_update = false;

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_key_btnr_repeats_at_interval(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press and pass the delay
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_key_update(keys, DTR_KEY_REPEAT_DELAY + 0.01f);
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));

    // Advance by less than one interval — should not repeat
    dtr_key_update(keys, DTR_KEY_REPEAT_INTERVAL * 0.5f);
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));

    // Cross the next interval boundary — should repeat
    dtr_key_update(keys, DTR_KEY_REPEAT_INTERVAL);
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_key_btnr_stops_on_release(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();

    // Press, pass delay
    dtr_key_set(keys, DTR_KEY_Z, true);
    dtr_key_update(keys, DTR_KEY_REPEAT_DELAY + 0.01f);
    DTR_ASSERT(dtr_key_btnr(keys, DTR_KEY_Z));

    // Release the key
    dtr_key_set(keys, DTR_KEY_Z, false);
    dtr_key_update(keys, DTR_KEY_REPEAT_INTERVAL * 2.0f);
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_Z));

    dtr_key_destroy(keys);
    DTR_PASS();
}

static void test_key_btnr_out_of_range(void)
{
    dtr_key_state_t *keys;

    keys = dtr_key_create();
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_NONE));
    DTR_ASSERT(!dtr_key_btnr(keys, DTR_KEY_COUNT));
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Input with mouse and touch bindings
// ------------------------------------------------------------------

static void test_input_mouse_and_touch_bindings(void)
{
    dtr_input_state_t *inp;
    dtr_key_state_t   *keys;
    dtr_mouse_state_t *mouse;
    dtr_touch_state_t *touch;
    dtr_binding_t      bind = {0};

    inp   = dtr_input_create();
    keys  = dtr_key_create();
    mouse = dtr_mouse_create();
    touch = dtr_touch_create(320, 180);

    bind.type = DTR_BIND_MOUSE_BTN;
    bind.code = DTR_MOUSE_RIGHT;
    dtr_input_map(inp, "aim", &bind, 1);
    bind.type = DTR_BIND_TOUCH;
    bind.code = 0;
    dtr_input_map(inp, "tap", &bind, 1);

    dtr_input_update(inp, keys, NULL, mouse, touch);
    DTR_ASSERT(!dtr_input_btn(inp, "aim"));
    DTR_ASSERT(!dtr_input_btn(inp, "tap"));

    // Another button is not the one that is bound
    mouse->btn_current[DTR_MOUSE_LEFT] = true;
    dtr_input_update(inp, keys, NULL, mouse, touch);
    DTR_ASSERT(!dtr_input_btn(inp, "aim"));

    mouse->btn_current[DTR_MOUSE_RIGHT] = true;
    dtr_input_update(inp, keys, NULL, mouse, touch);
    DTR_ASSERT(dtr_input_btn(inp, "aim"));
    DTR_ASSERT(dtr_input_btnp(inp, "aim"));
    DTR_ASSERT(!dtr_input_btn(inp, "tap"));

    mouse->btn_current[DTR_MOUSE_RIGHT] = false;
    dtr_touch_on_down(touch, 7, 0.5f, 0.5f, 1.0f);
    dtr_input_update(inp, keys, NULL, mouse, touch);
    DTR_ASSERT(!dtr_input_btn(inp, "aim"));
    DTR_ASSERT(dtr_input_btn(inp, "tap"));

    // Without a mouse or a screen to touch they are not pressed
    dtr_input_update(inp, keys, NULL, NULL, NULL);
    DTR_ASSERT(!dtr_input_btn(inp, "tap"));

    dtr_touch_destroy(touch);
    dtr_mouse_destroy(mouse);
    dtr_input_destroy(inp);
    dtr_key_destroy(keys);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_input");

    // Keyboard state
    DTR_RUN_TEST(test_key_btn_default_false);
    DTR_RUN_TEST(test_key_set_and_btn);
    DTR_RUN_TEST(test_key_btnp);
    DTR_RUN_TEST(test_key_out_of_range);

    // Binding parser
    DTR_RUN_TEST(test_parse_key_binding);
    DTR_RUN_TEST(test_parse_pad_binding);
    DTR_RUN_TEST(test_parse_axis_binding);
    DTR_RUN_TEST(test_parse_mouse_binding);
    DTR_RUN_TEST(test_parse_invalid_prefix);
    DTR_RUN_TEST(test_binding_numbers);
    DTR_RUN_TEST(test_binding_names);

    // Virtual input mapping
    DTR_RUN_TEST(test_input_map_and_query);
    DTR_RUN_TEST(test_input_unknown_action);
    DTR_RUN_TEST(test_input_clear);
    DTR_RUN_TEST(test_input_map_negative_count);
    DTR_RUN_TEST(test_key_name);
    DTR_RUN_TEST(test_key_from_scancode);
    DTR_RUN_TEST(test_input_remap);
    DTR_RUN_TEST(test_input_axis_with_gamepad);
    DTR_RUN_TEST(test_input_pad_button_binding);
    DTR_RUN_TEST(test_input_multiple_bindings);
    DTR_RUN_TEST(test_input_clear_action_preserves_others);

    // Frame-stable btnp
    DTR_RUN_TEST(test_key_btnp_frame_stable);
    DTR_RUN_TEST(test_input_btnp_frame_stable);
    DTR_RUN_TEST(test_input_btnp_quick_press);
    DTR_RUN_TEST(test_input_quick_press_reaches_fixed_step);

    // Fixed-update pending press
    DTR_RUN_TEST(test_key_btnp_pending_survives_frame);
    DTR_RUN_TEST(test_input_btnp_pending_survives_frame);

    // Key repeat
    DTR_RUN_TEST(test_key_btnr_initial_press);
    DTR_RUN_TEST(test_key_btnr_no_repeat_before_delay);
    DTR_RUN_TEST(test_key_btnr_fires_after_delay);
    DTR_RUN_TEST(test_key_btnr_repeat_waits_for_fixed_step);
    DTR_RUN_TEST(test_key_btnr_repeats_at_interval);
    DTR_RUN_TEST(test_key_btnr_stops_on_release);
    DTR_RUN_TEST(test_key_btnr_out_of_range);
    DTR_RUN_TEST(test_input_mouse_and_touch_bindings);

    DTR_TEST_END();
}
