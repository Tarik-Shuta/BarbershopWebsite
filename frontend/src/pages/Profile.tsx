import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useSession } from "../lib/session.ts";
import { SHOP_TIME_ZONE, dateInput, daysBetween, today } from "../lib/dates.ts";
import PageLoader from "../components/PageLoader.tsx";
import { formatPhone } from "../lib/phone.ts";
import { barberPhotos } from "../components/barberPhotos.ts";

type Booking = {
  id: string;
  barber: string;
  service: string;
  startsAt: string;
  notes?: string | null;
  status: "PENDING" | "CONFIRMED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  cancelledBy?: "CUSTOMER" | "BARBER" | null;
  cancellationReason?: string | null;
};

const timeFormat = new Intl.DateTimeFormat("bs-BA", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: SHOP_TIME_ZONE });
const longDateFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "long", day: "numeric", month: "long", timeZone: SHOP_TIME_ZONE });
const dayFormat = new Intl.DateTimeFormat("bs-BA", { day: "numeric", timeZone: SHOP_TIME_ZONE });
const monthFormat = new Intl.DateTimeFormat("bs-BA", { month: "short", timeZone: SHOP_TIME_ZONE });
const weekdayFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "short", timeZone: SHOP_TIME_ZONE });

const STATUS: Record<Booking["status"], { label: string; style: string }> = {
  PENDING: { label: "Na čekanju", style: "border-amber-300/30 bg-amber-300/10 text-amber-200" },
  CONFIRMED: { label: "Potvrđen", style: "border-cyan-300/30 bg-cyan-300/10 text-cyan-200" },
  DECLINED: { label: "Odbijen", style: "border-rose-300/30 bg-rose-300/10 text-rose-200" },
  CANCELLED: { label: "Otkazan", style: "border-white/15 bg-white/5 text-white/55" },
  EXPIRED: { label: "Bez odgovora", style: "border-white/15 bg-white/5 text-white/55" },
};
const BARBER_CANCELLED = { label: "Otkazao barber", style: "border-rose-300/30 bg-rose-300/10 text-rose-200" };
const statusOf = (booking: Booking) =>
  booking.status === "CANCELLED" && booking.cancelledBy === "BARBER" ? BARBER_CANCELLED : STATUS[booking.status];

/** How far back unanswered requests stay on the profile. */
const EXPIRED_VISIBLE_DAYS = 14;

// Until /booking-rules answers; the backend enforces the real cutoff either way.
const DEFAULT_CANCELLATION_CUTOFF_HOURS = 2;
const CANCEL_ERROR = "Termin trenutno nije moguće otkazati.";

const isActive = (booking: Booking) => booking.status === "PENDING" || booking.status === "CONFIRMED";

function hoursLabel(hours: number) {
  const unit = hours % 10 === 1 && hours % 100 !== 11 ? "sat" : hours % 10 >= 2 && hours % 10 <= 4 && (hours % 100 < 12 || hours % 100 > 14) ? "sata" : "sati";
  return `${hours} ${unit}`;
}

/** "Danas", "Sutra", "Za 3 dana", "Za 21 dan": how far away an appointment is, in shop days. */
function untilLabel(startsAt: Date) {
  const days = daysBetween(today(), dateInput(startsAt));
  if (days <= 0) return "Danas";
  if (days === 1) return "Sutra";
  return `Za ${days} ${days % 10 === 1 && days % 100 !== 11 ? "dan" : "dana"}`;
}

const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
const LOAD_ERROR = "Termine trenutno nije moguće učitati.";

export default function Profile() {
  const session = useSession();
  const userId = session.user?.id;
  const userRole = session.user?.role;
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [now] = useState(() => Date.now());
  const [cutoffHours, setCutoffHours] = useState(DEFAULT_CANCELLATION_CUTOFF_HOURS);

  useEffect(() => {
    let active = true;
    void api("/booking-rules").then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as { cancellationCutoffHours?: number };
      if (active && typeof result.cancellationCutoffHours === "number") setCutoffHours(result.cancellationCutoffHours);
    }).catch(() => undefined); // Only shapes the buttons; the backend enforces the cutoff.
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!session.ready || session.error) return;
    if (!userId) {
      navigate("/account", { replace: true });
      return;
    }
    if (userRole === "BARBER") {
      navigate("/barber", { replace: true });
      return;
    }

    let active = true;
    void api("/bookings/mine")
      .then(async (response) => {
        const result = await response.json() as { error?: string; bookings?: Booking[] };
        if (!response.ok) throw new Error(result.error ?? LOAD_ERROR);
        if (active) setBookings(result.bookings ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : LOAD_ERROR);
      });
    return () => { active = false; };
  }, [navigate, session.ready, session.error, userId, userRole, reload]);

  if (!session.ready) return <PageLoader />;
  if (session.error) {
    return (
      <div className="flex min-h-[calc(100svh-5rem)] items-center justify-center bg-[#041426] px-5 text-center text-sm text-white/70">
        Prijavu trenutno nije moguće provjeriti. Osvježite stranicu.
      </div>
    );
  }
  if (!session.user || session.user.role === "BARBER") return null;

  const time = (booking: Booking) => new Date(booking.startsAt).getTime();
  const upcoming = (bookings ?? []).filter((booking) => time(booking) > now).sort((a, b) => time(a) - time(b));
  const next = upcoming.find(isActive);
  const laterUpcoming = upcoming.filter((booking) => booking !== next);
  const expired = (bookings ?? [])
    .filter((booking) => booking.status === "EXPIRED" && time(booking) > now - EXPIRED_VISIBLE_DAYS * 86_400_000)
    .sort((a, b) => time(b) - time(a));
  const history = (bookings ?? [])
    .filter((booking) => booking.status === "CONFIRMED" && time(booking) <= now)
    .sort((a, b) => time(b) - time(a));

  const initials = session.user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");

  const cancelProps = {
    cutoffHours,
    now,
    onCancelled: (updated: Booking) => setBookings((current) => current?.map((booking) => booking.id === updated.id ? updated : booking) ?? null),
  };

  function retry() {
    setError("");
    setBookings(null);
    setReload((count) => count + 1);
  }

  return (
    <section className="relative min-h-[calc(100svh-5rem)] overflow-hidden bg-[#041426] px-5 pt-14 pb-24 text-white sm:px-8 sm:pt-20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-112 w-176 -translate-x-1/2 rounded-full bg-cyan-400/7 blur-[120px]"
      />

      <div className="relative mx-auto max-w-2xl">
        <header className="book-rise flex flex-col items-center text-center">
          <span
            aria-hidden="true"
            className="flex size-20 items-center justify-center rounded-full border border-cyan-300/30 bg-linear-to-b from-[#0b2a48] to-[#071c33] font-numeral text-2xl font-bold text-cyan-200 shadow-[0_0_40px_-8px_rgba(34,211,238,0.35)]"
          >
            {initials}
          </span>
          <h1 className="mt-5 text-4xl leading-tight break-words text-balance text-white sm:text-5xl">
            <span className="sr-only">Moj profil: </span>
            {session.user.name}
          </h1>
          <div className="mt-3 flex flex-col items-center gap-x-5 gap-y-1 text-sm text-white/55 sm:flex-row">
            <span className="max-w-full [overflow-wrap:anywhere]">{session.user.email}</span>
            <span aria-hidden="true" className="hidden size-1 rounded-full bg-white/25 sm:block" />
            <span>{formatPhone(session.user.phone)}</span>
          </div>
          <Link
            to="/book"
            className={`mt-7 inline-flex min-h-12 items-center rounded-full bg-cyan-400 px-7 text-sm font-semibold text-[#041426] transition-colors hover:bg-cyan-300 ${focusRing}`}
          >
            Zakaži novi termin
          </Link>
        </header>

        <div className="mt-14 space-y-12 text-left">
          {error ? (
            <div role="alert" className="book-rise rounded-3xl border border-white/10 bg-[#071c33] p-8 text-center" style={delay(100)}>
              <p className="font-semibold">{error}</p>
              <button
                type="button"
                onClick={retry}
                className={`mt-3 rounded font-semibold text-cyan-300 underline-offset-4 hover:underline ${focusRing}`}
              >
                Učitaj ponovo
              </button>
            </div>
          ) : bookings === null ? (
            <div className="space-y-4" aria-label="Učitavanje termina">
              <div className="h-64 animate-pulse rounded-3xl bg-white/4" />
              <div className="h-20 animate-pulse rounded-2xl bg-white/4" />
              <div className="h-20 animate-pulse rounded-2xl bg-white/4" />
            </div>
          ) : (
            <>
              <Section title="Sljedeći termin" style={delay(100)}>
                {next ? (
                  <NextAppointment key={next.id} booking={next} {...cancelProps} />
                ) : (
                  <div className="rounded-3xl border border-dashed border-white/15 px-6 py-10 text-center">
                    <p className="text-white/70">Nemate zakazanih termina.</p>
                    <Link to="/book" className={`mt-2 inline-block rounded font-semibold text-cyan-300 underline-offset-4 hover:underline ${focusRing}`}>
                      Izaberite barbera i vrijeme
                    </Link>
                  </div>
                )}
              </Section>

              {laterUpcoming.length > 0 && (
                <Section title="Ostali termini" count={laterUpcoming.length} style={delay(180)}>
                  <BookingList bookings={laterUpcoming} {...cancelProps} />
                </Section>
              )}

              {expired.length > 0 && (
                <Section title="Zahtjevi bez odgovora" count={expired.length} style={delay(220)}>
                  <p className="mb-3 text-sm text-white/55">
                    Barber nije stigao odgovoriti prije termina. Ako vam termin i dalje treba, zakažite novi.
                  </p>
                  <BookingList bookings={expired} {...cancelProps} />
                </Section>
              )}

              <Section title="Prethodna šišanja" count={history.length} style={delay(260)}>
                {history.length ? (
                  <BookingList bookings={history} past {...cancelProps} />
                ) : (
                  <p className="rounded-2xl border border-dashed border-white/15 px-6 py-8 text-center text-sm text-white/55">
                    Ovdje će se pojaviti vaša šišanja nakon prvog termina.
                  </p>
                )}
              </Section>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Section({ title, count, style, children }: { title: string; count?: number; style: CSSProperties; children: ReactNode }) {
  return (
    <section className="book-rise" style={style} aria-label={title}>
      <h2 className="mb-4 flex items-center gap-3 text-lg font-semibold text-white">
        {title}
        {count !== undefined && count > 0 && (
          <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-xs font-semibold text-white/60 tabular-nums">{count}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

function StatusBadge({ booking }: { booking: Booking }) {
  const { label, style } = statusOf(booking);
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}

type CancelProps = { cutoffHours: number; now: number; onCancelled: (booking: Booking) => void };

/** "Otkaži termin" with an inline confirmation step, for one active upcoming booking. */
function CancelControl({ booking, cutoffHours, now, onCancelled, className = "" }: CancelProps & { booking: Booking; className?: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!isActive(booking)) return null;
  const deadline = new Date(booking.startsAt).getTime() - cutoffHours * 60 * 60 * 1000;
  if (now > deadline) {
    return (
      <p className={`text-sm text-white/45 ${className}`}>
        Otkazivanje je moguće najkasnije {hoursLabel(cutoffHours)} prije termina. Za izmjene nas nazovite.
      </p>
    );
  }

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      const response = await api(`/bookings/${encodeURIComponent(booking.id)}/cancel`, { method: "PATCH" });
      const result = await response.json() as { error?: string; booking?: Booking };
      if (!response.ok || !result.booking) throw new Error(result.error ?? CANCEL_ERROR);
      setConfirming(false);
      onCancelled(result.booking);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : CANCEL_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={className}>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-white/75">Otkazati ovaj termin?</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void cancel()}
            className={`min-h-10 rounded-full border border-rose-300/40 bg-rose-300/10 px-4 font-semibold text-rose-200 transition-colors hover:bg-rose-300/20 disabled:opacity-60 ${focusRing}`}
          >
            {busy ? "Otkazujem…" : "Da, otkaži"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setConfirming(false); setError(""); }}
            className={`min-h-10 rounded-full px-3 font-semibold text-white/70 hover:text-white disabled:opacity-60 ${focusRing}`}
          >
            Ne
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`min-h-10 rounded font-semibold text-sm text-white/60 underline-offset-4 hover:text-rose-200 hover:underline ${focusRing}`}
        >
          Otkaži termin
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-200">{error}</p>}
    </div>
  );
}

/** The next appointment, in the same card style as the booking page. */
function NextAppointment({ booking, ...cancelProps }: CancelProps & { booking: Booking }) {
  const startsAt = new Date(booking.startsAt);
  const photo = barberPhotos[booking.barber];
  const confirmed = booking.status === "CONFIRMED";

  return (
    <article
      className={`relative overflow-hidden rounded-3xl border bg-linear-to-b from-[#0b2a48] to-[#071c33] ${
        confirmed ? "border-cyan-300/35 shadow-[0_30px_90px_-30px_rgba(34,211,238,0.45)]" : "border-white/10 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]"
      }`}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-x-10 top-0 h-px bg-linear-to-r from-transparent to-transparent ${confirmed ? "via-cyan-300/80" : "via-amber-300/60"}`}
      />

      <div className="flex flex-col items-center gap-6 px-7 py-8 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
        <div>
          <p className="mb-3 text-sm font-medium text-white/50">{untilLabel(startsAt)}</p>
          <p className="font-numeral text-7xl font-bold leading-none text-white tabular-nums">{timeFormat.format(startsAt)}</p>
          <p className="mt-2 text-sm text-cyan-200/80 first-letter:uppercase">{longDateFormat.format(startsAt)}</p>
        </div>
        <StatusBadge booking={booking} />
      </div>

      <div aria-hidden="true" className="relative mx-7 border-t border-dashed border-white/15">
        <span className={`absolute -top-3 -left-10 size-6 rounded-full border bg-[#041426] ${confirmed ? "border-cyan-300/35" : "border-white/10"}`} />
        <span className={`absolute -top-3 -right-10 size-6 rounded-full border bg-[#041426] ${confirmed ? "border-cyan-300/35" : "border-white/10"}`} />
      </div>

      <div className="flex items-center gap-4 px-7 py-6">
        <span className="size-12 shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#071c33]">
          {photo ? (
            <img src={photo.src} alt="" className={`h-full w-full object-cover ${photo.position}`} />
          ) : (
            <span className="flex h-full items-center justify-center font-numeral text-lg font-bold text-cyan-300/70">{booking.barber.charAt(0)}</span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">{booking.service}</p>
          <p className="text-sm text-white/55">kod {booking.barber}</p>
        </div>
      </div>
      {!confirmed && (
        <p className="border-t border-white/8 px-7 py-4 text-sm text-white/55">
          Termin još nije potvrđen. Status se ovdje mijenja čim {booking.barber} odgovori.
        </p>
      )}
      <CancelControl key={booking.id} booking={booking} {...cancelProps} className="border-t border-white/8 px-7 py-3" />
    </article>
  );
}

function BookingList({ bookings, past = false, ...cancelProps }: CancelProps & { bookings: Booking[]; past?: boolean }) {
  return (
    <ul className="space-y-2.5">
      {bookings.map((booking) => {
        const startsAt = new Date(booking.startsAt);
        return (
          <li
            key={booking.id}
            className={`rounded-2xl border border-white/10 bg-[#071c33]/70 p-3 pr-4 ${past || booking.status === "CANCELLED" ? "opacity-80" : ""}`}
          >
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="flex w-14 shrink-0 flex-col items-center rounded-xl bg-white/4 py-1.5 leading-none">
                <span className="text-[11px] text-white/50">{weekdayFormat.format(startsAt)}</span>
                <span className="my-0.5 font-numeral text-xl font-bold leading-tight text-white tabular-nums">{dayFormat.format(startsAt).replace(".", "")}</span>
                <span className="text-[11px] text-white/50">{monthFormat.format(startsAt).replace(".", "")}</span>
              </span>
              {/* On phones the status sits under the details, so the service name keeps the full width. */}
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words text-white">{booking.service}</p>
                <p className="mt-0.5 text-sm text-white/55">
                  <span className="sr-only">{longDateFormat.format(startsAt)}, </span>
                  {timeFormat.format(startsAt)}, {booking.barber}
                </p>
                <div className="mt-1.5 sm:hidden">
                  {past ? <span className="text-xs text-white/40">Završeno</span> : <StatusBadge booking={booking} />}
                </div>
              </div>
              <div className="hidden shrink-0 sm:block">
                {past ? <span className="text-xs text-white/40">Završeno</span> : <StatusBadge booking={booking} />}
              </div>
            </div>
            {booking.status === "CANCELLED" && booking.cancelledBy === "BARBER" && (
              <p className="mt-2 border-t border-white/8 pt-2 text-sm text-white/65 sm:pl-18">
                {booking.barber} je otkazao ovaj termin{booking.cancellationReason ? `: „${booking.cancellationReason}”` : "."}
              </p>
            )}
            {!past && <CancelControl booking={booking} {...cancelProps} className="mt-2 border-t border-white/8 pt-1 sm:pl-18" />}
          </li>
        );
      })}
    </ul>
  );
}
