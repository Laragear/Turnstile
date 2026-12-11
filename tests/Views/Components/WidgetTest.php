<?php

namespace Tests\Views\Components;

use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Laragear\Turnstile\Enums\SiteKey;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;

class WidgetTest extends TestCase
{
    public function test_renders_with_defaults(): void
    {
        $this->render('<x-turnstile::widget />')
            ->assertSee(
                '<div class="cf-turnstile" data-sitekey="' . SiteKey::VisiblePassing->value . '"></div>', false
            );
    }

    public function test_doesnt_render_if_turnstile_disabled(): void
    {
        $this->app->make('config')->set('turnstile.env', false);

        $this->render('<x-turnstile::widget />')
            ->assertViewEmpty();
    }

    public function test_uses_attributes(): void
    {
        $this->render('<x-turnstile::widget data-test="test"/>')
            ->assertSee(
                '<div class="cf-turnstile" data-sitekey="' . SiteKey::VisiblePassing->value . '" data-test="test"></div>', false
            );
    }

    public function test_class_does_not_overwrite_base(): void
    {
        $this->render('<x-turnstile::widget data-test="test" class="foo"/>')
            ->assertSee(
                '<div class="cf-turnstile foo" data-sitekey="' . SiteKey::VisiblePassing->value . '" data-test="test"></div>',
                false
            );
    }

    public static function provideSiteKeysValues(): array
    {
        return Collection::make(SiteKey::cases())
            ->flatMap(static function (SiteKey $siteKey): array {
                return [
                    [Str::kebab($siteKey->name), $siteKey->value],
                    [Str::snake($siteKey->name), $siteKey->value],
                    [Str::studly($siteKey->name), $siteKey->value],
                ];
            })->toArray();
    }

    #[DataProvider('provideSiteKeysValues')]
    public function test_uses_custom_site_key(string $name, string $key): void
    {
        $this->render("<x-turnstile::widget site-key=\"$name\"/>")
            ->assertSee("<div class=\"cf-turnstile\" data-sitekey=\"$key\"></div>", false);
    }

    public function test_uses_a_real_site_key_passed_to_the_widget(): void
    {
        $this->app->make('config')->set('turnstile.site_key', 'config_key');

        $this->render('<x-turnstile::widget site-key="0x4AAAAAAAreal"/>')
            ->assertSee('<div class="cf-turnstile" data-sitekey="0x4AAAAAAAreal"></div>', false);
    }

    public function test_does_not_render_testing_site_keys_in_production(): void
    {
        $this->app->instance('env', 'production');
        $this->app->make('config')->set('turnstile.site_key', 'config_key');

        $this->render('<x-turnstile::widget site-key="force-interaction"/>')
            ->assertDontSee(SiteKey::ForceInteraction->value, false);
    }

    #[TestWith(["0x4'.strtoupper('injected').'"])]
    #[TestWith(["0x4}} {{ strtoupper('injected') }}"])]
    public function test_does_not_execute_the_site_key_passed_to_the_widget(string $key): void
    {
        $this->app->make('config')->set('turnstile.test_key', $key);

        $this->render('<x-turnstile::widget :site-key="config(\'turnstile.test_key\')"/>')
            ->assertSee('data-sitekey="'.e($key).'"', false)
            ->assertDontSee('INJECTED', false);
    }
}
