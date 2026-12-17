<?php

namespace Tests\Feature;

use App\Models\Article;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ContentSeedCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_seed_command_fails_when_seed_enabled_is_false(): void
    {
        config(['content.seed.enabled' => false]);

        $this->artisan('content:seed')
            ->assertExitCode(1);

        $this->assertSame(0, Article::query()->count());
    }

    public function test_seed_command_fails_in_production_environment(): void
    {
        config(['content.seed.enabled' => true]);
        $this->app->detectEnvironment(static fn (): string => 'production');

        $this->artisan('content:seed')
            ->assertExitCode(1);

        $this->assertSame(0, Article::query()->count());
    }

    public function test_seed_command_is_idempotent_when_enabled(): void
    {
        config(['content.seed.enabled' => true]);

        $this->artisan('content:seed')->assertExitCode(0);
        $this->artisan('content:seed')->assertExitCode(0);

        $this->assertSame(6, Article::query()->count());
        $this->assertSame(3, Article::query()->where('status', Article::STATUS_PUBLISHED)->count());
        $this->assertSame(3, Article::query()->where('status', Article::STATUS_DRAFT)->count());
    }
}
