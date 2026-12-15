---
name: installing-turnstile
description: "Installs laragear/turnstile (Cloudflare Turnstile CAPTCHA) and validates the token on the backend with the turnstile middleware, rule, TurnstileRequest or a manual call, including skipping it for logged-in users. Use when adding Turnstile, a CAPTCHA or bot protection to a Laravel form, route or controller, reading the Challenge object, or bypassing the challenge for authenticated users."
---

# Installing and validating Laragear Turnstile

Requires PHP 8.3 and Laravel 12 or later.

```shell
composer require laragear/turnstile
```

Nothing else is needed for local work: with empty keys, any environment other than `production` uses Cloudflare's testing keys (local still calls Cloudflare). Production needs real keys:

```dotenv
TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
```

`TURNSTILE_ENV` overrides `APP_ENV` for this package only; `false` disables rendering and checks. Publish `config/turnstile.php` only to change a default:

```shell
php artisan vendor:publish --provider="Laragear\Turnstile\TurnstileServiceProvider" --tag="config"
```

For the widget in views and JavaScript, use the skill `adding-turnstile-to-frontends`.

## Validate: pick exactly one per request

A token is single-use. Combining two of these on one request verifies it twice, and the second check fails.

Middleware, on `POST`, `PUT`, `PATCH` or `DELETE` routes:

```php
use Laragear\Turnstile\Http\Middleware\TurnstileMiddleware;

Route::post('comment', [CommentController::class, 'store'])->middleware('turnstile');
Route::post('login', [LoginController::class, 'store'])->middleware(TurnstileMiddleware::action('login'));
```

Configure it only with the static builder: `auth()`, `input($name)`, `action($name)`, `acceptFailed()`, chainable. `'turnstile:auth'` as a string is wrong: the first parameter is the input name.

Rule, with `use Laragear\Turnstile\Facades\Turnstile;`:

```php
$request->validate([
    'body' => 'required|string',
    ...Turnstile::rules(), // ['cf-turnstile-response' => 'turnstile']
]);
```

Form request: type-hint `Laragear\Turnstile\Http\Requests\TurnstileRequest`, or extend it. The token is checked before `authorize()` and `rules()`, and is not in `validated()`.

```php
use Laragear\Turnstile\Http\Requests\TurnstileRequest;

class StoreCommentRequest extends TurnstileRequest
{
    public function rules(): array
    {
        return ['body' => 'required|string'];
    }
}
```

Override `getTurnstileKey()` or `getTurnstileRules()` to change the input or rule. Precognitive requests skip the check; see `skipChallengeWhenPrecognitive()`.

Manual, when you need the result:

```php
$token = $request->string(Turnstile::key())->toString(); // never pass null
$challenge = Turnstile::getChallenge($token, $request->ip());

if ($challenge->failed || $challenge->isNotAction('comment')) {
    abort(422);
}
```

`Turnstile::getChallengeFromRequest()` does the same from the current request, but throws a `TypeError` if the input is missing.

## The Challenge object

After a check, `Turnstile::challenge()` returns it (also injectable as `Laragear\Turnstile\Challenge`, or `$request->challenge()` on a `TurnstileRequest`). Members: `successful`, `failed`, `action`, `hostname`, `customerData`, `errors`, `solvedAt`, `isAction()`, `isNotAction()`, `isCustomerData()`, `metadata()`, `hasError()`.

No challenge is stored when the check was skipped (disabled, logged-in bypass, missing token), and reading it then throws. Guard with `Turnstile::hasChallenge()`.

`acceptFailed()` (rule: `turnstile:accept-failed`) lets the request continue on failure; the middleware even accepts a missing token. You must then decide yourself:

```php
$approved = Turnstile::hasChallenge() && Turnstile::challenge()->successful;
```

## Skipping the challenge for logged-in users

Skip it only when getting an account is itself hard (invite, payment, verified identity) and the action is low-risk and rate limited, such as a comment.

Keep the challenge when anyone can self-register (a bot registers once, then skips forever), and on sensitive actions: password or email change, payments, account deletion, sending mail or SMS.

| Method | Default guard | Named guards |
| --- | --- | --- |
| Middleware | `TurnstileMiddleware::auth()` | `TurnstileMiddleware::auth('web', 'admin')` |
| Rule | `turnstile:auth` | `turnstile:auth=admin` or `turnstile:"auth=web,admin"` |
| TurnstileRequest | return the rule from `getTurnstileRules()` | same |
| Manual | `if (! $request->user()) { ... }` | `auth('admin')->check()` |

```php
protected function getTurnstileRules()
{
    return 'turnstile:auth';
}
```

Without the inner double quotes, `auth=web,admin` only checks `web`, because Laravel splits rule parameters on commas.

Hide the widget for the same guards, or the user solves a challenge nobody reads:

```blade
@guest('admin')
    <x-turnstile::widget />
@endguest
```

For several guards, hide it when any of them is logged in. Livewire and Filament: skill `adding-turnstile-to-frontends`. Interstitial page: skill `using-the-turnstile-interstitial`.

## Gotchas

- A missing or bad token is a `ValidationException` on `cf-turnstile-response` (422 for JSON). Show that error key in the form.
- `action` is checked only by the middleware `action()` or your own code. The rule has no action parameter. Names allow letters, digits, `_` and `-`, up to 32 characters; `comment:store` is invalid.
- Changing `turnstile.key` also requires the frontend to send that name (`data-response-field-name`).
- Do not validate on `GET`: browsers and extensions prefetch links.
