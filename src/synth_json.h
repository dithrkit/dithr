/**
 * \file            synth_json.h
 * \brief           Sound and music files in the format the editor saves
 *
 * sfx.json is an array of `{ i, n, s, ls, le, env, nm }`: slot index, 32 notes as
 * `[pitch, waveform, volume, effect]`, speed, loop start, loop end, envelope as
 * `[attack, decay, sustain, release]` (none when left out) and name.
 * An entry `{ w, v, nm }` is one of the cart's own waves instead: its number, 8 to
 * 15, its 64 steps from -127 to 127, and a name, which is for the editor alone.
 * music.json is an array of `{ i, ch, f, nm }`: pattern index, the SFX index for
 * each of the 4 channels (-1 = silent), a DTR_MUS_FLAG_* value and the name.
 * Other keys are ignored, and so is a name that is not text. Slots a file leaves
 * out are empty and have no name.
 */

#ifndef DTR_SYNTH_JSON_H
#define DTR_SYNTH_JSON_H

#include "quickjs_compat.h"
#include "synth.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Parse an sfx.json document
 *
 * The whole file is rejected when anything in it is malformed: a slot index
 * outside 0 to DTR_SYNTH_MAX_SFX - 1, a note list that is not 32 notes of 4 in-range numbers, a
 * speed outside 1-255, loop points outside 0-31, or an envelope that is not 4
 * numbers from 0 to 255. So it is for a wave with another number or other steps.
 *
 * \param[in]       ctx: JS context used to parse the JSON
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[out]      defs: DTR_SYNTH_MAX_SFX slots, all overwritten; only
 *                  meaningful when the call succeeds
 * \param[out]      waves: The cart's own waves, as \p defs; those left out are empty
 * \param[out]      names: The slots' names, as many and as \p defs
 * \return          true on success
 */
bool dtr_synth_json_parse_sfx(JSContext         *ctx,
                              const char        *json,
                              size_t             len,
                              dtr_synth_sfx_t   *defs,
                              dtr_synth_waves_t *waves,
                              dtr_synth_name_t  *names);

/**
 * \brief           Parse a music.json document
 *
 * The whole file is rejected when a pattern index is outside 0 to
 * DTR_SYNTH_MAX_PATTERNS - 1, a channel list is not 4 SFX indices from -1 to
 * DTR_SYNTH_MAX_SFX - 1, or a flag is not a DTR_MUS_FLAG_*.
 *
 * \param[out]      patterns: DTR_SYNTH_MAX_PATTERNS slots, all overwritten;
 *                  only meaningful when the call succeeds
 * \param[out]      names: The patterns' names, as many and as \p patterns
 * \return          true on success
 */
bool dtr_synth_json_parse_music(JSContext           *ctx,
                                const char          *json,
                                size_t               len,
                                dtr_synth_pattern_t *patterns,
                                dtr_synth_name_t    *names);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SYNTH_JSON_H
