/**
 * \file            cart_zip.c
 * \brief           Reading a cart file: a zip archive
 *
 * The reader trusts nothing in the file. It finds the end record, walks the
 * central directory, and checks every entry and its local header before the
 * archive is used. Entries are read from memory, so a check made at open
 * still holds when an entry is read.
 */

#include "cart_zip.h"

#include "console.h"
#include "inflate.h"

#define ZIP_EOCD_SIG     0x06054B50u
#define ZIP_EOCD64_LOC   0x07064B50u
#define ZIP_CENTRAL_SIG  0x02014B50u
#define ZIP_LOCAL_SIG    0x04034B50u
#define ZIP_EOCD_SIZE    22u
#define ZIP_CENTRAL_SIZE 46u
#define ZIP_LOCAL_SIZE   30u
#define ZIP_MAX_COMMENT  0xFFFFu
#define DTR_MIB          ((uint64_t)1024u * 1024u)
// Encrypted, strongly encrypted, or with an encrypted central directory
#define ZIP_FLAGS_ENCRYPTED 0x2041u
#define ZIP_HOST_UNIX       3u
#define ZIP_UNIX_TYPE_MASK  0xF000u
#define ZIP_UNIX_SYMLINK    0xA000u
// How an entry is kept: as it is, or compressed
#define ZIP_METHOD_STORE   0u
#define ZIP_METHOD_DEFLATE 8u

typedef struct prv_entry {
    const char *name; // without a folder's trailing '/'
    uint32_t    data_off;
    uint32_t    packed; // bytes in the file
    uint32_t    size;   // bytes unpacked
    uint32_t    crc;
    uint32_t    start; // local header, for the overlap check
    uint32_t    end;   // just past the data
    bool        is_dir;
    bool        deflated;
} prv_entry_t;

struct dtr_cart_zip {
    const uint8_t *data;
    size_t         len;
    void          *owned; // the file, when opened from a path
    prv_entry_t   *entries;
    int32_t        count;
    char          *names; // every name, each zero-terminated
};

// CRC-32 (IEEE), four bits at a time
static const uint32_t prv_crc_nibble[16] = {
    0x00000000u,
    0x1DB71064u,
    0x3B6E20C8u,
    0x26D930ACu,
    0x76DC4190u,
    0x6B6B51F4u,
    0x4DB26158u,
    0x5005713Cu,
    0xEDB88320u,
    0xF00F9344u,
    0xD6D6A3E8u,
    0xCB61B38Cu,
    0x9B64C2B0u,
    0x86D3D2D4u,
    0xA00AE278u,
    0xBDBDF21Cu,
};

static uint32_t prv_crc32(const uint8_t *data, size_t len)
{
    uint32_t crc = 0xFFFFFFFFu;

    for (size_t idx = 0; idx < len; ++idx) {
        crc ^= data[idx];
        crc = (crc >> 4) ^ prv_crc_nibble[crc & 0x0Fu];
        crc = (crc >> 4) ^ prv_crc_nibble[crc & 0x0Fu];
    }
    return crc ^ 0xFFFFFFFFu;
}

static uint32_t prv_u16(const uint8_t *ptr)
{
    return (uint32_t)ptr[0] | ((uint32_t)ptr[1] << 8);
}

static uint32_t prv_u32(const uint8_t *ptr)
{
    return (uint32_t)ptr[0] | ((uint32_t)ptr[1] << 8) | ((uint32_t)ptr[2] << 16) |
           ((uint32_t)ptr[3] << 24);
}

static void prv_why(char *why, size_t why_size, const char *text, const char *name)
{
    if (why == NULL || why_size == 0) {
        return;
    }
    if (name != NULL) {
        (void)SDL_snprintf(why, why_size, "%s: %s", text, name);
    } else {
        (void)SDL_strlcpy(why, text, why_size);
    }
}

// Names sort ignoring case, then exactly, so names differing only in case sit together
static int prv_name_cmp(const char *lhs, const char *rhs)
{
    int cmp = SDL_strcasecmp(lhs, rhs);

    return cmp != 0 ? cmp : SDL_strcmp(lhs, rhs);
}

static int SDLCALL prv_entry_cmp(const void *lhs, const void *rhs)
{
    return prv_name_cmp(((const prv_entry_t *)lhs)->name, ((const prv_entry_t *)rhs)->name);
}

static int SDLCALL prv_start_cmp(const void *lhs, const void *rhs)
{
    uint32_t left  = ((const prv_entry_t *)lhs)->start;
    uint32_t right = ((const prv_entry_t *)rhs)->start;

    return (left > right) - (left < right);
}

void dtr_cart_zip_default_limits(dtr_cart_zip_limits_t *limits)
{
    limits->max_file    = CONSOLE_MAX_CART_FILE_BYTES;
    limits->max_total   = CONSOLE_MAX_CART_BYTES;
    limits->max_entries = CONSOLE_MAX_CART_ENTRIES;
}

bool dtr_cart_zip_name_ok(const char *name, size_t len)
{
    size_t seg_start = 0;

    if (name == NULL || len == 0 || len > DTR_CART_ZIP_MAX_NAME || name[0] == '/') {
        return false;
    }
    for (size_t idx = 0; idx < len; ++idx) {
        unsigned char chr = (unsigned char)name[idx];

        if (chr < 0x20u || chr == 0x7Fu || chr == ':' || chr == '\\') {
            return false;
        }
        if (chr == '.' && idx + 1 < len && name[idx + 1] == '.') {
            return false;
        }
        if (chr == '/') {
            size_t seg_len = idx - seg_start;

            // No empty segment ("a//b") and no "." segment ("./a", "a/./b")
            if (seg_len == 0 || (seg_len == 1 && name[seg_start] == '.')) {
                return false;
            }
            seg_start = idx + 1;
        }
    }
    // The last segment: empty only for a folder entry's trailing '/'
    return !(len - seg_start == 1 && name[seg_start] == '.');
}

/**
 * \brief           Find the end record: the last one whose comment reaches the file's end
 * \return          Its offset, or -1
 */
static int64_t prv_find_eocd(const uint8_t *data, size_t len)
{
    size_t lowest;
    size_t pos;

    if (len < ZIP_EOCD_SIZE) {
        return -1;
    }
    pos    = len - ZIP_EOCD_SIZE;
    lowest = (pos > ZIP_MAX_COMMENT) ? pos - ZIP_MAX_COMMENT : 0;
    for (;;) {
        if (prv_u32(data + pos) == ZIP_EOCD_SIG &&
            pos + ZIP_EOCD_SIZE + prv_u16(data + pos + 20) == len) {
            return (int64_t)pos;
        }
        if (pos == lowest) {
            return -1;
        }
        --pos;
    }
}

/**
 * \brief           Check one central directory record and its local header
 * \return          false, with \p why set, if the entry is refused
 */
static bool prv_read_entry(const uint8_t *data,
                           uint32_t       cd_off,
                           const uint8_t *rec,
                           prv_entry_t   *entry,
                           char          *name_out,
                           char          *why,
                           size_t         why_size)
{
    uint32_t       made_by = prv_u16(rec + 4);
    uint32_t       flags   = prv_u16(rec + 8);
    uint32_t       method  = prv_u16(rec + 10);
    uint32_t       crc     = prv_u32(rec + 16);
    uint32_t       csize   = prv_u32(rec + 20);
    uint32_t       usize   = prv_u32(rec + 24);
    uint32_t       nlen    = prv_u16(rec + 28);
    uint32_t       disk    = prv_u16(rec + 34);
    uint32_t       attrs   = prv_u32(rec + 38);
    uint32_t       local   = prv_u32(rec + 42);
    const char    *name    = (const char *)(rec + ZIP_CENTRAL_SIZE);
    const uint8_t *lhdr;
    uint64_t       data_off;
    char           shown[DTR_CART_ZIP_MAX_NAME + 1];

    // A name to show in messages, cut short and with nothing unprintable
    SDL_strlcpy(shown, "(unnamed)", sizeof(shown));
    if (nlen > 0) {
        size_t shown_len = SDL_min((size_t)nlen, sizeof(shown) - 1);

        for (size_t idx = 0; idx < shown_len; ++idx) {
            unsigned char chr = (unsigned char)name[idx];

            shown[idx] = (char)chr;
            if (chr < 0x20u || chr == 0x7Fu) {
                shown[idx] = '?';
            }
        }
        shown[shown_len] = '\0';
    }

    if (!dtr_cart_zip_name_ok(name, nlen)) {
        prv_why(why, why_size, "Unsafe entry name", shown);
        return false;
    }
    if ((flags & ZIP_FLAGS_ENCRYPTED) != 0) {
        prv_why(why, why_size, "Encrypted entry", shown);
        return false;
    }
    if (csize == 0xFFFFFFFFu || usize == 0xFFFFFFFFu || local == 0xFFFFFFFFu) {
        prv_why(why, why_size, "Zip64 entries are not supported", shown);
        return false;
    }
    if (method != ZIP_METHOD_STORE && method != ZIP_METHOD_DEFLATE) {
        prv_why(why, why_size, "Unknown compression (export the cart again)", shown);
        return false;
    }
    if ((method == ZIP_METHOD_STORE && csize != usize) || disk != 0) {
        prv_why(why, why_size, "Damaged entry", shown);
        return false;
    }
    if ((made_by >> 8) == ZIP_HOST_UNIX &&
        ((attrs >> 16) & ZIP_UNIX_TYPE_MASK) == ZIP_UNIX_SYMLINK) {
        prv_why(why, why_size, "Symbolic link", shown);
        return false;
    }

    // The local header must sit before the central directory and agree with it
    if ((uint64_t)local + ZIP_LOCAL_SIZE > cd_off) {
        prv_why(why, why_size, "Entry outside the file", shown);
        return false;
    }
    lhdr     = data + local;
    data_off = (uint64_t)local + ZIP_LOCAL_SIZE + prv_u16(lhdr + 26) + prv_u16(lhdr + 28);
    if (prv_u32(lhdr) != ZIP_LOCAL_SIG || prv_u16(lhdr + 8) != method ||
        (prv_u16(lhdr + 6) & ZIP_FLAGS_ENCRYPTED) != 0 || prv_u16(lhdr + 26) != nlen ||
        data_off + csize > cd_off || SDL_memcmp(lhdr + ZIP_LOCAL_SIZE, name, (size_t)nlen) != 0) {
        prv_why(why, why_size, "Damaged entry", shown);
        return false;
    }

    entry->is_dir = name[nlen - 1] == '/';
    if (entry->is_dir) {
        --nlen;
        if (usize != 0 || csize != 0) {
            prv_why(why, why_size, "Damaged entry", shown);
            return false;
        }
    }
    SDL_memcpy(name_out, name, (size_t)nlen);
    name_out[nlen]  = '\0';
    entry->name     = name_out;
    entry->data_off = (uint32_t)data_off;
    entry->packed   = csize;
    entry->size     = usize;
    entry->deflated = method == ZIP_METHOD_DEFLATE;
    entry->crc      = crc;
    entry->start    = local;
    entry->end      = (uint32_t)(data_off + csize);
    return true;
}

/**
 * \brief           Find an entry whose name matches, ignoring case
 */
static const prv_entry_t *prv_find_folded(const dtr_cart_zip_t *zip, const char *name)
{
    int32_t low  = 0;
    int32_t high = zip->count - 1;

    // Sorted ignoring case first, so a match ignoring case is found by halving
    while (low <= high) {
        int32_t mid = low + ((high - low) / 2);
        int     cmp = SDL_strcasecmp(name, zip->entries[mid].name);

        if (cmp == 0) {
            return &zip->entries[mid];
        }
        if (cmp < 0) {
            high = mid - 1;
        } else {
            low = mid + 1;
        }
    }
    return NULL;
}

/**
 * \brief           Check the folders entries' paths go through, against each
 *                  other and the entries: no folder may be a file too ("a" and
 *                  "a/b"), nor be spelt two ways ("A/x" and "a/y")
 *
 * Entries must be sorted (prv_entry_cmp).
 */
static bool prv_check_folders(const dtr_cart_zip_t *zip, char *why, size_t why_size)
{
    char folder[DTR_CART_ZIP_MAX_NAME + 1];

    for (int32_t idx = 0; idx < zip->count; ++idx) {
        const char *name = zip->entries[idx].name;

        for (size_t at = 0; name[at] != '\0'; ++at) {
            const prv_entry_t *same;

            if (name[at] != '/') {
                continue;
            }
            SDL_memcpy(folder, name, at);
            folder[at] = '\0';
            // Any entry of that name ignoring case: a file, or the folder's own
            // entry spelt another way
            same = prv_find_folded(zip, folder);
            if (same != NULL && (!same->is_dir || SDL_strcmp(same->name, folder) != 0)) {
                prv_why(why, why_size, "A file and a folder share a name", folder);
                return false;
            }
            // Another entry under the folder spelt another way: the entries
            // just before and after this one hold the nearest names
            for (int32_t near = idx - 1; near <= idx + 1; near += 2) {
                const char *other;

                if (near < 0 || near >= zip->count) {
                    continue;
                }
                other = zip->entries[near].name;
                if (SDL_strncasecmp(other, folder, at) == 0 && other[at] == '/' &&
                    SDL_strncmp(other, folder, at) != 0) {
                    prv_why(why, why_size, "A folder spelt two ways", folder);
                    return false;
                }
            }
        }
    }
    return true;
}

/**
 * \brief           Check the entries after they are read: overlaps and duplicates
 */
static bool prv_check_entries(dtr_cart_zip_t *zip, char *why, size_t why_size)
{
    // Each entry's local header and data must not overlap the next one's
    SDL_qsort(zip->entries, (size_t)zip->count, sizeof(prv_entry_t), prv_start_cmp);
    for (int32_t idx = 1; idx < zip->count; ++idx) {
        if (zip->entries[idx].start < zip->entries[idx - 1].end) {
            prv_why(why, why_size, "Entries overlap", zip->entries[idx].name);
            return false;
        }
    }

    // Names, also those differing only in case: a folder can't hold both everywhere
    SDL_qsort(zip->entries, (size_t)zip->count, sizeof(prv_entry_t), prv_entry_cmp);
    for (int32_t idx = 1; idx < zip->count; ++idx) {
        if (SDL_strcasecmp(zip->entries[idx].name, zip->entries[idx - 1].name) == 0) {
            prv_why(why, why_size, "Duplicate entry", zip->entries[idx].name);
            return false;
        }
    }
    return prv_check_folders(zip, why, why_size);
}

dtr_cart_zip_t *dtr_cart_zip_open_mem(const void                  *data,
                                      size_t                       len,
                                      const dtr_cart_zip_limits_t *limits,
                                      char                        *why,
                                      size_t                       why_size)
{
    // What a PNG picture starts with
    static const uint8_t  png[] = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    const uint8_t        *bytes = (const uint8_t *)data;
    dtr_cart_zip_limits_t lim;
    dtr_cart_zip_t       *zip;
    int64_t               eocd;
    uint32_t              count;
    uint32_t              cd_size;
    uint32_t              cd_off;
    uint64_t              total;
    uint32_t              pos;
    char                 *name_at;

    prv_why(why, why_size, "Not a cart file", NULL);
    if (limits != NULL) {
        lim = *limits;
    } else {
        dtr_cart_zip_default_limits(&lim);
    }
    if (bytes == NULL || len > 0xFFFFFFFFu) {
        return NULL;
    }
    eocd = prv_find_eocd(bytes, len);
    if (eocd < 0) {
        if (len >= sizeof(png) && SDL_memcmp(bytes, png, sizeof(png)) == 0) {
            prv_why(why,
                    why_size,
                    "The picture has no cart in it. Many sites and chat programs remove it "
                    "when they save a picture again: get the original file",
                    NULL);
        }
        return NULL;
    }
    if (eocd >= 20 && prv_u32(bytes + eocd - 20) == ZIP_EOCD64_LOC) {
        prv_why(why, why_size, "Zip64 archives are not supported", NULL);
        return NULL;
    }
    count   = prv_u16(bytes + eocd + 10);
    cd_size = prv_u32(bytes + eocd + 12);
    cd_off  = prv_u32(bytes + eocd + 16);
    if (prv_u16(bytes + eocd + 4) != 0 || prv_u16(bytes + eocd + 6) != 0 ||
        prv_u16(bytes + eocd + 8) != count) {
        prv_why(why, why_size, "Archives split over several files are not supported", NULL);
        return NULL;
    }
    // The directory ends where the end record starts, and says so
    if ((uint64_t)cd_off + cd_size != (uint64_t)eocd) {
        prv_why(why, why_size, "Damaged cart file", NULL);
        return NULL;
    }
    if (count > lim.max_entries) {
        prv_why(why, why_size, "Too many entries", NULL);
        return NULL;
    }

    zip = (dtr_cart_zip_t *)DTR_CALLOC(1, sizeof(dtr_cart_zip_t));
    if (zip == NULL) {
        return NULL;
    }
    zip->data = bytes;
    zip->len  = len;
    if (count > 0) {
        zip->entries = (prv_entry_t *)DTR_CALLOC(count, sizeof(prv_entry_t));
        // Names fit in the directory they come from, which is inside the file
        zip->names = (char *)DTR_MALLOC((size_t)cd_size + 1);
        if (zip->entries == NULL || zip->names == NULL) {
            dtr_cart_zip_close(zip);
            return NULL;
        }
    }

    total   = 0;
    pos     = cd_off;
    name_at = zip->names;
    for (uint32_t idx = 0; idx < count; ++idx) {
        const uint8_t *rec = bytes + pos;
        uint64_t       rec_end;

        if ((uint64_t)pos + ZIP_CENTRAL_SIZE > (uint64_t)eocd || prv_u32(rec) != ZIP_CENTRAL_SIG) {
            prv_why(why, why_size, "Damaged cart file", NULL);
            dtr_cart_zip_close(zip);
            return NULL;
        }
        rec_end = (uint64_t)pos + ZIP_CENTRAL_SIZE + prv_u16(rec + 28) + prv_u16(rec + 30) +
                  prv_u16(rec + 32);
        if (rec_end > (uint64_t)eocd) {
            prv_why(why, why_size, "Damaged cart file", NULL);
            dtr_cart_zip_close(zip);
            return NULL;
        }
        if (!prv_read_entry(bytes, cd_off, rec, &zip->entries[idx], name_at, why, why_size)) {
            dtr_cart_zip_close(zip);
            return NULL;
        }
        name_at += SDL_strlen(name_at) + 1;
        ++zip->count;

        if (zip->entries[idx].size > lim.max_file) {
            prv_why(why, why_size, "Entry too large", zip->entries[idx].name);
            dtr_cart_zip_close(zip);
            return NULL;
        }
        total += zip->entries[idx].size;
        if (total > lim.max_total) {
            prv_why(why, why_size, "Cart too large unpacked", NULL);
            dtr_cart_zip_close(zip);
            return NULL;
        }
        pos = (uint32_t)rec_end;
    }
    // The records fill the directory: nothing hides between them and the end record
    if ((uint64_t)pos != (uint64_t)eocd) {
        prv_why(why, why_size, "Damaged cart file", NULL);
        dtr_cart_zip_close(zip);
        return NULL;
    }
    if (!prv_check_entries(zip, why, why_size)) {
        dtr_cart_zip_close(zip);
        return NULL;
    }
    prv_why(why, why_size, "", NULL);
    return zip;
}

dtr_cart_zip_t *dtr_cart_zip_open(const char *path, char *why, size_t why_size)
{
    dtr_cart_zip_t *zip;
    SDL_IOStream   *io;
    Sint64          length;
    uint64_t        tenths;
    uint8_t        *file;
    size_t          len;
    size_t          got;

    prv_why(why, why_size, "Cannot read the cart file", NULL);
    if (path == NULL) {
        return NULL;
    }
    io = SDL_IOFromFile(path, "rb");
    if (io == NULL) {
        return NULL;
    }
    // A cart file is kept small enough to download, attach and share, picture and all
    length = SDL_GetIOSize(io);
    if (length < 0 || (uint64_t)length > (uint64_t)CONSOLE_MAX_CART_PACKED_BYTES) {
        if (length >= 0 && why != NULL && why_size > 0) {
            // In tenths of a MiB, rounded up, so a file just over the cap doesn't show as 4.0
            tenths = ((uint64_t)length * 10u + (DTR_MIB - 1u)) / DTR_MIB;
            (void)SDL_snprintf(why,
                               why_size,
                               "The cart file is %u.%u MiB; the most a cart file may be is %u MiB",
                               (unsigned)(tenths / 10u),
                               (unsigned)(tenths % 10u),
                               (unsigned)((uint64_t)CONSOLE_MAX_CART_PACKED_BYTES / DTR_MIB));
        }
        (void)SDL_CloseIO(io);
        return NULL;
    }
    // Read no more than it said it holds, and one byte to see that it holds no more: a file
    // that grew, or a device with no size, can't get past the cap
    len  = (size_t)length;
    file = (uint8_t *)SDL_malloc(len + 1u);
    if (file == NULL) {
        (void)SDL_CloseIO(io);
        return NULL;
    }
    got = 0;
    while (got <= len) {
        size_t step = SDL_ReadIO(io, file + got, len + 1u - got);

        if (step == 0) {
            break;
        }
        got += step;
    }
    if (SDL_GetIOStatus(io) == SDL_IO_STATUS_ERROR || got != len) {
        if (got > len) {
            prv_why(why, why_size, "The cart file changed while it was read", NULL);
        }
        (void)SDL_CloseIO(io);
        SDL_free(file);
        return NULL;
    }
    (void)SDL_CloseIO(io);
    zip = dtr_cart_zip_open_mem(file, len, NULL, why, why_size);
    if (zip == NULL) {
        SDL_free(file);
        return NULL;
    }
    zip->owned = file;
    return zip;
}

void dtr_cart_zip_close(dtr_cart_zip_t *zip)
{
    if (zip == NULL) {
        return;
    }
    SDL_free(zip->owned);
    DTR_FREE(zip->entries);
    DTR_FREE(zip->names);
    DTR_FREE(zip);
}

static const prv_entry_t *prv_find(const dtr_cart_zip_t *zip, const char *name)
{
    int32_t low  = 0;
    int32_t high = zip->count - 1;

    while (low <= high) {
        int32_t mid = low + ((high - low) / 2);
        int     cmp = prv_name_cmp(name, zip->entries[mid].name);

        if (cmp == 0) {
            return &zip->entries[mid];
        }
        if (cmp < 0) {
            high = mid - 1;
        } else {
            low = mid + 1;
        }
    }
    return NULL;
}

bool dtr_cart_zip_has(const dtr_cart_zip_t *zip, const char *name)
{
    const prv_entry_t *entry;

    if (zip == NULL || name == NULL) {
        return false;
    }
    entry = prv_find(zip, name);
    return entry != NULL && !entry->is_dir;
}

void *dtr_cart_zip_load(const dtr_cart_zip_t *zip, const char *name, size_t *size)
{
    const prv_entry_t *entry;
    uint8_t           *out;
    bool               good;

    if (size != NULL) {
        *size = 0;
    }
    if (zip == NULL || name == NULL) {
        return NULL;
    }
    entry = prv_find(zip, name);
    if (entry == NULL || entry->is_dir) {
        return NULL;
    }
    // The size it says it has was checked against the limits when the file was opened
    out = (uint8_t *)SDL_malloc((size_t)entry->size + 1);
    if (out == NULL) {
        return NULL;
    }
    good = true;
    if (entry->deflated) {
        good = dtr_inflate(zip->data + entry->data_off, entry->packed, out, entry->size);
    } else {
        SDL_memcpy(out, zip->data + entry->data_off, entry->size);
    }
    if (!good || prv_crc32(out, entry->size) != entry->crc) {
        SDL_LogError(SDL_LOG_CATEGORY_APPLICATION, "Damaged entry in the cart file: %s", name);
        SDL_free(out);
        return NULL;
    }
    out[entry->size] = 0;
    if (size != NULL) {
        *size = entry->size;
    }
    return out;
}

int32_t dtr_cart_zip_count(const dtr_cart_zip_t *zip)
{
    return zip != NULL ? zip->count : 0;
}

const char *dtr_cart_zip_name(const dtr_cart_zip_t *zip, int32_t index, bool *is_dir)
{
    if (zip == NULL || index < 0 || index >= zip->count) {
        return NULL;
    }
    if (is_dir != NULL) {
        *is_dir = zip->entries[index].is_dir;
    }
    return zip->entries[index].name;
}

// ------------------------------------------------------------------
// Listing a folder
// ------------------------------------------------------------------

typedef struct prv_item {
    const char *text; // part of an entry's name, not zero-terminated
    size_t      len;
} prv_item_t;

// Add an item; \p slots was counted to hold every item, so the check never drops one
static void prv_push(prv_item_t *items, size_t slots, size_t *used, const char *text, size_t len)
{
    if (*used < slots) {
        items[*used].text = text;
        items[*used].len  = len;
        ++*used;
    }
}

static int SDLCALL prv_item_cmp(const void *lhs, const void *rhs)
{
    const prv_item_t *left  = (const prv_item_t *)lhs;
    const prv_item_t *right = (const prv_item_t *)rhs;
    int               cmp   = SDL_memcmp(left->text, right->text, SDL_min(left->len, right->len));

    if (cmp != 0) {
        return cmp;
    }
    return (left->len > right->len) - (left->len < right->len);
}

char **dtr_cart_zip_list(const dtr_cart_zip_t *zip, const char *dir, bool dirs_only, int32_t *count)
{
    prv_item_t *items;
    size_t      dir_len;
    size_t      slots;
    size_t      used;
    size_t      kept;
    size_t      bytes;
    char      **out;
    char       *text;

    if (count != NULL) {
        *count = 0;
    }
    if (zip == NULL || dir == NULL) {
        return NULL;
    }
    dir_len = SDL_strlen(dir);
    while (dir_len > 0 && dir[dir_len - 1] == '/') {
        --dir_len;
    }

    // Each entry adds itself and the folders above it: at most one item per '/'
    slots = 1;
    for (int32_t idx = 0; idx < zip->count; ++idx) {
        slots += 1;
        for (const char *chr = zip->entries[idx].name; *chr != '\0'; ++chr) {
            slots += (*chr == '/') ? 1 : 0;
        }
    }
    items = (prv_item_t *)DTR_MALLOC(slots * sizeof(prv_item_t));
    if (items == NULL) {
        return NULL;
    }

    used = 0;
    for (int32_t idx = 0; idx < zip->count; ++idx) {
        const prv_entry_t *entry = &zip->entries[idx];
        const char        *rel   = entry->name;
        size_t             rel_len;
        bool               nested;

        if (dir_len > 0) {
            if (SDL_strncmp(rel, dir, dir_len) != 0 || rel[dir_len] != '/') {
                continue;
            }
            rel += dir_len + 1;
        }
        rel_len = SDL_strlen(rel);
        nested  = false;
        for (size_t at = 0; at < rel_len; ++at) {
            if (rel[at] == '/') {
                prv_push(items, slots, &used, rel, at);
                nested = true;
                if (dirs_only) {
                    break;
                }
            }
        }
        if (!dirs_only || (entry->is_dir && !nested)) {
            prv_push(items, slots, &used, rel, rel_len);
        }
    }

    // Sorted, each name once
    SDL_qsort(items, used, sizeof(prv_item_t), prv_item_cmp);
    kept  = 0;
    bytes = 0;
    for (size_t idx = 0; idx < used; ++idx) {
        if (kept == 0 || prv_item_cmp(&items[kept - 1], &items[idx]) != 0) {
            items[kept] = items[idx];
            bytes += items[idx].len + 1;
            ++kept;
        }
    }

    out = (char **)SDL_malloc((kept + 1) * sizeof(char *) + bytes);
    if (out != NULL) {
        text = (char *)(out + kept + 1);
        for (size_t idx = 0; idx < kept; ++idx) {
            out[idx] = text;
            SDL_memcpy(text, items[idx].text, items[idx].len);
            text[items[idx].len] = '\0';
            text += items[idx].len + 1;
        }
        out[kept] = NULL;
        if (count != NULL) {
            *count = (int32_t)kept;
        }
    }
    DTR_FREE(items);
    return out;
}
