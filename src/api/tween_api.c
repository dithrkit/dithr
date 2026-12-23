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

/**
 * Resolve a tween's Promise with its handle, or reject it as cancelled, and
 * forget it. The callbacks are called in the context that made them: during
 * a hot reload that is not the caller's, and a value of one runtime must
 * never be called or freed through another.
 */
static void prv_settle(JSContext *ctx, int32_t idx, bool resolve, int32_t handle)
{
    dtr_tween_promises_t *prm;
    JSContext            *own;
    JSValue               arg;
    JSValue               ret;

    if (!prv_has(ctx, idx)) {
        return;
    }
    prm = prv_promises(ctx);
    own = prm->owner[idx];
    arg = resolve ? JS_NewInt32(own, handle) : JS_NewString(own, "tween cancelled");
    ret = JS_Call(own, resolve ? prm->resolve[idx] : prm->reject[idx], JS_UNDEFINED, 1, &arg);
    if (JS_IsException(ret)) {
        JS_FreeValue(own, JS_GetException(own));
    }
    JS_FreeValue(own, ret);
    JS_FreeValue(own, arg);
    prv_clear_promise(ctx, idx);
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
                prv_settle(ctx, idx, true, dtr_tween_handle(twn, idx));
            }
        }
    }
}

/**
 * The handle of a tween that did not start: an id that is none, and a Promise that is
 * resolved already. tween.done says true for it too, so a game that waits goes on.
 */
static JSValue prv_no_tween(JSContext *ctx)
{
    JSValue resolve_funcs[2];
    JSValue promise;
    JSValue result;
    JSValue arg;

    promise = JS_NewPromiseCapability(ctx, resolve_funcs);
    if (JS_IsException(promise)) {
        return promise;
    }
    arg = JS_NewInt32(ctx, -1);
    JS_FreeValue(ctx, JS_Call(ctx, resolve_funcs[0], JS_UNDEFINED, 1, &arg));
    JS_FreeValue(ctx, resolve_funcs[0]);
    JS_FreeValue(ctx, resolve_funcs[1]);

    result = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, result, "id", arg);
    JS_SetPropertyStr(ctx, result, "done", promise);
    return result;
}

/**
 * Say that there was no room for the `wanted` tweens of a call, and return a handle for it.
 * `seqs_full` is that it was the sequences that ran out, which the usage doesn't count.
 */
static JSValue prv_refuse(JSContext *ctx, const char *what, int32_t wanted, bool seqs_full)
{
    if (!seqs_full) {
        // The finished steps of a sequence that runs keep their slots, so the pool can be full
        // with fewer running than it holds. It ran out all the same: count past the limit
        double asked = (double)(dtr_tween_running(TWN(ctx)) + wanted);

        dtr_usage_asked(&dtr_api_get_console(ctx)->usage,
                        DTR_USAGE_TWEENS,
                        SDL_max(asked, (double)CONSOLE_MAX_TWEENS + 1.0));
    }
    // Once a run: a game that starts too many does so again
    if (!TWN(ctx)->warned) {
        TWN(ctx)->warned = true;
        dtr_api_warn(ctx,
                     seqs_full ?
                         "%s: all %d sequences and parallels are running; this one did not start" :
                         "%s: no room among the %d tweens; this one did not start",
                     what,
                     seqs_full ? CONSOLE_MAX_TWEEN_SEQS : CONSOLE_MAX_TWEENS);
    }
    return prv_no_tween(ctx);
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
        return prv_refuse(ctx, "tween.start", 1, false);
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

/*
 * What the handle in argv[0] is of. The two kinds are told apart by the sign of the id, so
 * val, vals, done and cancel take either. At most one of the two is a slot, and both are -1
 * for a handle whose slot has gone to another.
 */
static void
prv_resolve_arg(JSContext *ctx, int argc, JSValueConst *argv, int32_t *tween_idx, int32_t *seq_idx)
{
    int32_t handle = prv_get_id(ctx, argc, argv, 0);

    *tween_idx = dtr_tween_resolve(TWN(ctx), handle);
    *seq_idx   = dtr_tween_seq_resolve(TWN(ctx), handle);
    if (*tween_idx >= 0 && !TWN(ctx)->pool[*tween_idx].active) {
        *tween_idx = -1;
    }
    if (*seq_idx >= 0 && !TWN(ctx)->seqs[*seq_idx].active) {
        *seq_idx = -1;
    }
}

// ------------------------------------------------------------------
// tween.val(handle_or_id, default?) → current value, of a sequence that of its active step
// ------------------------------------------------------------------

static JSValue js_tween_val(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;
    int32_t seq_idx;
    double  dflt;

    (void)this_val;
    dflt = dtr_api_opt_float(ctx, argc, argv, 1, 0.0);
    prv_resolve_arg(ctx, argc, argv, &idx, &seq_idx);
    if (seq_idx >= 0) {
        return JS_NewFloat64(ctx, dtr_tween_seq_val(TWN(ctx), seq_idx));
    }
    return JS_NewFloat64(ctx, idx >= 0 ? dtr_tween_val(TWN(ctx), idx) : dflt);
}

// ------------------------------------------------------------------
// tween.vals(handle_or_id) → the value of every step, [] for a handle that is no more
// ------------------------------------------------------------------

static JSValue js_tween_vals(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    double  vals[CONSOLE_MAX_SEQ_STEPS];
    int32_t idx;
    int32_t seq_idx;
    int32_t count;
    JSValue out;

    (void)this_val;
    prv_resolve_arg(ctx, argc, argv, &idx, &seq_idx);
    count = dtr_tween_seq_vals(TWN(ctx), seq_idx, vals);
    if (idx >= 0) {
        vals[0] = dtr_tween_val(TWN(ctx), idx);
        count   = 1;
    }

    out = JS_NewArray(ctx);
    for (int32_t step = 0; step < count; ++step) {
        JS_SetPropertyUint32(ctx, out, (uint32_t)step, JS_NewFloat64(ctx, vals[step]));
    }
    return out;
}

// ------------------------------------------------------------------
// tween.done(handle_or_id) → bool
// ------------------------------------------------------------------

static JSValue js_tween_done(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;
    int32_t seq_idx;

    (void)this_val;
    // A handle whose slot went to another tween counts as done
    prv_resolve_arg(ctx, argc, argv, &idx, &seq_idx);
    return JS_NewBool(ctx, dtr_tween_done(TWN(ctx), idx) && dtr_tween_seq_done(TWN(ctx), seq_idx));
}

// ------------------------------------------------------------------
// tween.cancel(handle_or_id)
// ------------------------------------------------------------------

static JSValue js_tween_cancel(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;
    int32_t seq_idx;

    (void)this_val;
    prv_resolve_arg(ctx, argc, argv, &idx, &seq_idx);

    // Reject the Promise, if it has not been settled
    if (idx >= 0) {
        prv_settle(ctx, idx, false, 0);
        dtr_tween_cancel(TWN(ctx), idx);
    }
    if (seq_idx >= 0) {
        for (int32_t step = 0; step < TWN(ctx)->seqs[seq_idx].step_count; ++step) {
            prv_settle(ctx, TWN(ctx)->seqs[seq_idx].steps[step], false, 0);
        }
        dtr_tween_seq_cancel(TWN(ctx), seq_idx);
    }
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
            prv_settle(ctx, idx, false, 0);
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
        return prv_no_tween(ctx);
    }

    count = prv_parse_steps(ctx, argv[0], from, too, dur, ease, CONSOLE_MAX_SEQ_STEPS);
    if (count <= 0) {
        return prv_no_tween(ctx);
    }

    prv_resolve_finished(ctx);
    si = dtr_tween_seq_add(TWN(ctx), from, too, dur, ease, count);
    if (si < 0) {
        return prv_refuse(ctx, "tween.sequence", count, dtr_tween_seqs_full(TWN(ctx)));
    }

    // Attach a Promise to the last sub-tween so it resolves when sequence ends
    last_ti = TWN(ctx)->seqs[si].steps[count - 1];
    promise = JS_NewPromiseCapability(ctx, resolve_funcs);
    if (JS_IsException(promise)) {
        dtr_tween_seq_cancel(TWN(ctx), si);
        return promise;
    }
    prv_set_promise(ctx, last_ti, resolve_funcs);
    JS_FreeValue(ctx, resolve_funcs[0]);
    JS_FreeValue(ctx, resolve_funcs[1]);

    // Return {id: seq_index (negative to distinguish), done: Promise}
    result = JS_NewObject(ctx);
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
        return prv_no_tween(ctx);
    }

    count = prv_parse_steps(ctx, argv[0], from, too, dur, ease, CONSOLE_MAX_SEQ_STEPS);
    if (count <= 0) {
        return prv_no_tween(ctx);
    }

    prv_resolve_finished(ctx);
    si = dtr_tween_par_add(TWN(ctx), from, too, dur, ease, count);
    if (si < 0) {
        return prv_refuse(ctx, "tween.parallel", count, dtr_tween_seqs_full(TWN(ctx)));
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
            return promise;
        }
        prv_set_promise(ctx, longest_ti, resolve_funcs);
        JS_FreeValue(ctx, resolve_funcs[0]);
        JS_FreeValue(ctx, resolve_funcs[1]);

        result = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, result, "id", JS_NewInt32(ctx, dtr_tween_seq_handle(TWN(ctx), si)));
        JS_SetPropertyStr(ctx, result, "done", JS_DupValue(ctx, promise));
        JS_FreeValue(ctx, promise);
    }
    return result;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_tween_funcs[] = {
    JS_CFUNC_DEF("ease", 2, js_tween_ease),
    JS_CFUNC_DEF("start", 5, js_tween_start),
    JS_CFUNC_DEF("tick", 1, js_tween_tick),
    JS_CFUNC_DEF("val", 2, js_tween_val),
    JS_CFUNC_DEF("vals", 1, js_tween_vals),
    JS_CFUNC_DEF("done", 1, js_tween_done),
    JS_CFUNC_DEF("cancel", 1, js_tween_cancel),
    JS_CFUNC_DEF("cancelAll", 0, js_tween_cancel_all),
    JS_CFUNC_DEF("sequence", 1, js_tween_sequence),
    JS_CFUNC_DEF("parallel", 1, js_tween_parallel),
    // From when val, done and cancel took no sequence
    JS_CFUNC_DEF("seqVal", 1, js_tween_val),
    JS_CFUNC_DEF("seqDone", 1, js_tween_done),
    JS_CFUNC_DEF("seqCancel", 1, js_tween_cancel),
};

void dtr_tween_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_tween_funcs, (int32_t)countof(js_tween_funcs));
    JS_SetPropertyStr(ctx, global, "tween", ns);
}
