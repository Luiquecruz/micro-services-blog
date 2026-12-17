# Guia de leitura: como o `auth-service` e o `author-service` foram feitos

Este guia é um roteiro de estudo, não um resumo do código. Cada etapa diz **qual arquivo abrir**, **o que observar**, **qual conceito está ali** e traz **uma pergunta** para você responder antes de abrir a resposta. No fim de cada bloco há um experimento: você quebra o código de propósito e vê qual teste acusa.

Escopo: só os dois serviços que eu escrevi e testei, `services/auth-service` (Python) e `services/author-service` (Node). O `content-service` já tem o seu próprio guia em `services/content-service/docs/LARAVEL_API_ONLY_GUIDE.md`, que eu não revisei.

## Como usar

1. Leia na ordem. Cada etapa usa o que a anterior ensinou.
2. Responda a pergunta de cabeça (ou por escrito) **antes** de abrir a resposta. É aí que o aprendizado acontece.
3. Faça o experimento. Para rodar os testes você precisa de um PostgreSQL local; veja "Começando" no [README](../README.md).
4. Quando algo não fizer sentido, o teste do mesmo arquivo costuma explicar a intenção melhor que o código.

Termos que aparecem: **JWT** é um token assinado que carrega afirmações (claims) sobre o usuário. **JWKS** é a lista pública das chaves que verificam esses tokens. **BFF** é o servidor do Next.js que fala com os serviços em nome do navegador.

---

## Etapa 0: o contrato antes do código

**Abra:** `spec/spec.md` (seções "Auth Service" e "Contrato gRPC") e `proto/author/v1/author.proto`.

**Observe:** o spec diz *o quê* e o *porquê*; o código só obedece. Procure a tabela de decisões D1 a D6 e a lista de "Fora da v1".

**Conceito:** em microsserviços, o que importa primeiro são as fronteiras. O `auth-service` não conhece autores. O `author-service` não consulta o banco do `auth-service`. Eles só combinam um formato de token.

**Pergunta:** por que o token é assinado com RS256 (par de chaves) e não com HS256 (um segredo compartilhado)?

<details><summary>Resposta</summary>

Com HS256, quem consegue verificar o token também consegue criar um. Cada serviço que valida teria de guardar o segredo que emite tokens. Com RS256, só o `auth-service` tem a chave privada; os outros guardam apenas a chave pública, que não permite forjar nada. O `content-service` também só aceita RS256.
</details>

---

## Bloco A: `services/auth-service` (Python, FastAPI)

### A1. Configuração que falha cedo

**Abra:** `app/config.py` e `tests/test_config.py`.

**Observe:** `read_required` recusa valor ausente, vazio ou `CHANGE_ME`. `load_private_key` carrega a chave PEM na inicialização, rejeita chave que não seja RSA e chave com menos de 2048 bits.

**Conceito:** *fail-fast*. Se a configuração está errada, o processo nem sobe.

**Pergunta:** por que a chave é lida e validada na inicialização e não na primeira vez que alguém faz login?

<details><summary>Resposta</summary>

Se a chave fosse lida só no login, o serviço pareceria saudável (`/health` responde) e começaria a falhar com o primeiro usuário real. Falhar na subida transforma um erro silencioso em um erro óbvio, no momento do deploy.
</details>

### A2. A tabela e a garantia no banco

**Abra:** `app/models.py`, `migrations/versions/0001_create_users_table.py` e `tests/test_models.py`.

**Observe:** o índice único está em `lower(email)`, não em `email`. O papel (`role`) é um `ENUM` no banco, não só uma string no Python.

**Conceito:** regras de unicidade pertencem ao banco. O código da aplicação é a primeira defesa; o banco é a última.

**Pergunta:** se a aplicação já verifica "esse e-mail existe?" antes de inserir, por que ainda precisamos do índice único?

<details><summary>Resposta</summary>

Porque duas requisições simultâneas podem as duas ver "não existe" e as duas inserir. Só o banco consegue impedir isso de forma atômica. É a mesma razão do índice único em `slug` no `author-service`.
</details>

### A3. Senha nunca em texto, e o hash fictício

**Abra:** `app/security/passwords.py` e `app/services/authentication.py`.

**Observe:** `PasswordHasher` usa Argon2id. `verify` devolve `False` em vez de levantar exceção quando a senha não confere. `verify_dummy` calcula um hash de mentira. Em `authenticate`, a senha é conferida **antes** de olhar `is_active`.

**Conceito:** hash de senha é lento de propósito. E o *tempo* de resposta também vaza informação.

**Pergunta:** por que, quando o e-mail não existe, o código ainda gasta tempo calculando um hash?

<details><summary>Resposta</summary>

Se "e-mail inexistente" respondesse em 1 ms e "senha errada" em 80 ms, um atacante descobriria quais e-mails têm conta só medindo o tempo. Fazer o mesmo trabalho nos dois casos, e devolver a mesma mensagem 401, esconde essa diferença.
</details>

**Experimento:** apague a chamada `hasher.verify_dummy(password)` em `authenticate`. Rode `pytest tests/test_login.py`. Qual teste falha e o que ele protege?

### A4. O token por dentro

**Abra:** `app/security/tokens.py` e `tests/test_tokens.py`.

**Observe:** o `kid` é o SHA-256 da chave pública. `jwks()` publica `n` e `e` em base64url, sem `=`. O `iss`, o `aud`, o `roles` e o `scope` são os que o `content-service` já exigia.

**Conceito:** um JWT são três pedaços em base64url separados por ponto: cabeçalho, claims e assinatura. Qualquer um **lê** os claims; só a assinatura impede alteração.

**Experimento (sem código):** faça login, copie o `access_token` e decodifique o miolo:

```sh
python3 -c "import sys,json,base64;t=sys.argv[1].split('.')[1];print(json.dumps(json.loads(base64.urlsafe_b64decode(t+'='*(-len(t)%4))),indent=2))" "<seu token>"
```

Você vê `roles` e `exp` em claro. **Pergunta:** então o que impede alguém de trocar `roles` para `admin` nesse JSON?

<details><summary>Resposta</summary>

A assinatura cobre cabeçalho e claims. Mudar um byte invalida a assinatura, e quem verifica com a chave pública rejeita. Foi o que testei com OpenSSL: o token original deu `Verified OK` e o adulterado deu `Verification failure`.
</details>

### A5. Erros em formato padrão e a linha entre 400 e 422

**Abra:** `app/api/errors.py` e `tests/test_login.py`.

**Observe:** JSON quebrado vira `400`; JSON válido com campo errado vira `422`. O handler de erro inesperado devolve mensagem genérica e **registra** a exceção no log.

**Conceito:** respostas de erro em `application/problem+json` (RFC 7807, substituída pela RFC 9457) dão ao cliente um formato previsível. 400 diz "não entendi a requisição"; 422 diz "entendi, mas os dados não servem".

**Pergunta:** por que a mensagem de um erro 500 não mostra a exceção real ao cliente?

<details><summary>Resposta</summary>

A exceção real pode conter nome de tabela, trecho de SQL ou caminho de arquivo, que ajudam um atacante. O cliente recebe uma mensagem genérica; quem precisa do detalhe lê o log. Por isso o handler registra a exceção antes de responder: na primeira versão ele não registrava, e a falha ficava invisível.
</details>

### A6. Montagem e seed

**Abra:** `app/main.py` e `app/cli.py`.

**Observe:** `create_app(settings)` é uma *factory*; por isso o comando sobe com `uvicorn app.main:create_app --factory`. O seed só roda com `SEED_ENABLED=true` e `APP_ENV` em `local` ou `development`, e confere se o usuário já existe antes de inserir.

**Conceito:** receber a configuração por parâmetro (injeção de dependência) é o que permite testar o app com um banco e uma chave de teste, sem tocar em variáveis globais.

---

## Bloco B: `services/author-service` (Node, Fastify)

### B1. TypeScript sem etapa de build

**Abra:** `package.json` e `tsconfig.json`.

**Observe:** não há `build`. O Node 26 apaga os tipos ao executar (`node src/main.ts`). O `tsc` só serve para checar (`npm run typecheck`, com `noEmit`). A opção `erasableSyntaxOnly` proíbe o que o Node não consegue "apagar", como `enum`.

**Pergunta:** o Node executa o arquivo mesmo se houver um erro de tipo?

<details><summary>Resposta</summary>

Sim. O Node só remove as anotações; ele não checa tipos. Quem checa é o `tsc`. Por isso o `typecheck` precisa rodar separado, junto com os testes.
</details>

### B2. A migration e as regras que o banco impõe

**Abra:** `migrations/1_create_authors_table.sql` e `tests/migration.test.ts`.

**Observe:** os `CHECK` repetem as regras do domínio: tamanho, formato do slug, `slug = lower(slug)`, `https://` no avatar e os dois valores de `status`.

**Conceito:** defesa em camadas. A validação do código dá mensagens boas ao usuário; o `CHECK` garante que nenhum caminho (um script, um seed, um bug) grave dado inválido.

**Experimento 1:** apague a linha `AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'` da migration e rode `npm test`. O teste `rejects malformed slugs` falha. Por quê? Quais slugs deixam de ser barrados?

**Experimento 2 (a surpresa):** restaure o arquivo e apague agora a linha `AND slug = lower(slug)`. **Nenhum teste falha.** Por quê?

<details><summary>Resposta</summary>

O regex só aceita `a-z`, números e hífen, então ele já rejeita maiúsculas. A linha `slug = lower(slug)` é redundante com ele. Isso ensina duas coisas: um teste verde só prova o que ele de fato exercita, e uma regra pode estar duplicada sem ninguém perceber. Se a linha deve ficar (como documentação da intenção "o slug é sempre minúsculo") ou sair é uma decisão sua. Eu a deixei, mas não é ela que sustenta a unicidade sem diferenciar maiúsculas: quem sustenta é o regex.
</details>

---

### B3. Validar na borda, com tipos de verdade

**Abra:** `src/domain/author.ts`, `src/domain/errors.ts` e `tests/domain.test.ts`.

**Observe:** `parseCreateInput` e `parsePatchInput` usam `zod` com `strictObject`, que rejeita chaves desconhecidas (é assim que `status` e `id` caem no `422`). Os campos `bio` e `avatar_url` aceitam `null`, mas `name` e `slug` não.

**Conceito:** *JSON Merge Patch* (RFC 7396). No `PATCH`, campo **ausente** significa "não mexa" e campo **`null`** significa "apague".

**Pergunta:** no objeto devolvido por `parsePatchInput`, qual é a diferença entre `{}` e `{ bio: null }`?

<details><summary>Resposta</summary>

`{}` não tem a chave `bio`, então o repositório ignora o campo. `{ bio: null }` tem a chave com valor `null`, e o repositório grava `NULL`. Por isso o código usa `!== undefined` e não "é falsy".
</details>

### B4. O repositório e a concorrência

**Abra:** `src/repository/author-repository.ts` e `tests/repository.test.ts`.

**Observe quatro coisas:**
1. `isSlugConflict` olha o código `23505` **e** o nome da constraint, para não confundir com outra violação de unicidade.
2. `update` abre uma transação, faz `SELECT ... FOR UPDATE`, compara com o que veio no patch e só faz `UPDATE` se algo mudou.
3. `setStatus` usa `WHERE ... AND status <> $2`: repetir a operação não toca em `updated_at`.
4. `escapeLikePattern` escapa `%`, `_` e `\` antes do `ILIKE`.

**Conceito:** idempotência e atomicidade no banco. O teste "dois `create` concorrentes com o mesmo slug" mostra o índice único decidindo quem ganha.

**Pergunta:** o que aconteceria sem `FOR UPDATE` se dois `PATCH` do mesmo autor chegassem juntos?

<details><summary>Resposta</summary>

Os dois leriam o mesmo estado, calculariam a diferença sobre ele e o último a gravar poderia sobrescrever, sem perceber, a mudança do outro. O `FOR UPDATE` faz o segundo esperar o primeiro terminar. Atenção: não existe teste para esse caso, então a proteção está no código mas não está provada por teste.
</details>

**Experimento:** em `escapeLikePattern`, faça a função devolver `value` sem alterar. Rode `npm test`. Por que a busca por `%` passa a devolver todos os autores?

### B5. HTTP: autenticação por escopo e erros num lugar só

**Abra:** `src/http/jwt.ts`, `src/http/app.ts` e `tests/http-auth.test.ts`.

**Observe:** o `jose` verifica com `algorithms: ['RS256']` fixo. O hook `onRequest` fica só dentro do prefixo `/v1/admin/authors`, e a rota pública fica de fora. Todos os erros do domínio viram resposta HTTP em um único `setErrorHandler`.

**Conceito:** o servidor decide o algoritmo, nunca o token. Se o código aceitasse o `alg` que o cabeçalho do token declara, um atacante poderia assinar com HS256 usando a **chave pública** como segredo (ataque de confusão de algoritmo; veja a RFC 8725).

**Pergunta:** qual teste prova que esse ataque é barrado, e por que ele usa `publicKeyPem` como segredo?

<details><summary>Resposta</summary>

O teste "returns 401 for a token signed with HS256 using the public key as secret" em `http-auth.test.ts`. A chave pública é justamente o que o atacante tem em mãos. Com o algoritmo fixo em RS256, esse token é rejeitado.
</details>

### B6. gRPC

**Abra:** `src/grpc/server.ts`, `proto/author/v1/author.proto` e `tests/grpc.test.ts`.

**Observe:** o servidor carrega o mesmo `.proto` que o `content-service` usa. `unary(...)` embrulha cada handler: confere o token de serviço, converte erros em códigos gRPC (`NOT_FOUND`, `INVALID_ARGUMENT`) e esconde erros inesperados atrás de `INTERNAL`. O lote remove ids repetidos e aceita no máximo 100.

**Conceito:** gRPC é chamada de procedimento remoto com contrato tipado, sobre HTTP/2. O erro não é um status HTTP, é um código gRPC.

**Pergunta:** na comparação do token em `isAuthorized`, por que os dois lados passam por `sha256` antes do `timingSafeEqual`?

<details><summary>Resposta</summary>

`timingSafeEqual` exige buffers do mesmo tamanho. Com o hash, o tamanho é sempre 32 bytes, o que evita um erro e também evita vazar o tamanho do token esperado. A comparação em tempo constante impede descobrir o token byte a byte pelo tempo de resposta.
</details>

**Experimento:** em `server.ts`, tire a verificação de `MAX_BATCH_SIZE`. Qual teste do gRPC falha?

### B7. Seed

**Abra:** `src/seed.ts` e `tests/seed.test.ts`.

**Observe:** os quatro autores têm UUIDs fixos. O `INSERT ... ON CONFLICT DO NOTHING` torna o seed seguro de repetir e impede que ele sobrescreva uma edição.

**Pergunta:** por que os ids do seed são fixos, em vez de gerados?

<details><summary>Resposta</summary>

O seed do `content-service` precisa apontar artigos para esses autores sem consultar o banco do `author-service`. Ids fixos são o acordo entre os dois seeds.
</details>

---

## Bloco C: onde as duas pontas se encontram

Suba os dois serviços como no [README](../README.md) e faça o ciclo completo:

1. Faça login no `auth-service` e guarde o token.
2. Chame `GET /v1/admin/authors` no `author-service` com o token.
3. Mude o `author-service` para `AUTH_JWT_PUBLIC_KEY` em vez de `AUTH_JWKS_URL` e repita.
4. Rode de novo com um token alterado em uma letra. Deve dar `401`.

**Pergunta final:** o `author-service` deixou de funcionar quando você derrubou o `auth-service` depois de ele já ter carregado o JWKS?

<details><summary>Resposta</summary>

Não por um tempo. O `jose` mantém o conjunto de chaves em cache e só busca de novo quando encontra um `kid` desconhecido ou o cache expira. Não medi o tempo de expiração; confira na documentação do `jose` (`createRemoteJWKSet`) antes de contar com ele. Em modo `AUTH_JWT_PUBLIC_KEY` não existe essa dependência.
</details>

---

## Bugs reais que apareceram, e o que ensinam

Registrados porque são mais instrutivos que o código que deu certo.

| Onde | O que aconteceu | O que ensina |
|---|---|---|
| `auth-service`, Alembic | Os testes passavam, mas `alembic upgrade head` falhava fora do `pytest` com `No module named 'app'`. O `pytest` injetava o `pythonpath`; o CLI do Alembic não | Teste verde não é sistema funcionando. Rode o serviço de verdade |
| `auth-service`, handler de 500 | O erro inesperado devolvia 500 e **não deixava rastro** no log | Todo erro engolido precisa ser registrado |
| `auth-service`, seed | `created` vinha sempre `False`, embora o usuário fosse criado. `rowcount` não é confiável em INSERT pelo ORM; passei a usar `RETURNING id` | Verifique a premissa antes de culpar o dado |
| Testes dos dois serviços | Meus próprios testes usavam nomes de 1 caractere e um `_` em slug. O banco recusou, corretamente | Quando um `CHECK` do banco falha, veja primeiro se o dado do teste é que está errado |

## O que este guia não cobre

- `content-service` e `apps/web`: não os li em profundidade.
- Docker e implantação: não há contêiner nem CI neste repositório.
- O cliente gRPC em PHP: ainda não existe. É o próximo passo natural, e um bom candidato para você escrever com minha revisão.
