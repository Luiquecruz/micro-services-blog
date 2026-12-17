<?php

use App\Http\Controllers\AdminArticleController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\OpenApiController;
use App\Http\Controllers\PublicArticleController;
use App\Http\Middleware\AuthenticateBackofficeJwt;
use Illuminate\Support\Facades\Route;

Route::get('/docs', [OpenApiController::class, 'ui']);
Route::get('/docs/openapi.json', [OpenApiController::class, 'spec']);

Route::prefix('v1')->group(function (): void {
    Route::get('/health', HealthController::class);

    Route::get('/articles', [PublicArticleController::class, 'index']);
    Route::get('/articles/{slug}', [PublicArticleController::class, 'show']);

    Route::prefix('admin')
        ->middleware(AuthenticateBackofficeJwt::class)
        ->group(function (): void {
            Route::get('/articles', [AdminArticleController::class, 'index']);
            Route::post('/articles', [AdminArticleController::class, 'store']);
            Route::get('/articles/author-counts', [AdminArticleController::class, 'authorCounts']);
            Route::get('/articles/{id}', [AdminArticleController::class, 'show'])->whereUuid('id');
            Route::patch('/articles/{id}', [AdminArticleController::class, 'update'])->whereUuid('id');
            Route::post('/articles/{id}/publish', [AdminArticleController::class, 'publish'])->whereUuid('id');
        });
});
