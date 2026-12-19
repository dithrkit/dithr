/**
 * \file            inflate.c
 * \brief           Decompressing deflate data (RFC 1951), for cart files
 *
 * It accepts and refuses what zlib does: the SDK's reader uses zlib, and the
 * two must agree on which cart files are good.
 */

#include "inflate.h"

#define INF_MAX_BITS  15  // longest code
#define INF_MAX_LIT   286 // literal, end-of-block and length codes a block may define
#define INF_MAX_DIST  30  // distance codes a block may define
#define INF_FIX_LIT   288 // codes of a fixed block; the last two are never valid
#define INF_FAST_BITS 9   // codes up to this long are looked up in one step
#define INF_FAST_SIZE (1u << INF_FAST_BITS)
#define INF_END       256 // the end-of-block symbol

typedef struct prv_stream {
    const uint8_t *src;
    size_t         src_len;
    size_t         src_pos;
    uint64_t       bits; // read ahead, the next one lowest
    uint32_t       bit_count;
    uint8_t       *dst;
    size_t         dst_len;
    size_t         dst_pos;
} prv_stream_t;

typedef struct prv_codes {
    uint16_t count[INF_MAX_BITS + 1]; // codes of each length
    uint16_t symbol[INF_FIX_LIT];     // symbols in the order of their codes
    uint16_t fast[INF_FAST_SIZE];     // by the next bits: symbol << 4 | length, or 0
} prv_codes_t;

// Read ahead as far as fits; what is past the end of the data reads as zeros
static void prv_refill(prv_stream_t *str)
{
    while (str->bit_count <= 56 && str->src_pos < str->src_len) {
        str->bits |= (uint64_t)str->src[str->src_pos] << str->bit_count;
        str->bit_count += 8;
        ++str->src_pos;
    }
}

/**
 * \brief           Take up to 16 bits
 * \return          false when there are not that many left
 */
static bool prv_take(prv_stream_t *str, uint32_t count, uint32_t *out)
{
    if (str->bit_count < count) {
        prv_refill(str);
        if (str->bit_count < count) {
            return false;
        }
    }
    *out = (uint32_t)(str->bits & ((1u << count) - 1u));
    str->bits >>= count;
    str->bit_count -= count;
    return true;
}

/**
 * \brief           Work out the codes from their lengths
 * \param[in]       lengths: Bits in each symbol's code, 0 for a symbol not used
 * \param[in]       single_ok: Whether one code alone, of one bit, is allowed
 * \return          false if no set of codes has those lengths
 */
static bool
prv_make_codes(prv_codes_t *codes, const uint8_t *lengths, uint32_t count, bool single_ok)
{
    uint32_t start[INF_MAX_BITS + 2];
    uint32_t next[INF_MAX_BITS + 1];
    uint32_t code;
    uint32_t used;
    int32_t  left;

    for (uint32_t len = 0; len <= INF_MAX_BITS; ++len) {
        codes->count[len] = 0;
    }
    for (uint32_t idx = 0; idx < INF_FAST_SIZE; ++idx) {
        codes->fast[idx] = 0;
    }
    for (uint32_t sym = 0; sym < count; ++sym) {
        ++codes->count[lengths[sym]];
    }
    used            = count - codes->count[0];
    codes->count[0] = 0;

    // The codes must fill the tree: none too many, and none missing
    left = 1;
    for (uint32_t len = 1; len <= INF_MAX_BITS; ++len) {
        left = left * 2 - (int32_t)codes->count[len];
        if (left < 0) {
            return false;
        }
    }
    if (left > 0 && used > 0 && !(single_ok && used == 1 && codes->count[1] == 1)) {
        return false;
    }

    code     = 0;
    start[1] = 0;
    for (uint32_t len = 1; len <= INF_MAX_BITS; ++len) {
        next[len]      = code;
        code           = (code + codes->count[len]) << 1;
        start[len + 1] = start[len] + codes->count[len];
    }
    for (uint32_t sym = 0; sym < count; ++sym) {
        uint32_t len = lengths[sym];
        uint32_t turned;

        if (len == 0) {
            continue;
        }
        codes->symbol[start[len]] = (uint16_t)sym;
        ++start[len];
        code = next[len];
        ++next[len];
        if (len > INF_FAST_BITS) {
            continue;
        }
        // Codes are sent from their highest bit, and the next bit is our lowest
        turned = 0;
        for (uint32_t bit = 0; bit < len; ++bit) {
            turned |= ((code >> bit) & 1u) << (len - 1 - bit);
        }
        for (uint32_t idx = turned; idx < INF_FAST_SIZE; idx += 1u << len) {
            codes->fast[idx] = (uint16_t)((sym << 4) | len);
        }
    }
    return true;
}

/**
 * \brief           Read one symbol
 * \return          false for a code that is not in the set, or at the end of the data
 */
static bool prv_symbol(prv_stream_t *str, const prv_codes_t *codes, uint32_t *out)
{
    uint32_t entry;
    uint32_t code;
    uint32_t first;
    uint32_t index;

    if (str->bit_count < INF_MAX_BITS) {
        prv_refill(str);
    }
    entry = codes->fast[str->bits & (INF_FAST_SIZE - 1u)];
    if (entry != 0) {
        uint32_t len = entry & 15u;

        if (len > str->bit_count) {
            return false;
        }
        str->bits >>= len;
        str->bit_count -= len;
        *out = entry >> 4;
        return true;
    }

    // Codes of one length are consecutive numbers: go up a length at a time
    code  = 0;
    first = 0;
    index = 0;
    for (uint32_t len = 1; len <= INF_MAX_BITS && len <= str->bit_count; ++len) {
        uint32_t count = codes->count[len];

        code |= (uint32_t)(str->bits >> (len - 1)) & 1u;
        if (code - first < count) {
            str->bits >>= len;
            str->bit_count -= len;
            *out = codes->symbol[index + (code - first)];
            return true;
        }
        index += count;
        first = (first + count) << 1;
        code <<= 1;
    }
    return false;
}

// A block kept as it is
static bool prv_stored_block(prv_stream_t *str)
{
    uint32_t rest;
    uint32_t len;
    uint32_t check;

    // It starts at a whole byte
    if (!prv_take(str, str->bit_count & 7u, &rest) || !prv_take(str, 16, &len) ||
        !prv_take(str, 16, &check) || len != (check ^ 0xFFFFu) ||
        len > str->dst_len - str->dst_pos) {
        return false;
    }
    while (len > 0) {
        uint32_t byte;

        if (!prv_take(str, 8, &byte)) {
            return false;
        }
        str->dst[str->dst_pos] = (uint8_t)byte;
        ++str->dst_pos;
        --len;
    }
    return true;
}

/**
 * \brief           Copy bytes already written, for a length symbol just read
 */
static bool prv_copy(prv_stream_t *str, const prv_codes_t *dist_codes, uint32_t sym)
{
    static const uint16_t len_base[29]  = {3,  4,  5,  6,   7,   8,   9,   10,  11, 13,
                                           15, 17, 19, 23,  27,  31,  35,  43,  51, 59,
                                           67, 83, 99, 115, 131, 163, 195, 227, 258};
    static const uint8_t  len_extra[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2,
                                           2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0};
    static const uint16_t dist_base[30] = {
        1,   2,   3,   4,   5,   7,    9,    13,   17,   25,   33,   49,   65,    97,    129,
        193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
    uint32_t extra;
    uint32_t len;
    uint32_t dist;

    sym -= INF_END + 1;
    if (sym >= 29 || !prv_take(str, len_extra[sym], &extra)) {
        return false;
    }
    len = len_base[sym] + extra;
    if (!prv_symbol(str, dist_codes, &sym) || sym >= INF_MAX_DIST ||
        !prv_take(str, sym < 4 ? 0 : sym / 2 - 1, &extra)) {
        return false;
    }
    dist = dist_base[sym] + extra;
    if (dist > str->dst_pos || len > str->dst_len - str->dst_pos) {
        return false;
    }
    // A byte at a time: the two can overlap, which repeats what is there
    for (uint32_t idx = 0; idx < len; ++idx) {
        str->dst[str->dst_pos] = str->dst[str->dst_pos - dist];
        ++str->dst_pos;
    }
    return true;
}

static bool prv_coded_block(prv_stream_t *str, const prv_codes_t *lits, const prv_codes_t *dists)
{
    for (;;) {
        uint32_t sym;

        if (!prv_symbol(str, lits, &sym)) {
            return false;
        }
        if (sym == INF_END) {
            return true;
        }
        if (sym < INF_END) {
            if (str->dst_pos >= str->dst_len) {
                return false;
            }
            str->dst[str->dst_pos] = (uint8_t)sym;
            ++str->dst_pos;
        } else if (!prv_copy(str, dists, sym)) {
            return false;
        }
    }
}

static bool prv_fixed_block(prv_stream_t *str, prv_codes_t *lits, prv_codes_t *dists)
{
    uint8_t lengths[INF_FIX_LIT];

    for (uint32_t sym = 0; sym < INF_FIX_LIT; ++sym) {
        lengths[sym] = sym < 144 ? 8 : sym < 256 ? 9 : sym < 280 ? 7 : 8;
    }
    (void)prv_make_codes(lits, lengths, INF_FIX_LIT, false);
    // Two codes more than are used, which fill the tree
    for (uint32_t sym = 0; sym < 32; ++sym) {
        lengths[sym] = 5;
    }
    (void)prv_make_codes(dists, lengths, 32, false);
    return prv_coded_block(str, lits, dists);
}

// A block that starts with its own codes, as lengths that are compressed too
static bool prv_dynamic_block(prv_stream_t *str, prv_codes_t *lits, prv_codes_t *dists)
{
    static const uint8_t order[19] = {
        16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
    uint8_t  lengths[INF_MAX_LIT + INF_MAX_DIST];
    uint32_t lit_count;
    uint32_t dist_count;
    uint32_t len_count;
    uint32_t at;

    if (!prv_take(str, 5, &lit_count) || !prv_take(str, 5, &dist_count) ||
        !prv_take(str, 4, &len_count)) {
        return false;
    }
    lit_count += 257;
    dist_count += 1;
    len_count += 4;
    if (lit_count > INF_MAX_LIT || dist_count > INF_MAX_DIST) {
        return false;
    }

    for (at = 0; at < 19; ++at) {
        uint32_t len = 0;

        if (at < len_count && !prv_take(str, 3, &len)) {
            return false;
        }
        lengths[order[at]] = (uint8_t)len;
    }
    if (!prv_make_codes(lits, lengths, 19, false)) {
        return false;
    }

    at = 0;
    while (at < lit_count + dist_count) {
        uint32_t sym;
        uint32_t repeat;
        uint8_t  len = 0;

        if (!prv_symbol(str, lits, &sym)) {
            return false;
        }
        if (sym < 16) {
            lengths[at] = (uint8_t)sym;
            ++at;
            continue;
        }
        if (sym == 16) {
            // The length before, again
            if (at == 0 || !prv_take(str, 2, &repeat)) {
                return false;
            }
            len = lengths[at - 1];
            repeat += 3;
        } else {
            if (!prv_take(str, sym == 17 ? 3 : 7, &repeat)) {
                return false;
            }
            repeat += sym == 17 ? 3 : 11;
        }
        if (repeat > lit_count + dist_count - at) {
            return false;
        }
        while (repeat > 0) {
            lengths[at] = len;
            ++at;
            --repeat;
        }
    }
    // With no code for its end, the block would have none
    if (lengths[INF_END] == 0 || !prv_make_codes(lits, lengths, lit_count, true) ||
        !prv_make_codes(dists, lengths + lit_count, dist_count, true)) {
        return false;
    }
    return prv_coded_block(str, lits, dists);
}

bool dtr_inflate(const uint8_t *src, size_t src_len, uint8_t *dst, size_t dst_len)
{
    prv_stream_t str;
    prv_codes_t  lits;
    prv_codes_t  dists;
    uint32_t     last;

    str.src       = src;
    str.src_len   = src_len;
    str.src_pos   = 0;
    str.bits      = 0;
    str.bit_count = 0;
    str.dst       = dst;
    str.dst_len   = dst_len;
    str.dst_pos   = 0;

    do {
        uint32_t kind;
        bool     good;

        if (!prv_take(&str, 1, &last) || !prv_take(&str, 2, &kind)) {
            return false;
        }
        if (kind == 0) {
            good = prv_stored_block(&str);
        } else if (kind == 1) {
            good = prv_fixed_block(&str, &lits, &dists);
        } else {
            good = kind == 2 && prv_dynamic_block(&str, &lits, &dists);
        }
        if (!good) {
            return false;
        }
    } while (last == 0);

    // All of the output, and all of the input but the bits that fill its last byte
    return str.dst_pos == dst_len && str.src_pos == src_len && str.bit_count < 8;
}
