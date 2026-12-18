/**
 * \file            audio.h
 * \brief           Audio subsystem — the playback device the synth plays through
 */

#ifndef DTR_AUDIO_H
#define DTR_AUDIO_H

#include "console.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Audio subsystem state
 */
struct dtr_audio {
    float master_volume;

    /** Playback device the synth's voice streams are bound to */
    SDL_AudioDeviceID synth_device;

    bool initialized;
};

/**
 * \brief           Open the playback device in the output's own format
 * \return          Audio state, or NULL if no playback device could be opened
 */
dtr_audio_t *dtr_audio_create(void);
void         dtr_audio_destroy(dtr_audio_t *aud);

/**
 * \brief           Set the master volume (0-1), the gain of everything the synth plays
 */
void  dtr_audio_set_master_volume(dtr_audio_t *aud, float vol);
float dtr_audio_get_master_volume(dtr_audio_t *aud);

/**
 * \brief           Stop everything the synth plays where it is, or let it go on from there
 *
 * Sounds started meanwhile wait, and are heard once it goes on.
 */
void dtr_audio_set_held(dtr_audio_t *aud, bool held);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_AUDIO_H
