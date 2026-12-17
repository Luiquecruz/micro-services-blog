<?php

namespace App\Providers;

use App\Contracts\AuthorServiceGateway;
use App\Gateways\GrpcAuthorServiceGateway;
use App\Gateways\StubAuthorServiceGateway;
use Illuminate\Support\ServiceProvider;
use InvalidArgumentException;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(AuthorServiceGateway::class, function (): AuthorServiceGateway {
            return match (config('content.author_service.driver')) {
                'stub' => new StubAuthorServiceGateway,
                'grpc' => new GrpcAuthorServiceGateway,
                default => throw new InvalidArgumentException('Driver inválido para AUTHOR_SERVICE_DRIVER.'),
            };
        });
    }

    public function boot(): void
    {
        //
    }
}
