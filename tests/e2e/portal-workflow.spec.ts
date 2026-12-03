import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  authenticatedPortalContext,
  portalE2EProjects,
  portalE2EUsers,
} from "./portal-auth-helper";

test.describe.serial("authenticated client journey", () => {
  test.skip(
    process.env.PORTAL_E2E !== "1",
    "Run with npm run test:e2e:portal so deterministic local auth fixtures exist."
  );

  test("owner mobile navigation uses a drawer and keeps every project area on screen", async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const ownerContext = await authenticatedPortalContext(
      browser,
      portalE2EUsers.owner,
      origin
    );

    try {
      const page = await ownerContext.newPage();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=overview`
      );

      const trigger = page.getByRole("button", { name: "החלפת פרויקט" });
      await expect(trigger).toBeVisible();
      await expect(page.locator(".admin-nav-desktop")).toBeHidden();
      await trigger.click();

      const drawer = page.getByRole("dialog", { name: "בחירת פרויקט" });
      await expect(drawer).toBeVisible();
      await expect(
        drawer.getByRole("link", { name: "E2E Project A, ליד חדש" })
      ).toHaveAttribute("aria-current", "page");

      const accessibility = await new AxeBuilder({ page }).include(".admin-nav-dialog").analyze();
      expect(accessibility.violations).toEqual([]);

      await page.keyboard.press("Escape");
      await expect(drawer).toHaveCount(0);
      await expect(trigger).toBeFocused();

      /*
       * Asserts the guarantee, not the technique. The old version pinned
       * `display: grid` with two columns, which is one way to keep seven areas
       * reachable — the underline row from the handoff is another. What must hold either
       * way: nothing scrolls sideways, and every tab is on screen and legible.
       */
      const tabLayout = await page.locator(".admin-project-tabs").evaluate((tabs) => {
        const links = [...tabs.querySelectorAll<HTMLElement>("a")];
        const bar = tabs.getBoundingClientRect();
        return {
          count: links.length,
          overflows: tabs.scrollWidth > tabs.clientWidth + 1,
          clipped: links.some((link) => link.scrollWidth > link.clientWidth + 1),
          offScreen: links.filter((link) => {
            const box = link.getBoundingClientRect();
            return box.left < bar.left - 1 || box.right > bar.right + 1;
          }).length,
        };
      });
      expect(tabLayout).toEqual({
        count: 7,
        overflows: false,
        clipped: false,
        offScreen: 0,
      });
    } finally {
      await ownerContext.close();
    }
  });

  test("owner build update is a focused mobile workspace", async ({ browser, baseURL }) => {
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const ownerContext = await authenticatedPortalContext(
      browser,
      portalE2EUsers.owner,
      origin
    );

    try {
      const page = await ownerContext.newPage();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/admin/projects/${portalE2EProjects.clientA}?tab=build`);

      await expect(page.locator(".admin-mobile-header")).toBeHidden();
      await expect(page.locator(".admin-mobile-bottom-nav")).toBeHidden();
      await expect(
        page.getByRole("heading", {
          name: "הדבק את פלט ה־AI, המערכת תבנה עדכון",
          level: 2,
        })
      ).toBeVisible();
      await expect(page.locator(".build-update-autofill")).toBeVisible();
      await expect(page.locator(".build-update-preview")).toBeVisible();
      await expect(page.locator(".build-update-publish-bar")).toBeVisible();

      const visibleTabs = await page
        .locator(".admin-project-tabs a:visible")
        .allTextContents();
      expect(visibleTabs).toEqual([
        "מסמכים",
        "עדכון ללקוח",
        "תשלומים",
        "היסטוריה",
      ]);

      const geometry = await page.locator(".admin-page").evaluate((screen) => ({
        overflows: screen.scrollWidth > screen.clientWidth + 1,
        publishBottom:
          screen.querySelector(".build-update-publish-bar")?.getBoundingClientRect().bottom ?? 0,
        viewportHeight: window.innerHeight,
      }));
      expect(geometry.overflows).toBe(false);
      expect(geometry.publishBottom).toBeLessThanOrEqual(geometry.viewportHeight + 1);

      const accessibility = await new AxeBuilder({ page })
        .include(".admin-page")
        .analyze();
      expect(accessibility.violations).toEqual([]);
    } finally {
      await ownerContext.close();
    }
  });

  /*
   * The five destinations of PRODUCT §12 were laid into a four-column track, so the fifth
   * tab wrapped onto a second row and the bar grew a phantom line over the content. The
   * assertion is on the rendered geometry rather than the column count, because any
   * future cause of a wrap — a longer label, a wider badge — is the same defect.
   */
  test("both bottom bars keep every destination on one row at phone widths", async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const [ownerContext, clientContext] = await Promise.all([
      authenticatedPortalContext(browser, portalE2EUsers.owner, origin),
      authenticatedPortalContext(browser, portalE2EUsers.clientA, origin),
    ]);

    async function rowsAndOverflow(page: import("@playwright/test").Page, selector: string) {
      return page.locator(selector).evaluate((bar) => {
        // Buttons count too: the console's project switcher opens a drawer rather than
        // navigating, and a wrap caused by it is the same defect as one caused by a link.
        const cells = [...bar.querySelectorAll<HTMLElement>(":scope > a, :scope > button")];
        return {
          items: cells.length,
          rows: new Set(cells.map((cell) => cell.getBoundingClientRect().top)).size,
          overflows: bar.scrollWidth > bar.clientWidth + 1,
          clipped: cells.some((cell) => cell.scrollWidth > cell.clientWidth + 1),
        };
      });
    }

    try {
      const clientPage = await clientContext.newPage();
      const ownerPage = await ownerContext.newPage();

      for (const width of [320, 360, 390]) {
        await clientPage.setViewportSize({ width, height: 844 });
        await clientPage.goto("/portal/documents");
        await expect(clientPage.locator(".portal-mobile-nav")).toBeVisible();
        expect(await rowsAndOverflow(clientPage, ".portal-mobile-nav"), `client @${width}`).toEqual({
          items: 5,
          rows: 1,
          overflows: false,
          clipped: false,
        });

        await ownerPage.setViewportSize({ width, height: 844 });
        await ownerPage.goto("/admin");
        await expect(ownerPage.locator(".admin-mobile-bottom-nav")).toBeVisible();
        expect(await rowsAndOverflow(ownerPage, ".admin-mobile-bottom-nav"), `owner @${width}`).toEqual({
          items: 5,
          rows: 1,
          overflows: false,
          clipped: false,
        });

        // Reaching a project must not depend on already being on one: the switcher used
        // to render only on project routes, which left the overview with no way in.
        await expect(
          ownerPage.locator(".admin-mobile-nav-projects")
        ).toBeVisible();
      }
    } finally {
      await Promise.all([ownerContext.close(), clientContext.close()]);
    }
  });

  test("client and owner complete intake, document, and payment gates", async ({
    browser,
    baseURL,
  }) => {
    test.slow();
    const origin = baseURL ?? "http://127.0.0.1:3000";
    const [ownerContext, clientContext] = await Promise.all([
      authenticatedPortalContext(browser, portalE2EUsers.owner, origin),
      authenticatedPortalContext(browser, portalE2EUsers.clientA, origin),
    ]);

    try {
      const ownerPage = await ownerContext.newPage();
      const clientPage = await clientContext.newPage();

      await ownerPage.goto("/admin/projects");
      await expect(
        ownerPage.getByRole("heading", { name: "פרויקטים", level: 1 })
      ).toBeVisible();
      await expect(
        ownerPage.getByRole("link", { name: "E2E Project A, ליד חדש" })
      ).toBeVisible();

      /*
       * A client who has never been here is shown the orientation instead of the
       * dashboard, exactly once. Everything after this line depends on it being behind
       * us, which makes it the right place to prove it can be finished.
       */
      await clientPage.goto("/portal");
      const orientation = clientPage.getByRole("button", {
        name: "דילוג",
      });
      if (await orientation.isVisible()) {
        await orientation.click();
      }
      await expect(
        clientPage.getByRole("heading", { name: /טוב לראות אותך/ })
      ).toBeVisible();

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}`
      );
      await expect(
        clientPage.getByRole("heading", { name: "E2E Project A" })
      ).toBeVisible();

      const deniedResponse = await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientB}`
      );
      expect(deniedResponse?.status()).toBe(404);

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}/discovery`
      );
      for (let step = 1; step <= 5; step += 1) {
        const visibleAnswers = clientPage.locator(
          ".intake-field:not([hidden]) textarea"
        );
        const count = await visibleAnswers.count();
        for (let index = 0; index < count; index += 1) {
          await visibleAnswers
            .nth(index)
            .fill(`תשובת E2E מפורטת לשלב ${step}, שדה ${index + 1}.`);
        }

        if (step < 5) {
          await clientPage
            .locator(
              '.intake-actions button[type="button"].portal-primary-action'
            )
            .click();
        }
      }

      await clientPage
        .locator('button[name="intent"][value="submit"]')
        .click();
      await expect(clientPage).toHaveURL(/notice=intake-submitted/);

      /*
       * The correction round trip. A change request has to reach the screen the client
       * actually opens, arrive with a note they can answer where they are reading it, and
       * come back as a submission the owner can see the answer to.
       */
      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=discovery`
      );
      await ownerPage
        .locator('textarea[name="reviewNote"]')
        .fill("חסר לנו מי מקבל את ההחלטה בפועל.");
      await ownerPage
        .locator('button[name="decision"][value="request_changes"]')
        .click();
      await expect(ownerPage).toHaveURL(/notice=review-saved/);

      await clientPage.goto("/portal");
      await expect(
        clientPage.getByRole("heading", { name: /ממתינ(ה|ות) לך/ })
      ).toBeVisible();

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}/discovery`
      );
      await expect(
        clientPage.getByText("חסר לנו מי מקבל את ההחלטה בפועל.")
      ).toBeVisible();
      await clientPage
        .locator("#intake-client-reply")
        .fill("המנכ״ל מחליט ומנהלת התפעול מאשרת.");
      await clientPage
        .locator('.intake-review button[name="intent"][value="submit"]')
        .click();
      await expect(clientPage).toHaveURL(/notice=intake-submitted/);

      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=discovery`
      );
      await expect(ownerPage.locator(".admin-client-reply")).toContainText(
        "מנהלת התפעול"
      );
      await ownerPage
        .locator('button[name="decision"][value="approve"]')
        .click();
      await expect(ownerPage).toHaveURL(/notice=review-saved/);

      /*
       * Nothing is published on the owner's side any more: approving the intake is the
       * whole handover, and the next thing that happens is the client picking a time out
       * of the standing availability.
       */
      await expect(
        ownerPage.getByText("הלקוח קובע את המועד בעצמו מתוך הזמינות הקבועה.")
      ).toBeVisible();

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}`
      );
      const bookingForm = clientPage.locator(
        'form.meeting-booking-form:has(input[name="startsAt"])'
      );
      await expect(bookingForm).toBeVisible();

      // A grid of times is the one screen in the journey a client has to operate rather
      // than read, so it is audited where it stands instead of on a static page.
      const bookingAudit = await new AxeBuilder({ page: clientPage })
        .include(".meeting-booking")
        .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
        .analyze();
      expect(bookingAudit.violations).toEqual([]);

      await bookingForm.locator("label.meeting-slot").first().click();
      await bookingForm.getByRole("button", { name: "קביעת הפגישה" }).click();
      await expect(clientPage).toHaveURL(/notice=meeting-booked/);
      await expect(
        clientPage.getByText("מכינים את קישור ה־Zoom")
      ).toBeVisible();

      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=discovery`
      );
      const completeMeetingForm = ownerPage
        .locator('input[name="slotId"]')
        .locator("xpath=ancestor::form");
      await completeMeetingForm.getByRole("button").click();
      await expect(ownerPage).toHaveURL(/notice=meeting-completed/);

      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=documents`
      );

      const documentForm = ownerPage.locator("form.document-editor");
      await expect(documentForm).toBeVisible();
      await documentForm
        .getByText("מילוי אוטומטי בעזרת ChatGPT", { exact: true })
        .click();
      await documentForm.locator("#document-autofill-payload").fill(
        JSON.stringify({
          schemaVersion: "systemize.introductory-summary.autofill.v1",
          title: "סיכום שיחת היכרות והצעה לאפיון ותכנון",
          currentSituation:
            "תוכן בדיקת E2E מפורט לשדה 1, עם החלטות, הנחות ותוצאה עסקית ברורה.",
          operationalFriction: "הזנה כפולה גורמת לעיכובים ולטעויות תפעוליות.",
          desiredOutcomes: "קיצור זמני טיפול ושיפור השקיפות עבור בעלי התפקידים.",
          scopeAndAssumptions:
            "עובדות שאושרו:\nקיימים שלושה סוגי משתמשים.\nהנחות עבודה:\nזמינות הממשק עדיין דורשת אימות.\nגבולות ההיקף:\nהתהליך המרכזי בלבד.\nנכלל בשלב הנוכחי:\nהמשתמשים, הנתונים וההרשאות בתהליך המרכזי.",
          openQuestions: "נדרש לאמת את הרשאות הגישה למערכת הקיימת.",
          discoveryIncludes: "מיפוי תהליכים, משתמשים, נתונים ואינטגרציות.",
          deliverables: "מסמך אפיון, חלופות פתרון ותכנית עבודה.",
          estimatedTimeline:
            "משך משוער:\nכשבועיים.\nתלות בלקוח:\nזמינות בעלי התפקידים וקבלת החומרים הנדרשים.",
          priceIls: 4500,
          paymentTerms: "תשלום מראש עם פתיחת שלב האפיון.",
          exclusions: "- פיתוח המערכת\n- רישיונות צד שלישי",
          validityDays: 14,
        })
      );
      await documentForm
        .getByRole("button", { name: "מילוי אוטומטי", exact: true })
        .click();
      await expect(
        documentForm.getByText("כל שדות המסמך מולאו", { exact: false })
      ).toBeVisible();
      await expect(documentForm.locator('input[name="priceIls"]')).toHaveValue(
        "4500"
      );
      await documentForm.getByRole("button", { name: /שמירת טיוטה/ }).click();
      await expect(ownerPage).toHaveURL(/notice=document-draft-saved/);
      expect(
        (await new AxeBuilder({ page: ownerPage }).analyze()).violations
      ).toEqual([]);

      const publishDocumentForm = ownerPage
        .locator('input[name="versionId"]')
        .locator("xpath=ancestor::form");
      await publishDocumentForm.getByRole("button", { name: /פרסום גרסה/ }).click();
      await expect(ownerPage).toHaveURL(/notice=document-published/);

      await clientPage.goto("/portal/documents");
      await expect(
        clientPage.getByRole("heading", {
          name: "סיכום שיחת היכרות והצעה לאפיון ותכנון",
        })
      ).toBeVisible();
      await clientPage.getByRole("link", { name: "צפייה במסמך" }).click();
      await expect(
        clientPage.getByText(
          "תוכן בדיקת E2E מפורט לשדה 1, עם החלטות, הנחות ותוצאה עסקית ברורה.",
          { exact: true }
        )
      ).toBeVisible();
      await expect(
        clientPage.getByText("עובדות שאושרו", { exact: true })
      ).toBeVisible();
      await expect(
        clientPage.getByText("הנחות שדורשות אימות", { exact: true })
      ).toBeVisible();
      expect(
        (await new AxeBuilder({ page: clientPage }).analyze()).violations
      ).toEqual([]);

      await clientPage.setViewportSize({ width: 390, height: 844 });
      expect(
        await clientPage.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
      await expect(
        clientPage.getByText("הצעה מסחרית", { exact: true })
      ).toBeVisible();

      await clientPage.emulateMedia({ media: "print" });
      await expect(clientPage.locator("article.project-document")).toBeVisible();
      await expect(clientPage.locator(".document-page-actions")).toBeHidden();
      expect(
        await clientPage
          .locator("article.project-document")
          .evaluate((element) => getComputedStyle(element).direction)
      ).toBe("rtl");
      await clientPage.emulateMedia({ media: "screen" });
      await clientPage.setViewportSize({ width: 1280, height: 720 });

      const pdfHref = await clientPage
        .getByRole("link", { name: "הורדת PDF" })
        .getAttribute("href");
      expect(pdfHref).toBeTruthy();
      const pdfResponse = await clientContext.request.get(pdfHref ?? "");
      expect(pdfResponse.status()).toBe(200);
      expect(pdfResponse.headers()["content-type"]).toContain(
        "application/pdf"
      );
      expect((await pdfResponse.body()).subarray(0, 4).toString()).toBe("%PDF");

      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=commercial`
      );
      const paymentForm = ownerPage
        .locator('input[name="amountIls"]')
        .locator("xpath=ancestor::form");
      await paymentForm.locator('input[name="amountIls"]').fill("1250");
      await paymentForm
        .locator('input[name="paymentUrl"]')
        .fill("https://payments.example.test/e2e");
      await paymentForm.getByRole("button").click();
      await expect(ownerPage).toHaveURL(/notice=payment-created/);

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}`
      );
      await expect(
        clientPage.locator('a[href="https://payments.example.test/e2e"]')
      ).toBeVisible();

      await ownerPage.goto(
        `/admin/projects/${portalE2EProjects.clientA}?tab=commercial`
      );
      const paymentReceivedForm = ownerPage
        .locator('input[name="paymentRequestId"]')
        .locator("xpath=ancestor::form");
      await paymentReceivedForm.getByRole("button").click();
      await expect(ownerPage).toHaveURL(/notice=payment-received/);
      const completedPaymentStep = ownerPage
        .locator(".admin-stepper")
        .getByRole("listitem")
        .filter({ hasText: "תשלום" });
      await expect(completedPaymentStep).toHaveAttribute(
        "data-state",
        "complete"
      );
      await expect(completedPaymentStep).toContainText("שולם");

      await clientPage.goto(
        `/portal/projects/${portalE2EProjects.clientA}`
      );
      await expect(
        clientPage.locator('a[href="https://payments.example.test/e2e"]')
      ).toHaveCount(0);

      await clientPage.goto("/admin");
      await expect(clientPage).toHaveURL(/\/portal$/);
    } finally {
      await Promise.all([ownerContext.close(), clientContext.close()]);
    }
  });
});
