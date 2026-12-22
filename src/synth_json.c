/**
 * \file            synth_json.c
 * \brief           Sound and music files in the format the editor saves
 */

#include "synth_json.h"

#include "json_read.h"

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

/** Read a required whole-number property within [lo, hi]. */
static bool prv_req_range(JSContext   *ctx,
                          JSValueConst obj,
                          const char  *key,
                          int32_t      lo,
                          int32_t      hi,
                          int32_t     *out)
{
    int32_t val;

    val = lo - 1; // stays out of range when the key is absent
    if (!dtr_json_opt_int(ctx, obj, key, &val) || val < lo || val > hi) {
        return false;
    }
    *out = val;
    return true;
}

/** Read an optional whole-number property within [lo, hi]. */
static bool prv_opt_range(JSContext   *ctx,
                          JSValueConst obj,
                          const char  *key,
                          int32_t      lo,
                          int32_t      hi,
                          int32_t     *out)
{
    int32_t val;

    val = *out;
    if (!dtr_json_opt_int(ctx, obj, key, &val) || val < lo || val > hi) {
        return false;
    }
    *out = val;
    return true;
}

/**
 * \brief           Read an array property of exactly \p count elements
 * \return          The array, or JS_UNDEFINED if it is missing or the wrong length
 */
static JSValue prv_get_array(JSContext *ctx, JSValueConst obj, const char *key, int64_t count)
{
    JSValue arr;
    int64_t len;

    arr = dtr_json_get_own(ctx, obj, key);
    if (!dtr_json_array_length(ctx, arr, &len) || len != count) {
        JS_FreeValue(ctx, arr);
        return JS_UNDEFINED;
    }
    return arr;
}

/** Read an entry's name: one that is not text is no name, as in the editor. */
static void prv_parse_name(JSContext *ctx, JSValueConst entry, dtr_synth_name_t *name)
{
    name->text[0] = '\0';
    (void)dtr_json_opt_str(ctx, entry, "nm", name->text, sizeof(name->text));
}

/** Call \p parse_entry for every element of the root array. */
static bool prv_for_each_entry(JSContext   *ctx,
                               JSValueConst root,
                               const char  *what,
                               bool (*parse_entry)(JSContext *, JSValueConst, void *),
                               void *out)
{
    int64_t count;
    bool    valid;

    if (!dtr_json_array_length(ctx, root, &count)) {
        SDL_Log("%s: the top level must be an array", what);
        return false;
    }

    valid = true;
    for (int64_t idx = 0; idx < count && valid; ++idx) {
        JSValue entry;

        entry = JS_GetPropertyInt64(ctx, root, idx);
        valid = dtr_json_is_object(entry) && parse_entry(ctx, entry, out);
        JS_FreeValue(ctx, entry);
        if (!valid) {
            SDL_Log("%s: entry %d is malformed", what, (int)idx);
        }
    }
    return valid;
}

// ------------------------------------------------------------------
// sfx.json
// ------------------------------------------------------------------

/** Read one `[pitch, waveform, volume, effect]` note. */
static bool prv_parse_note(JSContext *ctx, JSValueConst notes, uint32_t idx, dtr_synth_note_t *note)
{
    static const int32_t MAX[4] = {96, DTR_WAVE_TOTAL - 1, 7, DTR_FX_COUNT - 1};
    JSValue              src;
    int64_t              len;
    int32_t              field[4];
    bool                 valid;

    src   = JS_GetPropertyUint32(ctx, notes, idx);
    valid = dtr_json_array_length(ctx, src, &len) && len == 4;
    for (uint32_t fi = 0; fi < 4 && valid; ++fi) {
        valid =
            dtr_json_index_int(ctx, src, fi, &field[fi]) && field[fi] >= 0 && field[fi] <= MAX[fi];
    }
    JS_FreeValue(ctx, src);
    if (valid) {
        note->pitch    = (uint8_t)field[0];
        note->waveform = (uint8_t)field[1];
        note->volume   = (uint8_t)field[2];
        note->effect   = (uint8_t)field[3];
    }
    return valid;
}

/** Where the entries of sfx.json go */
typedef struct prv_sfx_out {
    dtr_synth_sfx_t   *defs;
    dtr_synth_waves_t *waves;
    dtr_synth_name_t  *names;
} prv_sfx_out_t;

/** Read the optional envelope: `[attack, decay, sustain, release]`, each 0 to 255. */
static bool prv_parse_envelope(JSContext *ctx, JSValueConst entry, dtr_synth_sfx_t *def)
{
    uint8_t *const out[4] = {
        &def->env_attack, &def->env_decay, &def->env_sustain, &def->env_release};
    JSValue src;
    bool    valid;

    src = dtr_json_get_own(ctx, entry, "env");
    if (JS_IsUndefined(src) || JS_IsNull(src)) {
        return true;
    }
    JS_FreeValue(ctx, src);

    src   = prv_get_array(ctx, entry, "env", 4);
    valid = !JS_IsUndefined(src);
    for (uint32_t idx = 0; idx < 4 && valid; ++idx) {
        int32_t val;

        valid = dtr_json_index_int(ctx, src, idx, &val) && val >= 0 && val <= 255;
        if (valid) {
            *out[idx] = (uint8_t)val;
        }
    }
    JS_FreeValue(ctx, src);
    return valid;
}

/** Read one of the cart's own waves: `{ w, v }`, its number and its steps. */
static bool prv_parse_wave(JSContext *ctx, JSValueConst entry, dtr_synth_waves_t *waves)
{
    JSValue steps;
    int32_t wave;
    bool    valid;

    if (!prv_req_range(ctx, entry, "w", DTR_WAVE_OWN, DTR_WAVE_TOTAL - 1, &wave)) {
        return false;
    }
    steps = prv_get_array(ctx, entry, "v", DTR_WAVE_STEPS);
    valid = !JS_IsUndefined(steps);
    for (uint32_t idx = 0; idx < DTR_WAVE_STEPS && valid; ++idx) {
        int32_t val;

        valid = dtr_json_index_int(ctx, steps, idx, &val) && val >= -DTR_WAVE_STEP_MAX &&
                val <= DTR_WAVE_STEP_MAX;
        if (valid) {
            waves->steps[wave - DTR_WAVE_OWN][idx] = (int8_t)val;
        }
    }
    JS_FreeValue(ctx, steps);
    return valid;
}

static bool prv_parse_sfx_entry(JSContext *ctx, JSValueConst entry, void *out)
{
    prv_sfx_out_t  *bank;
    dtr_synth_sfx_t def;
    JSValue         notes;
    int32_t         slot;
    int32_t         speed;
    int32_t         loop_start;
    int32_t         loop_end;
    bool            valid;

    bank  = (prv_sfx_out_t *)out;
    notes = dtr_json_get_own(ctx, entry, "w");
    valid = JS_IsUndefined(notes);
    JS_FreeValue(ctx, notes);
    if (!valid) {
        return prv_parse_wave(ctx, entry, bank->waves);
    }

    SDL_zero(def);
    speed      = 8; // synth.set's default
    loop_start = 0;
    loop_end   = 0;
    if (!prv_req_range(ctx, entry, "i", 0, DTR_SYNTH_MAX_SFX - 1, &slot) ||
        !prv_opt_range(ctx, entry, "s", 1, 255, &speed) ||
        !prv_opt_range(ctx, entry, "ls", 0, DTR_SYNTH_NOTES - 1, &loop_start) ||
        !prv_opt_range(ctx, entry, "le", 0, DTR_SYNTH_NOTES - 1, &loop_end) ||
        !prv_parse_envelope(ctx, entry, &def)) {
        return false;
    }

    notes = prv_get_array(ctx, entry, "n", DTR_SYNTH_NOTES);
    valid = !JS_IsUndefined(notes);
    for (uint32_t ni = 0; ni < DTR_SYNTH_NOTES && valid; ++ni) {
        valid = prv_parse_note(ctx, notes, ni, &def.notes[ni]);
    }
    JS_FreeValue(ctx, notes);
    if (!valid) {
        return false;
    }

    // Older files may hold up to 255: the voices play nothing slower than the maximum
    if (speed > DTR_SYNTH_MAX_SPEED) {
        speed = DTR_SYNTH_MAX_SPEED;
    }
    def.speed        = (uint8_t)speed;
    def.loop_start   = (uint8_t)loop_start;
    def.loop_end     = (uint8_t)loop_end;
    bank->defs[slot] = def;
    prv_parse_name(ctx, entry, &bank->names[slot]);
    return true;
}

bool dtr_synth_json_parse_sfx(JSContext         *ctx,
                              const char        *json,
                              size_t             len,
                              dtr_synth_sfx_t   *defs,
                              dtr_synth_waves_t *waves,
                              dtr_synth_name_t  *names)
{
    prv_sfx_out_t out;
    JSValue       root;
    bool          valid;

    if (defs == NULL || waves == NULL || names == NULL) {
        return false;
    }
    out.defs  = defs;
    out.waves = waves;
    out.names = names;
    SDL_memset(waves, 0, sizeof(*waves));
    SDL_memset(defs, 0, sizeof(dtr_synth_sfx_t) * DTR_SYNTH_MAX_SFX);
    SDL_memset(names, 0, sizeof(dtr_synth_name_t) * DTR_SYNTH_MAX_SFX);
    if (!dtr_json_parse(ctx, json, len, "sfx.json", &root)) {
        return false;
    }
    valid = prv_for_each_entry(ctx, root, "sfx.json", prv_parse_sfx_entry, &out);
    JS_FreeValue(ctx, root);
    return valid;
}

// ------------------------------------------------------------------
// music.json
// ------------------------------------------------------------------

/** Where the entries of music.json go */
typedef struct prv_music_out {
    dtr_synth_pattern_t *patterns;
    dtr_synth_name_t    *names;
} prv_music_out_t;

static bool prv_parse_pattern_entry(JSContext *ctx, JSValueConst entry, void *out)
{
    prv_music_out_t    *song;
    dtr_synth_pattern_t pat;
    JSValue             channels;
    int32_t             slot;
    int32_t             flags;
    bool                valid;

    song  = (prv_music_out_t *)out;
    flags = DTR_MUS_FLAG_NONE;
    if (!prv_req_range(ctx, entry, "i", 0, DTR_SYNTH_MAX_PATTERNS - 1, &slot) ||
        !prv_opt_range(ctx, entry, "f", 0, DTR_MUS_FLAG_COUNT - 1, &flags)) {
        return false;
    }

    channels = prv_get_array(ctx, entry, "ch", DTR_SYNTH_CHANNELS);
    valid    = !JS_IsUndefined(channels);
    for (uint32_t ci = 0; ci < DTR_SYNTH_CHANNELS && valid; ++ci) {
        int32_t sfx;

        valid = dtr_json_index_int(ctx, channels, ci, &sfx) && sfx >= -1 && sfx < DTR_SYNTH_MAX_SFX;
        if (valid) {
            pat.sfx[ci] = (int16_t)sfx;
        }
    }
    JS_FreeValue(ctx, channels);
    if (!valid) {
        return false;
    }

    pat.flags            = (uint8_t)flags;
    song->patterns[slot] = pat;
    prv_parse_name(ctx, entry, &song->names[slot]);
    return true;
}

bool dtr_synth_json_parse_music(JSContext           *ctx,
                                const char          *json,
                                size_t               len,
                                dtr_synth_pattern_t *patterns,
                                dtr_synth_name_t    *names)
{
    prv_music_out_t out;
    JSValue         root;
    bool            valid;

    if (patterns == NULL || names == NULL) {
        return false;
    }
    out.patterns = patterns;
    out.names    = names;
    SDL_memset(names, 0, sizeof(dtr_synth_name_t) * DTR_SYNTH_MAX_PATTERNS);
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
        for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
            patterns[idx].sfx[ci] = -1;
        }
        patterns[idx].flags = DTR_MUS_FLAG_NONE;
    }
    if (!dtr_json_parse(ctx, json, len, "music.json", &root)) {
        return false;
    }
    valid = prv_for_each_entry(ctx, root, "music.json", prv_parse_pattern_entry, &out);
    JS_FreeValue(ctx, root);
    return valid;
}
