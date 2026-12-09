/**
 * \file            cart_fs.c
 * \brief           Reading a cart's files: one path check and one size limit
 */

#include "cart_fs.h"

bool dtr_cart_fs_path_ok(const char *rel)
{
    if (rel == NULL || rel[0] == '\0' || rel[0] == '/' || rel[0] == '\\') {
        return false;
    }
    for (const char *pos = rel; *pos != '\0'; ++pos) {
        unsigned char chr = (unsigned char)*pos;

        if (chr < 0x20u || chr == 0x7Fu || chr == ':') {
            return false;
        }
    }
    // Any "..", not only whole segments: a cart has no need of one
    return SDL_strstr(rel, "..") == NULL;
}

bool dtr_cart_fs_resolve(const char *base, const char *rel, char *full, size_t full_size)
{
    size_t      base_len;
    const char *sep;
    int         written;

    if (base == NULL || full == NULL || full_size == 0 || !dtr_cart_fs_path_ok(rel)) {
        return false;
    }
    base_len = SDL_strlen(base);
    sep      = "/";
    if (base_len == 0 || base[base_len - 1] == '/' || base[base_len - 1] == '\\') {
        sep = "";
    }
    written = SDL_snprintf(full, full_size, "%s%s%s", base, sep, rel);
    if (written < 0 || (size_t)written >= full_size) {
        return false;
    }
    // A cart's paths use either separator, on every system
    for (char *pos = full + base_len; *pos != '\0'; ++pos) {
        if (*pos == '\\') {
            *pos = '/';
        }
    }
    return true;
}

void *
dtr_cart_fs_load(const dtr_cart_t *cart, dtr_cart_fs_root_t root, const char *rel, size_t *size)
{
    const char   *base;
    char          full[1024];
    SDL_PathInfo  info;
    SDL_IOStream *io;
    Sint64        length;

    if (size != NULL) {
        *size = 0;
    }
    if (cart == NULL) {
        return NULL;
    }
    base = (root == DTR_CART_FS_CODE) ? dtr_cart_code_dir(cart) : cart->base_path;
    if (!dtr_cart_fs_resolve(base, rel, full, sizeof(full))) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected path: %s (it must stay inside the cart)",
                     rel != NULL ? rel : "(null)");
        return NULL;
    }
    if (!SDL_GetPathInfo(full, &info) || info.type != SDL_PATHTYPE_FILE) {
        return NULL;
    }
    io = SDL_IOFromFile(full, "rb");
    if (io == NULL) {
        return NULL;
    }
    // The size of the file opened, not of whatever was at the path a moment ago
    length = SDL_GetIOSize(io);
    if (length < 0 || (uint64_t)length > (uint64_t)CONSOLE_MAX_CART_FILE_BYTES) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Rejected %s: over %u bytes",
                     rel,
                     (unsigned)CONSOLE_MAX_CART_FILE_BYTES);
        SDL_CloseIO(io);
        return NULL;
    }
    return SDL_LoadFile_IO(io, size, true);
}
