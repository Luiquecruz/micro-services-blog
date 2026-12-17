<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use OpenSSLAsymmetricKey;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        if (! config('app.key')) {
            config(['app.key' => 'base64:'.base64_encode(random_bytes(32))]);
        }
    }

    /**
     * @return array{privateKey: OpenSSLAsymmetricKey, publicKeyPem: string}
     */
    protected function createEphemeralRsaKeyPair(): array
    {
        $resource = openssl_pkey_new([
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
        ]);
        $this->assertNotFalse($resource, 'Falha ao gerar par RSA efêmero para teste.');

        $details = openssl_pkey_get_details($resource);
        $this->assertIsArray($details);

        return [
            'privateKey' => $resource,
            'publicKeyPem' => $details['key'],
        ];
    }

    /**
     * @param  array<string, mixed>  $claims
     */
    protected function signTestJwt(array $claims, OpenSSLAsymmetricKey $privateKey): string
    {
        $encode = static fn (array $data): string => rtrim(
            strtr(base64_encode((string) json_encode($data, JSON_THROW_ON_ERROR)), '+/', '-_'),
            '=',
        );

        $header = $encode(['alg' => 'RS256', 'typ' => 'JWT']);
        $payload = $encode($claims);
        $signingInput = "{$header}.{$payload}";

        $signature = '';
        openssl_sign($signingInput, $signature, $privateKey, OPENSSL_ALGO_SHA256);

        $encodedSig = rtrim(strtr(base64_encode($signature), '+/', '-_'), '=');

        return "{$signingInput}.{$encodedSig}";
    }
}
