<?php

namespace Laragear\Turnstile\Enums;

enum EmulatorOutcome: string
{
    case Pass = 'pass';               // token issued, siteverify success
    case Interactive = 'interactive'; // checkbox click required, then pass
    case Block = 'block';             // widget errors (code 600010), no token
    case Fail = 'fail';               // token issued, siteverify: invalid-input-response
    case Spent = 'spent';             // token issued, siteverify: timeout-or-duplicate
}
