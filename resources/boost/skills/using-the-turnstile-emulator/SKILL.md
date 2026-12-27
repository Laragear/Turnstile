---
name: using-the-turnstile-emulator
description: "Uses the laragear/turnstile emulator, a local replacement for Cloudflare's script and verification, to pass or fail challenges on demand. Use when running Playwright, Pest browser or other end-to-end tests against a Turnstile form, setting up CI or staging without contacting Cloudflare, or forcing a block, fail, spent or interactive challenge."
---

# Using the Turnstile emulator

The emulator serves its own `api.js` with the `window.turnstile` API and verifies its tokens inside the app. Views using the package components need no changes; a hardcoded Cloudflare script URL bypasses it. For PHPUnit or Pest HTTP tests use `faking-turnstile-in-tests` instead.

## Enable

```dotenv
TURNSTILE_EMULATOR=true
TURNSTILE_EMULATOR_OUTCOME=pass
```

## Safety limits

- Anyone who reaches the app can pass it. It is no bot protection: keep it to local, CI and access-restricted staging.
- With a `production` Turnstile environment the app throws `LogicException` on boot. A staging app with `APP_ENV=production` sets `TURNSTILE_ENV=staging`, and only if it is truly not production.
- It needs `APP_KEY` (tokens are encrypted) and a shared, working cache (single use). Tokens last 5 minutes.
- Its routes `turnstile-emulator/api.js` and `turnstile-emulator/token` are registered at boot only when enabled. With route caching, enable it before `php artisan route:cache`.
- `TURNSTILE_ENV=false` turns the emulator off too: no widget, no routes, and every challenge passes.

## Outcomes

| Outcome | Widget | Backend |
| --- | --- | --- |
| `pass` | Solves itself | Success |
| `interactive` | Checkbox to click | Success |
| `block` | Error `600010`, no token | Nothing to verify |
| `fail` | Solves itself | `invalid-input-response` |
| `spent` | Solves itself | `timeout-or-duplicate` |

## Changing the outcome

Highest precedence first.

1. JavaScript, per widget (id, element or selector; default is the first one):

```js
turnstile.emulator.solve();
turnstile.emulator.block(undefined, '600010');
turnstile.emulator.expire();
turnstile.emulator.state();   // idle, pending, interactive, solved, expired, error
turnstile.emulator.widgets(); // [{ id, state, token }]
```

`turnstile.reset()` drops a `solve()` or `block()` override.

2. Cookie `turnstile-emulator`: visit any page that loads the script with `?turnstile-emulator=fail`, or call `turnstile.emulator.outcome('fail')`. It stays until cleared with an empty query value or `outcome(null)`.

3. Testing site keys: `VisibleBlocks` and `InvisibleBlocks` block, `ForceInteraction` is interactive. Set `TURNSTILE_SITE_KEY=ForceInteraction` or `<x-turnstile::widget site-key="visible-blocks" />`.

4. Config `turnstile.emulator.outcome`.

From PHP, set the config before the script is requested:

```php
config(['turnstile.emulator.outcome' => 'fail']);
```

For a feature test that needs a real emulated token without a browser:

```php
use Laragear\Turnstile\Emulator;
use Laragear\Turnstile\Enums\EmulatorOutcome;

$token = app(Emulator::class)->issue(EmulatorOutcome::Pass, 'login', '', 'localhost');
```

Issue only `Pass`, `Fail` or `Spent`; a `Block` token would verify as success. `Turnstile::fake()` overrides the emulator.

## Playwright

Every widget container exposes `data-turnstile-emulator-state`. Wait on it instead of sleeping.

```js
await page.goto('/login?turnstile-emulator=pass');
await page.waitForSelector('[data-turnstile-emulator-state="solved"]');
await page.click('button[type="submit"]');
```

For `interactive`, click `[role=checkbox]` first. For `block`, wait for the `error` state; with the default `retry: auto` it goes back to `pending` after 8 seconds.

## Pest browser tests

With `TURNSTILE_EMULATOR=true` in the test environment, just visit the page. To enable it for one file only, register the routes too, because boot has already run:

```php
use Illuminate\Support\Facades\Route;
use Laragear\Turnstile\Http\Controllers\EmulatorController;

beforeEach(function () {
    config(['turnstile.env' => 'staging', 'turnstile.emulator.enabled' => true]);
    EmulatorController::register();
    Route::getRoutes()->refreshNameLookups();
});

test('blocked challenge', function () {
    visit('/login?turnstile-emulator=block')
        ->assertPresent('[data-turnstile-emulator-state="error"]');
});
```

## Gotchas

- Enabled for a whole PHPUnit run, it replaces the automatic fake: arbitrary token strings start failing.
- Action names must match `[A-Za-z0-9_-]`, up to 32 characters, or the widget errors with `300030`.
- With Filament, the widget may not render; see the script section of the Filament reference in `adding-turnstile-to-frontends`.
