<?php

namespace App\Services;

use App\Contracts\AuthorServiceGateway;
use App\Data\PublicAuthorData;
use App\Exceptions\ArticleConflictException;
use App\Exceptions\ArticleDomainException;
use App\Models\Article;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ArticleService
{
    public function __construct(
        private readonly AuthorServiceGateway $authorGateway,
    ) {}

    /**
     * @return array{paginator: LengthAwarePaginator, authors: array<string, PublicAuthorData>}
     */
    public function listPublished(
        ?string $category,
        ?string $authorId,
        int $page,
        int $pageSize,
    ): array {
        $query = Article::query()
            ->where('status', Article::STATUS_PUBLISHED)
            ->orderByDesc('published_at')
            ->orderByDesc('created_at');

        if ($category !== null && trim($category) !== '') {
            $query->where('category', trim($category));
        }

        if ($authorId !== null && trim($authorId) !== '') {
            $query->where('author_id', trim($authorId));
        }

        $paginator = $query->paginate($pageSize, ['*'], 'page', $page);
        $authors = $this->hydrateAuthorsForCollection($paginator->items());

        return [
            'paginator' => $paginator,
            'authors' => $authors,
        ];
    }

    /**
     * @return array{article: Article, author: ?PublicAuthorData}|null
     */
    public function findPublishedBySlug(string $slug): ?array
    {
        $normalized = $this->normalizeSlug($slug);
        $article = Article::query()
            ->where('slug', $normalized)
            ->where('status', Article::STATUS_PUBLISHED)
            ->first();

        if ($article === null) {
            return null;
        }

        $author = $article->author_id !== null
            ? $this->authorGateway->getPublicAuthor($article->author_id)
            : null;

        return [
            'article' => $article,
            'author' => $author,
        ];
    }

    /**
     * @return array{paginator: LengthAwarePaginator, authors: array<string, PublicAuthorData>}
     */
    public function listAdmin(
        ?string $status,
        ?string $queryText,
        ?string $authorId,
        int $page,
        int $pageSize,
    ): array {
        $query = Article::query()
            ->orderByDesc('updated_at')
            ->orderBy('id');

        if ($status !== null && $status !== '') {
            $query->where('status', $status);
        }

        if ($authorId !== null && trim($authorId) !== '') {
            $query->where('author_id', trim($authorId));
        }

        if ($queryText !== null && trim($queryText) !== '') {
            $needle = '%'.mb_strtolower(trim($queryText)).'%';
            $query->where(function ($sub) use ($needle): void {
                $sub->whereRaw('LOWER(title) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$needle]);
            });
        }

        $paginator = $query->paginate($pageSize, ['*'], 'page', $page);
        $authors = $this->hydrateAuthorsForCollection($paginator->items());

        return [
            'paginator' => $paginator,
            'authors' => $authors,
        ];
    }

    /**
     * @return array{article: Article, author: ?PublicAuthorData}|null
     */
    public function findAdminById(string $id): ?array
    {
        $article = Article::query()->find($id);
        if ($article === null) {
            return null;
        }

        $author = $article->author_id !== null
            ? $this->authorGateway->getPublicAuthor($article->author_id)
            : null;

        return [
            'article' => $article,
            'author' => $author,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{article: Article, author: ?PublicAuthorData}
     */
    public function create(array $data): array
    {
        $title = trim((string) $data['title']);
        $slugSource = isset($data['slug']) && trim((string) $data['slug']) !== ''
            ? (string) $data['slug']
            : $title;
        $slug = $this->normalizeSlug($slugSource);

        $this->assertValidAndUniqueSlug($slug);

        $status = ($data['status'] ?? Article::STATUS_DRAFT) === Article::STATUS_PUBLISHED
            ? Article::STATUS_PUBLISHED
            : Article::STATUS_DRAFT;

        $authorId = isset($data['author_id']) && trim((string) $data['author_id']) !== ''
            ? trim((string) $data['author_id'])
            : null;

        $this->assertAuthorEligibilityOnCreate($status, $authorId);

        $content = trim((string) $data['content']);
        $article = Article::query()->create([
            'id' => (string) Str::uuid(),
            'title' => $title,
            'slug' => $slug,
            'excerpt' => trim((string) $data['excerpt']),
            'content' => $content,
            'category' => isset($data['category']) && trim((string) $data['category']) !== ''
                ? trim((string) $data['category'])
                : 'Geral',
            'reading_time_minutes' => $this->estimateReadingMinutes($content),
            'author_id' => $authorId,
            'status' => $status,
            'published_at' => $status === Article::STATUS_PUBLISHED ? now() : null,
        ]);

        $author = $authorId !== null
            ? $this->authorGateway->getPublicAuthor($authorId)
            : null;

        return [
            'article' => $article,
            'author' => $author,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{article: Article, author: ?PublicAuthorData}
     */
    public function update(Article $article, array $data): array
    {
        $nextSlug = array_key_exists('slug', $data)
            ? $this->normalizeSlug((string) $data['slug'])
            : $article->slug;

        if ($nextSlug !== $article->slug) {
            $this->assertValidAndUniqueSlug($nextSlug, $article->id);
        }

        $nextStatus = array_key_exists('status', $data)
            ? (string) $data['status']
            : $article->status;

        $nextAuthorId = array_key_exists('author_id', $data)
            ? ($data['author_id'] !== null && trim((string) $data['author_id']) !== ''
                ? trim((string) $data['author_id'])
                : null)
            : $article->author_id;

        $this->assertAuthorRulesOnUpdate($article, $nextStatus, $nextAuthorId);

        $nextContent = array_key_exists('content', $data)
            ? trim((string) $data['content'])
            : $article->content;

        $publishedAt = $article->published_at;
        if ($nextStatus === Article::STATUS_PUBLISHED && $publishedAt === null) {
            $publishedAt = now();
        } elseif ($nextStatus === Article::STATUS_DRAFT) {
            $publishedAt = null;
        }

        $article->fill([
            'title' => array_key_exists('title', $data) ? trim((string) $data['title']) : $article->title,
            'slug' => $nextSlug,
            'excerpt' => array_key_exists('excerpt', $data) ? trim((string) $data['excerpt']) : $article->excerpt,
            'content' => $nextContent,
            'category' => array_key_exists('category', $data)
                ? (trim((string) $data['category']) !== '' ? trim((string) $data['category']) : 'Geral')
                : $article->category,
            'reading_time_minutes' => $this->estimateReadingMinutes($nextContent),
            'author_id' => $nextAuthorId,
            'status' => $nextStatus,
            'published_at' => $publishedAt,
        ]);

        $article->save();

        $author = $article->author_id !== null
            ? $this->authorGateway->getPublicAuthor($article->author_id)
            : null;

        return [
            'article' => $article,
            'author' => $author,
        ];
    }

    /**
     * @return array{article: Article, author: ?PublicAuthorData}
     */
    public function publish(Article $article): array
    {
        return $this->update($article, ['status' => Article::STATUS_PUBLISHED]);
    }

    /**
     * @param  list<string>  $authorIds
     * @return array<string, int>
     */
    public function countByAuthorIds(array $authorIds): array
    {
        $uniqueIds = array_values(array_unique(array_filter($authorIds)));
        if ($uniqueIds === []) {
            return [];
        }

        $rows = Article::query()
            ->select('author_id', DB::raw('COUNT(*) as total'))
            ->whereIn('author_id', $uniqueIds)
            ->groupBy('author_id')
            ->pluck('total', 'author_id');

        $counts = [];
        foreach ($uniqueIds as $authorId) {
            $counts[$authorId] = (int) ($rows[$authorId] ?? 0);
        }

        return $counts;
    }

    public function normalizeSlug(string $raw): string
    {
        return Str::slug($raw);
    }

    private function estimateReadingMinutes(string $content): int
    {
        $words = preg_split('/\s+/', trim($content), -1, PREG_SPLIT_NO_EMPTY);
        $count = $words === false ? 0 : count($words);

        return max(1, (int) ceil($count / 180));
    }

    private function assertValidAndUniqueSlug(string $slug, ?string $ignoreArticleId = null): void
    {
        if (strlen($slug) < 2 || strlen($slug) > 200 || ! preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) {
            throw new ArticleDomainException(
                'O slug informado é inválido.',
                ['slug' => ['O slug deve ter entre 2 e 200 caracteres usando letras minúsculas, números e hifens.']],
            );
        }

        $exists = Article::query()
            ->where('slug', $slug)
            ->when($ignoreArticleId !== null, fn ($q) => $q->where('id', '!=', $ignoreArticleId))
            ->exists();

        if ($exists) {
            throw new ArticleConflictException(
                'Já existe um artigo cadastrado com este slug.',
                ['slug' => ['Este slug já está em uso por outro artigo.']],
            );
        }
    }

    private function assertAuthorEligibilityOnCreate(string $status, ?string $authorId): void
    {
        if ($status === Article::STATUS_PUBLISHED && $authorId === null) {
            throw new ArticleDomainException(
                'Selecione um autor ativo para publicar o artigo.',
                ['author_id' => ['O campo author_id é obrigatório para publicação.']],
            );
        }

        if ($authorId === null) {
            return;
        }

        $author = $this->authorGateway->getAuthorForPublication($authorId);
        if ($author === null) {
            throw new ArticleDomainException(
                'O autor selecionado não foi encontrado.',
                ['author_id' => ['Autor não encontrado no author-service.']],
            );
        }

        if (! $author->eligibleForPublication) {
            throw new ArticleDomainException(
                'Não é possível vincular um autor inativo a um novo artigo ou publicação.',
                ['author_id' => ['O autor selecionado não está ativo para publicação.']],
            );
        }
    }

    private function assertAuthorRulesOnUpdate(Article $current, string $nextStatus, ?string $nextAuthorId): void
    {
        $authorChanged = $nextAuthorId !== $current->author_id;

        if ($nextStatus === Article::STATUS_PUBLISHED && $nextAuthorId === null) {
            throw new ArticleDomainException(
                'Selecione um autor ativo antes de publicar este artigo.',
                ['author_id' => ['O campo author_id é obrigatório para publicação.']],
            );
        }

        if ($nextAuthorId === null) {
            return;
        }

        $author = $this->authorGateway->getAuthorForPublication($nextAuthorId);
        if ($author === null) {
            throw new ArticleDomainException(
                'O autor selecionado não foi encontrado.',
                ['author_id' => ['Autor não encontrado no author-service.']],
            );
        }

        // Regra da spec:
        // - Rascunho com autor inativo não pode ser publicado sem troca para autor ativo.
        // - Artigo já publicado preserva seu autor histórico inativo em edições, desde que o autor não seja trocado para outro inativo.
        $isPublishingDraft = $current->status === Article::STATUS_DRAFT && $nextStatus === Article::STATUS_PUBLISHED;
        if (! $author->eligibleForPublication && ($isPublishingDraft || $authorChanged)) {
            throw new ArticleDomainException(
                'Autores inativos não são elegíveis para publicação. Escolha um autor ativo.',
                ['author_id' => ['O autor selecionado não está ativo para publicação.']],
            );
        }
    }

    /**
     * @param  array<int, Article>  $articles
     * @return array<string, PublicAuthorData>
     */
    private function hydrateAuthorsForCollection(array $articles): array
    {
        $authorIds = [];
        foreach ($articles as $article) {
            if ($article->author_id !== null) {
                $authorIds[] = $article->author_id;
            }
        }

        if ($authorIds === []) {
            return [];
        }

        $uniqueIds = array_values(array_unique($authorIds));
        $hydrated = [];
        foreach (array_chunk($uniqueIds, 100) as $chunk) {
            $hydrated += $this->authorGateway->batchGetPublicAuthors($chunk);
        }

        return $hydrated;
    }
}
