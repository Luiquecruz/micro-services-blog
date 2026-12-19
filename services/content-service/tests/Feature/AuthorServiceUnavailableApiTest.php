<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Contracts\AuthorServiceGateway;
use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;
use App\Exceptions\AuthorServiceUnavailableException;
use Database\Seeders\ContentArticlesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthorServiceUnavailableApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_article_returns_503_problem_when_the_author_service_is_down(): void
    {
        $this->seed(ContentArticlesSeeder::class);
        $this->app->instance(AuthorServiceGateway::class, $this->unavailableGateway());

        $response = $this->getJson('/v1/articles/separando-identidade-e-autoria-editorial');

        $response->assertStatus(503)
            ->assertHeader('Content-Type', 'application/problem+json')
            ->assertJsonPath('status', 503)
            ->assertJsonPath('title', 'Serviço indisponível');
    }

    private function unavailableGateway(): AuthorServiceGateway
    {
        return new class implements AuthorServiceGateway
        {
            public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility
            {
                throw new AuthorServiceUnavailableException('O serviço de autores está indisponível no momento.');
            }

            public function getPublicAuthor(string $authorId): ?PublicAuthorData
            {
                throw new AuthorServiceUnavailableException('O serviço de autores está indisponível no momento.');
            }

            /**
             * @param  list<string>  $authorIds
             * @return array<string, PublicAuthorData>
             */
            public function batchGetPublicAuthors(array $authorIds): array
            {
                throw new AuthorServiceUnavailableException('O serviço de autores está indisponível no momento.');
            }
        };
    }
}
