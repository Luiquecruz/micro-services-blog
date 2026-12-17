<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateBackofficeJwt
{
    public function handle(Request $request, Closure $next): Response
    {
        $publicKeyPem = $this->resolvePublicKey();

        $authorization = $request->header('Authorization', '');
        if (! str_starts_with($authorization, 'Bearer ')) {
            return $this->problem(401, 'Não autenticado', 'Token Bearer ausente ou malformado.');
        }

        $token = trim(substr($authorization, 7));
        $segments = explode('.', $token);
        if (count($segments) !== 3) {
            return $this->problem(401, 'Não autenticado', 'Token JWT inválido.');
        }

        [$encodedHeader, $encodedPayload, $encodedSignature] = $segments;

        $header = $this->decodeBase64UrlJson($encodedHeader);
        $payload = $this->decodeBase64UrlJson($encodedPayload);
        $signature = $this->base64UrlDecode($encodedSignature);

        if ($header === null || $payload === null || $signature === null) {
            return $this->problem(401, 'Não autenticado', 'Token JWT malformado.');
        }

        if (($header['alg'] ?? null) !== 'RS256') {
            return $this->problem(401, 'Não autenticado', 'Algoritmo JWT não suportado.');
        }

        $verified = openssl_verify(
            "{$encodedHeader}.{$encodedPayload}",
            $signature,
            $publicKeyPem,
            OPENSSL_ALGO_SHA256,
        );

        if ($verified !== 1) {
            return $this->problem(401, 'Não autenticado', 'Assinatura do token JWT inválida.');
        }

        $now = time();
        $exp = $payload['exp'] ?? null;
        if (! is_int($exp) && ! is_float($exp)) {
            return $this->problem(401, 'Não autenticado', 'Token JWT sem expiração válida.');
        }
        if ((int) $exp <= $now) {
            return $this->problem(401, 'Não autenticado', 'Token JWT expirado.');
        }

        $expectedIssuer = config('content.auth.jwt_issuer');
        if (is_string($expectedIssuer) && $expectedIssuer !== '' && ($payload['iss'] ?? null) !== $expectedIssuer) {
            return $this->problem(401, 'Não autenticado', 'Emissor do token JWT inválido.');
        }

        $expectedAudience = config('content.auth.jwt_audience');
        if (is_string($expectedAudience) && $expectedAudience !== '') {
            $aud = $payload['aud'] ?? null;
            $matchesAudience = is_string($aud)
                ? $aud === $expectedAudience
                : (is_array($aud) && in_array($expectedAudience, $aud, true));
            if (! $matchesAudience) {
                return $this->problem(401, 'Não autenticado', 'Audiência do token JWT inválida.');
            }
        }

        if (! $this->hasBackofficeAuthorization($payload)) {
            return $this->problem(403, 'Acesso negado', 'Usuário sem permissão para acessar o backoffice.');
        }

        $request->attributes->set('jwt_claims', $payload);

        return $next($request);
    }

    private function resolvePublicKey(): string
    {
        $raw = config('content.auth.jwt_public_key');
        if (! is_string($raw) || trim($raw) === '' || trim($raw) === 'CHANGE_ME') {
            throw new RuntimeException(
                'Variável de ambiente AUTH_JWT_PUBLIC_KEY obrigatória para validação JWT no backoffice.',
            );
        }

        return str_replace('\n', "\n", trim($raw));
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function hasBackofficeAuthorization(array $payload): bool
    {
        $roles = $payload['roles'] ?? [];
        if (is_array($roles)) {
            foreach ($roles as $role) {
                if (in_array($role, ['admin', 'editor'], true)) {
                    return true;
                }
            }
        }

        $scope = $payload['scope'] ?? '';
        if (is_string($scope)) {
            $scopes = preg_split('/\s+/', trim($scope)) ?: [];
            if (in_array('backoffice', $scopes, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function decodeBase64UrlJson(string $segment): ?array
    {
        $decoded = $this->base64UrlDecode($segment);
        if ($decoded === null) {
            return null;
        }

        $json = json_decode($decoded, true);

        return is_array($json) ? $json : null;
    }

    private function base64UrlDecode(string $segment): ?string
    {
        $padded = strtr($segment, '-_', '+/');
        $remainder = strlen($padded) % 4;
        if ($remainder > 0) {
            $padded .= str_repeat('=', 4 - $remainder);
        }

        $decoded = base64_decode($padded, true);

        return $decoded === false ? null : $decoded;
    }

    private function problem(int $status, string $title, string $detail): JsonResponse
    {
        return response()->json([
            'type' => "https://httpstatuses.com/{$status}",
            'title' => $title,
            'status' => $status,
            'detail' => $detail,
        ], $status, [
            'Content-Type' => 'application/problem+json',
        ]);
    }
}
