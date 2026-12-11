<?php

namespace Laragear\Turnstile\Exceptions;

use InvalidArgumentException;
use Laragear\Turnstile\Contracts\TurnstileException;

class EmptyErrorsException extends InvalidArgumentException implements TurnstileException
{
    /**
     * Create a new Empty Errors exception instance.
     */
    public function __construct()
    {
        parent::__construct('The errors array must not be empty.');
    }
}
