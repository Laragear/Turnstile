---
name: adding-turnstile-to-frontends
description: "Renders the laragear/turnstile widget and delivers its token from Blade, Livewire, Filament, Inertia, Vue, React, Svelte or plain JavaScript. Use when showing a Cloudflare Turnstile CAPTCHA in a form or page, passing the site key to a frontend, wiring the Livewire trait or Filament field, or when a Filament form accepts any token, the challenge is invalid on a second submit or the token never arrives."
---

# Adding Turnstile to frontends

The package ships Blade components, a Livewire trait and a Filament field. It ships no JavaScript components: use Cloudflare's `window.turnstile` API, and do not add an npm wrapper. Backend checks: skill `installing-turnstile`.

## Rules for every frontend

1. Load the script with `<x-turnstile::script />`, not a hardcoded Cloudflare URL. The component follows the emulator and the disabled state.
2. Get the site key from the server: `<x-turnstile::widget />`, the script's `meta` attribute, or `Turnstile::getSiteKey()`. Never `config('turnstile.site_key')`, `env()` or a `VITE_` variable: outside production the key may be empty or an alias that only `getSiteKey()` turns into a testing key.
3. Send the token as `cf-turnstile-response` (or the configured `turnstile.key`).
4. A token works once and lasts 5 minutes. Reset the widget after every submit that does not reload the page, including failed ones.
5. When `TURNSTILE_ENV=false`, the components render nothing. JavaScript must skip the widget, not wait for it.

## Blade

```blade
<head>
    <x-turnstile::script />
</head>
<body>
<form method="POST" action="/login">
    @csrf
    <x-turnstile::widget data-action="login" />
    @error('cf-turnstile-response') <p>{{ $message }}</p> @enderror
    <button type="submit">Log in</button>
</form>
</body>
```

The widget adds a hidden `cf-turnstile-response` input to the form. Extra attributes and `data-*` options pass through.

Script attributes: `explicit` (`?render=explicit`), `onload="fn"`, `:async="false"`, `:defer="false"`, `preconnect`, `meta` (a `turnstile-sitekey` meta tag; `meta="name"` renames it). Widgets added to the page after load are not rendered automatically; call `window.turnstile.render()`.

## Other frontends

Read the file that matches before writing code:

- [references/livewire.md](references/livewire.md): Livewire components. The trait does not pick up the token by itself.
- [references/filament.md](references/filament.md): Filament forms, pages and login. The field alone does not verify the token.
- [references/javascript.md](references/javascript.md): Inertia, Vue, React, Svelte, plain JavaScript and separate SPAs.

## Gotchas

- `turnstile.ready()` is not usable with the default `async defer` script. Wait for `window.turnstile` to exist.
- The widget mode (managed, invisible) is set in the Cloudflare dashboard, not in code.
- For testing keys and forced outcomes, use the skills `faking-turnstile-in-tests` and `using-the-turnstile-emulator`.
