/**
 * \file            scene_json.h
 * \brief           Scene files (docs/cart-format.md, "Scenes")
 */

#ifndef DTR_SCENE_JSON_H
#define DTR_SCENE_JSON_H

#include "scene.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Parse a scene's JSON document
 *
 * The whole file is rejected, and nothing is allocated, when anything in it is malformed or over
 * a limit.
 *
 * \param[in]       ctx: JS context used to parse the JSON; it owns the props of the objects
 * \param[in]       json: Document bytes (need not be NUL-terminated)
 * \param[in]       len: Length of \p json in bytes
 * \param[out]      out_scene: Receives the scene, or NULL on failure. Free it with
 *                  dtr_scene_destroy
 * \return          true on success
 */
bool dtr_scene_json_parse(JSContext *ctx, const char *json, size_t len, dtr_scene_t **out_scene);

/**
 * \brief           Write a scene as a JSON document, laid out to be read: a line for each row of
 * cells
 *
 * What a game did with scene.move and scene.show is not in it. Blocks that were added since the
 * scene was loaded and are not used are left out.
 *
 * \param[out]      out_len: Receives its length in bytes, without the NUL after it
 * \return          The document, to be freed with DTR_FREE, or NULL when out of memory or an
 *                  object's props can't be written
 */
char *dtr_scene_json_write(JSContext *ctx, const dtr_scene_t *scene, size_t *out_len);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SCENE_JSON_H
