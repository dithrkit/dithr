/**
 * \file            test_cart_zip.c
 * \brief           Unit tests for the cart file reader: good archives, and
 *                  each kind of hostile archive it must refuse
 */

#include "cart_zip.h"
#include "console_defs.h"
#include "test_harness.h"
#include "test_zip_writer.h"

#include <SDL3/SDL.h>

#define BUF_SIZE 4096

static uint8_t       g_buf[BUF_SIZE];
static tzip_layout_t g_lay;

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

/**
 * \brief           Whether opening the archive in g_buf fails, for the reason given
 */
static bool prv_refused(size_t len, const dtr_cart_zip_limits_t *limits, const char *reason)
{
    char            why[160];
    dtr_cart_zip_t *zip;

    zip = dtr_cart_zip_open_mem(g_buf, len, limits, why, sizeof(why));
    if (zip != NULL) {
        dtr_cart_zip_close(zip);
        printf("    opened, though it should be refused (%s)\n", reason);
        return false;
    }
    if (SDL_strstr(why, reason) == NULL) {
        printf("    refused for '%s', not '%s'\n", why, reason);
        return false;
    }
    return true;
}

static bool prv_opens(size_t len)
{
    dtr_cart_zip_t *zip = dtr_cart_zip_open_mem(g_buf, len, NULL, NULL, 0);

    dtr_cart_zip_close(zip);
    return zip != NULL;
}

static size_t prv_build1(tzip_entry_t ent)
{
    return tzip_build(&ent, 1, g_buf, sizeof(g_buf), &g_lay);
}

static bool prv_list_is(char **items, int32_t count, const char *joined)
{
    char text[512];

    text[0] = '\0';
    for (int32_t idx = 0; idx < count; ++idx) {
        if (idx > 0) {
            SDL_strlcat(text, ",", sizeof(text));
        }
        SDL_strlcat(text, items[idx], sizeof(text));
    }
    if (items != NULL && items[count] != NULL) {
        return false;
    }
    if (SDL_strcmp(text, joined) != 0) {
        printf("    listed '%s', not '%s'\n", text, joined);
        return false;
    }
    return true;
}

// ------------------------------------------------------------------
// Names (pure)
// ------------------------------------------------------------------

static void test_name_ok(void)
{
    char long_name[300];

    DTR_ASSERT(dtr_cart_zip_name_ok("a", 1));
    DTR_ASSERT(dtr_cart_zip_name_ok("cart.json", 9));
    DTR_ASSERT(dtr_cart_zip_name_ok("src/main.ts", 11));
    DTR_ASSERT(dtr_cart_zip_name_ok("assets/", 7));
    DTR_ASSERT(dtr_cart_zip_name_ok(".hidden", 7));

    DTR_ASSERT(!dtr_cart_zip_name_ok("", 0));
    DTR_ASSERT(!dtr_cart_zip_name_ok(NULL, 1));
    DTR_ASSERT(!dtr_cart_zip_name_ok("/a", 2));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a\\b", 3));
    DTR_ASSERT(!dtr_cart_zip_name_ok("..", 2));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a/../b", 6));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a..b", 4));
    DTR_ASSERT(!dtr_cart_zip_name_ok("C:a", 3));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a//b", 4));
    DTR_ASSERT(!dtr_cart_zip_name_ok("./a", 3));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a/./b", 5));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a/.", 3));
    DTR_ASSERT(!dtr_cart_zip_name_ok(".", 1));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a\tb", 3));
    DTR_ASSERT(!dtr_cart_zip_name_ok("a\x7f", 2));
    // The length given, not the first zero byte: a name can't hide a zero
    DTR_ASSERT(!dtr_cart_zip_name_ok("a\0b", 3));

    SDL_memset(long_name, 'a', sizeof(long_name));
    DTR_ASSERT(dtr_cart_zip_name_ok(long_name, DTR_CART_ZIP_MAX_NAME));
    DTR_ASSERT(!dtr_cart_zip_name_ok(long_name, DTR_CART_ZIP_MAX_NAME + 1));
    DTR_PASS();
}

// ------------------------------------------------------------------
// A good archive
// ------------------------------------------------------------------

static void test_read_good(void)
{
    tzip_entry_t    ents[4];
    dtr_cart_zip_t *zip;
    char           *data;
    size_t          len;
    char          **items;
    int32_t         count;
    bool            is_dir;
    char            why[160];

    ents[0] = tzip_text("cart.json", "{\"code\":\"src/main.js\"}");
    ents[1] = tzip_text("src/main.js", "globalThis.x = 1;");
    ents[2] = tzip_text("assets/", "");
    ents[3] = tzip_text("assets/deep/sheet.hex", "00ff");
    len     = tzip_build(ents, 4, g_buf, sizeof(g_buf), &g_lay);
    DTR_ASSERT(len > 0);

    zip = dtr_cart_zip_open_mem(g_buf, len, NULL, why, sizeof(why));
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT_EQ_STR(why, "");
    DTR_ASSERT_EQ_INT(dtr_cart_zip_count(zip), 4);

    data = (char *)dtr_cart_zip_load(zip, "src/main.js", &len);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT_EQ_INT((int32_t)len, 17);
    DTR_ASSERT_EQ_STR(data, "globalThis.x = 1;");
    SDL_free(data);
    DTR_ASSERT(dtr_cart_zip_has(zip, "cart.json"));

    // Folders, missing files and names that differ in case are not files
    len = 9;
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "assets", &len));
    DTR_ASSERT_EQ_INT((int32_t)len, 0);
    DTR_ASSERT(!dtr_cart_zip_has(zip, "assets"));
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "missing.txt", NULL));
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "SRC/main.js", NULL));
    DTR_ASSERT_NULL(dtr_cart_zip_load(NULL, "cart.json", NULL));

    // Sorted, folders without their '/'
    DTR_ASSERT_EQ_STR(dtr_cart_zip_name(zip, 0, &is_dir), "assets");
    DTR_ASSERT(is_dir);
    DTR_ASSERT_EQ_STR(dtr_cart_zip_name(zip, 2, &is_dir), "cart.json");
    DTR_ASSERT(!is_dir);
    DTR_ASSERT_NULL(dtr_cart_zip_name(zip, 4, NULL));
    DTR_ASSERT_NULL(dtr_cart_zip_name(zip, -1, NULL));

    // Listing: everything below a folder, or the folders directly in it,
    // counting folders that only appear in paths
    items = dtr_cart_zip_list(zip, "", false, &count);
    DTR_ASSERT(prv_list_is(
        items, count, "assets,assets/deep,assets/deep/sheet.hex,cart.json,src,src/main.js"));
    SDL_free((void *)items);
    items = dtr_cart_zip_list(zip, "", true, &count);
    DTR_ASSERT(prv_list_is(items, count, "assets,src"));
    SDL_free((void *)items);
    items = dtr_cart_zip_list(zip, "assets/", false, &count);
    DTR_ASSERT(prv_list_is(items, count, "deep,deep/sheet.hex"));
    SDL_free((void *)items);
    items = dtr_cart_zip_list(zip, "assets", true, &count);
    DTR_ASSERT(prv_list_is(items, count, "deep"));
    SDL_free((void *)items);
    items = dtr_cart_zip_list(zip, "src", true, &count);
    DTR_ASSERT(prv_list_is(items, count, ""));
    SDL_free((void *)items);
    // A prefix of a folder's name is not that folder
    items = dtr_cart_zip_list(zip, "ass", false, &count);
    DTR_ASSERT(prv_list_is(items, count, ""));
    SDL_free((void *)items);

    dtr_cart_zip_close(zip);
    DTR_PASS();
}

static void test_read_empty_and_comment(void)
{
    dtr_cart_zip_t *zip;
    size_t          len;

    // No entries at all is a valid archive (the console then finds no cart.json)
    len = tzip_build(NULL, 0, g_buf, sizeof(g_buf), &g_lay);
    zip = dtr_cart_zip_open_mem(g_buf, len, NULL, NULL, 0);
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT_EQ_INT(dtr_cart_zip_count(zip), 0);
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "cart.json", NULL));
    dtr_cart_zip_close(zip);

    // An archive comment holding what looks like an end record: the real one is
    // the one whose comment reaches the end of the file
    len = prv_build1(tzip_text("a.txt", "x"));
    tzip_put_u16(g_buf, g_lay.eocd_off + 20, 22);
    SDL_memset(g_buf + len, 0, 22);
    tzip_put_u32(g_buf, len, 0x06054B50u);
    tzip_put_u16(g_buf, len + 20, 5);
    zip = dtr_cart_zip_open_mem(g_buf, len + 22, NULL, NULL, 0);
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT(dtr_cart_zip_has(zip, "a.txt"));
    dtr_cart_zip_close(zip);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Hostile archives
// ------------------------------------------------------------------

static void test_refuse_not_zip(void)
{
    size_t len;

    SDL_memcpy(g_buf, "hello, not a zip at all", 23);
    DTR_ASSERT(prv_refused(23, NULL, "Not a cart file"));
    DTR_ASSERT(prv_refused(0, NULL, "Not a cart file"));
    DTR_ASSERT_NULL(dtr_cart_zip_open_mem(NULL, 10, NULL, NULL, 0));

    // Cut short, or with bytes after the end record its comment doesn't cover
    len = prv_build1(tzip_text("a.txt", "x"));
    DTR_ASSERT(prv_refused(len - 1, NULL, "Not a cart file"));
    g_buf[len] = 'z';
    DTR_ASSERT(prv_refused(len + 1, NULL, "Not a cart file"));
    DTR_PASS();
}

static void test_refuse_entry_kinds(void)
{
    tzip_entry_t ent;

    ent        = tzip_text("a.txt", "hello");
    ent.method = 12;
    DTR_ASSERT(prv_refused(prv_build1(ent), NULL, "Unknown compression"));

    ent       = tzip_text("a.txt", "hello");
    ent.flags = 1;
    DTR_ASSERT(prv_refused(prv_build1(ent), NULL, "Encrypted entry"));
    ent.flags = 0x40;
    DTR_ASSERT(prv_refused(prv_build1(ent), NULL, "Encrypted entry"));

    ent          = tzip_text("link", "target.txt");
    ent.made_by  = 3u << 8;
    ent.ext_attr = 0120777u << 16;
    DTR_ASSERT(prv_refused(prv_build1(ent), NULL, "Symbolic link"));
    // The same mode bits from a system other than Unix mean nothing
    ent.made_by = 0;
    DTR_ASSERT(prv_opens(prv_build1(ent)));
    // A regular Unix file is fine
    ent.made_by  = 3u << 8;
    ent.ext_attr = 0100644u << 16;
    DTR_ASSERT(prv_opens(prv_build1(ent)));

    DTR_ASSERT(prv_refused(prv_build1(tzip_text("../x.txt", "x")), NULL, "Unsafe entry name"));
    DTR_ASSERT(prv_refused(prv_build1(tzip_text("/x.txt", "x")), NULL, "Unsafe entry name"));
    DTR_ASSERT(prv_refused(prv_build1(tzip_text("a\\x.txt", "x")), NULL, "Unsafe entry name"));
    DTR_ASSERT(prv_refused(prv_build1(tzip_text("C:x.txt", "x")), NULL, "Unsafe entry name"));
    // A folder entry holds nothing
    DTR_ASSERT(prv_refused(prv_build1(tzip_text("dir/", "x")), NULL, "Damaged entry"));
    DTR_PASS();
}

// "hello hello hello hello", deflated
static const uint8_t g_hello[] = {0xCB, 0x48, 0xCD, 0xC9, 0xC9, 0x57, 0xC8, 0x40, 0x27, 0x01};

static tzip_entry_t prv_hello(void)
{
    tzip_entry_t ent = tzip_text("a.txt", "hello hello hello hello");

    ent.method = 8;
    ent.packed = g_hello;
    ent.psize  = sizeof(g_hello);
    return ent;
}

static bool prv_loads(size_t len, const char *text)
{
    dtr_cart_zip_t *zip  = dtr_cart_zip_open_mem(g_buf, len, NULL, NULL, 0);
    size_t          size = 0;
    char           *data = (char *)dtr_cart_zip_load(zip, "a.txt", &size);
    bool same = data != NULL && size == SDL_strlen(text) && SDL_memcmp(data, text, size + 1) == 0;

    SDL_free(data);
    dtr_cart_zip_close(zip);
    return same;
}

static void test_compressed_entries(void)
{
    const char           *text = "hello hello hello hello";
    dtr_cart_zip_limits_t lim;
    tzip_entry_t          ent = prv_hello();
    size_t                len;

    DTR_ASSERT(prv_loads(prv_build1(ent), text));

    // Opened, as its size is fine, but not read: the data, its size or its CRC is wrong
    ent.bad_crc = true;
    len         = prv_build1(ent);
    DTR_ASSERT(prv_opens(len) && !prv_loads(len, text));
    len                          = prv_build1(prv_hello());
    g_buf[g_lay.data_off[0] + 2] = 0xFF;
    DTR_ASSERT(prv_opens(len) && !prv_loads(len, text));
    len = prv_build1(prv_hello());
    tzip_put_u32(g_buf, g_lay.central_off[0] + 24, 22);
    DTR_ASSERT(prv_opens(len) && !prv_loads(len, text));

    // The limits are for what an entry unpacks to, whatever its size in the file
    dtr_cart_zip_default_limits(&lim);
    lim.max_file = 22;
    len          = prv_build1(prv_hello());
    DTR_ASSERT(prv_refused(len, &lim, "Entry too large"));
    lim.max_file  = 23;
    lim.max_total = 22;
    DTR_ASSERT(prv_refused(len, &lim, "Cart too large unpacked"));
    tzip_put_u32(g_buf, g_lay.central_off[0] + 24, 0xFFFFFFF0u);
    DTR_ASSERT(prv_refused(len, NULL, "Entry too large"));

    // Compressed data that runs into the central directory
    len = prv_build1(prv_hello());
    tzip_put_u32(g_buf, g_lay.central_off[0] + 20, sizeof(g_hello) + 1);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));
    // A folder has no data, compressed or not
    ent      = prv_hello();
    ent.name = "dir/";
    ent.size = 0;
    DTR_ASSERT(prv_refused(prv_build1(ent), NULL, "Damaged entry"));
    DTR_PASS();
}

// A cart can follow a picture: a PNG is read from its start, a zip from its end
static void test_picture_in_front(void)
{
    static const uint8_t png[] = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4, 5};
    const size_t         room  = sizeof(png);
    size_t               len   = prv_build1(prv_hello());

    SDL_memmove(g_buf + room, g_buf, len);
    SDL_memcpy(g_buf, png, room);
    tzip_put_u32(g_buf, room + g_lay.central_off[0] + 42, (uint32_t)(room + g_lay.local_off[0]));
    tzip_put_u32(g_buf, room + g_lay.eocd_off + 16, (uint32_t)(room + g_lay.cd_off));
    DTR_ASSERT(prv_loads(room + len, "hello hello hello hello"));
    // A picture saved again loses the cart, and the message says so
    DTR_ASSERT(prv_refused(room, NULL, "The picture has no cart in it"));
    DTR_PASS();
}

static void test_refuse_bad_headers(void)
{
    size_t len;

    // Stored sizes that differ
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u32(g_buf, g_lay.central_off[0] + 20, 4);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));

    // Zip64 markers in an entry
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u32(g_buf, g_lay.central_off[0] + 24, 0xFFFFFFFFu);
    DTR_ASSERT(prv_refused(len, NULL, "Zip64"));

    // A local header past the central directory
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u32(g_buf, g_lay.central_off[0] + 42, (uint32_t)g_lay.cd_off);
    DTR_ASSERT(prv_refused(len, NULL, "Entry outside the file"));

    // A local header that isn't one, or names another file, or is compressed
    len                       = prv_build1(tzip_text("a.txt", "hello"));
    g_buf[g_lay.local_off[0]] = 'X';
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));
    len                            = prv_build1(tzip_text("a.txt", "hello"));
    g_buf[g_lay.local_off[0] + 30] = 'b';
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u16(g_buf, g_lay.local_off[0] + 8, 8);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));
    // ...or whose data runs into the central directory
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u16(g_buf, g_lay.local_off[0] + 28, 10);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged entry"));

    // A central record cut short, or not one
    len                         = prv_build1(tzip_text("a.txt", "hello"));
    g_buf[g_lay.central_off[0]] = 'X';
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));
    len = prv_build1(tzip_text("a.txt", "hello"));
    tzip_put_u16(g_buf, g_lay.central_off[0] + 30, 200);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));
    DTR_PASS();
}

static void test_refuse_bad_end_record(void)
{
    tzip_entry_t ents[2];
    size_t       len;

    ents[0] = tzip_text("a.txt", "hello");
    ents[1] = tzip_text("b.txt", "world");

    // The directory not where the end record says
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u32(g_buf, g_lay.eocd_off + 16, (uint32_t)g_lay.cd_off - 1);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));

    // A directory size that doesn't match, however large
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u32(g_buf, g_lay.eocd_off + 12, (uint32_t)(g_lay.eocd_off - g_lay.cd_off) - 1);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));
    tzip_put_u32(g_buf, g_lay.eocd_off + 12, 0xFFFFFFC9u);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));

    // Fewer records than the end record counts, or more
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u16(g_buf, g_lay.eocd_off + 8, 3);
    tzip_put_u16(g_buf, g_lay.eocd_off + 10, 3);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u16(g_buf, g_lay.eocd_off + 8, 1);
    tzip_put_u16(g_buf, g_lay.eocd_off + 10, 1);
    DTR_ASSERT(prv_refused(len, NULL, "Damaged cart file"));

    // Split over several files
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u16(g_buf, g_lay.eocd_off + 8, 1);
    DTR_ASSERT(prv_refused(len, NULL, "split"));
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    tzip_put_u16(g_buf, g_lay.eocd_off + 4, 1);
    DTR_ASSERT(prv_refused(len, NULL, "split"));

    // A Zip64 end record locator just before the end record
    len = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    SDL_memmove(g_buf + g_lay.eocd_off + 20, g_buf + g_lay.eocd_off, 22);
    SDL_memset(g_buf + g_lay.eocd_off, 0, 20);
    tzip_put_u32(g_buf, g_lay.eocd_off, 0x07064B50u);
    DTR_ASSERT(prv_refused(len + 20, NULL, "Zip64"));
    DTR_PASS();
}

static void test_refuse_overlap_and_duplicates(void)
{
    tzip_entry_t ents[3];
    uint8_t      inner[64];
    size_t       inner_len = 0;
    size_t       len;

    // Entry b's header and data lie inside entry a's data
    {
        tzip_entry_t hidden = tzip_text("b.txt", "x");

        tzip_local(inner, &inner_len, &hidden, tzip_crc32("x", 1));
        inner[inner_len++] = 'x';
    }
    SDL_memset(ents, 0, sizeof(ents));
    ents[0].name     = "a.bin";
    ents[0].data     = inner;
    ents[0].size     = (uint32_t)inner_len;
    ents[1]          = tzip_text("b.txt", "x");
    ents[1].local_of = 1;
    len              = tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay);
    DTR_ASSERT(prv_refused(len, NULL, "Entries overlap"));

    // Two entries with one name, or names that differ only in case, or a
    // folder and a file of one name
    ents[0] = tzip_text("a.txt", "1");
    ents[1] = tzip_text("a.txt", "2");
    DTR_ASSERT(prv_refused(tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay), NULL, "Duplicate"));
    ents[1] = tzip_text("A.TXT", "2");
    DTR_ASSERT(prv_refused(tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay), NULL, "Duplicate"));
    ents[0] = tzip_text("dir", "1");
    ents[1] = tzip_text("b.txt", "2");
    ents[2] = tzip_text("dir/", "");
    DTR_ASSERT(prv_refused(tzip_build(ents, 3, g_buf, sizeof(g_buf), &g_lay), NULL, "Duplicate"));

    // ...or a file and a folder of one name further down, or a folder spelt two ways
    ents[0] = tzip_text("sprites", "1");
    ents[1] = tzip_text("sprites/a.png", "2");
    DTR_ASSERT(prv_refused(tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay),
                           NULL,
                           "A file and a folder share a name"));
    ents[0] = tzip_text("Sprites", "1");
    DTR_ASSERT(prv_refused(tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay),
                           NULL,
                           "A file and a folder share a name"));
    ents[0] = tzip_text("SPRITES/", "");
    DTR_ASSERT(prv_refused(tzip_build(ents, 2, g_buf, sizeof(g_buf), &g_lay),
                           NULL,
                           "A file and a folder share a name"));
    ents[0] = tzip_text("a/b/x.txt", "1");
    ents[1] = tzip_text("a/B/y.txt", "2");
    ents[2] = tzip_text("a/b/z.txt", "3");
    DTR_ASSERT(prv_refused(
        tzip_build(ents, 3, g_buf, sizeof(g_buf), &g_lay), NULL, "A folder spelt two ways"));
    // Names that only start alike are fine
    ents[0] = tzip_text("a/x", "1");
    ents[1] = tzip_text("a.txt", "2");
    ents[2] = tzip_text("ab/y", "3");
    DTR_ASSERT(prv_opens(tzip_build(ents, 3, g_buf, sizeof(g_buf), &g_lay)));
    DTR_PASS();
}

static void test_refuse_over_limits(void)
{
    tzip_entry_t          ents[3];
    dtr_cart_zip_limits_t lim;
    dtr_cart_zip_t       *zip;
    size_t                len;

    ents[0] = tzip_text("a.txt", "abc");
    ents[1] = tzip_text("b.txt", "def");
    ents[2] = tzip_text("c/", "");
    len     = tzip_build(ents, 3, g_buf, sizeof(g_buf), &g_lay);

    // Exactly at each limit opens
    lim.max_file    = 3;
    lim.max_total   = 6;
    lim.max_entries = 3;
    zip             = dtr_cart_zip_open_mem(g_buf, len, &lim, NULL, 0);
    DTR_ASSERT_NOT_NULL(zip);
    dtr_cart_zip_close(zip);

    lim.max_entries = 2;
    DTR_ASSERT(prv_refused(len, &lim, "Too many entries"));
    lim.max_entries = 3;
    lim.max_file    = 2;
    DTR_ASSERT(prv_refused(len, &lim, "Entry too large"));
    lim.max_file  = 3;
    lim.max_total = 5;
    DTR_ASSERT(prv_refused(len, &lim, "Cart too large unpacked"));

    // The console's own limits
    dtr_cart_zip_default_limits(&lim);
    DTR_ASSERT_EQ_INT((int32_t)(lim.max_file == CONSOLE_MAX_CART_FILE_BYTES), 1);
    DTR_ASSERT_EQ_INT((int32_t)(lim.max_total == CONSOLE_MAX_CART_BYTES), 1);
    DTR_ASSERT_EQ_INT((int32_t)lim.max_entries, (int32_t)CONSOLE_MAX_CART_ENTRIES);
    DTR_PASS();
}

static void test_damaged_data(void)
{
    tzip_entry_t    ent;
    dtr_cart_zip_t *zip;
    size_t          len;

    // A CRC that doesn't match is found when the entry is read
    ent         = tzip_text("a.txt", "hello");
    ent.bad_crc = true;
    len         = prv_build1(ent);
    zip         = dtr_cart_zip_open_mem(g_buf, len, NULL, NULL, 0);
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "a.txt", NULL));
    dtr_cart_zip_close(zip);

    // ...as is data changed after it was written
    len = prv_build1(tzip_text("a.txt", "hello"));
    g_buf[g_lay.data_off[0]] ^= 1;
    zip = dtr_cart_zip_open_mem(g_buf, len, NULL, NULL, 0);
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT_NULL(dtr_cart_zip_load(zip, "a.txt", NULL));
    dtr_cart_zip_close(zip);
    DTR_PASS();
}

static void test_open_file(void)
{
    dtr_cart_zip_t *zip;
    size_t          len;
    char            why[160];
    char           *data;

    len = prv_build1(tzip_text("cart.json", "{}"));
    DTR_ASSERT(SDL_SaveFile("test_cart_zip.dithr", g_buf, len));
    zip = dtr_cart_zip_open("test_cart_zip.dithr", why, sizeof(why));
    DTR_ASSERT_NOT_NULL(zip);
    data = (char *)dtr_cart_zip_load(zip, "cart.json", NULL);
    DTR_ASSERT_EQ_STR(data, "{}");
    SDL_free(data);
    dtr_cart_zip_close(zip);

    DTR_ASSERT_NULL(dtr_cart_zip_open("missing.dithr", why, sizeof(why)));
    DTR_ASSERT(SDL_strstr(why, "Cannot read") != NULL);
    DTR_ASSERT(SDL_SaveFile("test_cart_zip.dithr", "not a zip", 9));
    DTR_ASSERT_NULL(dtr_cart_zip_open("test_cart_zip.dithr", why, sizeof(why)));
    DTR_ASSERT_EQ_STR(why, "Not a cart file");
    DTR_ASSERT_NULL(dtr_cart_zip_open(NULL, NULL, 0));
    dtr_cart_zip_close(NULL);

    // A cart file is at most 4 MiB, picture and all: one of that size is read, and found not
    // to be a cart, and one a byte larger is refused before it is read
    data = (char *)SDL_calloc(1, (size_t)CONSOLE_MAX_CART_PACKED_BYTES + 1u);
    DTR_ASSERT_NOT_NULL(data);
    DTR_ASSERT(SDL_SaveFile("test_cart_zip.dithr", data, CONSOLE_MAX_CART_PACKED_BYTES));
    DTR_ASSERT_NULL(dtr_cart_zip_open("test_cart_zip.dithr", why, sizeof(why)));
    DTR_ASSERT_EQ_STR(why, "Not a cart file");
    DTR_ASSERT(SDL_SaveFile("test_cart_zip.dithr", data, CONSOLE_MAX_CART_PACKED_BYTES + 1u));
    SDL_free(data);
    DTR_ASSERT_NULL(dtr_cart_zip_open("test_cart_zip.dithr", why, sizeof(why)));
    DTR_ASSERT_EQ_STR(why, "The cart file is 4.1 MiB; the most a cart file may be is 4 MiB");

#ifndef _WIN32
    // A file that holds more than its size says, as a device does, is refused, not read on
    DTR_ASSERT_NULL(dtr_cart_zip_open("/dev/zero", why, sizeof(why)));
    DTR_ASSERT_EQ_STR(why, "The cart file changed while it was read");
#endif

    (void)SDL_RemovePath("test_cart_zip.dithr");
    DTR_PASS();
}

// ------------------------------------------------------------------
// A cart file the SDK wrote (packages/sdk/test/cart-writer.test.js
// checks its writer still writes this file byte for byte)
// ------------------------------------------------------------------

static void test_sdk_fixture(void)
{
    dtr_cart_zip_t *zip;
    char            why[160];
    char           *data;
    size_t          len;

    zip = dtr_cart_zip_open(DTR_SOURCE_DIR "/tests/fixtures/sdk-cart.dithr", why, sizeof(why));
    if (zip == NULL) {
        printf("    %s\n", why);
    }
    DTR_ASSERT_NOT_NULL(zip);
    DTR_ASSERT_EQ_INT(dtr_cart_zip_count(zip), 4);

    data = (char *)dtr_cart_zip_load(zip, "cart.json", &len);
    DTR_ASSERT_EQ_STR(data, "{\"title\":\"Fixture\",\"code\":\"main.js\",\"cartFormat\":1}\n");
    SDL_free(data);
    data = (char *)dtr_cart_zip_load(zip, "main.js", &len);
    DTR_ASSERT_EQ_STR(data, "globalThis.fixture = 1;\n");
    SDL_free(data);
    // A UTF-8 name, in a folder the archive has no entry for
    data = (char *)dtr_cart_zip_load(zip, "assets/snd/\xc3\xa9.txt", &len);
    DTR_ASSERT_EQ_STR(data, "unicode\n");
    SDL_free(data);
    // A file that gains from it is compressed
    data = (char *)dtr_cart_zip_load(zip, "map.json", &len);
    DTR_ASSERT_EQ_INT(len, 3004);
    DTR_ASSERT(SDL_memcmp(data, "[0,1,2,0,1,2,", 13) == 0);
    DTR_ASSERT_EQ_STR(data + 2995, "0,1,2,0]\n");
    SDL_free(data);

    dtr_cart_zip_close(zip);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("cart_zip");

    DTR_RUN_TEST(test_name_ok);
    DTR_RUN_TEST(test_read_good);
    DTR_RUN_TEST(test_read_empty_and_comment);
    DTR_RUN_TEST(test_refuse_not_zip);
    DTR_RUN_TEST(test_refuse_entry_kinds);
    DTR_RUN_TEST(test_compressed_entries);
    DTR_RUN_TEST(test_picture_in_front);
    DTR_RUN_TEST(test_refuse_bad_headers);
    DTR_RUN_TEST(test_refuse_bad_end_record);
    DTR_RUN_TEST(test_refuse_overlap_and_duplicates);
    DTR_RUN_TEST(test_refuse_over_limits);
    DTR_RUN_TEST(test_damaged_data);
    DTR_RUN_TEST(test_open_file);
    DTR_RUN_TEST(test_sdk_fixture);

    DTR_TEST_END();
}
