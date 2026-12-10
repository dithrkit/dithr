/**
 * \file            event.c
 * \brief           Event bus — on/off/once/emit/flush with JS callbacks
 */

#include "event.h"

// ------------------------------------------------------------------
// Hash helper
// ------------------------------------------------------------------

static uint32_t prv_name_hash(const char *name)
{
    uint32_t h;

    h = 5381;
    while (*name != '\0') {
        h = ((h << 5) + h) + (uint32_t)(unsigned char)*name;
        ++name;
    }
    return h & (DTR_EVENT_HASH_BUCKETS - 1);
}

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

dtr_event_bus_t *dtr_event_create(JSContext *ctx)
{
    dtr_event_bus_t *bus;

    bus = DTR_CALLOC(1, sizeof(dtr_event_bus_t));
    if (bus == NULL) {
        return NULL;
    }

    bus->ctx = ctx;
    for (int32_t idx = 0; idx < DTR_EVENT_HASH_BUCKETS; ++idx) {
        bus->hash_heads[idx] = -1;
    }
    return bus;
}

void dtr_event_destroy(dtr_event_bus_t *bus)
{
    if (bus == NULL) {
        return;
    }

    for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
        if (bus->handlers[idx].active) {
            JS_FreeValue(bus->ctx, bus->handlers[idx].callback);
        }
    }

    for (int32_t idx = 0; idx < bus->queue_count; ++idx) {
        JS_FreeValue(bus->ctx, bus->queue[idx].payload);
    }

    DTR_FREE(bus);
}

void dtr_event_clear(dtr_event_bus_t *bus, JSContext *new_ctx)
{
    if (bus == NULL) {
        return;
    }

    // Free all active handler callbacks
    for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
        if (bus->handlers[idx].active) {
            JS_FreeValue(bus->ctx, bus->handlers[idx].callback);
            bus->handlers[idx].active = false;
        }
    }

    // Reset hash table
    for (int32_t idx = 0; idx < DTR_EVENT_HASH_BUCKETS; ++idx) {
        bus->hash_heads[idx] = -1;
    }

    // Free queued event payloads
    for (int32_t idx = 0; idx < bus->queue_count; ++idx) {
        JS_FreeValue(bus->ctx, bus->queue[idx].payload);
    }
    bus->queue_count = 0;

    // Rebind to the new runtime's context
    bus->ctx = new_ctx;
}

bool dtr_event_name_fits(const char *name)
{
    return name != NULL && SDL_strlen(name) < DTR_EVENT_NAME_LEN;
}

void dtr_event_adopt(dtr_event_bus_t *bus, dtr_event_bus_t *staged)
{
    if (staged == NULL) {
        return;
    }
    if (bus == NULL) {
        dtr_event_destroy(staged);
        return;
    }

    // The bus was cleared and rebound to staged->ctx: take over what staged holds
    SDL_memcpy(bus->handlers, staged->handlers, sizeof(bus->handlers));
    SDL_memcpy(bus->hash_heads, staged->hash_heads, sizeof(bus->hash_heads));
    SDL_memcpy(bus->queue, staged->queue, sizeof(bus->queue));
    bus->queue_count = staged->queue_count;
    if (staged->next_handle > bus->next_handle) {
        bus->next_handle = staged->next_handle;
    }
    bus->ctx = staged->ctx;
    DTR_FREE(staged);
}

// ------------------------------------------------------------------
// Internal: find free slot
// ------------------------------------------------------------------

static int32_t prv_find_free_slot(dtr_event_bus_t *bus)
{
    for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
        if (!bus->handlers[idx].active) {
            return idx;
        }
    }
    return -1;
}

// ------------------------------------------------------------------
// Registration
// ------------------------------------------------------------------

int32_t dtr_event_on(dtr_event_bus_t *bus, const char *name, JSValue callback)
{
    int32_t              slot;
    dtr_event_handler_t *h;
    uint32_t             bucket;

    if (!dtr_event_name_fits(name)) {
        SDL_Log("Event bus: name too long, not registered");
        return -1;
    }

    slot = prv_find_free_slot(bus);
    if (slot < 0) {
        SDL_Log("Event bus: max handlers reached");
        return -1;
    }

    h = &bus->handlers[slot];
    SDL_strlcpy(h->name, name, DTR_EVENT_NAME_LEN);
    h->callback = JS_DupValue(bus->ctx, callback);
    h->handle   = bus->next_handle;
    h->once     = false;
    h->active   = true;
    h->dying    = false;

    // Insert into hash chain
    bucket                  = prv_name_hash(name);
    h->hash_next            = bus->hash_heads[bucket];
    bus->hash_heads[bucket] = slot;

    ++bus->next_handle;
    return h->handle;
}

int32_t dtr_event_once(dtr_event_bus_t *bus, const char *name, JSValue callback)
{
    int32_t handle;

    handle = dtr_event_on(bus, name, callback);
    if (handle >= 0) {
        // Find the handler we just registered and mark it once
        for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
            if (bus->handlers[idx].active && bus->handlers[idx].handle == handle) {
                bus->handlers[idx].once = true;
                break;
            }
        }
    }
    return handle;
}

static void prv_unlink_handler(dtr_event_bus_t *bus, int32_t slot)
{
    uint32_t bucket;
    int32_t *prev;

    bucket = prv_name_hash(bus->handlers[slot].name);
    prev   = &bus->hash_heads[bucket];
    while (*prev >= 0) {
        if (*prev == slot) {
            *prev = bus->handlers[slot].hash_next;
            return;
        }
        prev = &bus->handlers[*prev].hash_next;
    }
}

static void prv_release_handler(dtr_event_bus_t *bus, int32_t slot)
{
    prv_unlink_handler(bus, slot);
    JS_FreeValue(bus->ctx, bus->handlers[slot].callback);
    bus->handlers[slot].active = false;
    bus->handlers[slot].dying  = false;
}

void dtr_event_off(dtr_event_bus_t *bus, int32_t handle)
{
    for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
        dtr_event_handler_t *h;

        h = &bus->handlers[idx];
        if (h->active && !h->dying && h->handle == handle) {
            if (bus->flush_depth > 0) {
                /*
                 * A handler is running: keep the slot linked and its
                 * callback alive so the flush loop stays valid. The
                 * flush frees it when it finishes.
                 */
                h->dying = true;
            } else {
                prv_release_handler(bus, idx);
            }
            return;
        }
    }
}

// ------------------------------------------------------------------
// Emit / flush
// ------------------------------------------------------------------

void dtr_event_emit(dtr_event_bus_t *bus, const char *name, JSValue payload)
{
    if (!dtr_event_name_fits(name)) {
        SDL_Log("Event bus: name too long, dropping event");
        JS_FreeValue(bus->ctx, payload);
        return;
    }

    if (bus->queue_count >= DTR_EVENT_MAX_QUEUED) {
        SDL_Log("Event bus: queue full, dropping '%s'", name);
        JS_FreeValue(bus->ctx, payload);
        return;
    }

    {
        dtr_queued_event_t *ev;

        ev = &bus->queue[bus->queue_count];
        SDL_strlcpy(ev->name, name, DTR_EVENT_NAME_LEN);
        ev->payload = payload;
        ++bus->queue_count;
    }
}

void dtr_event_flush(dtr_event_bus_t *bus)
{
    int32_t qi;

    /*
     * A handler can trigger a nested flush (e.g. cart.reloadAssets()
     * emits and flushes). The outer loop already walks every queued
     * event, including ones appended while it runs, so the nested call
     * has nothing to do. Running it would free payloads the outer loop
     * still owns.
     */
    if (bus->flush_depth > 0) {
        return;
    }
    ++bus->flush_depth;

    /*
     * Walk the queue with a running index instead of snapshotting
     * queue_count and resetting it to 0.  If a handler calls evt.emit()
     * the new event is appended at bus->queue[bus->queue_count] (after
     * the events we're already processing), and the while-loop
     * naturally picks it up.  DTR_EVENT_MAX_QUEUED caps the chain
     * length so an infinite re-emit loop is bounded.
     *
     * Handlers removed during the flush (evt.off, or a fired once
     * handler) are only marked dying here; nothing is unlinked or freed
     * until the queue is drained, so the hash chains stay intact while
     * JS runs. New handlers are linked at the chain head, before the
     * handler being walked, so they don't disturb the walk either.
     */
    qi = 0;
    while (qi < bus->queue_count) {
        dtr_queued_event_t *ev;
        int32_t             hi;

        ev = &bus->queue[qi];
        hi = bus->hash_heads[prv_name_hash(ev->name)];

        while (hi >= 0) {
            dtr_event_handler_t *h;
            JSValue              callback;
            JSValue              result;

            h = &bus->handlers[hi];
            if (h->dying || SDL_strcmp(h->name, ev->name) != 0) {
                hi = h->hash_next;
                continue;
            }

            if (h->once) {
                h->dying = true;
            }

            // Hold a reference so the function outlives an evt.off() it makes
            callback = JS_DupValue(bus->ctx, h->callback);
            result   = JS_Call(bus->ctx, callback, JS_UNDEFINED, 1, &ev->payload);
            JS_FreeValue(bus->ctx, callback);
            if (JS_IsException(result)) {
                JSValue     exc;
                const char *msg;

                exc = JS_GetException(bus->ctx);
                msg = JS_ToCString(bus->ctx, exc);
                if (msg != NULL) {
                    SDL_Log("Event '%s' handler exception: %s", ev->name, msg);
                    JS_FreeCString(bus->ctx, msg);
                } else {
                    // Its toString threw: that is not left for a later call to find
                    JS_FreeValue(bus->ctx, JS_GetException(bus->ctx));
                    SDL_Log("Event '%s' handler exception", ev->name);
                }
                JS_FreeValue(bus->ctx, exc);
            }
            JS_FreeValue(bus->ctx, result);

            hi = h->hash_next;
        }

        JS_FreeValue(bus->ctx, ev->payload);
        ++qi;
    }

    bus->queue_count = 0;

    // Free handlers removed while the flush was running
    for (int32_t idx = 0; idx < DTR_EVENT_MAX_HANDLERS; ++idx) {
        if (bus->handlers[idx].active && bus->handlers[idx].dying) {
            prv_release_handler(bus, idx);
        }
    }

    --bus->flush_depth;
}
