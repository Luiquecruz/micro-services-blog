import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function getRequiredTestEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(
      `Variável de ambiente obrigatória "${name}" deve estar definida para executar os testes E2E.`,
    );
  }
  return value;
}

function attachCleanErrorGuards(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });

  return () => {
    expect(pageErrors, "Erros de runtime na página").toEqual([]);
    expect(consoleErrors, "Erros no console").toEqual([]);
  };
}

async function runWcagAudit(page: Page, contextLabel: string) {
  await page.evaluate(async () => {
    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "instant",
    });
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    window.scrollTo({ top: 0, behavior: "instant" });
    await new Promise((resolve) => window.setTimeout(resolve, 60));
  });

  await expect(page.locator('[data-reveal="pending"]')).toHaveCount(0);

  await page.evaluate(async () => {
    // Scroll-driven animations (e.g. the reading progress bar) only finish at the end of the scroll, never at the top.
    const animations = document
      .getAnimations()
      .filter((animation) => animation.timeline instanceof DocumentTimeline);
    await Promise.all(
      animations.map((animation) => animation.finished.catch(() => undefined)),
    );
  });

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  expect(
    results.violations,
    `Violações WCAG em ${contextLabel}: ${JSON.stringify(results.violations, null, 2)}`,
  ).toEqual([]);
}

async function signInAsMockAdmin(page: Page) {
  await page.goto("/admin/login");
  await page
    .getByLabel("E-mail de acesso")
    .fill(getRequiredTestEnv("MOCK_ADMIN_EMAIL"));
  await page
    .getByLabel("Senha", { exact: true })
    .fill(getRequiredTestEnv("MOCK_ADMIN_PASSWORD"));
  await page.getByRole("button", { name: "Entrar no backoffice" }).click();
  await expect(page).toHaveURL(/\/admin\/authors$/);
}

test.describe("Acessibilidade WCAG 2.2 AA, Navegação por Teclado e Motion", () => {
  test("Auditoria Axe WCAG 2.2 AA sem violações nas páginas públicas e interações editoriais", async ({
    page,
  }) => {
    const assertClean = attachCleanErrorGuards(page);

    // 1. Homepage do Blog + skip link por teclado + filtro de editoria
    await page.goto("/");
    await runWcagAudit(page, "Blog Home (/)");

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", {
      name: "Pular para o conteúdo principal",
    });
    await expect(skipLink).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#conteudo-principal")).toBeFocused();

    const operacoesBtn = page.getByRole("button", { name: "Operações" });
    await operacoesBtn.focus();
    await page.keyboard.press("Enter");
    await expect(operacoesBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1 artigo publicado em Operações.")).toBeVisible();
    await page.getByRole("button", { name: "Todas" }).click();

    // 2. Artigo + controles de leitura e barra de progresso
    await page.goto("/articles/separando-identidade-e-autoria-editorial");
    await runWcagAudit(page, "Página de Artigo (/articles/[slug])");

    const textScaleButton = page.getByRole("button", {
      name: /Ampliar texto/i,
    });
    await expect(textScaleButton).toHaveAttribute("aria-pressed", "false");
    await textScaleButton.click();
    await expect(
      page.getByRole("button", { name: /Texto ampliado/i }),
    ).toHaveAttribute("aria-pressed", "true");

    const copyButton = page.getByRole("button", { name: "Copiar link" });
    await copyButton.click();
    await expect(
      page.getByRole("button", { name: "Link copiado" }),
    ).toBeVisible();

    // 3. Perfil público de autor
    await page.goto("/authors/ana-silva");
    await runWcagAudit(page, "Perfil de Autor (/authors/ana-silva)");

    assertClean();
  });

  test("Auditoria Axe WCAG 2.2 AA e navegação por teclado no Backoffice + <dialog>", async ({
    page,
  }) => {
    const assertClean = attachCleanErrorGuards(page);

    await page.goto("/admin/login");
    await runWcagAudit(page, "Login Backoffice (/admin/login)");

    await signInAsMockAdmin(page);
    await runWcagAudit(page, "Backoffice Autores (/admin/authors)");

    // Abrir <dialog> nativo de confirmação, auditar e fechar via Escape devolvendo foco
    const toggleBtn = page.getByRole("button", { name: /Inativar Ana Silva/i });
    await toggleBtn.click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Cancelar" }),
    ).toBeFocused();
    await runWcagAudit(page, "Modal nativo de confirmação (/admin/authors)");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(toggleBtn).toBeFocused();

    await page.getByRole("link", { name: "Artigos", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/articles$/);
    await runWcagAudit(page, "Backoffice Artigos (/admin/articles)");

    assertClean();
  });

  test("Respeita prefers-reduced-motion: reduce mantendo todo conteúdo visível e interativo", async ({
    page,
  }) => {
    const assertClean = attachCleanErrorGuards(page);
    await page.emulateMedia({ reducedMotion: "reduce" });

    await page.goto("/");
    const revealCount = await page.locator(".editorial-reveal").count();
    expect(revealCount).toBeGreaterThan(0);

    const opacities = await page
      .locator(".editorial-reveal")
      .evaluateAll((els) =>
        els.map((el) => window.getComputedStyle(el).opacity),
      );
    for (const opacity of opacities) {
      expect(opacity).toBe("1");
    }

    await page.getByRole("button", { name: "Operações" }).click();
    await expect(page.getByText("1 artigo publicado em Operações.")).toBeVisible();

    assertClean();
  });
});
