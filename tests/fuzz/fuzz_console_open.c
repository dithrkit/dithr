/**
 * \file            fuzz_console_open.c
 * \brief           Fuzz harness for opening a whole cart file
 *
 * Writes the input to a file and opens it as a cart: the archive reader,
 * cart.json, and every asset the cart lists (images, maps, palettes, sounds).
 * Nothing in it runs.
 */

#include "console.h"

#include <SDL3/SDL.h>
#include <stddef.h>
#include <stdint.h>
#include <unistd.h>

static bool s_ready;
static char s_path[512];
static char s_saves[512];

int LLVMFuzzerInitialize(int *argc, char ***argv)
{
    const char *tmp;

    (void)argc;
    (void)argv;
    SDL_setenv_unsafe("SDL_VIDEODRIVER", "dummy", 1);
    SDL_setenv_unsafe("SDL_AUDIODRIVER", "dummy", 1);
    SDL_SetLogPriorities(SDL_LOG_PRIORITY_CRITICAL);
    s_ready = SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO);
    // In the temporary folder, named by process, so parallel fuzzers don't share a file
    tmp = SDL_getenv("TMPDIR");
    SDL_snprintf(s_path,
                 sizeof(s_path),
                 "%s/fuzz_console_open_%d.dithr",
                 (tmp != NULL && tmp[0] != '\0') ? tmp : "/tmp",
                 (int)getpid());
    // Saves of the carts opened stay out of the user's own folder
    SDL_snprintf(s_saves,
                 sizeof(s_saves),
                 "%s/fuzz_console_open_saves",
                 (tmp != NULL && tmp[0] != '\0') ? tmp : "/tmp");
    SDL_setenv_unsafe("DITHR_SAVE_DIR", s_saves, 1);
    return 0;
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_console_t *con;

    if (!s_ready || size > 262144 || !SDL_SaveFile(s_path, data, size)) {
        return 0;
    }
    con = dtr_console_open(s_path, NULL);
    if (con != NULL) {
        dtr_console_destroy(con);
    }
    (void)SDL_RemovePath(s_path);
    return 0;
}
