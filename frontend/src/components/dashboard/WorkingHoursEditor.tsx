import { useEffect, useState } from "react";
import { api } from "../../lib/session.ts";
import { SLOT_TIMES, focusRing, primaryButton } from "./shared.ts";

type DayHours = { weekday: number; closed: boolean; opensAt: string; closesAt: string };

const WEEKDAYS = ["Ponedjeljak", "Utorak", "Srijeda", "Četvrtak", "Petak", "Subota", "Nedjelja"];
// Hours start on a slot and may end at closing time (20:00).
const START_TIMES = SLOT_TIMES;
const END_TIMES = [...SLOT_TIMES.slice(1), "20:00"];
const select = "rounded-xl border border-rule bg-ink px-3 py-2 font-[inherit] text-base text-white tabular-nums transition-colors focus:border-cyan-300/70 focus:outline-none";

/** The barber's regular week: which days they work and from when to when. */
export default function WorkingHoursEditor() {
  const [saved, setSaved] = useState<DayHours[] | null>(null);
  const [shopClosed, setShopClosed] = useState<readonly number[]>([]);
  const [draft, setDraft] = useState<DayHours[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    let active = true;
    void api("/working-hours")
      .then(async (response) => {
        const result = (await response.json()) as { error?: string; hours?: DayHours[]; shopClosedWeekdays?: number[] };
        if (!response.ok || !result.hours) throw new Error(result.error ?? "Radno vrijeme nije moguće učitati");
        if (!active) return;
        setShopClosed(result.shopClosedWeekdays ?? []);
        setSaved(result.hours);
        setDraft(result.hours);
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Radno vrijeme nije moguće učitati"); });
    return () => { active = false; };
  }, []);

  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft);

  function update(weekday: number, change: Partial<DayHours>) {
    setJustSaved(false);
    setError("");
    setDraft((current) => current.map((day) => {
      if (day.weekday !== weekday) return day;
      const next = { ...day, ...change };
      // Moving the start past the end pushes the end to the next half hour.
      if (next.closesAt <= next.opensAt) next.closesAt = END_TIMES.find((time) => time > next.opensAt) ?? "20:00";
      return next;
    }));
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await api("/working-hours", { method: "PUT", body: JSON.stringify({ hours: draft }) });
      const result = (await response.json()) as { error?: string; hours?: DayHours[] };
      if (!response.ok || !result.hours) { setError(result.error ?? "Radno vrijeme nije moguće sačuvati"); return; }
      setSaved(result.hours);
      setDraft(result.hours);
      setJustSaved(true);
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="working-hours-heading">
      <h2 id="working-hours-heading" className="m-0! text-3xl! leading-[1.05]! font-semibold! tracking-tight! text-white sm:text-4xl!">Radna sedmica</h2>
      <p className="mt-3 max-w-md text-sm text-white/60">Vaše redovno radno vrijeme. Klijenti mogu rezervisati samo unutar njega.</p>

      {saved === null ? (
        error ? <p role="alert" className="mt-6 text-sm text-rose-300">{error}</p> : (
          <div className="mt-6 space-y-2" aria-label="Učitavanje">
            {WEEKDAYS.map((name) => <div key={name} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}
          </div>
        )
      ) : (
        <>
          <ul className="mt-6 border-t border-rule">
            {draft.map((day) => {
              const name = WEEKDAYS[day.weekday - 1]!;
              if (shopClosed.includes(day.weekday)) {
                return (
                  <li key={day.weekday} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-3">
                    <span className="w-28 font-medium text-white/45">{name}</span>
                    <span className="text-sm text-white/45">Radnja ne radi</span>
                  </li>
                );
              }
              return (
                <li key={day.weekday} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule py-3">
                  <span className={`w-28 font-medium ${day.closed ? "text-white/45" : "text-white"}`}>{name}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!day.closed}
                    aria-label={`${name}: radi`}
                    onClick={() => update(day.weekday, { closed: !day.closed })}
                    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${day.closed ? "bg-white/15" : "bg-cyan-400"} ${focusRing}`}
                  >
                    <span className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform ${day.closed ? "" : "translate-x-5"}`} />
                  </button>
                  {day.closed ? (
                    <span className="text-sm text-white/45">Ne radi</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <label>
                        <span className="sr-only">{name}, od</span>
                        <select value={day.opensAt} onChange={(event) => update(day.weekday, { opensAt: event.target.value })} className={select}>
                          {START_TIMES.map((time) => <option key={time}>{time}</option>)}
                        </select>
                      </label>
                      <span aria-hidden="true" className="text-white/40">do</span>
                      <label>
                        <span className="sr-only">{name}, do</span>
                        <select value={day.closesAt} onChange={(event) => update(day.weekday, { closesAt: event.target.value })} className={select}>
                          {END_TIMES.filter((time) => time > day.opensAt).map((time) => <option key={time}>{time}</option>)}
                        </select>
                      </label>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button type="button" disabled={!dirty || busy} onClick={() => void save()} className={primaryButton}>
              {busy ? "Spremam…" : "Sačuvaj radno vrijeme"}
            </button>
            {dirty && !busy && (
              <button type="button" onClick={() => { setDraft(saved); setError(""); }} className={`rounded text-sm text-white/60 underline-offset-4 hover:text-white hover:underline ${focusRing}`}>
                Poništi izmjene
              </button>
            )}
            <p role="status" className="text-sm text-cyan-200">{justSaved && !dirty ? "Radno vrijeme je sačuvano." : ""}</p>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
        </>
      )}
    </section>
  );
}
