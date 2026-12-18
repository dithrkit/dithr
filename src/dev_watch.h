/**
 * \file            dev_watch.h
 * \brief           Files changed on disk in the project the editor edits
 *
 * The dev runtime's host polls the project folder and tells the editor which
 * files changed, so the editor can reload them or ask about its unsaved
 * edits. A poll lists the folder's files with their modification time and
 * size and compares the list with the last one: a file added, removed or
 * with a new time or size has changed.
 *
 * dist/ (rebuilt code), node_modules/, .dithr/, .git/ and every other name
 * starting with a dot, and editor temporary files (~, .tmp, .swp, .bak,
 * .crswap) are not watched. The files the editor writes itself are recorded
 * as they are written (dtr_dev_watch_wrote), so they are not reported.
 *
 * Only the dev runtime has any of this.
 */

#ifndef DTR_DEV_WATCH_H
#define DTR_DEV_WATCH_H

#include "console.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

#if DEV_BUILD

/** \brief          Most files watched; files past it are not seen */
#define DTR_DEV_WATCH_MAX_FILES 8192

/** \brief          Deepest folder watched, counting the project folder as 0 */
#define DTR_DEV_WATCH_MAX_DEPTH 16

/** \brief          Longest path kept, relative to the project folder, with its terminator */
#define DTR_DEV_WATCH_PATH_LEN 512

/**
 * \brief           A watched file
 */
typedef struct dtr_dev_watch_file {
    char   *path; /**< Relative to the project folder, with '/' between names */
    int64_t mtime;
    int64_t size;
} dtr_dev_watch_file_t;

/**
 * \brief           The files of a project folder, as last seen
 */
typedef struct dtr_dev_watch {
    char                  root[1024]; /**< The project folder, ending in '/' */
    dtr_dev_watch_file_t *files;      /**< Sorted by path */
    int32_t               count;
    bool                  full; /**< More than DTR_DEV_WATCH_MAX_FILES files were found */
} dtr_dev_watch_t;

/**
 * \brief           Called for each changed file, with its path relative to the project
 */
typedef void (*dtr_dev_watch_fn)(void *userdata, const char *path);

/**
 * \brief           Start watching a project folder: list its files as they are now
 * \param[out]      watch: Watch to set up; free with dtr_dev_watch_free
 * \param[in]       root: The project folder; "" for the working folder
 * \return          true on success
 */
bool dtr_dev_watch_init(dtr_dev_watch_t *watch, const char *root);

/**
 * \brief           List the folder again and report the files changed since the last time
 * \param[in]       fn: Called once per changed file, in path order; may be NULL
 * \return          The number of files changed
 */
int32_t dtr_dev_watch_poll(dtr_dev_watch_t *watch, dtr_dev_watch_fn fn, void *userdata);

/**
 * \brief           Record a file the editor wrote or deleted, so the next poll does not report it
 * \param[in]       path: Relative to the project folder
 */
void dtr_dev_watch_wrote(dtr_dev_watch_t *watch, const char *path);

/**
 * \brief           Record a folder the editor moved, so the next poll does not report its files
 * \param[in]       from: Where it was, relative to the project folder
 * \param[in]       dest: Where it is now
 */
void dtr_dev_watch_moved(dtr_dev_watch_t *watch, const char *from, const char *dest);

/**
 * \brief           Free the list of files
 */
void dtr_dev_watch_free(dtr_dev_watch_t *watch);

#endif // DEV_BUILD

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_DEV_WATCH_H
