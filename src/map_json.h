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

/** Largest map width or height, in cells (the same limit as map.create) */
#define DTR_MAP_JSON_MAX_DIM 4096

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

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_MAP_JSON_H
