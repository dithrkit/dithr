/**
 * \file            test_dev_watch.c
 * \brief           Unit tests for the project watcher: files changed on disk
 */

#include "dev_watch.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <stdio.h>
#ifndef _WIN32
#include <unistd.h>
#endif

#if DEV_BUILD

#define ROOT "dev_watch_project"

/** Paths a poll reported, joined by '|' */
static char s_changed[2048];

static void prv_collect(void *userdata, const char *path)
{
    (void)userdata;
    if (s_changed[0] != '\0') {
        SDL_strlcat(s_changed, "|", sizeof(s_changed));
    }
    SDL_strlcat(s_changed, path, sizeof(s_changed));
}

/** Poll and return the changed paths, joined by '|' */
static const char *prv_poll(dtr_dev_watch_t *watch)
{
    s_changed[0] = '\0';
    (void)dtr_dev_watch_poll(watch, prv_collect, NULL);
    return s_changed;
}

/** Write a file under the project folder, making its folders */
static void prv_write(const char *rel, const char *text)
{
    char  path[1024];
    char *slash;

    SDL_snprintf(path, sizeof(path), "%s/%s", ROOT, rel);
    slash  = SDL_strrchr(path, '/');
    *slash = '\0';
    (void)SDL_CreateDirectory(path);
    *slash = '/';
    DTR_ASSERT(SDL_SaveFile(path, text, SDL_strlen(text)));
}

static void prv_remove(const char *rel)
{
    char path[1024];

    SDL_snprintf(path, sizeof(path), "%s/%s", ROOT, rel);
    DTR_ASSERT(SDL_RemovePath(path));
}

static SDL_EnumerationResult SDLCALL prv_remove_cb(void       *userdata,
                                                   const char *dirname,
                                                   const char *fname)
{
    char         path[1024];
    SDL_PathInfo info;

    (void)userdata;
    SDL_snprintf(path, sizeof(path), "%s%s", dirname, fname);
    if (SDL_GetPathInfo(path, &info) && info.type == SDL_PATHTYPE_DIRECTORY) {
        SDL_strlcat(path, "/", sizeof(path));
        (void)SDL_EnumerateDirectory(path, prv_remove_cb, NULL);
    }
    (void)SDL_RemovePath(path);
    return SDL_ENUM_CONTINUE;
}

/** A fresh project folder holding watched files and files the watcher skips */
static void prv_make_project(void)
{
    (void)SDL_EnumerateDirectory(ROOT "/", prv_remove_cb, NULL);
    (void)SDL_RemovePath(ROOT);
    DTR_ASSERT(SDL_CreateDirectory(ROOT));
    prv_write("cart.json", "{}");
    prv_write("sprites.hex", "00");
    prv_write("src/main.ts", "let a = 1;");
    prv_write("src/dist/keep.txt", "only the top dist/ is skipped");
    prv_write("dist/main.js", "built");
    prv_write("node_modules/pkg/index.js", "x");
    prv_write("src/node_modules/pkg/index.js", "x");
    prv_write(".git/HEAD", "ref");
    prv_write(".dithr/editor.json", "{}");
    prv_write(".env", "x");
    prv_write("src/main.ts~", "backup");
    prv_write("src/.main.ts.swp", "swap");
    prv_write("notes.tmp", "temp");
}

static void test_watch_lists_project_files(void)
{
    dtr_dev_watch_t watch;

    prv_make_project();
    DTR_ASSERT(dtr_dev_watch_init(&watch, ROOT));
    DTR_ASSERT_EQ_STR(watch.root, ROOT "/");
    DTR_ASSERT_EQ_INT(watch.count, 4);
    DTR_ASSERT_EQ_STR(watch.files[0].path, "cart.json");
    DTR_ASSERT_EQ_STR(watch.files[1].path, "sprites.hex");
    DTR_ASSERT_EQ_STR(watch.files[2].path, "src/dist/keep.txt");
    DTR_ASSERT_EQ_STR(watch.files[3].path, "src/main.ts");
    DTR_ASSERT(!watch.full);

    // Nothing changed: nothing to report
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");
    dtr_dev_watch_free(&watch);
    DTR_PASS();
}

static void test_watch_stays_off_linked_folders(void)
{
#ifndef _WIN32
    dtr_dev_watch_t watch;
    int32_t         count;
    bool            made;
    bool            started;
    char            changed[64];

    // Folders linked back into the project (two, so following them never ends) and out of it
    prv_make_project();
    DTR_ASSERT(SDL_CreateDirectory("dev_watch_outside"));
    DTR_ASSERT(SDL_SaveFile("dev_watch_outside/far.hex", "00", 2));
    made = symlink(".", ROOT "/loop_a") == 0 && symlink(".", ROOT "/loop_b") == 0 &&
           symlink("../dev_watch_outside", ROOT "/outside") == 0;

    started    = made && dtr_dev_watch_init(&watch, ROOT);
    count      = started ? watch.count : -1;
    changed[0] = '\0';
    if (started) {
        SDL_Delay(20);
        (void)SDL_SaveFile("dev_watch_outside/far.hex", "0102", 4);
        SDL_strlcpy(changed, prv_poll(&watch), sizeof(changed));
        dtr_dev_watch_free(&watch);
    }

    // The links go before anything can fail: the clean-up would follow them too
    (void)unlink(ROOT "/loop_a");
    (void)unlink(ROOT "/loop_b");
    (void)unlink(ROOT "/outside");
    (void)SDL_RemovePath("dev_watch_outside/far.hex");
    (void)SDL_RemovePath("dev_watch_outside");

    DTR_ASSERT(made);
    DTR_ASSERT(started);
    DTR_ASSERT_EQ_INT(count, 4);
    DTR_ASSERT_EQ_STR(changed, "");
#endif
    DTR_PASS();
}

static void test_watch_reports_changes(void)
{
    dtr_dev_watch_t watch;

    prv_make_project();
    DTR_ASSERT(dtr_dev_watch_init(&watch, ROOT "/"));

    // Changed, added and removed, in path order; each change once
    prv_write("sprites.hex", "0000");
    prv_write("map.json", "{}");
    prv_remove("cart.json");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "cart.json|map.json|sprites.hex");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");

    // A new folder's files are seen
    prv_write("src/levels/one.json", "[]");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "src/levels/one.json");

    // What the watcher skips is never reported
    prv_write("dist/main.js", "built again");
    prv_write("node_modules/pkg/index.js", "xx");
    prv_write(".dithr/editor.json", "{\"tab\":2}");
    prv_write("src/main.ts~", "another backup");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");

    // A poll without a callback still counts and takes in the changes
    prv_write("src/main.ts", "let a = 2; // longer");
    DTR_ASSERT_EQ_INT(dtr_dev_watch_poll(&watch, NULL, NULL), 1);
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");

    dtr_dev_watch_free(&watch);
    DTR_PASS();
}

static void test_watch_skips_own_writes(void)
{
    dtr_dev_watch_t watch;

    prv_make_project();
    DTR_ASSERT(dtr_dev_watch_init(&watch, ROOT));

    // Files recorded as written are not reported: changed, new and deleted
    prv_write("sprites.hex", "000000");
    dtr_dev_watch_wrote(&watch, "sprites.hex");
    prv_write("sfx.json", "[]");
    dtr_dev_watch_wrote(&watch, "./sfx.json");
    prv_remove("cart.json");
    dtr_dev_watch_wrote(&watch, "cart.json");
    prv_write("src/main.ts", "let b = 3; // edited");
    dtr_dev_watch_wrote(&watch, "src//./main.ts");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");
    DTR_ASSERT_EQ_INT(watch.count, 4);

    // A later change by someone else is reported
    prv_write("sfx.json", "[1, 2]");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "sfx.json");

    // Recording a skipped or missing file does nothing
    prv_write(".dithr/editor.json", "{\"tab\":3}");
    dtr_dev_watch_wrote(&watch, ".dithr/editor.json");
    dtr_dev_watch_wrote(&watch, "dist/main.js");
    dtr_dev_watch_wrote(&watch, "missing.txt");
    dtr_dev_watch_wrote(&watch, "");
    dtr_dev_watch_wrote(&watch, NULL);
    DTR_ASSERT_EQ_INT(watch.count, 4);
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");

    // A folder moved: its files are known where they are now, and forgotten where none is watched
    prv_write("src/deep/a.ts", "let a;");
    prv_write("srcs.txt", "not in it");
    (void)prv_poll(&watch);
    DTR_ASSERT(SDL_RenamePath(ROOT "/src", ROOT "/code"));
    dtr_dev_watch_moved(&watch, "src", "./code/");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");
    prv_write("code/deep/a.ts", "let a = 12;");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "code/deep/a.ts");
    DTR_ASSERT(SDL_RenamePath(ROOT "/code", ROOT "/.code"));
    dtr_dev_watch_moved(&watch, "code", ".code");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");
    DTR_ASSERT(SDL_RenamePath(ROOT "/.code", ROOT "/src"));
    dtr_dev_watch_moved(&watch, "missing", "there");
    dtr_dev_watch_moved(&watch, NULL, "there");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "src/deep/a.ts|src/dist/keep.txt|src/main.ts");
    prv_remove("src/deep/a.ts");
    prv_remove("srcs.txt");
    DTR_ASSERT(SDL_RemovePath(ROOT "/src/deep"));
    (void)prv_poll(&watch);

    // Only a change made before the record was taken in is missed
    prv_write("map.json", "{\"w\": 1}");
    prv_write("sprites.hex", "00000000");
    dtr_dev_watch_wrote(&watch, "sprites.hex");
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "map.json");

    dtr_dev_watch_free(&watch);
    dtr_dev_watch_free(NULL);
    DTR_PASS();
}

static void test_watch_missing_folder(void)
{
    dtr_dev_watch_t watch;

    DTR_ASSERT(dtr_dev_watch_init(&watch, "dev_watch_no_such_folder"));
    DTR_ASSERT_EQ_INT(watch.count, 0);
    DTR_ASSERT_EQ_STR(prv_poll(&watch), "");
    dtr_dev_watch_free(&watch);
    DTR_PASS();
}

#endif // DEV_BUILD

int main(void)
{
    DTR_TEST_BEGIN("dev_watch");

#if DEV_BUILD
    DTR_RUN_TEST(test_watch_lists_project_files);
    DTR_RUN_TEST(test_watch_stays_off_linked_folders);
    DTR_RUN_TEST(test_watch_reports_changes);
    DTR_RUN_TEST(test_watch_skips_own_writes);
    DTR_RUN_TEST(test_watch_missing_folder);

    (void)SDL_EnumerateDirectory(ROOT "/", prv_remove_cb, NULL);
    (void)SDL_RemovePath(ROOT);
#else
    fprintf(stderr, "  SKIP the project watcher is in the dev runtime only\n");
#endif

    DTR_TEST_END();
}
