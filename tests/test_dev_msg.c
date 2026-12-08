/**
 * \file            test_dev_msg.c
 * \brief           Unit tests for console panel messages: parser, log and channel
 */

#include "console.h"
#include "dev_msg.h"
#include "runtime.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <stdio.h>

#if DEV_BUILD

static dtr_runtime_t *s_rt;

/** Parse a NUL-terminated line */
static bool prv_parse(const char *line, dtr_dev_msg_t *msg)
{
    return dtr_dev_msg_parse(s_rt->ctx, line, SDL_strlen(line), msg);
}

// ------------------------------------------------------------------
// Parser
// ------------------------------------------------------------------

static void test_parse_full_message(void)
{
    dtr_dev_msg_t msg;

    DTR_ASSERT(prv_parse("{\"source\":\"types\",\"level\":\"error\",\"text\":\"Bad type\","
                         "\"file\":\"src/main.ts\",\"line\":3,\"col\":5}",
                         &msg));
    DTR_ASSERT_EQ_INT(msg.source, DTR_DEV_SOURCE_TYPES);
    DTR_ASSERT_EQ_INT(msg.level, DTR_DEV_ERROR);
    DTR_ASSERT_EQ_STR(msg.text, "Bad type");
    DTR_ASSERT_EQ_STR(msg.file, "src/main.ts");
    DTR_ASSERT_EQ_INT(msg.line, 3);
    DTR_ASSERT_EQ_INT(msg.col, 5);
    DTR_ASSERT(!msg.clear);
    DTR_PASS();
}

static void test_parse_defaults_and_clear(void)
{
    dtr_dev_msg_t msg;

    // Level defaults to info; text, file and position may be left out
    DTR_ASSERT(prv_parse("{\"source\":\"build\",\"clear\":true}", &msg));
    DTR_ASSERT_EQ_INT(msg.source, DTR_DEV_SOURCE_BUILD);
    DTR_ASSERT_EQ_INT(msg.level, DTR_DEV_INFO);
    DTR_ASSERT(msg.clear);
    DTR_ASSERT_EQ_STR(msg.text, "");
    DTR_ASSERT_EQ_STR(msg.file, "");
    DTR_ASSERT_EQ_INT(msg.line, 0);

    // Unknown keys are ignored; null leaves a position out
    DTR_ASSERT(prv_parse("{\"source\":\"build\",\"level\":\"warning\",\"text\":\"x\","
                         "\"extra\":[1,2],\"line\":null,\"clear\":false}",
                         &msg));
    DTR_ASSERT_EQ_INT(msg.level, DTR_DEV_WARNING);
    DTR_ASSERT_EQ_INT(msg.line, 0);
    DTR_ASSERT(!msg.clear);
    DTR_PASS();
}

static void test_parse_rejects(void)
{
    static const char *const bad[] = {
        "",
        "not json",
        "[1,2]",
        "null",
        "\"build\"",
        "{}",
        "{\"text\":\"no source\"}",
        "{\"source\":\"game\",\"text\":\"only the runtime's own\"}",
        "{\"source\":\"dev\"}",
        "{\"source\":\"Build\"}",
        "{\"source\":3}",
        "{\"source\":\"build\",\"level\":\"fatal\"}",
        "{\"source\":\"build\",\"level\":null}",
        "{\"source\":\"build\",\"text\":42}",
        "{\"source\":\"build\",\"file\":{}}",
        "{\"source\":\"build\",\"line\":-1}",
        "{\"source\":\"build\",\"line\":1.5}",
        "{\"source\":\"build\",\"col\":\"5\"}",
        "{\"source\":\"build\",\"line\":1e12}",
        "{\"source\":\"build\",\"clear\":1}",
        "{\"source\":\"build\"} trailing",
    };
    dtr_dev_msg_t msg;

    for (size_t idx = 0; idx < countof(bad); ++idx) {
        if (prv_parse(bad[idx], &msg)) {
            fprintf(stderr, "  accepted: %s\n", bad[idx]);
            DTR_ASSERT(false);
        }
    }
    DTR_ASSERT(!dtr_dev_msg_parse(NULL, "{}", 2, &msg));
    DTR_PASS();
}

static void test_parse_cuts_long_text(void)
{
    dtr_dev_msg_t msg;
    char         *line;
    size_t        len;
    size_t        pos;

    // A text longer than the buffer, of two-byte characters: cut whole
    len  = 64 + 2 * DTR_DEV_MSG_TEXT_LEN;
    line = SDL_malloc(len + 1);
    DTR_ASSERT_NOT_NULL(line);
    pos = (size_t)SDL_snprintf(line, len, "{\"source\":\"build\",\"text\":\"a");
    while (pos + 2 < len - 3) {
        line[pos++] = (char)0xC3;
        line[pos++] = (char)0xA9; // é
    }
    line[pos++] = '"';
    line[pos++] = '}';
    line[pos]   = '\0';
    DTR_ASSERT(dtr_dev_msg_parse(s_rt->ctx, line, pos, &msg));
    SDL_free(line);
    len = SDL_strlen(msg.text);
    DTR_ASSERT(len < DTR_DEV_MSG_TEXT_LEN);
    DTR_ASSERT(len >= DTR_DEV_MSG_TEXT_LEN - 3);
    // "a" then whole é's: an odd length
    DTR_ASSERT_EQ_INT((int)(len % 2), 1);
    DTR_ASSERT_EQ_INT((unsigned char)msg.text[len - 1], 0xA9);
    DTR_PASS();
}

static void test_names(void)
{
    DTR_ASSERT_EQ_STR(dtr_dev_source_name(DTR_DEV_SOURCE_GAME), "game");
    DTR_ASSERT_EQ_STR(dtr_dev_source_name(DTR_DEV_SOURCE_DEV), "dev");
    DTR_ASSERT_EQ_STR(dtr_dev_source_name(DTR_DEV_SOURCE_BUILD), "build");
    DTR_ASSERT_EQ_STR(dtr_dev_source_name(DTR_DEV_SOURCE_TYPES), "types");
    DTR_ASSERT_EQ_STR(dtr_dev_level_name(DTR_DEV_INFO), "info");
    DTR_ASSERT_EQ_STR(dtr_dev_level_name(DTR_DEV_WARNING), "warning");
    DTR_ASSERT_EQ_STR(dtr_dev_level_name(DTR_DEV_ERROR), "error");
    DTR_PASS();
}

// ------------------------------------------------------------------
// Log
// ------------------------------------------------------------------

static void test_log_order_and_overflow(void)
{
    dtr_dev_log_t log;
    dtr_dev_msg_t msg;
    char          text[16];

    SDL_zero(log);
    DTR_ASSERT(!dtr_dev_log_take(&log, &msg));

    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_GAME, DTR_DEV_INFO, "one");
    dtr_dev_log_add(&log, &msg);
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_DEV, DTR_DEV_ERROR, "two");
    dtr_dev_log_add(&log, &msg);
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "one");
    DTR_ASSERT_EQ_INT(msg.source, DTR_DEV_SOURCE_GAME);
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "two");
    DTR_ASSERT_EQ_INT(msg.level, DTR_DEV_ERROR);
    DTR_ASSERT(!dtr_dev_log_take(&log, &msg));

    // Full: the oldest go, and the first message taken says how many
    for (int32_t idx = 0; idx < DTR_DEV_LOG_MAX + 3; ++idx) {
        SDL_snprintf(text, sizeof(text), "%d", (int)idx);
        dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_GAME, DTR_DEV_INFO, text);
        dtr_dev_log_add(&log, &msg);
    }
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_INT(msg.source, DTR_DEV_SOURCE_DEV);
    DTR_ASSERT_EQ_INT(msg.level, DTR_DEV_WARNING);
    DTR_ASSERT_EQ_STR(msg.text, "3 earlier messages were dropped");
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "3");
    for (int32_t idx = 4; idx < DTR_DEV_LOG_MAX + 3; ++idx) {
        DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    }
    DTR_ASSERT_EQ_STR(msg.text, "258");
    DTR_ASSERT(!dtr_dev_log_take(&log, &msg));

    // Build and type results stay when the game fills the log
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_TYPES, DTR_DEV_INFO, "");
    msg.clear = true;
    dtr_dev_log_add(&log, &msg);
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_TYPES, DTR_DEV_ERROR, "Bad type");
    dtr_dev_log_add(&log, &msg);
    for (int32_t idx = 0; idx < 2 * DTR_DEV_LOG_MAX; ++idx) {
        SDL_snprintf(text, sizeof(text), "%d", (int)idx);
        dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_GAME, DTR_DEV_INFO, text);
        dtr_dev_log_add(&log, &msg);
    }
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "258 earlier messages were dropped");
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT(msg.clear);
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "Bad type");
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "258");
    while (dtr_dev_log_take(&log, &msg)) {}
    DTR_ASSERT_EQ_STR(msg.text, "511");

    // With nothing else to drop, the oldest goes whatever its source
    for (int32_t idx = 0; idx < DTR_DEV_LOG_MAX + 1; ++idx) {
        SDL_snprintf(text, sizeof(text), "%d", (int)idx);
        dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_BUILD, DTR_DEV_ERROR, text);
        dtr_dev_log_add(&log, &msg);
    }
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "1 earlier message was dropped");
    DTR_ASSERT(dtr_dev_log_take(&log, &msg));
    DTR_ASSERT_EQ_STR(msg.text, "1");

    dtr_dev_log_free(&log);
    DTR_ASSERT_NULL(log.msgs);
    dtr_dev_log_free(NULL);
    dtr_dev_log_add(NULL, &msg);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Channel
// ------------------------------------------------------------------

/*
 * Input files for the reader thread, in the working directory: some C runtimes
 * make tmpfile() in a folder that needs more rights
 */
#define TEST_INPUT       "test_dev_msg_input.txt"
#define TEST_INPUT_EMPTY "test_dev_msg_empty.txt"
#define TEST_INPUT_HELD  "test_dev_msg_held.txt"

/** Wait, up to two seconds, for the reader thread to reach the end of its input */
static bool prv_wait(dtr_dev_channel_t *channel)
{
    for (int32_t idx = 0; idx < 200 && !dtr_dev_channel_ended(channel); ++idx) {
        SDL_Delay(10);
    }
    return dtr_dev_channel_ended(channel);
}

static void test_channel_put_and_take(void)
{
    dtr_dev_channel_t *channel;
    FILE              *input;
    char              *lines;
    char              *big;
    size_t             len;

    // A stream at its end: the thread stops at once, and put still works
    input = fopen(TEST_INPUT_EMPTY, "w+b");
    DTR_ASSERT_NOT_NULL(input);
    channel = dtr_dev_channel_open(input);
    DTR_ASSERT_NOT_NULL(channel);
    DTR_ASSERT(prv_wait(channel));
    (void)fclose(input);
    (void)SDL_RemovePath(TEST_INPUT_EMPTY);
    DTR_ASSERT_NULL(dtr_dev_channel_take(channel, &len));
    DTR_ASSERT_EQ_INT((int)len, 0);

    DTR_ASSERT(dtr_dev_channel_put(channel, "one", 3));
    DTR_ASSERT(dtr_dev_channel_put(channel, "two", 3));
    lines = dtr_dev_channel_take(channel, &len);
    DTR_ASSERT_NOT_NULL(lines);
    DTR_ASSERT_EQ_INT((int)len, 8);
    DTR_ASSERT(SDL_memcmp(lines, "one\ntwo\n", 8) == 0);
    SDL_free(lines);
    DTR_ASSERT_NULL(dtr_dev_channel_take(channel, &len));

    // Too long a line is dropped, and so is one that would pass the limit
    big = SDL_calloc(1, DTR_DEV_CHANNEL_LINE_MAX + 1);
    DTR_ASSERT_NOT_NULL(big);
    SDL_memset(big, 'x', DTR_DEV_CHANNEL_LINE_MAX + 1);
    DTR_ASSERT(!dtr_dev_channel_put(channel, big, DTR_DEV_CHANNEL_LINE_MAX + 1));
    len = 0;
    while (dtr_dev_channel_put(channel, big, DTR_DEV_CHANNEL_LINE_MAX)) {
        len += DTR_DEV_CHANNEL_LINE_MAX + 1;
    }
    DTR_ASSERT(len <= DTR_DEV_CHANNEL_BUF_MAX);
    DTR_ASSERT(len + DTR_DEV_CHANNEL_LINE_MAX + 1 > DTR_DEV_CHANNEL_BUF_MAX);
    SDL_free(big);
    lines = dtr_dev_channel_take(channel, &len);
    DTR_ASSERT_NOT_NULL(lines);
    SDL_free(lines);

    DTR_ASSERT(!dtr_dev_channel_put(NULL, "x", 1));
    DTR_ASSERT(!dtr_dev_channel_ended(NULL));
    DTR_ASSERT_NULL(dtr_dev_channel_take(NULL, &len));
    DTR_ASSERT_NULL(dtr_dev_channel_open(NULL));
    dtr_dev_channel_close(channel);
    dtr_dev_channel_close(NULL);
    DTR_PASS();
}

static void test_channel_reads_lines(void)
{
    static const char  expect[] = "first\nsecond\nthird\nlast\n";
    dtr_dev_channel_t *channel;
    FILE              *input;
    char              *lines;
    size_t             len;

    input = fopen(TEST_INPUT, "w+b");
    DTR_ASSERT_NOT_NULL(input);
    // CRLF ends a line too; empty lines are skipped; a line too long to keep is
    // skipped whole; the last line needs no newline
    DTR_ASSERT(fputs("first\r\nsecond\n\n", input) >= 0);
    for (int32_t idx = 0; idx < DTR_DEV_CHANNEL_LINE_MAX + 5; ++idx) {
        DTR_ASSERT(fputc('y', input) != EOF);
    }
    DTR_ASSERT(fputs("\nthird\nlast", input) >= 0);
    rewind(input);

    channel = dtr_dev_channel_open(input);
    DTR_ASSERT_NOT_NULL(channel);
    DTR_ASSERT(prv_wait(channel));
    lines = dtr_dev_channel_take(channel, &len);
    DTR_ASSERT_NOT_NULL(lines);
    DTR_ASSERT_EQ_INT((int)len, (int)(sizeof(expect) - 1));
    DTR_ASSERT(SDL_memcmp(lines, expect, len) == 0);
    SDL_free(lines);
    dtr_dev_channel_close(channel);
    (void)fclose(input);
    (void)SDL_RemovePath(TEST_INPUT);

    /*
     * Let go while the thread may still be reading: it frees the channel
     * itself. The file stays open, as the thread may not be done with it.
     */
    input = fopen(TEST_INPUT_HELD, "w+b");
    DTR_ASSERT_NOT_NULL(input);
    for (int32_t idx = 0; idx < 2000; ++idx) {
        DTR_ASSERT(fputs("{\"source\":\"build\"}\n", input) >= 0);
    }
    rewind(input);
    channel = dtr_dev_channel_open(input);
    DTR_ASSERT_NOT_NULL(channel);
    dtr_dev_channel_close(channel);
    DTR_PASS();
}

#endif // DEV_BUILD

int main(void)
{
    DTR_TEST_BEGIN("dev_msg");

#if DEV_BUILD
    s_rt = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (s_rt == NULL) {
        fprintf(stderr, "  SKIP no JS runtime\n");
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_parse_full_message);
    DTR_RUN_TEST(test_parse_defaults_and_clear);
    DTR_RUN_TEST(test_parse_rejects);
    DTR_RUN_TEST(test_parse_cuts_long_text);
    DTR_RUN_TEST(test_names);
    DTR_RUN_TEST(test_log_order_and_overflow);
    DTR_RUN_TEST(test_channel_put_and_take);
    DTR_RUN_TEST(test_channel_reads_lines);

    dtr_runtime_destroy(s_rt);
#else
    fprintf(stderr, "  SKIP console panel messages are in the dev runtime only\n");
#endif

    DTR_TEST_END();
}
