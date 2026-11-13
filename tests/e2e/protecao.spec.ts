import { expect, test } from "@playwright/test";

test.describe("sem sessão", () => {
  for (const rota of ["/", "/reserva", "/gastos", "/importar", "/ajustes"]) {
    test(`${rota} volta para /entrar`, async ({ page }) => {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/entrar/);
      await expect(page.getByRole("button", { name: "Entrar com Google" })).toBeVisible();
    });
  }

  test("guarda a página pedida para voltar depois do login", async ({ page }) => {
    await page.goto("/gastos");
    await expect(page).toHaveURL(/\/entrar\?next=%2Fgastos$/);
  });

  test("/api responde 401 em JSON", async ({ request }) => {
    for (const rota of ["/api/transacoes", "/api/resumo?mes=2026-10", "/api/reserva", "/api"]) {
      const res = await request.get(rota, { maxRedirects: 0 });
      expect(res.status(), rota).toBe(401);
      expect(await res.json()).toEqual({ erro: "não autenticado" });
    }
  });

  test("callback sem código não loga", async ({ page }) => {
    await page.goto("/auth/callback");
    await expect(page).toHaveURL(/\/entrar\?erro=link-invalido/);
    await expect(page.getByRole("alert").filter({ hasText: "expirou" })).toBeVisible();
  });
});
