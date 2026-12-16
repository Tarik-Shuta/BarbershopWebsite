import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import BarberDashboard from "./BarberDashboard.tsx";
import { saveSession } from "../lib/session.ts";
import type { Booking, Cancellation } from "../components/dashboard/shared.ts";
import { mockApi } from "../test/api.ts";
import { barber, customer, services } from "../test/fixtures.ts";

// Wednesday 16 December 2026, 09:00 in Sarajevo, before the first slot.
const NOW = new Date("2026-12-16T08:00:00Z");

const confirmed: Booking = {
  id: "booking-1",
  name: "Emir Kovač",
  phone: "+38761111222",
  service: "Šišanje",
  startsAt: "2026-12-16T10:00:00.000Z", // 11:00 shop time
  status: "CONFIRMED",
  notes: null,
  user: { email: "emir@example.com" },
};

const request: Booking = {
  id: "request-1",
  name: "Amar Hodžić",
  phone: "+38761123456",
  service: "Brada",
  startsAt: "2026-12-16T13:30:00.000Z", // 14:30 shop time
  status: "PENDING",
  notes: "Kraće sa strane",
  user: { email: "amar@example.com" },
};

function renderDashboard(path = "/barber") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/barber" element={<BarberDashboard />} />
        <Route path="/account" element={<p>Stranica za prijavu</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** A fake backend whose queue and cancellations the test can change between refreshes. */
function dashboardApi(state: { queue: Booking[]; cancellations?: Cancellation[] }, overrides: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    "GET /services": { services },
    "GET /bookings/queue": () => ({ bookings: state.queue }),
    "GET /bookings/history": { bookings: [] },
    "GET /bookings/cancellations": () => ({ bookings: state.cancellations ?? [] }),
    "GET /bookings/schedule": { bookings: [confirmed] },
    "GET /bookings/availability": { booked: [], blocked: [] },
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  saveSession(barber);
});

test("a customer is sent to the login page", async () => {
  saveSession(customer);
  dashboardApi({ queue: [] });
  renderDashboard();
  expect(await screen.findByText("Stranica za prijavu")).toBeInTheDocument();
});

test("the day book lists today's client and the waiting request, and the tab counts requests", async () => {
  const api = dashboardApi({ queue: [request] });
  renderDashboard();

  const day = await screen.findByRole("list", { name: /Termini, srijeda, 16\. decembar/ });
  expect(within(day).getByText("Emir Kovač")).toBeInTheDocument();
  expect(within(day).getByText("Amar Hodžić")).toBeInTheDocument();
  expect(screen.getByText(/1 klijent, 1 zahtjev čeka/)).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /^Zahtjevi\s*:\s*1$/ })).toBeInTheDocument();

  const schedule = api.callsTo("GET /bookings/schedule")[0]!.url.searchParams;
  expect(schedule.get("from")).toBe("2026-12-16T00:00:00+01:00");
  expect(schedule.get("to")).toBe("2026-12-17T00:00:00+01:00");
});

test("accepting a request sends the decision and empties the queue", async () => {
  const user = userEvent.setup();
  const state = { queue: [request] };
  const api = dashboardApi(state, {
    "PATCH /bookings/request-1/decision": () => {
      state.queue = [];
      return { booking: { ...request, status: "CONFIRMED" } };
    },
  });
  renderDashboard("/barber?tab=zahtjevi");

  const panel = await screen.findByRole("tabpanel");
  expect(await within(panel).findByText("Kraće sa strane")).toBeInTheDocument();
  await user.click(within(panel).getByRole("button", { name: "Prihvati" }));

  expect(api.callsTo("PATCH /bookings/request-1/decision")[0]!.body).toEqual({ status: "CONFIRMED" });
  expect(await within(panel).findByText("Sve je odgovoreno")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Zahtjevi" })).toBeInTheDocument();
});

test("a refused decision shows the server's reason", async () => {
  const user = userEvent.setup();
  dashboardApi({ queue: [request] }, {
    "PATCH /bookings/request-1/decision": { status: 409, body: { error: "Klijent je već otkazao ovaj zahtjev." } },
  });
  renderDashboard("/barber?tab=zahtjevi");

  await user.click(await screen.findByRole("button", { name: "Odbij" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Klijent je već otkazao ovaj zahtjev.");
});

test("a request that arrives while the dashboard is open is announced", async () => {
  const state = { queue: [] as Booking[] };
  dashboardApi(state);
  renderDashboard();
  await screen.findByText(/Emir Kovač/);
  const title = document.title;

  // The dashboard refreshes every minute and whenever the tab becomes visible again.
  state.queue = [request];
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });

  const toast = await screen.findByText("Novi zahtjev");
  expect(toast.parentElement).toHaveTextContent("Amar Hodžić, Brada, danas u 14:30");
  expect(screen.getByText("Novo")).toBeInTheDocument();
  expect(document.title).toBe("(1) Novi zahtjev");

  // Once answered, the title goes back to normal.
  state.queue = [];
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await waitFor(() => expect(document.title).toBe(title));
});

test("customer cancellations can be marked as seen", async () => {
  const user = userEvent.setup();
  const cancellation: Cancellation = {
    id: "cancel-1",
    name: "Dino Mehić",
    phone: "+38762333444",
    service: "Šišanje",
    startsAt: "2026-12-17T11:00:00.000Z",
    cancelledAt: "2026-12-16T07:30:00.000Z",
  };
  const state = { queue: [], cancellations: [cancellation] };
  const api = dashboardApi(state, { "POST /bookings/cancellations/seen": { ok: true } });
  renderDashboard();

  const strip = await screen.findByRole("region", { name: "Klijent je otkazao termin" });
  expect(within(strip).getByText("Dino Mehić")).toBeInTheDocument();
  expect(within(strip).getByText("otkazano prije 30 minuta")).toBeInTheDocument();

  await user.click(within(strip).getByRole("button", { name: "Označi kao viđeno" }));
  expect(api.callsTo("POST /bookings/cancellations/seen")[0]!.body).toEqual({ ids: ["cancel-1"] });
  await waitFor(() => expect(screen.queryByRole("region", { name: "Klijent je otkazao termin" })).not.toBeInTheDocument());
});

test("the barber can cancel a confirmed booking with a reason for the client", async () => {
  const user = userEvent.setup();
  const api = dashboardApi({ queue: [] }, { "PATCH /bookings/booking-1/cancel": { booking: { ...confirmed, status: "CANCELLED" } } });
  renderDashboard();

  await user.click(await screen.findByRole("button", { name: /Emir Kovač/ }));
  await user.click(await screen.findByRole("button", { name: "Otkaži termin" }));
  await user.type(screen.getByRole("textbox", { name: /Razlog za klijenta/ }), "Bolest");
  await user.click(screen.getByRole("button", { name: "Otkaži termin" }));

  await waitFor(() => expect(api.callsTo("PATCH /bookings/booking-1/cancel")[0]?.body).toEqual({ reason: "Bolest" }));
});

test("a failed logout keeps the barber on the dashboard with a message, and a retry logs out", async () => {
  const user = userEvent.setup();
  let status = 500;
  dashboardApi({ queue: [] }, { "POST /auth/logout": () => ({ status }) });
  renderDashboard();

  await user.click(await screen.findByRole("button", { name: "Odjava" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Odjava nije uspjela, još ste prijavljeni.");

  status = 200;
  await user.click(screen.getByRole("button", { name: "Odjava" }));
  expect(await screen.findByText("Stranica za prijavu")).toBeInTheDocument();
});
