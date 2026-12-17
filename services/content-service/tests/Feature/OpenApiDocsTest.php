<?php

namespace Tests\Feature;

use Tests\TestCase;

class OpenApiDocsTest extends TestCase
{
    public function test_swagger_ui_and_openapi_spec_are_served_when_enabled(): void
    {
        config(['content.docs.enabled' => true]);

        $ui = $this->get('/docs');
        $ui->assertOk();
        $this->assertStringContainsString('text/html', (string) $ui->headers->get('Content-Type'));
        $ui->assertSee('SwaggerUIBundle', false);
        $ui->assertSee('/docs/openapi.json', false);

        $specResponse = $this->getJson('/docs/openapi.json');
        $specResponse->assertOk();

        $spec = $specResponse->json();
        $this->assertSame('3.0.3', $spec['openapi'] ?? null);
        $this->assertArrayHasKey('bearerAuth', $spec['components']['securitySchemes'] ?? []);
        $this->assertArrayHasKey('ProblemDetails', $spec['components']['schemas'] ?? []);

        $expectedPaths = [
            '/v1/health',
            '/v1/articles',
            '/v1/articles/{slug}',
            '/v1/admin/articles',
            '/v1/admin/articles/author-counts',
            '/v1/admin/articles/{id}',
            '/v1/admin/articles/{id}/publish',
        ];

        foreach ($expectedPaths as $path) {
            $this->assertArrayHasKey($path, $spec['paths'] ?? []);
        }
    }

    public function test_swagger_and_openapi_return_problem_details_404_when_disabled(): void
    {
        config(['content.docs.enabled' => false]);

        $this->get('/docs')
            ->assertNotFound()
            ->assertHeader('Content-Type', 'application/problem+json');

        $this->getJson('/docs/openapi.json')
            ->assertNotFound()
            ->assertHeader('Content-Type', 'application/problem+json');
    }
}
