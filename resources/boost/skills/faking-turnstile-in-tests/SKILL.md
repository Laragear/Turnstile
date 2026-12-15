---
name: faking-turnstile-in-tests
description: "Fakes laragear/turnstile challenges in PHPUnit and Pest tests: Turnstile::fake, the automatic fake in the testing environment, success, failure and action cases, testing keys, Livewire, Filament and interstitial tests. Use when writing or fixing tests for a form or route protected by Cloudflare Turnstile, or when a test gets a challenge is invalid error."
---

# Faking Turnstile in tests

When the Turnstile environment is `testing` (or `false`), no request reaches Cloudflare. With the default `APP_ENV=testing` you need no setup. Browser tests: skill `using-the-turnstile-emulator`.

## Still send a token

The fake replaces Cloudflare's answer, not your validation. A request without the input fails.

```php
$this->post('comment', [
    'body' => 'Hi',
    'cf-turnstile-response' => 'token',
])->assertSessionHasNoErrors();

$this->post('comment', ['body' => 'Hi'])->assertSessionHasErrors('cf-turnstile-response');
```

## One verification per test

The first verification returns the faked result. Every later one in the same test returns `timeout-or-duplicate`, and calling `fake()` again does not reset it. Write one submit per test.

## Choose the result

Call `fake()` before the request. Keys: `success`, `action`, `cdata`, `hostname`, `metadata`, `error-codes`.

```php
use Laragear\Turnstile\Facades\Turnstile;

Turnstile::fake(['success' => false]);

Turnstile::fake(['success' => true, 'action' => 'login']);

Turnstile::fake(['success' => false, 'error-codes' => ['internal-error']]); // throws InvalidChallengeException
```

The default fake has an empty action, so routes using `action()` need it faked. `fake()` also works when the environment is not `testing`, and wins over the emulator.

Omitted keys keep the successful defaults, so `fake(['action' => 'login'])` passes.

## Testing keys

Testing keys matter only when real HTTP calls happen (local, staging). They have no effect on the fake.

| `TURNSTILE_SITE_KEY` | `TURNSTILE_SECRET_KEY` |
| --- | --- |
| `VisiblePassing`, `VisibleBlocks`, `InvisiblePassing`, `InvisibleBlocks`, `ForceInteraction` | `Passing`, `Fails`, `Spent` |

From code: `Turnstile::useTestingSiteKey(SiteKey::ForceInteraction)` and `Turnstile::useTestingSecretKey(SecretKey::Fails)`, enums in `Laragear\Turnstile\Enums`. They apply only when the matching env key is empty.

## Livewire

```php
use App\Livewire\Contact;
use Livewire\Livewire;

Livewire::test(Contact::class)
    ->set('message', 'Hi')
    ->set('cfTurnstileResponse', 'token')
    ->call('save')
    ->assertHasNoErrors();
```

Without the token, or with `Turnstile::fake(['success' => false])`, assert `->assertHasErrors('cf-turnstile-response')`.

## Filament

`Livewire::test()` does not run the Filament field's rules: its requests look like live field updates to the widget. A passing test proves nothing about Turnstile there, and `fake(['success' => false])` raises no error. Test the other fields as usual, assert the field exists, and cover rejection with a browser test.

## Interstitial

Skip it, or mark it as passed:

```php
use Laragear\Turnstile\Http\Middleware\InterstitialMiddleware;

$this->withoutMiddleware(InterstitialMiddleware::class)->get('photos')->assertOk();

$this->withSession([config('turnstile.interstitial.key') => true])->get('photos')->assertOk();
```

To test the gate itself, as a guest:

```php
$this->get('photos')->assertRedirectToRoute('turnstile.interstitial');

$this->post('turnstile/interstitial', ['cf-turnstile-response' => 'token'])->assertRedirect('photos');
```

## Gotchas

- Another `TURNSTILE_ENV` in `.env.testing` or `phpunit.xml` turns the automatic fake off.
- `TURNSTILE_EMULATOR=true` in tests replaces the automatic fake, so `'token'` fails.
- A user logged in with `actingAs()` skips routes that bypass authenticated users, and the interstitial.
