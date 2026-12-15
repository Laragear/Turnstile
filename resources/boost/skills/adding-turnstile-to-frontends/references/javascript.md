# Inertia, Vue, React, Svelte and plain JavaScript

## Server side

In the root Blade view (Inertia: `app.blade.php`), in the head:

```blade
<x-turnstile::script explicit meta />
```

This loads the script (or the emulator) and prints `meta[name="turnstile-sitekey"]`. Both are absent when Turnstile is disabled.

A separate SPA with no Blade view needs both values from an endpoint:

```php
use Laragear\Turnstile\Facades\Turnstile;

Route::get('turnstile-config', fn () => [
    'sitekey' => Turnstile::isEnabled() ? Turnstile::getSiteKey() : null,
    'script' => Turnstile::isEmulatorEnabled()
        ? route('turnstile.emulator.script')
        : 'https://challenges.cloudflare.com/turnstile/v0/api.js',
]);
```

Append `?render=explicit` to the script URL.

## One helper for every framework

```js
export async function mountTurnstile(element, onToken) {
    const sitekey = document.querySelector('meta[name="turnstile-sitekey"]')?.content;
    if (!sitekey) return null; // Turnstile is disabled

    while (!window.turnstile) await new Promise((resolve) => setTimeout(resolve, 100));

    return window.turnstile.render(element, {
        sitekey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
    });
}
```

It returns the widget id. Use `window.turnstile.reset(id)` after a submit and `window.turnstile.remove(id)` on unmount.

## Vue with Inertia

```vue
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { useForm } from '@inertiajs/vue3';
import { mountTurnstile } from './turnstile';

const form = useForm({ body: '', 'cf-turnstile-response': '' });
const box = ref(null);
let id = null;

onMounted(async () => (id = await mountTurnstile(box.value, (t) => (form['cf-turnstile-response'] = t))));
onBeforeUnmount(() => id && window.turnstile.remove(id));

const submit = () => form.post('/comment', { onFinish: () => id && window.turnstile.reset(id) });
</script>

<template>
    <form @submit.prevent="submit">
        <textarea v-model="form.body"></textarea>
        <div ref="box"></div>
        <p v-if="form.errors['cf-turnstile-response']">{{ form.errors['cf-turnstile-response'] }}</p>
        <button :disabled="form.processing">Send</button>
    </form>
</template>
```

## React

```jsx
const box = useRef(null);
const widget = useRef(null);
const [token, setToken] = useState('');

useEffect(() => {
    let cancelled = false;
    const host = box.current.appendChild(document.createElement('div'));

    mountTurnstile(host, setToken).then((id) => {
        if (cancelled && id) window.turnstile.remove(id);
        else widget.current = id;
    });

    return () => {
        cancelled = true;
        if (widget.current) window.turnstile.remove(widget.current);
        widget.current = null;
        host.remove();
    };
}, []);
```

The fresh `host` node keeps Strict Mode's double mount from rendering twice into one element. Submit `token` under `'cf-turnstile-response'`, then call `window.turnstile.reset(widget.current)`.

## Svelte

Call `mountTurnstile(element, ...)` in `onMount` and `remove(id)` in `onDestroy`, as above.

## Plain fetch

A widget inside a `<form>` adds the hidden input, so `new FormData(form)` already has the token. Reset after each response:

```js
const response = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
window.turnstile?.reset(id);
```

A failed check answers 422 with `errors['cf-turnstile-response']`.
