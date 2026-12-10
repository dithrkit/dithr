/**
 * \file            test_save_dir.h
 * \brief           Keep the saves a test's carts write out of the user's own folder
 */

#ifndef DTR_TEST_SAVE_DIR_H
#define DTR_TEST_SAVE_DIR_H

#include <SDL3/SDL.h>

/**
 * Call first in main: carts made by the suite save under "dithr_test_saves" in the
 * working folder, unless DITHR_SAVE_DIR already names another (CTest sets it).
 */
static inline void dtr_test_use_save_dir(void)
{
    (void)SDL_setenv_unsafe("DITHR_SAVE_DIR", "dithr_test_saves", 0);
}

#endif // DTR_TEST_SAVE_DIR_H
