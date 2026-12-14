/**
 * Turnstile Emulator: a drop-in replacement for Cloudflare's `api.js` for staging and CI.
 * Tokens are requested from the app's emulator endpoint and verified locally by the backend.
 */
(function () {
    'use strict';

    const config = Object.assign(
        { outcome: 'pass', tokenUrl: '/turnstile-emulator/token' },
        window.TurnstileEmulatorConfig
    );

    const COOKIE = 'turnstile-emulator';
    const OUTCOMES = ['pass', 'interactive', 'block', 'fail', 'spent'];
    const PENDING_DELAY = 500;
    const LIFETIME = 300000;
    const BLOCK_KEYS = ['2x00000000000000000000AB', '2x00000000000000000000BB'];
    const INTERACTIVE_KEY = '3x00000000000000000000FF';
    const CALLBACKS = [
        'callback', 'error-callback', 'expired-callback', 'before-interactive-callback',
        'after-interactive-callback', 'unsupported-callback', 'timeout-callback',
    ];

    const widgets = new Map();
    let counter = 0;

    // --- Script query and cookie --------------------------------------------------------------

    const scriptSource = (document.currentScript && document.currentScript.src) || '';
    const scriptQuery = new URLSearchParams(scriptSource.includes('?') ? scriptSource.split('?')[1] : '');

    /** Returns the outcome stored in the cookie, or null when absent or invalid. */
    function readCookie() {
        const entry = document.cookie.split('; ').find((item) => item.startsWith(COOKIE + '='));
        const value = entry ? entry.slice(COOKIE.length + 1) : null;

        return OUTCOMES.includes(value) ? value : null;
    }

    /** Stores the outcome in the cookie, or clears it when the value is empty. */
    function writeCookie(value) {
        document.cookie = value
            ? `${COOKIE}=${value}; path=/; SameSite=Lax`
            : `${COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax`;
    }

    // The page query (`?turnstile-emulator=<outcome>`) sets the cookie; an empty value clears it.
    const pageOutcome = new URLSearchParams(location.search).get(COOKIE);
    if (pageOutcome === '' || OUTCOMES.includes(pageOutcome)) {
        writeCookie(pageOutcome);
    }

    /** Returns the outcome the widget runs with: JS call, cookie, dummy site key, then config. */
    function effectiveOutcome(widget) {
        const sitekey = widget.opts.sitekey;
        const byKey = BLOCK_KEYS.includes(sitekey) ? 'block' : (sitekey === INTERACTIVE_KEY ? 'interactive' : null);

        return widget.override || readCookie() || byKey || config.outcome;
    }

    // --- Options ------------------------------------------------------------------------------

    /** Resolves a callback given as function or as the name of a global function. */
    function resolveCallback(value) {
        const callback = typeof value === 'string' ? window[value] : value;

        return typeof callback === 'function' ? callback : null;
    }

    /** Merges explicit render options over the container `data-*` attributes, then applies defaults. */
    function resolveOptions(container, explicit) {
        const pick = (name, fallback) => explicit[name] ?? container.getAttribute('data-' + name) ?? fallback;

        const opts = {
            sitekey: pick('sitekey', ''),
            action: pick('action', ''),
            cdata: explicit.cData ?? explicit.cdata ?? container.getAttribute('data-cdata') ?? '',
            theme: pick('theme', 'auto'),
            language: pick('language', 'auto'),
            tabindex: Number(pick('tabindex', 0)),
            responseField: String(pick('response-field', true)) !== 'false',
            responseFieldName: pick('response-field-name', 'cf-turnstile-response'),
            size: pick('size', 'normal'),
            retry: pick('retry', 'auto'),
            retryInterval: Number(pick('retry-interval', 8000)),
            refreshExpired: pick('refresh-expired', 'auto'),
            refreshTimeout: pick('refresh-timeout', 'auto'),
            appearance: pick('appearance', 'always'),
            execution: pick('execution', 'render'),
            callbacks: {},
        };

        CALLBACKS.forEach((name) => {
            opts.callbacks[name] = resolveCallback(pick(name, null));
        });

        return opts;
    }

    // --- Widget lookup ------------------------------------------------------------------------

    /** Finds a widget by id, container element or selector; defaults to the first widget. */
    function find(reference) {
        if (reference === undefined || reference === null) {
            return widgets.values().next().value;
        }

        if (typeof reference === 'string' && widgets.has(reference)) {
            return widgets.get(reference);
        }

        const element = typeof reference === 'string' ? document.querySelector(reference) : reference;

        return [...widgets.values()].find((widget) => widget.container === element);
    }

    // --- UI -----------------------------------------------------------------------------------

    /** Builds the inline-styled widget UI and the hidden response input. */
    function buildUi(widget) {
        const { opts } = widget;
        const dark = opts.theme === 'dark'
            || (opts.theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        const compact = opts.size === 'compact';

        const root = document.createElement('div');
        root.id = widget.id;
        root.setAttribute('data-turnstile-emulator-ui', '');
        Object.assign(root.style, {
            display: 'flex', alignItems: 'center', boxSizing: 'border-box', gap: '12px', padding: '0 12px',
            flexDirection: compact ? 'column' : 'row', justifyContent: compact ? 'center' : 'flex-start',
            width: compact ? '150px' : (opts.size === 'flexible' ? '100%' : '300px'),
            minWidth: opts.size === 'flexible' ? '300px' : '',
            height: compact ? '140px' : '65px',
            border: '1px solid ' + (dark ? '#4a4a4a' : '#e0e0e0'),
            background: dark ? '#232323' : '#fafafa', color: dark ? '#f5f5f5' : '#1d1d1d',
            fontFamily: 'system-ui, sans-serif', fontSize: '14px',
        });

        const box = document.createElement('button');
        box.type = 'button';
        box.setAttribute('role', 'checkbox');
        box.setAttribute('aria-label', 'Verify you are human');
        box.tabIndex = opts.tabindex;
        Object.assign(box.style, {
            width: '24px', height: '24px', cursor: 'pointer', display: 'none',
            border: '2px solid #888', borderRadius: '3px', background: 'transparent',
        });
        box.addEventListener('click', () => {
            if (widget.state === 'interactive') {
                click(widget);
            }
        });

        const status = document.createElement('span');
        status.style.flex = '1';

        const refresh = document.createElement('a');
        refresh.href = '#';
        refresh.textContent = 'Refresh';
        refresh.style.display = 'none';
        refresh.addEventListener('click', (event) => {
            event.preventDefault();
            run(widget);
        });

        const label = document.createElement('span');
        label.textContent = 'Turnstile Emulator';
        Object.assign(label.style, { fontSize: '10px', opacity: '0.7' });

        root.append(box, status, refresh, label);
        widget.container.appendChild(root);
        widget.ui = { root, box, status, refresh };

        if (opts.responseField) {
            widget.input = document.createElement('input');
            widget.input.type = 'hidden';
            widget.input.name = opts.responseFieldName;
            widget.input.value = '';
            widget.container.appendChild(widget.input);
        }
    }

    /** Reflects the widget state on the container attribute and the visible UI. */
    function setState(widget, state) {
        widget.state = state;
        widget.container.setAttribute('data-turnstile-emulator-state', state);

        const { appearance, sitekey } = widget.opts;
        const running = state === 'pending' || state === 'interactive';
        const visible = !sitekey.endsWith('BB') && (
            appearance === 'execute' ? running : (appearance === 'interaction-only' ? state === 'interactive' : true)
        );
        const texts = {
            idle: '', pending: 'Verifying...', interactive: 'Verify you are human', solved: 'Success!',
            expired: 'Expired', error: 'Error ' + widget.code,
        };

        widget.ui.root.style.display = visible ? 'flex' : 'none';
        widget.ui.status.textContent = texts[state];
        widget.ui.box.style.display = state === 'interactive' ? 'block' : 'none';
        widget.ui.refresh.style.display = state === 'expired' && widget.manual ? 'inline' : 'none';
    }

    // --- Run cycle ----------------------------------------------------------------------------

    /** Calls a widget callback when it is defined. */
    function call(widget, name, ...args) {
        const callback = widget.opts.callbacks[name];

        return callback ? callback(...args) : undefined;
    }

    /** Schedules a timer owned by the widget, cancelled on every new run. */
    function after(widget, callback, delay) {
        widget.timers.push(setTimeout(callback, delay));
    }

    /** Cancels every pending timer of the widget. */
    function clearTimers(widget) {
        widget.timers.forEach(clearTimeout);
        widget.timers = [];
    }

    /** Starts a challenge cycle; `immediate` skips the pending delay. */
    function run(widget, immediate) {
        clearTimers(widget);
        widget.run++;
        widget.manual = false;
        widget.token = undefined;
        if (widget.input) {
            widget.input.value = '';
        }
        setState(widget, 'pending');

        const outcome = effectiveOutcome(widget);

        if (outcome === 'interactive') {
            return openInteractive(widget);
        }

        const proceed = () => (outcome === 'block' ? fail(widget, '600010') : finish(widget, outcome));

        if (immediate) {
            proceed();
        } else {
            after(widget, proceed, PENDING_DELAY);
        }
    }

    /** Shows the checkbox and waits for a click until the timeout. */
    function openInteractive(widget) {
        setState(widget, 'interactive');
        call(widget, 'before-interactive-callback');
        after(widget, () => {
            call(widget, 'timeout-callback');
            setState(widget, 'expired');
            applyRefresh(widget, widget.opts.refreshTimeout);
        }, LIFETIME);
    }

    /** Handles the user (or `solve()`) clicking the interactive checkbox. */
    function click(widget) {
        clearTimers(widget);
        call(widget, 'after-interactive-callback');
        setState(widget, 'pending');
        finish(widget, 'pass');
    }

    /** Requests a token for the outcome and resolves the widget with it. */
    async function finish(widget, outcome) {
        const current = widget.run;
        let token;

        try {
            const response = await fetch(config.tokenUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                    sitekey: widget.opts.sitekey, action: widget.opts.action, cdata: widget.opts.cdata, outcome,
                }),
            });
            token = response.ok ? (await response.json()).token : undefined;
        } catch (error) {
            token = undefined;
        }

        if (current !== widget.run) {
            return;
        }

        if (!token) {
            return fail(widget, '300030');
        }

        widget.token = token;
        if (widget.input) {
            widget.input.value = token;
        }
        setState(widget, 'solved');
        call(widget, 'callback', token);
        after(widget, () => expire(widget), LIFETIME);
    }

    /** Puts the widget in error state, reports the code, and retries when configured. */
    function fail(widget, code) {
        clearTimers(widget);
        widget.code = code;
        setState(widget, 'error');

        if (widget.opts.callbacks['error-callback']) {
            call(widget, 'error-callback', code);
        } else {
            console.error('[Turnstile Emulator] error code: ' + code);
        }

        if (widget.opts.retry === 'auto') {
            after(widget, () => run(widget), widget.opts.retryInterval);
        }
    }

    /** Expires the solved token and applies the `refresh-expired` mode. */
    function expire(widget) {
        const token = widget.token;

        clearTimers(widget);
        widget.token = undefined;
        if (widget.input) {
            widget.input.value = '';
        }
        setState(widget, 'expired');
        call(widget, 'expired-callback', token);
        applyRefresh(widget, widget.opts.refreshExpired);
    }

    /** Applies an auto, manual or never refresh mode after an expiry or timeout. */
    function applyRefresh(widget, mode) {
        if (mode === 'auto') {
            run(widget);
        } else if (mode === 'manual') {
            widget.manual = true;
            setState(widget, widget.state);
        }
    }

    // --- Public API ---------------------------------------------------------------------------

    /** Renders a widget in the container and returns its id. */
    function render(target, options) {
        const container = typeof target === 'string' ? document.querySelector(target) : target;

        if (!container) {
            console.error('[Turnstile Emulator] render(): element not found');
            return undefined;
        }

        const existing = find(container);
        if (existing) {
            remove(existing.id);
        }

        const widget = {
            id: 'cf-chl-widget-emu' + counter++,
            container, state: 'idle', token: undefined, code: '', override: null, run: 0, timers: [], manual: false,
            opts: resolveOptions(container, options || {}),
        };

        widgets.set(widget.id, widget);
        buildUi(widget);

        if (widget.opts.execution === 'execute') {
            setState(widget, 'idle');
        } else {
            run(widget);
        }

        return widget.id;
    }

    /** Runs a widget rendered with `execution: execute`; optional params replace action and cData. */
    function execute(reference, params) {
        const widget = find(reference);

        if (widget && widget.state === 'idle') {
            if (params) {
                widget.opts.action = params.action ?? widget.opts.action;
                widget.opts.cdata = params.cData ?? params.cdata ?? widget.opts.cdata;
            }
            run(widget);
        }
    }

    /** Restarts the widget and drops its per-widget outcome override. */
    function reset(reference) {
        const widget = find(reference);

        if (widget) {
            clearTimers(widget);
            widget.override = null;
            widget.run++;
            widget.token = undefined;
            if (widget.input) {
                widget.input.value = '';
            }
            widget.opts.execution === 'execute' ? setState(widget, 'idle') : run(widget);
        }
    }

    /** Removes the widget, its UI and its response input. */
    function remove(reference) {
        const widget = find(reference);

        if (widget) {
            clearTimers(widget);
            widget.run++;
            widget.ui.root.remove();
            widget.input && widget.input.remove();
            widget.container.removeAttribute('data-turnstile-emulator-state');
            widgets.delete(widget.id);
        }
    }

    /** Renders every `.cf-turnstile` element that has no widget yet. */
    function implicitRender() {
        document.querySelectorAll('.cf-turnstile').forEach((element) => {
            if (!find(element)) {
                render(element);
            }
        });
    }

    const emulator = {
        /** Sets (string), clears (null) or reads (undefined) the cookie outcome; returns the effective global one. */
        outcome(value) {
            if (value === null) {
                writeCookie('');
            } else if (OUTCOMES.includes(value)) {
                writeCookie(value);
            }

            return readCookie() || config.outcome;
        },
        /** Forces the widget to pass: clicks an interactive checkbox or runs a passing cycle. */
        solve(reference) {
            const widget = find(reference);

            if (widget) {
                widget.override = 'pass';
                widget.state === 'interactive' ? click(widget) : run(widget, true);
            }
        },
        /** Forces the widget into the error state with the given code. */
        block(reference, code = '600010') {
            const widget = find(reference);

            if (widget) {
                widget.override = 'block';
                widget.run++;
                fail(widget, code);
            }
        },
        /** Expires the widget token now. */
        expire(reference) {
            const widget = find(reference);

            widget && expire(widget);
        },
        /** Returns the widget state, or undefined when there is no widget. */
        state(reference) {
            const widget = find(reference);

            return widget ? widget.state : undefined;
        },
        /** Lists every rendered widget. */
        widgets() {
            return [...widgets.values()].map((widget) => ({ id: widget.id, state: widget.state, token: widget.token }));
        },
    };

    window.turnstile = {
        render,
        execute,
        reset,
        remove,
        getResponse: (reference) => (find(reference) || {}).token,
        isExpired: (reference) => (find(reference) || {}).state === 'expired',
        ready: (callback) => callback(),
        implicitRender,
        emulator,
    };

    if (scriptQuery.get('render') !== 'explicit') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', implicitRender);
        } else {
            implicitRender();
        }
    }

    const onload = resolveCallback(scriptQuery.get('onload'));
    if (onload) {
        onload();
    }
})();
