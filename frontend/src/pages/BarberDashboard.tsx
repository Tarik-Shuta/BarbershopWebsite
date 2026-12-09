import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useSession, logout } from "../lib/session.ts";
import { SHOP_TIME_ZONE, dateInput, dateRange, localDateTime, today } from "../lib/dates.ts";
import { loadServices, type Service } from "../lib/services.ts";
import PageLoader from "../components/PageLoader.tsx";
import { INVALID_PHONE_MESSAGE, formatPhone, isValidPhone } from "../lib/phone.ts";

type Booking = {
  id: string;
  name: string;
  phone: string;
  service: string;
  startsAt: string;
  status: "PENDING" | "CONFIRMED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  notes: string | null;
  user: { email: string } | null;
};

type Cancellation = {
  id: string;
  name: string;
  phone: string;
  service: string;
  startsAt: string;
  cancelledAt: string | null;
};

const REFRESH_INTERVAL_MS = 60_000;
/** Requests starting this soon get an "answer soon" hint; unanswered ones expire at their start. */
const EXPIRING_SOON_MS = 3 * 60 * 60 * 1000;
const relativeTime = new Intl.RelativeTimeFormat("bs-BA", { numeric: "auto" });

/** "prije 5 minuta", "prije 2 sata", "jučer": how long ago a cancellation happened. */
function ago(value: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  if (seconds > -60) return "upravo";
  const minutes = Math.round(seconds / 60);
  if (minutes > -60) return relativeTime.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relativeTime.format(hours, "hour");
  return relativeTime.format(Math.round(hours / 24), "day");
}

/** Bosnian agreement for a count: 1 novi, 2 nova, 5 novih, 21 novi. */
function newLabel(count: number) {
  const last = count % 10, lastTwo = count % 100;
  if (last === 1 && lastTwo !== 11) return "novi";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "nova";
  return "novih";
}

const clock = (value: string) =>
  new Intl.DateTimeFormat("bs-BA", {
    timeZone: SHOP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

const calendarDate = (value: string) =>
  new Intl.DateTimeFormat("bs-BA", { dateStyle: "full", timeZone: SHOP_TIME_ZONE }).format(
    new Date(value),
  );

const slots = Array.from({ length: 20 }, (_, index) => `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);
export default function BarberDashboard() {
  const session = useSession();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [schedule, setSchedule] = useState<Booking[]>([]);
  const [history, setHistory] = useState<Booking[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [markingSeen, setMarkingSeen] = useState(false);
  const [cancelling, setCancelling] = useState<{ id: string; reason: string } | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  // Render-time clock for the "answer soon" hint, advanced by the periodic refresh.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [scheduleDate, setScheduleDate] = useState(today);
  const [error, setError] = useState("");
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualService, setManualService] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [manualDate, setManualDate] = useState(today);

  useEffect(() => {
    let active = true;
    void loadServices().then((items) => {
      if (!active) return;
      setServices(items);
      setManualService((current) => current || items[0]?.name || "");
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const [manualTime, setManualTime] = useState("");
  const [manualBooked, setManualBooked] = useState<string[]>([]);
  const [manualAvailabilityError, setManualAvailabilityError] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);

  useEffect(() => {
    if (!session.ready || session.user?.role !== "BARBER" || !manualDate) return;
    let active = true;
    const range = dateRange(manualDate);
    void api(`/bookings/availability?barber=${encodeURIComponent(session.user.barberName ?? "")}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`)
      .then(async response => {
        if (!response.ok) throw new Error();
        const result = await response.json() as { booked?: string[] };
        if (!active) return;
        setManualBooked(result.booked ?? []);
        setManualAvailabilityError(false);
      }).catch(() => {
        if (!active) return;
        setManualBooked([]);
        setManualAvailabilityError(true);
        setManualTime("");
        setError("Slobodne termine nije moguće učitati. Pokušajte ponovo.");
      });
    return () => { active = false; };
  }, [manualDate, session.ready, session.user?.barberName, session.user?.role]);

  async function createManualBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!isValidPhone(manualPhone)) { setError(INVALID_PHONE_MESSAGE); return; }
    if (!manualTime) { setError("Odaberite slobodan termin."); return; }
    setManualBusy(true);
    try {
      const response = await api("/bookings/for-customer", { method: "POST", body: JSON.stringify({ name: manualName, phone: manualPhone, service: manualService, startsAt: localDateTime(manualDate, manualTime) }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) { setError(result.error ?? "Termin nije moguće rezervisati."); return; }
      setShowManualForm(false); setManualName(""); setManualPhone(""); setManualTime("");
      const [queue, daily, past] = await Promise.all([fetchQueue(), fetchSchedule(), fetchHistory()]);
      setBookings(queue); setSchedule(daily); setHistory(past);
    } catch { setError("Nije moguće povezati se sa serverom."); }
    finally { setManualBusy(false); }
  }

  const fetchQueue = useCallback(async () => {
    const response = await api("/bookings/queue");
    const result = (await response.json()) as {
      error?: string;
      bookings?: Booking[];
    };

    if (!response.ok) throw new Error(result.error ?? "Nije moguće učitati termine");
    return result.bookings ?? [];
  }, []);

  const fetchSchedule = useCallback(async () => {
    if (!scheduleDate) return [];
    const query = new URLSearchParams(dateRange(scheduleDate));
    const response = await api(`/bookings/schedule?${query}`);
    const result = (await response.json()) as {
      error?: string;
      bookings?: Booking[];
    };

    if (!response.ok)
      throw new Error(result.error ?? "Nije moguće učitati dnevni raspored");
    return result.bookings ?? [];
  }, [scheduleDate]);

  const fetchHistory = useCallback(async () => {
    const response = await api("/bookings/history");
    const result = (await response.json()) as {
      error?: string;
      bookings?: Booking[];
    };

    if (!response.ok)
      throw new Error(result.error ?? "Nije moguće učitati prošle termine");
    return result.bookings ?? [];
  }, []);

  const fetchCancellations = useCallback(async () => {
    const response = await api("/bookings/cancellations");
    const result = (await response.json()) as { error?: string; bookings?: Cancellation[] };
    if (!response.ok) throw new Error(result.error ?? "Nije moguće učitati otkazane termine");
    return result.bookings ?? [];
  }, []);

  useEffect(() => {
    if (!session.ready || session.user?.role !== "BARBER") return;
    let active = true;
    void fetchCancellations()
      .then((items) => { if (active) setCancellations(items); })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Nije moguće učitati otkazane termine");
      });
    return () => { active = false; };
  }, [fetchCancellations, session.ready, session.user?.role]);

  // Keep the open dashboard current: new requests, cancellations and the freed-up schedule.
  // Failures are silent here; the initial loads above already report errors.
  useEffect(() => {
    if (!session.ready || session.user?.role !== "BARBER") return;
    let active = true;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      setNowMs(Date.now());
      void Promise.all([fetchCancellations(), fetchQueue(), fetchSchedule()])
        .then(([cancelled, queue, daily]) => {
          if (!active) return;
          setCancellations(cancelled);
          setBookings(queue);
          setSchedule(daily);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [fetchCancellations, fetchQueue, fetchSchedule, session.ready, session.user?.role]);

  async function cancelAppointment() {
    if (!cancelling) return;
    setCancelBusy(true);
    setError("");
    try {
      const response = await api(`/bookings/${encodeURIComponent(cancelling.id)}/cancel`, {
        method: "PATCH",
        body: JSON.stringify({ reason: cancelling.reason.trim() || undefined }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Termin nije moguće otkazati");
        return;
      }
      setCancelling(null);
      setSchedule(await fetchSchedule());
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setCancelBusy(false);
    }
  }

  async function markCancellationsSeen() {
    const ids = cancellations.map((booking) => booking.id);
    setMarkingSeen(true);
    setError("");
    try {
      const response = await api("/bookings/cancellations/seen", { method: "POST", body: JSON.stringify({ ids }) });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Nije moguće ažurirati otkazane termine");
        return;
      }
      setCancellations((current) => current.filter((booking) => !ids.includes(booking.id)));
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setMarkingSeen(false);
    }
  }

  useEffect(() => {
    if (!session.ready) return;
    if (session.error) return;
    if (session.user?.role !== "BARBER") {
      navigate("/account");
      return;
    }

    let active = true;
    void fetchQueue()
      .then((items) => {
        if (active) setBookings(items);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Nije moguće povezati se sa serverom",
          );
      });

    return () => {
      active = false;
    };
  }, [fetchQueue, navigate, session.ready, session.error, session.user?.role]);

  useEffect(() => {
    if (!session.ready || session.user?.role !== "BARBER") return;

    let active = true;
    void fetchSchedule()
      .then((items) => {
        if (active) setSchedule(items);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Nije moguće učitati dnevni raspored",
          );
      });

    return () => {
      active = false;
    };
  }, [fetchSchedule, session.ready, session.user?.role]);

  useEffect(() => {
    if (!session.ready || session.user?.role !== "BARBER") return;

    let active = true;
    void fetchHistory()
      .then((items) => {
        if (active) setHistory(items);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Nije moguće učitati prošle termine",
          );
      });

    return () => {
      active = false;
    };
  }, [fetchHistory, session.ready, session.user?.role]);

  async function decide(id: string, status: "CONFIRMED" | "DECLINED") {
    setError("");
    try {
      const response = await api(`/bookings/${id}/decision`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });

      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Nije moguće ažurirati termin");
        return;
      }
    } catch {
      setError("Nije moguće povezati se sa serverom.");
      return;
    }

    try {
      const [queue, dailySchedule, pastAppointments] = await Promise.all([
        fetchQueue(),
        fetchSchedule(),
        fetchHistory(),
      ]);
      setBookings(queue);
      setSchedule(dailySchedule);
      setHistory(pastAppointments);
    } catch {
      setError("Nije moguće osvježiti termine");
    }
  }

  if (!session.ready) return <PageLoader />;
  if (session.error) return <div className="flex min-h-[calc(100svh-5rem)] items-center justify-center bg-[#041426] text-sm text-white/70">Prijavu trenutno nije moguće provjeriti. Pokušajte ponovo.</div>;
  if (session.user?.role !== "BARBER") return null;
  const nextAppointment = schedule.find(
    (booking) => new Date(booking.startsAt) > new Date(),
  );

  return (
    <section className="min-h-[calc(100svh-5rem)] bg-[#041426] px-5 py-12 text-left text-white sm:px-8 sm:py-16">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-300">
              Barber dashboard
            </p>
            <h1 className="mt-3 text-4xl font-bold">Rezervacije</h1>
            <p className="mt-2 text-white/60">
              {session.user.barberName} · budući zahtjevi i današnji termini
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:flex-col sm:items-end">
            <button type="button" onClick={() => setShowManualForm(value => !value)} className="min-h-11 rounded-full bg-cyan-400 px-5 text-sm font-semibold text-[#071c33]">Rezerviši za klijenta</button>
            <button
              className="min-h-11 px-2 text-sm text-cyan-300"
              onClick={() => {
                void logout().finally(() => navigate("/account"));
              }}
            >
              Odjava
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-5 text-rose-300">
            {error}
          </p>
        )}

        {showManualForm && <div className="mt-6">
          {showManualForm && <form onSubmit={createManualBooking} className="mt-4 grid gap-4 rounded-2xl border border-white/10 bg-white/3 p-5 sm:grid-cols-2">
            <label className="text-sm text-white/70">Ime i prezime<input required maxLength={100} value={manualName} onChange={e => setManualName(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white" /></label>
            <label className="text-sm text-white/70">Telefon<input required type="tel" inputMode="tel" autoComplete="off" placeholder="061 123 456" maxLength={30} value={manualPhone} onChange={e => setManualPhone(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white" /></label>
            <label className="text-sm text-white/70">Usluga<select value={manualService} onChange={e => setManualService(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white">{services.map(service => <option key={service.name}>{service.name}</option>)}</select></label>
            <label className="text-sm text-white/70">Datum<input required type="date" min={today()} value={manualDate} onChange={e => { setManualDate(e.target.value); setManualTime(""); }} className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white" /></label>
            <label className="text-sm text-white/70 sm:col-span-2">Slobodan termin<select required value={manualTime} onChange={e => setManualTime(e.target.value)} className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white"><option value="">{manualAvailabilityError ? "Termini nisu dostupni" : "Odaberite vrijeme"}</option>{!manualAvailabilityError && slots.filter(slot => { const start = new Date(localDateTime(manualDate, slot)); return start > new Date() && !manualBooked.includes(start.toISOString()); }).map(slot => <option key={slot}>{slot}</option>)}</select></label>
            <button disabled={manualBusy} className="min-h-11 rounded-full bg-cyan-400 px-5 py-3 font-semibold text-[#071c33] disabled:opacity-50">{manualBusy ? "Rezervišem…" : "Potvrdi rezervaciju"}</button>
          </form>}
        </div>}

        {cancellations.length > 0 && (
          <section
            aria-labelledby="cancellations-heading"
            className="mt-8 rounded-2xl border border-rose-300/35 bg-rose-300/5 p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-200">
                  Slobodni termini
                </p>
                <h2 id="cancellations-heading" className="mt-2 flex items-center gap-3 text-2xl text-white">
                  Otkazani termini
                  <span className="rounded-full bg-rose-300 px-2.5 py-0.5 text-xs font-bold text-[#041426] tabular-nums">
                    {cancellations.length} {newLabel(cancellations.length)}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                disabled={markingSeen}
                onClick={() => void markCancellationsSeen()}
                className="min-h-11 rounded-full border border-white/20 px-5 text-sm font-semibold disabled:opacity-50"
              >
                {markingSeen ? "Spremam…" : "Označi kao viđeno"}
              </button>
            </div>
            <div className="mt-4 divide-y divide-white/10">
              {cancellations.map((booking) => (
                <article key={booking.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-4">
                  <div className="min-w-0 break-words">
                    <p className="text-sm text-white/55">
                      {calendarDate(booking.startsAt)} u <strong className="text-white">{clock(booking.startsAt)}</strong>
                    </p>
                    <p className="font-medium text-white">
                      {booking.name}{" "}
                      <span className="font-normal text-white/50">· {booking.service}</span>
                    </p>
                    <p className="text-sm text-white/55">{formatPhone(booking.phone)}</p>
                  </div>
                  <p className="text-sm text-white/55">
                    {booking.cancelledAt ? `Otkazano ${ago(booking.cancelledAt)}` : "Otkazano"}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8 rounded-2xl border border-white/10 bg-white/3 p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
                Prihvaćeni termini
              </p>
              <h2 className="mt-2 text-2xl text-white">Dnevni raspored</h2>
            </div>
            <label className="w-full text-sm text-white/70 sm:w-auto">
              Izaberi dan
              <input
                type="date"
                value={scheduleDate}
                onChange={(event) => setScheduleDate(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white sm:w-auto"
              />
            </label>
          </div>
          {nextAppointment &&
            dateInput(new Date(nextAppointment.startsAt)) === scheduleDate && (
              <p className="mt-5 rounded-lg bg-cyan-400/10 px-4 py-3 text-sm text-cyan-200">
                Sljedeći termin: <strong>{clock(nextAppointment.startsAt)}</strong> · {nextAppointment.name}
              </p>
            )}
          <div className="mt-4 divide-y divide-white/10">
            {schedule.map((booking) => (
              <article
                key={booking.id}
                className="grid grid-cols-[4rem_minmax(0,1fr)] items-baseline gap-x-4 py-4"
              >
                <p className="text-xl font-semibold text-cyan-300">
                  {clock(booking.startsAt)}
                </p>
                <div className="min-w-0 break-words">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <p className="font-medium text-white">
                      {booking.name}{" "}
                      <span className="font-normal text-white/50">
                        · {booking.service}
                      </span>
                    </p>
                    {new Date(booking.startsAt) > new Date() && cancelling?.id !== booking.id && (
                      <button
                        type="button"
                        onClick={() => { setCancelling({ id: booking.id, reason: "" }); setError(""); }}
                        className="min-h-10 text-sm text-white/55 underline-offset-4 hover:text-rose-200 hover:underline"
                      >
                        Otkaži
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-white/55">{formatPhone(booking.phone)}</p>
                  {cancelling?.id === booking.id && (
                    <form
                      onSubmit={(event) => { event.preventDefault(); void cancelAppointment(); }}
                      className="mt-3 rounded-xl border border-rose-300/30 bg-rose-300/5 p-4"
                    >
                      <label className="block text-sm text-white/70">
                        Razlog za klijenta (nije obavezno)
                        <input
                          maxLength={300}
                          value={cancelling.reason}
                          onChange={(event) => setCancelling({ id: booking.id, reason: event.target.value })}
                          placeholder="npr. bolest, hitan slučaj"
                          className="mt-1 block w-full rounded-lg border border-white/15 bg-[#071c33] px-3 py-2 text-base text-white"
                        />
                      </label>
                      <p className="mt-2 text-xs text-white/50">
                        {booking.user ? "Klijent će vidjeti otkazivanje na svom profilu." : "Klijent nema račun: javite mu se na broj iznad."}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          disabled={cancelBusy}
                          className="min-h-11 rounded-full border border-rose-300/40 bg-rose-300/10 px-5 text-sm font-semibold text-rose-200 disabled:opacity-50"
                        >
                          {cancelBusy ? "Otkazujem…" : "Otkaži termin"}
                        </button>
                        <button
                          type="button"
                          disabled={cancelBusy}
                          onClick={() => setCancelling(null)}
                          className="min-h-11 rounded-full px-4 text-sm text-white/70 disabled:opacity-50"
                        >
                          Nazad
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </article>
            ))}
            {!schedule.length && (
              <p className="py-6 text-sm text-white/55">
                Nema prihvaćenih termina za odabrani dan.
              </p>
            )}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="mb-4 text-2xl font-semibold">
            Zahtjevi za rezervaciju termina
          </h2>
          <div className="space-y-4">
            {bookings.map((booking) => (
              <article
                key={booking.id}
                className="rounded-2xl border border-white/10 bg-white/3 p-5 sm:flex sm:items-center sm:justify-between sm:gap-5"
              >
                <div className="min-w-0 break-words">
                  <p className="text-sm text-white/60">
                    {calendarDate(booking.startsAt)}
                  </p>
                  <p className="text-2xl font-semibold text-cyan-300">
                    {clock(booking.startsAt)}
                  </p>
                  <h3 className="mt-1 text-lg text-white">
                    {booking.name}{" "}
                    <span className="text-sm font-normal text-white/50">
                      · {booking.service}
                    </span>
                  </h3>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-white/60">
                    <span>{formatPhone(booking.phone)}</span>
                    {booking.user?.email && <span className="break-all">{booking.user.email}</span>}
                  </p>
                  {booking.notes && (
                    <p className="mt-2 text-sm text-white/55">
                      Napomena: {booking.notes}
                    </p>
                  )}
                  <p className="mt-2 text-xs uppercase tracking-wider text-white/50">
                    {booking.status === "PENDING" ? "Čeka odluku" : "Prihvaćen"}
                    {booking.status === "PENDING" && new Date(booking.startsAt).getTime() - nowMs < EXPIRING_SOON_MS && (
                      <span className="ml-2 rounded-full bg-amber-300/15 px-2 py-0.5 normal-case tracking-normal text-amber-200">
                        Odgovorite uskoro: ističe u {clock(booking.startsAt)}
                      </span>
                    )}
                  </p>
                </div>
                {booking.status === "PENDING" && (
                  <div className="mt-4 flex shrink-0 gap-2 sm:mt-0">
                    <button
                      onClick={() => void decide(booking.id, "CONFIRMED")}
                      className="min-h-11 flex-1 rounded-full bg-cyan-400 px-5 text-sm font-semibold text-[#071c33] sm:flex-none"
                    >
                      Prihvati
                    </button>
                    <button
                      onClick={() => void decide(booking.id, "DECLINED")}
                      className="min-h-11 flex-1 rounded-full border border-white/20 px-5 text-sm sm:flex-none"
                    >
                      Odbij
                    </button>
                  </div>
                )}
              </article>
            ))}
            {!bookings.length && !error && (
              <p className="rounded-2xl border border-white/10 p-6 text-center text-white/55">
                Nema zahtjeva za termine koji tek dolaze.
              </p>
            )}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-semibold">Završeni termini</h2>
          <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/3 px-5">
            {history.map((booking) => (
              <article
                key={booking.id}
                className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-4"
              >
                <div className="min-w-0 break-words">
                  <p className="text-sm text-white/55">
                    {calendarDate(booking.startsAt)} u {clock(booking.startsAt)}
                  </p>
                  <p className="font-medium text-white">
                    {booking.name}{" "}
                    <span className="font-normal text-white/50">
                      · {booking.service}
                    </span>
                  </p>
                </div>
                <p className="text-sm text-white/55">{formatPhone(booking.phone)}</p>
              </article>
            ))}
            {!history.length && !error && (
              <p className="py-6 text-sm text-white/55">
                Nema završenih termina.
              </p>
            )}
          </div>
        </section>
        <Link to="/" className="mt-8 inline-block text-sm text-cyan-300">
          ← Početna
        </Link>
      </div>
    </section>
  );
}
