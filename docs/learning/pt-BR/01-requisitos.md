# Aula 1: do problema aos requisitos

**Objetivo de aprendizagem.** Ao final, você sabe separar *requisito* (o que o sistema precisa fazer ou garantir) de *decisão de projeto* (como vamos fazer), e sabe transformar um texto de especificação em uma lista que dá para testar.

[Índice do curso](../README.md) · Próxima: [Aula 2, arquitetura](02-arquitetura.md)

---

## 1. O problema

Um blog editorial tem artigos. Cada artigo é assinado por um **autor**. Quem escreve e publica no sistema é um **usuário** do backoffice. O ponto de partida do projeto é a especificação [`spec/spec.md`](../../../spec/spec.md), que abre assim:

> Permitir que usuários autenticados no backoffice cadastrem e gerenciem perfis de autores. Ao criar ou editar um artigo, o usuário pode escolher qualquer autor elegível. O autor não precisa ter uma conta de acesso ao sistema.

Repare na última frase. Ela já carrega um requisito importante: **usuário e autor são conceitos diferentes**. Quem lê rápido pode tratá-los como a mesma coisa, e isso levaria a um sistema com uma tabela só, onde todo autor tem senha. O spec proíbe isso, e muito do desenho dos serviços nasce dessa frase.

## 2. Como ler uma especificação

Uma técnica simples: percorra o texto e, para cada frase, pergunte **o que precisa ser verdade para essa frase estar cumprida?** Cada resposta vira uma linha de tabela. Veja o resultado para as regras de negócio do spec.

### Requisitos funcionais (o que o sistema faz)

| # | Requisito | De onde vem |
|---|---|---|
| RF1 | Só usuário autenticado acessa o backoffice | seção "Autenticação e autorização" |
| RF2 | Criar, editar, ativar e inativar autores | seção "Backoffice" |
| RF3 | Não existe exclusão definitiva de autor | "Elegibilidade e ciclo de vida" |
| RF4 | Só autor `active` pode ser escolhido para publicar | "Elegibilidade e ciclo de vida" |
| RF5 | Artigo já publicado mantém o nome e o avatar do autor, mesmo se ele for inativado, mas sem link para o perfil | "Regras para autor inativo" |
| RF6 | Rascunho pode ficar sem autor, ou com um autor inativado depois, mas não pode ser publicado assim | "Regras para autor inativo" |
| RF7 | O perfil público `/authors/{slug}` de um autor inativo responde `404` | "Regras para autor inativo" |
| RF8 | `slug` é único sem diferenciar maiúsculas, em minúsculas, no padrão `^[a-z0-9]+(?:-[a-z0-9]+)*$` | "Campos do autor" |
| RF9 | Alterar o `slug` é permitido; o slug antigo passa a dar `404`, sem redirecionamento | "Alteração de `slug`" |

### Requisitos de qualidade (como o sistema se comporta)

O spec raramente diz "qualidade" explicitamente. Eles aparecem em frases como "não consulta o banco" ou "deve encerrar o processo imediatamente". Veja os que o spec afirma:

| # | Requisito de qualidade | Frase do spec |
|---|---|---|
| RQ1 | **Independência de dados:** cada serviço só acessa o próprio banco | "não lê diretamente o banco do `author-service`" |
| RQ2 | **Sem dependência cíclica** entre serviços | "o `author-service` não consulta [...] o `content-service`" |
| RQ3 | **Segurança de segredos:** nada de credencial no código; configuração ausente impede a subida | "Gestão de segredos" |
| RQ4 | **Validação de token sem consultar outro banco** | "sem consultar o banco do `auth-service`" |
| RQ5 | **Erros padronizados** em `application/problem+json` | "Padrão de respostas de erro" |
| RQ6 | **Seeds repetíveis**, com trava de ambiente | "Seed de dados iniciais" |
| RQ7 | **Tempo limite** nas chamadas internas, entre 1 s e 2 s | "Timeout recomendado no chamador" |

> **Atenção ao que é inferência.** Esta tabela é uma leitura do texto. Chamar algo de "requisito de qualidade" é uma classificação nossa; o spec só traz as frases. Se alguém discordar da classificação, discuta a frase, que é o dado.

## 3. Requisito não é decisão

Esta é a distinção mais útil da aula. Compare:

| Requisito | Decisão que atende ao requisito |
|---|---|
| RQ4: validar o token sem consultar outro banco | Assinar o JWT com **RS256** e publicar a chave pública (JWKS) |
| RQ1: cada serviço com seu banco | Um PostgreSQL por serviço |
| RQ7: tempo limite de 1 a 2 s | `AUTHOR_SERVICE_TIMEOUT_MS=1500` no `content-service` |

O requisito diz **o quê**. A decisão diz **como**, e quase sempre existe mais de uma opção. O spec do `auth-service` é honesto sobre isso: depois da tabela de decisões, ele avisa que "D3, D5 e D6 são escolhas de implementação, não pedidos do usuário". Isso é uma boa prática: marcar quais decisões alguém pediu e quais foram escolhas de quem implementou, para que a próxima pessoa saiba o que pode rediscutir sem pedir licença.

## 4. Perguntas em aberto

Uma especificação nunca está completa. O trabalho do levantamento é **achar o que ficou sem resposta** e registrar. Neste projeto, duas perguntas ficaram no spec até o fim:

- **Q1:** o login limita tentativas? Por e-mail, por IP, em memória ou no banco?
- **Q2:** 8 horas de validade do token atende?

Elas foram fechadas depois, com decisão e motivo gravados no spec (veja a [Aula 3](03-auth-service.md)). O ponto de método: **pergunta sem dono vira decisão tomada por acaso**. Registrá-la como "Q1" e fechá-la explicitamente evita isso.

Uma resposta também pode mudar a proposta original. A Q1 começou como "por e-mail e IP". Ao analisar o desenho, o limite por IP foi descartado: o único cliente do `auth-service` é o BFF, então todo login chega do mesmo IP, e um limite por IP bloquearia todos os editores de uma vez. A pergunta rendeu mais que a resposta pedida.

## 5. Restrições que vieram de pessoas

Nem tudo é derivado do texto. Algumas escolhas vieram de quem manda no projeto:

- O `author-service` seria em **Node**. Entre Bun e Fastify, a decisão foi **Node + Fastify** (veja a [Aula 2](02-arquitetura.md)).
- O `auth-service` seria em **FastAPI**.
- O objetivo declarado do projeto é **aprender** como os serviços se separam, se autenticam e conversam, e não só entregar código.

O último item é um requisito sobre o *processo*: ele explica por que a documentação do repositório existe e por que há testes que quebram o código de propósito.

## 6. Do requisito ao teste

Um requisito só é útil se der para verificar. A coluna que quase todo mundo esquece é **como saber que foi cumprido**:

| Requisito | Como verificar | Onde está |
|---|---|---|
| RF8: slug único sem diferenciar maiúsculas | Criar `EVA-LIMA` quando `eva-lima` existe e receber `409` | teste e execução real do `author-service` |
| RF7: autor inativo dá `404` no perfil público | `GET /v1/authors/{slug}` de um inativo | testes `http-public` do `author-service` |
| RF4: só autor ativo publica | gateway devolve `eligible_for_publication=false` e o `content-service` recusa | teste do gateway e `ArticleService` |
| RQ3: configuração ausente impede a subida | iniciar sem `DATABASE_URL` e ver a falha | `tests/test_config.py` do `auth-service` |

O spec formaliza isso nos **critérios de aceite** de cada etapa (veja a Aula 2). Um bom critério tem o formato "comando mais saída esperada", e não "funciona".

## Exercícios

1. Pegue a frase do spec "Qualquer usuário autenticado e autorizado a acessar o backoffice pode gerenciar autores". Que requisito de segurança ela cria? Que pergunta em aberto ela deixa (por exemplo, existe diferença entre `admin` e `editor` aqui)?
2. Imagine que o produto pede **comentários** nos artigos. Escreva três requisitos funcionais e três de qualidade. Para cada um, diga se é requisito ou decisão.
3. Releia a tabela da seção 3 e invente uma decisão alternativa para RQ4 (sem usar JWT). Que custo ela traz?
4. Escolha um requisito do spec que **não** tenha uma forma clara de ser verificado. Reescreva-o para ficar testável.

**Próxima aula:** [arquitetura e fronteiras entre serviços](02-arquitetura.md).
