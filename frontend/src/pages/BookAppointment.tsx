import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type SubmitEvent as ReactSubmitEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { api, useSession } from "../lib/session.ts";
import { addDays, dayChip, firstOpenDay, localDateTime, localMidnight, longDate, nextDate, today, weekdayOf } from "../lib/dates.ts";
import { loadServices, type Service } from "../lib/services.ts";
import { formatPhone } from "../lib/phone.ts";
import { barberPhotos } from "../components/barberPhotos.ts";
import PageLoader from "../components/PageLoader.tsx";

// 30-minute slots from 10:00 to the 19:30 closing slot, as the backend accepts them (lib/slots.ts).
const SLOT_TIMES = Array.from(
  { length: 20 },
  (_, index) => `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
);
// Until /booking-rules answers; the backend enforces the real horizon either way.
const FALLBACK_HORIZON_DAYS = 14;
// Until /booking-rules answers: the shop is closed on Sundays (backend CLOSED_WEEKDAYS).
const FALLBACK_CLOSED_WEEKDAYS: readonly number[] = [7];

type Rules = { horizonDays: number; maxActiveBookings: number; closedWeekdays: readonly number[] };
type Blocked = { startsAt: string; endsAt: string };
type Availability = { key: string; booked: string[]; blocked: Blocked[]; failed: boolean };
type Requested = { barber: string; service: string; price: string; date: string; time: string };

/** Staggers an entrance animation (.book-rise, .slot-in) by the given delay. */
const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
const peerFocusRing = "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cyan-300";

export default function BookAppointment() {
  const session = useSession();

  const [barbers, setBarbers] = useState<string[] | null>(null);
  const [services, setServices] = useState<Service[] | null>(null);
  const [listsFailed, setListsFailed] = useState(false);
  const [listsReload, setListsReload] = useState(0);
  const [rules, setRules] = useState<Rules | null>(null);

  const [barber, setBarber] = useState("");
  const [service, setService] = useState("");
  const [date, setDate] = useState(() => firstOpenDay(today(), FALLBACK_CLOSED_WEEKDAYS));
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);

  const [availability, setAvailability] = useState<Availability | null>(null);
  const [slotsReload, setSlotsReload] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState<Requested | null>(null);
  // Below lg the ticket (and its button) sits under the whole form; a bottom bar stands in until it scrolls into view.
  const [ticket, setTicket] = useState<HTMLElement | null>(null);
  const [ticketInView, setTicketInView] = useState(false);

  useEffect(() => {
    if (!ticket) return;
    const observer = new IntersectionObserver(([entry]) => setTicketInView(Boolean(entry?.isIntersecting)), { rootMargin: "0px 0px -40% 0px" });
    observer.observe(ticket);
    return () => observer.disconnect();
  }, [ticket]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api("/barbers").then(async (response) => {
        if (!response.ok) throw new Error("Barbers are unavailable");
        return ((await response.json()) as { barbers?: string[] }).barbers ?? [];
      }),
      loadServices(),
    ]).then(([barberList, serviceList]) => {
      if (!active) return;
      setBarbers(barberList);
      setServices(serviceList);
      setBarber((current) => current || (barberList.length === 1 ? barberList[0]! : ""));
      setService((current) => current || serviceList[0]?.name || "");
    }).catch(() => { if (active) setListsFailed(true); });
    return () => { active = false; };
  }, [listsReload]);

  useEffect(() => {
    let active = true;
    void api("/booking-rules").then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as Partial<Rules>;
      if (active && result.horizonDays && result.maxActiveBookings) {
        const closedWeekdays = Array.isArray(result.closedWeekdays) ? result.closedWeekdays : FALLBACK_CLOSED_WEEKDAYS;
        setRules({ horizonDays: result.horizonDays, maxActiveBookings: result.maxActiveBookings, closedWeekdays });
        setDate((current) => firstOpenDay(current, closedWeekdays));
      }
    }).catch(() => undefined); // Only shapes the form; the backend enforces the rules.
    return () => { active = false; };
  }, []);

  // Availability is keyed by everything it depends on, so a stale answer is never shown as current.
  const availabilityKey = `${barber}|${date}|${slotsReload}`;
  useEffect(() => {
    if (!barber || !date) return;
    let active = true;
    const query = `barber=${encodeURIComponent(barber)}&from=${encodeURIComponent(localMidnight(date))}&to=${encodeURIComponent(localMidnight(nextDate(date)))}`;
    void api(`/bookings/availability?${query}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Availability is unavailable");
        const result = (await response.json()) as { booked?: string[]; blocked?: Blocked[] };
        if (active) setAvailability({ key: availabilityKey, booked: result.booked ?? [], blocked: result.blocked ?? [], failed: false });
      })
      .catch(() => { if (active) setAvailability({ key: availabilityKey, booked: [], blocked: [], failed: true }); });
    return () => { active = false; };
  }, [availabilityKey, barber, date]);

  const slotsLoading = Boolean(barber) && availability?.key !== availabilityKey;
  const slotsFailed = !slotsLoading && Boolean(availability?.failed);
  const now = new Date();
  // Every slot stays in the grid (past and taken ones disabled), so the grid keeps its shape.
  const slots = SLOT_TIMES.map((slot) => {
    const startsAt = new Date(localDateTime(date, slot));
    const off = !slotsLoading && Boolean(availability?.blocked.some((block) => startsAt >= new Date(block.startsAt) && startsAt < new Date(block.endsAt)));
    return {
      time: slot,
      past: !(startsAt > now),
      off,
      taken: off || (!slotsLoading && Boolean(availability?.booked.includes(startsAt.toISOString()))),
    };
  });
  const noFreeSlots = slots.every((slot) => slot.past || slot.taken);
  const dayOver = slots.every((slot) => slot.past);
  const dayOff = !dayOver && slots.every((slot) => slot.past || slot.off);

  const horizon = rules?.horizonDays ?? FALLBACK_HORIZON_DAYS;
  const closedWeekdays = rules?.closedWeekdays ?? FALLBACK_CLOSED_WEEKDAYS;
  const isClosedDay = (day: string) => closedWeekdays.includes(weekdayOf(day));
  const startDay = today();
  const days = Array.from({ length: horizon + 1 }, (_, index) => addDays(startDay, index));
  const price = services?.find(({ name }) => name === service)?.price ?? "";

  function chooseBarber(name: string) {
    setBarber(name);
    setTime("");
    setError("");
  }

  function chooseDate(day: string) {
    setDate(day);
    setTime("");
    setError("");
  }

  function retryLists() {
    setListsFailed(false);
    setListsReload((count) => count + 1);
  }

  async function submit(event: ReactSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !session.user || !barber || !service || !time) return;
    setError("");
    setBusy(true);
    try {
      const response = await api("/bookings", {
        method: "POST",
        body: JSON.stringify({ barber, service, startsAt: localDateTime(date, time), notes }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? "Termin nije moguće zatražiti. Pokušajte ponovo.");
        if (response.status === 409) {
          // Someone else took the slot first: show the day's real availability again.
          setTime("");
          setSlotsReload((count) => count + 1);
        }
        return;
      }
      setRequested({ barber, service, price, date, time });
      setTime("");
      setNotes("");
      setNotesOpen(false);
      setSlotsReload((count) => count + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Nije moguće povezati se sa serverom. Provjerite internet vezu i pokušajte ponovo.");
    } finally {
      setBusy(false);
    }
  }

  // Booking needs an account: logged-out visitors log in first and come straight back here.
  if (!session.ready) return <PageLoader />;
  if (!session.error && !session.user) return <Navigate to="/account" replace state={{ from: "/book" }} />;
  if (session.user?.role === "BARBER") return <Navigate to="/barber" replace />;

  if (requested) {
    return <RequestSent requested={requested} onAnother={() => setRequested(null)} />;
  }

  // The button names whatever is still missing, so it doubles as guidance.
  const missing = !barber ? "Izaberite barbera" : !service ? "Izaberite uslugu" : !time ? "Izaberite vrijeme" : "";
  const complete = !missing;
  const canSubmit = complete && !busy && !session.error && Boolean(session.user);

  return (
    <section className="relative min-h-[calc(100svh-5rem)] overflow-hidden bg-[#041426] px-5 pt-14 pb-24 sm:px-8 sm:pt-20">
      <Glow />

      <div className="relative mx-auto max-w-6xl">
        <header className="book-rise mx-auto max-w-xl text-center">
          <h1 className="text-5xl leading-none text-white sm:text-6xl">Zakažite termin</h1>
          <p className="mt-5 text-base leading-relaxed text-white/60">
            Izaberite barbera, uslugu i vrijeme. Barber potvrđuje zahtjev, a status pratite na svom profilu.
          </p>
        </header>

        {listsFailed ? (
          <div role="alert" className="book-rise mx-auto mt-14 max-w-md rounded-3xl border border-white/10 bg-[#071c33] p-8 text-center">
            <p className="font-semibold text-white">Barberi i usluge se nisu učitali.</p>
            <p className="mt-1 text-sm text-white/60">Provjerite internet vezu, pa pokušajte ponovo.</p>
            <button
              type="button"
              onClick={retryLists}
              className={`mt-5 rounded-full bg-cyan-400 px-6 py-2.5 text-sm font-semibold text-[#041426] transition-colors hover:bg-cyan-300 ${focusRing}`}
            >
              Pokušaj ponovo
            </button>
          </div>
        ) : (
          <form
            onSubmit={(event) => { void submit(event); }}
            className="mt-14 grid grid-cols-1 items-start gap-12 text-left sm:mt-16 lg:grid-cols-[minmax(0,1fr)_23rem] xl:gap-16"
          >
            <div className="min-w-0 space-y-14">
              <Step number={1} title="Barber" done={Boolean(barber)} style={delay(80)}>
                {barbers === null ? (
                  <div className="grid grid-cols-3 gap-3 sm:gap-4" aria-hidden="true">
                    {[0, 1, 2].map((index) => <div key={index} className="aspect-4/5 animate-pulse rounded-2xl bg-white/5" />)}
                  </div>
                ) : barbers.length === 0 ? (
                  <p className="text-sm text-white/60">Trenutno nema barbera koji primaju rezervacije.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-3 sm:gap-4">
                    {barbers.map((name) => (
                      <BarberOption key={name} name={name} checked={barber === name} onChoose={() => chooseBarber(name)} />
                    ))}
                  </div>
                )}
              </Step>

              <Step number={2} title="Usluga" done={Boolean(service)} style={delay(160)}>
                {services === null ? (
                  <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
                    {[0, 1, 2, 3].map((index) => <div key={index} className="h-15 animate-pulse rounded-2xl bg-white/5" />)}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {services.map((item) => (
                      <ServiceOption key={item.name} service={item} checked={service === item.name} onChoose={() => setService(item.name)} />
                    ))}
                  </div>
                )}
              </Step>

              <Step number={3} title="Dan i vrijeme" done={Boolean(time)} style={delay(240)}>
                <DayStrip days={days} selected={date} onChoose={chooseDate} isClosed={isClosedDay} />

                <div className="mt-6" aria-live="polite">
                  {!barber ? (
                    <EmptyNote>Izaberite barbera da vidite slobodne termine.</EmptyNote>
                  ) : slotsLoading ? (
                    <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5" aria-label="Učitavanje termina">
                      {SLOT_TIMES.map((slot) => <div key={slot} className="h-12 animate-pulse rounded-xl bg-white/4" />)}
                    </div>
                  ) : slotsFailed ? (
                    <div role="alert" className="rounded-2xl border border-white/10 bg-[#071c33] px-5 py-6 text-center text-sm">
                      <p className="text-white/75">Slobodni termini se nisu učitali.</p>
                      <button
                        type="button"
                        onClick={() => setSlotsReload((count) => count + 1)}
                        className={`mt-2 rounded font-semibold text-cyan-300 underline-offset-4 hover:underline ${focusRing}`}
                      >
                        Učitaj ponovo
                      </button>
                    </div>
                  ) : noFreeSlots ? (
                    <EmptyNote>
                      {dayOver ? "Za danas više nema termina." : dayOff ? `${barber} ne radi ovaj dan.` : `${barber} je ovaj dan popunjen.`} Izaberite drugi dan.
                    </EmptyNote>
                  ) : (
                    <fieldset key={availabilityKey} className="grid min-w-0 grid-cols-4 gap-2.5 sm:grid-cols-5">
                      <legend className="sr-only">Vrijeme</legend>
                      {slots.map((slot, index) => (
                        <SlotOption
                          key={slot.time}
                          time={slot.time}
                          past={slot.past}
                          taken={slot.taken}
                          off={slot.off}
                          checked={time === slot.time}
                          style={delay(index * 22)}
                          onChoose={() => { setTime(slot.time); setError(""); }}
                        />
                      ))}
                    </fieldset>
                  )}
                </div>

                <div className="mt-8">
                  {notesOpen ? (
                    <label className="block text-sm text-white/70">
                      Napomena za barbera
                      <textarea
                        autoFocus
                        maxLength={1000}
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="Npr. kraće sa strane, duže na vrhu"
                        className="book-rise mt-2 block min-h-24 w-full resize-y rounded-2xl border border-white/10 bg-[#071c33] px-4 py-3 text-base text-white placeholder:text-white/30 transition-colors focus:border-cyan-300/60 focus:outline-none"
                      />
                    </label>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setNotesOpen(true)}
                      className={`inline-flex items-center gap-2 rounded-full text-sm font-medium text-cyan-300 transition-colors hover:text-cyan-200 ${focusRing}`}
                    >
                      <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-full border border-cyan-300/50 text-xs leading-none">+</span>
                      Dodaj napomenu za barbera
                    </button>
                  )}
                </div>
              </Step>
            </div>

            <aside ref={setTicket} className="book-rise lg:sticky lg:top-28" style={delay(320)}>
              <Ticket barber={barber} service={service} price={price} date={date} time={time} ready={complete}>
                {notes && <p className="mb-4 line-clamp-2 text-sm text-white/55">„{notes}“</p>}

                {!session.error && session.user && (
                  <p className="mb-4 text-sm text-white/55">
                    Za {session.user.name}, {formatPhone(session.user.phone)}
                  </p>
                )}
                {session.error && (
                  <p className="mb-4 text-sm text-amber-200">Prijavu nije moguće provjeriti. Osvježite stranicu.</p>
                )}
                {error && <p role="alert" className="mb-4 text-sm font-medium text-rose-300">{error}</p>}

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`flex min-h-13 w-full items-center justify-center rounded-full bg-cyan-400 px-6 text-sm font-semibold text-[#041426] transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-white/6 disabled:text-white/40 ${focusRing} ${canSubmit ? "btn-sheen" : ""}`}
                >
                  {busy ? "Šaljem zahtjev…" : missing || "Zatraži termin"}
                </button>
              </Ticket>

              {rules && (
                <p className="mt-5 px-2 text-center text-xs leading-relaxed text-white/40">
                  Termin možete zatražiti do {rules.horizonDays} dana unaprijed i imati najviše {rules.maxActiveBookings} aktivna termina odjednom.
                </p>
              )}
            </aside>

            <div
              inert={ticketInView}
              className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#071c33]/95 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 motion-reduce:transition-none lg:hidden ${
                ticketInView ? "translate-y-full" : ""
              }`}
            >
              {error && <p className="mx-auto mb-2 max-w-xl text-sm font-medium text-rose-300">{error}</p>}
              <div className="mx-auto flex max-w-xl items-center gap-3">
                <div className="min-w-0 flex-1 text-left">
                  <p className="truncate text-sm font-semibold text-white tabular-nums">
                    {time ? <>{time}<span className="font-normal text-white/60">, {longDate(date)}</span></> : "Novi termin"}
                  </p>
                  <p className="truncate text-xs text-white/50">{[barber, service].filter(Boolean).join(" · ") || "Barber, usluga i vrijeme"}</p>
                </div>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`flex min-h-11 shrink-0 items-center justify-center rounded-full bg-cyan-400 px-5 text-sm font-semibold text-[#041426] transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-white/6 disabled:text-white/40 ${focusRing}`}
                >
                  {busy ? "Šaljem…" : missing || "Zatraži termin"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

function Glow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-40 left-1/2 h-112 w-176 -translate-x-1/2 rounded-full bg-cyan-400/7 blur-[120px]"
    />
  );
}

function Step({ number, title, done, style, children }: { number: number; title: string; done: boolean; style: CSSProperties; children: ReactNode }) {
  return (
    <fieldset className="book-rise min-w-0" style={style}>
      <legend className="mb-6 flex items-center gap-4">
        <span
          aria-hidden="true"
          className={`flex size-10 items-center justify-center rounded-full border font-numeral text-base font-bold leading-none transition-all duration-500 ${
            done ? "border-cyan-300 bg-cyan-400 text-[#041426] shadow-[0_0_24px_rgba(34,211,238,0.35)]" : "border-white/15 text-white/45"
          }`}
        >
          {number}
        </span>
        <span className="text-xl font-semibold text-white">{title}</span>
      </legend>
      {children}
    </fieldset>
  );
}

function CheckBadge() {
  return (
    <span aria-hidden="true" className="pop-in flex size-6 items-center justify-center rounded-full bg-cyan-400 text-[#041426] shadow-[0_0_16px_rgba(34,211,238,0.5)]">
      <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

function BarberOption({ name, checked, onChoose }: { name: string; checked: boolean; onChoose: () => void }) {
  const photo = barberPhotos[name];
  return (
    <label className="group relative block cursor-pointer">
      <input type="radio" name="barber" value={name} checked={checked} onChange={onChoose} className="peer sr-only" />
      <span
        className={`relative block overflow-hidden rounded-2xl border transition-all duration-500 ${peerFocusRing} ${
          checked ? "border-cyan-300/70 shadow-[0_18px_50px_-18px_rgba(34,211,238,0.55)]" : "border-white/10 group-hover:border-white/25"
        }`}
      >
        <span className="block aspect-4/5 overflow-hidden bg-[#071c33]">
          {photo ? (
            <img
              src={photo.src}
              alt=""
              className={`h-full w-full object-cover ${photo.position} transition duration-700 ease-out ${
                checked ? "scale-105" : "brightness-[0.6] grayscale-[0.7] group-hover:brightness-75 group-hover:grayscale-[0.3]"
              }`}
            />
          ) : (
            <span className="flex h-full items-center justify-center font-numeral text-4xl font-bold text-cyan-300/60">{name.charAt(0)}</span>
          )}
        </span>
        <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-[#041426] via-[#041426]/70 to-transparent px-3 pt-10 pb-3 text-center">
          <span className={`text-base font-semibold transition-colors sm:text-lg ${checked ? "text-cyan-200" : "text-white"}`}>{name}</span>
        </span>
        {checked && <span className="absolute top-2.5 right-2.5"><CheckBadge /></span>}
      </span>
    </label>
  );
}

function ServiceOption({ service, checked, onChoose }: { service: Service; checked: boolean; onChoose: () => void }) {
  return (
    <label className="group relative block cursor-pointer">
      <input type="radio" name="service" value={service.name} checked={checked} onChange={onChoose} className="peer sr-only" />
      <span
        className={`flex min-h-15 items-center gap-4 rounded-2xl border px-4 transition-all duration-300 ${peerFocusRing} ${
          checked ? "border-cyan-300/60 bg-cyan-400/10" : "border-white/10 bg-[#071c33]/70 group-hover:border-white/25"
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${checked ? "border-cyan-300" : "border-white/25"}`}
        >
          {checked && <span className="pop-in size-2 rounded-full bg-cyan-300" />}
        </span>
        <span className="flex-1 font-medium text-white">{service.name}</span>
        <span className={`text-sm whitespace-nowrap tabular-nums transition-colors ${checked ? "text-cyan-200" : "text-white/50"}`}>{service.price}</span>
      </span>
    </label>
  );
}

function SlotOption({ time, past, taken, off, checked, style, onChoose }: {
  time: string; past: boolean; taken: boolean; off: boolean; checked: boolean; style: CSSProperties; onChoose: () => void;
}) {
  const unavailable = past || taken;
  return (
    <label className={`slot-in relative ${unavailable ? "cursor-not-allowed" : "cursor-pointer"}`} style={style}>
      <input type="radio" name="time" value={time} checked={checked} disabled={unavailable} onChange={onChoose} className="peer sr-only" />
      <span
        title={off ? "Barber ne radi" : taken ? "Zauzeto" : past ? "Prošlo" : undefined}
        className={`flex h-12 items-center justify-center rounded-xl border text-sm font-semibold tabular-nums transition-all duration-200 ${peerFocusRing} ${
          checked
            ? "scale-[1.04] border-cyan-300 bg-cyan-400 text-[#041426] shadow-[0_10px_30px_-8px_rgba(34,211,238,0.6)]"
            : unavailable
              ? `border-transparent bg-white/3 text-white/20 ${taken ? "line-through" : ""}`
              : "border-white/10 bg-[#071c33]/70 text-white hover:-translate-y-0.5 hover:border-cyan-300/50"
        }`}
      >
        {time}
        {taken && <span className="sr-only">{off ? ", barber ne radi" : ", zauzeto"}</span>}
      </span>
    </label>
  );
}

function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-white/15 px-5 py-8 text-center text-sm text-white/55">{children}</p>;
}

function DayStrip({ days, selected, onChoose, isClosed }: {
  days: string[]; selected: string; onChoose: (day: string) => void; isClosed: (day: string) => boolean;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const updateEdges = () => {
    const strip = stripRef.current;
    if (!strip) return;
    setEdges({ start: strip.scrollLeft <= 4, end: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 4 });
  };
  // Pages by exactly what is visible (the strip's width plus one gap): a full week from sm up.
  const page = (direction: 1 | -1) => {
    const strip = stripRef.current;
    if (strip) strip.scrollBy({ left: direction * (strip.clientWidth + 8), behavior: "smooth" });
  };
  const arrow = `hidden size-10 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/70 transition-all hover:border-cyan-300/50 hover:text-cyan-200 disabled:pointer-events-none disabled:opacity-25 sm:flex ${focusRing}`;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <button type="button" onClick={() => page(-1)} disabled={edges.start} className={arrow} aria-label="Prethodna sedmica">
        <Chevron flip />
      </button>
      <div
        ref={stripRef}
        onScroll={updateEdges}
        data-lenis-prevent
        role="radiogroup"
        aria-label="Dan"
        className="no-scrollbar flex min-w-0 flex-1 snap-x snap-mandatory gap-2 overflow-x-auto py-1"
      >
        {days.map((day, index) => {
          const chip = dayChip(day);
          const checked = selected === day;
          const closed = isClosed(day);
          const label = index === 0 ? "Danas" : index === 1 ? "Sutra" : chip?.weekday;
          return (
            <label
              key={day}
              // Exactly five days fit on phones and a full week from sm up, so the strip never shows half a day.
              className={`relative w-[calc((100%-4*0.5rem)/5)] shrink-0 snap-start sm:w-[calc((100%-6*0.5rem)/7)] ${closed ? "cursor-not-allowed" : "cursor-pointer"}`}
              title={closed ? `${longDate(day)}: ne radimo` : longDate(day)}
            >
              <input
                type="radio"
                name="day"
                value={day}
                checked={checked}
                disabled={closed}
                onChange={() => onChoose(day)}
                aria-label={closed ? `${longDate(day)}, ne radimo` : longDate(day)}
                className="peer sr-only"
              />
              <span
                className={`flex flex-col items-center rounded-2xl border py-3 transition-all duration-300 ${peerFocusRing} ${
                  checked
                    ? "border-cyan-300 bg-cyan-400 text-[#041426] shadow-[0_12px_30px_-10px_rgba(34,211,238,0.6)]"
                    : closed
                      ? "border-transparent bg-white/[0.02] text-white/25"
                      : "border-white/10 bg-[#071c33]/70 text-white hover:border-white/25"
                }`}
              >
                <span className={`text-xs font-medium ${checked ? "" : closed ? "" : "text-white/55"}`}>{label}</span>
                <span className="my-0.5 font-numeral text-2xl font-bold leading-tight tabular-nums">{chip?.day}</span>
                <span className={`text-xs ${checked ? "" : closed ? "" : "text-white/45"}`}>{closed ? "zatvoreno" : chip?.month}</span>
              </span>
            </label>
          );
        })}
      </div>
      <button type="button" onClick={() => page(1)} disabled={edges.end} className={arrow} aria-label="Sljedeća sedmica">
        <Chevron />
      </button>
    </div>
  );
}

function Chevron({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`size-4 ${flip ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

/** The live appointment card: fills in as the visitor chooses and holds the action. */
function Ticket({ barber, service, price, date, time, ready, stamp, children }: Requested & { ready: boolean; stamp?: string; children: ReactNode }) {
  const edge = ready ? "border-cyan-300/35" : "border-white/10";
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border bg-linear-to-b from-[#0b2a48] to-[#071c33] transition-[border-color,box-shadow] duration-700 ${edge} ${
        ready ? "shadow-[0_30px_90px_-30px_rgba(34,211,238,0.45)]" : "shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]"
      }`}
    >
      {/* The pole starts turning once the appointment is complete. */}
      <div aria-hidden="true" className={`barber-pole h-1.5 transition-opacity duration-700 ${ready ? "" : "barber-pole-paused opacity-40"}`} />

      <div className="px-7 pt-7 pb-7 text-center">
        <p className="text-sm text-white/45">Urban Barbershop</p>

        <div className="relative mt-4 flex h-20 items-center justify-center overflow-hidden">
          <p key={time} className={`font-numeral text-7xl font-bold leading-none tabular-nums ${time ? "roll-in text-white" : "text-white/15"}`}>
            {time || "--:--"}
          </p>
        </div>
        <p key={date} className="roll-in mt-2 text-sm text-cyan-200/80 first-letter:uppercase">{longDate(date)}</p>

        {stamp && (
          <span className="stamp-in absolute top-12 right-5 rounded-lg border-2 border-amber-300/80 px-2.5 py-1 text-xs font-bold text-amber-200">
            {stamp}
          </span>
        )}

        <dl className="mt-7 space-y-3 text-left text-sm">
          <TicketRow label="Barber" value={barber} placeholder="Nije izabran" />
          <TicketRow label="Usluga" value={service} placeholder="Nije izabrana" />
          <TicketRow label="Cijena" value={price} placeholder="—" />
        </dl>
      </div>

      <div aria-hidden="true" className="relative mx-7 border-t border-dashed border-white/15">
        <span className={`absolute -top-3 -left-10 size-6 rounded-full border bg-[#041426] transition-colors duration-700 ${edge}`} />
        <span className={`absolute -top-3 -right-10 size-6 rounded-full border bg-[#041426] transition-colors duration-700 ${edge}`} />
      </div>

      <div className="px-7 pt-6 pb-7">{children}</div>
    </div>
  );
}

function TicketRow({ label, value, placeholder }: { label: string; value: string; placeholder: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-white/45">{label}</dt>
      <dd key={value} className={`text-right ${value ? "roll-in font-semibold text-white" : "text-white/25"}`}>
        {value || placeholder}
      </dd>
    </div>
  );
}

function RequestSent({ requested, onAnother }: { requested: Requested; onAnother: () => void }) {
  return (
    <section className="relative min-h-[calc(100svh-5rem)] overflow-hidden bg-[#041426] px-5 pt-14 pb-24 sm:px-8 sm:pt-20">
      <Glow />
      <div className="relative mx-auto max-w-sm">
        <header className="book-rise text-center">
          <h1 className="text-5xl leading-none text-white sm:text-6xl">Termin zatražen</h1>
          <p role="status" className="mt-5 text-base leading-relaxed text-white/60">
            {requested.barber} će potvrditi vaš zahtjev. Status termina vidite na svom profilu.
          </p>
        </header>
        <div className="book-rise mt-10 text-left" style={delay(120)}>
          <Ticket {...requested} ready stamp="Na čekanju">
            <div className="flex flex-col gap-2">
              <Link
                to="/profile"
                className={`flex min-h-13 items-center justify-center rounded-full bg-cyan-400 px-6 text-sm font-semibold text-[#041426] transition-colors hover:bg-cyan-300 ${focusRing}`}
              >
                Pogledaj moje termine
              </Link>
              <button
                type="button"
                onClick={onAnother}
                className={`min-h-11 rounded-full text-sm font-semibold text-white/65 transition-colors hover:text-white ${focusRing}`}
              >
                Zatraži još jedan termin
              </button>
            </div>
          </Ticket>
        </div>
      </div>
    </section>
  );
}
