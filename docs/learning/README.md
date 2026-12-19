# Curso: requisitos, arquitetura e decisões / Course: requirements, architecture and decisions

Um curso curto, uma aula por etapa do projeto, para aprender **como** o blog em microsserviços foi pensado e construído, e não só o que ele faz. Cada aula traz o problema, os requisitos, as decisões com motivo, o que deu errado, o que foi verificado e o que não foi, e exercícios.

A short course, one lesson per project stage, to learn **how** the microservices blog was designed and built, not only what it does. Each lesson covers the problem, the requirements, decisions with reasons, what went wrong, what was verified and what was not, and exercises.

| Idioma / Language | Início / Start |
|---|---|
| Português (Brasil) | [Aula 1](pt-BR/01-requisitos.md) |
| English | [Lesson 1](en/01-requirements.md) |

## Mapa das aulas / Course map

```mermaid
flowchart LR
    L1["1. Requisitos<br/>Requirements"]
    L2["2. Arquitetura<br/>Architecture"]
    L3["3. auth-service"]
    L4["4. author-service"]
    L5["5. gRPC e cliente PHP<br/>gRPC and PHP client"]
    L6["6. Web e BFF<br/>Web and BFF"]
    L7["7. Verificacao<br/>Verification"]
    L1 --> L2 --> L3 --> L4 --> L5 --> L6 --> L7
```

| # | Português | English | Pergunta central / Core question |
|---|---|---|---|
| 1 | [Do problema aos requisitos](pt-BR/01-requisitos.md) | [From problem to requirements](en/01-requirements.md) | O que é requisito e o que é decisão? / What is a requirement and what is a decision? |
| 2 | [Arquitetura e fronteiras](pt-BR/02-arquitetura.md) | [Architecture and boundaries](en/02-architecture.md) | Quem é dono de cada dado e para onde apontam as setas? / Who owns each piece of data and which way do the arrows point? |
| 3 | [O `auth-service`](pt-BR/03-auth-service.md) | [The `auth-service`](en/03-auth-service.md) | Como montar um login seguro? / How do you build a secure login? |
| 4 | [O `author-service`](pt-BR/04-author-service.md) | [The `author-service`](en/04-author-service.md) | Como regras de negócio viram camadas de código? / How do business rules become code layers? |
| 5 | [gRPC e cliente PHP](pt-BR/05-grpc-e-cliente-php.md) | [gRPC and PHP client](en/05-grpc-and-php-client.md) | Como uma falha de rede é traduzida para o sistema? / How is a network failure translated for the system? |
| 6 | [Frontend e BFF](pt-BR/06-web-bff.md) | [Frontend and BFF](en/06-web-bff.md) | Por que construir contra um mock? / Why build against a mock? |
| 7 | [Verificação e próximos passos](pt-BR/07-verificacao-e-proximos-passos.md) | [Verification and next steps](en/07-verification-and-next-steps.md) | Como saber que funciona? / How do you know it works? |

## Como usar / How to use

1. **Leia na ordem.** Cada aula usa o que a anterior ensinou. / **Read in order.** Each lesson builds on the previous one.
2. **Tente responder os exercícios antes de olhar o código.** / **Try the exercises before looking at the code.**
3. **Confira as afirmações.** Cada aula separa o que foi *verificado* do que *não foi*. Se você rodar algo e o resultado for diferente, o texto está errado: corrija-o. / **Check the claims.** Each lesson separates what was *verified* from what was *not*. If you run something and the result differs, the text is wrong: fix it.

## Material relacionado / Related material

- [`spec/spec.md`](../../spec/spec.md): a especificação (em português) / the specification (in Portuguese)
- [`docs/guia-de-leitura.md`](../guia-de-leitura.md): roteiro para estudar o código, com experimentos (português) / reading path through the code, with experiments (Portuguese)
- [`GUIA-GRPC-PHP.md`](../../GUIA-GRPC-PHP.md): passo a passo do cliente gRPC em PHP (português) / step-by-step PHP gRPC client (Portuguese)
- [`docs/adr/`](../adr/): decisões de arquitetura do frontend / frontend architecture decisions

## Limites deste curso / Limits of this course

- **Estado em 2026-12-19.** O texto descreve o repositório nessa data. Código novo pode tornar uma afirmação falsa. / **State as of 2026-12-19.** The text describes the repository on that date. New code may make a claim false.
- **O `apps/web` foi lido só em parte** (Aula 6). / **`apps/web` was only partly read** (Lesson 6).
- **A especificação e o guia de leitura estão em português**, e não foram traduzidos. / **The specification and the reading guide are in Portuguese** and were not translated.
