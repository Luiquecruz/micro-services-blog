<?php

namespace App\Console\Commands;

use Database\Seeders\ContentArticlesSeeder;
use Illuminate\Console\Command;

class SeedContentCommand extends Command
{
    protected $signature = 'content:seed';

    protected $description = 'Popula os artigos determinísticos iniciais do content-service (somente local/development/testing com SEED_ENABLED=true).';

    public function handle(): int
    {
        if (! app()->environment(['local', 'development', 'testing'])) {
            $this->error('Seed bloqueado fora dos ambientes local, development ou testing.');

            return self::FAILURE;
        }

        if (! config('content.seed.enabled')) {
            $this->error('Seed desabilitado. Defina SEED_ENABLED=true para executar.');

            return self::FAILURE;
        }

        $this->call('db:seed', [
            '--class' => ContentArticlesSeeder::class,
            '--force' => true,
        ]);

        $this->info('Seed determinístico do content-service concluído com sucesso.');

        return self::SUCCESS;
    }
}
