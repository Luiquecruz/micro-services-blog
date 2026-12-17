<?php

namespace App\Gateways;

use App\Contracts\AuthorServiceGateway;
use App\Data\AuthorPublicationEligibility;
use App\Data\PublicAuthorData;
use InvalidArgumentException;

/**
 * Implementação determinística local alinhada às fixtures da especificação
 * enquanto o author-service gRPC não é iniciado.
 */
class StubAuthorServiceGateway implements AuthorServiceGateway
{
    private const MAX_BATCH_IDS = 100;

    /**
     * @var array<string, array{name: string, slug: string, bio: ?string, avatar_url: ?string, is_active: bool}>
     */
    private const AUTHORS = [
        '11111111-1111-4111-8111-111111111101' => [
            'name' => 'Ana Silva',
            'slug' => 'ana-silva',
            'bio' => 'Arquiteta de sistemas distribuídos. Escreve sobre fronteiras de domínio, contratos gRPC e consistência eventual em equipes de produto.',
            'avatar_url' => 'https://cdn.example.com/authors/ana-silva.jpg',
            'is_active' => true,
        ],
        '11111111-1111-4111-8111-111111111102' => [
            'name' => 'Bruno Costa',
            'slug' => 'bruno-costa',
            'bio' => null,
            'avatar_url' => null,
            'is_active' => true,
        ],
        '11111111-1111-4111-8111-111111111103' => [
            'name' => 'Carla Mendes',
            'slug' => 'carla-mendes',
            'bio' => 'Engenheira de confiabilidade focada em observabilidade, budgets de latência e estratégias de degradação graciosa.',
            'avatar_url' => 'https://cdn.example.com/authors/carla-mendes.jpg',
            'is_active' => true,
        ],
        '11111111-1111-4111-8111-111111111104' => [
            'name' => 'Diego Ferreira',
            'slug' => 'diego-ferreira',
            'bio' => 'Colaborador convidado de infraestrutura e mensageria assíncrona durante a temporada de 2026.',
            'avatar_url' => 'https://cdn.example.com/authors/diego-ferreira.jpg',
            'is_active' => false,
        ],
    ];

    public function getAuthorForPublication(string $authorId): ?AuthorPublicationEligibility
    {
        $record = self::AUTHORS[$authorId] ?? null;
        if ($record === null) {
            return null;
        }

        return new AuthorPublicationEligibility(
            authorId: $authorId,
            name: $record['name'],
            slug: $record['slug'],
            eligibleForPublication: $record['is_active'],
        );
    }

    public function getPublicAuthor(string $authorId): ?PublicAuthorData
    {
        $record = self::AUTHORS[$authorId] ?? null;
        if ($record === null) {
            return null;
        }

        return new PublicAuthorData(
            authorId: $authorId,
            name: $record['name'],
            slug: $record['slug'],
            bio: $record['bio'],
            avatarUrl: $record['avatar_url'],
            isActive: $record['is_active'],
        );
    }

    public function batchGetPublicAuthors(array $authorIds): array
    {
        $uniqueIds = array_values(array_unique(array_filter($authorIds)));
        if (count($uniqueIds) > self::MAX_BATCH_IDS) {
            throw new InvalidArgumentException('Limite máximo de 100 author_ids por chamada em lote excedido.');
        }

        $result = [];
        foreach ($uniqueIds as $authorId) {
            $author = $this->getPublicAuthor($authorId);
            if ($author !== null) {
                $result[$authorId] = $author;
            }
        }

        return $result;
    }
}
