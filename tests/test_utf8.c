/**
 * \file            test_utf8.c
 * \brief           Unit tests for reading text one character at a time
 */

#include "test_harness.h"
#include "utf8.h"

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

/** Whether a text starts with a character of a length */
static bool prv_reads(const char *str, uint32_t code, int32_t len)
{
    int32_t  got_len = 0;
    uint32_t got     = dtr_utf8_read(str, &got_len);

    return got == code && got_len == len;
}

// The first and the last character of each length
static void test_lengths(void)
{
    DTR_ASSERT(prv_reads("\x01", 0x01, 1));
    DTR_ASSERT(prv_reads("\x7F", 0x7F, 1));
    DTR_ASSERT(prv_reads("\xC2\x80", 0x80, 2));
    DTR_ASSERT(prv_reads("\xDF\xBF", 0x7FF, 2));
    DTR_ASSERT(prv_reads("\xE0\xA0\x80", 0x800, 3));
    DTR_ASSERT(prv_reads("\xEF\xBF\xBF", 0xFFFF, 3));
    DTR_ASSERT(prv_reads("\xF0\x90\x80\x80", 0x10000, 4));
    DTR_ASSERT(prv_reads("\xF4\x8F\xBF\xBF", 0x10FFFF, 4));
    // What comes after it is not read
    DTR_ASSERT(prv_reads("\xC3\xA9t\xC3", 0xE9, 2));
    DTR_PASS();
}

// Every character comes back as it was written
static void test_write(void)
{
    for (uint32_t code = 1; code <= 0x10FFFF; ++code) {
        char    text[DTR_UTF8_MAX_LEN + 1];
        int32_t len = 0;

        dtr_utf8_write(text, code);
        if (dtr_utf8_read(text, &len) != code || strlen(text) != (size_t)len) {
            DTR_ASSERT_EQ_INT((int)code, -1);
        }
    }
    DTR_PASS();
}

// Half of a surrogate pair, as QuickJS writes one out
static void test_half_a_pair(void)
{
    DTR_ASSERT(prv_reads("\xED\xA0\xBD", 0xD83D, 3));
    DTR_PASS();
}

static void test_broken_bytes(void)
{
    static const char *const BROKEN[] = {
        "\x80",             // The middle of a character
        "\xBF\xBF",         // Two of them
        "\xC3",             // Cut short by the end, at each length
        "\xE3\x81",         //
        "\xF0\x9F\x98",     //
        "\xC3t",            // Cut short by a letter
        "\xE3\x81t",        //
        "\xC1\xBF",         // Longer than the character needs, at each length
        "\xE0\x9F\xBF",     //
        "\xF0\x8F\xBF\xBF", //
        "\xF4\x90\x80\x80", // Past the last character
        "\xF8\x88\x80\x80", // No such first byte
        "\xFF",             //
    };

    for (size_t idx = 0; idx < sizeof(BROKEN) / sizeof(BROKEN[0]); ++idx) {
        DTR_ASSERT(prv_reads(BROKEN[idx], DTR_UTF8_BAD, 1));
    }
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("UTF-8");

    DTR_RUN_TEST(test_lengths);
    DTR_RUN_TEST(test_write);
    DTR_RUN_TEST(test_half_a_pair);
    DTR_RUN_TEST(test_broken_bytes);

    DTR_TEST_END();
}
