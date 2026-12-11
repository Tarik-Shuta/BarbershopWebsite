import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/session.ts";
import { fieldClass, focusRing, ghostButton, primaryButton } from "./shared.ts";
import { SHOP_TIME_ZONE, addDays, dateInput, localDateTime, localMidnight, today } from "../../lib/dates.ts";

type TimeOff = { id: string; startsAt: string; endsAt: string; reason: string | null };

// Same 30-minute grid as bookings: blocks start on a slot and may end at closing (20:00).
const START_TIMES = Array.from({ length: 20 }, (_, index) => `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`);
const END_TIMES = [...START_TIMES.slice(1), "20:00"];

const dayFormat = new Intl.DateTimeFormat("bs-BA", { weekday: "short", day: "numeric", month: "long", timeZone: SHOP_TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("bs-BA", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: SHOP_TIME_ZONE });

const field = `${fieldClass} [color-scheme:dark]`;

/** "pon, 15. decembar – sri, 17. decembar" for whole days, "pon, 15. decembar, 12:00–14:00" for part of a day. */
function describe(block: TimeOff) {
  const start = new Date(block.startsAt);
  const end = new Date(block.endsAt);
  const wholeDays = timeFormat.format(start) === "00:00" && timeFormat.format(end) === "00:00";
  if (!wholeDays) return `${dayFormat.format(start)}, ${timeFormat.format(start)}–${timeFormat.format(end)}`;
  const lastDay = new Date(end.getTime() - 1);
  return dateInput(start) === dateInput(lastDay)
    ? `${dayFormat.format(start)}, cijeli dan`
    : `${dayFormat.format(start)} – ${dayFormat.format(lastDay)}`;
}

/** Barber's days off and breaks: customers cannot book inside them. */
export default function TimeOffManager() {
  const [blocks, setBlocks] = useState<TimeOff[] | null>(null);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [wholeDay, setWholeDay] = useState(true);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [fromTime, setFromTime] = useState("12:00");
  const [toTime, setToTime] = useState("13:00");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void api("/time-off")
      .then(async (response) => {
        const result = (await response.json()) as { error?: string; timeOff?: TimeOff[] };
        if (!response.ok) throw new Error(result.error ?? "Neradno vrijeme nije moguće učitati");
        if (active) setBlocks(result.timeOff ?? []);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setBlocks([]);
        setError(cause instanceof Error ? cause.message : "Neradno vrijeme nije moguće učitati");
      });
    return () => { active = false; };
  }, [reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const range = wholeDay
      ? { startsAt: localMidnight(fromDate), endsAt: localMidnight(addDays(toDate < fromDate ? fromDate : toDate, 1)) }
      : { startsAt: localDateTime(fromDate, fromTime), endsAt: localDateTime(fromDate, toTime) };
    if (!range.startsAt || !range.endsAt) { setError("Odaberite ispravan datum"); return; }
    if (!wholeDay && toTime <= fromTime) { setError("Kraj mora biti nakon početka"); return; }

    setBusy(true);
    try {
      const response = await api("/time-off", { method: "POST", body: JSON.stringify({ ...range, reason: reason.trim() || undefined }) });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) { setError(result.error ?? "Neradno vrijeme nije moguće sačuvati"); return; }
      setOpen(false);
      setReason("");
      setReload((count) => count + 1);
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      const response = await api(`/time-off/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Neradno vrijeme nije moguće ukloniti");
        return;
      }
      setBlocks((current) => current?.filter((block) => block.id !== id) ?? null);
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    }
  }

  return (
    <section aria-labelledby="time-off-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-md">
          <h2 id="time-off-heading" className="m-0! text-3xl! leading-[1.05]! font-semibold! tracking-tight! text-balance text-white sm:text-4xl!">Neradni dani i pauze</h2>
          <p className="mt-3 text-sm text-white/60">Godišnji odmor, slobodan dan ili pauza izvan redovne sedmice. Klijenti u tom vremenu ne mogu rezervisati termin.</p>
        </div>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setError(""); }} className={primaryButton}>
            <Plus className="size-4" aria-hidden="true" /> Dodaj
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.form
            key="time-off-form"
            onSubmit={submit}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-6 grid gap-5 rounded-2xl border border-rule bg-panel p-5 sm:grid-cols-2">
              <fieldset className="sm:col-span-2">
                <legend className="sr-only">Trajanje</legend>
                <div className="inline-flex rounded-full border border-rule p-1">
                  {[{ value: true, label: "Cijeli dan" }, { value: false, label: "Dio dana" }].map((option) => (
                    <label key={option.label} className="cursor-pointer">
                      <input type="radio" name="time-off-kind" className="peer sr-only" checked={wholeDay === option.value} onChange={() => setWholeDay(option.value)} />
                      <span className="flex min-h-9 items-center rounded-full px-4 text-sm text-white/65 transition-colors peer-checked:bg-white/10 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-300">
                        {option.label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="text-sm text-white/70">
                {wholeDay ? "Od datuma" : "Datum"}
                <input required type="date" min={today()} value={fromDate} onChange={(event) => { setFromDate(event.target.value); if (event.target.value > toDate) setToDate(event.target.value); }} className={field} />
              </label>
              {wholeDay ? (
                <label className="text-sm text-white/70">
                  Do datuma, uključivo
                  <input required type="date" min={fromDate} value={toDate} onChange={(event) => setToDate(event.target.value)} className={field} />
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm text-white/70">
                    Od
                    <select
                      value={fromTime}
                      onChange={(event) => {
                        const next = event.target.value;
                        setFromTime(next);
                        if (toTime <= next) setToTime(END_TIMES.find((time) => time > next) ?? "20:00");
                      }}
                      className={field}
                    >
                      {START_TIMES.map((time) => <option key={time}>{time}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-white/70">
                    Do
                    <select value={toTime} onChange={(event) => setToTime(event.target.value)} className={field}>
                      {END_TIMES.filter((time) => time > fromTime).map((time) => <option key={time}>{time}</option>)}
                    </select>
                  </label>
                </div>
              )}

              <label className="text-sm text-white/70 sm:col-span-2">
                Napomena, vidite je samo vi
                <input maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="npr. godišnji odmor, doktor" className={field} />
              </label>

              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button disabled={busy} className={primaryButton}>{busy ? "Spremam…" : "Sačuvaj"}</button>
                <button type="button" disabled={busy} onClick={() => { setOpen(false); setError(""); }} className={ghostButton}>Odustani</button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}

      <ul className="mt-8 border-t border-rule">
        {blocks === null ? (
          <li className="py-4"><div className="h-10 animate-pulse rounded-lg bg-white/5" aria-label="Učitavanje" /></li>
        ) : blocks.length === 0 ? (
          <li className="py-10 text-center text-sm text-white/55">Nema zakazanog neradnog vremena. Dodajte godišnji odmor ili pauzu kad zatreba.</li>
        ) : (
          blocks.map((block) => (
            <li key={block.id} className="flex items-center justify-between gap-4 border-b border-rule py-4">
              <div className="flex min-w-0 items-center gap-4">
                <span aria-hidden="true" className="hatch h-10 w-1.5 shrink-0 rounded-full bg-white/10" />
                <div className="min-w-0 break-words">
                  <p className="font-medium text-white first-letter:uppercase">{describe(block)}</p>
                  {block.reason && <p className="text-sm text-white/55">{block.reason}</p>}
                </div>
              </div>
              <button type="button" onClick={() => void remove(block.id)} aria-label={`Ukloni: ${describe(block)}`} className={`flex size-10 shrink-0 items-center justify-center rounded-full text-white/45 hover:bg-white/5 hover:text-rose-300 ${focusRing}`}>
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
