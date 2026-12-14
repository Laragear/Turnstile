<?php

use Filament\Actions\ActionsServiceProvider;
use Filament\FilamentServiceProvider;
use Filament\Forms\FormsServiceProvider;
use Filament\Schemas\SchemasServiceProvider;
use Filament\Support\SupportServiceProvider;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\View;
use Illuminate\View\Component;
use Laragear\Turnstile\TurnstileServiceProvider;
use Livewire\Livewire;
use Livewire\LivewireServiceProvider;
use function Pest\Laravel\visit;

beforeEach(function () {
    if (!class_exists(FilamentServiceProvider::class)) {
        $this->markTestSkipped('Filament 5.x is not installed');
    }

    // Enable the emulator so its script is served instead of Cloudflare's.
    $this->app['config']->set('turnstile.emulator.enabled', true);
    $this->app['config']->set('turnstile.env', 'staging');

    View::addLocation(__DIR__.'/views');

    // Enable the Livewire session.
    $this->app['config']->set('session.driver', 'cookie');
    $this->app['config']->set('livewire.inject_assets', true);

    // Register all Filament service providers.
    $this->app->register(FilamentServiceProvider::class);
    $this->app->register(SupportServiceProvider::class);
    $this->app->register(SchemasServiceProvider::class);
    $this->app->register(FormsServiceProvider::class);
    $this->app->register(ActionsServiceProvider::class);
    $this->app->register(LivewireServiceProvider::class);
    $this->app->register(TurnstileServiceProvider::class);
});

test('widget page loads without smoke', function () {
    Livewire::component('test-widget-mounted', new class extends Component {
        public string $captcha = '';

        public function render(): string
        {
            return <<<'BLADE'
            <div>
                <x-turnstile wire:model="captcha" />
                <span id="token-display">{{ $captcha }}</span>
            </div>
            BLADE;
        }
    });

    Route::get('/browser/widget-mounted', function () {
        return view('browser-test-page');
    })->middleware('web');

    $page = visit('/browser/widget-mounted');

    // Assert no JavaScript errors or console logs (smoke test)
    $page->assertNoSmoke();
});

/**
 * Polls the first emulator widget until it reaches one of the given states, and returns the state found.
 */
function emulatorState(mixed $page, array $states): string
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

    // The browser plugin may wrap the evaluated value in a list.
    return is_array($state) ? $state[0] : $state;
}

test('widget solves through the emulator and passes server validation', function () {
    Livewire::component('test-widget-form', new class extends Component {
        public string $captcha = '';

        public string $result = '';

        public function submit(): void
        {
            $this->validate(['captcha' => 'turnstile']);

            $this->result = 'valid';
        }

        public function render(): string
        {
            return <<<'BLADE'
            <div>
                <x-turnstile wire:model="captcha" />
                <button id="submit" wire:click="submit">Submit</button>
                <span id="result">{{ $result }}</span>
            </div>
            BLADE;
        }
    });

    Route::get('/browser/widget-form', fn () => view('browser-test-page-form'))->middleware('web');

    $page = visit('/browser/widget-form');

    // Wait on the state attribute, never on a fixed sleep: the emulator delays the solve by design.
    expect(emulatorState($page, ['solved', 'error']))->toBe('solved');

    $page->click('#submit')->assertSeeIn('#result', 'valid');
});

test('widget shows the error state when blocked by the query string', function () {
    Livewire::component('test-widget-form', new class extends Component {
        public string $captcha = '';

        public function render(): string
        {
            return <<<'BLADE'
            <div>
                <x-turnstile wire:model="captcha" />
            </div>
            BLADE;
        }
    });

    Route::get('/browser/widget-form', fn () => view('browser-test-page-form'))->middleware('web');

    $page = visit('/browser/widget-form?turnstile-emulator=block');

    expect(emulatorState($page, ['solved', 'error']))->toBe('error');
});
