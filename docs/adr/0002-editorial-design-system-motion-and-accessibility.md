# ADR-0002: Sistema Visual Editorial, Motion Otimizado e Acessibilidade WCAG 2.2 AA

- **Status:** Aceito
- **Data:** 2026-12-16
- **Escopo:** `apps/web/src/app/globals.css`, componentes de `src/components/blog/` e `src/components/admin/`
- **Referências:** `.impeccable/config.json`, `apps/web/e2e/accessibility-and-motion.spec.ts`

## Contexto

O blog público é uma superfície voltada à leitura (*Read mode*) que demanda personalidade editorial refinada, clareza tipográfica e interações discretas sem sacrificar desempenho nem acessibilidade. Ao mesmo tempo, o backoffice (*Operate mode*) exige alta legibilidade, previsibilidade de foco, modais seguros e tabelas adaptáveis em telas pequenas.

## Decisões

### 1. Direção Visual *Editorial Ink & Paper* e Tipografia
- Paleta quente de alto contraste em `apps/web/src/app/globals.css`:
  - Papel (`--bg-paper: #faf8f5`), superfície (`--bg-surface: #ffffff`), tinta primária (`--ink-primary: #181715`), secundária (`--ink-secondary: #5c5852`) e atenuada (`--ink-muted: #635e57`).
  - Acento terracota (`--accent: #a63a23`, hover `#8d301c`) e semântica de alerta (`--status-warning: #7d4f0e`), calibrados para manter razão de contraste >= 4.5:1 (WCAG AA) inclusive em textos pequenos e badges.
- Fontes carregadas via `next/font/google` em `src/app/layout.tsx`:
  - `Newsreader` para títulos editoriais (`--font-serif`).
  - `Plus Jakarta Sans` para leitura e interface (`--font-sans`).
  - `JetBrains Mono` para slugs e identificadores técnicos (`--font-mono`).
- Proibições estruturais seguidas com apoio do detector **Impeccable**: ausência de kickers/eyebrows acima de títulos, ausência de números decorativos de seção, ausência de bordas unilaterais em cartões arredondados e uso exclusivo de ícones vetoriais consistentes (`lucide-react` com `aria-hidden="true"`).

### 2. Motion Editorial Otimizado no Compositor
- Todas as animações utilizam exclusivamente propriedades compostas pela GPU (`transform`, `opacity`, `clip-path`) com curvas de desaceleração suaves (`--ease-luxury: cubic-bezier(0.22, 1, 0.36, 1)` e `--ease-arrive: cubic-bezier(0.16, 1, 0.3, 1)`).
- **Chegada acima da dobra:** `.luxury-arrive` utiliza `@keyframes` rápidos (`360ms–400ms`) dentro de `@media (prefers-reduced-motion: no-preference)`.
- **Revelação sob rolagem (`EditorialReveal`):** inicializa em estado visível no SSR (`data-reveal="ready"`) para nunca ocultar conteúdo sem JavaScript; no cliente, apenas elementos inicialmente abaixo da dobra entram em `pending` e são revelados uma única vez via `IntersectionObserver`.
- **Spotlight em destaque (`SpotlightCard`):** atualiza `--mx`/`--my` via `requestAnimationFrame` apenas em ponteiros finos (`pointerType === "mouse"`), mutando o DOM diretamente via `ref` sem disparar re-renders React.
- **Hover estável:** em cartões clicáveis (`.editorial-card`), a área interativa permanece fixa enquanto apenas o elemento interno (`.editorial-card-inner`) aplica `translate3d(0, -2px, 0)` e sombra suave.
- **Progresso de leitura (`ReadingProgressBar`):** usa CSS Scroll-Driven Animation (`animation-timeline: scroll(root)`) quando suportado pelo navegador, com fallback passivo por `requestAnimationFrame`.
- **Respeito a `prefers-reduced-motion: reduce`:** não usa hacks globais (`0.01ms`); remove deslocamentos espaciais mantendo transições de cor/estado legíveis e conteúdo sempre em `opacity: 1`.

### 3. Elementos Interativos e Acessibilidade (WCAG 2.2 AA)
- **Skip links e landmarks:** link `"Pular para o conteúdo principal"` (`.skip-link`) nos layouts do blog e do backoffice direcionando foco para `<main id="conteudo-principal" tabIndex={-1}>`.
- **Controles de leitura e filtro:**
  - `EditorialArticleFeed` permite filtrar artigos publicados por editoria usando `<button aria-pressed>` e contagem anunciada via `aria-live="polite"`.
  - `ArticleBodyReader` oferece alternância entre texto padrão/ampliado (`aria-pressed`) e cópia do link com confirmação em região `aria-live="polite"`.
- **Padrões nativos da plataforma (Modern Web Guidance):**
  - Confirmação de ativação/inativação no backoffice usa `<dialog>` nativo via `showModal()` (sem `role="dialog"`/`aria-modal` redundantes), botão seguro com `autoFocus`, `@starting-style` + `transition-behavior: allow-discrete` e `overscroll-behavior: contain`.
  - Tabelas administrativas usam `<table>` semântico (`<caption>`, `<th scope="col">`, `<th scope="row">`), região rolável com `tabIndex={0}` e transformação em cartões via `@container (width < 640px)`.
  - Links e botões repetidos em linhas de tabela incluem `<span className="sr-only">` com o nome do item para desambiguação em leitores de tela.
  - Formulários vinculam instruções e mensagens de erro via `aria-describedby` e `aria-invalid`, com `autocomplete` apropriado no login (`username`, `current-password`).

## Verificação Contínua

- Suíte E2E dedicada em `apps/web/e2e/accessibility-and-motion.spec.ts` executada com Playwright em modo headed e `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`), exigindo **0 violações** em todas as páginas públicas, login, tabelas administrativas e modal `<dialog>` aberto, além de testes de teclado (`Tab`, `Enter`, `Escape`) e `prefers-reduced-motion: reduce`.
