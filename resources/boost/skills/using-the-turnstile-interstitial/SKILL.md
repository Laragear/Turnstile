---
name: using-the-turnstile-interstitial
description: "Protects pages of a Laravel app with the laragear/turnstile interstitial, a full-page challenge shown once before the visitor continues. Use when adding the turnstile.interstitial middleware, a checking-your-browser gate, protecting a route group or the whole site from bots, or when the interstitial loops, does not show for logged-in users or breaks AJAX requests."
---

# Using the Turnstile interstitial

`turnstile.interstitial` redirects a visitor to a challenge page, then back to the intended URL. Two parts are required: the routes and the middleware.

```php
// routes/web.php
use Laragear\Turnstile\Http\Controllers\InterstitialController;

InterstitialController::register(); // GET and POST turnstile/interstitial

Route::middleware('turnstile.interstitial')->group(function () {
    Route::get('photos', [PhotoController::class, 'index']);
});
```

`register(path: 'gate', middleware: 'throttle:30,1')` changes the path or adds middleware. The routes need the session and CSRF, so register them in `web.php` or pass `'web'`.

Apply it to `GET` pages. A blocked `POST` loses its body.

## Skipping logged-in users

Users logged in on the default guard already skip it, even without a parameter. To check other guards, pass one parameter and join them with `&`:

```php
Route::get('photos', [PhotoController::class, 'index'])
    ->middleware('turnstile.interstitial:auth=web&admin');
```

A comma would drop every guard after the first. If every visitor must be challenged, this middleware cannot do it for default-guard users. When skipping is appropriate: skill `installing-turnstile`.

## Whole site

The interstitial routes are in the `web` group too, so exclude them or the browser loops forever.

```php
// bootstrap/app.php
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withMiddleware(function (Middleware $middleware) {
        $middleware->appendToGroup('web', 'turnstile.interstitial');
    })
    ->create();
```

```php
// routes/web.php
use Laragear\Turnstile\Http\Controllers\InterstitialController;

Route::withoutMiddleware('turnstile.interstitial')->group(function () {
    InterstitialController::register();
});
```

The whole site includes login, webhooks in `web`, and search crawlers. Exclude what must stay reachable with `withoutMiddleware`.

## Duration

`turnstile.interstitial.duration` in the published `config/turnstile.php`: `true` (default) remembers for the session; an integer is minutes. The result lives in the session, so it never outlasts the session.

## Custom view

Set `turnstile.interstitial.view` to your view. It must post to its own URL:

```blade
<head>
    <x-turnstile::script />
    <script>window.submitForm = () => document.getElementById('gate').submit()</script>
</head>
<body>
<form id="gate" method="POST">
    @csrf
    <x-turnstile::widget data-action="interstitial" data-callback="submitForm" />
    @error('cf-turnstile-response') <p>{{ $message }}</p> @enderror
</form>
</body>
```

To edit the packaged view instead, copy it to `resources/views/vendor/turnstile/interstitial.blade.php`. The `views` publish tag writes there; older package versions wrote to `resources/vendor/turnstile`, which Laravel does not read.

## JSON requests

Requests expecting JSON get status 400, not a redirect:

```json
{"success": false, "message": "Requires Turnstile Challenge.", "redirect_url": "..."}
```

```js
const response = await fetch('/photos', { headers: { Accept: 'application/json' } });

if (response.status === 400) {
    const body = await response.json();
    if (body.redirect_url) window.location.href = body.redirect_url;
}
```

No intended URL is saved for these, so the user lands on `/` afterwards.

## Gotchas

- `TURNSTILE_ENV=false` disables this middleware. Older package versions still redirected, to a page with no widget: do not apply it there.
- Forgetting `register()` gives a missing route error.
- A custom `turnstile.interstitial.route` name must be set before `register()` runs.
- Tests: skill `faking-turnstile-in-tests`.
