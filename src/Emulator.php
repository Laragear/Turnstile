<?php

namespace Laragear\Turnstile;

use Illuminate\Contracts\Cache\Repository as Cache;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Contracts\Encryption\StringEncrypter;
use Illuminate\Support\DateFactory;
use Illuminate\Support\Str;
use Laragear\Turnstile\Enums\EmulatorOutcome;
use function json_decode;
use function json_encode;
use function str_starts_with;
use function strlen;
use function substr;

class Emulator
{
    /**
     * The prefix every emulated token starts with.
     */
    public const string PREFIX = 'EMU.';

    /**
     * The seconds an emulated token is valid, like Cloudflare's tokens.
     */
    public const int TTL = 300;

    /**
     * The format the challenge timestamp is returned as.
     */
    protected const string DATETIME_FORMAT = 'Y-m-d\TH:i:s.vP';

    /**
     * Create a new Emulator instance.
     */
    public function __construct(
        protected readonly StringEncrypter $encrypter,
        protected readonly Cache $cache,
        protected readonly DateFactory $date,
    ) {
        //
    }

    /**
     * Issues a signed token holding the outcome and the challenge data.
     */
    public function issue(EmulatorOutcome $outcome, string $action, string $cdata, string $hostname): string
    {
        return static::PREFIX.$this->encrypter->encryptString(json_encode([
            'id' => (string) Str::uuid(),
            'outcome' => $outcome->value,
            'action' => $action,
            'cdata' => $cdata,
            'hostname' => $hostname,
            'iat' => $this->date->now()->getTimestamp(),
        ]));
    }

    /**
     * Verifies a token locally and returns a Cloudflare siteverify-shaped array.
     *
     * @return array{success: bool, error-codes: list<string>}&array<string, mixed>
     */
    public function verify(string $token): array
    {
        if ($token === '') {
            return $this->failure('missing-input-response');
        }

        $payload = null;

        if (str_starts_with($token, static::PREFIX)) {
            try {
                $payload = json_decode(
                    $this->encrypter->decryptString(substr($token, strlen(static::PREFIX))), true
                );
            } catch (DecryptException) {
                // Handled below as an invalid token.
            }
        }

        if (! is_array($payload) || ! isset($payload['id'], $payload['iat'], $payload['outcome'])) {
            return $this->failure('invalid-input-response');
        }

        // The token is single-use: the first verification stores the id, later ones find it.
        if ($payload['iat'] < $this->date->now()->getTimestamp() - static::TTL
            || ! $this->cache->add("turnstile-emulator:{$payload['id']}", true, static::TTL)) {
            return $this->failure('timeout-or-duplicate');
        }

        return match ($payload['outcome']) {
            EmulatorOutcome::Fail->value => $this->failure('invalid-input-response'),
            EmulatorOutcome::Spent->value => $this->failure('timeout-or-duplicate'),
            default => [
                'success' => true,
                'hostname' => $payload['hostname'] ?? '',
                'action' => $payload['action'] ?? '',
                'cdata' => $payload['cdata'] ?? '',
                'challenge_ts' => $this->date->createFromTimestamp($payload['iat'])->format(static::DATETIME_FORMAT),
                'metadata' => ['emulated' => true],
                'error-codes' => [],
            ],
        };
    }

    /**
     * Returns a failed siteverify-shaped result with the given error code.
     *
     * @return array{success: false, error-codes: list<string>}
     */
    protected function failure(string $code): array
    {
        return ['success' => false, 'error-codes' => [$code]];
    }
}
