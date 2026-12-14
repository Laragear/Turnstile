<?php

use Filament\Actions\ActionsServiceProvider;
use Filament\FilamentServiceProvider;
use Filament\Forms\FormsServiceProvider;
use Filament\Schemas\SchemasServiceProvider;
use Filament\Support\SupportServiceProvider;
use Illuminate\Foundation\Testing\DatabaseMigrations;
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

uses(DatabaseMigrations::class)
    ->in(__DIR__);

test('widget container is mounted after alpine init', function () {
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

    // Wait for Alpine.js and Livewire to initialize
    $page->waitForLoad();

    // The emulator marks its widget container with a state attribute.
    $page->assertSeeSource('data-turnstile-emulator-state');
});
