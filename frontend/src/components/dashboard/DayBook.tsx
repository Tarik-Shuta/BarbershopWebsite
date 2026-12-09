import { Fragment, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Mail, Phone, Plus, X } from "lucide-react";
import { addDays, localDateTime, longDate, today } from "../../lib/dates.ts";
import { formatPhone } from "../../lib/phone.ts";
import {
  dateParts, EXPIRING_SOON_MS, SLOT_MS, SLOT_TIMES, capitalize, clock, dayName, fieldClass, focusRing, ghostButton, inBlock, plural,
  type Blocked, type Booking,
} from "./shared.ts";

type Props = {
  date: string;
  onDateChange: (date: string) => void;
  confirmed: Booking[];
  pending: Booking[];
  blocked: Blocked[];
  loading: boolean;
  nowMs: number;
  /** Requests that arrived while the dashboard was open. */
  freshIds: ReadonlySet<string>;
  onBookSlot: (time: string) => void;
  onDecide: (id: string, status: "CONFIRMED" | "DECLINED") => Promise<void>;
  onCancel: (id: string, reason: string) => Promise<boolean>;
};

/** One line in the day: a booking, or a stretch of time off clipped to opening hours. */
type Entry =
  | { kind: "booking"; start: number; booking: Booking }
  | { kind: "off"; start: number; end: number; wholeDay: boolean };

/**
 * The barber's day as a short agenda: only booked slots (confirmed clients and
 * requests awaiting an answer), plus any time off, with a "now" marker today.
 */
export default function DayBook({ date, onDateChange, confirmed, pending, blocked, loading, nowMs, freshIds, onBookSlot, onDecide, onCancel }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const isToday = date === today();
  const parts = dateParts(date);
  const relativeDay = dayName(date);
  const isRelative = relativeDay === "Danas" || relativeDay === "Sutra" || relativeDay === "Jučer";

  const opening = new Date(localDateTime(date, SLOT_TIMES[0]!)).getTime();
  const closing = new Date(localDateTime(date, SLOT_TIMES.at(-1)!)).getTime() + SLOT_MS;

  const entries: Entry[] = [
    ...[...confirmed, ...pending].map((booking) => ({ kind: "booking" as const, start: new Date(booking.startsAt).getTime(), booking })),
    ...blocked.flatMap((block) => {
      const start = Math.max(new Date(block.startsAt).getTime(), opening);
      const end = Math.min(new Date(block.endsAt).getTime(), closing);
      return start < end ? [{ kind: "off" as const, start, end, wholeDay: start === opening && end === closing }] : [];
    }),
  ].sort((a, b) => a.start - b.start);

  const freeCount = SLOT_TIMES.filter((time) => {
    const start = new Date(localDateTime(date, time));
    return start.getTime() > nowMs
      && !inBlock(start, blocked)
      && !entries.some((entry) => entry.kind === "booking" && entry.start === start.getTime());
  }).length;
  const summary = [
    confirmed.length ? plural(confirmed.length, "klijent", "klijenta", "klijenata") : "Nema klijenata",
    pending.length ? plural(pending.length, "zahtjev čeka", "zahtjeva čekaju", "zahtjeva čeka") : "",
    freeCount ? plural(freeCount, "slobodan termin", "slobodna termina", "slobodnih termina") : "",
  ].filter(Boolean).join(", ");

  // Today, a "now" line separates what is over from what is coming (only during opening hours).
  const nowMarkerAt = isToday && nowMs >= opening && nowMs < closing && entries.length
    ? entries.findIndex((entry) => entry.start > nowMs)
    : -2;
  const nowLabel = clock(new Date(nowMs).toISOString());

  return (
    <section aria-labelledby="day-heading">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          {/* A page from an appointment book: the day number large, weekday and month beside it. */}
          <h2 id="day-heading" aria-label={`${isRelative ? `${relativeDay}, ` : ""}${longDate(date)}`} className="m-0! flex items-center gap-4 text-base! font-semibold! tracking-tight!">
            <span aria-hidden="true" className="font-semibold tracking-tight text-7xl leading-[0.8] text-white tabular-nums sm:text-8xl">{parts.day}</span>
            <span aria-hidden="true" className="flex min-w-0 flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tracking-tight text-2xl leading-none text-white sm:text-3xl">{capitalize(parts.weekday)}</span>
                {isRelative && (
                  <span className="rounded-full border border-brass/50 bg-brass/10 px-2.5 text-xs font-semibold leading-5 text-brass">{relativeDay}</span>
                )}
              </span>
              <span className="text-sm text-white/55">{parts.month} {parts.year}.</span>
            </span>
          </h2>
          <p className="mt-4 text-sm text-white/60" aria-live="polite">{loading ? "Učitavanje…" : summary}</p>
        </div>

        <div className="flex items-center gap-2">
          {!isToday && (
            <button type="button" onClick={() => onDateChange(today())} className={`${ghostButton} px-4`}>
              Danas
            </button>
          )}
          <div className="flex items-center rounded-full border border-white/15">
            <button type="button" onClick={() => onDateChange(addDays(date, -1))} aria-label="Prethodni dan" className={`flex size-11 items-center justify-center rounded-full text-white/70 hover:text-white ${focusRing}`}>
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <label className="relative">
              <span className="sr-only">Izaberi dan</span>
              <input
                type="date"
                value={date}
                onChange={(event) => event.target.value && onDateChange(event.target.value)}
                className={`h-11 w-[8.5rem] rounded-full bg-transparent px-2 text-center text-sm text-white/80 [color-scheme:dark] ${focusRing}`}
              />
            </label>
            <button type="button" onClick={() => onDateChange(addDays(date, 1))} aria-label="Sljedeći dan" className={`flex size-11 items-center justify-center rounded-full text-white/70 hover:text-white ${focusRing}`}>
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {loading && entries.length === 0 ? (
        <div className="mt-8 space-y-3 border-t border-rule pt-4" aria-hidden="true">
          {[0, 1, 2].map((index) => <div key={index} className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />)}
        </div>
      ) : entries.length === 0 ? (
        <div className={`mt-8 rounded-2xl border border-dashed border-rule px-6 py-14 text-center transition-opacity ${loading ? "opacity-50" : ""}`}>
          <p className="text-2xl font-medium tracking-tight text-white/80">Nema zakazanih termina</p>
          <p className="mt-2 text-sm text-white/55">
            {freeCount ? "Svi termini ovog dana su slobodni." : "Za ovaj dan više nema slobodnih termina."}
          </p>
          {freeCount > 0 && (
            <button type="button" onClick={() => onBookSlot("")} className={`${ghostButton} mt-6`}>
              <Plus className="size-4" aria-hidden="true" /> Rezerviši termin
            </button>
          )}
        </div>
      ) : (
        <ol className={`mt-8 border-t border-rule transition-opacity ${loading ? "opacity-50" : ""}`} aria-label={`Termini, ${longDate(date)}`}>
          {entries.map((entry, index) => (
            <Fragment key={entry.kind === "booking" ? entry.booking.id : `off-${entry.start}`}>
              {index === nowMarkerAt && <NowMarker label={nowLabel} />}
              <li className="grid grid-cols-[3.75rem_minmax(0,1fr)] border-b border-rule sm:grid-cols-[5rem_minmax(0,1fr)]">
                <time
                  dateTime={new Date(entry.start).toISOString()}
                  className={`pt-4 text-lg font-medium text-white/80 tabular-nums ${entry.kind === "booking" && entry.start + SLOT_MS <= nowMs ? "opacity-40" : ""}`}
                >
                  {clock(new Date(entry.start).toISOString())}
                </time>
                <div className="py-2">
                  {entry.kind === "booking" ? (
                    <BookingBlock
                      booking={entry.booking}
                      fresh={freshIds.has(entry.booking.id)}
                      past={entry.start + SLOT_MS <= nowMs}
                      open={openId === entry.booking.id}
                      onToggle={() => setOpenId((current) => (current === entry.booking.id ? null : entry.booking.id))}
                      nowMs={nowMs}
                      onDecide={onDecide}
                      onCancel={onCancel}
                    />
                  ) : (
                    <p className="hatch rounded-xl px-3 py-3 text-sm text-white/60">
                      {entry.wholeDay
                        ? "Ne radi ovaj dan"
                        : entry.start === opening
                          ? `Počinje u ${clock(new Date(entry.end).toISOString())}`
                          : entry.end === closing
                            ? "Kraj radnog dana"
                            : `Neradno do ${clock(new Date(entry.end).toISOString())}`}
                    </p>
                  )}
                </div>
              </li>
            </Fragment>
          ))}
          {nowMarkerAt === -1 && <NowMarker label={nowLabel} />}
        </ol>
      )}
    </section>
  );
}

function BookingBlock({ booking, fresh, past, open, onToggle, nowMs, onDecide, onCancel }: {
  booking: Booking;
  fresh: boolean;
  past: boolean;
  open: boolean;
  onToggle: () => void;
  nowMs: number;
  onDecide: Props["onDecide"];
  onCancel: Props["onCancel"];
}) {
  const pending = booking.status === "PENDING";
  const [deciding, setDeciding] = useState(false);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const startsMs = new Date(booking.startsAt).getTime();
  const expiringSoon = pending && startsMs - nowMs < EXPIRING_SOON_MS;

  async function decide(status: "CONFIRMED" | "DECLINED") {
    setDeciding(true);
    try { await onDecide(booking.id, status); } finally { setDeciding(false); }
  }

  async function submitCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cancelReason === null) return;
    setCancelBusy(true);
    try {
      if (await onCancel(booking.id, cancelReason)) setCancelReason(null);
    } finally {
      setCancelBusy(false);
    }
  }

  return (
    <div
      className={`rounded-xl border-l-[3px] ${
        pending ? "border border-l-[3px] border-dashed border-brass/60 bg-brass/[0.06]" : "border-cyan-300 bg-cyan-400/[0.09]"
      } ${past ? "opacity-55" : ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${focusRing}`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-semibold text-white">{booking.name}</span>
            {fresh && <NewTag />}
          </span>
          <span className="block truncate text-sm text-white/60">
            {booking.service}
            {pending && <span className="text-brass">{expiringSoon ? ", odgovorite uskoro" : ", čeka odgovor"}</span>}
          </span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-white/40 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {pending && !past && (
        <div className="flex gap-2 px-3 pb-3">
          <button type="button" disabled={deciding} onClick={() => void decide("CONFIRMED")} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full bg-cyan-400 px-4 text-sm font-semibold text-ink hover:bg-cyan-300 disabled:opacity-50 ${focusRing}`}>
            <Check className="size-4" aria-hidden="true" /> Prihvati
          </button>
          <button type="button" disabled={deciding} onClick={() => void decide("DECLINED")} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 px-4 text-sm text-white/75 hover:text-white disabled:opacity-50 ${focusRing}`}>
            <X className="size-4" aria-hidden="true" /> Odbij
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-2 border-t border-white/10 px-3 pt-3 pb-3 text-sm">
              <a href={`tel:${booking.phone}`} className={`flex w-fit items-center gap-2 rounded text-white/80 hover:text-cyan-200 ${focusRing}`}>
                <Phone className="size-4 text-white/40" aria-hidden="true" /> {formatPhone(booking.phone)}
              </a>
              {booking.user?.email && (
                <a href={`mailto:${booking.user.email}`} className={`flex w-fit items-center gap-2 rounded break-all text-white/80 hover:text-cyan-200 ${focusRing}`}>
                  <Mail className="size-4 shrink-0 text-white/40" aria-hidden="true" /> {booking.user.email}
                </a>
              )}
              {booking.notes && <p className="border-l-2 border-white/15 pl-3 text-white/65">{booking.notes}</p>}

              {!pending && startsMs > nowMs && (
                cancelReason === null ? (
                  <button type="button" onClick={() => setCancelReason("")} className={`min-h-10 rounded text-white/55 underline-offset-4 hover:text-rose-300 hover:underline ${focusRing}`}>
                    Otkaži termin
                  </button>
                ) : (
                  <form onSubmit={submitCancel} className="mt-2 rounded-xl border border-rose-400/30 bg-rose-400/[0.06] p-3">
                    <label className="block text-white/70">
                      Razlog za klijenta (nije obavezno)
                      <input autoFocus maxLength={300} value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="npr. bolest, hitan slučaj" className={fieldClass} />
                    </label>
                    <p className="mt-2 text-xs text-white/50">
                      {booking.user ? "Klijent će vidjeti otkazivanje na svom profilu." : "Klijent nema račun: javite mu se na broj iznad."}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button disabled={cancelBusy} className={`min-h-10 rounded-full border border-rose-400/50 bg-rose-400/10 px-4 font-semibold text-rose-200 hover:bg-rose-400/20 disabled:opacity-50 ${focusRing}`}>
                        {cancelBusy ? "Otkazujem…" : "Otkaži termin"}
                      </button>
                      <button type="button" disabled={cancelBusy} onClick={() => setCancelReason(null)} className={`min-h-10 rounded-full px-4 text-white/65 hover:text-white disabled:opacity-50 ${focusRing}`}>
                        Nazad
                      </button>
                    </div>
                  </form>
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A thin brass line marking the current time between finished and upcoming appointments. */
function NowMarker({ label }: { label: string }) {
  return (
    <li aria-label={`Sada je ${label}`} className="flex items-center gap-3 py-2">
      <span className="w-[3.75rem] text-sm text-brass tabular-nums sm:w-[5rem]">{label}</span>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
      <span aria-hidden="true" className="h-px flex-1 bg-brass/70" />
    </li>
  );
}

/** Marks a request that arrived while the dashboard was open. */
export function NewTag() {
  return <span className="shrink-0 rounded-full bg-brass px-2 text-xs font-semibold leading-5 text-ink">Novo</span>;
}
