/**
 * \file            tween_api.c
 * \brief           JS bindings for tween engine (Promise-based)
 */

#include "../tween.h"
#include "api_common.h"

#define TWN(ctx) (&dtr_api_get_console(ctx)->tween)

// ------------------------------------------------------------------
// Promise storage — one resolve/reject pair per tween slot, per console
// ------------------------------------------------------------------

/**
 * Per-slot Promise callbacks of a console's tweens. Stored as duped JSValues
 * so they survive across frames. Index matches the tween pool index.
 * Allocated with the first Promise; freed when a runtime is released and no
 * other runtime of the console still has callbacks in it.
 */
struct dtr_tween_promises {
    JSValue resolve[CONSOLE_MAX_TWEENS];
    JSValue reject[CONSOLE_MAX_TWEENS];
    // Context that owns each slot's callbacks, NULL if none; freed with it
    JSContext *owner[CONSOLE_MAX_TWEENS];
};

static dtr_tween_promises_t *prv_promises(JSContext *ctx)
{
    return dtr_api_get_console(ctx)->tween_promises;
}

static bool prv_has(JSContext *ctx, int32_t idx)
{
    dtr_tween_promises_t *prm;

    prm = prv_promises(ctx);
    return prm != NULL && idx >= 0 && idx < CONSOLE_MAX_TWEENS && prm->owner[idx] != NULL;
}

static void prv_clear_promise(JSContext *ctx, int32_t idx)
{
    dtr_tween_promises_t *prm;

    if (!prv_has(ctx, idx)) {
        return;
    }
    prm = prv_promises(ctx);
    JS_FreeValue(prm->owner[idx], prm->resolve[idx]);
    JS_FreeValue(prm->owner[idx], prm->reject[idx]);
    prm->resolve[idx] = JS_UNDEFINED;
    prm->reject[idx]  = JS_UNDEFINED;
    prm->owner[idx]   = NULL;
}

/** Store a tween's Promise callbacks, replacing any left from an earlier use of the slot. */
static void prv_set_promise(JSContext *ctx, int32_t idx, const JSValue resolve_funcs[2])
{
    dtr_console_t        *con;
    dtr_tween_promises_t *prm;

    if (idx < 0 || idx >= CONSOLE_MAX_TWEENS) {
        return;
    }
    con = dtr_api_get_console(ctx);
    if (con->tween_promises == NULL) {
        con->tween_promises = DTR_CALLOC(1, sizeof(dtr_tween_promises_t));
        if (con->tween_promises == NULL) {
            return; // out of memory: the Promise never settles
        }
        for (int32_t slot = 0; slot < CONSOLE_MAX_TWEENS; ++slot) {
            con->tween_promises->resolve[slot] = JS_UNDEFINED;
            con->tween_promises->reject[slot]  = JS_UNDEFINED;
        }
    }
    prv_clear_promise(ctx, idx);
    prm               = con->tween_promises;
    prm->resolve[idx] = JS_DupValue(ctx, resolve_funcs[0]);
    prm->reject[idx]  = JS_DupValue(ctx, resolve_funcs[1]);
    prm->owner[idx]   = ctx;
}

void dtr_tween_api_shutdown(JSContext *ctx)
{
    dtr_console_t        *con;
    dtr_tween_promises_t *prm;
    bool                  left;

    con = dtr_api_get_console(ctx);
    if (con == NULL || con->tween_promises == NULL) {
        return;
    }
    prm  = con->tween_promises;
    left = false;
    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
        if (prm->owner[idx] == ctx) {
            prv_clear_promise(ctx, idx);
        }
        left = left || prm->owner[idx] != NULL;
    }
    // During a hot reload the new runtime's callbacks stay
    if (!left) {
        DTR_FREE(prm);
        con->tween_promises = NULL;
    }
}

// ---- Helper: parse easing arg ------------------------------------------

static dtr_ease_t prv_get_ease(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    const char *name;
    dtr_ease_t  ease;

    ease = DTR_EASE_LINEAR;
    if (idx < argc && JS_IsString(argv[idx])) {
        name = dtr_api_get_string(ctx, argv[idx]);
        ease = dtr_ease_from_name(name);
        if (name != NULL) {
            JS_FreeCString(ctx, name);
        }
    }
    return ease;
}

// ---- Helper: extract id from number or {id, done} object ---------------

static int32_t prv_get_id(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    int32_t val;
    JSValue prop;

    if (idx >= argc) {
        return -1;
    }

    // If it's a number, use directly
    if (JS_IsNumber(argv[idx])) {
        if (JS_ToInt32(ctx, &val, argv[idx]) != 0) {
            return -1;
        }
        return val;
    }

    // If it's an object, read .id property
    if (JS_IsObject(argv[idx])) {
        prop = JS_GetPropertyStr(ctx, argv[idx], "id");
        if (JS_ToInt32(ctx, &val, prop) != 0) {
            val = -1;
        }
        JS_FreeValue(ctx, prop);
        return val;
    }

    return -1;
}

// ------------------------------------------------------------------
// tween.ease(t, name) → eased value 0..1
// ------------------------------------------------------------------

static JSValue js_tween_ease(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double time;

    (void)this_val;
    time = dtr_api_opt_float(ctx, argc, argv, 0, 0.0);
    return JS_NewFloat64(ctx, dtr_ease_apply(prv_get_ease(ctx, argc, argv, 1), time));
}

/** Resolve the Promises of tweens that finished, once each. */
static void prv_resolve_finished(JSContext *ctx)
{
    dtr_tween_t *twn;

    twn = TWN(ctx);
    for (int32_t idx = 0; idx < twn->count; ++idx) {
        dtr_tween_entry_t *ent;

        ent = &twn->pool[idx];
        if (!ent->active || ent->resolved) {
            continue;
        }
        if (ent->elapsed >= ent->duration) {
            ent->resolved = true;
            if (prv_has(ctx, idx)) {
                JSValue id_val;
                JSValue ret;

                id_val = JS_NewInt32(ctx, dtr_tween_handle(twn, idx));
                ret    = JS_Call(ctx, prv_promises(ctx)->resolve[idx], JS_UNDEFINED, 1, &id_val);
                if (JS_IsException(ret)) {
                    JS_FreeValue(ctx, JS_GetException(ctx));
                }
                JS_FreeValue(ctx, ret);
                JS_FreeValue(ctx, id_val);
                prv_clear_promise(ctx, idx);
            }
        }
    }
}

// ------------------------------------------------------------------
// tween.start(from, to, dur, ease?, delay?) → {id, done: Promise}
// ------------------------------------------------------------------

static JSValue js_tween_start(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double     from;
    double     too;
    double     dur;
    double     delay;
    dtr_ease_t ease;
    int32_t    idx;
    JSValue    resolve_funcs[2];
    JSValue    promise;
    JSValue    result;

    (void)this_val;

    from  = dtr_api_opt_float(ctx, argc, argv, 0, 0.0);
    too   = dtr_api_opt_float(ctx, argc, argv, 1, 1.0);
    dur   = dtr_api_opt_float(ctx, argc, argv, 2, 1.0);
    ease  = prv_get_ease(ctx, argc, argv, 3);
    delay = dtr_api_opt_float(ctx, argc, argv, 4, 0.0);

    prv_resolve_finished(ctx); // a finished tween's slot may be reused below
    idx = dtr_tween_add(TWN(ctx), from, too, dur, ease, delay);
    if (idx < 0) {
        result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    // Create a Promise that resolves when the tween finishes
    promise = JS_NewPromiseCapability(ctx, resolve_funcs);
    if (JS_IsException(promise)) {
        dtr_tween_cancel(TWN(ctx), idx);
        return promise;
    }
    prv_set_promise(ctx, idx, resolve_funcs);
    JS_FreeValue(ctx, resolve_funcs[0]);
    JS_FreeValue(ctx, resolve_funcs[1]);

    // Return {id: number, done: Promise}
    result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, dtr_tween_handle(TWN(ctx), idx)));
    JS_SetPropertyStr(ctx, result, "done", JS_DupValue(ctx, promise));
    JS_FreeValue(ctx, promise);
    return result;
}

// ------------------------------------------------------------------
// tween.tick(dt) — advance all tweens, resolve finished Promises
// ------------------------------------------------------------------

static JSValue js_tween_tick(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_tween_tick(TWN(ctx), dtr_api_opt_float(ctx, argc, argv, 0, 0.0));

    prv_resolve_finished(ctx);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// tween.val(handle_or_id, default?) → current interpolated value
// ------------------------------------------------------------------

static JSValue js_tween_val(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;
    double  dflt;

    (void)this_val;
    idx  = dtr_tween_resolve(TWN(ctx), prv_get_id(ctx, argc, argv, 0));
    dflt = dtr_api_opt_float(ctx, argc, argv, 1, 0.0);

    if (idx < 0 || idx >= CONSOLE_MAX_TWEENS || !TWN(ctx)->pool[idx].active) {
        return JS_NewFloat64(ctx, dflt);
    }
    return JS_NewFloat64(ctx, dtr_tween_val(TWN(ctx), idx));
}

// ------------------------------------------------------------------
// tween.done(handle_or_id) → bool
// ------------------------------------------------------------------

static JSValue js_tween_done(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    // A handle whose slot went to another tween counts as done
    return JS_NewBool(
        ctx, dtr_tween_done(TWN(ctx), dtr_tween_resolve(TWN(ctx), prv_get_id(ctx, argc, argv, 0))));
}

// ------------------------------------------------------------------
// tween.cancel(handle_or_id)
// ------------------------------------------------------------------

static JSValue js_tween_cancel(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;

    (void)this_val;
    idx = dtr_tween_resolve(TWN(ctx), prv_get_id(ctx, argc, argv, 0));

    // Reject the Promise if any
    if (idx >= 0 && idx < CONSOLE_MAX_TWEENS && prv_has(ctx, idx)) {
        JSValue reason;
        JSValue ret;

        reason = JS_NewString(ctx, "tween cancelled");
        ret    = JS_Call(ctx, prv_promises(ctx)->reject[idx], JS_UNDEFINED, 1, &reason);
        if (JS_IsException(ret)) {
            JS_FreeValue(ctx, JS_GetException(ctx));
        }
        JS_FreeValue(ctx, ret);
        JS_FreeValue(ctx, reason);
        prv_clear_promise(ctx, idx);
    }
    dtr_tween_cancel(TWN(ctx), idx);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// tween.cancelAll()
// ------------------------------------------------------------------

static JSValue
js_tween_cancel_all(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_tween_t *twn;
    int32_t      idx;

    (void)this_val;
    (void)argc;
    (void)argv;
    twn = TWN(ctx);

    // Reject all pending Promises
    for (idx = 0; idx < twn->count; ++idx) {
        if (prv_has(ctx, idx)) {
            JSValue reason;
            JSValue ret;

            reason = JS_NewString(ctx, "tween cancelled");
            ret    = JS_Call(ctx, prv_promises(ctx)->reject[idx], JS_UNDEFINED, 1, &reason);
            if (JS_IsException(ret)) {
                JS_FreeValue(ctx, JS_GetException(ctx));
            }
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, reason);
            prv_clear_promise(ctx, idx);
        }
    }
    dtr_tween_cancel_all(twn);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// tween.sequence([{from, to, dur, ease?}, ...]) → {id, done}
// ------------------------------------------------------------------

/**
 * Internal: parse an array of step configs into parallel arrays.
 * Returns step count, or -1 on error.
 */
static int32_t prv_parse_steps(JSContext   *ctx,
                               JSValueConst arr,
                               double      *from,
                               double      *too,
                               double      *dur,
                               dtr_ease_t  *ease,
                               int32_t      max_steps)
{
    int32_t len;
    JSValue len_val;
    int32_t step;

    len_val = JS_GetPropertyStr(ctx, arr, "length");
    JS_ToInt32(ctx, &len, len_val);
    JS_FreeValue(ctx, len_val);
    if (len > max_steps) {
        len = max_steps;
    }

    for (step = 0; step < len; ++step) {
        JSValue elem;
        JSValue val;
        double  v;

        elem = JS_GetPropertyUint32(ctx, arr, (uint32_t)step);

        val = JS_GetPropertyStr(ctx, elem, "from");
        JS_ToFloat64(ctx, &v, val);
        from[step] = v;
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "to");
        JS_ToFloat64(ctx, &v, val);
        too[step] = v;
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "dur");
        JS_ToFloat64(ctx, &v, val);
        dur[step] = v;
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "ease");
        if (JS_IsString(val)) {
            const char *name;

            name       = JS_ToCString(ctx, val);
            ease[step] = dtr_ease_from_name(name);
            JS_FreeCString(ctx, name);
        } else {
            ease[step] = DTR_EASE_LINEAR;
        }
        JS_FreeValue(ctx, val);

        JS_FreeValue(ctx, elem);
    }
    return len;
}

static JSValue
js_tween_sequence(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double     from[CONSOLE_MAX_SEQ_STEPS];
    double     too[CONSOLE_MAX_SEQ_STEPS];
    double     dur[CONSOLE_MAX_SEQ_STEPS];
    dtr_ease_t ease[CONSOLE_MAX_SEQ_STEPS];
    int32_t    count;
    int32_t    si;
    int32_t    last_ti;
    JSValue    resolve_funcs[2];
    JSValue    promise;
    JSValue    result;

    (void)this_val;

    if (argc < 1 || !JS_IsObject(argv[0])) {
        result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    count = prv_parse_steps(ctx, argv[0], from, too, dur, ease, CONSOLE_MAX_SEQ_STEPS);
    prv_resolve_finished(ctx);
    si = dtr_tween_seq_add(TWN(ctx), from, too, dur, ease, count);

    result = JS_NewObject(ctx);
    if (si < 0) {
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    // Attach a Promise to the last sub-tween so it resolves when sequence ends
    last_ti = TWN(ctx)->seqs[si].steps[count - 1];
    promise = JS_NewPromiseCapability(ctx, resolve_funcs);
    if (JS_IsException(promise)) {
        dtr_tween_seq_cancel(TWN(ctx), si);
        JS_FreeValue(ctx, result);
        return promise;
    }
    prv_set_promise(ctx, last_ti, resolve_funcs);
    JS_FreeValue(ctx, resolve_funcs[0]);
    JS_FreeValue(ctx, resolve_funcs[1]);

    // Return {id: seq_index (negative to distinguish), done: Promise}
    JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, dtr_tween_seq_handle(TWN(ctx), si)));
    JS_SetPropertyStr(ctx, result, "done", JS_DupValue(ctx, promise));
    JS_FreeValue(ctx, promise);
    return result;
}

// ------------------------------------------------------------------
// tween.parallel([{from, to, dur, ease?}, ...]) → {id, done}
// ------------------------------------------------------------------

static JSValue
js_tween_parallel(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double     from[CONSOLE_MAX_SEQ_STEPS];
    double     too[CONSOLE_MAX_SEQ_STEPS];
    double     dur[CONSOLE_MAX_SEQ_STEPS];
    dtr_ease_t ease[CONSOLE_MAX_SEQ_STEPS];
    int32_t    count;
    int32_t    si;
    JSValue    result;

    (void)this_val;

    if (argc < 1 || !JS_IsObject(argv[0])) {
        result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    count  = prv_parse_steps(ctx, argv[0], from, too, dur, ease, CONSOLE_MAX_SEQ_STEPS);
    result = JS_NewObject(ctx);
    if (count <= 0) {
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    prv_resolve_finished(ctx);
    si = dtr_tween_par_add(TWN(ctx), from, too, dur, ease, count);
    if (si < 0) {
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, -1));
        JS_SetPropertyStr(ctx, result, "done", JS_UNDEFINED);
        return result;
    }

    // Find the longest sub-tween and attach Promise to it
    {
        int32_t longest_ti;
        double  max_dur;
        JSValue resolve_funcs[2];
        JSValue promise;

        longest_ti = TWN(ctx)->seqs[si].steps[0];
        max_dur    = dur[0];
        for (int32_t s = 1; s < count; ++s) {
            if (dur[s] > max_dur) {
                max_dur    = dur[s];
                longest_ti = TWN(ctx)->seqs[si].steps[s];
            }
        }
        promise = JS_NewPromiseCapability(ctx, resolve_funcs);
        if (JS_IsException(promise)) {
            dtr_tween_seq_cancel(TWN(ctx), si);
            JS_FreeValue(ctx, result);
            return promise;
        }
        prv_set_promise(ctx, longest_ti, resolve_funcs);
        JS_FreeValue(ctx, resolve_funcs[0]);
        JS_FreeValue(ctx, resolve_funcs[1]);

        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, dtr_tween_seq_handle(TWN(ctx), si)));
        JS_SetPropertyStr(ctx, result, "done", JS_DupValue(ctx, promise));
        JS_FreeValue(ctx, promise);
    }
    return result;
}

// ------------------------------------------------------------------
// tween.seqVal(handle_or_id) → current value of active step
// ------------------------------------------------------------------

static JSValue js_tween_seq_val(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t raw_id;
    int32_t seq_idx;

    (void)this_val;
    raw_id = prv_get_id(ctx, argc, argv, 0);
    if (raw_id >= 0) {
        // Plain tween id — delegate to val
        return JS_NewFloat64(ctx, dtr_tween_val(TWN(ctx), dtr_tween_resolve(TWN(ctx), raw_id)));
    }
    seq_idx = dtr_tween_seq_resolve(TWN(ctx), raw_id);
    return JS_NewFloat64(ctx, dtr_tween_seq_val(TWN(ctx), seq_idx));
}

// ------------------------------------------------------------------
// tween.seqDone(handle_or_id) → bool
// ------------------------------------------------------------------

static JSValue
js_tween_seq_done(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t raw_id;
    int32_t seq_idx;

    (void)this_val;
    raw_id = prv_get_id(ctx, argc, argv, 0);
    if (raw_id >= 0) {
        return JS_NewBool(ctx, dtr_tween_done(TWN(ctx), dtr_tween_resolve(TWN(ctx), raw_id)));
    }
    seq_idx = dtr_tween_seq_resolve(TWN(ctx), raw_id);
    return JS_NewBool(ctx, dtr_tween_seq_done(TWN(ctx), seq_idx));
}

// ------------------------------------------------------------------
// tween.seqCancel(handle_or_id)
// ------------------------------------------------------------------

static JSValue
js_tween_seq_cancel(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t raw_id;
    int32_t seq_idx;
    int32_t step;

    (void)this_val;
    raw_id = prv_get_id(ctx, argc, argv, 0);
    if (raw_id >= 0) {
        raw_id = dtr_tween_resolve(TWN(ctx), raw_id);
        if (raw_id < 0) {
            return JS_UNDEFINED;
        }
        if (prv_has(ctx, raw_id)) {
            JSValue reason;
            JSValue ret;

            reason = JS_NewString(ctx, "tween cancelled");
            ret    = JS_Call(ctx, prv_promises(ctx)->reject[raw_id], JS_UNDEFINED, 1, &reason);
            if (JS_IsException(ret)) {
                JS_FreeValue(ctx, JS_GetException(ctx));
            }
            JS_FreeValue(ctx, ret);
            JS_FreeValue(ctx, reason);
            prv_clear_promise(ctx, raw_id);
        }
        dtr_tween_cancel(TWN(ctx), raw_id);
        return JS_UNDEFINED;
    }

    seq_idx = dtr_tween_seq_resolve(TWN(ctx), raw_id);
    if (seq_idx >= 0 && seq_idx < CONSOLE_MAX_TWEEN_SEQS && TWN(ctx)->seqs[seq_idx].active) {
        for (step = 0; step < TWN(ctx)->seqs[seq_idx].step_count; ++step) {
            int32_t ti;

            ti = TWN(ctx)->seqs[seq_idx].steps[step];
            if (prv_has(ctx, ti)) {
                JSValue reason;
                JSValue ret;

                reason = JS_NewString(ctx, "tween cancelled");
                ret    = JS_Call(ctx, prv_promises(ctx)->reject[ti], JS_UNDEFINED, 1, &reason);
                if (JS_IsException(ret)) {
                    JS_FreeValue(ctx, JS_GetException(ctx));
                }
                JS_FreeValue(ctx, ret);
                JS_FreeValue(ctx, reason);
                prv_clear_promise(ctx, ti);
            }
        }
        dtr_tween_seq_cancel(TWN(ctx), seq_idx);
    }
    return JS_UNDEFINED;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_tween_funcs[] = {
    JS_CFUNC_DEF("ease", 2, js_tween_ease),
    JS_CFUNC_DEF("start", 5, js_tween_start),
    JS_CFUNC_DEF("tick", 1, js_tween_tick),
    JS_CFUNC_DEF("val", 2, js_tween_val),
    JS_CFUNC_DEF("done", 1, js_tween_done),
    JS_CFUNC_DEF("cancel", 1, js_tween_cancel),
    JS_CFUNC_DEF("cancelAll", 0, js_tween_cancel_all),
    JS_CFUNC_DEF("sequence", 1, js_tween_sequence),
    JS_CFUNC_DEF("parallel", 1, js_tween_parallel),
    JS_CFUNC_DEF("seqVal", 1, js_tween_seq_val),
    JS_CFUNC_DEF("seqDone", 1, js_tween_seq_done),
    JS_CFUNC_DEF("seqCancel", 1, js_tween_seq_cancel),
};

void dtr_tween_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    JS_SetPropertyFunctionList(ctx, ns, js_tween_funcs, countof(js_tween_funcs));
    JS_SetPropertyStr(ctx, global, "tween", ns);
}
