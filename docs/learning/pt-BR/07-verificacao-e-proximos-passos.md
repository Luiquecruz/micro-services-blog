# Aula 7: como saber que funciona, e o que falta

**Objetivo de aprendizagem.** Ao final, você sabe distinguir "o teste passou" de "o sistema funciona", conhece as técnicas de verificação usadas neste projeto e consegue ler o estado real do trabalho: o que está provado, o que não está e o que vem depois.

[Índice do curso](../README.md) · Anterior: [Aula 6](06-web-bff.md)

---

## 1. Teste verde não é sistema funcionando

O erro mais caro desta construção foi pequeno. Os 66 testes do `auth-service` passavam, mas `alembic upgrade head` **falhava** fora do `pytest` (`No module named 'app'`). O `pytest` injetava o caminho de importação, e o comando do Alembic não. O login retornava `500` num servidor real. Só rodar o serviço de verdade revelou.

A lição se repete em outras formas neste projeto. Cada coluna abaixo é uma técnica que pega um tipo diferente de erro.

## 2. As técnicas usadas

| Técnica | O que pega | Exemplo neste projeto |
|---|---|---|
| **Teste automatizado contra PostgreSQL real** | regra de negócio, `CHECK`, índice único | os 82, 77 e 21 testes dos serviços; os `CHECK` rejeitaram dados inválidos dos próprios testes |
| **Rodar o processo de verdade** | erros de configuração, de ambiente, de migração | o `uvicorn` real revelou o `alembic` quebrado e o erro 500 sem log |
| **Cliente externo ao código** | divergência entre cliente e servidor | um cliente gRPC fora dos testes consultou o servidor Node; depois o gateway PHP fez o mesmo |
| **Verificar com outra ferramenta** | erro que o próprio código não enxerga | a assinatura do JWT conferida por OpenSSL, e não pela mesma biblioteca que a gerou |
| **Controle negativo** | teste que passa sem proteger nada | quebrar o mapeamento `''` para `null` de propósito e ver o teste certo falhar |
| **Rodar sem e com a mudança** | culpado errado | o teste de acessibilidade falhava 6 de 6 vezes nas duas versões, então os imports eram inocentes |
| **Ler o log, não só o resultado** | falha silenciosa | o log do gateway com os códigos gRPC 16 e 14 |

### O controle negativo merece destaque

Um teste só é útil se **falha quando a coisa que ele protege quebra**. A forma mais direta de saber: quebre a coisa. Dois resultados deste projeto:

- Ao apagar a chamada do hash falso do login, um teste falhou, e então ele de fato protege contra a diferença de tempo.
- Ao apagar a linha `slug = lower(slug)` do `CHECK`, **nenhum teste falhou**, porque o regex já cobria. Isso mostrou uma regra redundante, e não um teste fraco, mas só a quebra de propósito revelou.

## 3. O mapa do que está provado

Resumo consolidado, sem arredondar para cima:

| Área | Provado | Não provado |
|---|---|---|
| `auth-service` | 82 testes; servidor real; token conferido por OpenSSL; `429` no servidor real | middleware PHP com token real; limite com várias instâncias; `403` com token real |
| `author-service` | 77 testes; servidor real com JWT real (dois modos); cliente gRPC externo | concorrência do `PATCH`; carga; contêiner |
| `content-service` | 21 testes; gateway chamado contra o servidor real; `503` testado | publicação **de ponta a ponta por HTTP** com os dois serviços reais; execução contra PostgreSQL (os testes usam SQLite em memória) |
| `apps/web` | `tsc`, `eslint`, 5 testes do `auth-core`; E2E 7 de 7 **antes** do commit `63a4045` | E2E após esse commit; login real navegador até `auth-service`; Etapa 4 |
| Geral | — | CI (não existe); Docker Compose (não existe); TLS no gRPC |

## 4. Deriva da documentação

Um problema recorrente, e silencioso: **a documentação fica desatualizada** assim que o código muda. Durante este trabalho, o README, o spec e o guia de leitura chegaram a dizer, depois de mudanças, que "o cliente gRPC PHP não existe", que "o login não limita tentativas" e que "o `apps/web` usa autenticação mockada". Todas as três frases tinham sido verdadeiras e deixaram de ser.

Boas práticas que ajudaram:

- Ter uma seção "Estado da implementação" no spec, com **verificado** e **não verificado** lado a lado.
- Procurar com `grep` as afirmações antigas ("ainda não", "mockad", "A construir") depois de cada mudança relevante.
- Preferir frases que nomeiam o que foi medido ("82 testes") a adjetivos ("bem testado").

## 5. O que falta, em ordem de valor

| # | Item | Por quê | Tamanho |
|---|---|---|---|
| 1 | **Etapa 4:** ligar o BFF ao `author-service` e ao `content-service` | é o que falta para o produto funcionar de ponta a ponta | grande |
| 2 | Teste de **publicação de artigo de ponta a ponta** com os dois serviços reais | fecha a lacuna entre as duas provas parciais do gRPC | médio |
| 3 | **Docker Compose** com os três bancos e os serviços | hoje cada serviço sobe à mão; o Compose também permitiria testar em contêiner | médio |
| 4 | **CI** que rode as quatro suítes | nada roda automaticamente hoje | médio |
| 5 | **TLS ou mTLS** no gRPC | o token de serviço trafega em texto claro | médio |
| 6 | Tratar `INVALID_ARGUMENT` do gRPC como erro de entrada, e não como `503` | a resposta atual é enganosa | pequeno |
| 7 | Decidir o mínimo de PHP (`^8.3` ou `^8.4`) | o `composer.lock` já exige 8.4.1 ou mais | pequeno |
| 8 | Decidir se a leitura pública **degrada** em vez de devolver `503` | resiliência contra a queda do `author-service` | decisão de produto |
| 9 | Contador de login em banco, se houver várias instâncias | o contador em memória não é compartilhado | pequeno a médio |
| 10 | Refresh token e logout no servidor | um token vazado vale até 8 h | grande |

Os itens 6 e 7 são quase gratuitos e valem fazer logo. Os itens 8 e 10 dependem de decisão de produto, e não só de código.

## 6. Como seguir aprendendo

Uma forma de fixar o conteúdo é fazer o trabalho que falta, **começando pelo teste**:

1. Escreva o teste E2E de publicação (item 2 acima) antes de qualquer código novo. Ele vai falhar de um jeito informativo.
2. Faça-o passar subindo os dois serviços reais.
3. Quebre algo de propósito para confirmar que o teste protege.
4. Atualize o spec: mova o item de "não verificado" para "verificado", com a data.

## Exercícios

1. Escolha uma linha da tabela da seção 3 e escreva o teste ou a execução que a moveria de "não provado" para "provado". O que você precisaria subir?
2. Pense em um erro que **nenhuma** das técnicas da seção 2 pegaria. Que técnica nova pegaria?
3. Procure no repositório uma afirmação de documentação que você acha que ficou desatualizada. Como você verificaria?
4. Pegue o item 6 da seção 5 e implemente a mudança, começando por um teste que falha.

**Fim do curso.** Volte ao [índice](../README.md) ou ao [README do projeto](../../../README.md).
