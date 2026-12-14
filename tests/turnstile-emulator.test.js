import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../resources/js/turnstile-emulator.js'), 'utf-8');

let tokens;

/** Evaluates the emulator like the browser would, with the config global and optional script URL. */
function load({ config = {}, src = '' } = {}) {
    window.TurnstileEmulatorConfig = { outcome: 'pass', tokenUrl: '/token', ...config };
    Object.defineProperty(document, 'currentScript', { value: src ? { src } : null, configurable: true });
    new Function(source)();
}

/** Appends a container to the body and returns it. */
function container(attributes = {}) {
    const element = document.createElement('div');
    Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
    document.body.appendChild(element);
    return element;
}

const state = (element) => element.getAttribute('data-turnstile-emulator-state');
const settle = (ms) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
    vi.useFakeTimers();
    tokens = 0;
    vi.stubGlobal('fetch', vi.fn(async (url, init) => (
        { ok: true, json: async () => ({ token: 'EMU.' + ++tokens + ':' + JSON.parse(init.body).outcome }) }
    )));
    document.cookie = 'turnstile-emulator=; path=/; max-age=0';
    document.body.innerHTML = '';
    delete window.turnstile;
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('rendering', () => {
    it('renders explicitly by selector or element and returns incremental ids', () => {
        load();
        const a = container({ id: 'a' });
        const b = container();

        expect(window.turnstile.render('#a', { sitekey: 'k' })).toBe('cf-chl-widget-emu0');
        expect(window.turnstile.render(b)).toBe('cf-chl-widget-emu1');
        expect(a.querySelector('#cf-chl-widget-emu0').textContent).toContain('Turnstile Emulator');
        expect(state(a)).toBe('pending');
    });

    it('returns undefined and logs when the container is missing', () => {
        load();
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(window.turnstile.render('#nope')).toBeUndefined();
        expect(error).toHaveBeenCalled();
    });

    it('implicitly renders .cf-turnstile elements on load', () => {
        const element = container({ class: 'cf-turnstile', 'data-sitekey': 'k' });
        load();

        expect(window.turnstile.emulator.widgets()).toHaveLength(1);
        expect(state(element)).toBe('pending');
    });

    it('skips implicit render with render=explicit, and implicitRender() renders later', () => {
        const element = container({ class: 'cf-turnstile' });
        load({ src: 'http://x/api.js?render=explicit' });

        expect(window.turnstile.emulator.widgets()).toHaveLength(0);
        window.turnstile.implicitRender();
        window.turnstile.implicitRender();
        expect(window.turnstile.emulator.widgets()).toHaveLength(1);
        expect(state(element)).toBe('pending');
    });

    it('calls the onload global function from the script query', () => {
        window.ready = vi.fn();
        load({ src: 'http://x/api.js?render=explicit&onload=ready' });

        expect(window.ready).toHaveBeenCalledOnce();
    });

    it('calls ready callbacks', () => {
        load();
        const callback = vi.fn();
        window.turnstile.ready(callback);

        expect(callback).toHaveBeenCalledOnce();
    });
});

describe('options', () => {
    it('lets explicit options override data attributes and resolves string callbacks', async () => {
        window.named = vi.fn();
        const explicit = vi.fn();
        load();
        const element = container({ 'data-sitekey': 'attr', 'data-callback': 'named', 'data-response-field-name': 'from-attr' });

        window.turnstile.render(element, { callback: explicit, 'response-field-name': 'from-js' });
        await settle(500);

        expect(explicit).toHaveBeenCalledOnce();
        expect(window.named).not.toHaveBeenCalled();
        expect(element.querySelector('input[name="from-js"]').value).toMatch(/^EMU\./);
        expect(JSON.parse(fetch.mock.calls[0][1].body).sitekey).toBe('attr');

        const other = container({ 'data-callback': 'named' });
        window.turnstile.render(other);
        await settle(500);
        expect(window.named).toHaveBeenCalledOnce();
    });

    it('sends action and cData (either spelling) in the token request', async () => {
        load();
        window.turnstile.render(container(), { sitekey: 'k', action: 'login', cData: 'abc' });
        window.turnstile.render(container({ 'data-cdata': 'xyz', 'data-action': 'pay' }));
        await settle(500);

        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ sitekey: 'k', action: 'login', cdata: 'abc', outcome: 'pass' });
        expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ action: 'pay', cdata: 'xyz' });
    });

    it('uses the default response field name and honours response-field=false', async () => {
        load();
        const a = container();
        const b = container();
        window.turnstile.render(a);
        window.turnstile.render(b, { 'response-field': false });
        await settle(500);

        expect(a.querySelector('input[name="cf-turnstile-response"]').value).toMatch(/^EMU\./);
        expect(b.querySelector('input')).toBeNull();
    });

    it('draws sizes and themes with inline styles', () => {
        load();
        const sizes = { normal: ['300px', '65px'], compact: ['150px', '140px'], flexible: ['100%', '65px'] };

        Object.entries(sizes).forEach(([size, [width, height]]) => {
            const element = container();
            window.turnstile.render(element, { size, theme: 'dark' });
            const ui = element.firstElementChild;
            expect(ui.style.width).toBe(width);
            expect(ui.style.height).toBe(height);
        });
    });

    it('applies the tabindex to the checkbox', () => {
        load();
        const element = container();
        window.turnstile.render(element, { tabindex: 3 });

        expect(element.querySelector('button').tabIndex).toBe(3);
    });
});

describe('run cycle', () => {
    it('stays pending for 500 ms, then solves with the token and callback', async () => {
        load();
        const callback = vi.fn();
        const element = container();
        window.turnstile.render(element, { callback });

        await settle(499);
        expect(state(element)).toBe('pending');
        await settle(1);

        expect(state(element)).toBe('solved');
        expect(callback).toHaveBeenCalledWith('EMU.1:pass');
        expect(window.turnstile.getResponse()).toBe('EMU.1:pass');
        expect(window.turnstile.isExpired()).toBe(false);
        expect(fetch.mock.calls[0][0]).toBe('/token');
        expect(fetch.mock.calls[0][1].method).toBe('POST');
    });

    it('reports a non-200 token response as error 300030', async () => {
        load();
        fetch.mockResolvedValue({ ok: false });
        const errorCallback = vi.fn();
        const element = container();
        window.turnstile.render(element, { 'error-callback': errorCallback, retry: 'never' });
        await settle(500);

        expect(state(element)).toBe('error');
        expect(errorCallback).toHaveBeenCalledWith('300030');
    });

    it('reset() restarts the widget and clears the token', async () => {
        load();
        const element = container();
        window.turnstile.render(element);
        await settle(500);
        window.turnstile.reset();

        expect(state(element)).toBe('pending');
        expect(window.turnstile.getResponse()).toBeUndefined();
        await settle(500);
        expect(window.turnstile.getResponse()).toBe('EMU.2:pass');
    });

    it('remove() deletes the widget, its UI and its input', async () => {
        load();
        const element = container();
        const id = window.turnstile.render(element);
        await settle(500);
        window.turnstile.remove(id);

        expect(element.children).toHaveLength(0);
        expect(window.turnstile.emulator.widgets()).toHaveLength(0);
        expect(window.turnstile.getResponse(id)).toBeUndefined();
    });

    it('addresses widgets by id, element, selector and defaults to the first', async () => {
        load();
        const first = container();
        const second = container({ id: 'second' });
        const firstId = window.turnstile.render(first);
        const secondId = window.turnstile.render(second);
        await settle(500);

        expect(window.turnstile.getResponse(firstId)).toBe('EMU.1:pass');
        expect(window.turnstile.getResponse(secondId)).toBe('EMU.2:pass');
        expect(window.turnstile.getResponse('#second')).toBe('EMU.2:pass');
        expect(window.turnstile.getResponse(second)).toBe('EMU.2:pass');
        expect(window.turnstile.getResponse()).toBe('EMU.1:pass');
    });
});

describe('outcomes and precedence', () => {
    it.each(['fail', 'spent'])('requests a %s token and still solves the widget', async (outcome) => {
        load({ config: { outcome } });
        const element = container();
        window.turnstile.render(element);
        await settle(500);

        expect(state(element)).toBe('solved');
        expect(window.turnstile.getResponse()).toBe('EMU.1:' + outcome);
    });

    it('blocks with code 600010 and logs when there is no error-callback', async () => {
        load({ config: { outcome: 'block' } });
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const element = container();
        window.turnstile.render(element, { retry: 'never' });
        await settle(500);

        expect(state(element)).toBe('error');
        expect(error).toHaveBeenCalledWith(expect.stringContaining('600010'));
        expect(fetch).not.toHaveBeenCalled();
    });

    it('retries automatically after retry-interval, never with retry=never', async () => {
        load({ config: { outcome: 'block' } });
        const errorCallback = vi.fn();
        window.turnstile.render(container(), { 'error-callback': errorCallback, 'retry-interval': 1000 });
        window.turnstile.render(container(), { 'error-callback': errorCallback, retry: 'never' });
        await settle(500);
        expect(errorCallback).toHaveBeenCalledTimes(2);

        await settle(1000 + 500);
        expect(errorCallback).toHaveBeenCalledTimes(3);
    });

    it('maps dummy site keys', async () => {
        load();
        const keys = {
            '2x00000000000000000000AB': 'error',
            '2x00000000000000000000BB': 'error',
            '3x00000000000000000000FF': 'interactive',
            '1x00000000000000000000AA': 'solved',
        };
        const elements = Object.keys(keys).map((sitekey) => {
            const element = container();
            window.turnstile.render(element, { sitekey, retry: 'never', 'error-callback': () => {} });
            return element;
        });
        await settle(500);

        expect(elements.map(state)).toEqual(Object.values(keys));
    });

    it('hides the UI for invisible site keys', () => {
        load();
        const element = container();
        window.turnstile.render(element, { sitekey: '1x00000000000000000000BB' });

        expect(element.firstElementChild.style.display).toBe('none');
    });

    it('orders precedence: JS call > cookie > site key > config', async () => {
        load({ config: { outcome: 'fail' } });
        const blockKey = '2x00000000000000000000AB';
        const noop = () => {};
        const widget = (options) => {
            const element = container();
            window.turnstile.render(element, { retry: 'never', 'error-callback': noop, ...options });
            return element;
        };

        // site key beats config
        const byKey = widget({ sitekey: blockKey });
        await settle(500);
        expect(state(byKey)).toBe('error');

        // cookie beats site key
        window.turnstile.emulator.outcome('pass');
        const byCookie = widget({ sitekey: blockKey });
        await settle(500);
        expect(state(byCookie)).toBe('solved');
        expect(window.turnstile.getResponse(byCookie)).toMatch(/:pass$/);

        // JS call beats cookie
        window.turnstile.emulator.block(byCookie);
        expect(state(byCookie)).toBe('error');
        window.turnstile.reset(byCookie);
        await settle(500);
        expect(state(byCookie)).toBe('solved');
    });
});

describe('cookie and query', () => {
    it('sets the cookie from the page query and clears it when empty', () => {
        window.history.replaceState({}, '', '/?turnstile-emulator=block');
        load();
        expect(window.turnstile.emulator.outcome()).toBe('block');

        window.history.replaceState({}, '', '/?turnstile-emulator=');
        load();
        expect(window.turnstile.emulator.outcome()).toBe('pass');
        window.history.replaceState({}, '', '/');
    });

    it('outcome() sets, clears and returns the effective global outcome', () => {
        load({ config: { outcome: 'fail' } });

        expect(window.turnstile.emulator.outcome()).toBe('fail');
        expect(window.turnstile.emulator.outcome('block')).toBe('block');
        expect(document.cookie).toContain('turnstile-emulator=block');
        expect(window.turnstile.emulator.outcome(null)).toBe('fail');
    });

    it('applies a cookie outcome to new widgets', async () => {
        load();
        window.turnstile.emulator.outcome('spent');
        window.turnstile.render(container());
        await settle(500);

        expect(window.turnstile.getResponse()).toBe('EMU.1:spent');
    });
});

describe('interactive mode', () => {
    it('shows the checkbox, calls interactive callbacks and passes after a click', async () => {
        load({ config: { outcome: 'interactive' } });
        const before = vi.fn();
        const after = vi.fn();
        const callback = vi.fn();
        const element = container();
        window.turnstile.render(element, { 'before-interactive-callback': before, 'after-interactive-callback': after, callback });

        expect(state(element)).toBe('interactive');
        expect(before).toHaveBeenCalledOnce();
        expect(fetch).not.toHaveBeenCalled();

        element.querySelector('button').click();
        await settle(0);

        expect(after).toHaveBeenCalledOnce();
        expect(state(element)).toBe('solved');
        expect(callback).toHaveBeenCalledWith('EMU.1:pass');
        expect(before.mock.invocationCallOrder[0]).toBeLessThan(after.mock.invocationCallOrder[0]);
    });

    it('solve() clicks a waiting checkbox', async () => {
        load({ config: { outcome: 'interactive' } });
        const element = container();
        window.turnstile.render(element);
        window.turnstile.emulator.solve(element);
        await settle(0);

        expect(state(element)).toBe('solved');
    });

    it.each([['auto', 'interactive'], ['manual', 'expired'], ['never', 'expired']])(
        'times out after 300 s with refresh-timeout=%s', async (mode, expected) => {
            load({ config: { outcome: 'interactive' } });
            const timeout = vi.fn();
            const element = container();
            window.turnstile.render(element, { 'timeout-callback': timeout, 'refresh-timeout': mode });
            await settle(300000);

            expect(timeout).toHaveBeenCalledOnce();
            expect(state(element)).toBe(expected);
        },
    );
});

describe('expiry', () => {
    it('expires 300 s after solve, clears the input and calls expired-callback with the token', async () => {
        load();
        const expired = vi.fn();
        const element = container();
        window.turnstile.render(element, { 'expired-callback': expired, 'refresh-expired': 'never' });
        await settle(500);
        await settle(300000);

        expect(state(element)).toBe('expired');
        expect(expired).toHaveBeenCalledWith('EMU.1:pass');
        expect(element.querySelector('input').value).toBe('');
        expect(window.turnstile.isExpired()).toBe(true);
    });

    it('refreshes automatically with refresh-expired=auto', async () => {
        load();
        const element = container();
        window.turnstile.render(element);
        await settle(500 + 300000);
        expect(state(element)).toBe('pending');
        await settle(500);

        expect(window.turnstile.getResponse()).toBe('EMU.2:pass');
    });

    it('shows a refresh link with refresh-expired=manual that reruns the widget', async () => {
        load();
        const element = container();
        window.turnstile.render(element, { 'refresh-expired': 'manual' });
        await settle(500 + 300000);

        const link = element.querySelector('a');
        expect(link.style.display).toBe('inline');
        link.click();
        expect(state(element)).toBe('pending');
    });

    it('expire() expires a solved widget on demand', async () => {
        load();
        const element = container();
        window.turnstile.render(element, { 'refresh-expired': 'never' });
        await settle(500);
        window.turnstile.emulator.expire();

        expect(state(element)).toBe('expired');
    });
});

describe('execution and appearance', () => {
    it('stays idle with execution=execute until execute() is called', async () => {
        load();
        const element = container();
        const id = window.turnstile.render(element, { execution: 'execute' });
        await settle(1000);

        expect(state(element)).toBe('idle');
        expect(fetch).not.toHaveBeenCalled();

        window.turnstile.execute(id, { action: 'late' });
        await settle(500);

        expect(state(element)).toBe('solved');
        expect(JSON.parse(fetch.mock.calls[0][1].body).action).toBe('late');
    });

    it('shows the UI according to appearance', async () => {
        load();
        const display = (appearance, outcome) => {
            const element = container();
            window.turnstile.render(element, { appearance });
            return element.firstElementChild;
        };
        const always = display('always');
        const onExecute = display('execute');
        const interaction = display('interaction-only');

        expect(always.style.display).toBe('flex');
        expect(onExecute.style.display).toBe('flex');
        expect(interaction.style.display).toBe('none');

        await settle(500);
        expect(onExecute.style.display).toBe('none');
        expect(always.style.display).toBe('flex');
    });

    it('shows interaction-only widgets only while interactive', () => {
        load({ config: { outcome: 'interactive' } });
        const element = container();
        window.turnstile.render(element, { appearance: 'interaction-only' });

        expect(element.firstElementChild.style.display).toBe('flex');
    });
});

describe('control API', () => {
    it('solve() and block() force the widget and widgets()/state() report it', async () => {
        load({ config: { outcome: 'block' } });
        const errorCallback = vi.fn();
        const element = container();
        const id = window.turnstile.render(element, { 'error-callback': errorCallback, retry: 'never' });

        window.turnstile.emulator.solve(id);
        await settle(0);
        expect(window.turnstile.emulator.state(id)).toBe('solved');
        expect(window.turnstile.emulator.widgets()).toEqual([{ id, state: 'solved', token: 'EMU.1:pass' }]);

        window.turnstile.emulator.block(id, '110100');
        expect(errorCallback).toHaveBeenCalledWith('110100');
        expect(window.turnstile.emulator.state()).toBe('error');
    });
});
