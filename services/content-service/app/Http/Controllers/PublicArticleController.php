<?php

namespace App\Http\Controllers;

use App\Http\Resources\ArticleResource;
use App\Models\Article;
use App\Services\ArticleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicArticleController extends Controller
{
    public function __construct(
        private readonly ArticleService $articleService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'author_id' => ['sometimes', 'nullable', 'uuid'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'page_size' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $page = (int) ($validated['page'] ?? 1);
        $pageSize = (int) ($validated['page_size'] ?? 20);

        $result = $this->articleService->listPublished(
            $validated['category'] ?? null,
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

    public function show(Request $request, string $slug): JsonResponse
    {
        $found = $this->articleService->findPublishedBySlug($slug);
        if ($found === null) {
            abort(404, 'Artigo publicado não encontrado.');
        }

        return response()->json(
            (new ArticleResource($found['article'], $found['author']))->resolve($request),
        );
    }
}
