import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { SEED_PASSWORD } from "./env.ts";

// One appointment, followed from request to cancellation. The steps share the
// database, so they run in order and each builds on the one before.
test.describe.configure({ mode: "serial" });

const newCustomer = {
  name: "Amar Hodžić",
  phone: "061 123 456",
  email: `amar.${Date.now()}@example.com`,
  password: "lozinka-za-test",
};
const seededCustomer = { email: "customer@urban-barbershop.local", password: SEED_PASSWORD };
const harun = { email: "harun@urban-barbershop.local", password: SEED_PASSWORD };

/** The slot booked in the first step, as the booking page names it. */
const slot = { date: "", time: "" };

/** Choice inputs are visually hidden radios inside a styled label: click the label, as a visitor would. */
const choose = (radio: Locator) => radio.locator("xpath=ancestor::label[1]").click();

async function logIn(browser: Browser, account: { email: string; password: string }) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/account");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Lozinka").fill(account.password);
  await page.getByRole("button", { name: "Prijavi se" }).click();
  await page.waitForURL((url) => url.pathname !== "/account");
  return page;
}

async function openHarunsDay(page: Page, date: string) {
  await page.goto("/book");
  await choose(page.getByRole("radio", { name: "Harun" }));
  await choose(page.locator(`input[name="day"][value="${date}"]`));
}

test("a new customer registers and requests an appointment", async ({ page }) => {
  // Booking needs an account: the booking page sends visitors to log in first.
  await page.goto("/book");
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("status")).toHaveText("Prijavite se ili napravite račun da zakažete termin.");

  await page.getByRole("tab", { name: "Registracija" }).click();
  await page.getByLabel("Ime i prezime").fill(newCustomer.name);
  await page.getByLabel("Telefon").fill(newCustomer.phone);
  await page.getByLabel("Email").fill(newCustomer.email);
  await page.getByLabel("Lozinka").fill(newCustomer.password);
  await page.getByRole("button", { name: "Napravi račun" }).click();

  // ...and brings them back to the booking page.
  await expect(page).toHaveURL(/\/book$/);
  await expect(page.getByRole("heading", { name: "Zakažite termin" })).toBeVisible();

  await choose(page.getByRole("radio", { name: "Harun" }));
  await choose(page.getByRole("radio", { name: /^Brada/ }));

  // The first open day after today, so every slot on it is still ahead.
  const day = page.getByRole("radiogroup", { name: "Dan" }).getByRole("radio", { disabled: false }).nth(1);
  slot.date = (await day.getAttribute("value"))!;
  await choose(day);

  const time = page.locator('input[name="time"]:not([disabled])').first();
  await expect(time).toBeAttached();
  slot.time = (await time.getAttribute("value"))!;
  await choose(time);

  const submit = page.getByRole("button", { name: "Zatraži termin" }).first();
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page.getByRole("heading", { name: "Termin zatražen" })).toBeVisible();
  await page.getByRole("link", { name: "Pogledaj moje termine" }).click();
  // The profile renders each status twice (phone and desktop layouts); only one is shown.
  await expect(page.getByText("Na čekanju").filter({ visible: true })).toBeVisible();
});

test("the requested slot is no longer offered to another customer", async ({ browser }) => {
  const page = await logIn(browser, seededCustomer);
  await openHarunsDay(page, slot.date);

  const taken = page.locator(`input[name="time"][value="${slot.time}"]`);
  await expect(taken).toBeDisabled();
  await expect(taken).toHaveAccessibleName(/zauzeto/);
});

test("the barber accepts the request and the customer sees it confirmed", async ({ browser }) => {
  const barber = await logIn(browser, harun);
  await expect(barber).toHaveURL(/\/barber$/);
  await barber.getByRole("tab", { name: /Zahtjevi/ }).click();

  const request = barber.getByRole("listitem").filter({ hasText: newCustomer.name });
  await expect(request).toContainText("Brada");
  await request.getByRole("button", { name: "Prihvati" }).click();
  await expect(barber.getByText("Sve je odgovoreno")).toBeVisible();

  const customer = await logIn(browser, newCustomer);
  await customer.goto("/profile");
  await expect(customer.getByText("Potvrđen").filter({ visible: true })).toBeVisible();
});

test("the barber cancels with a reason the customer can read", async ({ browser }) => {
  const barber = await logIn(browser, harun);
  await barber.getByLabel("Izaberi dan").fill(slot.date);

  await barber.getByRole("button", { name: new RegExp(newCustomer.name) }).click();
  await barber.getByRole("button", { name: "Otkaži termin" }).click();
  await barber.getByLabel(/Razlog za klijenta/).fill("Bolest");
  await barber.getByRole("button", { name: "Otkaži termin" }).click();
  await expect(barber.getByText("Nema zakazanih termina")).toBeVisible();

  const customer = await logIn(browser, newCustomer);
  await customer.goto("/profile");
  await expect(customer.getByText("Otkazao barber").filter({ visible: true })).toBeVisible();
  await expect(customer.getByText(/Bolest/).filter({ visible: true })).toBeVisible();
});
