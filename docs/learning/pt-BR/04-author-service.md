# Aula 4: o `author-service` (domínio, banco e API HTTP)

**Objetivo de aprendizagem.** Ao final, você entende como as regras de negócio de um cadastro viram código em camadas, por que o banco repete as validações do código, o que é um `PATCH` com `null`, e como uma operação concorrente é protegida.

[Índice do curso](../README.md) · Anterior: [Aula 3](03-auth-service.md) · Próxima: [Aula 5, gRPC e cliente PHP](05-grpc-e-cliente-php.md)

Código: [`services/author-service`](../../../services/author-service) · Plano: [`docs/author-service/implementation-plan.md`](../../author-service/implementation-plan.md)

---

## 1. O papel

O `author-service` é a **fonte de verdade dos autores**. Cadastra, edita, ativa e inativa, e responde a duas audiências: o backoffice, por HTTP com JWT, e o `content-service`, por gRPC (Aula 5). Pelas regras da Aula 1, ele nunca chama o `content-service`.

## 2. Das regras de negócio ao código

A tabela de campos do spec (Aula 1, RF8 e vizinhos) vira três coisas, **todas com a mesma regra**:

| Regra do spec | No código (`zod`) | No banco (`CHECK`) |
|---|---|---|
| `name` entre 2 e 120 caracteres | `src/domain/author.ts` | `migrations/1_create_authors_table.sql` |
| `slug` em minúsculas, padrão `^[a-z0-9]+(?:-[a-z0-9]+)*$` | idem | idem |
| `avatar_url` só `https://` | idem | idem |
| `status` só `active` ou `inactive` | idem | idem |
| `slug` único sem diferenciar maiúsculas | verificação no repositório | índice único `authors_slug_unique` |

**Por que repetir no banco?** Defesa em camadas. A validação do código dá boas mensagens ao usuário. O `CHECK` garante que **nenhum outro caminho** (um script, um seed, um bug) grave dado inválido. E a unicidade só o banco consegue garantir de forma atômica: dois pedidos simultâneos podem ambos achar que o slug está livre, e só o índice único decide quem ganha.

## 3. As camadas

```mermaid
flowchart TD
    Main["main.ts<br/>monta tudo"]
    Http["http/app.ts<br/>rotas, jwt, problem+json"]
    Grpc["grpc/server.ts<br/>3 chamadas"]
    Service["service/author-service.ts<br/>regras de uso"]
    Repo["repository/author-repository.ts<br/>SQL"]
    Domain["domain/author.ts e errors.ts<br/>validacao zod e erros"]
    DB[("PostgreSQL")]

    Main --> Http
    Main --> Grpc
    Http --> Service
    Grpc --> Repo
    Service --> Repo
    Service --> Domain
    Http --> Domain
    Repo --> DB
```

| Camada | Responsabilidade | Não faz |
|---|---|---|
| `domain` | validar e normalizar a entrada; definir os erros de domínio | acessar banco ou HTTP |
| `repository` | SQL e transações | decidir regra de negócio |
| `service` | orquestrar os casos de uso | conhecer HTTP |
| `http` | rotas, autenticação, tradução de erros em respostas | SQL |
| `grpc` | as três chamadas internas | regra de negócio nova |

Uma regra prática: se uma função mistura SQL e formato de resposta HTTP, ela está na camada errada.

## 4. Pontos que merecem atenção

### 4.1 `PATCH`: ausente é diferente de `null`

Num `PATCH`, **campo ausente** significa "não mexa" e **campo `null`** significa "apague". O padrão se chama *JSON Merge Patch* (RFC 7396). Para `bio` e `avatar_url` (que aceitam `null`), `{}` não altera nada e `{ "bio": null }` limpa o campo. O código distingue com `!== undefined`, e não com "é falso". Já `name` e `slug` não aceitam `null`.

O `PATCH` também rejeita campos que não pode alterar (`id`, `status`) com `422`, porque o schema usa `strictObject`, que recusa chaves desconhecidas. O `status` muda só pelos endpoints `/activate` e `/deactivate`.

### 4.2 Idempotência

Ativar um autor já ativo devolve `200`, sem erro e **sem alterar `updated_at`**. A operação usa `WHERE status <> $2`, então o `UPDATE` só acontece quando algo muda. O `PATCH` também compara com o estado atual e só grava se houver diferença. Repetir uma chamada, algo comum em redes instáveis, não tem efeito colateral.

### 4.3 Concorrência no `PATCH`

O `update` abre uma transação, faz `SELECT ... FOR UPDATE` (trava a linha), calcula a diferença e grava. Sem essa trava, dois `PATCH` simultâneos leriam o mesmo estado e o último poderia sobrescrever, sem perceber, a mudança do outro.

> **Lacuna conhecida.** A trava está no código, mas **não existe teste de concorrência para o `PATCH`**. O que foi testado concorrentemente é a criação: dois `POST` simultâneos com o mesmo slug, em que o índice único decide o vencedor.

### 4.4 Busca com `ILIKE`

O texto digitado pelo usuário entra num `ILIKE '%...%'`. Os caracteres `%`, `_` e `\` têm significado especial nesse padrão, então são escapados antes (`escapeLikePattern`). Sem isso, buscar por `%` devolveria todos os autores. Isso é a versão "texto" de uma injeção: **o SQL é parametrizado, mas o padrão do `LIKE` também precisa de cuidado**.

### 4.5 Autenticação do JWT

A validação usa a biblioteca `jose` com o algoritmo **fixado em RS256**. Quem decide o algoritmo é o servidor, nunca o cabeçalho do token. Se o código aceitasse o `alg` declarado pelo token, um atacante poderia assinar com HS256 usando a **chave pública** (que é pública) como segredo. Há um teste exatamente para isso. A chave vem de uma variável com a chave pública, ou de uma URL de JWKS, e **exatamente uma das duas** precisa estar configurada.

Os endpoints `/v1/admin/authors` exigem token; o `GET /v1/authors/{slug}` é público e responde `404` para autor inativo (RF7).

### 4.6 TypeScript sem etapa de build

O Node 26 executa `.ts` diretamente, apagando só as anotações de tipo. Ele **não checa tipos**: quem checa é o `tsc`, rodado à parte (`npm run typecheck`). Como o Node só apaga tipos, o projeto proíbe sintaxe que gera código (`enum`, parâmetros com modificador) e exige a extensão `.ts` nos imports.

### 4.7 Imports sem `../`

Os imports usam o campo `imports` do `package.json`: `#domain/author.ts` aponta para `src/domain/author.ts`, e `#tests/helpers.ts` para `tests/helpers.ts`. É o equivalente Node do mapeamento PSR-4 do PHP. O Node e o `tsc` leem o mesmo mapa.

## 5. O que deu errado (e o que ensinou)

| O que aconteceu | Lição |
|---|---|
| Três testes de repositório falharam por **erro nos dados de teste**: nomes de 1 caractere e um slug com `_`. O banco recusou, corretamente | quando um `CHECK` falha, veja primeiro se o dado do teste está errado. O banco estava certo |
| Ao remover a linha `slug = lower(slug)` do `CHECK` para um experimento, **nenhum teste falhou** | a regra era redundante com o regex, que já só aceita minúsculas. Um teste verde só prova o que ele de fato exercita, e regras duplicadas passam despercebidas |
| Para restaurar um arquivo depois de um experimento, usei `git checkout`. Ele voltou o arquivo à versão **commitada**, e desfez a conversão de imports que ainda não estava commitada | cuidado: restaurar com git descarta também as mudanças legítimas não commitadas. Confira o que vai perder |

## 6. O que foi verificado e o que não foi

**Verificado:**

- 77 testes (`node:test`) contra PostgreSQL real, e `tsc --noEmit` limpo.
- Servidor real com um JWT emitido pelo `auth-service` de verdade, nos dois modos de validação (chave pública e JWKS).
- `401` sem token e com token alterado, `201` na criação, `409` no slug duplicado `EVA-LIMA`, `PATCH {"bio": null}` limpando o campo, `PATCH` com `status` dando `422`, JSON inválido e `page_size=0` dando `400`, perfil público ativo `200` e inativo `404`, ativar e inativar idempotentes.
- O seed repetido não duplica e é bloqueado em produção.

**Não verificado:**

- `403` com um token real do `auth-service`.
- Concorrência do `PATCH` (item 4.3).
- Carga e desempenho.
- Execução em contêiner.

## Exercícios

1. Apague a linha do `CHECK` que impõe o formato do slug e rode `npm test`. Qual teste falha? Quais slugs deixam de ser barrados?
2. Em `escapeLikePattern`, devolva o valor sem alterar. Qual teste falha, e por que a busca por `%` passa a devolver todos?
3. Escreva um teste que dispara dois `PATCH` simultâneos no mesmo autor, em campos diferentes. O resultado final tem as duas mudanças? Como isso depende do `FOR UPDATE`?
4. Explique, com suas palavras, a diferença entre `{}` e `{ "bio": null }` num `PATCH`.
5. Por que o `status` não é aceito no `PATCH`? Que problema um endpoint único de "salvar tudo" traria para a idempotência?

Mais experimentos estão no [guia de leitura](../../guia-de-leitura.md), Bloco B.

**Próxima aula:** [gRPC e o cliente PHP](05-grpc-e-cliente-php.md).
