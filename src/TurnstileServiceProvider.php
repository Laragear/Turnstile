<?php

namespace Laragear\Turnstile;

use Illuminate\Contracts\Foundation\CachesRoutes;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Contracts\Validation\Factory as ValidatorFactory;
use Illuminate\Routing\Router;
use Illuminate\Support\ServiceProvider;
use Illuminate\View\Compilers\BladeCompiler;

/**
 * @internal
 */
class TurnstileServiceProvider extends ServiceProvider
{
    // These constants point to publishable files/directories.
    public const string CONFIG = __DIR__.'/../config/turnstile.php';
    public const string LANG = __DIR__.'/../lang';
    public const string VIEWS = __DIR__.'/../resources/views';

    /**
     * Register the application services.
     */
    public function register(): void
    {
        $this->mergeConfigFrom(static::CONFIG, 'turnstile');

        $this->loadTranslationsFrom(static::LANG, 'turnstile');
        $this->loadViewsFrom(static::VIEWS, 'turnstile');

        $this->app->singleton(Turnstile::class);

        // Remove the challenge when the application lifecycle ends.
        $this->app->terminating(static function (Application $app) {
            unset($app[Challenge::class]);
        });
    }

    /**
     * Bootstrap the application services.
     */
    public function boot(Router $router): void
    {
        $router->aliasMiddleware(
            Http\Middleware\TurnstileMiddleware::ALIAS, Http\Middleware\TurnstileMiddleware::class
        );
        $router->aliasMiddleware(
            Http\Middleware\InterstitialMiddleware::ALIAS, Http\Middleware\InterstitialMiddleware::class
        );

        // Only resolve Turnstile when the emulator is on, so it isn't built before tests can swap its dependencies.
        if ($this->app->make('config')->get('turnstile.emulator.enabled')
            && $this->app->make(Turnstile::class)->isEmulatorEnabled()
            && ! ($this->app instanceof CachesRoutes && $this->app->routesAreCached())) {
            Http\Controllers\EmulatorController::register();
        }

        if ($this->app->runningInConsole()) {
            $this->publishes([static::CONFIG => $this->app->configPath('turnstile.php')], 'config');
            $this->publishes([static::LANG => $this->app->langPath('vendor/turnstile')], 'lang');
            $this->publishes([static::VIEWS => $this->app->resourcePath('views/vendor/turnstile')], 'views');
        }

        $this->callAfterResolving(BladeCompiler::class, static function (BladeCompiler $blade): void {
            $blade->componentNamespace('Laragear\\Turnstile\\Views\\Components', 'turnstile');
        });

        $this->callAfterResolving('validator', static function (ValidatorFactory $validator, Application $app): void {
            $validator->extendImplicit(
                Validation\TurnstileRule::NAME,
                Validation\TurnstileRule::class,
                $app->make('translator')->get('turnstile::validation.invalid')
            );
        });
    }
}
