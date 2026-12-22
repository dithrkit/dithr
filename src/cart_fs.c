/**
 * \file            cart_fs.c
 * \brief           Reading a cart's files: one path check and one size limit
 */

#include "cart_fs.h"

#include "cart_zip.h"

#include <errno.h>
#include <limits.h>
#include <stdlib.h>

#if defined(_WIN32)
#include <windows.h>
#else
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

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

bool dtr_cart_fs_reparse_tag_is_link(uint32_t tag)
{
    return (tag & 0x20000000u) != 0;
}

/**
 * \brief           Whether a path is a link, or can't be examined
 * \param[out]      exists: Whether anything is at the path
 */
static bool prv_is_link(const char *path, bool *exists)
{
#if defined(_WIN32)
    wchar_t          wide[1024];
    DWORD            attrs;
    WIN32_FIND_DATAW find;
    HANDLE           hfind;

    if (MultiByteToWideChar(CP_UTF8, 0, path, -1, wide, (int)(sizeof(wide) / sizeof(wide[0]))) ==
        0) {
        *exists = true;
        return true;
    }
    attrs = GetFileAttributesW(wide);
    if (attrs == INVALID_FILE_ATTRIBUTES) {
        DWORD err = GetLastError();

        *exists = !(err == ERROR_FILE_NOT_FOUND || err == ERROR_PATH_NOT_FOUND);
        return *exists;
    }
    *exists = true;
    if ((attrs & FILE_ATTRIBUTE_REPARSE_POINT) == 0) {
        return false;
    }
    // Only name surrogates are links; if the tag can't be read, fail safe.
    // FindFirstFileW takes '*' and '?' as wildcards and would report another file.
    if (wcspbrk(wide, L"*?") != NULL) {
        return true;
    }
    hfind = FindFirstFileW(wide, &find);
    if (hfind == INVALID_HANDLE_VALUE) {
        return true;
    }
    FindClose(hfind);
    return dtr_cart_fs_reparse_tag_is_link((uint32_t)find.dwReserved0);
#else
    struct stat info;

    if (lstat(path, &info) != 0) {
        *exists = errno != ENOENT && errno != ENOTDIR;
        return *exists;
    }
    *exists = true;
    return S_ISLNK(info.st_mode);
#endif
}

bool dtr_cart_fs_is_link(const char *path)
{
    bool exists;

    return prv_is_link(path, &exists);
}

bool dtr_cart_fs_no_links(const char *base, const char *rel)
{
    char   path[1024];
    size_t len;

    if (base == NULL || !dtr_cart_fs_path_ok(rel)) {
        return false;
    }
    len = SDL_strlen(base);
    if (len + 1 >= sizeof(path)) {
        return false;
    }
    SDL_memcpy(path, base, len);
    if (len > 0 && path[len - 1] != '/' && path[len - 1] != '\\') {
        path[len++] = '/';
    }
    for (const char *seg = rel; *seg != '\0';) {
        size_t seg_len = 0;
        bool   exists;

        while (seg[seg_len] != '\0' && seg[seg_len] != '/' && seg[seg_len] != '\\') {
            ++seg_len;
        }
        if (seg_len > 0 && !(seg_len == 1 && seg[0] == '.')) {
            if (len + seg_len + 1 >= sizeof(path)) {
                return false;
            }
            SDL_memcpy(path + len, seg, seg_len);
            len += seg_len;
            path[len] = '\0';
            if (prv_is_link(path, &exists)) {
                return false;
            }
            if (!exists) {
                return true;
            }
            path[len++] = '/';
        }
        seg += seg_len;
        if (*seg != '\0') {
            ++seg;
        }
    }
    return true;
}

/**
 * \brief           Whether a normalized path is \p prefix or under it, ignoring case
 */
static bool prv_under(const char *norm, const char *prefix)
{
    size_t len = SDL_strlen(prefix);

    if (SDL_strncasecmp(norm, prefix, len) != 0) {
        return false;
    }
    return norm[len] == '\0' || norm[len] == '/';
}

/**
 * \brief           Whether a segment is a Windows device name, with or without an extension
 */
static bool prv_reserved_name(const char *seg, size_t len)
{
    static const char *const devices[] = {
        "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", "CLOCK$"};
    size_t stem = 0;

    // Windows drops spaces before the extension too: "nul .txt" is "nul"
    while (stem < len && seg[stem] != '.') {
        ++stem;
    }
    while (stem > 0 && seg[stem - 1] == ' ') {
        --stem;
    }
    for (size_t idx = 0; idx < SDL_arraysize(devices); ++idx) {
        if (stem == SDL_strlen(devices[idx]) && SDL_strncasecmp(seg, devices[idx], stem) == 0) {
            return true;
        }
    }
    return stem == 4 &&
           (SDL_strncasecmp(seg, "COM", 3) == 0 || SDL_strncasecmp(seg, "LPT", 3) == 0) &&
           seg[3] >= '1' && seg[3] <= '9';
}

/**
 * \brief           Whether a file name is one a development tool takes its settings or
 *                  code from, in whichever folder it lies
 *
 * The linter and the formatter load their config from the nearest folder up
 * from the file they work on, TypeScript and editors read a tsconfig.json or
 * jsconfig.json beside the sources, and package managers read package and
 * lock files. They are what `dithrkit unpack` refuses or leaves out of a cart file.
 */
static bool prv_tool_config_name(const char *name)
{
    static const char *const names[] = {
        "package.json",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
        "pnpm-lock.yaml",
        "bun.lock",
        "bun.lockb",
        "package.yaml",
        "package.json5",
        "tsconfig.json",
        "jsconfig.json",
        "binding.gyp",
        "bunfig.toml",
        "pnpm-workspace.yaml",
    };
    static const char *const stems[] = {"eslint.config.", "prettier.config."};
    static const char *const exts[]  = {"js", "mjs", "cjs", "ts", "mts", "cts"};

    for (size_t idx = 0; idx < SDL_arraysize(names); ++idx) {
        if (SDL_strcasecmp(name, names[idx]) == 0) {
            return true;
        }
    }
    for (size_t idx = 0; idx < SDL_arraysize(stems); ++idx) {
        size_t len = SDL_strlen(stems[idx]);

        if (SDL_strncasecmp(name, stems[idx], len) != 0) {
            continue;
        }
        for (size_t ext = 0; ext < SDL_arraysize(exts); ++ext) {
            if (SDL_strcasecmp(name + len, exts[ext]) == 0) {
                return true;
            }
        }
    }
    return false;
}

bool dtr_cart_fs_write_ok(const dtr_cart_t *cart, const char *rel)
{
    char        norm[1024];
    char        code[512];
    char       *slash;
    const char *base;

    if (cart == NULL || !dtr_cart_fs_entry_name(rel, norm, sizeof(norm)) || norm[0] == '\0') {
        return false;
    }
    // Only plain ASCII: a file system may fold other characters onto ASCII ones,
    // and Windows short names ("PACKAG~1.JSO") stand for other files
    for (const char *pos = norm; *pos != '\0'; ++pos) {
        if ((unsigned char)*pos >= 0x80u || *pos == '~') {
            return false;
        }
    }
    for (const char *seg = norm; *seg != '\0';) {
        size_t len = 0;

        while (seg[len] != '\0' && seg[len] != '/') {
            ++len;
        }
        if (prv_reserved_name(seg, len)) {
            return false;
        }
        // Dot names, and names Windows reads as another name
        if (seg[0] == '.' || seg[len - 1] == '.' || seg[len - 1] == ' ') {
            return false;
        }
        seg += len;
        if (*seg != '\0') {
            ++seg;
        }
    }
    if (prv_under(norm, "node_modules") || prv_under(norm, "src")) {
        return false;
    }
    // The cart's own description, and a tool's settings in any folder
    base = SDL_strrchr(norm, '/');
    base = base != NULL ? base + 1 : norm;
    if (SDL_strcasecmp(norm, "cart.json") == 0 || prv_tool_config_name(base)) {
        return false;
    }
    if (dtr_cart_fs_entry_name(cart->code_path, code, sizeof(code)) && code[0] != '\0') {
        slash = SDL_strrchr(code, '/');
        if (slash != NULL) {
            *slash = '\0';
        }
        // A code file at the top protects only itself
        if (slash != NULL ? prv_under(norm, code) : SDL_strcasecmp(norm, code) == 0) {
            return false;
        }
    }
    return true;
}

bool dtr_cart_fs_resolve_for(const dtr_cart_t    *cart,
                             const char          *rel,
                             dtr_cart_fs_access_t access,
                             bool                 is_editor,
                             char                *full,
                             size_t               full_size)
{
    if (cart == NULL || !dtr_cart_fs_resolve(cart->base_path, rel, full, full_size) ||
        !dtr_cart_fs_no_links(cart->base_path, rel)) {
        return false;
    }
    return access != DTR_CART_FS_WRITE || is_editor || dtr_cart_fs_write_ok(cart, rel);
}

static uint32_t prv_temp_suffix_fixed;

void dtr_cart_fs_set_temp_suffix(uint32_t suffix)
{
    prv_temp_suffix_fixed = suffix;
}

static uint32_t prv_temp_suffix(void)
{
    static uint32_t counter;
    uint64_t        state;

    if (prv_temp_suffix_fixed != 0) {
        return prv_temp_suffix_fixed;
    }
    state = SDL_GetPerformanceCounter() ^ (SDL_GetTicksNS() << 7) ^ (uint64_t)(++counter);
    return SDL_rand_bits_r(&state) | 1u;
}

/**
 * \brief           Set SDL's error to what failed, then ": " and why, for the editor to show
 *
 * Call it right after what failed, before the system's own error is replaced.
 */
static void prv_set_save_error(const char *what)
{
    const char *why;

#if defined(_WIN32)
    const DWORD code = GetLastError();

    switch (code) {
        case ERROR_ACCESS_DENIED:
            why = "no permission to write there";
            break;
        case ERROR_SHARING_VIOLATION:
        case ERROR_LOCK_VIOLATION:
            why = "another program has it open";
            break;
        case ERROR_DISK_FULL:
        case ERROR_HANDLE_DISK_FULL:
            why = "the disk is full";
            break;
        case ERROR_WRITE_PROTECT:
            why = "the disk is read-only";
            break;
        case ERROR_PATH_NOT_FOUND:
            why = "its folder is not there";
            break;
        default:
            why = NULL;
            break;
    }
#else
    const int code = errno;

    switch (code) {
        case EACCES:
        case EPERM:
            why = "no permission to write there";
            break;
        case ENOSPC:
        case EDQUOT:
            why = "the disk is full";
            break;
        case EROFS:
            why = "the disk is read-only";
            break;
        case ENOENT:
        case ENOTDIR:
            why = "its folder is not there";
            break;
        default:
            why = NULL;
            break;
    }
#endif
    if (why != NULL) {
        SDL_SetError("%s: %s", what, why);
    } else {
        SDL_SetError("%s: system error %d", what, (int)code);
    }
}

/**
 * \brief           Create a new file, never following a link nor opening an existing file
 * \param[out]      exists: Whether it failed because something is at the path
 * \return          An open handle, as a pointer-sized value, or -1
 */
#if defined(_WIN32)
static HANDLE prv_create_new(const char *path, bool *exists)
{
    wchar_t wide[1024];
    HANDLE  file;

    *exists = false;
    if (MultiByteToWideChar(CP_UTF8, 0, path, -1, wide, (int)(sizeof(wide) / sizeof(wide[0]))) ==
        0) {
        return INVALID_HANDLE_VALUE;
    }
    file = CreateFileW(wide,
                       GENERIC_WRITE,
                       0,
                       NULL,
                       CREATE_NEW,
                       FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT,
                       NULL);
    if (file == INVALID_HANDLE_VALUE) {
        DWORD err = GetLastError();

        *exists = err == ERROR_FILE_EXISTS || err == ERROR_ALREADY_EXISTS;
    }
    return file;
}

static bool prv_write_all(HANDLE file, const void *data, size_t size)
{
    const char *bytes = (const char *)data;

    while (size > 0) {
        DWORD chunk   = size > 0x40000000u ? 0x40000000u : (DWORD)size;
        DWORD written = 0;

        if (!WriteFile(file, bytes, chunk, &written, NULL) || written == 0) {
            prv_set_save_error("Couldn't write the file");
            return false;
        }
        bytes += written;
        size -= written;
    }
    return true;
}
#else
#ifndef O_NOFOLLOW
#define O_NOFOLLOW 0
#endif
#ifndef O_CLOEXEC
#define O_CLOEXEC 0
#endif

static bool prv_write_all(int fd, const void *data, size_t size)
{
    const char *bytes = (const char *)data;

    while (size > 0) {
        ssize_t written = write(fd, bytes, size);

        if (written < 0 && errno == EINTR) {
            continue;
        }
        if (written <= 0) {
            prv_set_save_error("Couldn't write the file");
            return false;
        }
        bytes += written;
        size -= (size_t)written;
    }
    return true;
}
#endif

bool dtr_cart_fs_save_atomic(const char *path, const void *data, size_t size)
{
    char *temp = NULL;
    bool  ok   = false;
#if defined(_WIN32)
    HANDLE file = INVALID_HANDLE_VALUE;
#else
    int         fd = -1;
    struct stat old;
#endif

    if (path == NULL) {
        return false;
    }
    // A fresh name each time, made with "must not exist": a file or link put there
    // beforehand is never opened
    for (int32_t attempt = 0; attempt < 16; ++attempt) {
        bool exists;

        SDL_free(temp);
        temp = NULL;
        if (SDL_asprintf(&temp, "%s.tmp-%08x", path, (unsigned)prv_temp_suffix()) < 0) {
            return false;
        }
#if defined(_WIN32)
        file = prv_create_new(temp, &exists);
        if (file != INVALID_HANDLE_VALUE) {
            break;
        }
#else
        fd     = open(temp, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0666);
        exists = fd < 0 && errno == EEXIST;
        if (fd >= 0) {
            break;
        }
#endif
        if (!exists) {
            prv_set_save_error("Couldn't create the temporary file");
            SDL_free(temp);
            return false;
        }
    }
#if defined(_WIN32)
    if (file == INVALID_HANDLE_VALUE) {
        SDL_SetError("Couldn't create a temporary file for %s", path);
        SDL_free(temp);
        return false;
    }
    ok = prv_write_all(file, data, size);
    // A network drive may only say now that the disk is full
    if (!CloseHandle(file) && ok) {
        prv_set_save_error("Couldn't write the file");
        ok = false;
    }
#else
    if (fd < 0) {
        SDL_SetError("Couldn't create a temporary file for %s", path);
        SDL_free(temp);
        return false;
    }
    // The file replaced keeps its permissions (links, ACLs and extended
    // attributes on it are replaced, not kept)
    if (lstat(path, &old) == 0 && S_ISREG(old.st_mode)) {
        (void)fchmod(fd, old.st_mode & 0777);
    }
    ok = prv_write_all(fd, data, size);
    // A network drive may only say now that the disk is full
    if (close(fd) != 0 && ok) {
        prv_set_save_error("Couldn't write the file");
        ok = false;
    }
#endif
    ok = ok && SDL_RenamePath(temp, path);
    if (!ok) {
        // Only the file made here
        SDL_RemovePath(temp);
    }
    SDL_free(temp);
    return ok;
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
    if (!dtr_cart_fs_no_links(base, rel)) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Rejected path: %s (a link)", rel);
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

/**
 * \brief           Whether a name ends in an extension, ignoring case, with something before it
 */
static bool prv_has_ext(const char *name, const char *ext)
{
    size_t len     = SDL_strlen(name);
    size_t ext_len = SDL_strlen(ext);

    return len > ext_len && SDL_strcasecmp(name + len - ext_len, ext) == 0;
}

bool dtr_cart_fs_is_cart_file(const char *path)
{
    return path != NULL && (prv_has_ext(path, ".dithr") || prv_has_ext(path, ".png"));
}

// Whether a character separates the folders of a path, on any system
static bool prv_is_sep(char chr)
{
    return chr == '/' || chr == '\\';
}

bool dtr_cart_fs_file_url(const char *path, char *out, size_t out_size)
{
    static const char hex[] = "0123456789ABCDEF";
    const char       *start;
    size_t            len;

    if (path == NULL || out == NULL || out_size == 0) {
        return false;
    }
    // A share's path (\\server\share) is file://server/share; a drive's, file:///C:/
    if (prv_is_sep(path[0]) && prv_is_sep(path[1])) {
        start = "file:";
    } else {
        start = prv_is_sep(path[0]) ? "file://" : "file:///";
    }
    len = SDL_strlcpy(out, start, out_size);
    for (const char *at = path; *at != '\0' && len < out_size; ++at) {
        unsigned char byte = (unsigned char)*at;

        if (byte == '\\') {
            byte = '/';
        }
        if (SDL_isalnum(byte) || SDL_strchr("-._~/:", byte) != NULL) {
            if (len + 1 >= out_size) {
                len = out_size;
                break;
            }
            out[len++] = (char)byte;
        } else {
            if (len + 3 >= out_size) {
                len = out_size;
                break;
            }
            out[len++] = '%';
            out[len++] = hex[byte >> 4];
            out[len++] = hex[byte & 15];
        }
    }
    if (len >= out_size) {
        // Nothing half written
        out[0] = '\0';
        return false;
    }
    out[len] = '\0';
    return true;
}

bool dtr_cart_fs_folder_link(const char *path, char *out, size_t out_size)
{
    char full[1024];

    if (out == NULL || out_size == 0) {
        return false;
    }
    out[0] = '\0';
    if (!dtr_cart_fs_absolute(path, full, sizeof(full))) {
        return false;
    }
#if defined(_WIN32)
    // ShellExecute opens a folder's path; it would read a link's %XX in the code page
    if (SDL_strlcpy(out, full, out_size) >= out_size) {
        out[0] = '\0';
        return false;
    }
    for (char *at = out; *at != '\0'; ++at) {
        if (*at == '/') {
            *at = '\\';
        }
    }
    return true;
#else
    return dtr_cart_fs_file_url(full, out, out_size);
#endif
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
    SDL_PathInfo      info;
    char             *path;

    (void)dirname;
    if (!prv_has_ext(fname, ".dithr")) {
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
