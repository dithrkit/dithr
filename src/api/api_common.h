/**
 * \file            api_common.h
 * \brief           Shared helpers for JS API bindings
 */

#ifndef DTR_API_COMMON_H
#define DTR_API_COMMON_H

#include "../console.h"
#include "../runtime.h"
#include "../synth.h"
#include "quickjs_compat.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Retrieve the console pointer from a JS context
 */
static inline dtr_console_t *dtr_api_get_console(JSContext *ctx)
{
    return (dtr_console_t *)JS_GetContextOpaque(ctx);
}

/**
 * \brief           Read an optional int32 argument, returning dflt if absent
 */
static inline int32_t
dtr_api_opt_int(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    int32_t val;

    if (idx >= argc) {
        return dflt;
    }
    if (JS_ToInt32(ctx, &val, argv[idx]) != 0) {
        return dflt;
    }
    return val;
}

/**
 * \brief           Read an optional uint8 argument (masks to 0-255)
 */
static inline uint8_t
dtr_api_opt_u8(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    return (uint8_t)(dtr_api_opt_int(ctx, argc, argv, idx, dflt) & 0xFF);
}

/**
 * \brief           Read an optional float argument
 */
static inline double
dtr_api_opt_float(JSContext *ctx, int argc, JSValueConst *argv, int idx, double dflt)
{
    double val;

    if (idx >= argc) {
        return dflt;
    }
    if (JS_ToFloat64(ctx, &val, argv[idx]) != 0) {
        return dflt;
    }
    return val;
}

/**
 * \brief           Read a required string argument (must JS_FreeCString)
 */
static inline const char *dtr_api_get_string(JSContext *ctx, JSValueConst val)
{
    return JS_ToCString(ctx, val);
}

// Per-namespace registration functions
void dtr_gfx_api_register(JSContext *ctx, JSValue global);
void dtr_map_api_register(JSContext *ctx, JSValue global);
void dtr_sfx_api_register(JSContext *ctx, JSValue global);
void dtr_mus_api_register(JSContext *ctx, JSValue global);
void dtr_key_api_register(JSContext *ctx, JSValue global);
void dtr_mouse_api_register(JSContext *ctx, JSValue global);
void dtr_pad_api_register(JSContext *ctx, JSValue global);
void dtr_input_api_register(JSContext *ctx, JSValue global);
void dtr_evt_api_register(JSContext *ctx, JSValue global);
void dtr_math_api_register(JSContext *ctx, JSValue global);
void dtr_cart_api_register(JSContext *ctx, JSValue global);
void dtr_sys_api_register(JSContext *ctx, JSValue global);
void dtr_col_api_register(JSContext *ctx, JSValue global);
void dtr_cam_api_register(JSContext *ctx, JSValue global);
void dtr_ui_api_register(JSContext *ctx, JSValue global);
void dtr_tween_api_register(JSContext *ctx, JSValue global);
void dtr_synth_api_register(JSContext *ctx, JSValue global);
void dtr_touch_api_register(JSContext *ctx, JSValue global);
void dtr_particles_api_register(JSContext *ctx, JSValue global);

/**
 * \brief           Release tween Promise callbacks held for \p ctx.
 *
 * Call before the runtime that owns \p ctx is destroyed (shutdown, restart
 * or hot reload); the callbacks belong to that runtime.
 */
void dtr_tween_api_shutdown(JSContext *ctx);

/**
 * \brief           Release synth playback voices (their audio streams) and
 *                  empty the SFX bank and music patterns
 *
 * Call before the audio subsystem is destroyed: the streams are bound to its
 * synth device. The next console starts with an empty synth.
 */
void dtr_synth_api_shutdown(void);

/**
 * \brief           Replace the synth's SFX bank (DTR_SYNTH_MAX_SFX slots)
 */
void dtr_synth_api_load_sfx(const dtr_synth_sfx_t *defs);

/**
 * \brief           Replace the music patterns (DTR_SYNTH_MAX_PATTERNS slots)
 */
void dtr_synth_api_load_music(const dtr_synth_pattern_t *patterns);

/**
 * \brief           Play SFX \p idx on a pattern voice
 * \param[in]       channel: Voice 0-3, or -1 for a silent one, else one the
 *                  music is not using
 * \return          Channel used, or -1 if nothing was played
 */
int32_t dtr_synth_sfx_play(dtr_audio_t *aud, int32_t idx, int32_t channel);

/**
 * \brief           Stop \p channel, or with -1 every channel the music is not using
 */
void dtr_synth_sfx_stop(int32_t channel);

/**
 * \brief           Whether \p channel is playing, or with -1 whether any
 *                  channel the music is not using is
 */
bool dtr_synth_sfx_playing(int32_t channel);

/**
 * \brief           Start music at a pattern, on the 4 pattern voices
 * \return          false, with the music stopped, if the pattern is out of
 *                  range or has no SFX on any channel
 */
bool dtr_synth_music_play(dtr_audio_t *aud, int32_t pattern);

/**
 * \brief           Stop the music, fading out its voices
 */
void dtr_synth_music_stop(void);

/**
 * \brief           Index of the playing pattern, or -1 when stopped
 */
int32_t dtr_synth_music_current(void);

/**
 * \brief           Advance the music by \p dt seconds; call once per frame
 *
 * A pattern lasts speed / 4 seconds of its slowest channel, as in the editor.
 * When it ends, its flag picks what comes next: the next pattern, the nearest
 * loop start above it (or pattern 0), or a stop. Music also stops at a
 * pattern with no SFX or past the last pattern. At most one pattern starts
 * per call.
 */
void dtr_synth_music_update(dtr_audio_t *aud, double dt);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_API_COMMON_H
