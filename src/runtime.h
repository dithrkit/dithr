/**
 * \file            runtime.h
 * \brief           QuickJS-NG runtime wrapper — context, js_call, error overlay
 */

#ifndef DTR_RUNTIME_H
#define DTR_RUNTIME_H

#include "console.h"
#include "quickjs_compat.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

// Maximum length of the error message stored for the overlay
#define DTR_ERROR_MSG_LEN 1024

// Built-in functions with a stack limit of their own in a browser (see prv_guard_deep)
#define DTR_DEEP_FUNCS 3

/**
 * \brief           JS runtime wrapper
 */
struct dtr_runtime {
    JSRuntime     *rt;
    JSContext     *ctx;
    dtr_console_t *console;

    // Cached global function atoms
    JSAtom atom_init;
    JSAtom atom_update;
    JSAtom atom_fixed_update;
    JSAtom atom_draw;
    JSAtom atom_save;
    JSAtom atom_restore;

    // Time limit for one callback or module evaluation (see dtr_runtime_watch_begin)
    uint32_t budget_ms;   /**< 0 turns the limit off */
    uint64_t deadline_ms; /**< SDL_GetTicks() value to stop at; 0 while idle */
    int32_t  watch_depth;
    bool     timed_out;

#ifdef __EMSCRIPTEN__
    // For the stack that JSON and Array.prototype.flat may use (see prv_deep_begin)
    uintptr_t stack_base;                 /**< Where the JS stack begins; it grows down from here */
    size_t    stack_size;                 /**< The JS stack limit of a script, in bytes */
    size_t    stack_limit;                /**< The one in force: less inside prv_deep_begin */
    JSValue   deep_funcs[DTR_DEEP_FUNCS]; /**< The functions themselves */
#endif

    // Error overlay state
    bool    error_active;
    char    error_msg[DTR_ERROR_MSG_LEN];
    int32_t error_line;
};

// ------------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------------

/**
 * \brief           Create QuickJS runtime and context with configured limits
 * \param[in]       con: Owning console (stored as context opaque)
 * \param[in]       heap_mb: JS heap limit in megabytes
 * \param[in]       stack_kb: JS stack limit in kilobytes
 * \return          Runtime pointer, or NULL on failure
 */
dtr_runtime_t *dtr_runtime_create(dtr_console_t *con, int32_t heap_mb, int32_t stack_kb);

/**
 * \brief           Destroy runtime and free all JS resources
 */
void dtr_runtime_destroy(dtr_runtime_t *rt);

/**
 * \brief           Change the JS heap and stack limits of a live runtime
 * \param[in]       rt: Runtime (may be NULL)
 * \param[in]       heap_bytes: Heap limit in bytes (must be > 0)
 * \param[in]       stack_bytes: Stack limit in bytes (must be > 0)
 */
void dtr_runtime_set_limits(dtr_runtime_t *rt, size_t heap_bytes, size_t stack_bytes);

/**
 * \brief           Drop all entries from the process-wide module bytecode
 *                  cache.  Call from console teardown.
 */
void dtr_runtime_bc_cache_clear(void);

// ------------------------------------------------------------------------
// Evaluation and invocation
// ------------------------------------------------------------------------

/**
 * \brief           Evaluate a JS source string in the current context
 * \param[in]       rt: Runtime
 * \param[in]       code: JS source code
 * \param[in]       len: Length of code in bytes
 * \param[in]       filename: Source file name for error reporting
 * \return          true on success
 */
bool dtr_runtime_eval(dtr_runtime_t *rt, const char *code, size_t len, const char *filename);

/**
 * \brief           Call a named global JS function with error handling
 * \note            On exception: captures message + line, sets error_active,
 *                  renders overlay. Runtime stays alive.
 * \param[in]       rt: Runtime
 * \param[in]       name: Atom of the global function to call
 * \return          true on success, false if exception occurred
 */
bool dtr_runtime_call(dtr_runtime_t *rt, JSAtom name);

/**
 * \brief           Call a named global JS function with arguments
 * \param[in]       rt: Runtime
 * \param[in]       name: Atom of the global function to call
 * \param[in]       argc: Number of arguments
 * \param[in]       argv: Argument array (caller retains ownership)
 * \return          true on success, false if exception occurred
 */
bool dtr_runtime_call_argv(dtr_runtime_t *rt, JSAtom name, int argc, JSValue *argv);

/**
 * \brief           Drain pending QuickJS microtasks
 */
void dtr_runtime_drain_jobs(dtr_runtime_t *rt);

/**
 * Capture the pending QuickJS exception into the runtime error overlay.
 */
void dtr_runtime_capture_exception(dtr_runtime_t *rt);

/**
 * \brief           JS_ParseJSON for text from a file, which may be nested without end
 * \param[in]       ctx: JS context to parse in
 * \param[in]       json: JSON text, with a zero byte after it
 * \param[in]       len: Length of \p json in bytes, without the zero byte
 * \param[in]       what: File name for the error
 * \return          Parsed value to free, or JS_EXCEPTION: a RangeError if it is nested too deep
 *
 * In a browser JS_ParseJSON itself could end the page's own stack, and with it the player.
 */
JSValue dtr_runtime_read_json(JSContext *ctx, const char *json, size_t len, const char *what);

/**
 * \brief           Parse a JSON string using the JS context
 * \param[in]       rt: Runtime
 * \param[in]       json: JSON string
 * \param[in]       len: Length of json
 * \return          Parsed JS value (caller must JS_FreeValue)
 */
JSValue dtr_runtime_parse_json(dtr_runtime_t *rt, const char *json, size_t len);

/** Default time one callback or module evaluation may run, in milliseconds */
#define DTR_RUNTIME_DEFAULT_BUDGET_MS 5000

/**
 * \brief           Set how long one callback or module evaluation may run
 *
 * Past the budget, QuickJS stops the script and the error screen shows. The
 * clock is SDL_GetTicks(), which also works under WASM. The editor program
 * is exempt.
 *
 * \param[in]       rt: Runtime
 * \param[in]       budget_ms: Milliseconds; 0 turns the limit off
 */
void dtr_runtime_set_time_budget(dtr_runtime_t *rt, uint32_t budget_ms);

/**
 * \brief           Start timing a run of script code (calls nest; the outermost starts the clock)
 *
 * dtr_runtime_eval, dtr_runtime_call and dtr_runtime_call_argv do this
 * themselves; use it around other direct calls into the context.
 */
void dtr_runtime_watch_begin(dtr_runtime_t *rt);

/**
 * \brief           Show the error screen if the time limit stopped script code run outside
 *                  the calls above (event handlers, which log and carry on)
 *
 * Call after dtr_runtime_watch_end. Does nothing if the limit was not hit.
 */
void dtr_runtime_check_timeout(dtr_runtime_t *rt);

/**
 * \brief           The runtime a context belongs to
 *
 * Not always the console's: while reloaded code is evaluated, the console
 * still holds the runtime being replaced.
 */
dtr_runtime_t *dtr_runtime_of(JSContext *ctx);

/**
 * \brief           For a native call that can run long: whether the script's time is up
 *
 * The time limit stops script code, not a native function it called, so one
 * whose work a cart's numbers set (a batch of sprites) asks this now and then.
 *
 * \return          true if the limit was hit. An error no catch block takes is
 *                  then pending: return JS_EXCEPTION at once.
 */
bool dtr_runtime_out_of_time(dtr_runtime_t *rt);

/**
 * \brief           Stop timing started by dtr_runtime_watch_begin
 */
void dtr_runtime_watch_end(dtr_runtime_t *rt);

/**
 * \brief           Clear the error state and resume execution
 */
void dtr_runtime_clear_error(dtr_runtime_t *rt);

// ------------------------------------------------------------------------
// API registration — called by each api module
// ------------------------------------------------------------------------

/**
 * \brief           Register all JS API namespaces on the global object
 * \param[in]       rt: Runtime (context must already exist)
 */
void dtr_api_register_all(dtr_runtime_t *rt);

/**
 * \brief           Release JS values the API modules hold for a runtime
 *
 * Call before \p rt is destroyed or replaced (shutdown, restart, hot
 * reload): those values belong to it and must not outlive it.
 * \param[in]       rt: Runtime about to be destroyed (may be NULL)
 */
void dtr_api_release_runtime(dtr_runtime_t *rt);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_RUNTIME_H
