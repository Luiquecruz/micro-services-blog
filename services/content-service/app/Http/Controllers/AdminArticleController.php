<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreArticleRequest;
use App\Http\Requests\UpdateArticleRequest;
use App\Http\Resources\ArticleResource;
use App\Models\Article;
use App\Services\ArticleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminArticleController extends Controller
{
    public function __construct(
        private readonly ArticleService $articleService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'query' => ['sometimes', 'nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'nullable', Rule::in([Article::STATUS_DRAFT, Article::STATUS_PUBLISHED])],
            'author_id' => ['sometimes', 'nullable', 'uuid'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'page_size' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $page = (int) ($validated['page'] ?? 1);
        $pageSize = (int) ($validated['page_size'] ?? 20);

        $result = $this->articleService->listAdmin(
            $validated['status'] ?? null,
            $validated['query'] ?? null,
            $validated['author_id'] ?? null,
            $page,
            $pageSize,
        );

        $paginator = $result['paginator'];
        $authors = $result['authors'];

        $items = array_map(
            static fn (Article $article): array => (new ArticleResource(
                $article,
                $article->author_id !== null ? ($authors[$article->author_id] ?? null) : null,
            ))->resolve($request),
            $paginator->items(),
        );

        return response()->json([
            'items' => $items,
            'page' => $paginator->currentPage(),
            'page_size' => $paginator->perPage(),
            'total' => $paginator->total(),
        ]);
    }

    public function store(StoreArticleRequest $request): JsonResponse
    {
        $created = $this->articleService->create($request->validated());

        return response()->json(
            (new ArticleResource($created['article'], $created['author']))->resolve($request),
            201,
        );
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $found = $this->articleService->findAdminById($id);
        if ($found === null) {
            abort(404, 'Artigo não encontrado.');
        }

        return response()->json(
            (new ArticleResource($found['article'], $found['author']))->resolve($request),
        );
    }

    public function update(UpdateArticleRequest $request, string $id): JsonResponse
    {
        $article = Article::query()->find($id);
        if ($article === null) {
            abort(404, 'Artigo não encontrado.');
        }

        $updated = $this->articleService->update($article, $request->validated());

        return response()->json(
            (new ArticleResource($updated['article'], $updated['author']))->resolve($request),
        );
    }

    public function publish(Request $request, string $id): JsonResponse
    {
        $article = Article::query()->find($id);
        if ($article === null) {
            abort(404, 'Artigo não encontrado.');
        }

        $published = $this->articleService->publish($article);

        return response()->json(
            (new ArticleResource($published['article'], $published['author']))->resolve($request),
        );
    }

    public function authorCounts(Request $request): JsonResponse
    {
        $rawIds = $request->query('author_ids', '');
        $authorIds = is_string($rawIds)
            ? array_values(array_filter(array_map('trim', explode(',', $rawIds))))
            : (is_array($rawIds) ? array_values(array_filter($rawIds)) : []);

        $request->merge(['parsed_author_ids' => $authorIds]);
        $validated = $request->validate([
            'parsed_author_ids' => ['array', 'max:100'],
            'parsed_author_ids.*' => ['uuid'],
        ]);

        return response()->json([
            'counts' => $this->articleService->countByAuthorIds($validated['parsed_author_ids']),
        ]);
    }
}
