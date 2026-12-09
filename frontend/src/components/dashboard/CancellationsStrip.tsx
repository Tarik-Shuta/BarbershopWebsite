import { AnimatePresence, motion } from "motion/react";
import { formatPhone } from "../../lib/phone.ts";
import { ago, clock, focusRing, ghostButton, plural, shortDay, type Cancellation } from "./shared.ts";

type Props = {
  cancellations: Cancellation[];
  nowMs: number;
  busy: boolean;
  onSeen: () => void;
};

/** Customer cancellations the barber hasn't acknowledged: their slots are free again. */
export default function CancellationsStrip({ cancellations, nowMs, busy, onSeen }: Props) {
  return (
    <AnimatePresence initial={false}>
      {cancellations.length > 0 && (
        <motion.section
          key="cancellations"
          aria-labelledby="cancellations-heading"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
          <div className="mt-6 rounded-2xl border border-rose-400/25 bg-rose-400/[0.06] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="cancellations-heading" className="m-0! text-base! font-semibold! tracking-normal! text-rose-100">
                {cancellations.length === 1 ? "Klijent je otkazao termin" : `Klijenti su otkazali ${plural(cancellations.length, "termin", "termina", "termina")}`}
              </h2>
              <button type="button" disabled={busy} onClick={onSeen} className={`${ghostButton} min-h-10 px-4`}>
                {busy ? "Spremam…" : "Označi kao viđeno"}
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {cancellations.map((item) => (
                <li key={item.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                  <span className="text-rose-200 tabular-nums">{shortDay(item.startsAt)}, {clock(item.startsAt)}</span>
                  <span className="text-white">{item.name}</span>
                  <span className="text-white/55">{item.service}</span>
                  <a href={`tel:${item.phone}`} className={`rounded text-white/55 hover:text-cyan-200 ${focusRing}`}>{formatPhone(item.phone)}</a>
                  {item.cancelledAt && <span className="text-white/40">otkazano {ago(item.cancelledAt, nowMs)}</span>}
                </li>
              ))}
            </ul>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
