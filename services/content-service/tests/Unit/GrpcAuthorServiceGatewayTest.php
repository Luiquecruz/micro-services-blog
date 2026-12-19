<?php

declare(strict_types=1);

namespace Tests\Unit;

use const Grpc\STATUS_NOT_FOUND;
use const Grpc\STATUS_OK;
use const Grpc\STATUS_UNAVAILABLE;

use App\Exceptions\AuthorServiceUnavailableException;
use App\Gateways\GrpcAuthorServiceGateway;
use Author\V1\AuthorServiceClient;
use Author\V1\BatchGetPublicAuthorsRequest;
use Author\V1\BatchGetPublicAuthorsResponse;
use Author\V1\GetAuthorForPublicationRequest;
use Author\V1\GetAuthorForPublicationResponse;
use Author\V1\GetPublicAuthorRequest;
use Author\V1\GetPublicAuthorResponse;
use Author\V1\PublicAuthor;
use Google\Protobuf\Internal\Message;
use Grpc\ChannelCredentials;
use InvalidArgumentException;
use Psr\Log\NullLogger;
use stdClass;
use Tests\TestCase;

class GrpcAuthorServiceGatewayTest extends TestCase
{
    private const AUTHOR_ID = '11111111-1111-4111-8111-111111111101';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'content.author_service.grpc_addr' => 'author-service:50051',
            'content.author_service.grpc_token' => 'service-token',
            'content.author_service.timeout_ms' => 1500,
        ]);
    }

    public function test_get_author_for_publication_maps_the_response(): void
    {
        $response = (new GetAuthorForPublicationResponse)
            ->setAuthorId(self::AUTHOR_ID)
            ->setName('Ana Silva')
            ->setSlug('ana-silva')
            ->setEligibleForPublication(true);

        $author = $this->gateway(STATUS_OK, $response)->getAuthorForPublication(self::AUTHOR_ID);

        $this->assertSame('Ana Silva', $author->name);
        $this->assertSame('ana-silva', $author->slug);
        $this->assertTrue($author->eligibleForPublication);
    }

    public function test_get_public_author_turns_empty_strings_into_null(): void
    {
        $response = (new GetPublicAuthorResponse)->setAuthor($this->publicAuthor('', '', false));

        $author = $this->gateway(STATUS_OK, $response)->getPublicAuthor(self::AUTHOR_ID);

        $this->assertNull($author->bio);
        $this->assertNull($author->avatarUrl);
        $this->assertFalse($author->isActive);
    }

    public function test_not_found_becomes_null_for_single_lookups(): void
    {
        $gateway = $this->gateway(STATUS_NOT_FOUND, null);

        $this->assertNull($gateway->getAuthorForPublication(self::AUTHOR_ID));
        $this->assertNull($gateway->getPublicAuthor(self::AUTHOR_ID));
    }

    public function test_batch_returns_authors_keyed_by_id(): void
    {
        $response = (new BatchGetPublicAuthorsResponse)->setAuthors([
            self::AUTHOR_ID => $this->publicAuthor('Bio', 'https://cdn.example.com/a.jpg', true),
        ]);

        $authors = $this->gateway(STATUS_OK, $response)->batchGetPublicAuthors([self::AUTHOR_ID, 'unknown']);

        $this->assertSame([self::AUTHOR_ID], array_keys($authors));
        $this->assertSame('Bio', $authors[self::AUTHOR_ID]->bio);
    }

    public function test_empty_batch_does_not_call_the_service(): void
    {
        $client = $this->client(STATUS_OK, null);

        $this->assertSame([], $this->gatewayWith($client)->batchGetPublicAuthors([]));
        $this->assertSame([], $client->calls);
    }

    public function test_batch_above_the_limit_is_rejected_before_the_call(): void
    {
        $client = $this->client(STATUS_OK, null);

        $this->expectException(InvalidArgumentException::class);
        try {
            $this->gatewayWith($client)->batchGetPublicAuthors(array_fill(0, 101, self::AUTHOR_ID));
        } finally {
            $this->assertSame([], $client->calls);
        }
    }

    public function test_unavailable_service_raises_a_domain_exception(): void
    {
        $this->expectException(AuthorServiceUnavailableException::class);

        $this->gateway(STATUS_UNAVAILABLE, null)->getPublicAuthor(self::AUTHOR_ID);
    }

    public function test_call_sends_service_token_and_timeout_in_microseconds(): void
    {
        $client = $this->client(STATUS_NOT_FOUND, null);

        $this->gatewayWith($client)->getPublicAuthor(self::AUTHOR_ID);

        $this->assertSame(['authorization' => ['Bearer service-token']], $client->calls[0]['metadata']);
        $this->assertSame(['timeout' => 1_500_000], $client->calls[0]['options']);
    }

    public function test_call_omits_authorization_when_no_token_is_configured(): void
    {
        config(['content.author_service.grpc_token' => '']);
        $client = $this->client(STATUS_NOT_FOUND, null);

        $this->gatewayWith($client)->getPublicAuthor(self::AUTHOR_ID);

        $this->assertSame([], $client->calls[0]['metadata']);
    }

    private function publicAuthor(string $bio, string $avatarUrl, bool $isActive): PublicAuthor
    {
        return (new PublicAuthor)
            ->setAuthorId(self::AUTHOR_ID)
            ->setName('Ana Silva')
            ->setSlug('ana-silva')
            ->setBio($bio)
            ->setAvatarUrl($avatarUrl)
            ->setIsActive($isActive);
    }

    private function gateway(int $statusCode, ?Message $response): GrpcAuthorServiceGateway
    {
        return $this->gatewayWith($this->client($statusCode, $response));
    }

    private function gatewayWith(AuthorServiceClient $client): GrpcAuthorServiceGateway
    {
        return new GrpcAuthorServiceGateway(new NullLogger, $client);
    }

    private function client(int $statusCode, ?Message $response): AuthorServiceClient
    {
        return new class($statusCode, $response) extends AuthorServiceClient
        {
            /** @var list<array{metadata: array<string, list<string>>, options: array<string, int>}> */
            public array $calls = [];

            public function __construct(private readonly int $statusCode, private readonly ?Message $response)
            {
                parent::__construct('unused:0', ['credentials' => ChannelCredentials::createInsecure()]);
            }

            public function GetAuthorForPublication(GetAuthorForPublicationRequest $argument, $metadata = [], $options = [])
            {
                return $this->reply($metadata, $options);
            }

            public function GetPublicAuthor(GetPublicAuthorRequest $argument, $metadata = [], $options = [])
            {
                return $this->reply($metadata, $options);
            }

            public function BatchGetPublicAuthors(BatchGetPublicAuthorsRequest $argument, $metadata = [], $options = [])
            {
                return $this->reply($metadata, $options);
            }

            private function reply(array $metadata, array $options): object
            {
                $this->calls[] = ['metadata' => $metadata, 'options' => $options];
                $status = new stdClass;
                $status->code = $this->statusCode;
                $status->details = 'details';
                $result = [$this->response, $status];

                return new class($result)
                {
                    public function __construct(private readonly array $result) {}

                    public function wait(): array
                    {
                        return $this->result;
                    }
                };
            }
        };
    }
}
