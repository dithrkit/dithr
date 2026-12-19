/**
 * \file            test_zip_writer.h
 * \brief           A small zip writer for tests, with knobs
 *                  for writing the hostile archives a cart file reader refuses
 */

#ifndef DTR_TEST_ZIP_WRITER_H
#define DTR_TEST_ZIP_WRITER_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef struct tzip_entry {
    const char *name;
    const void *data;
    uint32_t    size;
    const void *packed;   // what the file holds for data, or NULL for data itself
    uint32_t    psize;    // size of packed
    uint16_t    method;   // 0, stored, unless a test wants another
    uint16_t    flags;    // general purpose flags, in both headers
    uint16_t    made_by;  // "version made by"; 3 << 8 for Unix
    uint32_t    ext_attr; // external attributes
    bool        bad_crc;  // write a CRC that doesn't match the data
    int32_t     local_of; // 1 + the index of the entry whose data holds this one's header
} tzip_entry_t;

typedef struct tzip_layout {
    size_t  local_off[16];
    size_t  data_off[16];
    size_t  central_off[16];
    size_t  cd_off;
    size_t  eocd_off;
    size_t  len;
    int32_t count;
} tzip_layout_t;

static inline uint32_t tzip_crc32(const void *data, size_t len)
{
    const uint8_t *bytes = (const uint8_t *)data;
    uint32_t       crc   = 0xFFFFFFFFu;

    for (size_t idx = 0; idx < len; ++idx) {
        crc ^= bytes[idx];
        for (int bit = 0; bit < 8; ++bit) {
            crc = (crc >> 1) ^ (0xEDB88320u & (0u - (crc & 1u)));
        }
    }
    return crc ^ 0xFFFFFFFFu;
}

static inline void tzip_u16(uint8_t *out, size_t *pos, uint32_t val)
{
    out[(*pos)++] = (uint8_t)(val & 0xFFu);
    out[(*pos)++] = (uint8_t)((val >> 8) & 0xFFu);
}

static inline void tzip_u32(uint8_t *out, size_t *pos, uint32_t val)
{
    tzip_u16(out, pos, val & 0xFFFFu);
    tzip_u16(out, pos, val >> 16);
}

static inline void tzip_put_u32(uint8_t *out, size_t at, uint32_t val)
{
    tzip_u32(out, &at, val);
}

static inline void tzip_put_u16(uint8_t *out, size_t at, uint32_t val)
{
    tzip_u16(out, &at, val);
}

// Bytes an entry takes in the file
static inline uint32_t tzip_packed(const tzip_entry_t *ent)
{
    return ent->packed != NULL ? ent->psize : ent->size;
}

/**
 * \brief           Write a local header and its name, as an entry starts
 */
static inline void tzip_local(uint8_t *out, size_t *pos, const tzip_entry_t *ent, uint32_t crc)
{
    size_t nlen = strlen(ent->name);

    tzip_u32(out, pos, 0x04034B50u);
    tzip_u16(out, pos, 10);
    tzip_u16(out, pos, ent->flags);
    tzip_u16(out, pos, ent->method);
    tzip_u16(out, pos, 0);
    tzip_u16(out, pos, 0);
    tzip_u32(out, pos, crc);
    tzip_u32(out, pos, tzip_packed(ent));
    tzip_u32(out, pos, ent->size);
    tzip_u16(out, pos, (uint32_t)nlen);
    tzip_u16(out, pos, 0);
    memcpy(out + *pos, ent->name, nlen);
    *pos += nlen;
}

/**
 * \brief           Write an archive of up to 16 entries into \p out
 * \return          Its length, or 0 if it doesn't fit
 */
static inline size_t
tzip_build(const tzip_entry_t *ents, int32_t count, uint8_t *out, size_t cap, tzip_layout_t *layout)
{
    size_t   pos = 0;
    size_t   need;
    uint32_t crcs[16];

    need = 22;
    for (int32_t idx = 0; idx < count; ++idx) {
        need += 30 + 46 + (2 * strlen(ents[idx].name)) + tzip_packed(&ents[idx]);
    }
    if (count > 16 || need > cap) {
        return 0;
    }
    memset(layout, 0, sizeof(*layout));
    layout->count = count;

    for (int32_t idx = 0; idx < count; ++idx) {
        crcs[idx] = tzip_crc32(ents[idx].data, ents[idx].size) ^ (ents[idx].bad_crc ? 1u : 0u);
        layout->local_off[idx] = pos;
        tzip_local(out, &pos, &ents[idx], crcs[idx]);
        layout->data_off[idx] = pos;
        if (tzip_packed(&ents[idx]) > 0) {
            memcpy(out + pos,
                   ents[idx].packed != NULL ? ents[idx].packed : ents[idx].data,
                   tzip_packed(&ents[idx]));
        }
        pos += tzip_packed(&ents[idx]);
    }

    layout->cd_off = pos;
    for (int32_t idx = 0; idx < count; ++idx) {
        size_t nlen  = strlen(ents[idx].name);
        size_t local = layout->local_off[idx];

        if (ents[idx].local_of > 0) {
            local = layout->data_off[ents[idx].local_of - 1];
        }
        layout->central_off[idx] = pos;
        tzip_u32(out, &pos, 0x02014B50u);
        tzip_u16(out, &pos, ents[idx].made_by);
        tzip_u16(out, &pos, 10);
        tzip_u16(out, &pos, ents[idx].flags);
        tzip_u16(out, &pos, ents[idx].method);
        tzip_u16(out, &pos, 0);
        tzip_u16(out, &pos, 0);
        tzip_u32(out, &pos, crcs[idx]);
        tzip_u32(out, &pos, tzip_packed(&ents[idx]));
        tzip_u32(out, &pos, ents[idx].size);
        tzip_u16(out, &pos, (uint32_t)nlen);
        tzip_u16(out, &pos, 0);
        tzip_u16(out, &pos, 0);
        tzip_u16(out, &pos, 0);
        tzip_u16(out, &pos, 0);
        tzip_u32(out, &pos, ents[idx].ext_attr);
        tzip_u32(out, &pos, (uint32_t)local);
        memcpy(out + pos, ents[idx].name, nlen);
        pos += nlen;
    }

    layout->eocd_off = pos;
    tzip_u32(out, &pos, 0x06054B50u);
    tzip_u16(out, &pos, 0);
    tzip_u16(out, &pos, 0);
    tzip_u16(out, &pos, (uint32_t)count);
    tzip_u16(out, &pos, (uint32_t)count);
    tzip_u32(out, &pos, (uint32_t)(layout->eocd_off - layout->cd_off));
    tzip_u32(out, &pos, (uint32_t)layout->cd_off);
    tzip_u16(out, &pos, 0);
    layout->len = pos;
    return pos;
}

/**
 * \brief           A text entry, stored
 */
static inline tzip_entry_t tzip_text(const char *name, const char *text)
{
    tzip_entry_t ent;

    memset(&ent, 0, sizeof(ent));
    ent.name = name;
    ent.data = text;
    ent.size = (uint32_t)strlen(text);
    return ent;
}

#endif // DTR_TEST_ZIP_WRITER_H
