/**
 * \file            dev_watch.c
 * \brief           Files changed on disk in the project the editor edits
 */

#include "dev_watch.h"

#include "cart_fs.h"

#if DEV_BUILD

/** A listing of the project folder in progress */
typedef struct prv_scan {
    const dtr_dev_watch_t *watch;
    dtr_dev_watch_file_t  *files;
    int32_t                count;
    int32_t                cap;
    bool                   full;
    int32_t                depth;
    char                   rel[DTR_DEV_WATCH_PATH_LEN]; // the folder being listed, ending in '/'
} prv_scan_t;

static void prv_free_files(dtr_dev_watch_file_t *files, int32_t count)
{
    for (int32_t idx = 0; idx < count; ++idx) {
        DTR_FREE(files[idx].path);
    }
    DTR_FREE(files);
}

static int SDLCALL prv_cmp_file(const void *lhs, const void *rhs)
{
    return SDL_strcmp(((const dtr_dev_watch_file_t *)lhs)->path,
                      ((const dtr_dev_watch_file_t *)rhs)->path);
}

/** True for a name the editor and other tools use for temporary files */
static bool prv_is_temp(const char *name)
{
    static const char *const TEMP_EXTS[] = {".tmp", ".swp", ".bak", ".crswap"};
    const char              *ext;
    size_t                   len;

    len = SDL_strlen(name);
    if (len > 0 && name[len - 1] == '~') {
        return true;
    }
    ext = SDL_strrchr(name, '.');
    if (ext == NULL) {
        return false;
    }
    for (size_t idx = 0; idx < SDL_arraysize(TEMP_EXTS); ++idx) {
        if (SDL_strcasecmp(ext, TEMP_EXTS[idx]) == 0) {
            return true;
        }
    }
    return false;
}

/** True for a folder that is not watched */
static bool prv_skip_dir(const char *name, int32_t depth)
{
    if (SDL_strcmp(name, "node_modules") == 0) {
        return true;
    }
    return depth == 0 && SDL_strcmp(name, "dist") == 0;
}

static bool prv_add_file(prv_scan_t *scan, const char *path, const SDL_PathInfo *info)
{
    dtr_dev_watch_file_t *file;

    if (scan->count >= DTR_DEV_WATCH_MAX_FILES) {
        scan->full = true;
        return false;
    }
    if (scan->count == scan->cap) {
        int32_t               cap;
        dtr_dev_watch_file_t *grown;

        cap   = scan->cap > 0 ? scan->cap * 2 : 64;
        grown = DTR_REALLOC(scan->files, (size_t)cap * sizeof(*grown));
        if (grown == NULL) {
            return false;
        }
        scan->files = grown;
        scan->cap   = cap;
    }
    file       = &scan->files[scan->count];
    file->path = SDL_strdup(path);
    if (file->path == NULL) {
        return false;
    }
    file->mtime = (int64_t)info->modify_time;
    file->size  = (int64_t)info->size;
    ++scan->count;
    return true;
}

static SDL_EnumerationResult SDLCALL prv_scan_cb(void       *userdata,
                                                 const char *dirname,
                                                 const char *fname)
{
    prv_scan_t  *scan;
    char         full[1024 + DTR_DEV_WATCH_PATH_LEN];
    char         rel[DTR_DEV_WATCH_PATH_LEN];
    SDL_PathInfo info;
    int          len;

    (void)dirname;
    scan = (prv_scan_t *)userdata;
    if (fname[0] == '.' || prv_is_temp(fname)) {
        return SDL_ENUM_CONTINUE;
    }
    len = SDL_snprintf(rel, sizeof(rel), "%s%s", scan->rel, fname);
    if (len < 0 || (size_t)len >= sizeof(rel)) {
        return SDL_ENUM_CONTINUE;
    }
    (void)SDL_snprintf(full, sizeof(full), "%s%s", scan->watch->root, rel);
    if (!SDL_GetPathInfo(full, &info)) {
        return SDL_ENUM_CONTINUE;
    }

    if (info.type == SDL_PATHTYPE_DIRECTORY) {
        size_t rel_len;

        // Not through a link: a linked folder can lead out of the project, or loop
        if (prv_skip_dir(fname, scan->depth) || scan->depth >= DTR_DEV_WATCH_MAX_DEPTH ||
            (size_t)len + 1 >= sizeof(scan->rel) || dtr_cart_fs_is_link(full)) {
            return SDL_ENUM_CONTINUE;
        }
        rel_len = SDL_strlen(scan->rel);
        (void)SDL_snprintf(scan->rel, sizeof(scan->rel), "%s/", rel);
        (void)SDL_strlcat(full, "/", sizeof(full));
        ++scan->depth;
        (void)SDL_EnumerateDirectory(full, prv_scan_cb, scan);
        --scan->depth;
        scan->rel[rel_len] = '\0';
        return SDL_ENUM_CONTINUE;
    }
    if (info.type != SDL_PATHTYPE_FILE) {
        return SDL_ENUM_CONTINUE;
    }
    return prv_add_file(scan, rel, &info) ? SDL_ENUM_CONTINUE : SDL_ENUM_SUCCESS;
}

/** List the project's files into \p scan, sorted by path */
static void prv_scan(const dtr_dev_watch_t *watch, prv_scan_t *scan)
{
    SDL_zerop(scan);
    scan->watch = watch;
    (void)SDL_EnumerateDirectory(watch->root, prv_scan_cb, scan);
    if (scan->count > 1) {
        SDL_qsort(scan->files, (size_t)scan->count, sizeof(*scan->files), prv_cmp_file);
    }
}

bool dtr_dev_watch_init(dtr_dev_watch_t *watch, const char *root)
{
    prv_scan_t scan;
    size_t     len;

    SDL_zerop(watch);
    if (root == NULL || root[0] == '\0') {
        root = ".";
    }
    len = SDL_strlcpy(watch->root, root, sizeof(watch->root) - 1);
    if (len >= sizeof(watch->root) - 1) {
        return false;
    }
    for (char *pos = watch->root; *pos != '\0'; ++pos) {
        if (*pos == '\\') {
            *pos = '/';
        }
    }
    if (watch->root[len - 1] != '/') {
        watch->root[len]     = '/';
        watch->root[len + 1] = '\0';
    }

    prv_scan(watch, &scan);
    watch->files = scan.files;
    watch->count = scan.count;
    watch->full  = scan.full;
    return true;
}

static bool prv_same(const dtr_dev_watch_file_t *lhs, const dtr_dev_watch_file_t *rhs)
{
    return lhs->mtime == rhs->mtime && lhs->size == rhs->size;
}

int32_t dtr_dev_watch_poll(dtr_dev_watch_t *watch, dtr_dev_watch_fn fn, void *userdata)
{
    prv_scan_t scan;
    int32_t    old_idx;
    int32_t    new_idx;
    int32_t    changed;

    prv_scan(watch, &scan);

    // Both lists are sorted: walk them together
    old_idx = 0;
    new_idx = 0;
    changed = 0;
    while (old_idx < watch->count || new_idx < scan.count) {
        const char *path;
        int         cmp;

        if (old_idx >= watch->count) {
            cmp = 1;
        } else if (new_idx >= scan.count) {
            cmp = -1;
        } else {
            cmp = SDL_strcmp(watch->files[old_idx].path, scan.files[new_idx].path);
        }

        if (cmp < 0) {
            path = watch->files[old_idx++].path; // removed
        } else if (cmp > 0) {
            path = scan.files[new_idx++].path; // added
        } else {
            bool same;

            same = prv_same(&watch->files[old_idx], &scan.files[new_idx]);
            path = scan.files[new_idx].path;
            ++old_idx;
            ++new_idx;
            if (same) {
                continue;
            }
        }
        ++changed;
        if (fn != NULL) {
            fn(userdata, path);
        }
    }

    prv_free_files(watch->files, watch->count);
    watch->files = scan.files;
    watch->count = scan.count;
    watch->full  = scan.full;
    return changed;
}

/** \p path with '/' between names and no empty or "." names; false if too long */
static bool prv_normalise(const char *path, char *out, size_t out_size)
{
    size_t len;

    len = 0;
    while (*path != '\0') {
        const char *end;
        size_t      part;

        while (*path == '/' || *path == '\\') {
            ++path;
        }
        end = path;
        while (*end != '\0' && *end != '/' && *end != '\\') {
            ++end;
        }
        part = (size_t)(end - path);
        if (part > 0 && !(part == 1 && path[0] == '.')) {
            if (len + part + 2 > out_size) {
                return false;
            }
            if (len > 0) {
                out[len++] = '/';
            }
            SDL_memcpy(out + len, path, part);
            len += part;
        }
        path = end;
    }
    out[len] = '\0';
    return len > 0;
}

/** True if a poll lists \p rel, a normalised path: no name it skips on the way */
static bool prv_is_watched(const char *rel)
{
    char    name[DTR_DEV_WATCH_PATH_LEN];
    int32_t depth;

    depth = 0;
    while (*rel != '\0') {
        const char *end;
        size_t      len;

        end = SDL_strchr(rel, '/');
        len = end != NULL ? (size_t)(end - rel) : SDL_strlen(rel);
        SDL_memcpy(name, rel, len);
        name[len] = '\0';
        if (name[0] == '.' || prv_is_temp(name)) {
            return false;
        }
        if (end == NULL) {
            return true;
        }
        if (prv_skip_dir(name, depth) || depth >= DTR_DEV_WATCH_MAX_DEPTH) {
            return false;
        }
        ++depth;
        rel = end + 1;
    }
    return false;
}

/** The index of \p path in the sorted list, or where it would go as ~index */
static int32_t prv_find(const dtr_dev_watch_t *watch, const char *path)
{
    int32_t low;
    int32_t high;

    low  = 0;
    high = watch->count - 1;
    while (low <= high) {
        int32_t mid;
        int     cmp;

        mid = low + ((high - low) / 2);
        cmp = SDL_strcmp(watch->files[mid].path, path);
        if (cmp == 0) {
            return mid;
        }
        if (cmp < 0) {
            low = mid + 1;
        } else {
            high = mid - 1;
        }
    }
    return ~low;
}

void dtr_dev_watch_wrote(dtr_dev_watch_t *watch, const char *path)
{
    char         rel[DTR_DEV_WATCH_PATH_LEN];
    char         full[1024 + DTR_DEV_WATCH_PATH_LEN];
    SDL_PathInfo info;
    int32_t      idx;
    bool         exists;

    if (watch == NULL || path == NULL || !prv_normalise(path, rel, sizeof(rel)) ||
        !prv_is_watched(rel)) {
        return;
    }
    (void)SDL_snprintf(full, sizeof(full), "%s%s", watch->root, rel);
    exists = SDL_GetPathInfo(full, &info) && info.type == SDL_PATHTYPE_FILE;
    idx    = prv_find(watch, rel);

    if (idx >= 0) {
        if (exists) {
            watch->files[idx].mtime = (int64_t)info.modify_time;
            watch->files[idx].size  = (int64_t)info.size;
        } else {
            DTR_FREE(watch->files[idx].path);
            SDL_memmove(&watch->files[idx],
                        &watch->files[idx + 1],
                        (size_t)(watch->count - idx - 1) * sizeof(*watch->files));
            --watch->count;
        }
        return;
    }
    if (!exists || watch->count >= DTR_DEV_WATCH_MAX_FILES) {
        return;
    }

    // A new file: insert it in order
    {
        dtr_dev_watch_file_t *grown;
        char                 *copy;

        idx   = ~idx;
        copy  = SDL_strdup(rel);
        grown = DTR_REALLOC(watch->files, (size_t)(watch->count + 1) * sizeof(*grown));
        if (copy == NULL || grown == NULL) {
            SDL_free(copy);
            if (grown != NULL) {
                watch->files = grown;
            }
            return;
        }
        watch->files = grown;
        SDL_memmove(&watch->files[idx + 1],
                    &watch->files[idx],
                    (size_t)(watch->count - idx) * sizeof(*watch->files));
        watch->files[idx].path  = copy;
        watch->files[idx].mtime = (int64_t)info.modify_time;
        watch->files[idx].size  = (int64_t)info.size;
        ++watch->count;
    }
}

void dtr_dev_watch_moved(dtr_dev_watch_t *watch, const char *from, const char *dest)
{
    char    was[DTR_DEV_WATCH_PATH_LEN];
    char    now[DTR_DEV_WATCH_PATH_LEN];
    size_t  was_len;
    int32_t kept;

    if (watch == NULL || from == NULL || dest == NULL || !prv_normalise(from, was, sizeof(was)) ||
        !prv_normalise(dest, now, sizeof(now))) {
        return;
    }
    was_len = SDL_strlen(was);
    kept    = 0;
    for (int32_t idx = 0; idx < watch->count; ++idx) {
        dtr_dev_watch_file_t file;
        char                 path[DTR_DEV_WATCH_PATH_LEN];

        // A move keeps a file's time and size: only its path is another
        file = watch->files[idx];
        if (SDL_strncmp(file.path, was, was_len) == 0 && file.path[was_len] == '/') {
            char *copy;
            int   len;

            len  = SDL_snprintf(path, sizeof(path), "%s%s", now, file.path + was_len);
            copy = NULL;
            if (len > 0 && (size_t)len < sizeof(path) && prv_is_watched(path)) {
                copy = SDL_strdup(path);
            }
            DTR_FREE(file.path);
            if (copy == NULL) {
                continue; // somewhere that is not watched
            }
            file.path = copy;
        }
        watch->files[kept++] = file;
    }
    watch->count = kept;
    if (kept > 1) {
        SDL_qsort(watch->files, (size_t)kept, sizeof(*watch->files), prv_cmp_file);
    }
}

void dtr_dev_watch_free(dtr_dev_watch_t *watch)
{
    if (watch == NULL) {
        return;
    }
    prv_free_files(watch->files, watch->count);
    watch->files = NULL;
    watch->count = 0;
}

#endif // DEV_BUILD
