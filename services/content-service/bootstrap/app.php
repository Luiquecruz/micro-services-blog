<?php

use App\Exceptions\ArticleConflictException;
use App\Exceptions\ArticleDomainException;
use App\Exceptions\AuthorServiceUnavailableException;
use App\Http\Middleware\ForceJsonResponse;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

$problemResponse = static function (
    int $status,
    string $title,
    string $detail,
    array $errors = [],
): JsonResponse {
    $payload = [
        'type' => "https://httpstatuses.com/{$status}",
        'title' => $title,
        'status' => $status,
        'detail' => $detail,
    ];

    if ($errors !== []) {
        $payload['errors'] = $errors;
    }

    return response()->json($payload, $status, [
        'Content-Type' => 'application/problem+json',
    ]);
};

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        apiPrefix: '',
        commands: __DIR__.'/../routes/console.php',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(ForceJsonResponse::class);
    })
    ->withExceptions(function (Exceptions $exceptions) use ($problemResponse): void {
        $exceptions->shouldRenderJsonWhen(static fn (Request $request): bool => true);

        $exceptions->render(function (ValidationException $e) use ($problemResponse): JsonResponse {
            return $problemResponse(
                422,
                'Erro de validação',
                'Os dados enviados não atendem às regras de validação.',
                $e->errors(),
            );
        });

        $exceptions->render(function (ArticleConflictException $e) use ($problemResponse): JsonResponse {
            return $problemResponse(
                409,
                'Conflito de dados',
                $e->getMessage(),
                $e->errors,
            );
        });

        $exceptions->render(function (ArticleDomainException $e) use ($problemResponse): JsonResponse {
            return $problemResponse(
                422,
                'Regra de domínio violada',
                $e->getMessage(),
                $e->errors,
            );
        });

        $exceptions->render(function (AuthorServiceUnavailableException $e) use ($problemResponse): JsonResponse {
            return $problemResponse(
                503,
                'Serviço indisponível',
                $e->getMessage(),
            );
        });

        $exceptions->render(function (ModelNotFoundException|NotFoundHttpException $e) use ($problemResponse): JsonResponse {
            return $problemResponse(
                404,
                'Recurso não encontrado',
                $e->getMessage() !== '' ? $e->getMessage() : 'O recurso solicitado não foi encontrado.',
            );
        });

        $exceptions->render(function (HttpExceptionInterface $e) use ($problemResponse): JsonResponse {
            $status = $e->getStatusCode();

            return $problemResponse(
                $status,
                $status === 401 ? 'Não autenticado' : ($status === 403 ? 'Acesso negado' : 'Erro na requisição'),
                $e->getMessage() !== '' ? $e->getMessage() : 'Não foi possível processar a requisição.',
            );
        });
    })->create();
