/**
 * \file            test_audio.c
 * \brief           Unit tests for the audio subsystem
 */

#include "audio.h"
#include "test_harness.h"

#include <math.h>
#include <stdio.h>

static dtr_audio_t *live_aud;

// ------------------------------------------------------------------
// NULL safety
// ------------------------------------------------------------------

static void test_audio_destroy_null(void)
{
    dtr_audio_destroy(NULL); // must not crash
    DTR_PASS();
}

static void test_master_volume_null(void)
{
    dtr_audio_set_master_volume(NULL, 0.5f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(NULL), 0.0f, 0.001);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Live tests (need a playback device; the dummy driver is enough)
// ------------------------------------------------------------------

static void test_audio_create(void)
{
    DTR_ASSERT(live_aud->initialized);
    DTR_ASSERT(live_aud->synth_device != 0);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 1.0f, 0.001);
    DTR_PASS();
}

static void test_audio_master_volume(void)
{
    dtr_audio_set_master_volume(live_aud, 0.25f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 0.25f, 0.001);
    DTR_ASSERT_NEAR(SDL_GetAudioDeviceGain(live_aud->synth_device), 0.25f, 0.001);

    // Out of range values are clamped, and NaN counts as silence
    dtr_audio_set_master_volume(live_aud, 2.0f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 1.0f, 0.001);
    dtr_audio_set_master_volume(live_aud, -1.0f);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 0.0f, 0.001);
    dtr_audio_set_master_volume(live_aud, NAN);
    DTR_ASSERT_NEAR(dtr_audio_get_master_volume(live_aud), 0.0f, 0.001);

    dtr_audio_set_master_volume(live_aud, 1.0f);
    DTR_PASS();
}

static void test_audio_create_twice(void)
{
    dtr_audio_t *second;

    // Each console opens its own logical device on the same output
    second = dtr_audio_create();
    DTR_ASSERT_NOT_NULL(second);
    DTR_ASSERT(second->synth_device != live_aud->synth_device);
    dtr_audio_destroy(second);
    DTR_ASSERT(live_aud->synth_device != 0);
    DTR_PASS();
}

// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("test_audio");

    // NULL safety (always run)
    DTR_RUN_TEST(test_audio_destroy_null);
    DTR_RUN_TEST(test_master_volume_null);

    // Live tests: create one shared audio context
    live_aud = dtr_audio_create();
    if (live_aud == NULL) {
        printf("  SKIP live tests (no audio device)\n");
    } else {
        DTR_RUN_TEST(test_audio_create);
        DTR_RUN_TEST(test_audio_master_volume);
        DTR_RUN_TEST(test_audio_create_twice);
        dtr_audio_destroy(live_aud);
    }

    SDL_Quit();
    DTR_TEST_END();
}
