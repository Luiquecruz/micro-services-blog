<?php

namespace App\Data;

readonly class AuthorPublicationEligibility
{
    public function __construct(
        public string $authorId,
        public string $name,
        public string $slug,
        public bool $eligibleForPublication,
    ) {}
}
