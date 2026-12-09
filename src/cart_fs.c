/**
 * \file            cart_fs.c
 * \brief           Reading a cart's files: one path check and one size limit
 */

#include "cart_fs.h"

#include "cart_zip.h"

#include <limits.h>
#include <stdlib.h>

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

bool dtr_cart_fs_is_archive(const dtr_cart_t *cart)
{
    return cart != NULL && cart->archive != NULL;
}

bool dtr_cart_fs_entry_name(const char *rel, char *name, size_t name_size)
{
    size_t out = 0;

    if (!dtr_cart_fs_path_ok(rel) || name == NULL || name_size == 0) {
        return false;
    }
    for (const char *seg = rel; *seg != '\0';) {
        size_t len = 0;

        while (seg[len] != '\0' && seg[len] != '/' && seg[len] != '\\') {
            ++len;
        }
        // Empty and "." segments name nothing
        if (len > 0 && !(len == 1 && seg[0] == '.')) {
            if (out + (out > 0 ? 1 : 0) + len >= name_size) {
                return false;
            }
            if (out > 0) {
                name[out++] = '/';
            }
            SDL_memcpy(name + out, seg, len);
            out += len;
        }
        seg += len;
        if (*seg != '\0') {
            ++seg;
        }
    }
    name[out] = '\0';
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
    // A cart file holds its code, unless the code has a folder of its own
    if (cart->archive != NULL && (root == DTR_CART_FS_CART || cart->code_dir[0] == '\0')) {
        if (!dtr_cart_fs_entry_name(rel, full, sizeof(full))) {
            SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                         "Rejected path: %s (it must stay inside the cart)",
                         rel != NULL ? rel : "(null)");
            return NULL;
        }
        // The cart file's limits were checked when it was opened
        return dtr_cart_zip_load(cart->archive, full, size);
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

typedef struct prv_find_state {
    const char *dir;
    char       *found;
    int32_t     count;
} prv_find_state_t;

static SDL_EnumerationResult SDLCALL prv_find_entry(void       *userdata,
                                                    const char *dirname,
                                                    const char *fname)
{
    prv_find_state_t *state = (prv_find_state_t *)userdata;
    size_t            len   = SDL_strlen(fname);
    SDL_PathInfo      info;
    char             *path;

    (void)dirname;
    if (len <= 6 || SDL_strcasecmp(fname + len - 6, ".dithr") != 0) {
        return SDL_ENUM_CONTINUE;
    }
    if (SDL_asprintf(&path, "%s%s", state->dir, fname) < 0) {
        return SDL_ENUM_CONTINUE;
    }
    if (!SDL_GetPathInfo(path, &info) || info.type != SDL_PATHTYPE_FILE) {
        SDL_free(path);
        return SDL_ENUM_CONTINUE;
    }
    state->count++;
    if (state->found == NULL) {
        state->found = path;
    } else {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION,
                     "Several cart files beside the player, so none is run: %s, %s",
                     state->found,
                     path);
        SDL_free(path);
    }
    return SDL_ENUM_CONTINUE;
}

char *dtr_cart_fs_find_cart_file(const char *dir)
{
    prv_find_state_t state;

    if (dir == NULL) {
        return NULL;
    }
    state.dir   = dir;
    state.found = NULL;
    state.count = 0;
    if (!SDL_EnumerateDirectory(dir, prv_find_entry, &state) || state.count != 1) {
        SDL_free(state.found);
        return NULL;
    }
    return state.found;
}

bool dtr_cart_fs_absolute(const char *path, char *out, size_t out_size)
{
    char *cwd;
    int   written;

    if (path == NULL || out == NULL || out_size == 0) {
        return false;
    }
    out[0] = '\0';
#if defined(_WIN32)
    if (_fullpath(out, path, out_size) != NULL) {
        return true;
    }
#elif !defined(__EMSCRIPTEN__)
    {
        char resolved[PATH_MAX];

        if (realpath(path, resolved) != NULL) {
            return SDL_strlcpy(out, resolved, out_size) < out_size;
        }
    }
#endif
    if (path[0] == '/' || path[0] == '\\' || (path[0] != '\0' && path[1] == ':')) {
        return SDL_strlcpy(out, path, out_size) < out_size;
    }
    cwd = SDL_GetCurrentDirectory();
    if (cwd == NULL) {
        return false;
    }
    // SDL_GetCurrentDirectory ends with a separator
    written = SDL_snprintf(out, out_size, "%s%s", cwd, path);
    SDL_free(cwd);
    return written >= 0 && (size_t)written < out_size;
}
