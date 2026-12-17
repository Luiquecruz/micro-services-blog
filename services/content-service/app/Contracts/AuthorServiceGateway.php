<?php

namespace App\Contracts;

use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;

/**
 * Contrato de comunicação com o author-service (author.v1.AuthorService).
 */
interface AuthorServiceGateway
{
    public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility;

    public function getPublicAuthor(string $authorId): ?PublicAuthorData;

    /**
     * @param  list<string>  $authorIds
     * @return array<string, PublicAuthorData>
     */
    public function batchGetPublicAuthors(array $authorIds): array;
}
