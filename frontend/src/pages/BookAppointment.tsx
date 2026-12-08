import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, useSession } from "../lib/session.ts";
import { addDays, localDateTime, localMidnight, nextDate, today } from "../lib/dates.ts";
import { loadServices, type Service } from "../lib/services.ts";
import { formatPhone } from "../lib/phone.ts";
const slots = Array.from(
  { length: 20 },
  (_, index) =>
    `${String(10 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
);

export default function BookAppointment() {
  const session = useSession();
  const [barber, setBarber] = useState("");
  const [service, setService] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<string[]>([]);
  const [barbersLoading, setBarbersLoading] = useState(true);
  const [barbersError, setBarbersError] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [booked, setBooked] = useState<string[]>([]);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<{ horizonDays: number; maxActiveBookings: number } | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    let active = true;
    void loadServices().then((items) => {
      if (!active) return;
      setServices(items);
      setService((current) => current || items[0]?.name || "");
    }).catch(() => { if (active) setError("Usluge trenutno nisu dostupne. Pokušajte ponovo."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void api("/booking-rules").then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as { horizonDays?: number; maxActiveBookings?: number };
      if (active && result.horizonDays && result.maxActiveBookings) {
        setRules({ horizonDays: result.horizonDays, maxActiveBookings: result.maxActiveBookings });
      }
    }).catch(() => undefined); // The backend still enforces the rules; this only shapes the form.
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void api("/barbers").then(async response => {
      const result = await response.json() as { barbers?: string[] };
      if (!response.ok) throw new Error();
      if (active) setBarbers(result.barbers ?? []);
    }).catch(() => { if (active) setBarbersError("Barbere nije moguće učitati. Pokušajte ponovo."); })
      .finally(() => { if (active) setBarbersLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!barber || !date) return;

    let active = true;
    void api(
      `/bookings/availability?barber=${encodeURIComponent(barber)}&from=${encodeURIComponent(localMidnight(date))}&to=${encodeURIComponent(localMidnight(nextDate(date)))}`,
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as { booked?: string[] };
        if (active) {
          setBooked(result.booked ?? []);
          setAvailabilityError(false);
        }
      })
      .catch(() => {
        if (active) {
          setBooked([]);
          setAvailabilityError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [barber, date]);

  const available = availabilityError || !date ? [] : slots.filter((slot) => {
    const start = new Date(localDateTime(date, slot));
    return start > new Date() && !booked.includes(start.toISOString());
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setConfirmation("");

    if (!session.user) {
      setError("Prijavite se ili napravite račun prije rezervacije.");
      return;
    }
    if (!time) {
      setError("Odaberite slobodan termin.");
      return;
    }

    setBusy(true);
    try {
      const response = await api("/bookings", {
        method: "POST",
        body: JSON.stringify({
          barber,
          service,
          startsAt: localDateTime(date, time),
          notes,
        }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        setError(result.error ?? "Termin nije moguće rezervisati.");
        return;
      }

      setConfirmation(
        "Zahtjev je poslan. Termin je na čekanju dok ga barber ne prihvati.",
      );
      setTime("");
      setNotes("");
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "mt-2 w-full rounded-lg border border-white/15 bg-[#071c33] px-4 py-3 text-base text-white outline-none focus:border-cyan-300";

  return (
    <section className="min-h-[calc(100svh-5rem)] bg-[#041426] px-5 py-12 text-left sm:px-8 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-sm font-medium text-cyan-300">
          ← Povratak na početnu
        </Link>
        <div className="mt-8 border-b border-white/10 pb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-300">
            Urban Barbershop
          </p>
          <h1 className="mt-3 text-4xl font-bold text-white sm:text-5xl">
            Zakažite termin
          </h1>
          <p className="mt-3 text-white/60">
            Izaberite barbera, datum i slobodan termin od 30 minuta. Radno
            vrijeme za rezervacije je 10:00–20:00 (sarajevsko vrijeme).
          </p>
          {rules && (
            <p className="mt-2 text-sm text-white/50">
              Termin možete zakazati najviše {rules.horizonDays} dana unaprijed, a istovremeno možete imati najviše {rules.maxActiveBookings} aktivne rezervacije.
            </p>
          )}
        </div>

        {session.ready && !session.user && !session.error ? (
          <div className="mt-8 rounded-xl border border-white/10 p-5 text-white/70">
            Za rezervaciju se prvo{" "}
            <Link className="text-cyan-300" to="/account">
              prijavite ili registrujte
            </Link>
            .
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 space-y-6">
            {!session.ready ? <p className="text-sm text-white/65">Provjeravamo prijavu…</p> : session.error ? <p className="text-sm text-amber-200">Nije moguće provjeriti prijavu. Pokušajte ponovo prije slanja rezervacije.</p> : session.user && <p className="text-sm text-white/65">Rezervacija za <span className="text-white">{session.user.name}</span> · {formatPhone(session.user.phone)}</p>}
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm text-white/80">
                Barber
                <select
                  className={input}
                  required
                  disabled={barbersLoading || Boolean(barbersError) || barbers.length === 0}
                  value={barber}
                  onChange={(e) => {
                    setBarber(e.target.value);
                    setTime("");
                    setBooked([]);
                  }}
                >
                  <option value="" disabled>
                    {barbersLoading ? "Učitavanje barbera…" : barbersError ? "Barberi nisu dostupni" : "Odaberite barbera"}
                  </option>
                  {barbers.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                {barbersError && <span role="alert" className="mt-2 block text-rose-300">{barbersError}</span>}
              </label>
              <label className="block text-sm text-white/80">
                Usluga
                <select
                  className={input}
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                >
                  {services.map(({ name }) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm text-white/80">
                Datum
                <input
                  className={input}
                  type="date"
                  min={today()}
                  max={rules ? addDays(today(), rules.horizonDays) : undefined}
                  required
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setTime("");
                    setBooked([]);
                  }}
                />
              </label>
              <label className="block text-sm text-white/80">
                Slobodan termin
                <select
                  className={input}
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  disabled={!date || !barber || availabilityError}
                >
                  <option value="" disabled>
                    {!date || !barber
                      ? "Prvo izaberite barbera i datum"
                      : availabilityError
                        ? "Termini nisu dostupni"
                        : "Odaberite vrijeme"}
                  </option>
                  {available.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
                {availabilityError && <span role="alert" className="mt-2 block text-rose-300">Slobodne termine nije moguće učitati. Pokušajte ponovo.</span>}
              </label>
              <label className="block text-sm text-white/80 sm:col-span-2">
                Napomena <span className="font-normal text-white/45">(opcionalno)</span>
                <textarea
                  className={`${input} min-h-28 resize-y`}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Dodatne informacije za vaš termin"
                />
              </label>
            </div>
            {error && (
              <p role="alert" className="text-sm text-rose-300">
                {error}
              </p>
            )}
            {confirmation && (
              <p role="status" className="text-sm text-cyan-200">
                {confirmation}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !session.ready || session.error || !session.user}
              className="min-h-12 rounded-full bg-cyan-400 px-7 py-3 text-sm font-semibold text-[#071c33] disabled:opacity-60"
            >
              {busy ? "Šaljem zahtjev…" : "Zatraži termin"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
