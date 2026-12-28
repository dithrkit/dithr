/**
 * @file  no-boot.js
 * @brief Leaves the boot screen out of a page, for the tests of what comes after it.
 *        boot.spec.js tests the boot screen itself.
 */

/** For addInitScript of a page or a context: whatever config the page has, it says so */
function noBoot() {
    let config = { bootScreen: false };
    Object.defineProperty(window, "__dithrWebConfig", {
        configurable: true,
        get: () => config,
        set: (value) => {
            config = { ...value, bootScreen: false };
        },
    });
}

module.exports = { noBoot };
