<?php

return [
    'author_service' => [
        'driver' => env('AUTHOR_SERVICE_DRIVER', 'stub'),
        'grpc_addr' => env('AUTHOR_SERVICE_GRPC_ADDR'),
        'grpc_token' => env('AUTHOR_SERVICE_GRPC_TOKEN'),
        'timeout_ms' => (int) env('AUTHOR_SERVICE_TIMEOUT_MS', 1500),
    ],

    'auth' => [
        'jwt_public_key' => env('AUTH_JWT_PUBLIC_KEY'),
        'jwt_issuer' => env('AUTH_JWT_ISSUER', 'auth-service'),
        'jwt_audience' => env('AUTH_JWT_AUDIENCE', 'backoffice'),
    ],

    'seed' => [
        'enabled' => filter_var(env('SEED_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
    ],

    'docs' => [
        'enabled' => filter_var(
            env('DOCS_ENABLED', env('APP_ENV', 'local') !== 'production'),
            FILTER_VALIDATE_BOOLEAN,
        ),
    ],
];
