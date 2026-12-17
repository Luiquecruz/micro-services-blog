<?php

namespace Tests\Feature;

use App\Contracts\AuthorServiceGateway;
use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;
use App\Gateways\StubAuthorServiceGateway;
use Database\Seeders\ContentArticlesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicArticlesApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_health_endpoint_returns_ok(): void
    {
        $response = $this->getJson('/v1/health');

        $response->assertOk()
            ->assertJson([
                'service' => 'content-service',
                'status' => 'ok',
            ]);
    }

    public function test_public_listing_uses_batch_author_lookup_and_excludes_drafts(): void
    {
        $this->seed(ContentArticlesSeeder::class);

        $spyGateway = new class implements AuthorServiceGateway
        {
            public int $batchCalls = 0;

            public int $singlePublicCalls = 0;

            public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility
            {
                return null;
            }

            public function getPublicAuthor(string $authorId): ?PublicAuthorData
            {
                $this->singlePublicCalls++;

                return null;
            }

            public function batchGetPublicAuthors(array $authorIds): array
            {
                $this->batchCalls++;

                return (new StubAuthorServiceGateway)->batchGetPublicAuthors($authorIds);
            }
        };

        $this->app->instance(AuthorServiceGateway::class, $spyGateway);

        $response = $this->getJson('/v1/articles');

        $response->assertOk()
            ->assertJsonPath('total', 3)
            ->assertJsonCount(3, 'items');

        $this->assertSame(1, $spyGateway->batchCalls);
        $this->assertSame(0, $spyGateway->singlePublicCalls);

        $items = $response->json('items');
        $diegoArticle = collect($items)->firstWhere('slug', 'preservando-referencias-historicas-em-artigos');
        $this->assertNotNull($diegoArticle);
        $this->assertFalse($diegoArticle['author']['is_active']);
        $this->assertSame('Diego Ferreira', $diegoArticle['author']['name']);
    }

    public function test_public_article_by_slug_returns_published_and_hides_draft(): void
    {
        $this->seed(ContentArticlesSeeder::class);

        $published = $this->getJson('/v1/articles/separando-identidade-e-autoria-editorial');
        $published->assertOk()
            ->assertJsonPath('status', 'published')
            ->assertJsonPath('author.slug', 'ana-silva')
            ->assertJsonPath('author.is_active', true);

        $draft = $this->getJson('/v1/articles/checklist-de-seeds-deterministicos');
        $draft->assertNotFound()
            ->assertHeader('Content-Type', 'application/problem+json');
    }

    public function test_public_listing_filters_by_category_and_author(): void
    {
        $this->seed(ContentArticlesSeeder::class);

        $byCategory = $this->getJson('/v1/articles?category=Operações');
        $byCategory->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('items.0.slug', 'preservando-referencias-historicas-em-artigos');

        $byAuthor = $this->getJson('/v1/articles?author_id='.ContentArticlesSeeder::AUTHOR_ANA_SILVA);
        $byAuthor->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('items.0.slug', 'separando-identidade-e-autoria-editorial');
    }
}
