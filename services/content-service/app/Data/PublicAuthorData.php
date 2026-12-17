<?php

namespace App\Data;

readonly class PublicAuthorData
{
    public function __construct(
        public string $authorId,
        public string $name,
        public string $slug,
        public ?string $bio,
        public ?string $avatarUrl,
        public bool $isActive,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function toArray(): array
    {
        return [
            'author_id' => $this->authorId,
            'name' => $this->name,
            'slug' => $this->slug,
            'bio' => $this->bio,
            'avatar_url' => $this->avatarUrl,
            'is_active' => $this->isActive,
        ];
    }
}
