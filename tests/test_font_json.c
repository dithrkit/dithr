/**
 * \file            test_font_json.c
 * \brief           Unit tests for a cart's fonts: reading the files, and drawing with them
 */

#include "font.h"
#include "font_json.h"
#include "graphics.h"
#include "test_harness.h"
#include "utf8.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static JSRuntime      *s_rt;
static JSContext      *s_ctx;
static dtr_cart_font_t s_font;

static void prv_setup(void)
{
    s_rt  = JS_NewRuntime();
    s_ctx = JS_NewContext(s_rt);
}

static void prv_teardown(void)
{
    dtr_gfx_font_free(&s_font);
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    s_ctx = NULL;
    s_rt  = NULL;
}

static bool prv_parse(const char *json)
{
    dtr_gfx_font_free(&s_font);
    return dtr_font_json_parse(s_ctx, json, strlen(json), "talk.json", &s_font);
}

static int32_t prv_idx(char chr)
{
    return (int32_t)(uint8_t)chr - DTR_CART_FONT_FIRST;
}

/** Whether rows are those of a picture: '#' is a pixel, and '/' ends a row */
static bool prv_rows_look_like(const uint32_t *rows, const char *picture)
{
    uint32_t bits = 0;
    int32_t  row  = 0;
    int32_t  col  = 0;

    for (;; ++picture) {
        if (*picture == '/' || *picture == '\0') {
            if (rows[row] != bits) {
                return false;
            }
            bits = 0;
            col  = 0;
            ++row;
            if (*picture == '\0') {
                break;
            }
            continue;
        }
        if (*picture == '#') {
            bits |= (uint32_t)1 << (31 - col);
        }
        ++col;
    }
    return row == s_font.height;
}

/** Whether a letter has the rows of a picture of it */
static bool prv_looks_like(int32_t weight, char chr, const char *picture)
{
    return prv_rows_look_like(s_font.rows[weight][prv_idx(chr)], picture);
}

/** The same for a letter past ASCII, and how far it moves the text; false without one */
static bool prv_wide_is(int32_t weight, uint32_t code, int32_t advance, const char *picture)
{
    const dtr_wide_letters_t *wide = s_font.wide;
    int32_t                   idx  = wide != NULL ? dtr_gfx_wide_letter(wide, code) : -1;

    if (idx < 0) {
        return false;
    }
    idx = (idx * wide->weights) + weight;
    return wide->advance[idx] == advance &&
           prv_rows_look_like(&wide->rows[(ptrdiff_t)idx * wide->height], picture);
}

// ------------------------------------------------------------------
// Reading a file
// ------------------------------------------------------------------

static void test_font_variable(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"talk\", \"height\": 3, \"gap\": 2, \"lines\": {\"cap\": 1},"
                         " \"letters\": {"
                         "\"A\": {\"width\": 3, \"rows\": \"40 a0 E0\"},"
                         "\"1\": {\"width\": 1, \"rows\": \"80 80 80\"},"
                         "\" \": {\"width\": 4, \"rows\": \"00 00 00\"},"
                         "\"\\\"\": {\"width\": 9, \"rows\": \"ff80 0000 0080\"},"
                         "\"\\u00e9\": {\"rows\": 5}, \"AB\": null}}"));
    DTR_ASSERT_EQ_STR(s_font.name, "talk");
    DTR_ASSERT_EQ_INT(s_font.height, 3);
    DTR_ASSERT_EQ_INT(s_font.gap, 2);
    DTR_ASSERT(!s_font.has_bold);
    DTR_ASSERT(!s_font.has_italic);
    // The gap is in the advance
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('A')], 5);
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('1')], 3);
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx(' ')], 6);
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('"')], 11);
    DTR_ASSERT(prv_looks_like(0, 'A', ".#./#.#/###"));
    DTR_ASSERT(prv_looks_like(0, '1', "#/#/#"));
    DTR_ASSERT(prv_looks_like(0, '"', "#########/........./........#"));
    prv_teardown();
    DTR_PASS();
}

// The widest letter there can be uses every bit of its rows
static void test_font_largest(void)
{
    char   json[1024];
    size_t len;

    prv_setup();
    len = (size_t)snprintf(json,
                           sizeof(json),
                           "{\"name\":\"big\",\"height\":32,\"gap\":16,"
                           "\"letters\":{\"~\":{\"width\":32,\"rows\":\"");
    for (int32_t row = 0; row < 32; ++row) {
        len += (size_t)snprintf(json + len, sizeof(json) - len, "%sffffffff", row > 0 ? " " : "");
    }
    (void)snprintf(json + len, sizeof(json) - len, "\"}}}");
    DTR_ASSERT(prv_parse(json));
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('~')], 48);
    for (int32_t row = 0; row < 32; ++row) {
        DTR_ASSERT(s_font.rows[0][prv_idx('~')][row] == 0xFFFFFFFFu);
    }
    prv_teardown();
    DTR_PASS();
}

// Every letter of a mono font is as wide as the font; one that was drawn wider is cut
static void test_font_mono(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"grid\", \"height\": 2, \"width\": 3, \"letters\": {"
                         "\"a\": {\"width\": 5, \"rows\": \"f8 08\"},"
                         "\"b\": {\"rows\": \"80 20\"}}}"));
    DTR_ASSERT(prv_looks_like(0, 'a', "###/..."));
    DTR_ASSERT(prv_looks_like(0, 'b', "#../..#"));
    for (int32_t idx = 0; idx <= DTR_CART_FONT_COUNT; ++idx) {
        DTR_ASSERT_EQ_INT(s_font.advance[0][idx], 4);
    }
    prv_teardown();
    DTR_PASS();
}

// Text is read by character: one that the font does not have is one box, however many bytes
static void test_font_text_past_ascii(void)
{
    dtr_graphics_t *gfx;
    uint8_t         box[16 * 16];

    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 6, \"letters\": {"
                         "\"a\": {\"width\": 2, \"rows\": \"c0 c0 c0 c0 c0 c0\"}}}"));
    gfx = dtr_gfx_create(16, 16);
    DTR_ASSERT_NOT_NULL(gfx);
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, &s_font, 1));
    DTR_ASSERT(dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "t"), 0));

    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "?", 1, 1, 7), 5);
    memcpy(box, gfx->framebuffer, sizeof(box));
    DTR_ASSERT_EQ_INT(box[17], 7);
    for (int32_t i = 0; i < 4; ++i) {
        // Of two, three and four bytes, and a byte that is no character
        static const char *const TEXTS[] = {"\xC3\xA9", "\xE3\x81\x8B", "\xF0\x9F\x98\x80", "\xFF"};

        dtr_gfx_cls(gfx, 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, TEXTS[i], 1, 1, 7), 5);
        DTR_ASSERT(memcmp(box, gfx->framebuffer, sizeof(box)) == 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, TEXTS[i]), 4);
    }
    // Control characters and the no-break space are spaces
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "\t\x7f\xC2\x80\xC2\xA0", 1, 1, 7), 4 * 3);
    for (int32_t i = 0; i < 16 * 16; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    dtr_gfx_destroy(gfx);
    prv_teardown();
    DTR_PASS();
}

// The small letters past ASCII that every font with any has, for their capitals
enum { ODD_LETTERS = 5 };

// The box of a font 3 rows high
#define BOX_3 "##/##/"

// Letters past ASCII are read by the character that is their key
static void test_font_wide_letters(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 3, \"letters\": {"
                         "\"\xE3\x81\x8B\": {\"width\": 9, \"rows\": \"ff80 0000 0080\"},"
                         "\"a\": {\"width\": 1, \"rows\": \"80 80 80\"},"
                         "\"\\u00e9\": {\"width\": 2, \"rows\": \"40 80 c0\"},"
                         "\"\xF0\x9F\x98\x80\": {\"width\": 3, \"rows\": \"a0 00 e0\"},"
                         "\"\\u00a0\": {\"width\": 5, \"rows\": \"00 00 00\"}},"
                         "\"bold\": {"
                         "\"\\u00e9\": {\"width\": 3, \"rows\": \"60 c0 e0\"}}}"));
    DTR_ASSERT_NOT_NULL(s_font.wide);
    DTR_ASSERT_EQ_INT(s_font.wide->count, 4 + ODD_LETTERS);
    DTR_ASSERT_EQ_INT(s_font.wide->weights, 2);
    for (int32_t idx = 1; idx < s_font.wide->count; ++idx) {
        DTR_ASSERT(s_font.wide->codes[idx - 1] < s_font.wide->codes[idx]);
    }
    DTR_ASSERT(prv_wide_is(0, 0xE9, 3, ".#/#./##"));
    DTR_ASSERT(prv_wide_is(0, 0x304B, 10, "#########/........./........#"));
    DTR_ASSERT(prv_wide_is(0, 0x1F600, 4, "#.#/.../###"));
    DTR_ASSERT(prv_wide_is(0, 0xA0, 6, "//"));
    // Bold has its own, and the box for one it lacks; the no-break space is its space
    DTR_ASSERT(prv_wide_is(1, 0xE9, 4, ".##/##./###"));
    DTR_ASSERT(prv_wide_is(1, 0x304B, 3, BOX_3));
    DTR_ASSERT(prv_wide_is(1, 0xA0, s_font.advance[1][0], "//"));
    DTR_ASSERT_EQ_INT(dtr_gfx_wide_letter(s_font.wide, 0xE8), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_wide_letter(s_font.wide, 'a'), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_wide_letter(s_font.wide, DTR_UTF8_BAD), -1);

    // In a mono font they are as wide as the rest, and cut there
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 1, \"width\": 2, \"letters\": {"
                         "\"\\u00e9\": {\"width\": 8, \"rows\": \"ff\"}}}"));
    DTR_ASSERT_EQ_INT(s_font.wide->weights, 1);
    DTR_ASSERT(prv_wide_is(0, 0xE9, 3, "##"));

    // Without any there is nothing to keep
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 1, \"letters\": {}}"));
    DTR_ASSERT_NULL(s_font.wide);
    prv_teardown();
    DTR_PASS();
}

// A small letter that is not drawn is its capital, in every script that has them
static void test_font_wide_capitals(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 3, \"letters\": {"
                         "\"\\u00c9\": {\"width\": 2, \"rows\": \"40 80 c0\"},"
                         "\"\\u0178\": {\"width\": 1, \"rows\": \"80 00 80\"},"
                         "\"\\u03a3\": {\"width\": 2, \"rows\": \"c0 80 c0\"},"
                         "\"\\u0416\": {\"width\": 3, \"rows\": \"a0 40 a0\"},"
                         "\"\\u0419\": {\"width\": 3, \"rows\": \"a0 e0 a0\"},"
                         "\"\\u0439\": {\"width\": 1, \"rows\": \"80 80 00\"},"
                         "\"\\u212a\": {\"width\": 1, \"rows\": \"80 80 80\"}},"
                         "\"bold\": {"
                         "\"\\u0416\": {\"width\": 4, \"rows\": \"90 60 90\"}}}"));
    DTR_ASSERT(prv_wide_is(0, 0xE9, 3, ".#/#./##"));
    DTR_ASSERT(prv_wide_is(0, 0xFF, 2, "#//#"));
    // Both small sigmas
    DTR_ASSERT(prv_wide_is(0, 0x3C3, 3, "##/#./##"));
    DTR_ASSERT(prv_wide_is(0, 0x3C2, 3, "##/#./##"));
    DTR_ASSERT(prv_wide_is(0, 0x436, 4, "#.#/.#./#.#"));
    DTR_ASSERT(prv_wide_is(1, 0x436, 5, "#..#/.##./#..#"));
    // One that is drawn stays, and in a weight that has neither it is the box
    DTR_ASSERT(prv_wide_is(0, 0x439, 2, "#/#/"));
    DTR_ASSERT(prv_wide_is(1, 0x439, 3, BOX_3));
    // The kelvin sign's small letter is ASCII's k, which has a letter of its own
    DTR_ASSERT(prv_looks_like(0, 'k', BOX_3));
    prv_teardown();
    DTR_PASS();
}

// Small letters that are not what their capital gives in lower case
static void test_font_wide_odd_capitals(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 3, \"letters\": {"
                         "\"I\": {\"width\": 1, \"rows\": \"80 80 80\"},"
                         "\"\\u039c\": {\"width\": 3, \"rows\": \"a0 e0 a0\"},"
                         "\"\\u1e9e\": {\"width\": 2, \"rows\": \"c0 80 c0\"}},"
                         "\"bold\": {"
                         "\"\\u0131\": {\"width\": 2, \"rows\": \"c0 c0 c0\"}}}"));
    // The Turkish i without a dot, the micro sign beside the small mu, and the sharp s
    DTR_ASSERT(prv_wide_is(0, 0x131, 2, "#/#/#"));
    DTR_ASSERT(prv_wide_is(0, 0xB5, 4, "#.#/###/#.#"));
    DTR_ASSERT(prv_wide_is(0, 0x3BC, 4, "#.#/###/#.#"));
    DTR_ASSERT(prv_wide_is(0, 0xDF, 3, "##/#./##"));
    // One that is drawn stays, and one whose capital is missing too is the box
    DTR_ASSERT(prv_wide_is(1, 0x131, 3, "##/##/##"));
    DTR_ASSERT(prv_wide_is(0, 0x17F, 3, BOX_3));
    DTR_ASSERT(prv_wide_is(1, 0xB5, 3, BOX_3));
    prv_teardown();
    DTR_PASS();
}

// The bytes of an e with an accent, each taken for a character, are another key
static void test_font_wide_key_bytes(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 1, \"letters\": {"
                         "\"\\u00c3\\u00a9\": {\"width\": 8, \"rows\": \"ff\"},"
                         "\"\\u00e9\": {\"width\": 2, \"rows\": \"c0\"}}}"));
    DTR_ASSERT(prv_wide_is(0, 0xE9, 3, "##"));
    prv_teardown();
    DTR_PASS();
}

// dithr before cart format 4 never read these, so a mistake in one does not stop the font
static void test_font_wide_mistakes(void)
{
    static const char *const LETTERS[] = {
        "5",
        "null",
        "{}",
        "{\"width\": 2}",
        "{\"width\": 0, \"rows\": \"80 80 80\"}",
        "{\"width\": 33, \"rows\": \"80 80 80\"}",
        "{\"width\": 2, \"rows\": \"80 80\"}",
        "{\"width\": 2, \"rows\": \"80 80 20\"}",
    };
    // No character past ASCII each: two of them, a control character, half a pair, none
    static const char *const KEYS[] = {"\\u00e9\\u00e9", "\\u00e9a", "\\u0080", "\\ud83d", ""};
    char                     json[512];

    prv_setup();
    for (size_t idx = 0; idx < sizeof(LETTERS) / sizeof(LETTERS[0]); ++idx) {
        (void)snprintf(json,
                       sizeof(json),
                       "{\"name\": \"t\", \"height\": 3, \"letters\": {"
                       "\"\\u00e8\": %s, \"\\u00ea\": %s,"
                       "\"\\u00e9\": {\"width\": 2, \"rows\": \"40 80 c0\"}}}",
                       LETTERS[idx],
                       LETTERS[idx]);
        DTR_ASSERT(prv_parse(json));
        DTR_ASSERT(prv_wide_is(0, 0xE8, 3, BOX_3));
        DTR_ASSERT(prv_wide_is(0, 0xEA, 3, BOX_3));
        DTR_ASSERT(prv_wide_is(0, 0xE9, 3, ".#/#./##"));
    }
    for (size_t idx = 0; idx < sizeof(KEYS) / sizeof(KEYS[0]); ++idx) {
        (void)snprintf(json,
                       sizeof(json),
                       "{\"name\": \"t\", \"height\": 1, \"letters\": {"
                       "\"%s\": {\"width\": 2, \"rows\": \"c0\"}}}",
                       KEYS[idx]);
        DTR_ASSERT(prv_parse(json));
        DTR_ASSERT_NULL(s_font.wide);
    }
    prv_teardown();
    DTR_PASS();
}

// The most letters past ASCII, and one more: the last is left out
static void test_font_wide_limit(void)
{
    enum { FIRST = 0x4E00, LETTER_LEN = 40 };
    size_t size = ((size_t)CONSOLE_MAX_FONT_LETTERS + 4) * LETTER_LEN;
    char  *json = malloc(size);
    size_t len;

    DTR_ASSERT_NOT_NULL(json);
    prv_setup();
    len = (size_t)snprintf(json, size, "{\"name\": \"t\", \"height\": 1, \"letters\": {");
    for (int32_t idx = 0; idx <= CONSOLE_MAX_FONT_LETTERS; ++idx) {
        len += (size_t)snprintf(json + len,
                                size - len,
                                "%s\"\\u%04x\":{\"width\":2,\"rows\":\"c0\"}",
                                idx > 0 ? "," : "",
                                (unsigned)(FIRST + idx));
    }
    (void)snprintf(json + len, size - len, "}}");
    DTR_ASSERT(prv_parse(json));
    DTR_ASSERT_EQ_INT(s_font.wide->count, CONSOLE_MAX_FONT_LETTERS + ODD_LETTERS);
    DTR_ASSERT(prv_wide_is(0, FIRST, 3, "##"));
    DTR_ASSERT(prv_wide_is(0, FIRST + CONSOLE_MAX_FONT_LETTERS - 1, 3, "##"));
    DTR_ASSERT_EQ_INT(dtr_gfx_wide_letter(s_font.wide, FIRST + CONSOLE_MAX_FONT_LETTERS), -1);
    prv_teardown();
    free(json);
    DTR_PASS();
}

// They are drawn, measured and wrapped as the ASCII ones are, in each style and at a scale
static void test_font_wide_text(void)
{
    // The same letters under ASCII names: what text in them must look like
    static const char *const ASCII = "ab ba\nab";
    static const char *const WIDE =
        "\xC3\xA9\xE3\x81\x8B \xE3\x81\x8B\xC3\xA9\n\xC3\xA9\xE3\x81\x8B";
    dtr_graphics_t *one;
    dtr_graphics_t *two;
    size_t          size = (size_t)64 * 48;

    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"t\", \"height\": 4, \"gap\": 1,"
                         "\"italic\": {\"right\": 1, \"left\": 3}, \"letters\": {"
                         "\"a\": {\"width\": 3, \"rows\": \"40 a0 e0 a0\"},"
                         "\"b\": {\"width\": 5, \"rows\": \"f8 88 a8 f8\"},"
                         "\"\\u00e9\": {\"width\": 3, \"rows\": \"40 a0 e0 a0\"},"
                         "\"\\u304b\": {\"width\": 5, \"rows\": \"f8 88 a8 f8\"}},"
                         "\"bold\": {"
                         "\"a\": {\"width\": 4, \"rows\": \"60 f0 f0 90\"},"
                         "\"b\": {\"width\": 6, \"rows\": \"fc cc cc fc\"},"
                         "\"\\u00e9\": {\"width\": 4, \"rows\": \"60 f0 f0 90\"},"
                         "\"\\u304b\": {\"width\": 6, \"rows\": \"fc cc cc fc\"}}}"));
    one = dtr_gfx_create(64, 48);
    two = dtr_gfx_create(64, 48);
    DTR_ASSERT(one != NULL && two != NULL);
    DTR_ASSERT(dtr_gfx_set_fonts(one, &s_font, 1));
    DTR_ASSERT(dtr_gfx_set_fonts(two, &s_font, 1));
    // All three have the same letters, and the first may go
    DTR_ASSERT_EQ_INT(s_font.wide->refs, 3);
    dtr_gfx_font_free(&s_font);
    DTR_ASSERT_NULL(s_font.wide);

    for (uint8_t style = 0; style < 4; ++style) {
        DTR_ASSERT(dtr_gfx_cart_font(one, dtr_gfx_find_font(one, "t"), style));
        DTR_ASSERT(dtr_gfx_cart_font(two, dtr_gfx_find_font(two, "t"), style));
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(one, ASCII), dtr_gfx_text_width(two, WIDE));
        for (int32_t scale = 1; scale <= 3; ++scale) {
            for (int32_t org = -9; org <= 50; ++org) {
                dtr_gfx_cls(one, 0);
                dtr_gfx_cls(two, 0);
                DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(one, ASCII, org, org, 7, scale),
                                  dtr_gfx_print_scaled(two, WIDE, org, org, 7, scale));
                DTR_ASSERT(memcmp(one->framebuffer, two->framebuffer, size) == 0);
            }
        }
        for (int32_t room = 1; room <= 40; ++room) {
            dtr_gfx_cls(one, 0);
            dtr_gfx_cls(two, 0);
            DTR_ASSERT_EQ_INT(dtr_gfx_print_wrapped(one, ASCII, 1, 1, room, 7),
                              dtr_gfx_print_wrapped(two, WIDE, 1, 1, room, 7));
            DTR_ASSERT(memcmp(one->framebuffer, two->framebuffer, size) == 0);
        }
    }
    // The fonts replaced by themselves, and by none
    DTR_ASSERT(dtr_gfx_set_fonts(one, one->fonts, one->font_count));
    DTR_ASSERT_EQ_INT(one->fonts[0].wide->refs, 2);
    DTR_ASSERT(dtr_gfx_set_fonts(one, NULL, 0));
    DTR_ASSERT_EQ_INT(two->fonts[0].wide->refs, 1);
    dtr_gfx_destroy(one);
    dtr_gfx_destroy(two);
    prv_teardown();
    DTR_PASS();
}

static void test_font_missing_letters(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"caps\", \"height\": 12, \"letters\": {"
                         "\"A\": {\"width\": 2, \"rows\": \"c0 0 0 0 0 0 0 0 0 0 0 0\"}}}") ==
               false);
    DTR_ASSERT(
        prv_parse("{\"name\": \"caps\", \"height\": 12, \"letters\": {"
                  "\"A\": {\"width\": 2, \"rows\": \"c0 00 00 00 00 00 00 00 00 00 00 00\"}},"
                  "\"bold\": {"
                  "\"B\": {\"width\": 3, \"rows\": \"e0 00 00 00 00 00 00 00 00 00 00 00\"}}}"));
    // A small letter is its capital
    DTR_ASSERT(prv_looks_like(0, 'a', "##///////////"));
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('a')], 3);
    // Without one it is a box with an X, two thirds as wide as the height, down to the
    // baseline that leaves a sixth of the height below it
    DTR_ASSERT(prv_looks_like(0,
                              'b',
                              "########/##....##/#.#..#.#/#.#..#.#/#..##..#/#..##..#/#.#..#.#/"
                              "#.#..#.#/##....##/########//"));
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx('b')], 9);
    DTR_ASSERT(memcmp(s_font.rows[0][prv_idx('b')],
                      s_font.rows[0][prv_idx('?')],
                      sizeof(s_font.rows[0][0])) == 0);
    // A space is empty, a third as wide as the height
    DTR_ASSERT(prv_looks_like(0, ' ', "///////////"));
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx(' ')], 5);
    // Every character past ASCII is the box too
    DTR_ASSERT_EQ_INT(s_font.advance[0][DTR_CART_FONT_COUNT], 9);
    DTR_ASSERT(memcmp(s_font.rows[0][DTR_CART_FONT_COUNT],
                      s_font.rows[0][prv_idx('?')],
                      sizeof(s_font.rows[0][0])) == 0);

    // Bold is filled in by itself: no letter comes from the regular ones but the space's width
    DTR_ASSERT(s_font.has_bold);
    DTR_ASSERT(prv_looks_like(1, 'b', "###///////////"));
    DTR_ASSERT_EQ_INT(s_font.advance[1][prv_idx('a')], 9);
    DTR_ASSERT_EQ_INT(s_font.advance[1][prv_idx(' ')], 5);

    // A font with no letters at all is boxes; a baseline of its own ends them
    DTR_ASSERT(prv_parse("{\"name\": \"none\", \"height\": 6, \"baseline\": 3, \"width\": 3,"
                         " \"letters\": {}}"));
    DTR_ASSERT(prv_looks_like(0, '!', "###/###/###///"));
    // ... as small as they come
    DTR_ASSERT(prv_parse("{\"name\": \"dot\", \"height\": 1, \"letters\": {}}"));
    DTR_ASSERT(prv_looks_like(0, '!', "#"));
    DTR_ASSERT_EQ_INT(s_font.advance[0][prv_idx(' ')], 2);
    prv_teardown();
    DTR_PASS();
}

static void test_font_italic(void)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"lean\", \"height\": 6, \"italic\": {\"right\": 2, "
                         "\"left\": 5}, \"bold\": null, \"letters\": {}}"));
    DTR_ASSERT(s_font.has_italic);
    DTR_ASSERT(!s_font.has_bold);
    DTR_ASSERT_EQ_INT(s_font.upright, 2);
    DTR_ASSERT_EQ_INT(s_font.back, 5);
    DTR_ASSERT(
        prv_parse("{\"name\": \"lean\", \"height\": 6, \"italic\": {\"right\": 0, \"left\": 6}, "
                  "\"letters\": {}}"));
    DTR_ASSERT(prv_parse("{\"name\": \"lean\", \"height\": 6, \"italic\": null, \"letters\": {}}"));
    DTR_ASSERT(!s_font.has_italic);
    prv_teardown();
    DTR_PASS();
}

static void test_font_reject(void)
{
    // What comes before ,"letters":{}} in a file that is wrong
    static const char *const BAD_HEAD[] = {
        "{\"height\":8",
        "{\"name\":\"\",\"height\":8",
        "{\"name\":5,\"height\":8",
        "{\"name\":\"a name that is one byte too long\",\"height\":8",
        "{\"name\":\"md\",\"height\":8",
        "{\"name\":\"mavee\",\"height\":8",
        "{\"name\":\"mavee mono\",\"height\":8",
        "{\"name\":\"ok\"",
        "{\"name\":\"ok\",\"height\":0",
        "{\"name\":\"ok\",\"height\":33",
        "{\"name\":\"ok\",\"height\":7.5",
        "{\"name\":\"ok\",\"height\":\"8\"",
        "{\"name\":\"ok\",\"height\":8,\"baseline\":0",
        "{\"name\":\"ok\",\"height\":8,\"baseline\":9",
        "{\"name\":\"ok\",\"height\":8,\"gap\":-1",
        "{\"name\":\"ok\",\"height\":8,\"gap\":17",
        "{\"name\":\"ok\",\"height\":8,\"width\":0",
        "{\"name\":\"ok\",\"height\":8,\"width\":33",
        "{\"name\":\"ok\",\"height\":8,\"width\":34",
        "{\"name\":\"ok\",\"height\":8,\"italic\":true",
        "{\"name\":\"ok\",\"height\":8,\"italic\":{}",
        "{\"name\":\"ok\",\"height\":8,\"italic\":{\"right\":3}",
        "{\"name\":\"ok\",\"height\":8,\"italic\":{\"right\":5,\"left\":4}",
        "{\"name\":\"ok\",\"height\":8,\"italic\":{\"right\":-1,\"left\":4}",
        "{\"name\":\"ok\",\"height\":8,\"italic\":{\"right\":2,\"left\":9}",
        "{\"name\":\"ok\",\"height\":8,\"bold\":[]",
    };
    // The letter A of a font two rows high
    static const char *const BAD_LETTER[] = {
        "null",
        "\"80 80\"",
        "{\"rows\":\"80 80\"}",
        "{\"width\":0,\"rows\":\"80 80\"}",
        "{\"width\":33,\"rows\":\"80 80\"}",
        "{\"width\":1.5,\"rows\":\"80 80\"}",
        "{\"width\":2}",
        "{\"width\":2,\"rows\":[128,128]}",
        "{\"width\":2,\"rows\":\"\"}",
        "{\"width\":2,\"rows\":\"80\"}",
        "{\"width\":2,\"rows\":\"80 80 80\"}",
        "{\"width\":2,\"rows\":\"8 80\"}",
        "{\"width\":2,\"rows\":\"800 80\"}",
        "{\"width\":2,\"rows\":\"8000000000 80\"}",
        "{\"width\":2,\"rows\":\"80,80\"}",
        "{\"width\":2,\"rows\":\"8g 80\"}",
        // A pixel in the third column
        "{\"width\":2,\"rows\":\"80 20\"}",
    };
    static const char *const BAD_FILE[] = {
        "",
        "{",
        "[]",
        "null",
        "{\"name\":\"ok\",\"height\":8}",
        "{\"name\":\"ok\",\"height\":8,\"letters\":[]}",
        "{\"name\":\"ok\",\"height\":8,\"letters\":null}",
    };
    char json[512];

    prv_setup();
    for (size_t idx = 0; idx < sizeof(BAD_HEAD) / sizeof(BAD_HEAD[0]); ++idx) {
        (void)snprintf(json, sizeof(json), "%s,\"letters\":{}}", BAD_HEAD[idx]);
        if (prv_parse(json)) {
            printf("taken: %s\n", json);
            DTR_ASSERT(false);
        }
    }
    for (size_t idx = 0; idx < sizeof(BAD_LETTER) / sizeof(BAD_LETTER[0]); ++idx) {
        (void)snprintf(json,
                       sizeof(json),
                       "{\"name\":\"ok\",\"height\":2,\"letters\":{\"A\":%s}}",
                       BAD_LETTER[idx]);
        if (prv_parse(json)) {
            printf("taken: %s\n", json);
            DTR_ASSERT(false);
        }
        // A bold letter is held to the same
        (void)snprintf(json,
                       sizeof(json),
                       "{\"name\":\"ok\",\"height\":2,\"letters\":{},\"bold\":{\"A\":%s}}",
                       BAD_LETTER[idx]);
        DTR_ASSERT(!prv_parse(json));
    }
    for (size_t idx = 0; idx < sizeof(BAD_FILE) / sizeof(BAD_FILE[0]); ++idx) {
        DTR_ASSERT(!prv_parse(BAD_FILE[idx]));
    }
    // The longest name there can be, and spaces around the rows
    DTR_ASSERT(prv_parse("{\"name\":\"a name of exactly 31 characters\",\"height\":2,"
                         "\"letters\":{\"A\":{\"width\":2,\"rows\":\" 80  80 \"}}}"));
    DTR_ASSERT(!dtr_font_json_parse(s_ctx, "{}", 2, "talk.json", NULL));
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// A built-in font drawn as a cart's own
// ------------------------------------------------------------------

enum { SCR_W = 96, SCR_H = 72 };

/** Write the letters of the font that is set on \p gfx as a font file has them */
static size_t prv_write_letters(dtr_graphics_t *gfx, char *out, size_t size)
{
    size_t len = 0;

    for (int32_t chr = DTR_CART_FONT_FIRST; chr < DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT;
         ++chr) {
        char        text[] = {(char)chr, '\0'};
        const char *quote  = chr == '"' || chr == '\\' ? "\\" : "";
        int32_t     height = dtr_gfx_text_height(gfx, text);

        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, text, 0, 0, 1);
        len += (size_t)snprintf(out + len,
                                size - len,
                                "%s\"%s%c\":{\"width\":%d,\"rows\":\"",
                                chr > DTR_CART_FONT_FIRST ? "," : "",
                                quote,
                                (char)chr,
                                (int)dtr_gfx_text_width(gfx, text));
        for (int32_t row = 0; row < height; ++row) {
            uint32_t bits = 0;

            for (int32_t col = 0; col < 32; ++col) {
                bits = (bits << 1) | gfx->framebuffer[(row * SCR_W) + col];
            }
            len += (size_t)snprintf(
                out + len, size - len, "%s%08x", row > 0 ? " " : "", (unsigned)bits);
        }
        len += (size_t)snprintf(out + len, size - len, "\"}");
    }
    return len;
}

/** Draw the same text in both fonts, every way there is, and compare every pixel */
static void prv_compare(dtr_graphics_t *own, dtr_graphics_t *cart, const char *text)
{
    static const struct {
        int32_t  pos_x;
        int32_t  pos_y;
        int32_t  scale;
        uint16_t pattern;
        bool     clip;
        bool     cam;
    } ways[] = {
        {3, 4, 1, 0, false, false},
        {-3, -2, 1, 0, false, false},
        {0, 0, 1, 0, false, false},
        {SCR_W - 5, SCR_H - 6, 1, 0, false, false},
        {12, 9, 1, 0, true, true},
        {12, 9, 1, 0xA5C3, true, false},
        {5, 5, 1, 0x5A5A, false, true},
        {-9, 3, 2, 0, false, false},
        {12, 9, 3, 0, true, false},
        {7, -5, 3, 0xA5C3, true, true},
    };
    dtr_graphics_t *both[] = {own, cart};

    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(own, text), dtr_gfx_text_width(cart, text));
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(own, text), dtr_gfx_text_height(cart, text));
    for (size_t idx = 0; idx < sizeof(ways) / sizeof(ways[0]); ++idx) {
        int32_t width[2];

        for (int32_t one = 0; one < 2; ++one) {
            dtr_graphics_t *gfx = both[one];

            dtr_gfx_cls(gfx, 2);
            if (ways[idx].clip) {
                dtr_gfx_clip(gfx, 13, 11, 41, 23);
            }
            dtr_gfx_camera(gfx, ways[idx].cam ? 4 : 0, ways[idx].cam ? -3 : 0);
            dtr_gfx_fillp(gfx, ways[idx].pattern);
            width[one] = dtr_gfx_print_scaled(
                gfx, text, ways[idx].pos_x, ways[idx].pos_y, 7, ways[idx].scale);
            dtr_gfx_fillp(gfx, 0);
            dtr_gfx_camera(gfx, 0, 0);
            dtr_gfx_clip_reset(gfx);
        }
        DTR_ASSERT_EQ_INT(width[0], width[1]);
        DTR_ASSERT_EQ_INT(own->cursor_x, cart->cursor_x);
        DTR_ASSERT_EQ_INT(own->cursor_y, cart->cursor_y);
        DTR_ASSERT(memcmp(own->framebuffer, cart->framebuffer, (size_t)SCR_W * SCR_H) == 0);
    }
    // Wrapped text measures its words in the font
    dtr_gfx_cls(own, 0);
    dtr_gfx_cls(cart, 0);
    dtr_gfx_print_wrapped(own, text, 1, 1, 60, 5);
    dtr_gfx_print_wrapped(cart, text, 1, 1, 60, 5);
    DTR_ASSERT(memcmp(own->framebuffer, cart->framebuffer, (size_t)SCR_W * SCR_H) == 0);
}

static void test_font_draws_as_the_built_in(void)
{
    static const struct {
        dtr_font_family_t family;
        dtr_font_size_t   size;
        int32_t           right;
        int32_t           left;
    } faces[] = {
        {DTR_FONT_FAMILY_MAVEE_MONO, DTR_FONT_SIZE_SM, DTR_FONT_SM_UPRIGHT, DTR_FONT_SM_BACK},
        {DTR_FONT_FAMILY_MAVEE_MONO, DTR_FONT_SIZE_MD, DTR_FONT_MD_UPRIGHT, DTR_FONT_MD_BACK},
        {DTR_FONT_FAMILY_MAVEE_MONO, DTR_FONT_SIZE_LG, DTR_FONT_LG_UPRIGHT, DTR_FONT_LG_BACK},
        {DTR_FONT_FAMILY_MAVEE_MONO, DTR_FONT_SIZE_XL, DTR_FONT_XL_UPRIGHT, DTR_FONT_XL_BACK},
        {DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_SM, DTR_FONT_VAR_SM_UPRIGHT, DTR_FONT_VAR_SM_BACK},
        {DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_MD, DTR_FONT_VAR_MD_UPRIGHT, DTR_FONT_VAR_MD_BACK},
        {DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_LG, DTR_FONT_VAR_LG_UPRIGHT, DTR_FONT_VAR_LG_BACK},
        {DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_XL, DTR_FONT_VAR_XL_UPRIGHT, DTR_FONT_VAR_XL_BACK},
    };
    enum { JSON_SIZE = 96 * 1024 };
    char           *json = malloc(JSON_SIZE);
    dtr_graphics_t *own  = dtr_gfx_create(SCR_W, SCR_H);
    dtr_graphics_t *cart = dtr_gfx_create(SCR_W, SCR_H);

    prv_setup();
    DTR_ASSERT(json != NULL && own != NULL && cart != NULL);
    for (size_t idx = 0; idx < sizeof(faces) / sizeof(faces[0]); ++idx) {
        size_t len;

        dtr_gfx_font_size(own, faces[idx].size);
        DTR_ASSERT(dtr_gfx_font_family(own, faces[idx].family));
        dtr_gfx_font_style(own, 0);
        len =
            (size_t)snprintf(json,
                             JSON_SIZE,
                             "{\"name\":\"copy\",\"height\":%d,\"gap\":%d,"
                             "\"italic\":{\"right\":%d,\"left\":%d},\"letters\":{",
                             (int)dtr_gfx_text_height(own, "A"),
                             (int)(dtr_gfx_print(own, "A", 0, 0, 1) - dtr_gfx_text_width(own, "A")),
                             (int)faces[idx].right,
                             (int)faces[idx].left);
        len += prv_write_letters(own, json + len, JSON_SIZE - len);
        len += (size_t)snprintf(json + len, JSON_SIZE - len, "},\"bold\":{");
        dtr_gfx_font_style(own, DTR_FONT_STYLE_BOLD);
        len += prv_write_letters(own, json + len, JSON_SIZE - len);
        len += (size_t)snprintf(json + len, JSON_SIZE - len, "}}");
        DTR_ASSERT(len < JSON_SIZE);
        DTR_ASSERT(prv_parse(json));
        DTR_ASSERT(dtr_gfx_set_fonts(cart, &s_font, 1));

        for (uint8_t style = 0; style < 4; ++style) {
            dtr_gfx_font_style(own, style);
            DTR_ASSERT(dtr_gfx_cart_font(cart, dtr_gfx_find_font(cart, "copy"), style));
            prv_compare(own, cart, "Quick\nfjords, 37 (gy)!");
            for (int32_t chr = DTR_CART_FONT_FIRST; chr < DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT;
                 chr += 3) {
                char text[] = {(char)chr, (char)(chr + 1), (char)(chr + 2), '\0'};

                // Past '~' there is the corgi, which no cart font has
                if (chr + 2 >= DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT) {
                    text[DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT - chr] = '\0';
                }
                prv_compare(own, cart, text);
            }
        }
    }
    dtr_gfx_destroy(cart);
    dtr_gfx_destroy(own);
    free(json);
    prv_teardown();
    DTR_PASS();
}

// A copy of each of dithr's own fonts draws as the font does, in every style it has
static void test_font_copy(void)
{
    static dtr_cart_font_t copy;
    dtr_graphics_t        *own    = dtr_gfx_create(SCR_W, SCR_H);
    dtr_graphics_t        *cart   = dtr_gfx_create(SCR_W, SCR_H);
    int32_t                copies = 0;

    DTR_ASSERT(own != NULL && cart != NULL);
    for (int32_t family = 0; family < DTR_FONT_FAMILY_COUNT; ++family) {
        for (int32_t size = 0; size < DTR_FONT_SIZE_COUNT; ++size) {
            bool styled = dtr_gfx_font_has_styles((dtr_font_size_t)size);

            if (!dtr_gfx_font_copy((dtr_font_family_t)family, (dtr_font_size_t)size, &copy)) {
                DTR_ASSERT(
                    !dtr_gfx_font_family_has((dtr_font_family_t)family, (dtr_font_size_t)size));
                continue;
            }
            ++copies;
            DTR_ASSERT_EQ_INT(copy.name[0], '\0');
            DTR_ASSERT(copy.has_bold == styled && copy.has_italic == styled);
            snprintf(copy.name, sizeof(copy.name), "copy");
            DTR_ASSERT(dtr_gfx_set_fonts(cart, &copy, 1));
            dtr_gfx_font_size(own, (dtr_font_size_t)size);
            DTR_ASSERT(dtr_gfx_font_family(own, (dtr_font_family_t)family));
            for (uint8_t style = 0; style < (styled ? 4 : 1); ++style) {
                dtr_gfx_font_style(own, style);
                DTR_ASSERT(dtr_gfx_cart_font(cart, dtr_gfx_find_font(cart, "copy"), style));
                for (int32_t chr = DTR_CART_FONT_FIRST;
                     chr < DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT;
                     chr += 5) {
                    char text[6] = "";

                    for (int32_t idx = 0;
                         idx < 5 && chr + idx < DTR_CART_FONT_FIRST + DTR_CART_FONT_COUNT;
                         ++idx) {
                        text[idx] = (char)(chr + idx);
                    }
                    prv_compare(own, cart, text);
                }
            }
        }
    }
    // mavee has no xs
    DTR_ASSERT_EQ_INT(copies, 9);
    DTR_ASSERT(!dtr_gfx_font_copy(DTR_FONT_FAMILY_COUNT, DTR_FONT_SIZE_SM, &copy));
    DTR_ASSERT(!dtr_gfx_font_copy(DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_COUNT, &copy));
    dtr_gfx_destroy(cart);
    dtr_gfx_destroy(own);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The fonts of a screen
// ------------------------------------------------------------------

static void prv_fonts(dtr_cart_font_t *fonts)
{
    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\": \"one\", \"height\": 4, \"letters\": {\"A\": {\"width\": 2, "
                         "\"rows\": \"c0 80 80 c0\"}}}"));
    fonts[0] = s_font;
    DTR_ASSERT(prv_parse("{\"name\": \"two\", \"height\": 3, \"italic\": {\"right\": 1, "
                         "\"left\": 3}, \"letters\": {}, \"bold\": {\"A\": {\"width\": 4, "
                         "\"rows\": \"f0 f0 f0\"}}}"));
    fonts[1] = s_font;
    prv_teardown();
}

DTR_GFX_TEST(test_font_set, 32, 16)
{
    static dtr_cart_font_t fonts[2];
    const dtr_cart_font_t *one;
    const dtr_cart_font_t *two;

    prv_fonts(fonts);
    DTR_ASSERT_NULL(dtr_gfx_find_font(gfx, "one"));
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, fonts, 2));
    one = dtr_gfx_find_font(gfx, "one");
    two = dtr_gfx_find_font(gfx, "two");
    DTR_ASSERT(one != NULL && two != NULL && one != two && one != &fonts[0]);
    DTR_ASSERT_NULL(dtr_gfx_find_font(gfx, "One"));
    DTR_ASSERT_NULL(dtr_gfx_find_font(gfx, NULL));

    // A style that a font does not have changes nothing
    DTR_ASSERT(dtr_gfx_cart_font(gfx, two, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC));
    DTR_ASSERT(!dtr_gfx_cart_font(gfx, one, DTR_FONT_STYLE_BOLD));
    DTR_ASSERT(!dtr_gfx_cart_font(gfx, one, DTR_FONT_STYLE_ITALIC));
    DTR_ASSERT(!dtr_gfx_cart_font(gfx, NULL, 0));
    DTR_ASSERT(gfx->cart_font == two);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "A"), 4);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A\nA"), 6);

    // A control character is as wide as a space, with nothing drawn
    DTR_ASSERT(dtr_gfx_cart_font(gfx, one, 0));
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "\x7F\xC2\x85\x01", 2, 2, 7), 6);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "\x7F\xC2\x85\x01"), 5);
    for (int32_t idx = 0; idx < 32 * 16; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }
    // ... and the draw palette gives the colour
    dtr_gfx_pal(gfx, 7, 9, false);
    dtr_gfx_print(gfx, "A", 2, 2, 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 9);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 3), 0);
    dtr_gfx_pal_reset(gfx);

    // Any other font takes its place, and it takes theirs
    dtr_gfx_font(gfx, 0, 0, 8, 8, ' ', 95);
    DTR_ASSERT(dtr_gfx_cart_font(gfx, one, 0));
    DTR_ASSERT(!gfx->custom_font.active);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A"), 4);
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_MD);
    DTR_ASSERT_NULL(gfx->cart_font);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A"), 13);
    DTR_ASSERT(dtr_gfx_cart_font(gfx, one, 0));
    dtr_gfx_font_reset(gfx);
    DTR_ASSERT_NULL(gfx->cart_font);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A"), 6);
    DTR_ASSERT(dtr_gfx_cart_font(gfx, one, 0));
    dtr_gfx_reset(gfx);
    DTR_ASSERT_NULL(gfx->cart_font);
    // ... a reset keeps the fonts themselves
    DTR_ASSERT_EQ_INT(gfx->font_count, 2);
    DTR_PASS();
}

// The font that is set stays set by its name when the fonts are replaced
DTR_GFX_TEST(test_font_replace, 32, 16)
{
    static dtr_cart_font_t fonts[2];
    dtr_cart_font_t        swap;

    prv_fonts(fonts);
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, fonts, 2));
    DTR_ASSERT(dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "two"), DTR_FONT_STYLE_BOLD));
    swap     = fonts[0];
    fonts[0] = fonts[1];
    fonts[1] = swap;
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, fonts, 2));
    DTR_ASSERT(gfx->cart_font == dtr_gfx_find_font(gfx, "two"));
    DTR_ASSERT_EQ_INT(gfx->font_style, DTR_FONT_STYLE_BOLD);

    // Its style gone, text is in xs
    fonts[0].has_bold = false;
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, fonts, 2));
    DTR_ASSERT_NULL(gfx->cart_font);
    DTR_ASSERT_EQ_INT(gfx->font_style, 0);
    // ... and so it is with the font gone
    DTR_ASSERT(dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "one"), 0));
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, fonts, 1));
    DTR_ASSERT_NULL(gfx->cart_font);
    // A font on the sprite sheet used in place of one that goes stays in use
    DTR_ASSERT(dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "two"), 0));
    dtr_gfx_font(gfx, 0, 0, 8, 7, ' ', 95);
    DTR_ASSERT(dtr_gfx_set_fonts(gfx, NULL, 5));
    DTR_ASSERT_NULL(gfx->cart_font);
    DTR_ASSERT(gfx->custom_font.active);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A"), 7);
    DTR_ASSERT_EQ_INT(gfx->font_count, 0);
    DTR_ASSERT_NULL(gfx->fonts);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("test_font_json");
    DTR_RUN_TEST(test_font_variable);
    DTR_RUN_TEST(test_font_largest);
    DTR_RUN_TEST(test_font_mono);
    DTR_RUN_TEST(test_font_text_past_ascii);
    DTR_RUN_TEST(test_font_wide_letters);
    DTR_RUN_TEST(test_font_wide_capitals);
    DTR_RUN_TEST(test_font_wide_odd_capitals);
    DTR_RUN_TEST(test_font_wide_key_bytes);
    DTR_RUN_TEST(test_font_wide_mistakes);
    DTR_RUN_TEST(test_font_wide_limit);
    DTR_RUN_TEST(test_font_wide_text);
    DTR_RUN_TEST(test_font_missing_letters);
    DTR_RUN_TEST(test_font_italic);
    DTR_RUN_TEST(test_font_reject);
    DTR_RUN_TEST(test_font_draws_as_the_built_in);
    DTR_RUN_TEST(test_font_copy);
    DTR_RUN_TEST(test_font_set);
    DTR_RUN_TEST(test_font_replace);
    DTR_TEST_END();
}
