# Aula 3: o `auth-service` (login, JWT e limite de tentativas)

**Objetivo de aprendizagem.** Ao final, você entende como um login seguro é montado, por que o token usa chave pública e privada, o que significa "mesma resposta para três erros" e como um limite de tentativas foi desenhado.

[Índice do curso](../README.md) · Anterior: [Aula 2](02-arquitetura.md) · Próxima: [Aula 4, author-service](04-author-service.md)

Código: [`services/auth-service`](../../../services/auth-service) · Plano: [`docs/auth-service/implementation-plan.md`](../../auth-service/implementation-plan.md)

---

## 1. O papel

O `auth-service` responde uma pergunta: **quem é você, e pode entrar no backoffice?** Ele guarda os usuários e suas senhas (só o hash), faz o login e emite o JWT. Publica a chave pública para os outros validarem o token. Não conhece autores nem artigos.

## 2. Requisitos e decisões

| # | Decisão | Motivo registrado no spec |
|---|---|---|
| D1 | FastAPI, PostgreSQL, SQLAlchemy 2 e Alembic | FastAPI foi escolha do time; PostgreSQL já era o banco do `content-service` |
| D2 | JWT assinado com **RS256** | é o único algoritmo que o middleware do `content-service` aceita, e permite validar só com a chave pública |
| D3 | um papel por usuário (`admin` ou `editor`), no claim `roles` | é o que o `content-service` já lê; evita modelar permissões que ninguém usa |
| D4 | sem refresh token, sem logout no servidor, sem API de usuários | escopo da primeira entrega; o único usuário vem do seed |
| D5 | token vale 8 horas, configurável | sem refresh, 1 h obrigaria o editor a entrar de novo no meio do trabalho |
| D6 | trocar o mock do Next.js fica para depois | mantém a entrega testável sozinha |

Dessas, D3, D5 e D6 são **escolhas de implementação**, e não pedidos de ninguém. O spec diz isso explicitamente.

## 3. O caminho de um login

```mermaid
sequenceDiagram
    participant C as Cliente
    participant API as api/auth.py
    participant L as LoginAttemptLimiter
    participant S as authenticate
    participant DB as PostgreSQL
    participant T as TokenService

    C->>API: POST /v1/auth/login
    API->>L: o e-mail esta bloqueado?
    alt bloqueado
        L-->>API: segundos restantes
        API-->>C: 429 + Retry-After
    else livre
        API->>S: e-mail e senha
        S->>DB: busca por lower do e-mail
        alt nao existe
            S->>S: gasta o mesmo tempo com um hash falso
            S-->>API: InvalidCredentialsError
        else existe
            S->>S: confere a senha e depois is_active
            S-->>API: usuario ou InvalidCredentialsError
        end
        API->>L: registra falha ou zera o contador
        API->>T: emite o JWT
        API-->>C: 200 access_token e expires_in
    end
```

A estrutura em camadas segue a pasta `app/`: `config` (variáveis de ambiente), `database` e `models`, `security` (senhas, tokens, limitador), `services/authentication` (a regra), `api` (HTTP) e `main` (monta tudo).

## 4. Os conceitos, um a um

### 4.1 Senha: nunca em texto, sempre com hash lento

O serviço usa **Argon2id** (biblioteca `argon2-cffi`). Um hash de senha é lento *de propósito*: se o banco vazar, o atacante gasta muito tempo para testar cada palpite. `verify` devolve `False` quando a senha não confere, em vez de lançar exceção, o que evita usar exceção como fluxo normal.

### 4.2 A mesma resposta para três erros

E-mail inexistente, senha errada e usuário inativo devolvem **a mesma resposta 401, com a mesma mensagem**. Se a mensagem fosse diferente, um atacante poderia descobrir quais e-mails têm conta.

Só a mensagem não basta: **o tempo de resposta também vaza informação**. Para e-mail inexistente, o código calcula um hash falso (`verify_dummy`) para gastar o mesmo tempo de um login real. Também a senha é conferida *antes* de olhar `is_active`, pela mesma razão.

### 4.3 RS256 e JWKS

Com um segredo compartilhado (HS256), quem valida o token também poderia criar um. Com **RS256**, só o `auth-service` tem a chave privada, e os outros recebem a pública, que não permite forjar nada. O endpoint `GET /.well-known/jwks.json` publica essa chave, com `Cache-Control: public, max-age=300`. O `kid` do token é o SHA-256 da chave pública, para o cliente achar a chave certa quando houver mais de uma.

### 4.4 Configuração que falha cedo

Variável obrigatória ausente, vazia ou com o valor `CHANGE_ME` **impede o serviço de subir**. A chave privada é lida e validada na inicialização (precisa ser RSA com pelo menos 2048 bits). Falhar na subida transforma um erro silencioso, que só apareceria no primeiro login real, em um erro visível no deploy.

### 4.5 Seed com trava

O usuário administrador inicial vem de um comando (`python -m app.cli seed`). Ele só roda com `SEED_ENABLED=true` e `APP_ENV` igual a `local` ou `development`, e repeti-lo não duplica o usuário.

## 5. Fechando as perguntas Q1 e Q2

O spec deixou duas perguntas em aberto (Aula 1). As respostas ficaram assim:

**Q2, validade do token:** continua em **8 horas**, configurável. Reavaliar quando houver refresh token.

**Q1, limite de tentativas de login:**

| Decisão | Motivo |
|---|---|
| Limite **por e-mail**, e não por IP | o único cliente é o BFF, então todo login chega do mesmo IP; um limite por IP bloquearia todos os editores de uma vez |
| 5 falhas em 15 minutos | tolera erros de digitação de uma pessoa real e limita um chute online a 5 tentativas por quarto de hora por e-mail |
| Contador **em memória** | simples e suficiente com uma instância; o banco só se justifica com várias |
| Verificar o limite **antes** de calcular o hash | um e-mail bloqueado não gasta processamento do Argon2 |
| Vale também para e-mail inexistente | assim um `429` não revela se a conta existe |
| Máximo de 10.000 e-mails guardados | evita que um atacante enchendo o contador com e-mails aleatórios esgote a memória |
| Resposta `429` com `Retry-After` | é o padrão HTTP para "tente de novo daqui a X segundos" |

**Custos aceitos, registrados no spec:**

- Quem conhece o e-mail de um editor pode **bloqueá-lo de propósito** por 15 minutos (negação de serviço dirigida).
- O contador some quando o serviço reinicia, e com várias instâncias cada uma conta separado.
- Pedidos simultâneos podem passar um pouco do limite, porque conferir e registrar não é uma operação atômica.

## 6. O que deu errado (e o que ensinou)

| O que aconteceu | Lição |
|---|---|
| Os testes passavam, mas `alembic upgrade head` falhava fora do `pytest` com `No module named 'app'`. O `pytest` configurava o caminho de importação; o comando do Alembic não | **Teste verde não é sistema funcionando.** O problema só apareceu ao rodar o servidor de verdade |
| O handler de erro 500 devolvia a resposta e **não registrava a exceção** | todo erro engolido precisa deixar rastro no log |
| O seed dizia que não tinha criado o usuário, embora criasse. `rowcount` não é confiável num `INSERT` feito pelo ORM; passou a usar `RETURNING` | verifique a premissa antes de culpar o dado |
| Mensagens de 404 e 405 saíam em inglês | consistência de idioma também é requisito |

## 7. O que foi verificado e o que não foi

**Verificado:**

- 82 testes (`pytest`) contra PostgreSQL real, incluindo o ciclo `alembic downgrade base` e `upgrade head`.
- Servidor real com `uvicorn`: health, JWKS, login válido, senha errada, e-mail inexistente, JSON inválido, e-mail com maiúsculas e espaços, e o `429` na sexta tentativa.
- O token foi conferido **fora do Python, com OpenSSL**: assinatura válida, e `Verification failure` num token adulterado.

**Não verificado:**

- O middleware PHP do `content-service` aceitando um token real emitido por este serviço. A equivalência foi mostrada só por OpenSSL.
- O limite de tentativas com **duas instâncias** do serviço.
- Um `403` com token real (o serviço só emite papéis `admin` e `editor`; o `403` está coberto por teste com token assinado no próprio teste).

## Exercícios

1. Em `authenticate`, apague a chamada a `verify_dummy` e rode `pytest tests/test_login.py`. Qual teste falha e o que ele protege?
2. Por que o limitador usa o e-mail **normalizado** (minúsculas, sem espaços) como chave? O que um atacante faria se usasse a chave sem normalizar?
3. Decodifique o miolo de um token (é base64url). Que informações você enxerga sem a chave? O que impede de trocar `roles` para `admin`?
4. Proponha como mover o contador para o banco. Que problemas de concorrência aparecem?
5. O limite por e-mail permite negação de serviço dirigida. Que mitigação você adicionaria sem abrir mão do limite?

Mais experimentos guiados estão no [guia de leitura](../../guia-de-leitura.md), Bloco A.

**Próxima aula:** [o author-service](04-author-service.md).
