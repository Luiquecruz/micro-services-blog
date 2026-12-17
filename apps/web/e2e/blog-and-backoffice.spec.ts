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

function attachErrorCollectors(
  page: Page,
  options: { allowedHttpErrorStatuses?: number[] } = {},
) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const allowedStatuses = options.allowedHttpErrorStatuses ?? [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      const isAllowedHttpStatus = allowedStatuses.some((status) =>
        text.includes(`status of ${status}`),
      );
      if (isAllowedHttpStatus) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  return {
    assertClean() {
      expect(pageErrors, "Erros de runtime na página").toEqual([]);
      expect(consoleErrors, "Erros no console do navegador").toEqual([]);
    },
  };
}

async function signInAsMockAdmin(page: Page) {
  const email = getRequiredTestEnv("MOCK_ADMIN_EMAIL");
  const password = getRequiredTestEnv("MOCK_ADMIN_PASSWORD");

  await page.goto("/admin/login");
  await page.getByLabel("E-mail de acesso").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar no backoffice" }).click();
  await expect(page).toHaveURL(/\/admin\/authors$/);
}

test.describe.serial("Blog público e Backoffice Editorial", () => {
  test("Blog público renderiza artigos, perfis ativos e oculta autor inativo", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page, {
      allowedHttpErrorStatuses: [404],
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: /Ensaios sobre arquitetura distribuída/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: /Separando identidade de acesso de autoria editorial/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: /Contratos gRPC em lote para eliminar N\+1/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: /Preservando referências históricas em artigos|Preservando referências históricas quando perfis editoriais são encerrados/i,
      }),
    ).toBeVisible();

    // Artigo de autor ativo (Ana Silva) linka para perfil público
    await page
      .getByRole("link", {
        name: /Separando identidade de acesso de autoria editorial/i,
      })
      .click();
    await expect(page).toHaveURL(
      /\/articles\/separando-identidade-e-autoria-editorial$/,
    );

    const anaLink = page
      .getByRole("link", { name: "Ana Silva" })
      .first();
    await expect(anaLink).toBeVisible();
    await anaLink.click();
    await expect(page).toHaveURL(/\/authors\/ana-silva$/);
    await expect(page.getByRole("heading", { name: "Ana Silva" })).toBeVisible();
    await expect(page.getByText("Artigos publicados (1)")).toBeVisible();

    // Autor ativo sem bio/avatar (Bruno Costa)
    await page.goto("/authors/bruno-costa");
    await expect(
      page.getByRole("heading", { name: "Bruno Costa" }),
    ).toBeVisible();
    await expect(
      page.getByText("Biografia pública não informada."),
    ).toBeVisible();

    // Autor ativo sem artigos (Carla Mendes)
    await page.goto("/authors/carla-mendes");
    await expect(
      page.getByRole("heading", { name: "Carla Mendes" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Este autor ainda não possui artigos publicados neste caderno.",
      ),
    ).toBeVisible();

    // Autor inativo (Diego Ferreira) retorna 404 na rota pública
    const inactiveAuthorResponse = await page.goto("/authors/diego-ferreira");
    expect(inactiveAuthorResponse?.status()).toBe(404);
    await expect(page.getByText(/Página não encontrada/i)).toBeVisible();

    // Artigo publicado de autor inativo exibe nome sem link para /authors/diego-ferreira
    await page.goto("/articles/preservando-referencias-historicas-em-artigos");
    await expect(page.getByText("Diego Ferreira").first()).toBeVisible();
    await expect(
      page.locator('a[href="/authors/diego-ferreira"]'),
    ).toHaveCount(0);

    errors.assertClean();
  });

  test("Proteção de rota administrativa e fluxo de login mocado", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page, {
      allowedHttpErrorStatuses: [401],
    });
    const email = getRequiredTestEnv("MOCK_ADMIN_EMAIL");
    const password = getRequiredTestEnv("MOCK_ADMIN_PASSWORD");

    // Usuário não autenticado é redirecionado para /admin/login
    await page.goto("/admin/authors");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // Credencial inválida mostra erro claro e permanece no login
    await page.getByLabel("E-mail de acesso").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("invalid-attempt-value");
    await page.getByRole("button", { name: "Entrar no backoffice" }).click();
    await expect(
      page.locator('form [role="alert"]'),
    ).toContainText(/E-mail ou senha inválidos/i);
    await expect(page).toHaveURL(/\/admin\/login$/);

    // Login válido autentica e redireciona para /admin/authors
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar no backoffice" }).click();
    await expect(page).toHaveURL(/\/admin\/authors$/);
    await expect(page.getByText(email)).toBeVisible();

    errors.assertClean();
  });

  test("Backoffice de autores: filtro, criação, conflito de slug, edição e toggle via dialog", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page, {
      allowedHttpErrorStatuses: [409],
    });
    await signInAsMockAdmin(page);

    // Busca por nome
    const searchInput = page.getByLabel("Buscar autores por nome ou slug");
    await searchInput.fill("Ana");
    await expect(
      page.getByRole("rowheader", { name: /Ana Silva/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("rowheader", { name: /Bruno Costa/ }),
    ).toHaveCount(0);

    await searchInput.fill("");
    await expect(
      page.getByRole("rowheader", { name: /Bruno Costa/ }),
    ).toBeVisible();

    // Filtro por status inativo
    await page.getByLabel("Status").selectOption("inactive");
    await expect(
      page.getByRole("rowheader", { name: /Diego Ferreira/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("rowheader", { name: /Ana Silva/ }),
    ).toHaveCount(0);
    await page.getByLabel("Status").selectOption("all");

    // Criar novo autor
    await page.getByRole("link", { name: "Novo autor" }).click();
    await expect(page).toHaveURL(/\/admin\/authors\/new$/);
    await page.getByLabel("Nome público").fill("Elena Ramos");
    await expect(page.getByLabel("Slug público")).toHaveValue("elena-ramos");
    await page
      .getByLabel("Biografia pública (opcional)")
      .fill("Especialista em resiliência e arquitetura de borda.");
    await page.getByRole("button", { name: "Cadastrar autor" }).click();
    await expect(page).toHaveURL(/\/admin\/authors$/);
    await expect(
      page.getByRole("rowheader", { name: /Elena Ramos/ }),
    ).toBeVisible();

    // Tentar criar com slug duplicado -> 409 Conflict exibido na UI
    await page.getByRole("link", { name: "Novo autor" }).click();
    await page.getByLabel("Nome público").fill("Elena Duplicada");
    await page.getByLabel("Slug público").fill("elena-ramos");
    await page.getByRole("button", { name: "Cadastrar autor" }).click();
    await expect(
      page.locator('form [role="alert"]'),
    ).toContainText(/Já existe um autor cadastrado com este slug/i);

    // Voltar e editar Elena Ramos
    await page.getByRole("link", { name: "Cancelar" }).click();
    await expect(page).toHaveURL(/\/admin\/authors$/);

    const elenaRow = page.locator("tr", { hasText: "Elena Ramos" });
    await elenaRow.getByRole("link", { name: "Editar" }).click();
    await expect(page).toHaveURL(/\/admin\/authors\/.+$/);
    await page.getByLabel("Nome público").fill("Elena Ramos Silva");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page).toHaveURL(/\/admin\/authors$/);
    await expect(
      page.getByRole("rowheader", { name: /Elena Ramos Silva/ }),
    ).toBeVisible();

    // Inativar via <dialog> nativo de confirmação
    const updatedRow = page.locator("tr", { hasText: "Elena Ramos Silva" });
    await updatedRow.getByRole("button", { name: "Inativar" }).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmar inativação" }).click();
    await expect(
      updatedRow.getByText("Inativo", { exact: true }),
    ).toBeVisible();

    // Reativar via <dialog> nativo de confirmação
    await updatedRow.getByRole("button", { name: "Ativar" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Confirmar ativação" }).click();
    await expect(
      updatedRow.getByText("Ativo", { exact: true }),
    ).toBeVisible();

    errors.assertClean();
  });

  test("Backoffice de artigos: bloqueio de rascunho com autor inativo, edição histórica e logout", async ({
    page,
  }) => {
    const errors = attachErrorCollectors(page);
    await signInAsMockAdmin(page);

    await page.getByRole("link", { name: "Artigos", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/articles$/);

    // Rascunho com autor inativo (Diego Ferreira)
    const inactiveDraftRow = page.locator("tr", {
      hasText: "Notas sobre backpressure e filas em pipelines de indexação",
    });
    await inactiveDraftRow.getByRole("link", { name: "Editar" }).click();
    await expect(
      page.getByText("Autor atual inativo (Diego Ferreira)"),
    ).toBeVisible();

    const publishButton = page.getByRole("button", { name: "Publicar" });
    await expect(publishButton).toBeDisabled();

    // Troca para autora ativa (Ana Silva) e publica
    await page
      .getByLabel("Autor responsável")
      .selectOption("11111111-1111-4111-8111-111111111101");
    await expect(publishButton).toBeEnabled();
    await publishButton.click();
    await expect(
      page.getByText("Artigo publicado com sucesso."),
    ).toBeVisible();

    // Artigo já publicado de Diego Ferreira permite salvar edição mantendo autor inativo
    await page.getByRole("link", { name: "Artigos", exact: true }).click();
    const publishedHistoricalRow = page.locator("tr", {
      hasText:
        "Preservando referências históricas quando perfis editoriais são encerrados",
    });
    await publishedHistoricalRow.getByRole("link", { name: "Editar" }).click();
    await expect(
      page.getByText("Autor histórico inativo (Diego Ferreira)"),
    ).toBeVisible();

    const saveChangesButton = page.getByRole("button", {
      name: "Salvar alterações",
    });
    await expect(saveChangesButton).toBeEnabled();
    await page
      .getByLabel("Resumo")
      .fill(
        "Por que exclusão lógica explícita supera deleção em cascata e preserva referências históricas.",
      );
    await saveChangesButton.click();
    await expect(
      page.getByText("Alterações salvas com sucesso."),
    ).toBeVisible();

    // Logout limpa sessão e volta a bloquear /admin/authors
    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    await page.goto("/admin/authors");
    await expect(page).toHaveURL(/\/admin\/login$/);

    errors.assertClean();
  });
});
