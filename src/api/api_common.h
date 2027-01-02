/**
 * \file            api_common.h
 * \brief           Shared helpers for JS API bindings
 */

#ifndef DTR_API_COMMON_H
#define DTR_API_COMMON_H

#include "../cart.h"
#include "../console.h"
#include "../graphics.h"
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
 * \brief           Graphics that drawing calls go to
 *
 * The screen, except in the editor (dev runtime), which chooses with
 * dev.layer whether shapes and text go to the content layer (the screen, in
 * the project's palette) or the interface layer above it, in the editor's
 * palette. Sprites, the sheet, the palette and custom fonts always use the
 * screen; the built-in font's size is the layer's own.
 */
static inline dtr_graphics_t *dtr_api_draw_target(JSContext *ctx)
{
    dtr_console_t *con = dtr_api_get_console(ctx);

#if DEV_BUILD
    if (con->draw_ui) {
        dtr_graphics_t *layer = dtr_gfx_overlay(con->graphics);

        if (layer != NULL) {
            return layer;
        }
    }
#endif
    return con->graphics;
}

/**
 * \brief           Define a namespace's bindings on \p obj, each called through a
 *                  guard (see prv_guarded in api_register.c)
 *
 * In place of JS_SetPropertyFunctionList. \p list must last for the process.
 */
void dtr_api_set_functions(JSContext                  *ctx,
                           JSValueConst                obj,
                           const JSCFunctionListEntry *list,
                           int32_t                     count);

/**
 * \brief           Drop the exception a failed conversion left pending
 *
 * An argument whose valueOf or toString throws reads as the default. The
 * exception must not stay behind: the binding returns normally, and the
 * engine would hand it to whatever fails next.
 */
static inline void dtr_api_drop_exception(JSContext *ctx)
{
    JS_FreeValue(ctx, JS_GetException(ctx));
}

/**
 * \brief           Whether the caller gave an argument
 *
 * As in JavaScript itself, one passed as undefined counts as left out.
 */
static inline bool dtr_api_has_arg(int argc, JSValueConst *argv, int idx)
{
    return idx < argc && !JS_IsUndefined(argv[idx]);
}

/**
 * \brief           How many arguments the caller gave, without undefined ones at the end
 *
 * For a binding that does something else with fewer arguments.
 */
static inline int dtr_api_arg_count(int argc, JSValueConst *argv)
{
    while (argc > 0 && JS_IsUndefined(argv[argc - 1])) {
        --argc;
    }
    return argc;
}

/**
 * \brief           Read an optional int32 argument, returning dflt if absent
 *                  or not convertible
 */
static inline int32_t
dtr_api_opt_int(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    int32_t val;

    if (!dtr_api_has_arg(argc, argv, idx)) {
        return dflt;
    }
    if (JS_ToInt32(ctx, &val, argv[idx]) != 0) {
        dtr_api_drop_exception(ctx);
        return dflt;
    }
    return val;
}

/**
 * \brief           Read an optional place, in pixels, that something is drawn at
 *
 * Rounded down, unlike dtr_api_opt_int, for what has a place on both sides of 0.
 */
static inline int32_t
dtr_api_opt_pixel(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    double val;

    if (!dtr_api_has_arg(argc, argv, idx)) {
        return dflt;
    }
    if (JS_VALUE_GET_TAG(argv[idx]) == JS_TAG_INT) {
        return JS_VALUE_GET_INT(argv[idx]);
    }
    if (JS_ToFloat64(ctx, &val, argv[idx]) != 0) {
        dtr_api_drop_exception(ctx);
        return dflt;
    }
    return dtr_gfx_pixel(val);
}

/**
 * \brief           Read an optional int32 argument for a binding that throws what
 *                  the conversion threw
 * \return          false with the exception pending: return JS_EXCEPTION
 */
static inline bool
dtr_api_arg_int(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt, int32_t *out)
{
    *out = dflt;
    if (!dtr_api_has_arg(argc, argv, idx)) {
        return true;
    }
    return JS_ToInt32(ctx, out, argv[idx]) == 0;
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

    if (!dtr_api_has_arg(argc, argv, idx)) {
        return dflt;
    }
    if (JS_ToFloat64(ctx, &val, argv[idx]) != 0) {
        dtr_api_drop_exception(ctx);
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

/*
 * Property writers for result objects. Defining (rather than setting) a
 * property never calls a setter, so a cart that installs setters on
 * Object.prototype or Array.prototype can't run code mid-loop. Nor can one
 * with no memory left: when the result object could not be made, defining a
 * property on it would throw a TypeError, and so call Error.prepareStackTrace.
 */
static inline void dtr_api_def_str(JSContext *ctx, JSValueConst obj, const char *key, JSValue val)
{
    if (!JS_IsObject(obj)) {
        JS_FreeValue(ctx, val);
        return;
    }
    JS_DefinePropertyValueStr(ctx, obj, key, val, JS_PROP_C_W_E);
}

static inline void dtr_api_def_idx(JSContext *ctx, JSValueConst obj, uint32_t idx, JSValue val)
{
    if (!JS_IsObject(obj)) {
        JS_FreeValue(ctx, val);
        return;
    }
    JS_DefinePropertyValueUint32(ctx, obj, idx, val, JS_PROP_C_W_E);
}

/** \brief The \c props of an object of a map or a scene, for the cart: an empty object if none */
JSValue dtr_api_object_props(JSContext *ctx, JSValueConst props);

/**
 * \brief           The \c props of an object from the cart, to keep with one of a map or a scene
 *
 * It becomes a value of the cart's context, which owns the props of all objects. A getter can run
 * cart code: hold no pointer into a map or a scene.
 * \return          An object, or undefined if it has none
 */
JSValue dtr_api_read_object_props(JSContext *ctx, JSValueConst jobj);

/** \brief Free props of dtr_api_read_object_props, or of an object of a map or a scene */
void dtr_api_free_object_props(JSContext *ctx, JSValue props);

/**
 * \brief           Those of some objects that have a property, as an array
 *
 * Getters in the props can run cart code: hold no pointer into a map or a scene.
 * \param[in,out]   cands: The objects. Each is freed, or in the array
 * \param[in]       direct: Which of them are in it whatever their props are
 * \param[in]       value: What the property must be as a string, or undefined for anything
 */
JSValue dtr_api_objects_with(JSContext   *ctx,
                             JSValue     *cands,
                             const bool  *direct,
                             int32_t      count,
                             const char  *prop,
                             JSValueConst value);

/**
 * \brief           The object map.data() returns for a level
 * \param[in]       tiles: Whether each tile layer's \c data holds its tiles. If
 *                  not, the object is for a map file: \c data is the layer's
 *                  index, for dtr_map_json_write to fill in, and the cart's tile
 *                  size is left out
 */
JSValue dtr_map_level_to_js(JSContext *ctx, const dtr_map_level_t *level, bool tiles);

/**
 * \brief           Save text to a file of the cart, as sys.writeFile does
 * \param[in]       what: The function's name, for the exception
 * \param[in]       rel: Path in the cart
 * \param[in]       text: NULL to only check that the file may be written
 * \return          true or false, or an exception for a path that is refused
 */
JSValue
dtr_api_save_file(JSContext *ctx, const char *what, const char *rel, const char *text, size_t len);

/**
 * \brief           Warn the game's author: in the log, and in the editor's console
 *                  when the game runs in it
 * \param[in]       fmt: printf format of the text
 */
void dtr_api_warn(JSContext *ctx, SDL_PRINTF_FORMAT_STRING const char *fmt, ...)
    SDL_PRINTF_VARARG_FUNC(2);

/** What pad.rumble asks of a gamepad, as SDL takes it */
typedef struct dtr_pad_rumble {
    int32_t  index;
    uint16_t low;
    uint16_t high;
    uint32_t duration_ms;
} dtr_pad_rumble_t;

/**
 * \brief           Read the arguments of pad.rumble
 * \return          false for a call made as 0.14 took it, which is warned of
 */
bool dtr_pad_rumble_args(JSContext *ctx, int argc, JSValueConst *argv, dtr_pad_rumble_t *out);

/** The calls that dithr 0.14 took in another way, which would now do nothing without a word */
typedef enum dtr_api_old_call {
    DTR_OLD_SYS_VOLUME,
    DTR_OLD_SFX_VOLUME,
    DTR_OLD_MUS_VOLUME,
    DTR_OLD_FULLSCREEN,
    DTR_OLD_VSYNC,
    DTR_OLD_WINDOW_SIZE,
    DTR_OLD_DEADZONE,
    DTR_OLD_RUMBLE,
    DTR_OLD_CALL_COUNT
} dtr_api_old_call_t;

/** \brief Say, once a run, what to write in place of a call made the old way */
void dtr_api_warn_old(JSContext *ctx, dtr_api_old_call_t call);

// Per-namespace registration functions
void dtr_gfx_api_register(JSContext *ctx, JSValue global);
void dtr_map_api_register(JSContext *ctx, JSValue global);
void dtr_scene_api_register(JSContext *ctx, JSValue global);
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
#if DEV_BUILD
/** \brief The editor's dev namespace (dev runtime only) */
void dtr_dev_api_register(JSContext *ctx, JSValue global);
void dtr_dev_scene_api_register(JSContext *ctx, JSValueConst dev);
#endif

/**
 * \brief           Release tween Promise callbacks held for \p ctx.
 *
 * Call before the runtime that owns \p ctx is destroyed (shutdown, restart
 * or hot reload); the callbacks belong to that runtime.
 */
void dtr_tween_api_shutdown(JSContext *ctx);

/**
 * \brief           Create a console's synth: an empty SFX bank and music
 *                  patterns, its pattern voices and its note preview voice
 * \return          The synth, or NULL if out of memory
 */
dtr_synth_store_t *dtr_synth_store_create(void);

/**
 * \brief           Release the synth's voices (their audio streams) and free it
 *
 * Call before the console's audio subsystem is destroyed: the streams are
 * bound to its synth device.
 */
void dtr_synth_store_destroy(dtr_synth_store_t *store);

/**
 * \brief           Replace the synth's SFX bank (DTR_SYNTH_MAX_SFX slots)
 * \param[in]       names: The slots' names, or NULL for none
 */
void dtr_synth_api_load_sfx(dtr_synth_store_t       *store,
                            const dtr_synth_sfx_t   *defs,
                            const dtr_synth_waves_t *waves,
                            const dtr_synth_name_t  *names);

/**
 * \brief           Replace the music patterns (DTR_SYNTH_MAX_PATTERNS slots)
 * \param[in]       names: The patterns' names, or NULL for none
 */
void dtr_synth_api_load_music(dtr_synth_store_t         *store,
                              const dtr_synth_pattern_t *patterns,
                              const dtr_synth_name_t    *names);

/**
 * \brief           Replace the names of the SFX, or with \p music of the music
 *                  patterns, and nothing else: what plays goes on
 * \param[in]       names: A name for every slot, or NULL for none
 */
void dtr_synth_api_set_names(dtr_synth_store_t *store, const dtr_synth_name_t *names, bool music);

/**
 * \brief           Find an SFX, or with \p music a music pattern, by its name
 * \return          The first slot with the name, or -1 if none has it
 */
int32_t dtr_synth_api_find(const dtr_synth_store_t *store, const char *name, bool music);

/**
 * \brief           An SFX slot as it is set
 * \return          The slot, or NULL for a number that is not 0 to DTR_SYNTH_MAX_SFX - 1
 */
const dtr_synth_sfx_t *dtr_synth_api_sfx(const dtr_synth_store_t *store, int32_t idx);

/**
 * \brief           The cart's own waves as they are set
 * \return          The waves, or NULL without a synth
 */
const dtr_synth_waves_t *dtr_synth_api_waves(const dtr_synth_store_t *store);

/**
 * \brief           The name of an SFX, or with \p music of a music pattern
 * \return          The name, "" for none, or NULL for a number that is not a slot
 */
const char *dtr_synth_api_name(const dtr_synth_store_t *store, int32_t idx, bool music);

/**
 * \brief           Read the first argument of sfx.play, or with \p music of
 *                  mus.play: a slot's number (0 if absent), or its name
 *
 * A name no slot has is warned of in the log.
 *
 * \param[out]      out: The slot, or -1 if no slot has the name
 * \return          false with an exception pending: return JS_EXCEPTION
 */
bool dtr_synth_api_slot_arg(JSContext *ctx, int argc, JSValueConst *argv, bool music, int32_t *out);

/**
 * \brief           Copy the SFX bank and/or the music patterns, with their names,
 *                  from src to dst
 */
void dtr_synth_api_copy(dtr_synth_store_t *dst, const dtr_synth_store_t *src, bool sfx, bool music);

/**
 * \brief           Play SFX \p idx on a pattern voice
 * \param[in]       channel: Voice 0-3, or -1 for a silent one, else one the
 *                  music is not using
 * \return          Channel used, or -1 if nothing was played
 */
int32_t
dtr_synth_sfx_play(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t idx, int32_t channel);

/**
 * \brief           Play SFX \p idx on voice \p channel (0-3) from note \p note on, where
 *                  dtr_synth_sfx_play starts at the first note
 * \return          false if there is no such SFX, voice or note, or no device
 */
bool dtr_synth_sfx_play_from(dtr_synth_store_t *store,
                             dtr_audio_t       *aud,
                             int32_t            idx,
                             int32_t            channel,
                             int32_t            note);

/**
 * \brief           Stop \p channel, or with -1 every channel the music is not using
 */
void dtr_synth_sfx_stop(dtr_synth_store_t *store, int32_t channel);

/**
 * \brief           Whether \p channel is playing, or with -1 whether any
 *                  channel the music is not using is
 */
bool dtr_synth_sfx_playing(dtr_synth_store_t *store, int32_t channel);

/**
 * \brief           Start music at a pattern, on the 4 pattern voices
 * \return          false, with the music stopped, if the pattern is out of
 *                  range or has no SFX on any channel
 */
bool dtr_synth_music_play(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern);

/**
 * \brief           Play one pattern round and round, whatever its flag says, until the music
 *                  is stopped or started again
 * \return          As dtr_synth_music_play
 */
bool dtr_synth_music_play_round(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern);

/**
 * \brief           How far the music is into the pattern that plays, as the audio counts it
 * \return          Seconds, or -1 when no music plays
 */
double dtr_synth_music_time(dtr_synth_store_t *store);

/**
 * \brief           Stop the music, fading out its voices
 */
void dtr_synth_music_stop(dtr_synth_store_t *store);

/**
 * \brief           Index of the playing pattern, or -1 when stopped
 */
int32_t dtr_synth_music_current(const dtr_synth_store_t *store);

/**
 * \brief           Replace music pattern \p idx
 *
 * Takes effect when the pattern next starts; a pattern playing keeps its voices.
 * \return          false, changing nothing, for an index out of range, an SFX
 *                  number other than -1 to DTR_SYNTH_MAX_SFX - 1, or an unknown flag
 */
bool dtr_synth_music_set(dtr_synth_store_t *store, int32_t idx, const dtr_synth_pattern_t *pat);

/**
 * \brief           Read music pattern \p idx
 * \return          false for an index out of range
 */
bool dtr_synth_music_get(const dtr_synth_store_t *store, int32_t idx, dtr_synth_pattern_t *out);

/**
 * \brief           Silence or restore one of the four channels of the music
 *
 * A muted channel plays on silently, so it is back in time when restored.
 * The setting lasts until changed, across patterns and plays. Sound effects
 * on a channel the music is not using are not muted.
 */
void dtr_synth_music_mute(dtr_synth_store_t *store, int32_t channel, bool muted);

/**
 * \brief           Whether a music channel is muted
 */
bool dtr_synth_music_muted(const dtr_synth_store_t *store, int32_t channel);

/**
 * \brief           Set how loud the music is, or the sounds: all that is not the music, with the
 *                  note of synth.playNote
 *
 * Under the master volume. It lasts until changed, across patterns and plays.
 * \param[in]       store: Synth store
 * \param[in]       music: The music's volume, or else the sounds'
 * \param[in]       vol: 0 to 1, where 1 is as loud as they were made
 */
void dtr_synth_set_volume(dtr_synth_store_t *store, bool music, float vol);

/**
 * \brief           How loud the music is set to be, or the sounds: 0 to 1
 */
float dtr_synth_volume(const dtr_synth_store_t *store, bool music);

/**
 * \brief           Advance the music by \p dt seconds; call once per frame
 *
 * A pattern lasts speed / 4 seconds of its slowest channel, as in the editor.
 * When it ends, its flag picks what comes next: the next pattern, the nearest
 * loop start above it (or pattern 0), or a stop. Music also stops at a
 * pattern with no SFX or past the last pattern.
 *
 * With an audio device, the voices count the time in samples and move on to
 * the next pattern on the sample the last one ends; this call follows them
 * (dt is unused) and readies the pattern after. Without one, it goes by \p dt,
 * at most one pattern per call.
 */
void dtr_synth_music_update(dtr_synth_store_t *store, dtr_audio_t *aud, double dt);

/**
 * \brief           Render \p samples of a music voice (\p channel -1: each) on this thread,
 *                  as the device would
 *
 * For tests, with the device paused so it renders none itself. What is
 * rendered is thrown away.
 */
void dtr_synth_music_pump(dtr_synth_store_t *store, int32_t channel, int32_t samples);

/**
 * \brief           Give the next samples a voice plays, which the device then does not. For the
 *                  tests, with the synth device paused
 * \param[in]       store: Synth store
 * \param[in]       channel: 0-3, or DTR_SYNTH_CHANNELS more for the note synth.playNote plays on it
 * \param[out]      out: Gets \p samples samples, 0 after the sound has ended
 * \param[in]       samples: How many
 */
void dtr_synth_voice_read(dtr_synth_store_t *store, int32_t channel, int16_t *out, int32_t samples);

/**
 * \brief           Samples until the music pattern ends, as \p channel's voice counts them
 *
 * For tests. Below zero, the next pattern is overdue; 0 with no voice.
 */
int32_t dtr_synth_music_left(dtr_synth_store_t *store, int32_t channel);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_API_COMMON_H
