<?php

namespace Tests\Http\Controllers;

use Laragear\Turnstile\Emulator;
use Tests\TestCase;

class EmulatorControllerTest extends TestCase
{
    protected function defineEnvironment($app): void
    {
        $app->make('config')->set('turnstile.env', 'staging');
        $app->make('config')->set('turnstile.emulator.enabled', true);
        $app->make('config')->set('turnstile.emulator.outcome', 'block');
        $app->make('config')->set('cache.default', 'array');
    }

    public function test_serves_script_with_config_global(): void
    {
        if (! is_file(__DIR__.'/../../../resources/js/turnstile-emulator.js')) {
            $this->markTestSkipped('The emulator script is built by phase 2.');
        }

        $response = $this->get('turnstile-emulator/api.js')->assertOk();

        $this->assertStringContainsString('application/javascript', $response->headers->get('Content-Type'));
        $this->assertStringStartsWith(
            'window.TurnstileEmulatorConfig = {"outcome":"block","tokenUrl":"http:\/\/localhost\/turnstile-emulator\/token"};'."\n",
            $response->getContent()
        );
    }

    public function test_issues_token(): void
    {
        $token = $this->postJson('turnstile-emulator/token', [
            'sitekey' => 'abc', 'action' => 'login', 'cdata' => 'x', 'outcome' => 'pass',
        ])->assertOk()->json('token');

        $this->assertStringStartsWith(Emulator::PREFIX, $token);
        $this->assertTrue($this->app->make(Emulator::class)->verify($token)['success']);
    }

    public function test_validates_input(): void
    {
        $this->postJson('turnstile-emulator/token', ['sitekey' => 'abc', 'outcome' => 'block'])->assertUnprocessable();
        $this->postJson('turnstile-emulator/token', ['outcome' => 'pass'])->assertUnprocessable();
        $this->postJson('turnstile-emulator/token', ['sitekey' => 'a', 'outcome' => 'pass', 'action' => 'bad action!'])
            ->assertUnprocessable();
        $this->postJson('turnstile-emulator/token', ['sitekey' => 'a', 'outcome' => 'pass', 'cdata' => str_repeat('a', 256)])
            ->assertUnprocessable();
    }
}

class EmulatorControllerDisabledTest extends TestCase
{
    public function test_routes_absent_when_disabled(): void
    {
        $this->get('turnstile-emulator/api.js')->assertNotFound();
        $this->postJson('turnstile-emulator/token', [])->assertNotFound();
    }
}
