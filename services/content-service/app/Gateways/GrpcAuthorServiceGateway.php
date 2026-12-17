<?php

namespace App\Gateways;

use App\Contracts\AuthorServiceGateway;
use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;
use RuntimeException;

/**
 * Adaptador gRPC para author.v1.AuthorService (Etapa 3 da especificação).
 * Será conectado aos stubs gerados de proto/author/v1/author.proto quando o author-service estiver disponível.
 */
class GrpcAuthorServiceGateway implements AuthorServiceGateway
{
    private readonly string $address;

    private readonly int $timeoutMs;

    public function __construct()
    {
        $address = config('content.author_service.grpc_addr');
        if (! is_string($address) || trim($address) === '') {
            throw new RuntimeException('Variável AUTHOR_SERVICE_GRPC_ADDR obrigatória para o driver gRPC.');
        }

        $this->address = trim($address);
        $this->timeoutMs = max(200, (int) config('content.author_service.timeout_ms', 1500));
    }

    public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility
    {
        throw new RuntimeException(
            "Cliente gRPC author.v1.AuthorService ainda não conectado ({$this->address}, timeout {$this->timeoutMs}ms).",
        );
    }

    public function getPublicAuthor(string $authorId): ?PublicAuthorData
    {
        throw new RuntimeException(
            "Cliente gRPC author.v1.AuthorService ainda não conectado ({$this->address}, timeout {$this->timeoutMs}ms).",
        );
    }

    public function batchGetPublicAuthors(array $authorIds): array
    {
        throw new RuntimeException(
            "Cliente gRPC author.v1.AuthorService ainda não conectado ({$this->address}, timeout {$this->timeoutMs}ms).",
        );
    }
}
