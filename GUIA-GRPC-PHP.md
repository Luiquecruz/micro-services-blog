# Guia: conectando o `content-service` (PHP) ao `author-service` por gRPC

Este guia registra, passo a passo, como o cliente gRPC do `content-service` foi construído. A ideia é que dê para refazer cada passo sozinho e entender o motivo de cada decisão. Todo comando e toda saída abaixo vêm de uma execução real feita em 2026-12-17, salvo onde o texto disser o contrário.

## 1. O problema

O `content-service` guarda os artigos, mas **não guarda autores**. Em cada artigo ele só tem um `author_id`. Quem sabe o nome, o slug, a bio e se o autor está ativo é o `author-service`, com banco próprio. Duas regras do spec dependem dessa informação:

- **Publicar** só é permitido se o autor existe e está ativo.
- **Mostrar** um artigo ou uma listagem exige nome, slug e avatar do autor, inclusive de autor inativo (a autoria de artigos já publicados é preservada).

Antes deste trabalho, o `content-service` respondia isso com um *stub*, uma classe com quatro autores fixos no código. O servidor gRPC do `author-service` já estava pronto e testado, mas o lado PHP era uma classe que lançava exceção. Este guia fecha essa lacuna.

```mermaid
flowchart LR
    BFF["Next.js (BFF)"]
    AUTH["auth-service<br/>FastAPI"]
    AUTHOR["author-service<br/>Node + Fastify"]
    CONTENT["content-service<br/>Laravel"]
    BFF -- "login" --> AUTH
    BFF -- "HTTP + JWT" --> AUTHOR
    BFF -- "HTTP + JWT" --> CONTENT
    CONTENT -- "gRPC + token de servico" --> AUTHOR
```

Repare que o `author-service` nunca chama o `content-service`. A seta vai só num sentido, o que evita dependência circular.

## 2. Conceitos que você precisa antes de mexer no código

| Conceito | O que é | Onde aparece neste trabalho |
|---|---|---|
| **`.proto`** | Arquivo que descreve as mensagens e as chamadas (RPCs). É o contrato entre os dois serviços | `proto/author/v1/author.proto` |
| **Stub** | Código gerado a partir do `.proto`: classes das mensagens e uma classe cliente com um método por RPC | `services/content-service/generated/` |
| **Canal** | A conexão HTTP/2 com o servidor. É criada uma vez e reaproveitada | `AuthorServiceClient`, criado de forma preguiçosa |
| **Metadata** | Cabeçalhos da chamada. Aqui carrega o token de serviço | `authorization: Bearer <token>` |
| **Deadline** | Prazo máximo da chamada. No PHP o `timeout` é dado em **microssegundos** | `1500 ms` vira `1_500_000` |
| **Status** | Resultado da chamada. Não é um status HTTP: é um código gRPC (`OK`, `NOT_FOUND`, `UNAVAILABLE`...) | `$status->code` |

A diferença que mais surpreende quem vem de REST: a chamada gRPC **não lança exceção** quando falha. Ela devolve um par `[resposta, status]`, e é o seu código que decide o que fazer com cada status.

## 3. A sequência de uma chamada

```mermaid
sequenceDiagram
    participant S as ArticleService
    participant G as GrpcAuthorServiceGateway
    participant C as AuthorServiceClient
    participant A as author-service

    S->>G: getAuthorForPublication(authorId)
    G->>C: GetAuthorForPublication(request, metadata, options)
    C->>A: HTTP/2 + authorization Bearer token + deadline
    A-->>C: resposta ou status de erro
    C-->>G: wait() devolve resposta e status
    alt status OK
        G-->>S: AuthorPublicationEligibility
    else status NOT_FOUND
        G-->>S: null
    else qualquer outro status
        G-->>S: AuthorServiceUnavailableException
    end
```

O `ArticleService` não sabe que existe gRPC. Ele depende da interface `AuthorServiceGateway`, e o `AppServiceProvider` escolhe a implementação (`stub` ou `grpc`) pela variável `AUTHOR_SERVICE_DRIVER`. Foi isso que permitiu implementar o cliente sem tocar na regra de publicação.

## 4. Passo a passo

### Passo 0: ambiente PHP com a extensão `grpc`

**Por quê.** A máquina de desenvolvimento não tem PHP. O cliente gRPC do PHP precisa da extensão `grpc`, escrita em C, que é compilada na instalação. Por isso criei uma imagem Docker de desenvolvimento.

**Arquivo:** `services/content-service/Dockerfile.dev`

```sh
docker build -t blog-php-grpc:dev -f services/content-service/Dockerfile.dev services/content-service
```

A compilação da extensão leva alguns minutos. Conferência do resultado:

```text
PHP 8.4.29 (cli)
grpc module version => 1.86.1
protoc: libprotoc 3.21.12
/usr/bin/grpc_php_plugin
```

**Achado importante.** Eu comecei com PHP 8.3, porque o `composer.json` declara `"php": "^8.3"`. O `composer install` falhou: o `composer.lock` fixa `symfony/*` v8.2.2, que exige PHP **8.4.1 ou superior**. Ou seja, o projeto, como está travado, só instala em PHP 8.4+. O `composer.json` mente sobre o mínimo. Eu usei 8.4 e **não alterei** o `composer.json`; decidir se o mínimo vira `^8.4` é com você.

Para os comandos seguintes, uma função de atalho (zsh ou bash):

```sh
dphp() { docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer \
  -v "$PWD":/repo -w /repo/services/content-service blog-php-grpc:dev "$@"; }
```

Rode-a a partir da raiz do repositório.

### Passo 1: gerar os stubs a partir do `.proto`

**Por quê.** Você não escreve à mão as classes das mensagens nem o cliente. O `protoc` lê o contrato e as gera. Assim, qualquer mudança no `.proto` vira código por regeneração, e o PHP não pode divergir do servidor.

**Arquivo:** `services/content-service/bin/generate-grpc.sh`

```sh
dphp ./bin/generate-grpc.sh
```

Saída: 9 arquivos em `services/content-service/generated/`, entre eles `Author/V1/AuthorServiceClient.php`, que tem um método por RPC (`GetAuthorForPublication`, `GetPublicAuthor`, `BatchGetPublicAuthors`).

**Decisão: os stubs ficam commitados.** Vantagem: quem clona o repositório não precisa de `protoc` nem do plugin para rodar o serviço. Custo: o diff do commit traz código gerado, e é preciso lembrar de regenerar quando o `.proto` mudar. Alternativa descartada por ora: gerar no build da imagem.

### Passo 2: dependências e autoload

**Por quê.** As classes geradas usam `google/protobuf`, e o cliente herda de uma classe do pacote `grpc/grpc`. O Composer precisa também saber onde achar os namespaces gerados (`Author\V1` e `GPBMetadata`).

**Arquivo:** `services/content-service/composer.json`

```sh
dphp composer require grpc/grpc google/protobuf --no-interaction --no-scripts
```

Resultado: `grpc/grpc` 1.86.1 e `google/protobuf` 5.37.0. O `composer.lock` ganhou **só esses dois pacotes**, sem atualização de nenhum outro. No `composer.json`, o autoload ganhou:

```json
"Author\\V1\\": "generated/Author/V1/",
"GPBMetadata\\": "generated/GPBMetadata/"
```

Este é o equivalente PHP do mapeamento de pastas que conversamos antes (PSR-4).

### Passo 3: configuração do token de serviço

**Por quê.** O servidor do `author-service` exige `authorization: Bearer <token>` quando `GRPC_AUTH_TOKEN` está definido, e o exige sempre fora de `local` e `development`. O `content-service` não tinha onde guardar esse token.

**Arquivos:** `config/content.php` e `.env.example`

```text
AUTHOR_SERVICE_GRPC_TOKEN=     # precisa ser igual ao GRPC_AUTH_TOKEN do author-service
```

Vazio significa "não enviar token", o que só funciona contra um servidor em `local` ou `development`.

### Passo 4: a exceção de domínio

**Arquivo:** `app/Exceptions/AuthorServiceUnavailableException.php`

**Por quê.** Quando o `author-service` cai, demora demais ou rejeita o token, o `content-service` não deve vazar um erro técnico de gRPC. Ele lança uma exceção própria, e o `bootstrap/app.php` a converte numa resposta `503` em `application/problem+json`, o mesmo formato dos outros erros do serviço.

### Passo 5: o gateway

**Arquivo:** `app/Gateways/GrpcAuthorServiceGateway.php`. O desenho tem quatro pontos.

**5.1. Um único método `call` concentra o protocolo.** Cada RPC passa por ele, então token, prazo, log e tradução de status ficam num só lugar:

```mermaid
flowchart TD
    A["call(metodo, rpc)"] --> B["monta metadata com o token"]
    B --> C["monta options com o timeout em microssegundos"]
    C --> D["rpc(...)->wait()"]
    D --> E{"status.code"}
    E -- "OK" --> F["devolve a resposta"]
    E -- "NOT_FOUND" --> G["devolve null"]
    E -- "outro codigo" --> H["registra warning e lanca AuthorServiceUnavailableException"]
```

**5.2. Tradução de status.** `NOT_FOUND` significa "esse autor não existe", que é uma resposta de negócio, então vira `null` (o `ArticleService` já trata `null` como "autor não encontrado"). Qualquer outro código significa que não sabemos a resposta, então vira exceção.

**5.3. `''` vira `null`.** No formato gRPC não existe `null`: o `author-service` manda string vazia quando a bio ou o avatar não existem. O PHP converte de volta, porque o `PublicAuthorData` espera `?string`.

**5.4. O cliente é criado só quando preciso.** O construtor aceita um `AuthorServiceClient` opcional. Em produção ele nasce na primeira chamada; nos testes entra um cliente falso, sem rede.

Exemplo do núcleo, sem os detalhes:

```php
$metadata = ['authorization' => ['Bearer '.$token]];   // cada valor de metadata é uma lista
$options  = ['timeout' => $timeoutMs * 1000];          // microssegundos

[$response, $status] = $rpc($client, $metadata, $options)->wait();
```

**Decisão sobre credenciais.** O canal é criado com `ChannelCredentials::createInsecure()`, ou seja, **sem TLS**. Isso é aceitável numa rede interna de desenvolvimento e **não** é aceitável entre redes. Ver "Limitações".

### Passo 6: ligar o gateway ao container

**Arquivo:** `app/Providers/AppServiceProvider.php`

O gateway agora recebe um `LoggerInterface`, resolvido pelo container. A escolha do driver continua igual: `AUTHOR_SERVICE_DRIVER=grpc` ativa o cliente real, e `stub` mantém o comportamento antigo.

### Passo 7: testes

**Arquivos:** `tests/Unit/GrpcAuthorServiceGatewayTest.php` (9 testes) e `tests/Feature/AuthorServiceUnavailableApiTest.php` (1 teste).

Os testes unitários usam um cliente falso (uma subclasse anônima do cliente gerado) que devolve o par `[resposta, status]` que você pedir. Eles cobrem: mapeamento da resposta, `''` virando `null`, `NOT_FOUND` virando `null`, lote indexado por id, lote vazio sem chamada, lote acima de 100 recusado antes da chamada, serviço indisponível virando exceção, token e timeout enviados, e ausência do cabeçalho quando não há token. O teste de feature prova que a exceção chega ao cliente HTTP como `503 problem+json`.

```sh
dphp ./vendor/bin/phpunit
```

```text
OK (21 tests, 105 assertions)
```

Eram 11 testes antes; os 10 novos são deste trabalho. Para confirmar que um teste de fato protege algo, eu quebrei o mapeamento de `''` para `null` de propósito: o teste `turns empty strings into null` falhou, e eu desfiz a quebra.

### Passo 8: prova contra o servidor real

Testes com cliente falso provam a lógica, mas não provam que o PHP fala com o servidor Node. Por isso subi o `author-service` de verdade (HTTP 8021, gRPC `127.0.0.1:50061`, `GRPC_AUTH_TOKEN` definido, banco semeado) e chamei o gateway real por `php artisan tinker`.

Com o token correto:

```text
driver: "App\Gateways\GrpcAuthorServiceGateway"
ana eligible: true
diego eligible: false
bruno bio/avatar: {"author_id":"1111...1102","name":"Bruno Costa","slug":"bruno-costa","bio":null,"avatar_url":null,"is_active":true}
missing author: null
batch ids: ["1111...1104","1111...1101"]
malformed id: "AuthorServiceUnavailableException"
```

Leia assim: Ana (ativa) é elegível e Diego (inativo) não; Bruno, sem bio nem avatar, volta com `null`; um autor inexistente volta `null`; o lote pediu 3 ids e recebeu 2, omitindo o inexistente, como o spec manda; e um id malformado, que o servidor recusa com `INVALID_ARGUMENT`, vira a exceção de indisponibilidade (ver Limitações).

Com token errado e com o servidor parado, a chamada lança `AuthorServiceUnavailableException`, e o log recebe uma linha por falha, sem o token:

```text
local.WARNING: author-service gRPC call failed {"method":"GetAuthorForPublication","address":"127.0.0.1:50061","grpc_code":16,"details":"Missing or invalid service token.","timeout_ms":1500}
local.WARNING: author-service gRPC call failed {"method":"GetPublicAuthor","address":"127.0.0.1:50061","grpc_code":14,"details":"failed to connect to all addresses; ..."}
```

`16` é `UNAUTHENTICATED` e `14` é `UNAVAILABLE`. Com o servidor parado, a falha de conexão voltou em cerca de 132 ms, contando o boot do Laravel.

## 5. Decisões e o que elas custam

| Decisão | Motivo | Custo |
|---|---|---|
| Falha do `author-service` vira `503`, em todas as rotas | Não dá para publicar sem confirmar a elegibilidade do autor, e a regra mais simples é a mesma em todo lugar | A leitura pública de artigos também cai quando o `author-service` cai. Degradar para "artigo sem autor" seria mais resiliente, mas muda o que o leitor vê; é decisão de produto |
| `NOT_FOUND` vira `null` | O `ArticleService` já trata `null` como autor inexistente | Nenhum |
| Qualquer outro status vira exceção | Não sabemos a resposta, então não inventamos uma | `INVALID_ARGUMENT` também vira `503`, o que é enganoso (ver abaixo) |
| Stubs commitados | O serviço sobe sem `protoc` | Diff com código gerado; regenerar à mão |
| Canal sem TLS | Simples na rede interna de desenvolvimento | Inseguro fora dela |
| Cliente criado na primeira chamada | Subir o serviço não exige o `author-service` no ar | A primeira chamada paga o custo de conectar |

## 6. Limitações e o que **não** foi verificado

- **Sem TLS.** O token de serviço trafega em texto claro. Antes de qualquer ambiente fora do desenvolvimento, é preciso `ChannelCredentials::createSsl()` ou mTLS.
- **Sem retry.** Uma falha transitória de rede vira `503` na hora. Um retry com limite ajudaria nas leituras, mas **não** deve ser aplicado às chamadas de publicação sem pensar em idempotência.
- **`INVALID_ARGUMENT` vira `503`.** Um `author_id` malformado deveria virar `422` ou `null`, não "serviço indisponível". Não verifiquei se a validação das rotas já barra ids que não são UUID antes de chegar ao gateway.
- **Não rodei o fluxo de publicação de ponta a ponta por HTTP contra o `author-service` real.** O gateway foi provado contra o servidor real, e o `503` foi provado em HTTP com um gateway falso, mas as duas provas não foram combinadas.
- **Os testes usam SQLite em memória**, como o `phpunit.xml` já configurava. O `content-service` não foi rodado aqui contra PostgreSQL.
- **Não há CI**, então nada disso roda automaticamente.
- **`composer.json` diz PHP `^8.3`, mas o `composer.lock` exige 8.4.1 ou superior.** Dá para instalar só em 8.4+.
- **O servidor do `author-service` e o cliente PHP foram testados na mesma máquina**, sem latência de rede real.

## 7. Como refazer tudo do zero

```sh
# 1. imagem de desenvolvimento
docker build -t blog-php-grpc:dev -f services/content-service/Dockerfile.dev services/content-service

# 2. stubs e dependências (a partir da raiz)
dphp() { docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer \
  -v "$PWD":/repo -w /repo/services/content-service blog-php-grpc:dev "$@"; }
dphp ./bin/generate-grpc.sh
dphp composer install --no-interaction

# 3. testes
dphp ./vendor/bin/phpunit
dphp ./vendor/bin/pint --test
```

Para usar o cliente real, no `.env` do `content-service`:

```text
AUTHOR_SERVICE_DRIVER=grpc
AUTHOR_SERVICE_GRPC_ADDR=127.0.0.1:50051
AUTHOR_SERVICE_GRPC_TOKEN=<o mesmo valor de GRPC_AUTH_TOKEN do author-service>
```

O `pint.json` exclui `generated/` de propósito: o código gerado não segue o estilo do projeto e é sobrescrito a cada regeneração.

## 8. Exercícios para fixar

1. Quebre o mapeamento de `NOT_FOUND` (faça o gateway lançar a exceção em vez de devolver `null`) e rode os testes. Qual deles falha? O que o `ArticleService` faria com essa exceção ao tentar publicar com um autor inexistente?
2. Mude `AUTHOR_SERVICE_TIMEOUT_MS` para `200` e aponte o endereço para uma porta sem servidor. Quanto tempo a chamada leva para falhar? O gateway usa `max(200, ...)`; por que existe esse piso?
3. Adicione um campo `string pronouns = 7;` em `PublicAuthor`, no `.proto`. Regenere os stubs. O que muda no PHP? O que acontece com o servidor Node que ainda não conhece o campo?
4. Implemente o retry só para `getPublicAuthor`, com no máximo 2 tentativas. Por que o mesmo retry seria perigoso numa chamada que **altera** dados?
5. Troque `createInsecure()` por TLS. O que o servidor Node precisa mudar para aceitar?

## 9. Próximos passos

- Decidir se a leitura pública degrada em vez de devolver `503`.
- Tratar `INVALID_ARGUMENT` separadamente.
- Habilitar TLS ou mTLS.
- Rodar a publicação de artigo de ponta a ponta com os dois serviços reais, por HTTP.
- Colocar essa suíte numa CI.
