/**
 * \file            cart_fs.h
 * \brief           Reading a cart's files: one path check and one size limit
 *                  for every file a cart names or reads
 *
 * Paths are relative to the cart: its folder or cart file, or for its code
 * the folder the code is kept in (cart->code_dir, the editor bundle's). Every
 * read of a cart's files goes through dtr_cart_fs_load, so none can skip the
 * check.
 */

#ifndef DTR_CART_FS_H
#define DTR_CART_FS_H

#include "cart.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Which of a cart's folders a path is relative to
 */
typedef enum dtr_cart_fs_root {
    DTR_CART_FS_CART = 0, /**< The cart's own folder (base_path) */
    DTR_CART_FS_CODE = 1, /**< The folder of its code: code_dir, or else the cart's */
} dtr_cart_fs_root_t;

/**
 * \brief           Whether a path a cart gives stays inside the cart
 *
 * Refuses an empty path, a leading / or \\, a ':' anywhere (drive letters,
 * URL schemes), control characters, and ".." anywhere. Pure.
 */
bool dtr_cart_fs_path_ok(const char *rel);

/**
 * \brief           Join a folder and a path a cart gives, if the path is safe
 * \param[in]       base: The folder; a separator is added unless it ends in one.
 *                  A \\ in \p rel becomes /, so either works on every system
 * \param[out]      full: The joined path
 * \return          false, for an unsafe path or one too long for \p full
 */
bool dtr_cart_fs_resolve(const char *base, const char *rel, char *full, size_t full_size);

/**
 * \brief           Whether the cart is read from a cart file, not a folder
 *
 * A cart file is read-only: nothing is written into it.
 */
bool dtr_cart_fs_is_archive(const dtr_cart_t *cart);

/**
 * \brief           The name of the entry a cart's path means in a cart file
 *
 * Checks the path (dtr_cart_fs_path_ok), turns \\ into /, and drops empty
 * and "." segments: "./sub\\a.png" names "sub/a.png", and "." the top.
 *
 * \return          false for an unsafe path or one too long for \p name
 */
bool dtr_cart_fs_entry_name(const char *rel, char *name, size_t name_size);

/**
 * \brief           Read one of a cart's files whole
 *
 * Like SDL_LoadFile, the data has a zero byte after it, and is freed with
 * SDL_free. Refuses an unsafe path (dtr_cart_fs_path_ok), anything but a
 * regular file, and a file over CONSOLE_MAX_CART_FILE_BYTES, logging why.
 * From a cart file, it reads the entry dtr_cart_fs_entry_name names.
 *
 * \param[out]      size: Bytes read, or NULL
 * \return          The data, or NULL
 */
void *
dtr_cart_fs_load(const dtr_cart_t *cart, dtr_cart_fs_root_t root, const char *rel, size_t *size);

/**
 * \brief           A path made absolute, as the key for a cart's saves
 *
 * Links and `.` or `..` folders are resolved when the file exists; otherwise
 * the path is joined to the working folder as it is.
 *
 * \return          false if the result doesn't fit in \p out
 */
bool dtr_cart_fs_absolute(const char *path, char *out, size_t out_size);

/**
 * \brief           The one cart file in a folder, as a desktop export ships it
 *
 * Looks for files named `*.dithr`, in any case, directly in \p dir. Several
 * are ambiguous: none is chosen, and the names are logged.
 *
 * \param[in]       dir: The folder, ending with a separator, as SDL_GetBasePath gives it
 * \return          The cart file's path, to free with SDL_free, or NULL
 */
char *dtr_cart_fs_find_cart_file(const char *dir);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_CART_FS_H
