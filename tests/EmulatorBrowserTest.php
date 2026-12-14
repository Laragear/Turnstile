<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Route;
use Laragear\Turnstile\Http\Controllers\EmulatorController;

beforeEach(function () {
    $this->app['config']->set('turnstile.env', 'staging');
    $this->app['config']->set('turnstile.emulator.enabled', true);

    // The provider registers these at boot only when enabled, so register them for this test.
    EmulatorController::register();

    Route::middleware('web')->get('form', fn (Request $request) => Blade::render(<<<'BLADE'
        <html><head><x-turnstile::script /></head><body>
        <form method="POST" action="/form">
            @csrf
            <x-turnstile::widget :site-key="$siteKey" />
            <button id="submit" type="submit">Submit</button>
        </form>
        </body></html>
        BLADE, ['siteKey' => $request->query('key')]));

    Route::middleware(['web', 'turnstile'])->post('form', fn () => 'verified');

    Route::getRoutes()->refreshNameLookups();
});

/**
 * Waits until the emulated widget reaches one of the given states, and returns it.
 */
function waitForEmulatorState(mixed $page, array $states): string
{
    $wanted = json_encode($states);

    $state = $page->script(<<<JS
        (async () => {
            for (let i = 0; i < 100; i++) {
                const state = document.querySelector('[data-turnstile-emulator-state]')?.dataset.turnstileEmulatorState;
                if ({$wanted}.includes(state)) return state;
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
            return 'timeout';
        })()
        JS);

    return is_array($state) ? $state[0] : $state;
}

test('passing challenge is verified by the backend', function () {
    $page = visit('/form');

    expect(waitForEmulatorState($page, ['solved', 'error']))->toBe('solved');

    $page->click('#submit')->assertSee('verified');
});

test('failing outcome is rejected by the backend', function () {
    $page = visit('/form?turnstile-emulator=fail');

    expect(waitForEmulatorState($page, ['solved', 'error']))->toBe('solved');

    $page->click('#submit')->assertDontSee('verified');
});

test('blocked outcome errors the widget', function () {
    $page = visit('/form?turnstile-emulator=block');

    expect(waitForEmulatorState($page, ['solved', 'error']))->toBe('error');
});

test('force interaction site key requires a click', function () {
    $page = visit('/form?key=force-interaction');

    expect(waitForEmulatorState($page, ['interactive']))->toBe('interactive');

    $page->click('[role=checkbox]');

    expect(waitForEmulatorState($page, ['solved']))->toBe('solved');

    $page->click('#submit')->assertSee('verified');
});
