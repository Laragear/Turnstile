<?php

namespace Tests;

use Illuminate\Support\Carbon;
use Laragear\Turnstile\Emulator;
use Laragear\Turnstile\Enums\EmulatorOutcome;
use Laragear\Turnstile\Facades\Turnstile;
use LogicException;

class EmulatorTest extends TestCase
{
    protected function defineEnvironment($app): void
    {
        $app->make('config')->set('turnstile.env', 'staging');
        $app->make('config')->set('turnstile.emulator.enabled', true);
        $app->make('config')->set('cache.default', 'array');
    }

    protected function token(EmulatorOutcome $outcome = EmulatorOutcome::Pass): string
    {
        return $this->app->make(Emulator::class)->issue($outcome, 'login', 'data', 'example.test');
    }

    public function test_verifies_passing_token(): void
    {
        $challenge = Turnstile::getChallenge($this->token());

        $this->assertTrue($challenge->success);
        $this->assertSame('example.test', $challenge->hostname);
        $this->assertSame('login', $challenge->action);
        $this->assertSame('data', $challenge->cdata);
        $this->assertSame(['emulated' => true], $challenge->metadata);
        $this->assertEmpty($challenge->errors);
    }

    public function test_interactive_token_passes(): void
    {
        $this->assertTrue(Turnstile::getChallenge($this->token(EmulatorOutcome::Interactive))->success);
    }

    public function test_token_is_single_use(): void
    {
        $token = $this->token();

        Turnstile::getChallenge($token);

        $challenge = Turnstile::getChallenge($token);

        $this->assertFalse($challenge->success);
        $this->assertSame(['timeout-or-duplicate'], $challenge->errors);
    }

    public function test_token_expires_after_ttl(): void
    {
        $token = $this->token();

        Carbon::setTestNow(now()->addSeconds(Emulator::TTL + 1));

        try {
            $this->assertSame(['timeout-or-duplicate'], Turnstile::getChallenge($token)->errors);
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_fail_outcome(): void
    {
        $this->assertSame(['invalid-input-response'], Turnstile::getChallenge($this->token(EmulatorOutcome::Fail))->errors);
    }

    public function test_spent_outcome(): void
    {
        $this->assertSame(['timeout-or-duplicate'], Turnstile::getChallenge($this->token(EmulatorOutcome::Spent))->errors);
    }

    public function test_empty_token_is_missing_input(): void
    {
        $this->assertSame(['missing-input-response'], Turnstile::getChallenge('')->errors);
    }

    public function test_foreign_or_tampered_token_is_invalid(): void
    {
        $this->assertSame(['invalid-input-response'], Turnstile::getChallenge('XXXX.token')->errors);
        $this->assertSame(['invalid-input-response'], Turnstile::getChallenge(Emulator::PREFIX.'garbage')->errors);
    }

    public function test_explicit_fake_beats_emulator(): void
    {
        Turnstile::fake(['success' => true, 'action' => 'faked']);

        $this->assertSame('faked', Turnstile::getChallenge('not-a-token')->action);
    }

    public function test_emulator_beats_environment_fake(): void
    {
        $this->app->make('config')->set('turnstile.env', 'testing');

        $this->assertSame(['invalid-input-response'], Turnstile::getChallenge('not-a-token')->errors);
    }

    public function test_disabled_environment_beats_emulator(): void
    {
        $this->app->make('config')->set('turnstile.env', false);

        $this->assertFalse(Turnstile::isEmulatorEnabled());
        $this->assertTrue(Turnstile::getChallenge('not-a-token')->success);
    }

    public function test_throws_in_production(): void
    {
        $this->app->make('config')->set('turnstile.env', 'production');

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('The Turnstile Emulator cannot be enabled in production.');

        Turnstile::isEmulatorEnabled();
    }

    public function test_disabled_by_default_even_in_production(): void
    {
        $this->app->make('config')->set('turnstile.env', 'production');
        $this->app->make('config')->set('turnstile.emulator.enabled', false);

        $this->assertFalse(Turnstile::isEmulatorEnabled());
    }
}
