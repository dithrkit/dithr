/**
 * \file            test_ui_text.c
 * \brief           Unit tests for keyboard editing of one line of text
 */

#include "test_harness.h"
#include "ui_text.h"

#include <stdint.h>
#include <string.h>

// UTF-8 for é (2 bytes), € (3 bytes) and an emoji (4 bytes, two UTF-16 units)
#define E_ACUTE "\xC3\xA9"
#define EURO    "\xE2\x82\xAC"
#define EMOJI   "\xF0\x9F\x98\x80"

static char   text[64];
static size_t text_len;

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static void prv_set(const char *str)
{
    text_len = strlen(str);
    memcpy(text, str, text_len);
}

static bool prv_is(const char *str)
{
    return text_len == strlen(str) && memcmp(text, str, text_len) == 0;
}

static dtr_ui_text_keys_t prv_no_keys(void)
{
    dtr_ui_text_keys_t keys;

    memset(&keys, 0, sizeof(keys));
    return keys;
}

static dtr_ui_text_keys_t prv_typed(const char *str)
{
    dtr_ui_text_keys_t keys = prv_no_keys();

    keys.typed     = str;
    keys.typed_len = strlen(str);
    return keys;
}

static dtr_ui_text_opts_t prv_limits(const char *allow, int32_t max_len)
{
    dtr_ui_text_opts_t opts;

    opts.allow     = allow;
    opts.allow_len = allow != NULL ? strlen(allow) : 0;
    opts.max_len   = max_len;
    return opts;
}

static dtr_ui_text_result_t
prv_edit(int32_t caret, const dtr_ui_text_keys_t *keys, const dtr_ui_text_opts_t *opts)
{
    dtr_ui_text_result_t res;

    res      = dtr_ui_text_edit(text, text_len, sizeof(text), caret, keys, opts);
    text_len = res.len;
    return res;
}

// ------------------------------------------------------------------
// Typing
// ------------------------------------------------------------------

static void test_typing(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    // At the end, which is where a negative caret is
    prv_set("ab");
    keys = prv_typed("c");
    res  = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("abc"));
    DTR_ASSERT_EQ_INT(res.caret, 3);
    DTR_ASSERT(res.changed && !res.submitted && !res.cancelled);

    // In the middle
    prv_set("ad");
    keys = prv_typed("bc");
    res  = prv_edit(1, &keys, NULL);
    DTR_ASSERT(prv_is("abcd"));
    DTR_ASSERT_EQ_INT(res.caret, 3);

    // Into an empty text
    prv_set("");
    keys = prv_typed("x");
    res  = prv_edit(0, &keys, NULL);
    DTR_ASSERT(prv_is("x"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_PASS();
}

static void test_nothing_pressed(void)
{
    dtr_ui_text_keys_t   keys = prv_no_keys();
    dtr_ui_text_result_t res;

    prv_set("abc");
    res = prv_edit(1, &keys, NULL);
    DTR_ASSERT(prv_is("abc"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_ASSERT(!res.changed && !res.submitted && !res.cancelled);

    // A caret past the end, or negative, is the end
    DTR_ASSERT_EQ_INT(prv_edit(99, &keys, NULL).caret, 3);
    DTR_ASSERT_EQ_INT(prv_edit(-1, &keys, NULL).caret, 3);
    DTR_ASSERT_EQ_INT(prv_edit(INT32_MIN, &keys, NULL).caret, 3);

    // No keyboard at all
    res = prv_edit(2, NULL, NULL);
    DTR_ASSERT(prv_is("abc"));
    DTR_ASSERT_EQ_INT(res.caret, 2);
    DTR_ASSERT(!res.changed);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Moving and deleting
// ------------------------------------------------------------------

static void test_caret_keys(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    prv_set("abc");
    keys      = prv_no_keys();
    keys.left = true;
    res       = prv_edit(2, &keys, NULL);
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_ASSERT(!res.changed);
    DTR_ASSERT_EQ_INT(prv_edit(0, &keys, NULL).caret, 0);

    keys       = prv_no_keys();
    keys.right = true;
    DTR_ASSERT_EQ_INT(prv_edit(1, &keys, NULL).caret, 2);
    DTR_ASSERT_EQ_INT(prv_edit(3, &keys, NULL).caret, 3);

    keys      = prv_no_keys();
    keys.home = true;
    DTR_ASSERT_EQ_INT(prv_edit(2, &keys, NULL).caret, 0);
    keys     = prv_no_keys();
    keys.end = true;
    DTR_ASSERT_EQ_INT(prv_edit(1, &keys, NULL).caret, 3);
    DTR_ASSERT(prv_is("abc"));
    DTR_PASS();
}

static void test_backspace_and_delete(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    prv_set("abcd");
    keys           = prv_no_keys();
    keys.backspace = true;
    res            = prv_edit(2, &keys, NULL);
    DTR_ASSERT(prv_is("acd"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_ASSERT(res.changed);
    // Nothing before the start
    res = prv_edit(0, &keys, NULL);
    DTR_ASSERT(prv_is("acd"));
    DTR_ASSERT(!res.changed);

    keys     = prv_no_keys();
    keys.del = true;
    res      = prv_edit(1, &keys, NULL);
    DTR_ASSERT(prv_is("ad"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_ASSERT(res.changed);
    // Nothing after the end
    res = prv_edit(2, &keys, NULL);
    DTR_ASSERT(prv_is("ad"));
    DTR_ASSERT(!res.changed);
    DTR_PASS();
}

static void test_keys_apply_before_typed_text(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    prv_set("ab");
    keys           = prv_typed("c");
    keys.backspace = true;
    res            = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("ac"));
    DTR_ASSERT_EQ_INT(res.caret, 2);

    prv_set("ab");
    keys      = prv_typed("x");
    keys.home = true;
    res       = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("xab"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_PASS();
}

static void test_enter_and_escape(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    prv_set("ab");
    keys       = prv_typed("c");
    keys.enter = true;
    res        = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("abc"));
    DTR_ASSERT(res.submitted && !res.cancelled && res.changed);

    keys        = prv_no_keys();
    keys.escape = true;
    res         = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("abc"));
    DTR_ASSERT(res.cancelled && !res.submitted && !res.changed);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Characters of more than one byte
// ------------------------------------------------------------------

static void test_wide_characters(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    // a, é, €, emoji, b: 1 + 1 + 1 + 2 + 1 UTF-16 units
    prv_set("a" E_ACUTE EURO EMOJI "b");
    keys = prv_no_keys();
    DTR_ASSERT_EQ_INT(prv_edit(-1, &keys, NULL).caret, 6);

    // The caret steps over a whole character
    keys.left = true;
    DTR_ASSERT_EQ_INT(prv_edit(5, &keys, NULL).caret, 3);
    DTR_ASSERT_EQ_INT(prv_edit(3, &keys, NULL).caret, 2);
    DTR_ASSERT_EQ_INT(prv_edit(2, &keys, NULL).caret, 1);
    keys       = prv_no_keys();
    keys.right = true;
    DTR_ASSERT_EQ_INT(prv_edit(3, &keys, NULL).caret, 5);
    DTR_ASSERT_EQ_INT(prv_edit(1, &keys, NULL).caret, 2);

    // A caret inside the emoji counts as just before it
    keys = prv_no_keys();
    DTR_ASSERT_EQ_INT(prv_edit(4, &keys, NULL).caret, 3);
    keys = prv_typed("x");
    res  = prv_edit(4, &keys, NULL);
    DTR_ASSERT(prv_is("a" E_ACUTE EURO "x" EMOJI "b"));
    DTR_ASSERT_EQ_INT(res.caret, 4);

    // Delete and Backspace take a whole character
    keys     = prv_no_keys();
    keys.del = true;
    res      = prv_edit(4, &keys, NULL);
    DTR_ASSERT(prv_is("a" E_ACUTE EURO "xb"));
    DTR_ASSERT_EQ_INT(res.caret, 4);
    keys           = prv_no_keys();
    keys.backspace = true;
    res            = prv_edit(3, &keys, NULL);
    DTR_ASSERT(prv_is("a" E_ACUTE "xb"));
    DTR_ASSERT_EQ_INT(res.caret, 2);
    res = prv_edit(2, &keys, NULL);
    DTR_ASSERT(prv_is("axb"));
    DTR_ASSERT_EQ_INT(res.caret, 1);

    // A key and typing in one frame: the text goes in where the key left the caret
    prv_set("a" EURO);
    keys      = prv_typed("x");
    keys.left = true;
    res       = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("ax" EURO));
    DTR_ASSERT_EQ_INT(res.caret, 2);

    // Typed wide characters move the caret by their units
    prv_set("ab");
    keys = prv_typed(EMOJI E_ACUTE);
    res  = prv_edit(1, &keys, NULL);
    DTR_ASSERT(prv_is("a" EMOJI E_ACUTE "b"));
    DTR_ASSERT_EQ_INT(res.caret, 4);
    DTR_PASS();
}

static void test_broken_bytes_are_walked_one_at_a_time(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;

    // A lead byte cut short, a stray continuation byte, and bytes that are never valid
    prv_set("a\xE2\x82");
    keys = prv_no_keys();
    DTR_ASSERT_EQ_INT(prv_edit(-1, &keys, NULL).caret, 3);
    keys.backspace = true;
    res            = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("a\xE2"));
    DTR_ASSERT_EQ_INT(res.caret, 2);

    prv_set("\x80\xFF\xF8");
    keys      = prv_no_keys();
    keys.left = true;
    DTR_ASSERT_EQ_INT(prv_edit(-1, &keys, NULL).caret, 2);
    keys     = prv_no_keys();
    keys.del = true;
    res      = prv_edit(1, &keys, NULL);
    DTR_ASSERT(prv_is("\x80\xF8"));

    // Deleting from between broken bytes can leave a whole character behind;
    // the caret then counts as before it, not inside it
    prv_set("\xF0\x9Fx\x98\x80");
    keys     = prv_no_keys();
    keys.del = true;
    res      = prv_edit(2, &keys, NULL);
    DTR_ASSERT(prv_is(EMOJI));
    DTR_ASSERT_EQ_INT(res.caret, 0);

    // Broken bytes are not typed in
    prv_set("");
    keys = prv_typed("\xF0\x9F"
                     "a\x80\xFF");
    res  = prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("a"));
    DTR_ASSERT_EQ_INT(res.caret, 1);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Limits
// ------------------------------------------------------------------

static void test_max_length(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_opts_t   opts;
    dtr_ui_text_result_t res;

    prv_set("abc");
    keys = prv_typed("defg");
    opts = prv_limits(NULL, 5);
    res  = prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("abcde"));
    DTR_ASSERT_EQ_INT(res.caret, 5);
    DTR_ASSERT(res.changed);

    // Full: nothing goes in
    keys = prv_typed("x");
    res  = prv_edit(2, &keys, &opts);
    DTR_ASSERT(prv_is("abcde"));
    DTR_ASSERT_EQ_INT(res.caret, 2);
    DTR_ASSERT(!res.changed);

    // An emoji needs two units; a later character that fits still goes in
    prv_set("abc");
    keys = prv_typed(EMOJI "d");
    opts = prv_limits(NULL, 4);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("abcd"));
    prv_set("ab");
    keys = prv_typed(EMOJI "d");
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("ab" EMOJI));

    // Deleting "x" joins the broken bytes around it into one character, with
    // the caret inside it; typing there splits it again, which counts
    prv_set("\xE0\xA0x\xA0");
    keys     = prv_typed("abc");
    keys.del = true;
    opts     = prv_limits(NULL, 4);
    res      = prv_edit(2, &keys, &opts);
    DTR_ASSERT(prv_is("\xE0\xA0"
                      "a"
                      "\xA0"));
    DTR_ASSERT_EQ_INT(dtr_ui_text_edit(text, text_len, sizeof(text), -1, NULL, NULL).caret, 4);

    // A text that is already too long is left alone, and can still be shortened
    prv_set("abcdef");
    keys = prv_typed("x");
    opts = prv_limits(NULL, 3);
    res  = prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("abcdef"));
    DTR_ASSERT(!res.changed);
    keys           = prv_no_keys();
    keys.backspace = true;
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("abcde"));

    // A limit of 0 takes nothing; no limit takes everything
    prv_set("");
    keys = prv_typed("x");
    opts = prv_limits(NULL, 0);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is(""));
    opts = prv_limits(NULL, -1);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("x"));
    DTR_PASS();
}

static void test_allowed_characters(void)
{
    dtr_ui_text_keys_t keys;
    dtr_ui_text_opts_t opts;

    prv_set("12");
    keys = prv_typed("3a4 -5");
    opts = prv_limits("0123456789", -1);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is("12345"));

    // Wide characters match as wholes, not by their bytes
    prv_set("");
    keys = prv_typed("e" E_ACUTE EURO "\xC3\xA8");
    opts = prv_limits(E_ACUTE "x", -1);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is(E_ACUTE));

    // An empty set allows nothing
    keys = prv_typed("a");
    opts = prv_limits("", -1);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is(E_ACUTE));
    DTR_PASS();
}

static void test_control_characters_are_dropped(void)
{
    dtr_ui_text_keys_t keys;
    dtr_ui_text_opts_t opts;

    prv_set("");
    keys = prv_typed("a\nb\tc\x7F\x1B"
                     "d");
    (void)prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("abcd"));

    // U+0085 is a control character, U+00A0 (no-break space) is not
    prv_set("");
    keys = prv_typed("\xC2\x85\xC2\xA0");
    (void)prv_edit(-1, &keys, NULL);
    DTR_ASSERT(prv_is("\xC2\xA0"));

    // Not even when the cart allows them
    prv_set("");
    keys = prv_typed("\n");
    opts = prv_limits("\n", -1);
    (void)prv_edit(-1, &keys, &opts);
    DTR_ASSERT(prv_is(""));
    DTR_PASS();
}

static void test_buffer_limit(void)
{
    dtr_ui_text_keys_t   keys;
    dtr_ui_text_result_t res;
    char                 tight[5];

    // Room for one more byte
    memcpy(tight, "abcd", 4);
    keys = prv_typed("xy");
    res  = dtr_ui_text_edit(tight, 4, sizeof(tight), -1, &keys, NULL);
    DTR_ASSERT_EQ_INT((int)res.len, 5);
    DTR_ASSERT(memcmp(tight, "abcdx", 5) == 0);
    DTR_ASSERT_EQ_INT(res.caret, 5);

    // A character that does not fit whole does not go in
    memcpy(tight, "abc", 3);
    keys = prv_typed(EURO);
    res  = dtr_ui_text_edit(tight, 3, sizeof(tight), -1, &keys, NULL);
    DTR_ASSERT_EQ_INT((int)res.len, 3);
    DTR_ASSERT(!res.changed);

    // Bad arguments edit nothing
    res = dtr_ui_text_edit(NULL, 0, 8, -1, &keys, NULL);
    DTR_ASSERT_EQ_INT((int)res.len, 0);
    DTR_ASSERT(!res.changed);
    res = dtr_ui_text_edit(tight, 6, sizeof(tight), -1, &keys, NULL);
    DTR_ASSERT_EQ_INT((int)res.len, 0);
    DTR_ASSERT(!res.changed);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The frame's typed text
// ------------------------------------------------------------------

static void test_append(void)
{
    char   typed[6];
    size_t len;

    len = dtr_ui_text_append(typed, 0, sizeof(typed), "ab");
    DTR_ASSERT_EQ_INT((int)len, 2);
    len = dtr_ui_text_append(typed, len, sizeof(typed), E_ACUTE);
    DTR_ASSERT_EQ_INT((int)len, 4);
    DTR_ASSERT(memcmp(typed, "ab" E_ACUTE, 4) == 0);

    // Two bytes left: the euro sign does not fit, and is not cut in half
    len = dtr_ui_text_append(typed, len, sizeof(typed), EURO "c");
    DTR_ASSERT_EQ_INT((int)len, 4);
    len = dtr_ui_text_append(typed, len, sizeof(typed), "cde");
    DTR_ASSERT_EQ_INT((int)len, 6);
    DTR_ASSERT(memcmp(typed, "ab" E_ACUTE "cd", 6) == 0);
    DTR_ASSERT_EQ_INT((int)dtr_ui_text_append(typed, len, sizeof(typed), "x"), 6);

    DTR_ASSERT_EQ_INT((int)dtr_ui_text_append(typed, 2, sizeof(typed), NULL), 2);
    DTR_ASSERT_EQ_INT((int)dtr_ui_text_append(typed, 2, sizeof(typed), ""), 2);
    DTR_ASSERT_EQ_INT((int)dtr_ui_text_append(NULL, 0, 4, "x"), 0);
    DTR_ASSERT_EQ_INT((int)dtr_ui_text_append(typed, 9, sizeof(typed), "x"), 9);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("UI Text");

    DTR_RUN_TEST(test_typing);
    DTR_RUN_TEST(test_nothing_pressed);
    DTR_RUN_TEST(test_caret_keys);
    DTR_RUN_TEST(test_backspace_and_delete);
    DTR_RUN_TEST(test_keys_apply_before_typed_text);
    DTR_RUN_TEST(test_enter_and_escape);
    DTR_RUN_TEST(test_wide_characters);
    DTR_RUN_TEST(test_broken_bytes_are_walked_one_at_a_time);
    DTR_RUN_TEST(test_max_length);
    DTR_RUN_TEST(test_allowed_characters);
    DTR_RUN_TEST(test_control_characters_are_dropped);
    DTR_RUN_TEST(test_buffer_limit);
    DTR_RUN_TEST(test_append);

    DTR_TEST_END();
}
