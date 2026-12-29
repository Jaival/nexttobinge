import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { expect, test, type Page } from "@playwright/test";

// The path from visitor to sharing user, once, in a real browser. Everything
// finer-grained belongs in tests/, which is faster and needs no accounts.

const MOVIE = "/media/movie/438631";
const USER_EMAIL = process.env.E2E_CLERK_USER_EMAIL;

/**
 * The first page a browser context opens. Previews sit behind Vercel's login;
 * these parameters set a cookie that lets the context through. Parameters, not
 * Playwright's extraHTTPHeaders, which would send the secret to Clerk and TMDB
 * as well.
 */
function firstVisit(page: Page, path: string) {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const query = secret
    ? `?${new URLSearchParams({ "x-vercel-protection-bypass": secret, "x-vercel-set-bypass-cookie": "true" })}`
    : "";
  return page.goto(path + query);
}

async function saveMovieAsGuest(page: Page) {
  await firstVisit(page, MOVIE);
  await page.getByRole("button", { name: "Add to Watchlist" }).click();
  await expect(page.getByText(/^Saved "/)).toBeVisible();
}

test("a visitor can save a title without an account", async ({ page }) => {
  await saveMovieAsGuest(page);
  await page.goto("/watchlists");
  await expect(page.getByText("1 of 50 titles")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up to keep it" })).toBeVisible();
});

test("a title that doesn't exist is a 404", async ({ page }) => {
  expect((await firstVisit(page, "/media/movie/2147483647"))?.status()).toBe(404);
});

test.describe("signed in", () => {
  test.skip(!USER_EMAIL, "needs E2E_CLERK_USER_EMAIL and the Clerk development keys");
  test.beforeAll(() => clerkSetup());

  test("the guest list moves into the account, and a list can be shared and unshared", async ({ page, browser }) => {
    await saveMovieAsGuest(page);
    await clerk.signIn({ page, emailAddress: USER_EMAIL! });
    await page.goto("/watchlists");
    await expect(page.getByRole("link", { name: "My watchlist" })).toBeVisible();

    const name = `Smoke test ${Date.now()}`;
    await page.getByRole("button", { name: "New", exact: true }).click();
    await page.getByPlaceholder("e.g. Weekend binges").fill(name);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("link", { name }).click();
    await page.waitForURL(/\/watchlists\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop();

    const visitor = await browser.newContext();
    try {
      const visitorPage = await visitor.newPage();
      const visit = async () => (await firstVisit(visitorPage, `/lists/${id}`))?.status();
      expect(await visit()).toBe(404);

      await page.getByRole("button", { name: "Share" }).click();
      const publicLink = page.getByRole("switch", { name: "Public link" });
      await publicLink.click();
      await expect(publicLink).toBeChecked();
      expect(await visit()).toBe(200);
      await expect(visitorPage.getByRole("heading", { name })).toBeVisible();

      await publicLink.click();
      await expect(publicLink).not.toBeChecked();
      expect(await visit()).toBe(404);
    } finally {
      await visitor.close();
      await page.request.delete(`/api/watchlists/${id}`);
    }
  });
});
