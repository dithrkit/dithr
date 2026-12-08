/**
 * \file            json_read.h
 * \brief           Helpers for reading the editor's JSON data files
 *
 * The map, sound and music files the editor saves are parsed with QuickJS.
 * These helpers read only own properties of the parsed values, so a key the
 * file leaves out never reaches Object.prototype, where a getter defined by
 * the cart could run in the middle of a load.
 */

#ifndef DTR_JSON_READ_H
#define DTR_JSON_READ_H

#include "console.h"
#include "quickjs_compat.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Parse a JSON document
 * \param[in]       ctx: JS context to parse in
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[in]       what: File name used in the log message on failure
 * \param[out]      out: Receives the parsed value; free it with JS_FreeValue
 * \return          false, with the parser's reason logged, if the document
 *                  is not valid JSON
 */
bool dtr_json_parse(JSContext *ctx, const char *json, size_t len, const char *what, JSValue *out);

/**
 * \brief           Read an own property
 * \return          The value, or JS_UNDEFINED if \p obj does not hold \p key
 */
JSValue dtr_json_get_own(JSContext *ctx, JSValueConst obj, const char *key);

/**
 * \brief           Read an optional whole-number property in int32 range
 * \return          false if the property is present but not such a number;
 *                  \p out is unchanged when it is absent or null (null is how
 *                  JSON.stringify writes NaN)
 */
bool dtr_json_opt_int(JSContext *ctx, JSValueConst obj, const char *key, int32_t *out);

/**
 * \brief           Read an optional finite number property in float range
 * \return          false if the property is present but not such a number;
 *                  \p out is unchanged when it is absent or null
 */
bool dtr_json_opt_float(JSContext *ctx, JSValueConst obj, const char *key, float *out);

/**
 * \brief           Copy an optional string property into a fixed buffer
 * \return          false if the property is present but not a string
 */
bool dtr_json_opt_str(JSContext   *ctx,
                      JSValueConst obj,
                      const char  *key,
                      char        *dst,
                      size_t       dst_size);

/**
 * \brief           Read an array element that must be a whole number
 * \return          false if the element is missing or not a whole number in
 *                  int32 range
 */
bool dtr_json_index_int(JSContext *ctx, JSValueConst arr, uint32_t idx, int32_t *out);

/** True for a JSON object (not an array, not null). */
bool dtr_json_is_object(JSValueConst val);

/**
 * \brief           Get the length of an array
 * \return          false if \p arr is not an array
 */
bool dtr_json_array_length(JSContext *ctx, JSValueConst arr, int64_t *out);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_JSON_READ_H
