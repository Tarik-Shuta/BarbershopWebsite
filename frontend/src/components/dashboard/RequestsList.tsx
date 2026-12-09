import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Mail, Phone, X } from "lucide-react";
import { formatPhone } from "../../lib/phone.ts";
import { NewTag } from "./DayBook.tsx";
import { EXPIRING_SOON_MS, clock, dayName, focusRing, groupByDay, type Booking } from "./shared.ts";

type Props = {
  requests: Booking[];
  freshIds: ReadonlySet<string>;
  nowMs: number;
  onDecide: (id: string, status: "CONFIRMED" | "DECLINED") => Promise<void>;
  onShowDay: (date: string) => void;
};

/** Every upcoming request awaiting the barber's answer, grouped by day. */
export default function RequestsList({ requests, freshIds, nowMs, onDecide, onShowDay }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function decide(id: string, status: "CONFIRMED" | "DECLINED") {
    setBusyId(id);
    try { await onDecide(id, status); } finally { setBusyId(null); }
  }

  if (!requests.length) {
    return (
      <div className="py-16 text-center">
        <p className="text-2xl font-medium tracking-tight text-white/80">Sve je odgovoreno</p>
        <p className="mt-2 text-sm text-white/55">Novi zahtjevi klijenata pojavit će se ovdje.</p>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {groupByDay(requests).map((group) => (
        <section key={group.date} aria-labelledby={`requests-${group.date}`}>
          <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-2">
            <h3 id={`requests-${group.date}`} className="font-semibold tracking-tight text-2xl leading-none text-white">{dayName(group.date)}</h3>
            <button type="button" onClick={() => onShowDay(group.date)} className={`rounded text-sm text-cyan-300/80 underline-offset-4 hover:text-cyan-200 hover:underline ${focusRing}`}>
              Pogledaj dan
            </button>
          </div>
          <ul>
            <AnimatePresence initial={false}>
              {group.items.map((request) => {
                const expiringSoon = new Date(request.startsAt).getTime() - nowMs < EXPIRING_SOON_MS;
                return (
                  <motion.li
                    key={request.id}
                    layout
                    exit={{ opacity: 0, x: 32, transition: { duration: 0.2 } }}
                    className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 border-b border-rule py-5 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] sm:items-start"
                  >
                    <p className="text-2xl font-medium text-brass tabular-nums">{clock(request.startsAt)}</p>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold text-white">
                        <span className="min-w-0 truncate">{request.name}</span>
                        {freshIds.has(request.id) && <NewTag />}
                      </p>
                      <p className="text-sm text-white/60">{request.service}</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/60">
                        <a href={`tel:${request.phone}`} className={`flex items-center gap-1.5 rounded hover:text-cyan-200 ${focusRing}`}>
                          <Phone className="size-3.5" aria-hidden="true" /> {formatPhone(request.phone)}
                        </a>
                        {request.user?.email && (
                          <a href={`mailto:${request.user.email}`} className={`flex items-center gap-1.5 rounded break-all hover:text-cyan-200 ${focusRing}`}>
                            <Mail className="size-3.5 shrink-0" aria-hidden="true" /> {request.user.email}
                          </a>
                        )}
                      </div>
                      {request.notes && <p className="mt-3 border-l-2 border-white/15 pl-3 text-sm text-white/65">{request.notes}</p>}
                      {expiringSoon && (
                        <p className="mt-3 text-sm text-brass">Odgovorite prije {clock(request.startsAt)}, inače zahtjev ističe.</p>
                      )}
                    </div>
                    <div className="col-span-2 flex gap-2 sm:col-span-1">
                      <button
                        type="button"
                        disabled={busyId === request.id}
                        onClick={() => void decide(request.id, "CONFIRMED")}
                        className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-cyan-400 px-5 text-sm font-semibold text-ink hover:bg-cyan-300 disabled:opacity-50 sm:flex-none ${focusRing}`}
                      >
                        <Check className="size-4" aria-hidden="true" /> Prihvati
                      </button>
                      <button
                        type="button"
                        disabled={busyId === request.id}
                        onClick={() => void decide(request.id, "DECLINED")}
                        className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 px-5 text-sm text-white/75 hover:border-white/35 hover:text-white disabled:opacity-50 sm:flex-none ${focusRing}`}
                      >
                        <X className="size-4" aria-hidden="true" /> Odbij
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </section>
      ))}
    </div>
  );
}
