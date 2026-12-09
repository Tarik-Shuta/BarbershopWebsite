import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, X } from "lucide-react";
import { clock, dayName, focusRing, plural, shopDate, type Booking } from "./shared.ts";

const VISIBLE_MS = 12_000;

type Props = {
  arrivals: Booking[];
  onShow: (arrivals: Booking[]) => void;
  onDismiss: () => void;
};

/** A short notice when customers send new requests while the dashboard is open. */
export default function NewRequestToast({ arrivals, onShow, onDismiss }: Props) {
  useEffect(() => {
    if (!arrivals.length) return;
    const timer = window.setTimeout(onDismiss, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [arrivals, onDismiss]);

  const first = arrivals[0];
  const single = arrivals.length === 1 && first;

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6">
      <AnimatePresence>
        {first && (
          <motion.div
            key={first.id}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-brass/40 bg-panel p-4 text-left shadow-[0_20px_60px_-15px_rgba(0,0,0,0.9)]"
          >
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-brass/15 text-brass">
              <Bell className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">{single ? "Novi zahtjev" : plural(arrivals.length, "novi zahtjev", "nova zahtjeva", "novih zahtjeva")}</p>
              {single && (
                <p className="mt-0.5 text-sm text-white/65">
                  {single.name}, {single.service}, {dayName(shopDate(single.startsAt)).toLowerCase()} u {clock(single.startsAt)}
                </p>
              )}
              <button type="button" onClick={() => onShow(arrivals)} className={`mt-2 rounded text-sm font-semibold text-cyan-300 underline-offset-4 hover:underline ${focusRing}`}>
                {single ? "Pogledaj dan" : "Pogledaj zahtjeve"}
              </button>
            </div>
            <button type="button" onClick={onDismiss} aria-label="Zatvori obavijest" className={`-m-1 rounded-full p-1.5 text-white/50 hover:text-white ${focusRing}`}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
