import { useEffect, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { api } from "../../lib/session.ts";
import { dateRange, localDateTime, today } from "../../lib/dates.ts";
import { INVALID_PHONE_MESSAGE, isValidPhone } from "../../lib/phone.ts";
import type { Service } from "../../lib/services.ts";
import { SLOT_TIMES, fieldClass, focusRing, inBlock, primaryButton, type Blocked } from "./shared.ts";

type Props = {
  barber: string;
  services: Service[];
  initialDate: string;
  initialTime: string;
  nowMs: number;
  onClose: () => void;
  onCreated: (date: string) => void;
};

/** A barber books a customer in directly (walk-in or phone call); the booking is confirmed at once. */
export default function NewBookingSheet({ barber, services, initialDate, initialTime, nowMs, onClose, onCreated }: Props) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickedService, setService] = useState("");
  const service = pickedService || services[0]?.name || "";
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [availability, setAvailability] = useState<{ date: string; booked: string[]; blocked: Blocked[]; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Escape closes the sheet; the page behind it stops scrolling while it is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [busy, onClose]);

  useEffect(() => {
    if (!date) return;
    let active = true;
    const range = dateRange(date);
    void api(`/bookings/availability?barber=${encodeURIComponent(barber)}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as { booked?: string[]; blocked?: Blocked[] };
        if (active) setAvailability({ date, booked: result.booked ?? [], blocked: result.blocked ?? [], failed: false });
      })
      .catch(() => { if (active) setAvailability({ date, booked: [], blocked: [], failed: true }); });
    return () => { active = false; };
  }, [barber, date]);

  const loaded = availability?.date === date ? availability : null;
  const freeTimes = loaded && !loaded.failed
    ? SLOT_TIMES.filter((slot) => {
        const start = new Date(localDateTime(date, slot));
        return start.getTime() > nowMs && !loaded.booked.includes(start.toISOString()) && !inBlock(start, loaded.blocked);
      })
    : [];
  const chosenTime = freeTimes.includes(time) ? time : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isValidPhone(phone)) { setError(INVALID_PHONE_MESSAGE); return; }
    if (!chosenTime) { setError("Odaberite slobodan termin."); return; }
    setBusy(true);
    try {
      const response = await api("/bookings/for-customer", {
        method: "POST",
        body: JSON.stringify({ name, phone, service, startsAt: localDateTime(date, chosenTime) }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) { setError(result.error ?? "Termin nije moguće rezervisati."); return; }
      onCreated(date);
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-end sm:items-stretch">
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 bg-ink/70 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={() => { if (!busy) onClose(); }}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-booking-heading"
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex max-h-[92svh] w-full flex-col overflow-hidden rounded-t-3xl border border-rule bg-panel text-left shadow-[0_-30px_80px_-20px_rgba(0,0,0,0.8)] sm:m-3 sm:max-h-none sm:w-[28rem] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-rule px-6 pt-6 pb-4">
          <div>
            <h2 id="new-booking-heading" className="m-0! text-3xl! leading-none! font-semibold! tracking-tight! text-white">Novi termin</h2>
            <p className="mt-2 text-sm text-white/55">Za klijenta koji je došao ili nazvao. Termin je odmah potvrđen.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Zatvori" className={`flex size-10 shrink-0 items-center justify-center rounded-full text-white/60 hover:bg-white/5 hover:text-white ${focusRing}`}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <label className="block text-sm text-white/70">
              Ime i prezime
              <input autoFocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
            </label>
            <label className="block text-sm text-white/70">
              Telefon
              <input required type="tel" inputMode="tel" autoComplete="off" placeholder="061 123 456" maxLength={30} value={phone} onChange={(event) => setPhone(event.target.value)} className={fieldClass} />
            </label>

            <fieldset>
              <legend className="text-sm text-white/70">Usluga</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {services.map((item) => (
                  <label key={item.name} className="cursor-pointer">
                    <input type="radio" name="service" value={item.name} checked={service === item.name} onChange={() => setService(item.name)} className="peer sr-only" />
                    <span className="flex min-h-10 items-center rounded-full border border-rule px-4 text-sm text-white/75 transition-colors peer-checked:border-cyan-300 peer-checked:bg-cyan-400/10 peer-checked:text-cyan-100 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cyan-300 hover:border-white/30">
                      {item.name}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="block text-sm text-white/70">
              Datum
              <input required type="date" min={today()} value={date} onChange={(event) => setDate(event.target.value)} className={`${fieldClass} [color-scheme:dark]`} />
            </label>

            <fieldset>
              <legend className="text-sm text-white/70">Slobodno vrijeme</legend>
              {!loaded ? (
                <div className="mt-2 grid grid-cols-4 gap-2" aria-label="Učitavanje">
                  {Array.from({ length: 8 }, (_, index) => <div key={index} className="h-10 animate-pulse rounded-lg bg-white/5" />)}
                </div>
              ) : loaded.failed ? (
                <p role="alert" className="mt-2 text-sm text-rose-300">Slobodne termine nije moguće učitati. Promijenite datum ili pokušajte ponovo.</p>
              ) : freeTimes.length === 0 ? (
                <p className="mt-2 text-sm text-white/55">Za ovaj dan nema slobodnih termina.</p>
              ) : (
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {freeTimes.map((slot) => (
                    <label key={slot} className="cursor-pointer">
                      <input type="radio" name="time" value={slot} checked={chosenTime === slot} onChange={() => setTime(slot)} className="peer sr-only" />
                      <span className="flex h-10 items-center justify-center rounded-lg border border-rule text-sm text-white/80 tabular-nums transition-colors peer-checked:border-cyan-300 peer-checked:bg-cyan-400 peer-checked:font-semibold peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cyan-300 hover:border-white/30">
                        {slot}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          </div>

          <div className="border-t border-rule px-6 py-4">
            {error && <p role="alert" className="mb-3 text-sm text-rose-300">{error}</p>}
            <button disabled={busy || !chosenTime} className={`${primaryButton} w-full`}>
              {busy ? "Rezervišem…" : chosenTime ? `Rezerviši u ${chosenTime}` : "Odaberite vrijeme"}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
