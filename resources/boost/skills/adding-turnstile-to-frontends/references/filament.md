# Filament

## Add the field

`TurnstileWidget` renders the widget and verifies the token with the `turnstile` rule. Do not add the rule by hand, unless you need its parameters, like `->rule('turnstile:auth')`; the field then uses yours instead of the default one.

Versions before this one did not verify: there, add `->rule('turnstile')`, or any string passes.

```php
use Laragear\Turnstile\Filament\Forms\TurnstileWidget;

TurnstileWidget::make()
    ->dehydrated(false); // keeps the token out of getState()
```

The token is checked when the form is submitted (`getState()` or `validate()`); live field updates skip it.

## Reset after a submit

The token is spent by any submit that reaches the rule, including one that then fails (wrong password). In the component that owns the form:

```php
public function submit(): void
{
    try {
        $data = $this->form->getState();
        // ...
    } finally {
        $this->dispatch('reset-turnstile');
    }
}
```

The event resets the widget only in the default explicit rendering, not with `->implicit()`.

## Login page

Register it with `->login(Login::class)` on the panel.

```php
namespace App\Filament\Pages\Auth;

use Filament\Auth\Http\Responses\Contracts\LoginResponse;
use Filament\Schemas\Schema;
use Laragear\Turnstile\Filament\Forms\TurnstileWidget;

class Login extends \Filament\Auth\Pages\Login
{
    public function form(Schema $schema): Schema
    {
        return $schema->components([
            $this->getEmailFormComponent(),
            $this->getPasswordFormComponent(),
            $this->getRememberFormComponent(),
            TurnstileWidget::make()->dehydrated(false),
        ]);
    }

    public function authenticate(): ?LoginResponse
    {
        try {
            return parent::authenticate();
        } finally {
            $this->dispatch('reset-turnstile');
        }
    }
}
```

With multi-factor authentication, `authenticate()` reads the form again on the code step. Test that flow: a spent token fails it.

## Skip logged-in users

Add `->visible(fn (): bool => auth()->guest())`. Hidden fields are not validated. Do not call `->hidden()`: it replaces the field's own disabled check. When skipping is safe: skill `installing-turnstile`.

## Options

`normal()`, `flexible()`, `compact()`, `light()`, `dark()`, `system()`, `appearanceAlways()`, `appearanceExecute()`, `appearanceInteractionOnly()`, `executionRender()`, `executionExecute()`, `language('es')`, `languageApp()`, `languageAuto()`, `tabindex(1)`, `actionName('contact')`, `callback('globalFn')`, `dataAttribute($name, $value)`, `implicit()`.

`actionName()` sets the action, but the `turnstile` rule does not check it.

## Script

The field pushes the script to the `scripts` stack; panel layouts print it. Use `withScript(stack: 'name')` for another stack, or `withoutScript()` if the layout already loads it.

The default explicit rendering waits only for a script URL containing `turnstile/v0/api.js`. If the widget never appears (a modal opened after page load, or the emulator), load the script synchronously in the head and disable the push:

```php
use Filament\Support\Facades\FilamentView;
use Filament\View\PanelsRenderHook;
use Illuminate\Support\Facades\Blade;

FilamentView::registerRenderHook(
    PanelsRenderHook::HEAD_END,
    fn (): string => Blade::render('<x-turnstile::script explicit :async="false" :defer="false" />'),
);

TurnstileWidget::make()->withoutScript()->dehydrated(false);
```
