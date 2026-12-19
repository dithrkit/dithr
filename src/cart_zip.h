/**
 * \file            cart_zip.h
 * \brief           Reading a cart file: a zip archive, its entries stored or deflated
 *
 * The whole archive is checked when it is opened, before any entry is read.
 * It is refused if it has encrypted entries or ones compressed another way, entries that
 * overlap or lie outside the file, duplicate names, unsafe names, symbolic
 * links, Zip64 records, or more than the limits allow.
 */

#ifndef DTR_CART_ZIP_H
#define DTR_CART_ZIP_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Longest entry name, in bytes */
#define DTR_CART_ZIP_MAX_NAME 255

typedef struct dtr_cart_zip dtr_cart_zip_t;

/**
 * \brief           What an archive may hold
 */
typedef struct dtr_cart_zip_limits {
    uint32_t max_file;    /**< Bytes in one entry, unpacked */
    uint32_t max_total;   /**< Bytes in all entries together, unpacked */
    uint32_t max_entries; /**< Entries, folders included */
} dtr_cart_zip_limits_t;

/**
 * \brief           The console's limits: CONSOLE_MAX_CART_FILE_BYTES and the rest
 */
void dtr_cart_zip_default_limits(dtr_cart_zip_limits_t *limits);

/**
 * \brief           Read and check the cart file at a path, with the console's limits
 * \param[out]      why: Why it was refused, or NULL
 * \return          The archive, or NULL
 */
dtr_cart_zip_t *dtr_cart_zip_open(const char *path, char *why, size_t why_size);

/**
 * \brief           Check an archive held in memory
 *
 * The data is not copied: it must outlive the archive.
 *
 * \param[in]       limits: NULL for the console's
 * \param[out]      why: Why it was refused, or NULL
 * \return          The archive, or NULL
 */
dtr_cart_zip_t *dtr_cart_zip_open_mem(const void                  *data,
                                      size_t                       len,
                                      const dtr_cart_zip_limits_t *limits,
                                      char                        *why,
                                      size_t                       why_size);

void dtr_cart_zip_close(dtr_cart_zip_t *zip);

/**
 * \brief           Whether a name is safe for an entry: no "..", ":", "\\",
 *                  control characters, leading "/", or empty or "." segments
 *
 * A trailing "/" (a folder entry) is allowed. Pure.
 */
bool dtr_cart_zip_name_ok(const char *name, size_t len);

/**
 * \brief           Read one file entry whole, unpacking it and checking its CRC-32
 *
 * Like SDL_LoadFile, the data has a zero byte after it and is freed with
 * SDL_free.
 *
 * \param[in]       name: The entry's exact name, with / between folders
 * \param[out]      size: Bytes read, or NULL
 * \return          The data, or NULL if there is no such file or it is damaged
 */
void *dtr_cart_zip_load(const dtr_cart_zip_t *zip, const char *name, size_t *size);

/**
 * \brief           Whether a file entry of that exact name exists
 */
bool dtr_cart_zip_has(const dtr_cart_zip_t *zip, const char *name);

/**
 * \brief           Number of entries, folders included
 */
int32_t dtr_cart_zip_count(const dtr_cart_zip_t *zip);

/**
 * \brief           An entry's name, without a folder's trailing "/", in sorted order
 * \param[out]      is_dir: Whether the entry is a folder, or NULL
 */
const char *dtr_cart_zip_name(const dtr_cart_zip_t *zip, int32_t index, bool *is_dir);

/**
 * \brief           List what is inside a folder of the archive
 *
 * With \p dirs_only, the folders directly inside it. Otherwise everything
 * below it, files and folders, as paths relative to it, as SDL_GlobDirectory
 * lists a folder on disk. Folders that only appear in file paths count.
 *
 * \param[in]       dir: The folder, "" for the top
 * \return          One allocation to free with SDL_free, NULL-terminated, or NULL
 */
char **
dtr_cart_zip_list(const dtr_cart_zip_t *zip, const char *dir, bool dirs_only, int32_t *count);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_CART_ZIP_H
