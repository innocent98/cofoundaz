import { test, expect, type Page } from "@playwright/test";
// Verbatim live captures (cofoundaz-api e2e/_captures/idea_coach/), for the coach the offer opens.
import coachStart201 from "../lib/api/__fixtures__/idea-coach/coach_start_201.json";
import getBriefWithCoach from "../lib/api/__fixtures__/idea-coach/get_brief_with_coach.json";

// The wizard follows PRD 01.6 (D-AUTH-5/7): 1 you, 2 startup + logo, 3 industry/model/stage,
// 4 goals, 5 invite team, 6 Kickoff Assessment (Start assessment / Do it later).
// "Do it later" then goes to the Idea Coach offer when D-IDEA-1 applies (stage idea or validation,
// or a one-liner under 12 words), and straight to the dashboard otherwise.
test.describe("Onboarding Flow", () => {
  test.beforeEach(async ({ page }) => {
    // Any API call a test does not mock answers 404, as it does in CI's production build (no dev proxy).
    // Registered first, so every specific route below wins over it. Without it a local dev run proxies
    // to staging, whose 401 for the placeholder token sends the page to /login.
    await page.route("**/api/v1/**", (route) =>
      route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "NOT_FOUND", message: "Not found.", field_errors: [] } }) })
    );
    // The session hint tells the app a cookie may exist; the refresh mock below then issues the token.
    await page.addInitScript(() => {
      window.localStorage.setItem("cf_session", "1");
    });
  });

  /** Mocks the onboarding API and walks the six steps up to "Do it later". */
  async function finishWizard(page: Page, opts: { stage: RegExp; description?: string }) {
    const raw = (step: number, completed = false) => ({
      data: { step, completed, pending_invite: false, founder_profile: {}, startup: {}, goals: [], invites: [] },
      meta: null,
    });
    let completed = false;

    await page.route("**/api/v1/auth/refresh", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { access_token: "placeholder-token", refresh_token: null, expires_in: 900 }, meta: null }) }));
    await page.route("**/api/v1/onboarding/state", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(raw(1, completed)) });
      } else {
        const patch = JSON.parse(route.request().postData() || "{}");
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(raw(patch.step ?? 1)) });
      }
    });
    await page.route("**/api/v1/onboarding/logo", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { logo_url: "https://example.com/logo.png" } }) })
    );
    await page.route("**/api/v1/onboarding/complete", async (route) => {
      completed = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { completed: true } }) });
    });

    await page.goto("/onboarding");

    await expect(page.getByRole("heading", { name: "First, about you" })).toBeVisible();
    await page.getByLabel("Full Name").fill("Test Founder");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Now, your startup" })).toBeVisible();
    await page.getByLabel("Startup Name").fill("Playwright Innovations");
    if (opts.description) await page.getByLabel("Short Description").fill(opts.description);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "What are you building?" })).toBeVisible();
    await page.getByLabel("Primary Industry").selectOption("Fintech");
    await page.getByRole("button", { name: "B2B (Business to Business)" }).click();
    await page.getByRole("button", { name: opts.stage }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "What do you want to get done first?" })).toBeVisible();
    await page.getByRole("button", { name: "Validate my idea" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Who is building this with you?" })).toBeVisible();
    await page.getByRole("button", { name: /Skip/ }).click();

    await expect(page.getByRole("heading", { name: "One last thing: your kickoff assessment" })).toBeVisible();
    await page.getByRole("button", { name: "Do it later" }).click();
  }

  const offerHeading = (page: Page) => page.getByRole("heading", { name: "Get your idea clear first (about 10 min)" });

  test("stage Idea: Do it later shows the Idea Coach offer; Skip lands on the dashboard", async ({ page }) => {
    let coachCalls = 0;
    await page.route("**/api/v1/idea-brief/coach", async (route) => {
      coachCalls += 1;
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(coachStart201) });
    });
    await finishWizard(page, { stage: /^Idea/ });

    await page.waitForURL("**/business-builder/idea-brief/coach?from=onboarding");
    await expect(offerHeading(page)).toBeVisible();
    // The offer creates nothing until the founder says yes.
    expect(coachCalls).toBe(0);

    await page.getByRole("link", { name: "Skip to my dashboard" }).click();
    await page.waitForURL("**/dashboard");
    expect(page.url()).toContain("/dashboard");
    expect(coachCalls).toBe(0);
  });

  test("short one-liner at a later stage: offer shown; Start with the coach opens the coach", async ({ page }) => {
    await page.route("**/api/v1/idea-brief/coach", (route) =>
      route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(coachStart201) })
    );
    await page.route("**/api/v1/idea-brief", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(getBriefWithCoach) })
    );
    await finishWizard(page, { stage: /^Growth/, description: "Placeholder: an app for market traders" });

    await page.waitForURL("**/business-builder/idea-brief/coach?from=onboarding");
    await expect(offerHeading(page)).toBeVisible();
    await page.getByRole("button", { name: "Start with the coach" }).click();
    await expect(page.getByText(coachStart201.data.messages[0].content)).toBeVisible();
    await expect(offerHeading(page)).toHaveCount(0);
  });

  test("not qualifying (stage Growth, one-liner of 12+ words): Do it later lands on the dashboard", async ({ page }) => {
    await finishWizard(page, {
      stage: /^Growth/,
      description: "Placeholder: a payments app that lets market traders pay their suppliers and track every order in one place",
    });

    await page.waitForURL("**/dashboard");
    expect(page.url()).toContain("/dashboard");
    await expect(offerHeading(page)).toHaveCount(0);
  });
});
