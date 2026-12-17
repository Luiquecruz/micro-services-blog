<?php

namespace Tests\Feature;

use Database\Seeders\ContentArticlesSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use OpenSSLAsymmetricKey;
use Tests\TestCase;

class AdminArticlesApiTest extends TestCase
{
    use RefreshDatabase;

    private OpenSSLAsymmetricKey $privateKey;

    protected function setUp(): void
    {
        parent::setUp();

        $pair = $this->createEphemeralRsaKeyPair();
        $this->privateKey = $pair['privateKey'];

        config([
            'content.auth.jwt_public_key' => $pair['publicKeyPem'],
            'content.auth.jwt_issuer' => 'auth-service',
            'content.auth.jwt_audience' => 'backoffice',
        ]);
    }

    private function validToken(array $overrides = []): string
    {
        $claims = array_merge([
            'sub' => '99999999-9999-4999-8999-999999999901',
            'iss' => 'auth-service',
            'aud' => 'backoffice',
            'roles' => ['editor'],
            'exp' => time() + 600,
        ], $overrides);

        return $this->signTestJwt($claims, $this->privateKey);
    }

    public function test_admin_routes_enforce_jwt_authentication_and_authorization(): void
    {
        $this->getJson('/v1/admin/articles')->assertUnauthorized();

        $otherPair = $this->createEphemeralRsaKeyPair();
        $invalidSig = $this->signTestJwt([
            'sub' => '1',
            'iss' => 'auth-service',
            'aud' => 'backoffice',
            'roles' => ['admin'],
            'exp' => time() + 600,
        ], $otherPair['privateKey']);
        $this->withToken($invalidSig)->getJson('/v1/admin/articles')->assertUnauthorized();

        $expired = $this->validToken(['exp' => time() - 30]);
        $this->withToken($expired)->getJson('/v1/admin/articles')->assertUnauthorized();

        $readerOnly = $this->validToken(['roles' => ['subscriber']]);
        $this->withToken($readerOnly)->getJson('/v1/admin/articles')->assertForbidden();

        $this->withToken($this->validToken())->getJson('/v1/admin/articles')->assertOk();
    }

    public function test_draft_and_publication_rules_with_active_and_inactive_authors(): void
    {
        $this->seed(ContentArticlesSeeder::class);
        $token = $this->validToken();

        // Criar rascunho sem author_id -> permitido
        $draftWithoutAuthor = $this->withToken($token)->postJson('/v1/admin/articles', [
            'title' => 'Rascunho inicial sem autoria',
            'excerpt' => 'Resumo de teste para rascunho sem autor.',
            'content' => 'Conteúdo em construção aguardando autoria.',
            'status' => 'draft',
        ]);
        $draftWithoutAuthor->assertCreated()
            ->assertJsonPath('status', 'draft')
            ->assertJsonPath('author_id', null);

        $createdId = $draftWithoutAuthor->json('id');

        // Tentar publicar sem author_id -> 422
        $this->withToken($token)
            ->postJson("/v1/admin/articles/{$createdId}/publish")
            ->assertUnprocessable()
            ->assertHeader('Content-Type', 'application/problem+json');

        // Tentar publicar rascunho existente com autor inativo (Diego) -> 422
        $inactiveDraftId = '22222222-2222-4222-8222-222222222205';
        $this->withToken($token)
            ->postJson("/v1/admin/articles/{$inactiveDraftId}/publish")
            ->assertUnprocessable();

        // Trocar autor do rascunho para Ana Silva (ativa) e publicar -> 200
        $this->withToken($token)
            ->patchJson("/v1/admin/articles/{$inactiveDraftId}", [
                'author_id' => ContentArticlesSeeder::AUTHOR_ANA_SILVA,
                'status' => 'published',
            ])
            ->assertOk()
            ->assertJsonPath('status', 'published')
            ->assertJsonPath('author.slug', 'ana-silva');

        // Artigo já publicado de Diego (inativo) pode receber edições preservando o autor histórico
        $publishedHistoricalId = '22222222-2222-4222-8222-222222222203';
        $this->withToken($token)
            ->patchJson("/v1/admin/articles/{$publishedHistoricalId}", [
                'excerpt' => 'Resumo revisado preservando autor histórico inativo.',
            ])
            ->assertOk()
            ->assertJsonPath('author_id', ContentArticlesSeeder::AUTHOR_DIEGO_FERREIRA)
            ->assertJsonPath('author.is_active', false);

        // Slug duplicado -> 409 Conflict
        $this->withToken($token)
            ->postJson('/v1/admin/articles', [
                'title' => 'Outro título',
                'slug' => 'separando-identidade-e-autoria-editorial',
                'excerpt' => 'Resumo duplicado.',
                'content' => 'Conteúdo duplicado.',
            ])
            ->assertStatus(409)
            ->assertHeader('Content-Type', 'application/problem+json');

        // Contagem por autor para agregação no BFF
        $countsResponse = $this->withToken($token)->getJson(
            '/v1/admin/articles/author-counts?author_ids='.implode(',', [
                ContentArticlesSeeder::AUTHOR_ANA_SILVA,
                ContentArticlesSeeder::AUTHOR_DIEGO_FERREIRA,
                '11111111-1111-4111-8111-111111111103',
            ]),
        );
        $countsResponse->assertOk()
            ->assertJson([
                'counts' => [
                    ContentArticlesSeeder::AUTHOR_ANA_SILVA => 3,
                    ContentArticlesSeeder::AUTHOR_DIEGO_FERREIRA => 1,
                    '11111111-1111-4111-8111-111111111103' => 0,
                ],
            ]);
    }
}
