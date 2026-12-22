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
 * \brief           What a program does with a path in its folder
 */
typedef enum dtr_cart_fs_access {
    DTR_CART_FS_READ  = 0, /**< Read or list */
    DTR_CART_FS_WRITE = 1, /**< Write, delete or export */
} dtr_cart_fs_access_t;

/**
 * \brief           Whether no existing part of a path below a folder is a symbolic link
 *
 * Checks each component of \p rel under \p base (not \p base itself) and stops at
 * the first one that doesn't exist. On Windows a reparse point counts as a link.
 *
 * \param[in]       base: The folder
 * \param[in]       rel: A path that passed dtr_cart_fs_path_ok
 * \return          false if a component is a link, or can't be examined
 */
bool dtr_cart_fs_no_links(const char *base, const char *rel);

/**
 * \brief           Whether a path is a symbolic link (a reparse point on Windows),
 *                  or can't be examined
 */
bool dtr_cart_fs_is_link(const char *path);

/**
 * \brief           Whether a Windows reparse tag marks a link
 *
 * Only name-surrogate tags (symbolic links, junctions, WSL links) are links. Cloud
 * placeholders (OneDrive), dedup, compression and app execution aliases are not.
 * Platform independent, so it can be tested everywhere.
 *
 * \param[in]       tag: The reparse tag (WIN32_FIND_DATAW.dwReserved0)
 * \return          true if the tag has the name-surrogate bit (0x20000000)
 */
bool dtr_cart_fs_reparse_tag_is_link(uint32_t tag);

/**
 * \brief           Fix the random part of dtr_cart_fs_save_atomic's temporary name
 *
 * For tests. 0 returns to a random one.
 */
void dtr_cart_fs_set_temp_suffix(uint32_t suffix);

/**
 * \brief           Whether a game (not the editor) may write, delete or export to a path
 *
 * Refuses a byte over 0x7F or a '~' (file systems fold the one, Windows short names
 * use the other), a Windows device name (CON, NUL, COM1...), a segment starting with
 * '.' (or ending in '.' or ' '), anything under
 * node_modules/ or src/, anything under the folder of the cart's code file (or the
 * code file itself, when it is at the top), the top-level cart.json, and in any
 * folder a file a development tool takes settings or code from: package.json,
 * package-lock.json, npm-shrinkwrap.json, yarn.lock, pnpm-lock.yaml, bun.lock,
 * bun.lockb, package.yaml, package.json5, tsconfig.json, jsconfig.json,
 * binding.gyp, bunfig.toml, pnpm-workspace.yaml, and eslint.config.* and
 * prettier.config.* with a script extension. Case is ignored. Pure.
 */
bool dtr_cart_fs_write_ok(const dtr_cart_t *cart, const char *rel);

/**
 * \brief           Resolve a path a program gives in the cart's own folder
 *
 * dtr_cart_fs_resolve, then refuses a path through a link (dtr_cart_fs_no_links),
 * and for DTR_CART_FS_WRITE by a game (\p is_editor false) one that
 * dtr_cart_fs_write_ok refuses.
 *
 * \return          false if refused, or too long for \p full
 */
bool dtr_cart_fs_resolve_for(const dtr_cart_t    *cart,
                             const char          *rel,
                             dtr_cart_fs_access_t access,
                             bool                 is_editor,
                             char                *full,
                             size_t               full_size);

/**
 * \brief           Write a file whole, so that it is never seen half-written
 *
 * Writes a new temporary file in the same folder (it must not exist, and a link
 * there is never followed), under a random name, then renames it over \p path.
 * The file replaced keeps its permissions on POSIX; a link, ACLs and extended
 * attributes on it are replaced. The temporary file is removed if anything fails.
 */
bool dtr_cart_fs_save_atomic(const char *path, const void *data, size_t size);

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
 * \brief           Whether a path names a cart file rather than a cart.json: a .dithr,
 *                  or a .png, a picture of the cart with the cart after it
 *
 * Any .png counts, not only .dithr.png: browsers and people rename downloads.
 * Case is ignored, and a name that is only the extension doesn't count. Pure.
 */
bool dtr_cart_fs_is_cart_file(const char *path);

/**
 * \brief           A file:// link to a path, for the system to open
 *
 * Backslashes become slashes, a path that does not start with one gets one
 * (`C:/...`), and every byte but letters, digits, `-._~/:` is written as
 * `%XX`, so spaces and other scripts survive. Pure.
 *
 * \return          false if \p path is NULL or the link doesn't fit in \p out
 */
bool dtr_cart_fs_file_url(const char *path, char *out, size_t out_size);

/**
 * \brief           What SDL_OpenURL is given to open a folder in the file manager
 *
 * The path is made absolute first. On Windows it is that path, with
 * backslashes: ShellExecute opens it, and would read the `%XX` of a link in
 * the code page. Elsewhere it is the path's file:// link (dtr_cart_fs_file_url).
 *
 * \return          false if the result doesn't fit in \p out, which is then empty
 */
bool dtr_cart_fs_folder_link(const char *path, char *out, size_t out_size);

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
