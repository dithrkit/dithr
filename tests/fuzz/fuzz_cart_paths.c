/**
 * \file            fuzz_cart_paths.c
 * \brief           Fuzz harness for the paths a cart gives
 *
 * The input is split at its first zero byte into a folder and a path. A path
 * that is accepted must have none of what the check refuses, and one that
 * resolves must stay inside the folder.
 */

#include "cart_fs.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    char  *text;
    char  *rel;
    char   full[1024];
    size_t base_len;

    if (size > 2048) {
        return 0;
    }
    text = (char *)malloc(size + 2);
    if (text == NULL) {
        return 0;
    }
    if (size > 0) {
        memcpy(text, data, size);
    }
    text[size]     = '\0';
    text[size + 1] = '\0';
    base_len       = strlen(text);
    rel            = text + base_len + 1;
    if (base_len >= size) {
        rel = text + size;
    }

    if (dtr_cart_fs_path_ok(rel)) {
        if (rel[0] == '\0' || rel[0] == '/' || rel[0] == '\\' || strstr(rel, "..") != NULL ||
            strchr(rel, ':') != NULL) {
            abort();
        }
    }
    if (dtr_cart_fs_resolve(text, rel, full, sizeof(full))) {
        if (strlen(full) >= sizeof(full) || strstr(full + base_len, "..") != NULL) {
            abort();
        }
    }
    free(text);
    return 0;
}
