<?php

namespace App\Http\Requests;

use App\Models\Article;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreArticleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'min:3', 'max:200'],
            'slug' => ['sometimes', 'nullable', 'string', 'max:200'],
            'excerpt' => ['required', 'string', 'min:3', 'max:1000'],
            'content' => ['required', 'string', 'min:3'],
            'category' => ['sometimes', 'nullable', 'string', 'max:80'],
            'author_id' => ['sometimes', 'nullable', 'uuid'],
            'status' => ['sometimes', 'string', Rule::in([Article::STATUS_DRAFT, Article::STATUS_PUBLISHED])],
        ];
    }
}
