---
name: using-turnstile-in-production
description: "Takes a laragear/turnstile integration to production: real keys, environment behaviour, client IP behind proxies, action checks, errors, idempotency, CSP, caching and Octane, with a go-live checklist. Use when deploying a Laravel app that uses Cloudflare Turnstile, reviewing it for go-live, or debugging challenges that fail only in production."
---

# Turnstile in production

## Go-live checklist

- [ ] `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are real keys from the Cloudflare dashboard, and the widget there lists the production hostname.
- [ ] `TURNSTILE_ENV` is unset (follows `APP_ENV=production`) or `production`.
- [ ] `TURNSTILE_EMULATOR` is unset or `false`.
- [ ] No testing keys or names (`Passing`, `ForceInteraction`, ...) in the env file; no `useTestingSiteKey()` or `fake()` in app code.
- [ ] `$request->ip()` returns the visitor's IP.
- [ ] Every protected route really verifies (`TurnstileWidget` verifies by itself; older package versions need `->rule('turnstile')`, skill `adding-turnstile-to-frontends`).
- [ ] CSP allows Cloudflare.
- [ ] After deploy, one real form submit succeeds.

## Environment behaviour

The value is `turnstile.env`, else `APP_ENV`.

| Value | Site and secret keys | Verification |
| --- | --- | --- |
| `production` | Used as written. Missing keys throw a `TypeError`. | Cloudflare |
| `testing` | Testing keys if empty | Faked |
| `false` | n/a | Nothing renders, checks pass |
| anything else (`local`, `staging`, `prod`) | Testing keys if empty | Cloudflare |

Only the exact string `production` is production. A staging or misnamed environment with empty keys lets every bot through.

## Client IP

The middleware, rule and `TurnstileRequest` send `$request->ip()`. Behind a proxy, configure trusted proxies in `bootstrap/app.php` (`$middleware->trustProxies(at: [...])`).

For manual calls behind the Cloudflare proxy, you may pass `$request->header(Laragear\Turnstile\Turnstile::HEADER)` (`CF-Connecting-IP`). Only do so if the origin accepts traffic from Cloudflare alone; otherwise clients forge it. The Livewire trait sends no IP unless overridden.

## Action checks

A token solved on a low-value form is valid on any other form with the same key. Set `data-action` on the widget and check it: `TurnstileMiddleware::action('login')`, `$request->isAction('login')` or `$challenge->isAction('login')`.

```php
if ($request->isNotAction('login')) {
    abort(422);
}
```

## Errors and exceptions

| Situation | Result |
| --- | --- |
| Bad, reused or expired token | Validation error |
| Wrong secret key | Also a validation error: every user fails |
| `internal-error` or `bad-request` from Cloudflare | `Laragear\Turnstile\Exceptions\InvalidChallengeException` |
| Cloudflare unreachable or HTTP error | `ConnectionException` or `RequestException` from the HTTP client |

`Laragear\Turnstile\Contracts\TurnstileException` covers the package's own exceptions only, not the HTTP client's. The default is to fail closed; keep it for anything sensitive. Alert on a spike of failed challenges.

The package sets no timeout, so the HTTP client default (30 seconds) applies. Shorten it by adding `'timeout' => 5` inside the first array of `turnstile.client` in the published config (keep the whole published array).

```php
use Laragear\Turnstile\Exceptions\InvalidChallengeException;
use Laragear\Turnstile\Facades\Turnstile;

try {
    $challenge = Turnstile::getChallenge($token, $request->ip());
} catch (InvalidChallengeException $e) {
    $challenge = $e->getChallenge();
}
```

## Idempotency

Needed only when you retry the same verification (a queued or retried manual call). The middleware and rule send no key. Derive a UUID from the token so retries match:

```php
use Laragear\Turnstile\Facades\Turnstile;
use Ramsey\Uuid\Uuid;

$challenge = Turnstile::getChallenge(
    $token, $request->ip(), idempotencyKey: Uuid::uuid5(Uuid::NAMESPACE_OID, $token)->toString(),
);
```

## CSP

Allow `https://challenges.cloudflare.com` in `script-src` and `frame-src`. Pass a nonce through the component:

```blade
<x-turnstile::script :nonce="\Illuminate\Support\Facades\Vite::cspNonce()" />
```

The packaged interstitial page has inline script and style without a nonce. Under a strict CSP use a custom view (skill `using-the-turnstile-interstitial`).

## Caching and Octane

- `config:cache` freezes the keys and `TURNSTILE_ENV`: rebuild after changing them.
- Never cache a `Challenge` or a token, or reuse a result across requests.
- The package is built for Octane. `Turnstile` is a singleton, so `useTestingSiteKey()`, `useTestingSecretKey()` and `fake()` would leak across requests: keep them out of request code.
