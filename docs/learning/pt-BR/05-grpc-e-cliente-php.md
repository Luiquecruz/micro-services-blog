# Aula 5: gRPC e o cliente PHP

**Objetivo de aprendizagem.** Ao final, você entende o que é um contrato gRPC, como o servidor Node e o cliente PHP se encaixam, como uma falha de rede é traduzida para o resto do sistema, e quais limites essa implementação ainda tem.

[Índice do curso](../README.md) · Anterior: [Aula 4](04-author-service.md) · Próxima: [Aula 6, web e BFF](06-web-bff.md)

Passo a passo completo do lado PHP, com comandos e saídas reais: [`GUIA-GRPC-PHP.md`](../../../GUIA-GRPC-PHP.md). Esta aula é o resumo conceitual.

---

## 1. Por que o `content-service` precisa falar com o `author-service`

Duas regras do spec dependem de dados que o `content-service` **não tem**:

1. **Publicar** exige um autor elegível (Aula 1, RF4).
2. **Exibir** um artigo ou uma listagem exige nome, slug e avatar do autor, inclusive de autor inativo (RF5).

Como o `content-service` guarda só o `author_id` (Aula 2), ele precisa perguntar. O spec definiu **gRPC** para essa conversa interna.

> **Sobre o "porquê gRPC".** O spec define o protocolo, mas não discute alternativas. As vantagens costumeiras de gRPC (contrato tipado e gerado, chamadas binárias sobre HTTP/2, prazo por chamada) são conhecimento geral e encaixam no problema. Isso não é uma comparação medida entre gRPC e HTTP/JSON neste projeto.

## 2. O contrato: o arquivo `.proto`

[`proto/author/v1/author.proto`](../../../proto/author/v1/author.proto) tem três chamadas:

| Chamada | Para que serve | Quem usa |
|---|---|---|
| `GetAuthorForPublication` | "este autor pode assinar uma publicação?" | regras de criar, editar e publicar artigo |
| `GetPublicAuthor` | dados públicos de um autor, **mesmo inativo** (`is_active=false`) | exibir um artigo |
| `BatchGetPublicAuthors` | dados públicos de até 100 autores de uma vez | listagem de artigos, sem N+1 |

As regras de comportamento ficam no spec, e não no `.proto`: `NOT_FOUND` quando o autor não existe, `INVALID_ARGUMENT` para id vazio ou fora do formato ou lote acima de 100, e o lote **omite** os ids inexistentes sem falhar o conjunto.

O `.proto` é a única fonte da verdade. Dele se geram as classes do servidor Node (carregadas em tempo de execução) e os *stubs* PHP (gerados e commitados em `services/content-service/generated/`). Se o contrato mudar, regenera-se, e os dois lados não podem divergir sem que o código acuse.

## 3. O lado servidor (Node)

Em [`src/grpc/server.ts`](../../../services/author-service/src/grpc/server.ts):

- Toda chamada passa por uma função que **confere o token de serviço** no metadata `authorization: Bearer <token>`. Os dois lados da comparação passam por SHA-256 antes de `timingSafeEqual`, para comparar buffers do mesmo tamanho e em tempo constante.
- O token é obrigatório fora de `local` e `development`.
- Erros viram códigos gRPC (`NOT_FOUND`, `INVALID_ARGUMENT`). Qualquer erro inesperado vira `INTERNAL`, **sem expor o detalhe** ao chamador.
- O formato de rede do gRPC **não tem `null`**: uma bio ausente viaja como string vazia. Essa é uma propriedade do protocolo, com consequência no cliente (seção 4).

## 4. O lado cliente (PHP)

O `GrpcAuthorServiceGateway` implementa a interface `AuthorServiceGateway`. O `ArticleService` depende da interface e **não sabe que existe gRPC**; o driver (`stub` ou `grpc`) é escolhido por configuração. Foi isso que permitiu implementar o cliente sem tocar nas regras de publicação.

Toda chamada passa por um único método que monta o token e o prazo e traduz o resultado:

```mermaid
flowchart TD
    A["call"] --> B["metadata com o token de servico"]
    B --> C["prazo = AUTHOR_SERVICE_TIMEOUT_MS em microssegundos"]
    C --> D["chamada e wait"]
    D --> E{"status"}
    E -- "OK" --> F["devolve os dados"]
    E -- "NOT_FOUND" --> G["devolve null"]
    E -- "qualquer outro" --> H["log de warning e AuthorServiceUnavailableException"]
    H --> I["HTTP 503 problem+json"]
```

| Resposta do servidor | O gateway devolve | O cliente HTTP vê |
|---|---|---|
| `OK` | os dados convertidos em objetos do domínio | resposta normal |
| `NOT_FOUND` | `null` | `422` "autor não encontrado" (na publicação) |
| `UNAVAILABLE`, `UNAUTHENTICATED`, `DEADLINE_EXCEEDED`, `INVALID_ARGUMENT`... | exceção de indisponibilidade | `503` |

Duas escolhas de projeto:

- **`NOT_FOUND` vira `null`** porque "esse autor não existe" é uma resposta de negócio. Qualquer outro status significa que **não sabemos** a resposta, e inventar uma seria pior que falhar.
- **A string vazia vira `null`** na volta (bio e avatar), porque o objeto do domínio espera `?string`.

## 5. Como foi provado

- 9 testes unitários do gateway com um cliente falso (sem rede): mapeamento, `''` para `null`, `NOT_FOUND`, lote indexado por id, lote vazio sem chamada, lote acima de 100 recusado antes da chamada, falha virando exceção, token e prazo enviados, ausência do cabeçalho quando não há token.
- 1 teste de feature provando o `503` em `problem+json`.
- A suíte do `content-service` passa com 21 testes.
- O gateway foi chamado **contra o `author-service` real**: autor ativo elegível, inativo não elegível, bio ausente voltando `null`, autor inexistente voltando `null`, lote de 3 ids devolvendo 2.
- Com token errado e com o servidor parado, a chamada lançou a exceção e o log registrou os códigos `16` (`UNAUTHENTICATED`) e `14` (`UNAVAILABLE`), sem gravar o token.

## 6. Um achado que vale a aula

Ao instalar as dependências, o `composer install` **falhou no PHP 8.3**. O `composer.json` declara `"php": "^8.3"`, mas o `composer.lock` fixa pacotes `symfony/*` na versão 8.2.2, que exigem PHP 8.4.1 ou superior. Ou seja, **o mínimo declarado não corresponde ao que o lock exige**. A implementação usou PHP 8.4 e não alterou o `composer.json`; decidir o mínimo é uma decisão em aberto.

A lição vale além do PHP: o arquivo de travamento (*lockfile*) é parte do contrato de versões, e só rodar a instalação num ambiente limpo revela a diferença.

## 7. Limites desta implementação

| Limite | Consequência |
|---|---|
| O canal gRPC **não usa TLS** | o token de serviço trafega em texto claro. Aceitável só em rede interna de desenvolvimento |
| **Sem retry** | uma falha transitória de rede vira `503` na hora |
| `INVALID_ARGUMENT` também vira `503` | enganoso: um id malformado deveria virar `422` ou `null`. Não foi verificado se as rotas já barram ids fora do formato UUID |
| O `503` vale também para a **leitura pública** | quando o `author-service` cai, o leitor não vê o artigo. Degradar para "artigo sem autor" seria mais resiliente, mas é decisão de produto |
| A publicação **de ponta a ponta por HTTP**, com os dois serviços reais, não foi executada | as duas provas (gateway contra o servidor real, e `503` com gateway falso) foram feitas separadas |
| O driver padrão ainda é `stub` | quem não configura nada continua com dados fixos |

## Exercícios

1. Faça o gateway lançar exceção em vez de devolver `null` no `NOT_FOUND`. Qual teste falha? O que o `ArticleService` faria na publicação com um autor inexistente?
2. Adicione o campo `string pronouns = 7;` em `PublicAuthor` no `.proto` e regenere os stubs. O que muda no PHP? O que acontece com o servidor Node que ainda não conhece o campo?
3. Por que um retry é razoável em `getPublicAuthor` mas perigoso numa chamada que **altera** dados?
4. Decida e justifique: o `503` na leitura pública deveria virar "artigo sem autor"? Que regra do spec você consultaria?
5. Mude o prazo para 200 ms e aponte para uma porta sem servidor. Em quanto tempo a falha aparece? Por que o gateway impõe um piso de 200 ms?

**Próxima aula:** [o frontend e o BFF](06-web-bff.md).
