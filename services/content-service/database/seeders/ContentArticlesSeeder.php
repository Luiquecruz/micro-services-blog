<?php

namespace Database\Seeders;

use App\Models\Article;
use Illuminate\Database\Seeder;

class ContentArticlesSeeder extends Seeder
{
    public const AUTHOR_ANA_SILVA = '11111111-1111-4111-8111-111111111101';

    public const AUTHOR_BRUNO_COSTA = '11111111-1111-4111-8111-111111111102';

    public const AUTHOR_DIEGO_FERREIRA = '11111111-1111-4111-8111-111111111104';

    public function run(): void
    {
        $fixtures = [
            [
                'id' => '22222222-2222-4222-8222-222222222201',
                'title' => 'Separando identidade de acesso de autoria editorial em microsserviços',
                'slug' => 'separando-identidade-e-autoria-editorial',
                'excerpt' => 'Por que acoplar contas de autenticação a perfis públicos de autores cria fricção operacional e como isolar essas duas responsabilidades.',
                'category' => 'Arquitetura',
                'reading_time_minutes' => 6,
                'author_id' => self::AUTHOR_ANA_SILVA,
                'status' => Article::STATUS_PUBLISHED,
                'published_at' => '2026-12-08 12:00:00',
                'content' => implode("\n\n", [
                    'Em publicações digitais, é tentador reaproveitar a tabela de usuários do sistema de login como cadastro de autores. No primeiro mês parece econômico; no sexto, cada convidado eventual exige criação de credencial, fluxo de recuperação de senha e revisão de permissões.',
                    'Quando tratamos usuário e autor como conceitos distintos, o serviço de autenticação cuida exclusivamente de quem entra no backoffice, enquanto o serviço de autores mantém a identidade pública: nome editorial, slug, biografia e estado de elegibilidade.',
                ]),
            ],
            [
                'id' => '22222222-2222-4222-8222-222222222202',
                'title' => 'Contratos gRPC em lote para eliminar N+1 entre serviços',
                'slug' => 'contratos-grpc-em-lote-sem-n-mais-um',
                'excerpt' => 'Como desenhar operações de leitura pública que preservam isolamento de banco sem multiplicar latência na listagem inicial.',
                'category' => 'Sistemas Distribuídos',
                'reading_time_minutes' => 5,
                'author_id' => self::AUTHOR_BRUNO_COSTA,
                'status' => Article::STATUS_PUBLISHED,
                'published_at' => '2026-11-28 10:30:00',
                'content' => implode("\n\n", [
                    'Isolar bancos de dados por serviço resolve acoplamentos perigosos de esquema, mas traz um desafio clássico para páginas agregadas: exibir uma lista de vinte artigos com os nomes dos respectivos autores sem disparar vinte chamadas em série.',
                    'A resposta prática começa no próprio contrato protobuf, oferecendo uma operação em lote limitada a cem identificadores por chamada.',
                ]),
            ],
            [
                'id' => '22222222-2222-4222-8222-222222222203',
                'title' => 'Preservando referências históricas quando perfis editoriais são encerrados',
                'slug' => 'preservando-referencias-historicas-em-artigos',
                'excerpt' => 'Por que exclusão lógica explícita supera deleção em cascata e como sinalizar autoria inativa com clareza para leitores e editores.',
                'category' => 'Operações',
                'reading_time_minutes' => 4,
                'author_id' => self::AUTHOR_DIEGO_FERREIRA,
                'status' => Article::STATUS_PUBLISHED,
                'published_at' => '2026-10-19 14:15:00',
                'content' => implode("\n\n", [
                    'Apagar um registro de autor associado a textos já publicados obriga o sistema a quebrar referências externas ou substituir o crédito real por um rótulo genérico.',
                    'A inativação preserva o registro e impede apenas novos usos, mantendo o nome do autor original intacto em artigos antigos.',
                ]),
            ],
            [
                'id' => '22222222-2222-4222-8222-222222222204',
                'title' => 'Checklist de seeds determinísticos para ambientes locais independentes',
                'slug' => 'checklist-de-seeds-deterministicos',
                'excerpt' => 'Rascunho em revisão sobre UUIDs previsíveis, idempotência e proteção contra execução acidental fora de desenvolvimento.',
                'category' => 'Engenharia',
                'reading_time_minutes' => 5,
                'author_id' => self::AUTHOR_ANA_SILVA,
                'status' => Article::STATUS_DRAFT,
                'published_at' => null,
                'content' => 'Cada serviço deve ser dono de suas próprias migrations e de seu próprio comando de carga inicial idempotente.',
            ],
            [
                'id' => '22222222-2222-4222-8222-222222222205',
                'title' => 'Notas sobre backpressure e filas em pipelines de indexação',
                'slug' => 'notas-sobre-backpressure-em-filas',
                'excerpt' => 'Rascunho herdado de autor atualmente inativo — requer atribuição de novo autor ativo antes da publicação.',
                'category' => 'Infraestrutura',
                'reading_time_minutes' => 7,
                'author_id' => self::AUTHOR_DIEGO_FERREIRA,
                'status' => Article::STATUS_DRAFT,
                'published_at' => null,
                'content' => 'Este rascunho aguarda revisão editorial e reatribuição para um autor ativo antes de ser publicado.',
            ],
            [
                'id' => '22222222-2222-4222-8222-222222222206',
                'title' => 'Guia prático de tipografia para documentação técnica em telas longas',
                'slug' => 'guia-pratico-tipografia-documentacao',
                'excerpt' => 'Rascunho inicial sem autor definido ainda — demonstra que o campo author_id é opcional até o momento da publicação.',
                'category' => 'Design Editorial',
                'reading_time_minutes' => 4,
                'author_id' => null,
                'status' => Article::STATUS_DRAFT,
                'published_at' => null,
                'content' => 'Rascunho aberto aguardando definição de autor responsável.',
            ],
        ];

        foreach ($fixtures as $item) {
            Article::query()->firstOrCreate(['id' => $item['id']], $item);
        }
    }
}
