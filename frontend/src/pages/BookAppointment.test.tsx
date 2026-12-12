import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, test, vi } from "vitest";
import BookAppointment from "./BookAppointment.tsx";
import { clearSession, saveSession } from "../lib/session.ts";
import { mockApi } from "../test/api.ts";
import { barber, bookingRules, customer, services } from "../test/fixtures.ts";

// Wednesday 16 December 2026, 08:00 in Sarajevo: before opening, so every slot today is still ahead.
const NOW = new Date("2026-12-16T07:00:00Z");

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/book"]}>
      <Routes>
        <Route path="/book" element={<BookAppointment />} />
        <Route path="/account" element={<p>Stranica za prijavu</p>} />
        <Route path="/barber" element={<p>Barber dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** The shop's public data, plus Harun's day: 10:00 is booked and 14:00 to 15:00 is time off. */
function shopApi(overrides: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    "GET /barbers": { barbers: ["Ajdin", "Harun", "Kenan"] },
    "GET /services": { services },
    "GET /booking-rules": bookingRules,
    "GET /bookings/availability": {
      booked: ["2026-12-16T09:00:00.000Z"],
      blocked: [{ startsAt: "2026-12-16T13:00:00.000Z", endsAt: "2026-12-16T14:00:00.000Z" }],
    },
    "POST /bookings": { status: 201, body: { booking: { id: "new" } } },
    ...overrides,
  });
}

const submitButton = () => screen.getAllByRole("button", { name: /Zatraži termin|Izaberite/ })[0]!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  saveSession(customer);
});

describe("access", () => {
  test("sends a logged-out visitor to the login page", () => {
    clearSession();
    shopApi();
    renderPage();
    expect(screen.getByText("Stranica za prijavu")).toBeInTheDocument();
  });

  test("sends a barber to their dashboard", () => {
    saveSession(barber);
    shopApi();
    renderPage();
    expect(screen.getByText("Barber dashboard")).toBeInTheDocument();
  });
});

describe("booking a slot", () => {
  test("the submit button names the next missing choice", async () => {
    const user = userEvent.setup();
    shopApi();
    renderPage();

    await screen.findByRole("radio", { name: "Harun" });
    expect(submitButton()).toHaveTextContent("Izaberite barbera");
    expect(submitButton()).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "Harun" }));
    // The first service is preselected, so the time is all that is left.
    expect(submitButton()).toHaveTextContent("Izaberite vrijeme");

    await user.click(await screen.findByRole("radio", { name: "11:00" }));
    expect(submitButton()).toHaveTextContent("Zatraži termin");
    expect(submitButton()).toBeEnabled();
  });

  test("asks for availability in shop time and disables taken slots and time off", async () => {
    const user = userEvent.setup();
    const api = shopApi();
    renderPage();

    await user.click(await screen.findByRole("radio", { name: "Harun" }));
    await screen.findByRole("radio", { name: "11:00" });

    const query = api.callsTo("GET /bookings/availability")[0]!.url.searchParams;
    expect(query.get("barber")).toBe("Harun");
    expect(query.get("from")).toBe("2026-12-16T00:00:00+01:00");
    expect(query.get("to")).toBe("2026-12-17T00:00:00+01:00");

    expect(screen.getByRole("radio", { name: "10:00, zauzeto" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "14:00, barber ne radi" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "14:30, barber ne radi" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "15:00" })).toBeEnabled();
  });

  test("sends the request with the slot in shop time and shows the confirmation", async () => {
    const user = userEvent.setup();
    const api = shopApi();
    renderPage();

    await user.click(await screen.findByRole("radio", { name: "Harun" }));
    await user.click(screen.getByRole("radio", { name: /Brada/ }));
    await user.click(await screen.findByRole("radio", { name: "11:00" }));
    await user.click(screen.getByRole("button", { name: "Dodaj napomenu za barbera" }));
    await user.type(screen.getByRole("textbox", { name: "Napomena za barbera" }), "Kraće sa strane");
    await user.click(submitButton());

    expect(await screen.findByRole("heading", { name: "Termin zatražen" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Harun će potvrditi vaš zahtjev.");
    expect(api.callsTo("POST /bookings")[0]!.body).toEqual({
      barber: "Harun",
      service: "Brada",
      startsAt: "2026-12-16T11:00:00+01:00",
      notes: "Kraće sa strane",
    });
  });

  test("a slot taken in the meantime shows the server's reason and reloads the day", async () => {
    const user = userEvent.setup();
    const api = shopApi({
      "POST /bookings": { status: 409, body: { error: "Ovaj termin je upravo zauzet." } },
    });
    renderPage();

    await user.click(await screen.findByRole("radio", { name: "Harun" }));
    await user.click(await screen.findByRole("radio", { name: "11:00" }));
    await user.click(submitButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Ovaj termin je upravo zauzet.");
    expect(submitButton()).toHaveTextContent("Izaberite vrijeme");
    await waitFor(() => expect(api.callsTo("GET /bookings/availability")).toHaveLength(2));
  });
});

describe("days", () => {
  test("Sunday is closed and cannot be chosen", async () => {
    shopApi();
    renderPage();

    const days = await screen.findByRole("radiogroup", { name: "Dan" });
    expect(within(days).getByRole("radio", { name: /nedjelja, 20\. decembar, ne radimo/ })).toBeDisabled();
    expect(within(days).getByRole("radio", { name: /subota, 19\. decembar/ })).toBeEnabled();
  });

  test("a day the barber is off says so instead of showing slots", async () => {
    const user = userEvent.setup();
    shopApi({
      "GET /bookings/availability": {
        booked: [],
        blocked: [{ startsAt: "2026-12-15T23:00:00.000Z", endsAt: "2026-12-16T23:00:00.000Z" }],
      },
    });
    renderPage();

    await user.click(await screen.findByRole("radio", { name: "Kenan" }));
    expect(await screen.findByText(/Kenan ne radi ovaj dan\./)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^11:00/ })).not.toBeInTheDocument();
  });

  test("choosing another day loads that day's slots and clears the chosen time", async () => {
    const user = userEvent.setup();
    const api = shopApi();
    renderPage();

    await user.click(await screen.findByRole("radio", { name: "Harun" }));
    await user.click(await screen.findByRole("radio", { name: "11:00" }));
    await user.click(screen.getByRole("radio", { name: /četvrtak, 17\. decembar/ }));

    expect(submitButton()).toHaveTextContent("Izaberite vrijeme");
    await screen.findByRole("radio", { name: "11:00" });
    expect(api.callsTo("GET /bookings/availability").at(-1)!.url.searchParams.get("from")).toBe("2026-12-17T00:00:00+01:00");
  });
});

test("a failed load of barbers offers a retry", async () => {
  const user = userEvent.setup();
  let barbersUp = false;
  shopApi({
    "GET /barbers": () => (barbersUp ? { barbers: ["Harun"] } : { status: 500, body: {} }),
  });
  renderPage();

  expect(await screen.findByRole("alert")).toHaveTextContent("Barberi i usluge se nisu učitali.");
  barbersUp = true;
  await user.click(screen.getByRole("button", { name: "Pokušaj ponovo" }));

  // With a single barber, the form chooses them already.
  expect(await screen.findByRole("radio", { name: "Harun" })).toBeChecked();
});
