<?php

namespace Tests\Exceptions;

use Illuminate\Support\Carbon;
use Laragear\Turnstile\Challenge;
use Laragear\Turnstile\Contracts\TurnstileException;
use Laragear\Turnstile\Exceptions\ChallengeNotStoredException;
use Laragear\Turnstile\Exceptions\EmptyErrorsException;
use Laragear\Turnstile\Exceptions\InvalidChallengeException;
use Laragear\Turnstile\Exceptions\UndefinedPropertyException;
use Laragear\Turnstile\Facades\Turnstile;
use Tests\TestCase;
use Throwable;

class TurnstileExceptionTest extends TestCase
{
    public function test_every_exception_implements_the_interface(): void
    {
        $thrown = [];

        foreach ([
            static fn() => throw new InvalidChallengeException(new Challenge(false, '', '', '', [], [], new Carbon())),
            static fn() => Turnstile::challenge(),
            static fn() => (new Challenge(false, '', '', '', [], [], new Carbon()))->hasError(),
            static fn() => (new Challenge(false, '', '', '', [], [], new Carbon()))->nope,
        ] as $callback) {
            try {
                $callback();
            } catch (Throwable $exception) {
                $thrown[] = $exception;
            }
        }

        static::assertCount(4, $thrown);
        static::assertInstanceOf(ChallengeNotStoredException::class, $thrown[1]);
        static::assertInstanceOf(EmptyErrorsException::class, $thrown[2]);
        static::assertInstanceOf(UndefinedPropertyException::class, $thrown[3]);

        foreach ($thrown as $exception) {
            static::assertInstanceOf(TurnstileException::class, $exception);
        }
    }

    public function test_keeps_messages(): void
    {
        static::assertSame(
            'The Turnstile Challenge has not been stored in the container.',
            (new ChallengeNotStoredException())->getMessage()
        );
        static::assertSame('The errors array must not be empty.', (new EmptyErrorsException())->getMessage());
        static::assertSame(
            'Undefined property: Foo::$bar',
            (new UndefinedPropertyException('Foo', 'bar'))->getMessage()
        );
    }
}
