<?php

declare(strict_types=1);

namespace App\Gateways;

use const Grpc\STATUS_NOT_FOUND;
use const Grpc\STATUS_OK;

use App\Contracts\AuthorServiceGateway;
use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;
use App\Exceptions\AuthorServiceUnavailableException;
use Author\V1\AuthorServiceClient;
use Author\V1\BatchGetPublicAuthorsRequest;
use Author\V1\GetAuthorForPublicationRequest;
use Author\V1\GetAuthorForPublicationResponse;
use Author\V1\GetPublicAuthorRequest;
use Author\V1\GetPublicAuthorResponse;
use Author\V1\PublicAuthor;
use Closure;
use Google\Protobuf\Internal\Message;
use Grpc\ChannelCredentials;
use InvalidArgumentException;
use Psr\Log\LoggerInterface;
use RuntimeException;

/**
 * Adaptador gRPC para author.v1.AuthorService (Etapa 3 da especificação).
 * Usa os stubs gerados de proto/author/v1/author.proto.
 */
class GrpcAuthorServiceGateway implements AuthorServiceGateway
{
    // The author-service rejects batches above this size with INVALID_ARGUMENT, so the limit is enforced here too.
    private const MAX_BATCH_IDS = 100;

    private readonly string $address;

    private readonly int $timeoutMs;

    private readonly ?string $serviceToken;

    private ?AuthorServiceClient $client;

    public function __construct(
        private readonly LoggerInterface $logger,
        ?AuthorServiceClient $client = null,
    ) {
        $address = config('content.author_service.grpc_addr');
        if (! is_string($address) || trim($address) === '') {
            throw new RuntimeException('Variável AUTHOR_SERVICE_GRPC_ADDR obrigatória para o driver gRPC.');
        }

        $token = config('content.author_service.grpc_token');

        $this->address = trim($address);
        $this->timeoutMs = max(200, (int) config('content.author_service.timeout_ms', 1500));
        $this->serviceToken = is_string($token) && trim($token) !== '' ? trim($token) : null;
        $this->client = $client;
    }

    public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility
    {
        $request = (new GetAuthorForPublicationRequest)->setAuthorId($authorId);

        $response = $this->call(
            'GetAuthorForPublication',
            fn (AuthorServiceClient $client, array $metadata, array $options) => $client->GetAuthorForPublication($request, $metadata, $options),
        );
        if (! $response instanceof GetAuthorForPublicationResponse) {
            return null;
        }

        return new AuthorPublicationEligibility(
            authorId: $response->getAuthorId(),
            name: $response->getName(),
            slug: $response->getSlug(),
            eligibleForPublication: $response->getEligibleForPublication(),
        );
    }

    public function getPublicAuthor(string $authorId): ?PublicAuthorData
    {
        $request = (new GetPublicAuthorRequest)->setAuthorId($authorId);

        $response = $this->call(
            'GetPublicAuthor',
            fn (AuthorServiceClient $client, array $metadata, array $options) => $client->GetPublicAuthor($request, $metadata, $options),
        );
        if (! $response instanceof GetPublicAuthorResponse || $response->getAuthor() === null) {
            return null;
        }

        return $this->toPublicAuthorData($response->getAuthor());
    }

    /**
     * @param  list<string>  $authorIds
     * @return array<string, PublicAuthorData>
     */
    public function batchGetPublicAuthors(array $authorIds): array
    {
        if ($authorIds === []) {
            return [];
        }

        if (count($authorIds) > self::MAX_BATCH_IDS) {
            throw new InvalidArgumentException('Máximo de '.self::MAX_BATCH_IDS.' autores por lote.');
        }

        $request = (new BatchGetPublicAuthorsRequest)->setAuthorIds($authorIds);

        $response = $this->call(
            'BatchGetPublicAuthors',
            fn (AuthorServiceClient $client, array $metadata, array $options) => $client->BatchGetPublicAuthors($request, $metadata, $options),
        );
        if ($response === null) {
            return [];
        }

        $authors = [];
        foreach ($response->getAuthors() as $authorId => $author) {
            $authors[(string) $authorId] = $this->toPublicAuthorData($author);
        }

        return $authors;
    }

    private function call(string $method, Closure $rpc): ?Message
    {
        $metadata = $this->serviceToken === null ? [] : ['authorization' => ['Bearer '.$this->serviceToken]];
        $options = ['timeout' => $this->timeoutMs * 1000];

        [$response, $status] = $rpc($this->client(), $metadata, $options)->wait();

        if ($status->code === STATUS_OK) {
            return $response;
        }

        if ($status->code === STATUS_NOT_FOUND) {
            return null;
        }

        $this->logger->warning('author-service gRPC call failed', [
            'method' => $method,
            'address' => $this->address,
            'grpc_code' => $status->code,
            'details' => $status->details,
            'timeout_ms' => $this->timeoutMs,
        ]);

        throw new AuthorServiceUnavailableException('O serviço de autores está indisponível no momento.');
    }

    private function client(): AuthorServiceClient
    {
        return $this->client ??= new AuthorServiceClient($this->address, [
            'credentials' => ChannelCredentials::createInsecure(),
        ]);
    }

    private function toPublicAuthorData(PublicAuthor $author): PublicAuthorData
    {
        // The wire format has no null: the author-service sends an empty string for an absent bio or avatar.
        return new PublicAuthorData(
            authorId: $author->getAuthorId(),
            name: $author->getName(),
            slug: $author->getSlug(),
            bio: $author->getBio() === '' ? null : $author->getBio(),
            avatarUrl: $author->getAvatarUrl() === '' ? null : $author->getAvatarUrl(),
            isActive: $author->getIsActive(),
        );
    }
}
