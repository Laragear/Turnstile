<?php

namespace Laragear\Turnstile\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Route as RouteFacade;
use Illuminate\Validation\Rule;
use Laragear\Turnstile\Emulator;
use Laragear\Turnstile\Enums\EmulatorOutcome;
use function file_get_contents;
use function json_encode;
use function route;

class EmulatorController extends Controller
{
    /**
     * Returns the emulator script, prefixed with its config global.
     */
    public function script(): Response
    {
        $config = json_encode([
            'outcome' => config('turnstile.emulator.outcome'),
            'tokenUrl' => route('turnstile.emulator.token'),
        ]);

        return new Response(
            "window.TurnstileEmulatorConfig = $config;\n".file_get_contents(__DIR__.'/../../../resources/js/turnstile-emulator.js'),
            200,
            ['Content-Type' => 'application/javascript']
        );
    }

    /**
     * Issues an emulated token for the widget.
     */
    public function token(Request $request, Emulator $emulator): JsonResponse
    {
        $data = $request->validate([
            'sitekey' => ['required', 'string'],
            'action' => ['nullable', 'string', 'max:32', 'regex:/^[A-Za-z0-9_-]*$/'],
            'cdata' => ['nullable', 'string', 'max:255'],
            'outcome' => ['required', Rule::in([
                EmulatorOutcome::Pass->value,
                EmulatorOutcome::Interactive->value,
                EmulatorOutcome::Fail->value,
                EmulatorOutcome::Spent->value,
            ])],
        ]);

        return new JsonResponse(['token' => $emulator->issue(
            EmulatorOutcome::from($data['outcome']), $data['action'] ?? '', $data['cdata'] ?? '', $request->getHost()
        )]);
    }

    /**
     * Registers the emulator routes.
     */
    public static function register(): void
    {
        RouteFacade::get('turnstile-emulator/api.js')
            ->uses([static::class, 'script'])
            ->name('turnstile.emulator.script');

        RouteFacade::post('turnstile-emulator/token')
            ->uses([static::class, 'token'])
            ->name('turnstile.emulator.token');
    }
}
