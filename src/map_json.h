/**
 * \file            map_json.h
 * \brief           Map files in the format the editor saves (map.json)
 *
 * The format is the object that `map.data()` returns, written as JSON:
 * `{ name, width, height, tileW, tileH, layers: [...] }`. A tile layer is
 * `{ name, type: "tilelayer", width, height, data: [...] }` with one tile
 * index per cell, row by row. An object layer is
 * `{ name, type: "objectgroup", objects: [{ name, type, x, y, w, h, gid,
 * props }] }`.
 */

#ifndef DTR_MAP_JSON_H
#define DTR_MAP_JSON_H

#include "cart.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Largest tile width or height a file may give, in pixels */
#define DTR_MAP_JSON_MAX_TILE 4096

/**
 * \brief           Parse a map.json document into a new level
 *
 * The whole file is rejected, and nothing is allocated, when anything in it
 * is malformed: a missing or out-of-range size, an unknown layer type, a tile
 * layer whose data does not hold exactly width * height numbers, or more
 * layers or objects than the engine allows.
 *
 * \param[in]       ctx: JS context used to parse the JSON; it owns the props
 *                  of the objects in the returned level
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[in]       tile_w: Tile width to use when the file has no tileW
 * \param[in]       tile_h: Tile height to use when the file has no tileH
 * \param[out]      out_level: Receives the level, or NULL on failure. Free it
 *                  with dtr_map_level_destroy().
 * \return          true on success
 */
bool dtr_map_json_parse(JSContext        *ctx,
                        const char       *json,
                        size_t            len,
                        int32_t           tile_w,
                        int32_t           tile_h,
                        dtr_map_level_t **out_level);

/**
 * \brief           Read the name a map.json document gives its map
 * \param[out]      name: The name, cut to fit; empty if it gives none
 * \return          false if the document is not valid JSON
 */
bool dtr_map_json_name(JSContext *ctx, const char *json, size_t len, char *name, size_t size);

/**
 * \brief           Put a level's tiles into its map.json document
 *
 * The tiles are written outside the JavaScript heap, where a large map has
 * no room. The result is what JSON.stringify gives for the whole object,
 * except that in a document of several lines each row of the map has a line,
 * and the text ends with a newline.
 *
 * \param[in]       doc: The document as JSON.stringify writes it, with the
 *                  layer's index as each tile layer's \c data
 *                  (dtr_map_level_to_js without tiles)
 * \param[in]       len: Length of \p doc in bytes
 * \param[in]       level: The level the document is of
 * \param[out]      out_len: Length of the text
 * \return          The text, to free with DTR_FREE, or NULL
 */
char *
dtr_map_json_write(const char *doc, size_t len, const dtr_map_level_t *level, size_t *out_len);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_MAP_JSON_H
