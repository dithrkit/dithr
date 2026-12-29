/**
 * \file            runtime.c
 * \brief           QuickJS-NG runtime wrapper — context, js_call, error overlay
 */

#include "runtime.h"

#include "cart.h"
#include "cart_fs.h"
#include "host.h"

#include <stdio.h>
#include <string.h>

// ------------------------------------------------------------------
// Module bytecode cache
// ------------------------------------------------------------------
/*
 * QuickJS bytecode is portable across contexts of the same runtime
 * vintage, so we serialize compiled modules with `JS_WriteObject` and
 * cache them keyed by `path` + `mtime`.  On hot-reload, unchanged
 * modules skip the lexer/parser entirely and are deserialized with
 * `JS_ReadObject`.  The cache is process-wide and survives runtime
 * destruction — that's the whole point.
 */

#define DTR_BC_CACHE_SIZE 64

typedef struct dtr_bc_entry {
    char     path[512];
    int64_t  mtime; /**< SDL_Time (ns since epoch); 0 = empty slot */
    uint8_t *buf;
    size_t   len;
    uint32_t lru; /**< Higher = more recently used */
} dtr_bc_entry_t;

static dtr_bc_entry_t s_bc_cache[DTR_BC_CACHE_SIZE];
static uint32_t       s_bc_lru_counter;

static dtr_bc_entry_t *prv_bc_lookup(const char *path, int64_t mtime)
{
    int32_t i;

    for (i = 0; i < DTR_BC_CACHE_SIZE; ++i) {
        dtr_bc_entry_t *e;

        e = &s_bc_cache[i];
        if (e->mtime != 0 && e->mtime == mtime && SDL_strcmp(e->path, path) == 0) {
            e->lru = ++s_bc_lru_counter;
            return e;
        }
    }
    return NULL;
}

static dtr_bc_entry_t *prv_bc_evict_slot(void)
{
    int32_t  i;
    int32_t  victim;
    uint32_t oldest;

    // Prefer empty slot.
    for (i = 0; i < DTR_BC_CACHE_SIZE; ++i) {
        if (s_bc_cache[i].mtime == 0) {
            return &s_bc_cache[i];
        }
    }

    // Else evict least-recently-used.
    victim = 0;
    oldest = s_bc_cache[0].lru;
    for (i = 1; i < DTR_BC_CACHE_SIZE; ++i) {
        if (s_bc_cache[i].lru < oldest) {
            oldest = s_bc_cache[i].lru;
            victim = i;
        }
    }

    if (s_bc_cache[victim].buf != NULL) {
        SDL_free(s_bc_cache[victim].buf);
        s_bc_cache[victim].buf = NULL;
    }
    s_bc_cache[victim].mtime = 0;
    return &s_bc_cache[victim];
}

static void prv_bc_store(const char *path, int64_t mtime, JSContext *ctx, JSValueConst func_val)
{
    dtr_bc_entry_t *slot;
    uint8_t        *bc;
    size_t          bc_len;

    bc = JS_WriteObject(ctx, &bc_len, func_val, JS_WRITE_OBJ_BYTECODE);
    if (bc == NULL) {
        return;
    }

    slot = prv_bc_evict_slot();
    SDL_strlcpy(slot->path, path, sizeof(slot->path));
    slot->mtime = mtime;
    /*
     * QuickJS allocates with js_malloc; copy into SDL-owned buffer so we can
     * outlive the JSContext.
     */
    slot->buf = SDL_malloc(bc_len);
    if (slot->buf != NULL) {
        SDL_memcpy(slot->buf, bc, bc_len);
        slot->len = bc_len;
        slot->lru = ++s_bc_lru_counter;
    } else {
        slot->mtime = 0;
        slot->len   = 0;
    }
    js_free(ctx, bc);
}

void dtr_runtime_bc_cache_clear(void)
{
    int32_t i;

    for (i = 0; i < DTR_BC_CACHE_SIZE; ++i) {
        if (s_bc_cache[i].buf != NULL) {
            SDL_free(s_bc_cache[i].buf);
            s_bc_cache[i].buf = NULL;
        }
        s_bc_cache[i].mtime = 0;
        s_bc_cache[i].len   = 0;
    }
    s_bc_lru_counter = 0;
}

// ------------------------------------------------------------------
// Internal helpers
// ------------------------------------------------------------------

/**
 * \brief           Replace the first line of the error with the time limit message
 *
 * The stack lines after it stay: they show where the script was stopped.
 */
static void prv_timeout_message(dtr_runtime_t *rt)
{
    char        rest[DTR_ERROR_MSG_LEN];
    const char *nl;

    nl = SDL_strchr(rt->error_msg, '\n');
    SDL_strlcpy(rest, (nl != NULL) ? nl : "", sizeof(rest));
    SDL_snprintf(rt->error_msg,
                 DTR_ERROR_MSG_LEN,
                 "Script ran for more than %u seconds without returning%s",
                 (unsigned)((rt->budget_ms + 999) / 1000),
                 rest);
    rt->timed_out = false;
}

/** Time the cart's own code gets while its error is read (toString, a stack getter) */
#define DTR_CAPTURE_BUDGET_MS 100

/**
 * \brief           Drop the exception a step of reading the error left pending
 */
static void prv_drop_exception(dtr_runtime_t *rt)
{
    if (JS_HasException(rt->ctx)) {
        JS_FreeValue(rt->ctx, JS_GetException(rt->ctx));
    }
}

/**
 * \brief           Go back over a number and the colon before it, as in "main.js:12"
 * \return          The colon, or NULL if that is not what ends at \p end
 */
static const char *prv_back_number(const char *start, const char *end)
{
    const char *pos;

    pos = end;
    while (pos > start && SDL_isdigit((unsigned char)pos[-1])) {
        --pos;
    }
    return pos < end && pos > start && pos[-1] == ':' ? pos - 1 : NULL;
}

/**
 * \brief           The line of the innermost cart function in a stack trace
 *
 * Its lines are as "    at _update (main.js:12:5)", or "    at main.js:12:5" for code
 * that does not compile. The engine's own functions have no line.
 * \return          The line, or 0 if the trace has none
 */
static int32_t prv_stack_line(const char *stack)
{
    while (*stack != '\0') {
        const char *next;
        const char *end;
        const char *colon;

        next = stack;
        while (*next != '\0' && *next != '\n') {
            ++next;
        }
        end   = next > stack && next[-1] == ')' ? next - 1 : next;
        colon = prv_back_number(stack, end); // the column's
        if (colon != NULL) {
            colon = prv_back_number(stack, colon);
        }
        if (colon != NULL) {
            return (int32_t)SDL_strtol(colon + 1, NULL, 10);
        }
        stack = *next == '\n' ? next + 1 : next;
    }
    return 0;
}

/**
 * \brief           Extract exception message + line from context
 *
 * Reading an error runs the cart's code: the toString of a thrown object, a
 * `stack` getter, a replaced Error.prototype.toString. The callers have
 * stopped their own timing by now, so that code gets a short time limit here;
 * without one it could run forever.
 */
void dtr_runtime_capture_exception(dtr_runtime_t *rt)
{
    JSValue     exc;
    JSValue     stack;
    const char *msg;
    const char *stk;
    uint64_t    outer_deadline;
    bool        outer_timed_out;

    exc = JS_GetException(rt->ctx);

    outer_deadline  = rt->deadline_ms;
    outer_timed_out = rt->timed_out;
    if (rt->budget_ms != 0) {
        rt->deadline_ms = SDL_GetTicks() + DTR_CAPTURE_BUDGET_MS + 1;
    }
    rt->timed_out = false;

    msg = JS_ToCString(rt->ctx, exc);
    if (msg != NULL) {
        SDL_snprintf(rt->error_msg, DTR_ERROR_MSG_LEN, "%s", msg);
        JS_FreeCString(rt->ctx, msg);
    } else {
        prv_drop_exception(rt);
        SDL_strlcpy(rt->error_msg,
                    rt->timed_out ? "Error (reading its message took too long)" : "Unknown error",
                    DTR_ERROR_MSG_LEN);
    }

    // The stack says where: it goes under the message, and its line on the error screen
    rt->error_line = 0;
    stack          = JS_GetPropertyStr(rt->ctx, exc, "stack");
    if (JS_IsString(stack)) {
        stk = JS_ToCString(rt->ctx, stack);
        if (stk != NULL) {
            // Append first line of stack to message
            size_t cur_len;

            rt->error_line = prv_stack_line(stk);
            cur_len        = SDL_strlen(rt->error_msg);
            SDL_snprintf(rt->error_msg + cur_len, DTR_ERROR_MSG_LEN - cur_len, "\n%s", stk);
            JS_FreeCString(rt->ctx, stk);
        }
    }
    JS_FreeValue(rt->ctx, stack);
    prv_drop_exception(rt);

    JS_FreeValue(rt->ctx, exc);
    rt->deadline_ms = outer_deadline;
    rt->timed_out   = outer_timed_out;
    if (rt->timed_out) {
        prv_timeout_message(rt);
    }
    rt->error_active = true;

    SDL_Log("JS Error (line %d): %s", rt->error_line, rt->error_msg);
#if DEV_BUILD
    if (rt->console != NULL) {
        dtr_host_log(rt->console->host, rt->console, DTR_DEV_ERROR, rt->error_msg);
    }
#endif
}

// ------------------------------------------------------------------
// ES module normalizer + loader
// ------------------------------------------------------------------

/**
 * \brief           Collapse "." and ".." segments of a relative path in place.
 *
 * ".." never climbs above the start of the path (the cart root); this
 * matches how leading "../" segments have always been treated.
 */
static void prv_collapse_dot_segments(char *path)
{
    const char *src;
    char       *dst;

    src = path;
    dst = path;
    while (*src != '\0') {
        const char *end;
        size_t      len;

        end = src;
        while (*end != '\0' && *end != '/') {
            ++end;
        }
        len = (size_t)(end - src);

        if (len == 0 || (len == 1 && src[0] == '.')) {
            // Empty or "." segment: drop it
        } else if (len == 2 && src[0] == '.' && src[1] == '.') {
            // ".." segment: remove the previous segment, if any
            while (dst > path && dst[-1] == '/') {
                --dst;
            }
            while (dst > path && dst[-1] != '/') {
                --dst;
            }
        } else {
            if (dst > path && dst[-1] != '/') {
                *dst++ = '/';
            }
            SDL_memmove(dst, src, len);
            dst += len;
        }

        src = (*end == '/') ? end + 1 : end;
    }
    while (dst > path && dst[-1] == '/') {
        --dst;
    }
    *dst = '\0';
}

/**
 * \brief           Resolve a module specifier relative to the importing file.
 *
 * Relative specifiers (starting with "./" or "../") are resolved against
 * the cart's base_path combined with the importing module's path.
 * Absolute specifiers are returned as-is.
 */
static char *
prv_module_normalize(JSContext *ctx, const char *base_name, const char *name, void *opaque)
{
    (void)opaque;

    // Non-relative specifier — return as-is
    if (name[0] != '.') {
        return js_strdup(ctx, name);
    }

    // Find directory portion of base_name
    const char *sep;
    int         base_len;
    int         cap;
    char       *result;

    sep = strrchr(base_name, '/');
    if (sep != NULL) {
        base_len = (int)(sep - base_name);
    } else {
        base_len = 0;
    }

    cap    = base_len + (int)strlen(name) + 2;
    result = js_malloc(ctx, (size_t)cap);
    if (result == NULL) {
        return NULL;
    }

    memcpy(result, base_name, (size_t)base_len);
    result[base_len] = '\0';

    // Resolve leading "./" and "../" segments
    const char *ptr;

    ptr = name;
    for (;;) {
        if (ptr[0] == '.' && ptr[1] == '/') {
            ptr += 2;
        } else if (ptr[0] == '.' && ptr[1] == '.' && ptr[2] == '/') {
            // Walk up one directory
            if (result[0] != '\0') {
                char *last;

                last = strrchr(result, '/');
                if (last != NULL) {
                    *last = '\0';
                } else {
                    result[0] = '\0';
                }
            }
            ptr += 3;
        } else {
            break;
        }
    }

    if (result[0] != '\0') {
        size_t cur;

        cur             = strlen(result);
        result[cur]     = '/';
        result[cur + 1] = '\0';
    }
    SDL_strlcat(result, ptr, (size_t)cap);
    prv_collapse_dot_segments(result);

    return result;
}

/**
 * \brief           Load a JS module file from disk relative to the cart base.
 *
 * The normalizer has already produced a path relative to the cart root,
 * which cart_fs checks stays inside the cart before reading it.
 */
static JSModuleDef *prv_module_loader(JSContext *ctx, const char *module_name, void *opaque)
{
    dtr_console_t  *con;
    char            path[1024];
    size_t          buf_len;
    char           *buf;
    JSValue         func_val;
    JSModuleDef    *mod;
    SDL_PathInfo    info;
    int64_t         mtime = 0;
    dtr_bc_entry_t *cached;

    con = (dtr_console_t *)opaque;
    // A runtime made without a console (the editor's tests) has no cart to import from
    if (con == NULL || con->cart == NULL) {
        JS_ThrowReferenceError(ctx, "module '%s' not found: there is no cart", module_name);
        return NULL;
    }

    if (!dtr_cart_fs_resolve(con->cart->base_path, module_name, path, sizeof(path))) {
        JS_ThrowReferenceError(ctx, "module '%s' is outside the cart folder", module_name);
        return NULL;
    }

    // ---- Bytecode cache fast-path (keyed by a file on disk: not for cart files) ----
    if (!dtr_cart_fs_is_archive(con->cart) && SDL_GetPathInfo(path, &info)) {
        mtime  = (int64_t)info.modify_time;
        cached = prv_bc_lookup(path, mtime);
        if (cached != NULL && cached->buf != NULL) {
            func_val = JS_ReadObject(ctx, cached->buf, cached->len, JS_READ_OBJ_BYTECODE);
            if (!JS_IsException(func_val)) {
                mod = JS_VALUE_GET_PTR(func_val);
                JS_FreeValue(ctx, func_val);
                return mod;
            }
            // Stale cache entry — fall through to recompile.
            JS_FreeValue(ctx, func_val);
        }
    }

    buf = (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, module_name, &buf_len);
    if (buf == NULL) {
        JS_ThrowReferenceError(ctx, "could not load module '%s'", module_name);
        return NULL;
    }

    func_val =
        JS_Eval(ctx, buf, buf_len, module_name, JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
    SDL_free(buf);

    if (JS_IsException(func_val)) {
        return NULL;
    }

    // Cache compiled bytecode (if we have a valid mtime).
    if (mtime != 0) {
        prv_bc_store(path, mtime, ctx, func_val);
    }

    mod = JS_VALUE_GET_PTR(func_val);
    JS_FreeValue(ctx, func_val);
    return mod;
}

/**
 * \brief           Whether a statement that only a module can have starts here
 *
 * That is `import` or `export` with what can follow it: a space, or with no
 * space, as minified code has it, `{`, `*` or a quote. `import(` is a call,
 * which any script can make.
 */
static bool prv_is_module_statement(const char *ptr, const char *end)
{
    if (end - ptr < 7 || (memcmp(ptr, "import", 6) != 0 && memcmp(ptr, "export", 6) != 0)) {
        return false;
    }
    return ptr[6] == ' ' || ptr[6] == '{' || ptr[6] == '*' || ptr[6] == '"' || ptr[6] == '\'';
}

/**
 * \brief           Check whether JS source contains top-level import/export.
 *
 * A simple heuristic: look for them at the start of a line (ignoring leading
 * whitespace). Not a full parser, but reliable for well-formed source, apart
 * from minified code: see prv_may_be_module.
 */
static bool prv_code_is_module(const char *code, size_t len)
{
    const char *end;
    const char *ptr;
    bool        at_line_start;

    end           = code + len;
    ptr           = code;
    at_line_start = true;

    while (ptr < end) {
        char cur;

        cur = *ptr;

        if (at_line_start) {
            // Skip leading whitespace
            if (cur == ' ' || cur == '\t') {
                ++ptr;
                continue;
            }
            // Check for single-line comment — skip entire line
            if (cur == '/' && (ptr + 1) < end && ptr[1] == '/') {
                while (ptr < end && *ptr != '\n') {
                    ++ptr;
                }
                continue;
            }
            // Check for block comment
            if (cur == '/' && (ptr + 1) < end && ptr[1] == '*') {
                ptr += 2;
                while (ptr < end) {
                    if (*ptr == '*' && (ptr + 1) < end && ptr[1] == '/') {
                        ptr += 2;
                        break;
                    }
                    ++ptr;
                }
                continue;
            }
            if (prv_is_module_statement(ptr, end)) {
                return true;
            }
            at_line_start = false;
        }

        if (cur == '\n') {
            at_line_start = true;
        }
        ++ptr;
    }
    return false;
}

/**
 * \brief           Check for import/export in the middle of a line, after a `;` or a `}`
 *
 * Minified code is all on one line. But a string or a comment can hold the same
 * text, so this is only a reason to try: whether the code compiles as a script
 * decides.
 */
static bool prv_may_be_module(const char *code, size_t len)
{
    const char *end = code + len;

    for (const char *ptr = code; ptr < end; ++ptr) {
        if ((*ptr == ';' || *ptr == '}') && prv_is_module_statement(ptr + 1, end)) {
            return true;
        }
    }
    return false;
}

// ------------------------------------------------------------------
// Create / destroy
// ------------------------------------------------------------------

/**
 * \brief           QuickJS interrupt handler: stop a script that outlives its budget
 */
static int prv_interrupt(JSContext *jsctx, void *opaque)
{
    dtr_runtime_t *rt = (dtr_runtime_t *)opaque;

    (void)jsctx;
    if (rt->deadline_ms == 0 || (rt->console != NULL && rt->console->is_editor)) {
        return 0;
    }
    if (SDL_GetTicks() >= rt->deadline_ms) {
        rt->timed_out = true;
        return 1;
    }
    return 0;
}

dtr_runtime_t *dtr_runtime_of(JSContext *ctx)
{
    return (dtr_runtime_t *)JS_GetRuntimeOpaque(JS_GetRuntime(ctx));
}

bool dtr_runtime_out_of_time(dtr_runtime_t *rt)
{
    JSValue exc;

    if (rt == NULL || prv_interrupt(rt->ctx, rt) == 0) {
        return false;
    }
    // As QuickJS stops a script itself: an error no catch block can take
    (void)JS_ThrowInternalError(rt->ctx, "interrupted");
    exc = JS_GetException(rt->ctx);
    JS_SetUncatchableError(rt->ctx, exc);
    (void)JS_Throw(rt->ctx, exc);
    return true;
}

void dtr_runtime_check_timeout(dtr_runtime_t *rt)
{
    if (rt == NULL || !rt->timed_out) {
        return;
    }
    rt->error_msg[0] = '\0';
    prv_timeout_message(rt);
    rt->error_line   = 0;
    rt->error_active = true;
    SDL_Log("JS Error: %s", rt->error_msg);
#if DEV_BUILD
    if (rt->console != NULL) {
        dtr_host_log(rt->console->host, rt->console, DTR_DEV_ERROR, rt->error_msg);
    }
#endif
}

void dtr_runtime_set_time_budget(dtr_runtime_t *rt, uint32_t budget_ms)
{
    if (rt != NULL) {
        rt->budget_ms = budget_ms;
    }
}

void dtr_runtime_watch_begin(dtr_runtime_t *rt)
{
    if (rt == NULL) {
        return;
    }
    if (rt->watch_depth == 0 && rt->budget_ms != 0) {
        // Never 0: that value means idle
        rt->deadline_ms = SDL_GetTicks() + rt->budget_ms + 1;
        rt->timed_out   = false;
    }
    rt->watch_depth += 1;
}

void dtr_runtime_watch_end(dtr_runtime_t *rt)
{
    if (rt == NULL || rt->watch_depth == 0) {
        return;
    }
    rt->watch_depth -= 1;
    if (rt->watch_depth == 0) {
        rt->deadline_ms = 0;
    }
}

#ifdef __EMSCRIPTEN__

/**
 * \brief           Lower the stack limit for C code that calls itself for each level of its data
 * \return          The limit to give to prv_deep_end
 *
 * A level takes little of the stack that QuickJS can measure, 16 bytes for JSON, but far more of
 * the browser's own: at about 90 KB of the one, the other ends in Chromium, and with it the player.
 * So this code gets a quarter of what the script has left: 64 KB at most, which is 4,000 levels of
 * JSON, and less from inside calls, which have used some of the browser's stack too. Functions of
 * the cart that it calls, such as a toJSON, share it. One inside another gets no more than the
 * outer one.
 */
static size_t prv_deep_begin(dtr_runtime_t *rt)
{
    uintptr_t here;
    size_t    used;
    size_t    most;
    size_t    before;

    here   = (uintptr_t)__builtin_frame_address(0);
    used   = rt->stack_base > here ? rt->stack_base - here : 0;
    most   = used + (rt->stack_size > used ? (rt->stack_size - used) / 4 : 0);
    before = rt->stack_limit;
    if (most < before) {
        rt->stack_limit = most;
        JS_SetMaxStackSize(rt->rt, most);
    }
    return before;
}

static void prv_deep_end(dtr_runtime_t *rt, size_t before)
{
    rt->stack_limit = before;
    JS_SetMaxStackSize(rt->rt, before);
}

/** Call a function of prv_guard_deep with the limit of prv_deep_begin */
static JSValue prv_deep_call(JSContext    *ctx,
                             JSValueConst  this_val,
                             int           argc,
                             JSValueConst *argv,
                             int           magic,
                             JSValueConst *data)
{
    dtr_runtime_t *rt;
    size_t         before;
    JSValue        ret;

    (void)data;
    rt     = dtr_runtime_of(ctx);
    before = prv_deep_begin(rt);
    ret    = JS_Call(ctx, rt->deep_funcs[magic], this_val, argc, argv);
    prv_deep_end(rt, before);
    return ret;
}

/** Put prv_deep_call in the place of a function of \p owner, which is released */
static void
prv_guard_deep_func(dtr_runtime_t *rt, int32_t idx, JSValue owner, const char *name, int length)
{
    rt->deep_funcs[idx] = JS_GetPropertyStr(rt->ctx, owner, name);
    (void)JS_DefinePropertyValueStr(
        rt->ctx,
        owner,
        name,
        JS_NewCFunctionData2(rt->ctx, prv_deep_call, name, length, idx, 0, NULL),
        JS_PROP_WRITABLE | JS_PROP_CONFIGURABLE);
    JS_FreeValue(rt->ctx, owner);
}

/** Guard the built-in functions that go as deep as the data they are given */
static void prv_guard_deep(dtr_runtime_t *rt)
{
    JSValue global;
    JSValue array;

    global = JS_GetGlobalObject(rt->ctx);
    array  = JS_GetPropertyStr(rt->ctx, global, "Array");
    prv_guard_deep_func(rt, 0, JS_GetPropertyStr(rt->ctx, global, "JSON"), "parse", 2);
    prv_guard_deep_func(rt, 1, JS_GetPropertyStr(rt->ctx, global, "JSON"), "stringify", 3);
    prv_guard_deep_func(rt, 2, JS_GetPropertyStr(rt->ctx, array, "prototype"), "flat", 0);
    JS_FreeValue(rt->ctx, array);
    JS_FreeValue(rt->ctx, global);
}

#endif // __EMSCRIPTEN__

dtr_runtime_t *dtr_runtime_create(dtr_console_t *con, int32_t heap_mb, int32_t stack_kb)
{
    dtr_runtime_t *rt;

    rt = DTR_CALLOC(1, sizeof(dtr_runtime_t));
    if (rt == NULL) {
        return NULL;
    }

    rt->console   = con;
    rt->budget_ms = DTR_RUNTIME_DEFAULT_BUDGET_MS;

    rt->rt = JS_NewRuntime();
    if (rt->rt == NULL) {
        DTR_FREE(rt);
        return NULL;
    }

    // Apply memory limits
    JS_SetMemoryLimit(rt->rt, (size_t)heap_mb * 1024 * 1024);
    JS_SetMaxStackSize(rt->rt, (size_t)stack_kb * 1024);

    JS_SetInterruptHandler(rt->rt, prv_interrupt, rt);
    // For a native function to find the runtime it was called in (dtr_runtime_of)
    JS_SetRuntimeOpaque(rt->rt, rt);

    rt->ctx = JS_NewContext(rt->rt);
    if (rt->ctx == NULL) {
        JS_FreeRuntime(rt->rt);
        DTR_FREE(rt);
        return NULL;
    }

    // Store console pointer as context opaque for API access
    JS_SetContextOpaque(rt->ctx, con);

#ifdef __EMSCRIPTEN__
    // QuickJS counts the stack from where this is called
    JS_UpdateStackTop(rt->rt);
    rt->stack_base  = (uintptr_t)__builtin_frame_address(0);
    rt->stack_size  = (size_t)stack_kb * 1024;
    rt->stack_limit = rt->stack_size;
    prv_guard_deep(rt);
#endif

    // Register ES module normalizer + loader
    JS_SetModuleLoaderFunc(rt->rt, prv_module_normalize, prv_module_loader, con);

    // Cache frequently used atoms
    rt->atom_init         = JS_NewAtom(rt->ctx, "_init");
    rt->atom_update       = JS_NewAtom(rt->ctx, "_update");
    rt->atom_fixed_update = JS_NewAtom(rt->ctx, "_fixedUpdate");
    rt->atom_draw         = JS_NewAtom(rt->ctx, "_draw");
    rt->atom_save         = JS_NewAtom(rt->ctx, "_save");
    rt->atom_restore      = JS_NewAtom(rt->ctx, "_restore");

    rt->error_active = false;
    rt->error_line   = 0;
    rt->error_msg[0] = '\0';

    return rt;
}

void dtr_runtime_set_limits(dtr_runtime_t *rt, size_t heap_bytes, size_t stack_bytes)
{
    // QuickJS treats 0 as "no limit": never pass it through
    if (rt == NULL || rt->rt == NULL || heap_bytes == 0 || stack_bytes == 0) {
        return;
    }
    JS_SetMemoryLimit(rt->rt, heap_bytes);
    JS_SetMaxStackSize(rt->rt, stack_bytes);
#ifdef __EMSCRIPTEN__
    rt->stack_size  = stack_bytes;
    rt->stack_limit = stack_bytes;
#endif
}

void dtr_runtime_destroy(dtr_runtime_t *rt)
{
    if (rt == NULL) {
        return;
    }

    if (rt->ctx != NULL) {
        JS_FreeAtom(rt->ctx, rt->atom_init);
        JS_FreeAtom(rt->ctx, rt->atom_update);
        JS_FreeAtom(rt->ctx, rt->atom_fixed_update);
        JS_FreeAtom(rt->ctx, rt->atom_draw);
        JS_FreeAtom(rt->ctx, rt->atom_save);
        JS_FreeAtom(rt->ctx, rt->atom_restore);
#ifdef __EMSCRIPTEN__
        for (int32_t idx = 0; idx < DTR_DEEP_FUNCS; ++idx) {
            JS_FreeValue(rt->ctx, rt->deep_funcs[idx]);
        }
#endif
        JS_FreeContext(rt->ctx);
    }
    if (rt->rt != NULL) {
        JS_FreeRuntime(rt->rt);
    }

    DTR_FREE(rt);
}

// ------------------------------------------------------------------
// Eval
// ------------------------------------------------------------------

/**
 * \brief           Report a module evaluation promise that was rejected as the error
 * \return          true if it was rejected
 */
static bool prv_module_rejected(dtr_runtime_t *rt, JSValueConst promise)
{
    if (JS_PromiseState(rt->ctx, promise) != JS_PROMISE_REJECTED) {
        return false;
    }
    JS_Throw(rt->ctx, JS_PromiseResult(rt->ctx, promise));
    dtr_runtime_capture_exception(rt);
    return true;
}

static bool prv_runtime_eval(dtr_runtime_t *rt, const char *code, size_t len, const char *filename)
{
    JSValue result;
    bool    is_module;
    bool    was_active;

    is_module = prv_code_is_module(code, len);
    if (!is_module && prv_may_be_module(code, len)) {
        // A script can't have those statements, so one that has them doesn't compile
        result =
            JS_Eval(rt->ctx, code, len, filename, JS_EVAL_TYPE_GLOBAL | JS_EVAL_FLAG_COMPILE_ONLY);
        if (JS_IsException(result)) {
            JS_FreeValue(rt->ctx, JS_GetException(rt->ctx));
            is_module = true;
        }
        JS_FreeValue(rt->ctx, result);
    }

    if (is_module) {
        JSModuleDef *mod;

        // Compile the module without executing it
        result =
            JS_Eval(rt->ctx, code, len, filename, JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
        if (JS_IsException(result)) {
            dtr_runtime_capture_exception(rt);
            JS_FreeValue(rt->ctx, result);
            return false;
        }

        mod = JS_VALUE_GET_PTR(result);

        // Execute the compiled module
        result = JS_EvalFunction(rt->ctx, result);
        if (JS_IsException(result)) {
            dtr_runtime_capture_exception(rt);
            JS_FreeValue(rt->ctx, result);
            return false;
        }
        // A module's evaluation is a promise: a throw (or the time limit) rejects it
        if (prv_module_rejected(rt, result)) {
            JS_FreeValue(rt->ctx, result);
            return false;
        }

        // Drain pending jobs (module execution may create promises); a module with a
        // top-level await finishes here, so look at the promise again afterwards
        was_active = rt->error_active;
        dtr_runtime_drain_jobs(rt);
        if ((rt->error_active && !was_active) || prv_module_rejected(rt, result)) {
            JS_FreeValue(rt->ctx, result);
            return false;
        }
        JS_FreeValue(rt->ctx, result);

        // Promote exported lifecycle functions to the global object
        {
            JSValue ns;
            JSValue global;
            JSAtom  atoms[] = {rt->atom_init,
                               rt->atom_update,
                               rt->atom_fixed_update,
                               rt->atom_draw,
                               rt->atom_save,
                               rt->atom_restore};
            int32_t cnt;
            int32_t idx;

            ns     = JS_GetModuleNamespace(rt->ctx, mod);
            global = JS_GetGlobalObject(rt->ctx);
            cnt    = (int32_t)(sizeof(atoms) / sizeof(atoms[0]));

            for (idx = 0; idx < cnt; ++idx) {
                JSValue val;

                val = JS_GetProperty(rt->ctx, ns, atoms[idx]);
                if (JS_IsFunction(rt->ctx, val)) {
                    JS_SetProperty(rt->ctx, global, atoms[idx], JS_DupValue(rt->ctx, val));
                }
                JS_FreeValue(rt->ctx, val);
            }

            JS_FreeValue(rt->ctx, global);
            JS_FreeValue(rt->ctx, ns);
        }
    } else {
        result = JS_Eval(rt->ctx, code, len, filename, JS_EVAL_TYPE_GLOBAL);
        if (JS_IsException(result)) {
            dtr_runtime_capture_exception(rt);
            JS_FreeValue(rt->ctx, result);
            return false;
        }
        JS_FreeValue(rt->ctx, result);
    }

    return true;
}

bool dtr_runtime_eval(dtr_runtime_t *rt, const char *code, size_t len, const char *filename)
{
    bool ok;

    dtr_runtime_watch_begin(rt);
    ok = prv_runtime_eval(rt, code, len, filename);
    dtr_runtime_watch_end(rt);
    return ok;
}

// ------------------------------------------------------------------
// Call global function by atom
// ------------------------------------------------------------------

/**
 * \brief           Call a global function of the cart's by name, if it has one
 *
 * Timed from before the name is looked up: `_update` may be a getter, which is
 * the cart's code as much as the function is.
 */
static bool prv_call_global(dtr_runtime_t *rt, JSAtom name, int argc, JSValue *argv)
{
    JSValue global;
    JSValue func;
    JSValue result;
    bool    okay;

    if (rt->error_active) {
        return false;
    }

    global = JS_GetGlobalObject(rt->ctx);
    dtr_runtime_watch_begin(rt);
    func = JS_GetProperty(rt->ctx, global, name);

    if (JS_IsException(func)) {
        // The getter threw, or was stopped by the time limit
        dtr_runtime_watch_end(rt);
        dtr_runtime_capture_exception(rt);
        JS_FreeValue(rt->ctx, global);
        return false;
    }
    if (!JS_IsFunction(rt->ctx, func)) {
        // Function not defined — not an error, just skip
        dtr_runtime_watch_end(rt);
        JS_FreeValue(rt->ctx, func);
        JS_FreeValue(rt->ctx, global);
        return true;
    }

    result = JS_Call(rt->ctx, func, global, argc, argv);
    dtr_runtime_watch_end(rt);
    okay = !JS_IsException(result);
    if (!okay) {
        dtr_runtime_capture_exception(rt);
    }

    JS_FreeValue(rt->ctx, result);
    JS_FreeValue(rt->ctx, func);
    JS_FreeValue(rt->ctx, global);
    return okay;
}

bool dtr_runtime_call(dtr_runtime_t *rt, JSAtom name)
{
    return prv_call_global(rt, name, 0, NULL);
}

// ------------------------------------------------------------------
// Call global function by atom with arguments
// ------------------------------------------------------------------

bool dtr_runtime_call_argv(dtr_runtime_t *rt, JSAtom name, int argc, JSValue *argv)
{
    return prv_call_global(rt, name, argc, argv);
}

// ------------------------------------------------------------------
// Drain microtasks
// ------------------------------------------------------------------

void dtr_runtime_drain_jobs(dtr_runtime_t *rt)
{
    JSContext *pctx;

    dtr_runtime_watch_begin(rt);
    for (;;) {
        int32_t err;

        err = JS_ExecutePendingJob(rt->rt, &pctx);
        if (err <= 0) {
            if (err < 0) {
                dtr_runtime_capture_exception(rt);
            }
            break;
        }
    }
    dtr_runtime_watch_end(rt);
}

// ------------------------------------------------------------------
// JSON parsing
// ------------------------------------------------------------------

JSValue dtr_runtime_read_json(JSContext *ctx, const char *json, size_t len, const char *what)
{
#ifdef __EMSCRIPTEN__
    dtr_runtime_t *rt;
    size_t         before;
    JSValue        result;

    // A context that dtr_runtime_create did not make has no runtime here
    rt = dtr_runtime_of(ctx);
    if (rt != NULL) {
        before = prv_deep_begin(rt);
        result = JS_ParseJSON(ctx, json, len, what);
        prv_deep_end(rt, before);
        return result;
    }
#endif
    return JS_ParseJSON(ctx, json, len, what);
}

JSValue dtr_runtime_parse_json(dtr_runtime_t *rt, const char *json, size_t len)
{
    JSValue result;

    result = dtr_runtime_read_json(rt->ctx, json, len, "<json>");
    if (JS_IsException(result)) {
        dtr_runtime_capture_exception(rt);
    }
    return result;
}

// ------------------------------------------------------------------
// Clear error
// ------------------------------------------------------------------

void dtr_runtime_clear_error(dtr_runtime_t *rt)
{
    rt->error_active = false;
    rt->error_line   = 0;
    rt->error_msg[0] = '\0';
}
