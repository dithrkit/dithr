/**
 * \file            audio.c
 * \brief           Audio subsystem — the playback device the synth plays through
 */

#include "audio.h"

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

dtr_audio_t *dtr_audio_create(void)
{
    dtr_audio_t *aud;

    aud = DTR_CALLOC(1, sizeof(dtr_audio_t));
    if (aud == NULL) {
        return NULL;
    }
    aud->master_volume = 1.0f;

    if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) {
        SDL_Log("SDL_InitSubSystem(AUDIO) failed: %s", SDL_GetError());
        DTR_FREE(aud);
        return NULL;
    }

    /*
     * SDL mixes every synth voice stream bound to this device, converting
     * from the synth's rate to whatever format the output prefers
     */
    aud->synth_device = SDL_OpenAudioDevice(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, NULL);
    if (aud->synth_device == 0) {
        SDL_Log("Audio device failed to open: %s", SDL_GetError());
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
        DTR_FREE(aud);
        return NULL;
    }

    aud->initialized = true;
    return aud;
}

void dtr_audio_destroy(dtr_audio_t *aud)
{
    if (aud == NULL) {
        return;
    }

    // Closing the device unbinds any synth voice streams still bound to it
    SDL_CloseAudioDevice(aud->synth_device);
    SDL_QuitSubSystem(SDL_INIT_AUDIO);
    DTR_FREE(aud);
}

// ------------------------------------------------------------------
// Master volume
// ------------------------------------------------------------------

void dtr_audio_set_master_volume(dtr_audio_t *aud, float vol)
{
    if (aud == NULL) {
        return;
    }
    if (!(vol >= 0.0f)) {
        vol = 0.0f; // also catches NaN
    }
    if (vol > 1.0f) {
        vol = 1.0f;
    }
    aud->master_volume = vol;
    if (!SDL_SetAudioDeviceGain(aud->synth_device, vol)) {
        SDL_Log("Audio: could not set the volume: %s", SDL_GetError());
    }
}

float dtr_audio_get_master_volume(dtr_audio_t *aud)
{
    if (aud == NULL) {
        return 0.0f;
    }
    return aud->master_volume;
}

// ------------------------------------------------------------------
// Holding
// ------------------------------------------------------------------

void dtr_audio_set_held(dtr_audio_t *aud, bool held)
{
    bool done;

    if (aud == NULL) {
        return;
    }
    done =
        held ? SDL_PauseAudioDevice(aud->synth_device) : SDL_ResumeAudioDevice(aud->synth_device);
    if (!done) {
        SDL_Log("Audio: could not %s: %s", held ? "pause" : "go on", SDL_GetError());
    }
}
