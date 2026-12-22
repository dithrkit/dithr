/**
 * \file            test_cart_fs.c
 * \brief           Unit tests for reading a cart's files: the path check,
 *                  joining paths, the size limit and the code folder
 */

#include "cart.h"
#include "cart_fs.h"
#include "cart_import.h"
#include "test_harness.h"

#include <SDL3/SDL.h>

#if !defined(_WIN32)
#include <sys/stat.h>
#include <unistd.h>
#endif

#define TEST_DIR  "test_cart_fs_dir"
#define TEST_CODE "test_cart_fs_code"

// ------------------------------------------------------------------
// The path check (pure)
// ------------------------------------------------------------------

static void test_path_ok(void)
{
    DTR_ASSERT(dtr_cart_fs_path_ok("main.js"));
    DTR_ASSERT(dtr_cart_fs_path_ok("src/lib/util.js"));
    DTR_ASSERT(dtr_cart_fs_path_ok("assets\\sheet.png"));
    DTR_ASSERT(dtr_cart_fs_path_ok(".dithr/editor.json"));
    DTR_ASSERT(dtr_cart_fs_path_ok("./map.json"));

    DTR_ASSERT(!dtr_cart_fs_path_ok(NULL));
    DTR_ASSERT(!dtr_cart_fs_path_ok(""));
    DTR_ASSERT(!dtr_cart_fs_path_ok("/etc/passwd"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("\\\\server\\share.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("C:/x.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("file:x.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok(".."));
    DTR_ASSERT(!dtr_cart_fs_path_ok("../x.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("a/../../x.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("a\\..\\..\\x.js"));
    // Any "..": Windows drops trailing dots and spaces, so ".. " can become ".."
    DTR_ASSERT(!dtr_cart_fs_path_ok("a/.. /x.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("a..b.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("a\nb.js"));
    DTR_ASSERT(!dtr_cart_fs_path_ok("a\x7f.js"));
    DTR_PASS();
}

static void test_resolve(void)
{
    char full[32];

    DTR_ASSERT(dtr_cart_fs_resolve("cart/", "a.png", full, sizeof(full)));
    DTR_ASSERT_EQ_STR(full, "cart/a.png");
    DTR_ASSERT(dtr_cart_fs_resolve("cart", "a.png", full, sizeof(full)));
    DTR_ASSERT_EQ_STR(full, "cart/a.png");
    DTR_ASSERT(dtr_cart_fs_resolve("c\\", "sub\\a.png", full, sizeof(full)));
    DTR_ASSERT_EQ_STR(full, "c\\sub/a.png");
    DTR_ASSERT(dtr_cart_fs_resolve("", "a.png", full, sizeof(full)));
    DTR_ASSERT_EQ_STR(full, "a.png");

    DTR_ASSERT(!dtr_cart_fs_resolve("cart/", "../a.png", full, sizeof(full)));
    DTR_ASSERT(!dtr_cart_fs_resolve(NULL, "a.png", full, sizeof(full)));
    // Too long for the buffer is refused, not cut short
    DTR_ASSERT(
        !dtr_cart_fs_resolve("cart/", "a-name-much-too-long-to-fit.png", full, sizeof(full)));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Reading files
// ------------------------------------------------------------------

static dtr_cart_t *prv_cart(void)
{
    dtr_cart_t *cart = dtr_cart_create();

    DTR_ASSERT_NOT_NULL(cart);
    SDL_strlcpy(cart->base_path, TEST_DIR "/", sizeof(cart->base_path));
    return cart;
}

static void test_load(void)
{
    dtr_cart_t *cart = prv_cart();
    char       *data;
    size_t      len;

    DTR_ASSERT(SDL_CreateDirectory(TEST_DIR "/sub"));
    DTR_ASSERT(SDL_SaveFile(TEST_DIR "/sub/a.txt", "hello", 5));
    DTR_ASSERT(SDL_SaveFile("test_cart_fs_outside.txt", "secret", 6));

    data = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CART, "sub\\a.txt", &len);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT_EQ_INT((int32_t)len, 5);
    // Ends in a zero byte, as SDL_LoadFile's data does
    DTR_ASSERT_EQ_STR(data, "hello");
    SDL_free(data);

    // A file outside the cart is refused though it exists; so are folders and missing files
    len  = 99;
    data = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CART, "../test_cart_fs_outside.txt", &len);
    DTR_ASSERT_NULL(data);
    DTR_ASSERT_EQ_INT((int32_t)len, 0);
    DTR_ASSERT_NULL(dtr_cart_fs_load(cart, DTR_CART_FS_CART, "sub", NULL));
    DTR_ASSERT_NULL(dtr_cart_fs_load(cart, DTR_CART_FS_CART, "missing.txt", NULL));
    DTR_ASSERT_NULL(dtr_cart_fs_load(NULL, DTR_CART_FS_CART, "sub/a.txt", NULL));

    (void)SDL_RemovePath("test_cart_fs_outside.txt");
    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_load_code_folder(void)
{
    dtr_cart_t *cart = prv_cart();
    char       *data;

    DTR_ASSERT(SDL_CreateDirectory(TEST_CODE));
    DTR_ASSERT(SDL_SaveFile(TEST_CODE "/main.js", "code", 4));
    DTR_ASSERT(SDL_SaveFile(TEST_DIR "/main.js", "cart", 4));

    // The code comes from the cart's folder, unless the code has its own
    data = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CODE, "main.js", NULL);
    DTR_ASSERT_EQ_STR(data, "cart");
    SDL_free(data);
    SDL_strlcpy(cart->code_dir, TEST_CODE, sizeof(cart->code_dir));
    data = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CODE, "main.js", NULL);
    DTR_ASSERT_EQ_STR(data, "code");
    SDL_free(data);
    // ...and the cart's other files still from the cart's
    data = (char *)dtr_cart_fs_load(cart, DTR_CART_FS_CART, "main.js", NULL);
    DTR_ASSERT_EQ_STR(data, "cart");
    SDL_free(data);
    // The code folder is checked the same way
    DTR_ASSERT_NULL(dtr_cart_fs_load(cart, DTR_CART_FS_CODE, "../" TEST_DIR "/main.js", NULL));

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_load_size_limit(void)
{
    dtr_cart_t *cart = prv_cart();
    char       *big;
    void       *data;
    size_t      len;

    big = (char *)SDL_calloc(1, (size_t)CONSOLE_MAX_CART_FILE_BYTES + 1);
    DTR_ASSERT_NOT_NULL(big);

    // Exactly the limit is read; one byte more is refused
    DTR_ASSERT(SDL_SaveFile(TEST_DIR "/limit.bin", big, CONSOLE_MAX_CART_FILE_BYTES));
    data = dtr_cart_fs_load(cart, DTR_CART_FS_CART, "limit.bin", &len);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT_EQ_INT((int32_t)(len == CONSOLE_MAX_CART_FILE_BYTES), 1);
    SDL_free(data);
    DTR_ASSERT(SDL_SaveFile(TEST_DIR "/over.bin", big, (size_t)CONSOLE_MAX_CART_FILE_BYTES + 1));
    DTR_ASSERT_NULL(dtr_cart_fs_load(cart, DTR_CART_FS_CART, "over.bin", &len));
    DTR_ASSERT_EQ_INT((int32_t)len, 0);

    (void)SDL_RemovePath(TEST_DIR "/limit.bin");
    (void)SDL_RemovePath(TEST_DIR "/over.bin");
    SDL_free(big);
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Images decoded from memory, as cart files are read
// ------------------------------------------------------------------

static void test_png_from_memory(void)
{
    SDL_Surface  *src;
    SDL_IOStream *io;
    void         *file;
    size_t        len;
    uint8_t      *pixels;
    int32_t       w;
    int32_t       h;

    src = SDL_CreateSurface(3, 2, SDL_PIXELFORMAT_RGBA32);
    DTR_ASSERT_NOT_NULL(src);
    DTR_ASSERT(SDL_FillSurfaceRect(src, NULL, SDL_MapSurfaceRGBA(src, 10, 20, 30, 255)));
    io = SDL_IOFromDynamicMem();
    DTR_ASSERT_NOT_NULL(io);
    DTR_ASSERT(SDL_SavePNG_IO(src, io, false));
    len  = (size_t)SDL_GetIOSize(io);
    file = SDL_GetPointerProperty(
        SDL_GetIOProperties(io), SDL_PROP_IOSTREAM_DYNAMIC_MEMORY_POINTER, NULL);
    DTR_ASSERT_NOT_NULL(file);

    pixels = dtr_import_png_mem(file, len, &w, &h);
    DTR_ASSERT_NOT_NULL(pixels);
    DTR_ASSERT_EQ_INT(w, 3);
    DTR_ASSERT_EQ_INT(h, 2);
    DTR_ASSERT_EQ_INT(pixels[0], 10);
    DTR_ASSERT_EQ_INT(pixels[(5 * 4) + 2], 30);
    DTR_FREE(pixels);

    // Not an image, or nothing at all: no pixels and no size
    w = 7;
    DTR_ASSERT_NULL(dtr_import_png_mem("not a png", 9, &w, &h));
    DTR_ASSERT_EQ_INT(w, 0);
    DTR_ASSERT_NULL(dtr_import_png_mem(NULL, 0, &w, &h));

    SDL_CloseIO(io);
    SDL_DestroySurface(src);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The cart file beside a desktop export's player
// ------------------------------------------------------------------

#define TEST_FIND "test_cart_fs_find/"

static void test_is_cart_file(void)
{
    DTR_ASSERT(dtr_cart_fs_is_cart_file("game.dithr"));
    DTR_ASSERT(dtr_cart_fs_is_cart_file("carts/My Game.DITHR"));
    // A picture with the cart in it, also one renamed by a browser or a person
    DTR_ASSERT(dtr_cart_fs_is_cart_file("game.dithr.png"));
    DTR_ASSERT(dtr_cart_fs_is_cart_file("game.dithr (1).PNG"));
    DTR_ASSERT(dtr_cart_fs_is_cart_file("game.png"));

    DTR_ASSERT(!dtr_cart_fs_is_cart_file("cart.json"));
    DTR_ASSERT(!dtr_cart_fs_is_cart_file("game.dithr.zip"));
    DTR_ASSERT(!dtr_cart_fs_is_cart_file(".dithr"));
    DTR_ASSERT(!dtr_cart_fs_is_cart_file(""));
    DTR_ASSERT(!dtr_cart_fs_is_cart_file(NULL));
    DTR_PASS();
}

// A link the system opens: spaces and other scripts survive, Windows paths too
static void test_file_url(void)
{
    char url[64];
    char small[17];

    DTR_ASSERT(dtr_cart_fs_file_url(
        "/Users/me/Library/Application Support/dithr/themes", url, sizeof(url)));
    DTR_ASSERT_EQ_STR(url, "file:///Users/me/Library/Application%20Support/dithr/themes");
    DTR_ASSERT(dtr_cart_fs_file_url("C:\\Users\\me\\AppData\\dithr", url, sizeof(url)));
    DTR_ASSERT_EQ_STR(url, "file:///C:/Users/me/AppData/dithr");
    DTR_ASSERT(dtr_cart_fs_file_url("/a/\xc3\xa9t\xc3\xa9#1%?", url, sizeof(url)));
    DTR_ASSERT_EQ_STR(url, "file:///a/%C3%A9t%C3%A9%231%25%3F");
    DTR_ASSERT(dtr_cart_fs_file_url("/a-b_c.d~e", url, sizeof(url)));
    DTR_ASSERT_EQ_STR(url, "file:///a-b_c.d~e");
    // A share's path names its server where a link has its host
    DTR_ASSERT(dtr_cart_fs_file_url("\\\\server\\share\\dithr", url, sizeof(url)));
    DTR_ASSERT_EQ_STR(url, "file://server/share/dithr");

    // Too long for the room: nothing is cut
    DTR_ASSERT(dtr_cart_fs_file_url("/12345678", small, sizeof(small)));
    DTR_ASSERT_EQ_STR(small, "file:///12345678");
    DTR_ASSERT(!dtr_cart_fs_file_url("/123456789", small, sizeof(small)));
    DTR_ASSERT_EQ_STR(small, "");
    DTR_ASSERT(!dtr_cart_fs_file_url("/1234567 ", small, sizeof(small)));
    DTR_ASSERT_EQ_STR(small, "");
    DTR_ASSERT(!dtr_cart_fs_file_url(NULL, url, sizeof(url)));
    DTR_PASS();
}

// What the file manager is given for a folder: its absolute path's link, or on Windows the path
static void test_folder_link(void)
{
    char link[2048];
    char full[1024];
    char want[2048];

    DTR_ASSERT(SDL_CreateDirectory("test_cart_fs_link dir"));
    DTR_ASSERT(dtr_cart_fs_absolute("test_cart_fs_link dir", full, sizeof(full)));
    DTR_ASSERT(dtr_cart_fs_folder_link("test_cart_fs_link dir", link, sizeof(link)));
#if defined(_WIN32)
    DTR_ASSERT_EQ_STR(link, full);
    DTR_ASSERT(strchr(link, '/') == NULL);
#else
    // A relative path is made absolute first: the link does not point at the root
    DTR_ASSERT(dtr_cart_fs_file_url(full, want, sizeof(want)));
    DTR_ASSERT_EQ_STR(link, want);
    DTR_ASSERT(strstr(link, "/test_cart_fs_link%20dir") != NULL);
    DTR_ASSERT(SDL_strncmp(link, "file:///", 8) == 0);
#endif
    DTR_ASSERT(!dtr_cart_fs_folder_link("test_cart_fs_link dir", link, 8));
    DTR_ASSERT_EQ_STR(link, "");
    (void)SDL_RemovePath("test_cart_fs_link dir");
    DTR_PASS();
}

static void test_find_cart_file(void)
{
    char *found;

    DTR_ASSERT_NULL(dtr_cart_fs_find_cart_file(NULL));
    DTR_ASSERT_NULL(dtr_cart_fs_find_cart_file("test_cart_fs_nowhere/"));
    DTR_ASSERT(SDL_CreateDirectory(TEST_FIND "folder.dithr"));
    // Not cart files: a folder, other names, and a bare extension
    DTR_ASSERT(SDL_SaveFile(TEST_FIND "notes.txt", "x", 1));
    DTR_ASSERT(SDL_SaveFile(TEST_FIND "old.dithr.bak", "x", 1));
    DTR_ASSERT(SDL_SaveFile(TEST_FIND ".dithr", "x", 1));
    DTR_ASSERT_NULL(dtr_cart_fs_find_cart_file(TEST_FIND));

    DTR_ASSERT(SDL_SaveFile(TEST_FIND "My Game.DITHR", "x", 1));
    found = dtr_cart_fs_find_cart_file(TEST_FIND);
    DTR_ASSERT_NOT_NULL(found);
    DTR_ASSERT_EQ_STR(found, TEST_FIND "My Game.DITHR");
    SDL_free(found);

    // Two are ambiguous: neither runs
    DTR_ASSERT(SDL_SaveFile(TEST_FIND "other.dithr", "x", 1));
    DTR_ASSERT_NULL(dtr_cart_fs_find_cart_file(TEST_FIND));
    DTR_ASSERT(SDL_SaveFile(TEST_FIND "third.dithr", "x", 1));
    DTR_ASSERT_NULL(dtr_cart_fs_find_cart_file(TEST_FIND));

    (void)SDL_RemovePath(TEST_FIND "third.dithr");
    (void)SDL_RemovePath(TEST_FIND "other.dithr");
    (void)SDL_RemovePath(TEST_FIND "My Game.DITHR");
    (void)SDL_RemovePath(TEST_FIND ".dithr");
    (void)SDL_RemovePath(TEST_FIND "old.dithr.bak");
    (void)SDL_RemovePath(TEST_FIND "notes.txt");
    (void)SDL_RemovePath(TEST_FIND "folder.dithr");
    (void)SDL_RemovePath(TEST_FIND);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Absolute paths, which key a cart's saves
// ------------------------------------------------------------------

#define TEST_ABS "test_cart_fs_abs"

static void test_absolute(void)
{
    char  plain[1024];
    char  other[1024];
    char  tiny[4];
    char *cwd;

    DTR_ASSERT(SDL_CreateDirectory(TEST_ABS "/sub"));
    DTR_ASSERT(SDL_SaveFile(TEST_ABS "/cart.json", "{}", 2));

    DTR_ASSERT(dtr_cart_fs_absolute(TEST_ABS "/cart.json", plain, sizeof(plain)));
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    DTR_ASSERT(SDL_strlen(plain) > SDL_strlen(TEST_ABS));
    DTR_ASSERT_EQ_STR(plain + SDL_strlen(plain) - SDL_strlen("cart.json"), "cart.json");
#ifndef _WIN32
    DTR_ASSERT(plain[0] == '/');
#endif
    // One file, however its path is spelt
    DTR_ASSERT(dtr_cart_fs_absolute("./" TEST_ABS "/sub/../cart.json", other, sizeof(other)));
    DTR_ASSERT_EQ_STR(other, plain);
    DTR_ASSERT(dtr_cart_fs_absolute(plain, other, sizeof(other)));
    DTR_ASSERT_EQ_STR(other, plain);

    // A missing file is joined to the working folder as it is
    DTR_ASSERT(dtr_cart_fs_absolute("test_cart_fs_none/x.json", other, sizeof(other)));
    DTR_ASSERT(SDL_strstr(other, "test_cart_fs_none") != NULL);
    DTR_ASSERT_EQ_STR(other + SDL_strlen(other) - SDL_strlen("x.json"), "x.json");
    DTR_ASSERT(SDL_strncmp(other, cwd, SDL_strlen(cwd)) == 0);

    DTR_ASSERT(!dtr_cart_fs_absolute(TEST_ABS "/cart.json", tiny, sizeof(tiny)));
    DTR_ASSERT(!dtr_cart_fs_absolute("test_cart_fs_none/x.json", tiny, sizeof(tiny)));
    DTR_ASSERT(!dtr_cart_fs_absolute(NULL, other, sizeof(other)));
    DTR_ASSERT(!dtr_cart_fs_absolute("x", NULL, 1));

    SDL_free(cwd);
    (void)SDL_RemovePath(TEST_ABS "/cart.json");
    (void)SDL_RemovePath(TEST_ABS "/sub");
    (void)SDL_RemovePath(TEST_ABS);
    DTR_PASS();
}

static void test_write_ok(void)
{
    dtr_cart_t cart;

    SDL_zero(cart);
    SDL_strlcpy(cart.code_path, "dist/main.js", sizeof(cart.code_path));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "data/save.json"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "./out/a.png"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "srcs/a.txt"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, ".git/config"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "a/.b"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "a\\.b"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "src"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "src/a.ts"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "Node_Modules/a/b.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "dist/main.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "dist/other.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "cart.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "package.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "package-lock.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "tsconfig.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "eslint.config.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "x."));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, ""));
    // A tool's settings are refused in any folder; a name that only looks like one is not
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "sub/package.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "data/TSConfig.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "data/jsconfig.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "data/eslint.config.mjs"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "prettier.config.cts"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "a/b/package.json5"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/binding.gyp"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/bunfig.toml"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/pnpm-workspace.yaml"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "npm-shrinkwrap.json"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/yarn.lock"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/pnpm-lock.yaml"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "bun.lock"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "out/Bun.lockb"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "sub/cart.json"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "data/eslint.config.json"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "data/my-package.json"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "package.json/save.txt"));

    // Letters a file system folds onto ASCII ones, short names and device names
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "\xC5\xBFrc/main.ts"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "node_module\xC5\xBF/x.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "di\xC5\xBFt/main.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "data/caf\xC3\xA9.txt"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "CART~1.JSO"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "PACKAG~1.JSO"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "NODE_M~1/x.js"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "con"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "data/NUL.txt"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "Aux.tar.gz"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "prn"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "com1"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "x/LPT9.log"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "CONIN$"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "d/conout$.txt"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "Clock$"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "nul .txt"));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "com1  .x"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "com0.txt"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "console.txt"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "com10"));

    // Code at the top of the folder protects only itself
    SDL_strlcpy(cart.code_path, "main.js", sizeof(cart.code_path));
    DTR_ASSERT(!dtr_cart_fs_write_ok(&cart, "main.js"));
    DTR_ASSERT(dtr_cart_fs_write_ok(&cart, "other.js"));
    DTR_PASS();
}

static void test_save_atomic(void)
{
    char   *data;
    size_t  size = 0;
    char  **files;
    int32_t count = 0;

    DTR_ASSERT(SDL_CreateDirectory(TEST_DIR "/atomic"));
    DTR_ASSERT(dtr_cart_fs_save_atomic(TEST_DIR "/atomic/f.txt", "one", 3));
    DTR_ASSERT(dtr_cart_fs_save_atomic(TEST_DIR "/atomic/f.txt", "second", 6));
    data = (char *)SDL_LoadFile(TEST_DIR "/atomic/f.txt", &size);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT_EQ_INT((int)size, 6);
    DTR_ASSERT(SDL_memcmp(data, "second", 6) == 0);
    SDL_free(data);
    files = SDL_GlobDirectory(TEST_DIR "/atomic", NULL, 0, &count);
    DTR_ASSERT_NOT_NULL(files);
    DTR_ASSERT_EQ_INT(count, 1);
    SDL_free((void *)files);
#if !defined(_WIN32)
    // A link at the temporary name is never followed or opened
    {
        struct stat info;

        DTR_ASSERT(SDL_SaveFile(TEST_DIR "/atomic/target.txt", "keep", 4));
        DTR_ASSERT(SDL_SaveFile(TEST_DIR "/atomic/outside.txt", "outside", 7));
        DTR_ASSERT(chmod(TEST_DIR "/atomic/target.txt", 0640) == 0);
        DTR_ASSERT(symlink("outside.txt", TEST_DIR "/atomic/target.txt.tmp-00001234") == 0);
        dtr_cart_fs_set_temp_suffix(0x1234);
        DTR_ASSERT(!dtr_cart_fs_save_atomic(TEST_DIR "/atomic/target.txt", "changed", 7));
        dtr_cart_fs_set_temp_suffix(0);
        data = (char *)SDL_LoadFile(TEST_DIR "/atomic/outside.txt", &size);
        DTR_ASSERT_NOT_NULL(data);
        DTR_ASSERT_EQ_INT((int)size, 7);
        DTR_ASSERT(SDL_memcmp(data, "outside", 7) == 0);
        SDL_free(data);
        data = (char *)SDL_LoadFile(TEST_DIR "/atomic/target.txt", &size);
        DTR_ASSERT_NOT_NULL(data);
        DTR_ASSERT_EQ_INT((int)size, 4);
        SDL_free(data);
        DTR_ASSERT(lstat(TEST_DIR "/atomic/target.txt.tmp-00001234", &info) == 0);
        DTR_ASSERT(S_ISLNK(info.st_mode));
        (void)SDL_RemovePath(TEST_DIR "/atomic/target.txt.tmp-00001234");

        // The file replaced keeps its mode
        DTR_ASSERT(dtr_cart_fs_save_atomic(TEST_DIR "/atomic/target.txt", "changed", 7));
        DTR_ASSERT(stat(TEST_DIR "/atomic/target.txt", &info) == 0);
        DTR_ASSERT_EQ_INT((int)(info.st_mode & 07777), 0640);
        (void)SDL_RemovePath(TEST_DIR "/atomic/target.txt");
        (void)SDL_RemovePath(TEST_DIR "/atomic/outside.txt");
    }
#endif
    // A missing folder fails and leaves nothing
    DTR_ASSERT(!dtr_cart_fs_save_atomic(TEST_DIR "/nope/f.txt", "x", 1));
    // ... saying why
    DTR_ASSERT(SDL_strstr(SDL_GetError(), ": its folder is not there") != NULL);
    (void)SDL_RemovePath(TEST_DIR "/atomic/f.txt");
    (void)SDL_RemovePath(TEST_DIR "/atomic");
    DTR_PASS();
}

static void test_no_links(void)
{
    DTR_ASSERT(dtr_cart_fs_no_links(TEST_DIR, "sub/none.txt"));
    DTR_ASSERT(dtr_cart_fs_no_links(TEST_DIR "/", "./missing/deeper/x"));
    DTR_ASSERT(!dtr_cart_fs_no_links(TEST_DIR, "../x"));
#if !defined(_WIN32)
    {
        char  target[1024];
        char *cwd = SDL_GetCurrentDirectory();

        DTR_ASSERT_NOT_NULL(cwd);
        SDL_snprintf(target, sizeof(target), "%s%s", cwd, TEST_CODE);
        SDL_free(cwd);
        DTR_ASSERT(SDL_CreateDirectory(TEST_CODE));
        DTR_ASSERT(SDL_CreateDirectory(TEST_DIR));
        if (symlink(target, TEST_DIR "/lnk") == 0) {
            DTR_ASSERT(!dtr_cart_fs_no_links(TEST_DIR, "lnk"));
            DTR_ASSERT(!dtr_cart_fs_no_links(TEST_DIR, "lnk/a/b"));
            DTR_ASSERT(dtr_cart_fs_no_links(TEST_DIR, "other/a"));
            (void)SDL_RemovePath(TEST_DIR "/lnk");
        }
    }
#endif
    DTR_PASS();
}

static void test_reparse_tag_is_link(void)
{
    DTR_ASSERT(dtr_cart_fs_reparse_tag_is_link(0xA000000Cu));  // symlink
    DTR_ASSERT(dtr_cart_fs_reparse_tag_is_link(0xA0000003u));  // junction
    DTR_ASSERT(dtr_cart_fs_reparse_tag_is_link(0xA000001Du));  // WSL symlink
    DTR_ASSERT(!dtr_cart_fs_reparse_tag_is_link(0x9000001Au)); // cloud files
    DTR_ASSERT(!dtr_cart_fs_reparse_tag_is_link(0x9000101Au)); // cloud files
    DTR_ASSERT(!dtr_cart_fs_reparse_tag_is_link(0x80000013u)); // dedup
    DTR_ASSERT(!dtr_cart_fs_reparse_tag_is_link(0x8000001Bu)); // app exec alias
    DTR_ASSERT(!dtr_cart_fs_reparse_tag_is_link(0x80000017u)); // WOF
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("cart_fs");

    DTR_RUN_TEST(test_path_ok);
    DTR_RUN_TEST(test_resolve);
    DTR_RUN_TEST(test_load);
    DTR_RUN_TEST(test_load_code_folder);
    DTR_RUN_TEST(test_load_size_limit);
    DTR_RUN_TEST(test_png_from_memory);
    DTR_RUN_TEST(test_is_cart_file);
    DTR_RUN_TEST(test_find_cart_file);
    DTR_RUN_TEST(test_absolute);
    DTR_RUN_TEST(test_write_ok);
    DTR_RUN_TEST(test_save_atomic);
    DTR_RUN_TEST(test_no_links);
    DTR_RUN_TEST(test_reparse_tag_is_link);
    DTR_RUN_TEST(test_file_url);
    DTR_RUN_TEST(test_folder_link);

    (void)SDL_RemovePath(TEST_DIR "/sub/a.txt");
    (void)SDL_RemovePath(TEST_DIR "/sub");
    (void)SDL_RemovePath(TEST_DIR "/main.js");
    (void)SDL_RemovePath(TEST_DIR);
    (void)SDL_RemovePath(TEST_CODE "/main.js");
    (void)SDL_RemovePath(TEST_CODE);
    DTR_TEST_END();
}
