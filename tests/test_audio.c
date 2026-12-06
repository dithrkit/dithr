/**
 * \file            test_audio.c
 * \brief           Unit tests for the audio subsystem
 */

#include "audio.h"
#include "test_harness.h"

// ------------------------------------------------------------------
// NULL safety
// ------------------------------------------------------------------

static void test_audio_destroy_null(void)
{
    dtr_audio_destroy(NULL); // must not crash
    DTR_PASS();
}

static void test_sfx_play_null(void)
{
    dtr_sfx_play(NULL, 0, 0, 0);
    DTR_PASS();
}

static void test_sfx_stop_null(void)
{
    dtr_sfx_stop(NULL, 0);
    dtr_sfx_stop(NULL, -1); // stop-all path
    DTR_PASS();
}

static void test_sfx_volume_null(void)
{
    dtr_sfx_volume(NULL, 0.5f, 0);
    DTR_PASS();
}

static void test_sfx_get_volume_null(void)
{
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(NULL, 0), 0.0f, 0.001);
    DTR_PASS();
}

static void test_sfx_playing_null(void)
{
    DTR_ASSERT(!dtr_sfx_playing(NULL, 0));
    DTR_PASS();
}

static void test_mus_play_null(void)
{
    dtr_mus_play(NULL, 0, 0, 0);
    DTR_PASS();
}

static void test_mus_stop_null(void)
{
    dtr_mus_stop(NULL, 0);
    DTR_PASS();
}

static void test_mus_volume_null(void)
{
    dtr_mus_volume(NULL, 0.5f);
    DTR_PASS();
}

static void test_mus_get_volume_null(void)
{
    DTR_ASSERT_NEAR(dtr_mus_get_volume(NULL), 0.0f, 0.001);
    DTR_PASS();
}

static void test_mus_playing_null(void)
{
    DTR_ASSERT(!dtr_mus_playing(NULL));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Load with NULL / invalid data
// ------------------------------------------------------------------

static void test_load_sfx_null_audio(void)
{
    uint8_t dummy = 0;

    DTR_ASSERT(!dtr_audio_load_sfx(NULL, &dummy, 1));
    DTR_PASS();
}

static void test_load_music_null_audio(void)
{
    uint8_t dummy = 0;

    DTR_ASSERT(!dtr_audio_load_music(NULL, &dummy, 1));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Master volume NULL safety
// ------------------------------------------------------------------

static void test_master_volume_null(void)
{
    dtr_audio_set_master_volume(NULL, 0.5f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(NULL), 0.0f, 0.001);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Channel bounds
// ------------------------------------------------------------------

static void test_sfx_playing_out_of_bounds(void)
{
    DTR_ASSERT(!dtr_sfx_playing(NULL, -1));
    DTR_ASSERT(!dtr_sfx_playing(NULL, CONSOLE_MAX_CHANNELS));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Live audio tests (skipped if device unavailable)
//
// All live tests share a single audio context created once in main()
// to avoid leaking SDL global state from repeated MIX_Init/Quit
// cycles.
// ------------------------------------------------------------------

static dtr_audio_t *live_aud; // set in main()

static void test_audio_create_destroy(void)
{
    DTR_ASSERT(live_aud->initialized);
    DTR_ASSERT_EQ_INT(live_aud->num_channels, 4);
    DTR_ASSERT_EQ_INT(live_aud->frequency, CONSOLE_AUDIO_FREQ);
    DTR_ASSERT(live_aud->mixer != NULL);
    DTR_ASSERT(live_aud->music_track != NULL);

    DTR_PASS();
}

static void test_audio_channel_volume(void)
{
    // Default volumes should be 1.0
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, 0), 1.0f, 0.001);

    dtr_sfx_volume(live_aud, 0.5f, 0);
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, 0), 0.5f, 0.001);

    // Out-of-range channel returns 0
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, -1), 0.0f, 0.001);
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, CONSOLE_MAX_CHANNELS), 0.0f, 0.001);

    // Restore default
    dtr_sfx_volume(live_aud, 1.0f, 0);
    DTR_PASS();
}

static void test_audio_music_volume(void)
{
    DTR_ASSERT_NEAR(dtr_mus_get_volume(live_aud), 1.0f, 0.001);

    dtr_mus_volume(live_aud, 0.3f);
    DTR_ASSERT_NEAR(dtr_mus_get_volume(live_aud), 0.3f, 0.001);

    // Restore default
    dtr_mus_volume(live_aud, 1.0f);
    DTR_PASS();
}

static void test_audio_sfx_play_invalid_idx(void)
{
    // No SFX loaded — idx 0 is out-of-range, should not crash
    dtr_sfx_play(live_aud, 0, 0, 0);
    dtr_sfx_play(live_aud, -1, 0, 0);
    dtr_sfx_play(live_aud, 999, 0, 0);

    DTR_PASS();
}

static void test_audio_sfx_play_invalid_channel(void)
{
    // No sfx loaded: nothing plays, whatever the channel
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, -1, 0), -1);
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, 999, 0), -1);

    DTR_PASS();
}

static void test_audio_music_not_playing(void)
{
    DTR_ASSERT(!dtr_mus_playing(live_aud));
    dtr_mus_stop(live_aud, 0);   // stop when nothing playing — safe
    dtr_mus_stop(live_aud, 100); // fade stop when nothing playing — safe

    DTR_PASS();
}

static void test_audio_sfx_stop_all(void)
{
    // Stop-all with channel = -1
    dtr_sfx_stop(live_aud, -1);

    DTR_PASS();
}

static uint8_t *prv_put32(uint8_t *ptr, uint32_t val)
{
    ptr[0] = (uint8_t)(val & 0xFFu);
    ptr[1] = (uint8_t)((val >> 8) & 0xFFu);
    ptr[2] = (uint8_t)((val >> 16) & 0xFFu);
    ptr[3] = (uint8_t)((val >> 24) & 0xFFu);
    return ptr + 4;
}

static uint8_t *prv_put16(uint8_t *ptr, uint16_t val)
{
    ptr[0] = (uint8_t)(val & 0xFFu);
    ptr[1] = (uint8_t)((val >> 8) & 0xFFu);
    return ptr + 2;
}

static uint8_t *prv_put_tag(uint8_t *ptr, const char *tag)
{
    SDL_memcpy(ptr, tag, 4);
    return ptr + 4;
}

/**
 * \brief           Build a 22050 Hz 16-bit mono WAV of silence in buf
 * \return          Bytes written
 */
static size_t prv_make_wav(uint8_t *buf, uint32_t frames)
{
    const uint32_t rate      = 22050;
    const uint32_t data_size = frames * 2u;
    uint8_t       *ptr       = buf;

    ptr = prv_put_tag(ptr, "RIFF");
    ptr = prv_put32(ptr, 36u + data_size);
    ptr = prv_put_tag(ptr, "WAVE");
    ptr = prv_put_tag(ptr, "fmt ");
    ptr = prv_put32(ptr, 16u);
    ptr = prv_put16(ptr, 1u); // PCM
    ptr = prv_put16(ptr, 1u); // mono
    ptr = prv_put32(ptr, rate);
    ptr = prv_put32(ptr, rate * 2u);
    ptr = prv_put16(ptr, 2u);
    ptr = prv_put16(ptr, 16u);
    ptr = prv_put_tag(ptr, "data");
    ptr = prv_put32(ptr, data_size);
    SDL_memset(ptr, 0, data_size);
    return 44u + data_size;
}

static void test_audio_sfx_auto_channel(void)
{
    static uint8_t wav[44 + 22050 * 2];
    size_t         len;
    int32_t        used[5];

    len = prv_make_wav(wav, 22050); // 1 s, long enough to still be playing
    DTR_ASSERT(dtr_audio_load_sfx(live_aud, wav, len));
    dtr_sfx_stop(live_aud, -1);
    DTR_ASSERT(!dtr_sfx_playing(live_aud, -1));

    // -1 picks the first free channel
    for (int32_t i = 0; i < 4; ++i) {
        used[i] = dtr_sfx_play(live_aud, 0, -1, 0);
        DTR_ASSERT_EQ_INT(used[i], i);
    }
    DTR_ASSERT(dtr_sfx_playing(live_aud, -1));

    // With every channel busy, one is reused instead of dropping the sound
    used[4] = dtr_sfx_play(live_aud, 0, -1, 0);
    DTR_ASSERT(used[4] >= 0 && used[4] < 4);

    // An explicit channel is used as given; an invalid one plays nothing
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, 2, 0), 2);
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, 999, 0), -1);
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 5, -1, 0), -1);

    // Any negative channel means auto
    used[0] = dtr_sfx_play(live_aud, 0, -2, 0);
    DTR_ASSERT(used[0] >= 0 && used[0] < 4);

    // Auto-play never takes over a sound that loops forever
    for (int32_t ch = 0; ch < 3; ++ch) {
        dtr_sfx_play(live_aud, 0, ch, -1);
    }
    dtr_sfx_play(live_aud, 0, 3, 0);
    for (int32_t i = 0; i < 4; ++i) {
        DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, -1, 0), 3);
    }
    dtr_sfx_play(live_aud, 0, 3, -1);
    DTR_ASSERT_EQ_INT(dtr_sfx_play(live_aud, 0, -1, 0), -1);
    DTR_ASSERT_EQ_INT(MIX_GetTrackLoops(live_aud->sfx_tracks[0]), -1);

    dtr_sfx_stop(live_aud, -1);
    DTR_ASSERT(!dtr_sfx_playing(live_aud, -1));
    dtr_audio_clear_sfx(live_aud);
    DTR_PASS();
}

static void test_audio_sfx_loops(void)
{
    // MIX_GetTrackLoops counts down as passes finish: use a clip long enough
    // that none finishes during the test
    static uint8_t wav[44 + 22050 * 2];
    size_t         len;

    len = prv_make_wav(wav, 22050);
    DTR_ASSERT(dtr_audio_load_sfx(live_aud, wav, len));

    // loops = extra repeats: 0 plays once, -1 repeats forever
    dtr_sfx_play(live_aud, 0, 1, 0);
    DTR_ASSERT_EQ_INT(MIX_GetTrackLoops(live_aud->sfx_tracks[1]), 0);
    dtr_sfx_play(live_aud, 0, 1, 3);
    DTR_ASSERT_EQ_INT(MIX_GetTrackLoops(live_aud->sfx_tracks[1]), 3);
    dtr_sfx_play(live_aud, 0, 1, -1);
    DTR_ASSERT_EQ_INT(MIX_GetTrackLoops(live_aud->sfx_tracks[1]), -1);

    dtr_sfx_stop(live_aud, -1);
    dtr_audio_clear_sfx(live_aud);
    DTR_PASS();
}

static void test_audio_music_loops(void)
{
    static uint8_t wav[44 + 2205 * 2];
    size_t         len;

    len = prv_make_wav(wav, 2205);
    DTR_ASSERT(dtr_audio_load_music(live_aud, wav, len));
    dtr_mus_play(live_aud, 0, 0, 0);
    DTR_ASSERT(dtr_mus_playing(live_aud));
    DTR_ASSERT_EQ_INT(MIX_GetTrackLoops(live_aud->music_track), -1);

    dtr_mus_stop(live_aud, 0);
    dtr_audio_clear_music(live_aud);
    DTR_PASS();
}

static void test_audio_sfx_volume_all(void)
{
    dtr_sfx_volume(live_aud, 0.25f, -1);
    for (int32_t ch = 0; ch < 4; ++ch) {
        DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, ch), 0.25f, 0.001);
    }
    dtr_sfx_volume(live_aud, 1.0f, -1);
    DTR_ASSERT_NEAR(dtr_sfx_get_volume(live_aud, 3), 1.0f, 0.001);
    DTR_PASS();
}

static void test_audio_master_volume(void)
{
    // Default master volume should be 1.0
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 1.0f, 0.001);

    // Set to 0.5
    dtr_audio_set_master_volume(live_aud, 0.5f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 0.5f, 0.001);

    // Clamp below 0
    dtr_audio_set_master_volume(live_aud, -0.5f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 0.0f, 0.001);

    // Clamp above 1
    dtr_audio_set_master_volume(live_aud, 2.0f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 1.0f, 0.001);

    DTR_PASS();
}

// ------------------------------------------------------------------
// Decoders
// ------------------------------------------------------------------

static bool prv_has_decoder(const char *name)
{
    int32_t count = MIX_GetNumAudioDecoders();

    for (int32_t i = 0; i < count; ++i) {
        const char *dec = MIX_GetAudioDecoder(i);

        if (dec != NULL && SDL_strcmp(dec, name) == 0) {
            return true;
        }
    }
    return false;
}

static void test_documented_decoders_available(void)
{
    DTR_ASSERT(MIX_Init());

    // cart-format and README promise WAV, MP3 and Ogg Vorbis
    DTR_ASSERT(prv_has_decoder("WAV"));
    DTR_ASSERT(prv_has_decoder("DRMP3"));
    DTR_ASSERT(prv_has_decoder("STBVORBIS"));

    MIX_Quit();
    DTR_PASS();
}

// ------------------------------------------------------------------
// Runner
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("test_audio");

    // NULL safety (always run)
    DTR_RUN_TEST(test_audio_destroy_null);
    DTR_RUN_TEST(test_sfx_play_null);
    DTR_RUN_TEST(test_sfx_stop_null);
    DTR_RUN_TEST(test_sfx_volume_null);
    DTR_RUN_TEST(test_sfx_get_volume_null);
    DTR_RUN_TEST(test_sfx_playing_null);
    DTR_RUN_TEST(test_mus_play_null);
    DTR_RUN_TEST(test_mus_stop_null);
    DTR_RUN_TEST(test_mus_volume_null);
    DTR_RUN_TEST(test_mus_get_volume_null);
    DTR_RUN_TEST(test_mus_playing_null);
    DTR_RUN_TEST(test_load_sfx_null_audio);
    DTR_RUN_TEST(test_load_music_null_audio);
    DTR_RUN_TEST(test_sfx_playing_out_of_bounds);
    DTR_RUN_TEST(test_master_volume_null);
    DTR_RUN_TEST(test_documented_decoders_available);

    // Live tests: create one shared audio context
    live_aud = dtr_audio_create(4, CONSOLE_AUDIO_FREQ, CONSOLE_AUDIO_BUFFER);
    if (live_aud == NULL) {
        printf("  SKIP live tests (no audio device)\n");
    } else {
        DTR_RUN_TEST(test_audio_create_destroy);
        DTR_RUN_TEST(test_audio_channel_volume);
        DTR_RUN_TEST(test_audio_music_volume);
        DTR_RUN_TEST(test_audio_sfx_play_invalid_idx);
        DTR_RUN_TEST(test_audio_sfx_play_invalid_channel);
        DTR_RUN_TEST(test_audio_music_not_playing);
        DTR_RUN_TEST(test_audio_sfx_stop_all);
        DTR_RUN_TEST(test_audio_master_volume);
        DTR_RUN_TEST(test_audio_sfx_auto_channel);
        DTR_RUN_TEST(test_audio_sfx_loops);
        DTR_RUN_TEST(test_audio_music_loops);
        DTR_RUN_TEST(test_audio_sfx_volume_all);
        dtr_audio_destroy(live_aud);
    }

    SDL_Quit();
    DTR_TEST_END();
}
