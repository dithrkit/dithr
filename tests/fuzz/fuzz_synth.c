/**
 * \file            fuzz_synth.c
 * \brief           Fuzz harness for the chip-tune synthesizer
 *
 * Feed arbitrary bytes as a dtr_synth_sfx_t definition and verify
 * the renderer handles any parameter combination without crashing.
 */

#include "console_defs.h"
#include "synth.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// What synth.exportWav sizes its file by: a sound is 60 seconds long at most
#define PRV_MAX_SAMPLES ((size_t)DTR_SYNTH_SAMPLE_RATE * 60)

/** Copy the next bytes of the input to \p out, as far as they go */
static void prv_take(const uint8_t **data, size_t *size, void *out, size_t want)
{
    size_t len = *size < want ? *size : want;

    memcpy(out, *data, len);
    *data += len;
    *size -= len;
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_synth_sfx_t   sfx;
    dtr_synth_waves_t waves;
    uint8_t           meta[7] = {0};
    int16_t          *pcm;
    size_t            pcm_len = 0;

    // Skip what is past the notes, the numbers and all of the cart's own waves
    if (size > sizeof(sfx.notes) + sizeof(meta) + sizeof(waves)) {
        return 0;
    }

    memset(&sfx, 0, sizeof(sfx));
    memset(&waves, 0, sizeof(waves));
    // Waves that the input is too short to hold play its bytes, over and over
    for (size_t at = 0; size > 0 && at < sizeof(waves); at += size) {
        size_t left = sizeof(waves) - at;

        memcpy((uint8_t *)&waves + at, data, size < left ? size : left);
    }

    prv_take(&data, &size, &sfx.notes, sizeof(sfx.notes));
    prv_take(&data, &size, meta, sizeof(meta));
    sfx.speed       = meta[0];
    sfx.loop_start  = meta[1];
    sfx.loop_end    = meta[2];
    sfx.env_attack  = meta[3];
    sfx.env_decay   = meta[4];
    sfx.env_sustain = meta[5];
    sfx.env_release = meta[6];
    prv_take(&data, &size, &waves, sizeof(waves));

    pcm = dtr_synth_render(&sfx, &waves, &pcm_len);
    if (pcm != NULL) {
        if (pcm_len == 0 || pcm_len > PRV_MAX_SAMPLES) {
            abort();
        }
        DTR_FREE(pcm);
    }

    return 0;
}
