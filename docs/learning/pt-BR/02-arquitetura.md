# Aula 2: arquitetura e fronteiras entre serviços

**Objetivo de aprendizagem.** Ao final, você consegue explicar por que cada serviço existe, quem é dono de cada dado, em que sentido as dependências apontam e que custo a divisão em microsserviços traz.

[Índice do curso](../README.md) · Anterior: [Aula 1](01-requisitos.md) · Próxima: [Aula 3, auth-service](03-auth-service.md)

---

## 1. Uma pergunta honesta primeiro

Este sistema precisa de quatro aplicações separadas? **Provavelmente não.** Um blog com autores cabe bem num monólito: uma aplicação, um banco, sem rede entre os pedaços. Dividir em microsserviços traz custos reais:

| Custo | Exemplo neste projeto |
|---|---|
| Falha de rede entra no desenho | o `content-service` precisa decidir o que fazer quando o `author-service` não responde (`503`) |
| Não há `JOIN` entre serviços | para listar artigos com nome do autor, é preciso uma chamada em lote por gRPC |
| Mais coisas para subir | três bancos, quatro processos |
| Contratos a manter | o `.proto` e o formato do JWT precisam ficar iguais nos dois lados |

O README do projeto declara o motivo: ele foi feito **para aprender** como os serviços se separam, se autenticam e conversam. Isso é um bom motivo. Quando alguém propuser microsserviços num projeto real, a pergunta da aula vale: *que problema a separação resolve que o monólito não resolve?*

## 2. As peças

| Peça | Papel | Stack | Banco |
|---|---|---|---|
| `apps/web` | blog público, backoffice e BFF | Next.js 16, React 19, TypeScript | nenhum (dados mockados por enquanto) |
| `auth-service` | quem é você? Emite o JWT | FastAPI | PostgreSQL (`users`) |
| `author-service` | dono dos dados de autores | Node + Fastify | PostgreSQL (`authors`) |
| `content-service` | artigos; cliente gRPC do `author-service` | Laravel 13 | PostgreSQL (`articles`) |

**BFF** significa *Backend For Frontend*: um servidor, dentro do próprio Next.js, que fala com os serviços em nome do navegador. O navegador nunca chama um serviço interno diretamente.

```mermaid
flowchart LR
    Browser["Navegador"]
    BFF["apps/web<br/>Next.js + BFF"]
    Auth["auth-service"]
    Author["author-service"]
    Content["content-service"]

    Browser --> BFF
    BFF --> Auth
    BFF --> Author
    BFF --> Content
    Content -- "gRPC" --> Author
```

## 3. A regra mais importante: o sentido das setas

Olhe o diagrama. A única seta entre dois serviços de domínio vai do `content-service` para o `author-service`. **Nunca ao contrário.** Isso vem direto do spec:

> o `author-service` não consulta o banco nem as APIs do `content-service`.

Por quê? Imagine que o `author-service` também chamasse o `content-service` (por exemplo, para contar quantos artigos um autor tem):

```mermaid
flowchart LR
    Content["content-service"] -- "precisa do autor" --> Author["author-service"]
    Author -- "precisa da contagem" --> Content
```

Agora os dois dependem um do outro. Se um cai, o outro cai junto. Se um deploy muda o contrato, os dois precisam mudar no mesmo momento. E um erro de timeout pode virar um laço de chamadas. A solução do spec é elegante: quando o backoffice quiser mostrar "autor X tem 12 artigos", **o BFF consulta os dois serviços e junta as respostas**. A responsabilidade de juntar fica na ponta, e os dois serviços continuam sem se conhecer.

## 4. Quem é dono de quê

| Dado | Dono | Quem mais enxerga | Como |
|---|---|---|---|
| Usuário e senha | `auth-service` | ninguém | nunca sai do serviço |
| Chave pública do JWT | `auth-service` | todos | endpoint JWKS ou variável de ambiente |
| Perfil do autor | `author-service` | `content-service`, BFF | gRPC e HTTP |
| `author_id` no artigo | `content-service` | — | só o identificador, sem copiar o perfil |
| Artigo | `content-service` | BFF | HTTP |

Note que o `content-service` guarda **só o `author_id`**, e não uma cópia do nome. Isso evita dado duplicado que fica desatualizado, e o preço é pagar uma chamada ao `author-service` toda vez que precisa exibir o nome. A chamada em lote (`BatchGetPublicAuthors`, até 100 ids) existe para esse preço não virar uma chamada por artigo, o chamado problema N+1.

## 5. Dois contratos mantêm tudo unido

Como os serviços não compartilham código nem banco, o que os une são **contratos**:

1. **O JWT RS256.** O `auth-service` assina com a chave privada. Quem recebe o token valida com a chave pública, sem chamar o `auth-service`. Os claims combinados são `iss=auth-service`, `aud=backoffice`, `sub`, `roles`, `scope` e `exp`. Detalhes na [Aula 3](03-auth-service.md).
2. **O arquivo `proto/author/v1/author.proto`.** Define as três chamadas gRPC e as mensagens. Detalhes na [Aula 5](05-grpc-e-cliente-php.md).

Mudar qualquer um dos dois é uma mudança que atravessa serviços. Por isso eles ficam em lugares visíveis (o `.proto` na pasta `proto/`, o formato do JWT na tabela do spec) e não escondidos dentro de um serviço.

## 6. Escolha de stack: Bun ou Fastify?

O `author-service` seria em Node. Uma pergunta apareceu durante o projeto: usar **Bun** ou **Node com Fastify**, considerando a comunicação gRPC entre serviços.

A decisão foi **Node + Fastify**. Os motivos levantados na conversa:

- O caminho gRPC no Bun ainda não era comprovado para o uso que o projeto precisava.
- A camada `node:http2` do Bun passava só cerca de 94% dos testes do Node, segundo a pesquisa feita na ocasião.
- O Node tem `@grpc/grpc-js`, a biblioteca oficial, em uso amplo.

> **Limite do que sabemos.** Esses números e a avaliação do Bun vêm de pesquisa feita durante a conversa. Ninguém rodou um teste comparando os dois no projeto, e a situação do Bun pode ter mudado. O que está registrado é a *decisão*, e o motivo é razoável, mas não é medição.

## 7. Registrando decisões: ADR

Uma **ADR** (*Architecture Decision Record*) é um documento curto que registra uma decisão, o contexto e as consequências. O projeto tem duas em [`docs/adr/`](../../adr/):

- **ADR-0001:** arquitetura do frontend, fronteira BFF e mock isolado.
- **ADR-0002:** design system editorial, movimento e acessibilidade.

Um trecho útil da ADR-0001 é "Limitações aceitas": o estado mockado reinicia com o processo, e não serve para várias instâncias. **Registrar o que você aceitou perder** vale tanto quanto registrar o que decidiu.

## 8. O plano por etapas

O spec divide a construção em etapas, cada uma com **critério de aceite** verificável:

```mermaid
flowchart TD
    E0["Etapa 0<br/>auth-service"]
    E1["Etapa 1<br/>dominio e banco do author-service"]
    E2["Etapa 2<br/>API HTTP do author-service"]
    E3["Etapa 3<br/>gRPC e content-service"]
    E4["Etapa 4<br/>backoffice no Next.js"]
    E5["Etapa 5<br/>evolucoes opcionais"]
    E0 --> E2
    E1 --> E2
    E2 --> E3
    E3 --> E4
    E4 --> E5
```

Por que essa ordem? O `author-service` precisa validar um JWT, então o `auth-service` vem antes (ou ao menos o contrato dele). O gRPC só faz sentido com o `author-service` pronto. O backoffice por último, porque consome tudo. Um detalhe do projeto: o frontend foi construído **antes** dos serviços, com dados mockados e uma fronteira clara (a ADR-0001), justamente para poder ser testado sem esperar os backends.

Estado das etapas hoje, segundo o spec e o que foi executado:

| Etapa | Estado |
|---|---|
| 0, auth-service | feita, com testes e execução real |
| 1 e 2, author-service (domínio, banco, HTTP) | feitas, com testes e execução real |
| 3, gRPC e `content-service` | servidor e cliente PHP feitos, e cada serviço tem o seu seed; o comando orquestrador local (Makefile ou Compose) não existe |
| 4, backoffice real | **parcial**: o login usa o `auth-service`; autores e artigos ainda são mockados |
| 5, evoluções | não iniciada |

## Exercícios

1. Desenhe o diagrama das dependências se o `author-service` precisasse contar os artigos de cada autor. Quais três problemas aparecem?
2. O `content-service` guarda só o `author_id`. Liste uma vantagem e uma desvantagem de **copiar o nome do autor** para dentro do artigo.
3. Dê um exemplo, fora deste projeto, de dois serviços que formariam um ciclo se ligados diretamente. Como o BFF resolveria?
4. Escreva uma ADR de dez linhas para uma decisão deste curso (por exemplo, "um banco por serviço").

**Próxima aula:** [o auth-service](03-auth-service.md).
