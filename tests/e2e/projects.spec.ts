import { expect, test } from "@playwright/test";

test.describe("Projects", () => {
  test("lists every portfolio project and opens a detail page", async ({ page }) => {
    await page.goto("/projects");

    await expect(
      page.getByRole("heading", { level: 1, name: "הפרויקטים שלנו" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "שאלות נפוצות על הפרויקטים" })
    ).toBeVisible();

    // SolQ leads as the featured project; the other six are cards in the list.
    await expect(
      page.getByRole("link", { name: "לפרטים על SolQ" })
    ).toHaveAttribute("href", "/projects/solq");
    const projectLinks = page
      .getByRole("list", { name: "רשימת פרויקטים" })
      .getByRole("link");
    await expect(projectLinks).toHaveCount(6);

    await page.getByRole("link", { name: /FinQuest/ }).click();
    await expect(page).toHaveURL("/projects/finquest");
    await expect(
      page.getByRole("heading", { level: 1, name: "FinQuest" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "מה אפשר לעשות עם FinQuest?" })
    ).toBeVisible();
    const structuredData = page.locator('script#structured-data-project[type="application/ld+json"]');
    await expect.poll(() => structuredData.textContent()).toContain('"FAQPage"');
  });

  test("filters the projects by category with the keyboard-reachable radios", async ({
    page,
  }) => {
    await page.goto("/projects");
    const list = page.getByRole("list", { name: "רשימת פרויקטים" });

    await page.getByRole("radio", { name: "ניהול ופיננסים" }).check();
    await expect(list.getByRole("link")).toHaveCount(2);
    await expect(list.getByRole("link", { name: "FinQuest" })).toBeVisible();
    await expect(list.getByRole("link", { name: "עוגן" })).toBeVisible();
    await expect(page.getByRole("link", { name: "לפרטים על SolQ" })).toBeHidden();

    await page.getByRole("radio", { name: "הכל" }).check();
    await expect(list.getByRole("link")).toHaveCount(6);
    await expect(page.getByRole("link", { name: "לפרטים על SolQ" })).toBeVisible();
  });

  test("keeps the primary navigation minimal and routes clients through the portal", async ({
    page,
  }) => {
    await page.goto("/");

    const navigation = page.getByRole("navigation", { name: "ניווט ראשי" });
    await expect(navigation.getByRole("link")).toHaveCount(2);
    await expect(
      navigation.getByRole("link", {
        name: "פרויקטים",
      })
    ).toHaveAttribute("href", "/projects");
    await expect(
      navigation.getByRole("link", {
        name: "אזור אישי",
      })
    ).toHaveAttribute("href", "/portal");
  });
});
