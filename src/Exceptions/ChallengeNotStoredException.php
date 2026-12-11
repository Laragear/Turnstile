<?php

namespace Laragear\Turnstile\Exceptions;

use Illuminate\Contracts\Container\BindingResolutionException;
use Laragear\Turnstile\Contracts\TurnstileException;

class ChallengeNotStoredException extends BindingResolutionException implements TurnstileException
{
    /**
     * Create a new Challenge Not Stored exception instance.
     */
    public function __construct()
    {
        parent::__construct('The Turnstile Challenge has not been stored in the container.');
    }
}
