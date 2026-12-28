import { expect, test } from "@playwright/test";

test.describe("Offers", () => {
  test("home page separates the ready product from custom work", async ({ page }) => {
    await page.goto("/");
    const offers = page.getByRole("region", {
      name: "מוצר מוכן, או מערכת שנבנית בשבילכם?",
    });

    await expect(offers.getByRole("link", { name: /לאתר של SolQ/ })).toHaveAttribute(
      "href",
      /^https:\/\/www\.solq\.co\.il\/\?utm_source=systemize/
    );
    await offers.getByRole("link", { name: "דוגמה: ניהול חוזי שירות" }).click();
    await expect(page).toHaveURL("/service-contracts");
  });

  test("service-contracts page labels its demo and names itself in WhatsApp", async ({
    page,
  }) => {
    await page.goto("/service-contracts");

    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByText("DEMO", { exact: true })).toBeVisible();

    const href = await page
      .getByRole("link", { name: /לשיחת מיפוי ללא עלות בוואטסאפ/ })
      .first()
      .getAttribute("href");
    expect(new URL(href ?? "").searchParams.get("text")).toContain("חוזי שירות");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      /\/service-contracts$/
    );
  });
});
