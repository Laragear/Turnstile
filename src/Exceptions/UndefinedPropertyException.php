<?php

namespace Laragear\Turnstile\Exceptions;

use ErrorException;
use Laragear\Turnstile\Contracts\TurnstileException;

class UndefinedPropertyException extends ErrorException implements TurnstileException
{
    /**
     * Create a new Undefined Property exception instance.
     */
    public function __construct(string $class, string $property)
    {
        parent::__construct("Undefined property: $class::\$$property");
    }
}
