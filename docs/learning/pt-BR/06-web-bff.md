# Aula 6: o frontend, o BFF e a fronteira do mock

**Objetivo de aprendizagem.** Ao final, você entende o padrão BFF, por que o frontend foi construído antes dos serviços, como o login passou do mock para o `auth-service` real e que lição um teste de acessibilidade quebrado ensinou.

[Índice do curso](../README.md) · Anterior: [Aula 5](05-grpc-e-cliente-php.md) · Próxima: [Aula 7, verificação e próximos passos](07-verificacao-e-proximos-passos.md)

Código: [`apps/web`](../../../apps/web) · Decisões: [ADR-0001](../../adr/0001-frontend-nextjs-bff-and-mock-boundary.md) e [ADR-0002](../../adr/0002-editorial-design-system-motion-and-accessibility.md)

---

> **Aviso de procedência.** O `apps/web` e a integração do login com o `auth-service` (commit `63a4045`) foram escritos por outra pessoa da equipe. Esta aula se apoia na ADR-0001, que li por inteiro nas seções citadas, e em uma leitura **parcial** do código novo (a rota de login e o tratamento de status de resposta). O que eu mesmo fiz no `apps/web` foi pequeno: padronizar imports e corrigir um teste de acessibilidade (seções 5 e 6). Onde algo não foi lido ou executado, o texto diz.

## 1. O que é um BFF

**BFF** (*Backend For Frontend*) é uma camada de servidor feita sob medida para o frontend. Aqui ela vive dentro do próprio Next.js, nas rotas `src/app/api/admin/**`. O navegador conversa **só** com ela, e ela conversa com os serviços internos.

| Sem BFF | Com BFF |
|---|---|
| o navegador conhece a URL de cada serviço | o navegador conhece uma só origem |
| o token precisa viver no JavaScript do navegador | o token fica num cookie `httpOnly`, que o JavaScript não consegue ler |
| cada serviço precisa aceitar chamadas de navegador (CORS, etc.) | os serviços só aceitam chamadas do servidor |
| juntar dados de dois serviços é problema do navegador | o BFF junta (por exemplo, contar artigos por autor, Aula 2) |

## 2. Por que construir o frontend antes dos serviços

A ADR-0001 explica: como os serviços seriam construídos por etapas, o frontend precisava ser **desenvolvido e testado de ponta a ponta sem depender de banco nem de API prontos**. A solução foi uma **fronteira de mock**: o estado mockado vive em `src/lib/mock-store.ts`, com fixtures determinísticas (os mesmos 4 UUIDs de autor do spec), e as páginas só falam com essa camada e com as rotas do BFF.

O benefício declarado: **zero retrabalho nos componentes de UI** quando os serviços reais entram, porque só a camada de dados precisa ser trocada. A ADR também registra o preço: o estado em memória reinicia com o processo e **não serve para várias instâncias**.

Esse padrão (construir contra uma fronteira falsa e trocar depois) funciona quando a fronteira é fiel ao contrato real. O risco é o mock divergir do serviço de verdade, e só o teste contra o serviço real revela isso.

## 3. O login deixou de ser mock

Estado atual, segundo o commit `63a4045` e o `.env.example` do `apps/web`:

```mermaid
sequenceDiagram
    actor Editor
    participant Route as rota /api/admin/auth/login
    participant Core as auth-core
    participant Auth as auth-service

    Editor->>Route: e-mail e senha
    Route->>Route: valida o corpo do pedido
    Route->>Core: authenticateWithAuthService
    Core->>Auth: POST /v1/auth/login
    Auth-->>Core: token ou erro
    alt erro
        Core-->>Route: status e detalhe do auth-service
        Route-->>Editor: problem+json com o mesmo status
    else sucesso
        Core-->>Route: token e expires_in
        Route-->>Editor: cookie httpOnly com o token
    end
```

O que a leitura do código mostra:

- A rota valida o corpo (`400` para JSON inválido ou campos ausentes) antes de chamar o serviço.
- O cookie de sessão é `httpOnly`, `sameSite: lax`, `secure` quando a conexão é HTTPS, com `maxAge` igual ao `expires_in` do token.
- Para um erro do `auth-service`, o BFF repassa o **status** e o **`detail`** recebidos; respostas 5xx do serviço viram `503`.
- Erro de configuração do BFF (variável ausente) vira `500` com mensagem genérica, e o detalhe vai só para o log do servidor.
- O `.env.example` prevê validação do JWT por **JWKS** (padrão, na URL do `auth-service`) **ou** por chave pública local, mutuamente exclusivos, mais `iss` e `aud` obrigatórios e um timeout configurável.

**Ainda mockado:** artigos e autores. Ligar o BFF ao `author-service` e ao `content-service` é a Etapa 4 do spec.

**Consequência para o limite de tentativas (Aula 3):** pela leitura do código, o `429` do `auth-service` deve chegar ao navegador com a mensagem de excesso de tentativas, mas o cabeçalho `Retry-After` **não é repassado**. Isso é leitura, e não um teste executado.

## 4. Dois idiomas de erro, um formato

Todo erro HTTP do BFF sai em `application/problem+json` (RFC 7807) pela função `problemResponse()`, o mesmo formato dos três serviços. Para o frontend, isso significa **um único tratador de erro**, qualquer que seja a origem.

## 5. Imports: `@/` é o PSR-4 do Next.js

O projeto tinha imports como `./fixtures` ao lado de `@/lib/http`. O `tsconfig.json` define `"paths": { "@/*": ["./src/*"] }`, e é o equivalente do mapeamento PSR-4 do Composer: um prefixo aponta para um diretório base. Foram padronizadas as 7 importações restantes com `./` para `@/`. Não há nenhum `../` no projeto.

Comparação que ajuda quem vem do PHP:

| PHP (Composer) | Next.js (TypeScript) | Node puro |
|---|---|---|
| `"Tera\\": "app/code/Tera/"` em `composer.json` | `"@/*": ["./src/*"]` em `tsconfig.json` | `"imports": {"#*": "./src/*"}` em `package.json` |

A diferença que surpreende: o alias do TypeScript só vale para o editor e para o *bundler* (o Next). O Node puro **ignora** o `paths`, e por isso o `author-service` usa o campo `imports`.

## 6. O teste de acessibilidade quebrado

O E2E do Playwright tinha um teste que estourava o tempo limite de 30 s, e ele **já falhava antes** de qualquer mudança nossa. A investigação seguiu o método de depuração sistemática: causa raiz antes de qualquer correção.

**Evidência.** Na página de artigo existe uma barra de progresso de leitura ligada ao rolamento por `animation-timeline: scroll(root)`. O auxiliar do teste esperava `animation.finished` de **todas** as animações da página. Listando as animações por página:

- na home, todas estavam `finished`, com `DocumentTimeline`;
- no artigo, a `reading-progress-grow` estava `running`, com `ScrollTimeline`.

**Hipótese e teste.** Uma animação ligada ao rolamento só termina quando o rolamento chega ao fim. O auxiliar voltava ao topo antes de esperar. Medido: no topo, a promessa `finished` da barra ficou pendente por 500 ms; depois de rolar até o fim, resolveu.

**Correção.** O auxiliar passou a esperar só animações de `DocumentTimeline`. A suíte E2E passou de 6 de 7 para 7 de 7.

**Lição.** O bug estava no teste, e não no aplicativo. E uma falha que "sempre existiu" ainda tem causa: rodar o teste com e sem a mudança (6 falhas em 6, nos dois casos) mostrou que os imports não eram os culpados.

## 7. O que foi verificado e o que não foi

**Verificado:** `tsc --noEmit` e `eslint` passam; os 5 testes unitários do `auth-core` passam; o E2E passava 7 de 7 antes do commit `63a4045`.

**Não verificado:**

- O E2E do Playwright **depois** do commit `63a4045`: ele mudou a configuração e as variáveis (`TEST_ADMIN_*`, um servidor de autenticação falso) e não foi reexecutado.
- O login real do navegador até o `auth-service` com os dois serviços de pé.
- Qualquer parte da Etapa 4 (autores e artigos reais).
- A parte do `auth-core` que não li (a validação do JWT no BFF).

## Exercícios

1. Liste três coisas que o BFF faz e que ficariam complicadas se o navegador chamasse os serviços diretamente.
2. Qual é o risco de construir contra um mock? Que teste você escreveria para detectar que o mock divergiu do serviço real?
3. Explique, em duas frases, por que o cookie do token é `httpOnly`. O que um ataque de XSS conseguiria se o token estivesse em `localStorage`?
4. Rode o E2E depois do commit `63a4045` e documente o resultado. Se falhar, siga as quatro fases da depuração sistemática.
5. Descubra se o `Retry-After` do `429` chega ao navegador. Se não, o que mudaria no BFF?

**Próxima aula:** [verificação e próximos passos](07-verificacao-e-proximos-passos.md).
