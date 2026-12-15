# Livewire

`Laragear\Turnstile\Livewire\InteractsWithTurnstile` adds the public property `$cfTurnstileResponse` and verifies it after `$this->validate()` passes. Your view must put the token into that property.

```php
use Laragear\Turnstile\Livewire\InteractsWithTurnstile;
use Livewire\Attributes\Validate;
use Livewire\Component;

class Contact extends Component
{
    use InteractsWithTurnstile;

    #[Validate('required|string')]
    public string $message = '';

    public function save(): void
    {
        $data = $this->validate(); // rules first, then Turnstile
        // ...
    }
}
```

The layout needs `<x-turnstile::script />` in its head.

```blade
<form x-data="{ widget: null }" x-on:submit.prevent="$wire.save().finally(() => window.turnstile?.reset(widget))">
    <textarea wire:model="message"></textarea>

    @if (\Laragear\Turnstile\Facades\Turnstile::isEnabled())
        <div wire:ignore x-init="
            while (! window.turnstile) await new Promise((r) => setTimeout(r, 100));
            widget = window.turnstile.render($el, {
                sitekey: @js(\Laragear\Turnstile\Facades\Turnstile::getSiteKey()),
                callback: (token) => $wire.cfTurnstileResponse = token,
                'expired-callback': () => $wire.cfTurnstileResponse = null,
            });
        "></div>
    @endif

    @error('cf-turnstile-response') <p>{{ $message }}</p> @enderror
    <button type="submit">Send</button>
</form>
```

## Hooks to override

All are `protected`.

| Method | Use |
| --- | --- |
| `skipTurnstileValidation(): bool` | Return `auth()->check()` to skip logged-in users. When that is safe: skill `installing-turnstile`. Hide the widget with `@guest` too. |
| `validatesTurnstileAutomatically(): bool` | Return `false`, then call `$this->validateTurnstile()` yourself. |
| `turnstileToken(): ?string` | Read the token from another property. |
| `retrieveTurnstileChallenge(Turnstile $turnstile, string $token): ?Challenge` | The default sends no client IP. Override to pass it. |
| `handleTurnstileChallengeStatus(Challenge $challenge): bool` | Extra checks, such as the action. |
| `handleSuccessfulTurnstileChallenge(Challenge $challenge): void` | React to success. |
| `handleFailedTurnstileChallenge(?Challenge $challenge = null): void` | Throws the validation error by default. |
| `handleTurnstileException(Throwable $exception)` | Rethrows by default. |

`Turnstile` here is the class `Laragear\Turnstile\Turnstile`, and `Challenge` is `Laragear\Turnstile\Challenge`.

## Gotchas

- `validateOnly()` and Livewire Form objects (`$this->form->validate()`) never check Turnstile. Call `$this->validateTurnstile()`.
- `validate()` needs at least one rule. A component with no rules calls `validateTurnstile()` only.
- Do not call `validate()` in `updated()` hooks: it spends the token before the submit.
- The error key is always `cf-turnstile-response`.
- Do not also use the `turnstile` rule on `cfTurnstileResponse`: it verifies the token twice.
