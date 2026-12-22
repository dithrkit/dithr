/**
 * \file            test_synth_json.c
 * \brief           Unit tests for the sfx.json and music.json loaders
 */

#include "synth_json.h"
#include "test_harness.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static JSRuntime          *s_rt;
static JSContext          *s_ctx;
static dtr_synth_sfx_t     s_defs[DTR_SYNTH_MAX_SFX];
static dtr_synth_pattern_t s_patterns[DTR_SYNTH_MAX_PATTERNS];
static dtr_synth_waves_t   s_waves;
static dtr_synth_name_t    s_names[DTR_SYNTH_MAX_SFX];

static void prv_setup(void)
{
    s_rt  = JS_NewRuntime();
    s_ctx = JS_NewContext(s_rt);
}

static void prv_teardown(void)
{
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    s_ctx = NULL;
    s_rt  = NULL;
}

static bool prv_sfx(const char *json)
{
    return dtr_synth_json_parse_sfx(s_ctx, json, strlen(json), s_defs, &s_waves, s_names);
}

static bool prv_music(const char *json)
{
    return dtr_synth_json_parse_music(s_ctx, json, strlen(json), s_patterns, s_names);
}

/** Build an sfx entry for slot \p slot whose notes are all \p note. */
static void prv_sfx_entry(char *buf, size_t size, int slot, const char *note, const char *extra)
{
    size_t len;

    len = (size_t)snprintf(buf, size, "[{\"i\":%d,\"n\":[", slot);
    for (int ni = 0; ni < DTR_SYNTH_NOTES; ++ni) {
        len += (size_t)snprintf(buf + len, size - len, "%s%s", ni > 0 ? "," : "", note);
    }
    (void)snprintf(buf + len, size - len, "]%s}]", extra);
}

// ------------------------------------------------------------------
// sfx.json
// ------------------------------------------------------------------

static void test_sfx_entry(void)
{
    char json[2048];

    prv_setup();
    prv_sfx_entry(
        json, sizeof(json), 5, "[49,3,7,2]", ",\"s\":12,\"ls\":4,\"le\":8,\"nm\":\"jump\"");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[5].notes[0].pitch, 49);
    DTR_ASSERT_EQ_INT(s_defs[5].notes[31].waveform, 3);
    DTR_ASSERT_EQ_INT(s_defs[5].notes[31].volume, 7);
    DTR_ASSERT_EQ_INT(s_defs[5].notes[31].effect, 2);
    DTR_ASSERT_EQ_INT(s_defs[5].speed, 12);
    DTR_ASSERT_EQ_INT(s_defs[5].loop_start, 4);
    DTR_ASSERT_EQ_INT(s_defs[5].loop_end, 8);
    DTR_ASSERT_EQ_STR(s_names[5].text, "jump");

    // Slots the file leaves out are empty
    DTR_ASSERT_EQ_INT(s_defs[0].notes[0].pitch, 0);
    DTR_ASSERT_EQ_INT(s_defs[0].speed, 0);
    DTR_ASSERT_EQ_STR(s_names[0].text, "");
    prv_teardown();
    DTR_PASS();
}

// A speed above what the voices play is read as the slowest, so music timing agrees with them
static void test_sfx_speed_clamped(void)
{
    char json[2048];

    prv_setup();
    prv_sfx_entry(json, sizeof(json), 0, "[1,0,7,0]", ",\"s\":200");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[0].speed, 32);
    prv_teardown();
    DTR_PASS();
}

static void test_sfx_defaults(void)
{
    char json[2048];

    prv_setup();
    prv_sfx_entry(json, sizeof(json), 0, "[1,0,7,0]", "");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[0].speed, 8);
    DTR_ASSERT_EQ_INT(s_defs[0].loop_start, 0);
    DTR_ASSERT_EQ_INT(s_defs[0].loop_end, 0);

    DTR_ASSERT(prv_sfx("[]"));
    prv_teardown();
    DTR_PASS();
}

// The envelope is optional, and a file says none by leaving it out
static void test_sfx_envelope(void)
{
    char json[2048];

    prv_setup();
    prv_sfx_entry(json, sizeof(json), 3, "[1,0,7,0]", ",\"env\":[26,64,153,255]");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[3].env_attack, 26);
    DTR_ASSERT_EQ_INT(s_defs[3].env_decay, 64);
    DTR_ASSERT_EQ_INT(s_defs[3].env_sustain, 153);
    DTR_ASSERT_EQ_INT(s_defs[3].env_release, 255);

    prv_sfx_entry(json, sizeof(json), 3, "[1,0,7,0]", "");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT(!dtr_synth_has_envelope(&s_defs[3]));
    prv_sfx_entry(json, sizeof(json), 3, "[1,0,7,0]", ",\"env\":null");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT(!dtr_synth_has_envelope(&s_defs[3]));
    prv_teardown();
    DTR_PASS();
}

/** Build a file with one wave whose number is \p wave: \p count steps, \p step and then \p rest. */
static const char *prv_wave_file(const char *wave, int count, const char *step, const char *rest)
{
    static char s_json[2048];
    size_t      len;

    len = (size_t)snprintf(
        s_json, sizeof(s_json), "[{\"w\":%s,\"nm\":\"bell\",\"v\":[%s", wave, step);
    for (int idx = 1; idx < count; ++idx) {
        len += (size_t)snprintf(s_json + len, sizeof(s_json) - len, ",%s", rest);
    }
    (void)snprintf(s_json + len, sizeof(s_json) - len, "]}]");
    return s_json;
}

// A cart's own waves are in the same list as its sounds
static void test_sfx_waves(void)
{
    char json[2048];

    prv_setup();
    DTR_ASSERT(prv_sfx(prv_wave_file("15", 64, "-127", "127")));
    DTR_ASSERT_EQ_INT(s_waves.steps[7][0], -127);
    DTR_ASSERT_EQ_INT(s_waves.steps[7][63], 127);
    DTR_ASSERT_EQ_INT(s_waves.steps[0][0], 0);
    DTR_ASSERT_EQ_STR(s_names[15].text, ""); // its name is no sound's

    // A file with none has none, and a note can use one the file leaves out
    prv_sfx_entry(json, sizeof(json), 0, "[1,15,7,0]", "");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[0].notes[0].waveform, 15);
    DTR_ASSERT_EQ_INT(s_waves.steps[7][0], 0);

    DTR_ASSERT(!prv_sfx(prv_wave_file("7", 64, "0", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("16", 64, "0", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("null", 64, "0", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("8", 63, "0", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("8", 65, "0", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("8", 64, "128", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("8", 64, "-128", "0")));
    DTR_ASSERT(!prv_sfx(prv_wave_file("8", 64, "0.5", "0")));
    DTR_ASSERT(!prv_sfx("[{\"w\":8}]"));
    prv_teardown();
    DTR_PASS();
}

static void test_sfx_reject(void)
{
    static const char *const BAD_NOTES[] = {
        "[97,0,7,0]",
        "[1,16,7,0]",
        "[1,0,8,0]",
        "[1,0,7,8]",
        "[-1,0,7,0]",
        "[1,0,7]",
        "[1,0,7,0,0]",
        "[1.5,0,7,0]",
        "{\"pitch\":1}",
        "null",
    };
    static const char *const BAD_EXTRA[] = {
        ",\"s\":0",
        ",\"s\":256",
        ",\"ls\":32",
        ",\"le\":-1",
        ",\"s\":\"8\"",
        ",\"env\":[1,2,3]",
        ",\"env\":[1,2,3,4,5]",
        ",\"env\":[1,2,3,256]",
        ",\"env\":[-1,2,3,4]",
        ",\"env\":[1,\"2\",3,4]",
        ",\"env\":7",
    };
    char json[2048];

    prv_setup();
    DTR_ASSERT(!prv_sfx("not json"));
    DTR_ASSERT(!prv_sfx("{}"));
    DTR_ASSERT(!prv_sfx("[1]"));
    DTR_ASSERT(!prv_sfx("[{\"i\":0}]"));
    DTR_ASSERT(!prv_sfx("[{\"i\":0,\"n\":[]}]"));
    for (size_t idx = 0; idx < sizeof(BAD_NOTES) / sizeof(BAD_NOTES[0]); ++idx) {
        prv_sfx_entry(json, sizeof(json), 0, BAD_NOTES[idx], "");
        DTR_ASSERT(!prv_sfx(json));
    }
    for (size_t idx = 0; idx < sizeof(BAD_EXTRA) / sizeof(BAD_EXTRA[0]); ++idx) {
        prv_sfx_entry(json, sizeof(json), 0, "[1,0,7,0]", BAD_EXTRA[idx]);
        DTR_ASSERT(!prv_sfx(json));
    }
    prv_sfx_entry(json, sizeof(json), DTR_SYNTH_MAX_SFX, "[1,0,7,0]", "");
    DTR_ASSERT(!prv_sfx(json));
    // The last slot there is
    prv_sfx_entry(json, sizeof(json), DTR_SYNTH_MAX_SFX - 1, "[1,0,7,0]", "");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT(s_defs[DTR_SYNTH_MAX_SFX - 1].notes[0].pitch, 1);
    prv_sfx_entry(json, sizeof(json), -1, "[1,0,7,0]", "");
    DTR_ASSERT(!prv_sfx(json));
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// music.json
// ------------------------------------------------------------------

static void test_music(void)
{
    prv_setup();
    DTR_ASSERT(prv_music("[{\"i\":0,\"ch\":[0,-1,-1,-1],\"f\":1},"
                         "{\"i\":3,\"ch\":[1,2,127,-1],\"nm\":\"chorus\"}]"));
    DTR_ASSERT_EQ_INT(s_patterns[0].sfx[0], 0);
    DTR_ASSERT_EQ_INT(s_patterns[0].sfx[1], -1);
    DTR_ASSERT_EQ_INT(s_patterns[0].flags, DTR_MUS_FLAG_LOOP_START);
    DTR_ASSERT_EQ_INT(s_patterns[3].sfx[2], 127);
    DTR_ASSERT_EQ_INT(s_patterns[3].flags, DTR_MUS_FLAG_NONE);

    // Patterns the file leaves out are silent
    DTR_ASSERT_EQ_INT(s_patterns[1].sfx[0], -1);
    DTR_ASSERT_EQ_INT(s_patterns[127].sfx[3], -1);
    DTR_ASSERT_EQ_STR(s_names[3].text, "chorus");
    DTR_ASSERT_EQ_STR(s_names[0].text, "");
    prv_teardown();
    DTR_PASS();
}

// A name is no reason to turn a file down that loaded before names were read
static void test_names(void)
{
    char json[2048];

    prv_setup();
    prv_sfx_entry(json, sizeof(json), 1, "[1,0,7,0]", ",\"nm\":7");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_STR(s_names[1].text, "");
    DTR_ASSERT(prv_music("[{\"i\":1,\"ch\":[0,0,0,0],\"nm\":null}]"));
    DTR_ASSERT_EQ_STR(s_names[1].text, "");

    // One too long is cut to what a slot holds
    prv_sfx_entry(json,
                  sizeof(json),
                  1,
                  "[1,0,7,0]",
                  ",\"nm\":\"0123456789012345678901234567890123456789"
                  "0123456789012345678901234567890123456789\"");
    DTR_ASSERT(prv_sfx(json));
    DTR_ASSERT_EQ_INT((int)strlen(s_names[1].text), DTR_SYNTH_NAME_SIZE - 1);

    // Nothing is left of what the names were before
    DTR_ASSERT(prv_sfx("[]"));
    DTR_ASSERT_EQ_STR(s_names[1].text, "");
    DTR_ASSERT(prv_music("[{\"i\":1,\"ch\":[0,0,0,0],\"nm\":\"old\"}]"));
    DTR_ASSERT(prv_music("[]"));
    DTR_ASSERT_EQ_STR(s_names[1].text, "");

    // The last entry of a slot is the one that counts, its name too
    DTR_ASSERT(prv_music("[{\"i\":1,\"ch\":[0,0,0,0],\"nm\":\"old\"},"
                         "{\"i\":1,\"ch\":[2,0,0,0]}]"));
    DTR_ASSERT_EQ_STR(s_names[1].text, "");
    prv_teardown();
    DTR_PASS();
}

static void test_music_reject(void)
{
    prv_setup();
    DTR_ASSERT(!prv_music("not json"));
    DTR_ASSERT(!prv_music("{}"));
    DTR_ASSERT(!prv_music("[null]"));
    DTR_ASSERT(!prv_music("[{\"ch\":[0,0,0,0]}]"));
    DTR_ASSERT(!prv_music("[{\"i\":256,\"ch\":[0,0,0,0]}]"));
    DTR_ASSERT(!prv_music("[{\"i\":0}]"));
    DTR_ASSERT(!prv_music("[{\"i\":0,\"ch\":[0,0,0]}]"));
    DTR_ASSERT(!prv_music("[{\"i\":0,\"ch\":[0,0,0,256]}]"));
    // The last pattern there is, playing the last sound there is: past what a byte holds
    DTR_ASSERT(prv_music("[{\"i\":255,\"ch\":[255,128,-1,0]}]"));
    DTR_ASSERT_EQ_INT(s_patterns[255].sfx[0], 255);
    DTR_ASSERT_EQ_INT(s_patterns[255].sfx[1], 128);
    DTR_ASSERT_EQ_INT(s_patterns[255].sfx[2], -1);
    DTR_ASSERT(!prv_music("[{\"i\":0,\"ch\":[0,0,0,-2]}]"));
    DTR_ASSERT(!prv_music("[{\"i\":0,\"ch\":[0,0,0,0],\"f\":4}]"));
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// Shared behaviour
// ------------------------------------------------------------------

static void test_ignores_prototype(void)
{
    static const char *const SETUP = "globalThis.calls = 0;"
                                     "Object.defineProperty(Object.prototype, 'f',"
                                     "    { get() { calls++; return 2; }, configurable: true });";
    JSValue                  val;
    int32_t                  calls;

    // Missing keys must not reach getters a cart defined on Object.prototype
    prv_setup();
    val = JS_Eval(s_ctx, SETUP, strlen(SETUP), "<setup>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(s_ctx, val);

    DTR_ASSERT(prv_music("[{\"i\":0,\"ch\":[0,-1,-1,-1]}]"));
    DTR_ASSERT_EQ_INT(s_patterns[0].flags, DTR_MUS_FLAG_NONE);

    val = JS_Eval(s_ctx, "calls", 5, "<check>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(JS_ToInt32(s_ctx, &calls, val) == 0);
    JS_FreeValue(s_ctx, val);
    DTR_ASSERT_EQ_INT(calls, 0);
    prv_teardown();
    DTR_PASS();
}

static void test_null_arguments(void)
{
    prv_setup();
    DTR_ASSERT(!dtr_synth_json_parse_sfx(s_ctx, "[]", 2, NULL, &s_waves, s_names));
    DTR_ASSERT(!dtr_synth_json_parse_sfx(s_ctx, "[]", 2, s_defs, NULL, s_names));
    DTR_ASSERT(!dtr_synth_json_parse_sfx(s_ctx, "[]", 2, s_defs, &s_waves, NULL));
    DTR_ASSERT(!dtr_synth_json_parse_music(s_ctx, "[]", 2, NULL, s_names));
    DTR_ASSERT(!dtr_synth_json_parse_music(s_ctx, "[]", 2, s_patterns, NULL));
    DTR_ASSERT(!dtr_synth_json_parse_sfx(NULL, "[]", 2, s_defs, &s_waves, s_names));
    DTR_ASSERT(!dtr_synth_json_parse_music(s_ctx, NULL, 0, s_patterns, s_names));
    prv_teardown();
    DTR_PASS();
}

#ifndef __EMSCRIPTEN__
/** Read a whole file into a NUL-terminated heap buffer. */
static char *prv_read_file(const char *path, size_t *out_len)
{
    FILE  *file;
    char  *buf;
    long   size;
    size_t got;

    file = fopen(path, "rb");
    if (file == NULL) {
        return NULL;
    }
    (void)fseek(file, 0, SEEK_END);
    size = ftell(file);
    (void)fseek(file, 0, SEEK_SET);
    buf = (size > 0) ? malloc((size_t)size + 1) : NULL;
    got = (buf != NULL) ? fread(buf, 1, (size_t)size, file) : 0;
    (void)fclose(file);
    if (buf == NULL || got != (size_t)size) {
        free(buf);
        return NULL;
    }
    buf[size] = '\0';
    *out_len  = got;
    return buf;
}

static void test_editor_files(void)
{
    char  *json;
    size_t len;

    // The editor's own saved sounds and music load
    prv_setup();
    json = prv_read_file(DTR_SOURCE_DIR "/tests/editor_ui/project/sfx.json", &len);
    DTR_ASSERT_NOT_NULL(json);
    DTR_ASSERT(dtr_synth_json_parse_sfx(s_ctx, json, len, s_defs, &s_waves, s_names));
    DTR_ASSERT_EQ_INT(s_defs[0].notes[0].pitch, 41);
    DTR_ASSERT_EQ_INT(s_defs[0].speed, 16);
    free(json);

    json = prv_read_file(DTR_SOURCE_DIR "/tests/editor_ui/project/music.json", &len);
    DTR_ASSERT_NOT_NULL(json);
    DTR_ASSERT(dtr_synth_json_parse_music(s_ctx, json, len, s_patterns, s_names));
    DTR_ASSERT_EQ_INT(s_patterns[0].sfx[0], 0);
    DTR_ASSERT_EQ_INT(s_patterns[0].flags, DTR_MUS_FLAG_LOOP_START);
    DTR_ASSERT_EQ_INT(s_patterns[2].flags, DTR_MUS_FLAG_LOOP_BACK);
    free(json);
    prv_teardown();
    DTR_PASS();
}
#endif // __EMSCRIPTEN__

// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_synth_json");

    DTR_RUN_TEST(test_sfx_entry);
    DTR_RUN_TEST(test_sfx_defaults);
    DTR_RUN_TEST(test_sfx_speed_clamped);
    DTR_RUN_TEST(test_sfx_envelope);
    DTR_RUN_TEST(test_sfx_waves);
    DTR_RUN_TEST(test_sfx_reject);
    DTR_RUN_TEST(test_music);
    DTR_RUN_TEST(test_music_reject);
    DTR_RUN_TEST(test_names);
    DTR_RUN_TEST(test_ignores_prototype);
    DTR_RUN_TEST(test_null_arguments);
#ifndef __EMSCRIPTEN__
    DTR_RUN_TEST(test_editor_files);
#endif

    DTR_TEST_END();
}
