/**
 * \file            synth_json.h
 * \brief           Sound and music files in the format the editor saves
 *
 * sfx.json is an array of `{ i, n, s, ls, le }`: slot index, 32 notes as
 * `[pitch, waveform, volume, effect]`, speed, loop start and loop end.
 * music.json is an array of `{ i, ch, f }`: pattern index, the SFX index for
 * each of the 4 channels (-1 = silent) and a DTR_MUS_FLAG_* value. Other keys,
 * such as the editor's `nm` names, are ignored. Slots a file leaves out are
 * empty.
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
 * outside 0-63, a note list that is not 32 notes of 4 in-range numbers, a
 * speed outside 1-255, or loop points outside 0-31.
 *
 * \param[in]       ctx: JS context used to parse the JSON
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[out]      defs: DTR_SYNTH_MAX_SFX slots, all overwritten; only
 *                  meaningful when the call succeeds
 * \return          true on success
 */
bool dtr_synth_json_parse_sfx(JSContext *ctx, const char *json, size_t len, dtr_synth_sfx_t *defs);

/**
 * \brief           Parse a music.json document
 *
 * The whole file is rejected when a pattern index is outside 0-63, a channel
 * list is not 4 SFX indices from -1 to 63, or a flag is not a DTR_MUS_FLAG_*.
 *
 * \param[out]      patterns: DTR_SYNTH_MAX_PATTERNS slots, all overwritten;
 *                  only meaningful when the call succeeds
 * \return          true on success
 */
bool dtr_synth_json_parse_music(JSContext           *ctx,
                                const char          *json,
                                size_t               len,
                                dtr_synth_pattern_t *patterns);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SYNTH_JSON_H
