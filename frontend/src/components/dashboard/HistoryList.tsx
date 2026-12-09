import { formatPhone } from "../../lib/phone.ts";
import { clock, dayName, focusRing, groupByDay, type Booking } from "./shared.ts";

/** The barber's last 50 completed appointments, newest first, grouped by day. */
export default function HistoryList({ history }: { history: Booking[] }) {
  if (!history.length) {
    return (
      <div className="py-16 text-center">
        <p className="text-2xl font-medium tracking-tight text-white/80">Još nema završenih termina</p>
        <p className="mt-2 text-sm text-white/55">Prihvaćeni termini pojavljuju se ovdje kad prođu.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {groupByDay(history).map((group) => (
        <section key={group.date} aria-labelledby={`history-${group.date}`}>
          <h3 id={`history-${group.date}`} className="border-b border-rule pb-2 text-sm font-medium text-white/55">{dayName(group.date)}</h3>
          <ul>
            {group.items.map((booking) => (
              <li key={booking.id} className="grid grid-cols-[3.75rem_minmax(0,1fr)] gap-x-4 border-b border-rule py-3 sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:items-baseline">
                <time dateTime={booking.startsAt} className="text-white/70 tabular-nums">{clock(booking.startsAt)}</time>
                <p className="min-w-0 truncate text-white">
                  {booking.name}
                  <span className="text-white/50">, {booking.service}</span>
                </p>
                <a href={`tel:${booking.phone}`} className={`col-start-2 w-fit rounded text-sm text-white/50 hover:text-cyan-200 sm:col-start-auto ${focusRing}`}>
                  {formatPhone(booking.phone)}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
