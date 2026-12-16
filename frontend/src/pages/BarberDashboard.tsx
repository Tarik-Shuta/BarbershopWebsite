import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { LogOut, Plus, X } from "lucide-react";
import { api, logout, useSession } from "../lib/session.ts";
import { dateRange, today } from "../lib/dates.ts";
import { loadServices, type Service } from "../lib/services.ts";
import PageLoader from "../components/PageLoader.tsx";
import DayBook from "../components/dashboard/DayBook.tsx";
import RequestsList from "../components/dashboard/RequestsList.tsx";
import HistoryList from "../components/dashboard/HistoryList.tsx";
import CancellationsStrip from "../components/dashboard/CancellationsStrip.tsx";
import NewBookingSheet from "../components/dashboard/NewBookingSheet.tsx";
import NewRequestToast from "../components/dashboard/NewRequestToast.tsx";
import TimeOffManager from "../components/dashboard/TimeOffManager.tsx";
import WorkingHoursEditor from "../components/dashboard/WorkingHoursEditor.tsx";
import { focusRing, ghostButton, primaryButton, shopDate, type Blocked, type Booking, type Cancellation } from "../components/dashboard/shared.ts";

const REFRESH_INTERVAL_MS = 60_000;

const TABS = [
  { id: "raspored", label: "Raspored" },
  { id: "zahtjevi", label: "Zahtjevi" },
  { id: "radno", label: "Radno vrijeme" },
  { id: "zavrseni", label: "Završeni" },
] as const;
type TabId = (typeof TABS)[number]["id"];

async function readList<T>(path: string, fallbackError: string): Promise<T[]> {
  const response = await api(path);
  const result = (await response.json()) as { error?: string; bookings?: T[] };
  if (!response.ok) throw new Error(result.error ?? fallbackError);
  return result.bookings ?? [];
}

const errorText = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback);

export default function BarberDashboard() {
  const session = useSession();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: TabId = TABS.some(({ id }) => id === tabParam) ? (tabParam as TabId) : "raspored";

  const [requests, setRequests] = useState<Booking[]>([]);
  // Requests that arrived while the dashboard was open: tagged "Novo" until answered.
  const knownRequestIds = useRef<Set<string> | null>(null);
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(() => new Set());
  const [arrivals, setArrivals] = useState<Booking[]>([]);
  const [schedule, setSchedule] = useState<Booking[]>([]);
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [dayLoaded, setDayLoaded] = useState("");
  const [history, setHistory] = useState<Booking[]>([]);
  const [cancellations, setCancellations] = useState<Cancellation[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [scheduleDate, setScheduleDate] = useState(today);
  const [dayVersion, setDayVersion] = useState(0);
  const [markingSeen, setMarkingSeen] = useState(false);
  const [sheet, setSheet] = useState<{ date: string; time: string } | null>(null);
  const [error, setError] = useState("");
  // Render-time clock for "now" in the day book and "answer soon" hints, advanced by the periodic refresh.
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isBarber = session.ready && session.user?.role === "BARBER";
  const barberName = session.user?.barberName ?? "";

  const fetchQueue = useCallback(() => readList<Booking>("/bookings/queue", "Nije moguće učitati zahtjeve"), []);
  const fetchHistory = useCallback(() => readList<Booking>("/bookings/history", "Nije moguće učitati prošle termine"), []);
  const fetchCancellations = useCallback(() => readList<Cancellation>("/bookings/cancellations", "Nije moguće učitati otkazane termine"), []);

  /** Confirmed bookings and time off for the chosen day. */
  const fetchDay = useCallback(async () => {
    const range = dateRange(scheduleDate);
    const [bookings, availability] = await Promise.all([
      readList<Booking>(`/bookings/schedule?${new URLSearchParams(range)}`, "Nije moguće učitati dnevni raspored"),
      api(`/bookings/availability?barber=${encodeURIComponent(barberName)}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`)
        .then(async (response) => (response.ok ? ((await response.json()) as { blocked?: Blocked[] }).blocked ?? [] : [])),
    ]);
    return { date: scheduleDate, bookings, blocked: availability };
  }, [barberName, scheduleDate]);

  /** Stores the queue and notices requests the barber has not seen in this session yet. */
  const receiveRequests = useCallback((queue: Booking[]) => {
    setRequests(queue);
    const inQueue = new Set(queue.map(({ id }) => id));
    // A "Novo" request the customer cancelled or that expired is gone: stop announcing it.
    setFreshIds((current) => {
      const kept = [...current].filter((id) => inQueue.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
    const known = knownRequestIds.current;
    if (!known) {
      knownRequestIds.current = inQueue;
      return;
    }
    const added = queue.filter(({ id }) => !known.has(id));
    if (!added.length) return;
    for (const { id } of added) known.add(id);
    setFreshIds((current) => new Set([...current, ...added.map(({ id }) => id)]));
    setArrivals(added);
  }, []);

  // The day currently on screen. A slower response for a day the barber already left is dropped.
  const scheduleDateRef = useRef(scheduleDate);
  useEffect(() => { scheduleDateRef.current = scheduleDate; }, [scheduleDate]);

  const applyDay = useCallback((day: { date: string; bookings: Booking[]; blocked: Blocked[] }) => {
    if (day.date !== scheduleDateRef.current) return;
    setSchedule(day.bookings);
    setBlocked(day.blocked);
    setDayLoaded(day.date);
  }, []);

  useEffect(() => {
    if (!session.ready || session.error) return;
    if (session.user?.role !== "BARBER") navigate("/account");
  }, [navigate, session.ready, session.error, session.user?.role]);

  useEffect(() => {
    let active = true;
    void loadServices().then((items) => { if (active) setServices(items); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isBarber) return;
    let active = true;
    void Promise.all([fetchQueue(), fetchHistory(), fetchCancellations()])
      .then(([queue, past, cancelled]) => {
        if (!active) return;
        receiveRequests(queue);
        setHistory(past);
        setCancellations(cancelled);
      })
      .catch((cause: unknown) => { if (active) setError(errorText(cause, "Nije moguće povezati se sa serverom")); });
    return () => { active = false; };
  }, [fetchCancellations, fetchHistory, fetchQueue, isBarber, receiveRequests]);

  useEffect(() => {
    if (!isBarber || !scheduleDate) return;
    let active = true;
    void fetchDay()
      .then((day) => { if (active) applyDay(day); })
      .catch((cause: unknown) => { if (active) setError(errorText(cause, "Nije moguće učitati dnevni raspored")); });
    return () => { active = false; };
  }, [applyDay, fetchDay, isBarber, scheduleDate, dayVersion]);

  // Keep the open dashboard current: new requests, cancellations and the day's schedule.
  // It keeps checking in a background tab too, so the tab title can announce new requests.
  // Failures are silent here; the initial loads above already report errors.
  useEffect(() => {
    if (!isBarber) return;
    let active = true;
    const refresh = () => {
      setNowMs(Date.now());
      void Promise.all([fetchCancellations(), fetchQueue(), fetchDay()])
        .then(([cancelled, queue, day]) => {
          if (!active) return;
          setCancellations(cancelled);
          receiveRequests(queue);
          applyDay(day);
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [applyDay, fetchCancellations, fetchDay, fetchQueue, isBarber, receiveRequests]);

  async function refreshAll() {
    const [queue, day, past] = await Promise.all([fetchQueue(), fetchDay(), fetchHistory()]);
    receiveRequests(queue);
    applyDay(day);
    setHistory(past);
  }

  async function decide(id: string, status: "CONFIRMED" | "DECLINED") {
    setError("");
    setFreshIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    try {
      const response = await api(`/bookings/${encodeURIComponent(id)}/decision`, { method: "PATCH", body: JSON.stringify({ status }) });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Nije moguće ažurirati termin");
      }
    } catch {
      setError("Nije moguće povezati se sa serverom.");
      return;
    }
    try { await refreshAll(); } catch { setError("Nije moguće osvježiti termine"); }
  }

  async function cancelBooking(id: string, reason: string) {
    setError("");
    try {
      const response = await api(`/bookings/${encodeURIComponent(id)}/cancel`, {
        method: "PATCH",
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Termin nije moguće otkazati");
        return false;
      }
      applyDay(await fetchDay());
      return true;
    } catch {
      setError("Nije moguće povezati se sa serverom.");
      return false;
    }
  }

  async function handleLogout() {
    setError("");
    if (await logout()) navigate("/account");
    else setError("Odjava nije uspjela, još ste prijavljeni. Pokušajte ponovo.");
  }

  async function markCancellationsSeen() {
    const ids = cancellations.map((item) => item.id);
    setMarkingSeen(true);
    setError("");
    try {
      const response = await api("/bookings/cancellations/seen", { method: "POST", body: JSON.stringify({ ids }) });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setError(result.error ?? "Nije moguće ažurirati otkazane termine");
        return;
      }
      setCancellations((current) => current.filter((item) => !ids.includes(item.id)));
    } catch {
      setError("Nije moguće povezati se sa serverom.");
    } finally {
      setMarkingSeen(false);
    }
  }

  // A background tab shows how many new requests are waiting, e.g. "(2) Novi zahtjevi".
  const freshCount = freshIds.size;
  useEffect(() => {
    if (!freshCount) return;
    const original = document.title;
    document.title = `(${freshCount}) ${freshCount === 1 ? "Novi zahtjev" : "Novi zahtjevi"}`;
    return () => { document.title = original; };
  }, [freshCount]);

  const dismissArrivals = useCallback(() => setArrivals([]), []);

  function showArrivals(items: Booking[]) {
    setArrivals([]);
    if (items.length === 1) showDay(shopDate(items[0]!.startsAt));
    else selectTab("zahtjevi");
  }

  function selectTab(id: TabId) {
    setSearchParams(id === "raspored" ? {} : { tab: id }, { replace: true });
    // Hours or time off may have changed on their tab: show the day as it is now.
    if (id === "raspored") setDayVersion((version) => version + 1);
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const index = TABS.findIndex(({ id }) => id === tab);
    const next = TABS[(index + (event.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!;
    selectTab(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  function showDay(date: string) {
    setScheduleDate(date);
    selectTab("raspored");
  }

  if (!session.ready) return <PageLoader />;
  if (session.error) {
    return <div className="flex min-h-[calc(100svh-5rem)] items-center justify-center bg-ink text-sm text-white/70">Prijavu trenutno nije moguće provjeriti. Pokušajte ponovo.</div>;
  }
  if (session.user?.role !== "BARBER") return null;

  const dayPending = requests.filter((request) => shopDate(request.startsAt) === scheduleDate);

  return (
    <MotionConfig reducedMotion="user">
      <section className="min-h-[calc(100svh-5rem)] bg-ink px-5 pt-10 pb-24 text-left text-white sm:px-8 sm:pt-14">
        <div className="mx-auto max-w-3xl">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="m-0! text-5xl! leading-none! font-semibold! tracking-tight! text-white sm:text-6xl!">{barberName}</h1>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setSheet({ date: scheduleDate < today() ? today() : scheduleDate, time: "" })} className={primaryButton}>
                <Plus className="size-4" aria-hidden="true" /> Novi termin
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Odjava"
                title="Odjava"
                className={`${ghostButton} w-11 px-0! sm:w-auto sm:px-5!`}
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Odjava</span>
              </button>
            </div>
          </header>

          <CancellationsStrip cancellations={cancellations} nowMs={nowMs} busy={markingSeen} onSeen={() => void markCancellationsSeen()} />

          <div role="tablist" aria-label="Dashboard" onKeyDown={onTabKey} className="mt-8 flex border-b border-rule sm:gap-1">
            {TABS.map(({ id, label }) => {
              const selected = tab === id;
              const count = id === "zahtjevi" ? requests.length : 0;
              return (
                <button
                  key={id}
                  id={`tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(id)}
                  className={`relative flex min-h-12 min-w-0 flex-auto items-center justify-center gap-1 rounded-t-lg px-1 text-[13px] whitespace-nowrap sm:gap-1.5 sm:text-sm transition-colors sm:flex-none sm:px-3 ${selected ? "text-white" : "text-white/50 hover:text-white/80"} ${focusRing}`}
                >
                  {id === "radno" ? (
                    <>
                      <span className="sm:hidden">Radno</span>
                      <span className="hidden sm:inline">{label}</span>
                    </>
                  ) : label}
                  {count > 0 && (
                    <span className="min-w-5 rounded-full bg-brass px-1.5 text-center text-xs font-semibold leading-5 text-ink tabular-nums">
                      <span className="sr-only">: </span>{count}
                    </span>
                  )}
                  {selected && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-cyan-300" />}
                </button>
              );
            })}
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mt-6 flex items-start justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-400/[0.07] px-4 py-3 text-sm text-rose-200"
              >
                <p>{error}</p>
                <button type="button" onClick={() => setError("")} aria-label="Zatvori poruku" className={`-m-1 rounded p-1 text-rose-200/70 hover:text-rose-100 ${focusRing}`}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-10">
            {tab === "raspored" && (
              <DayBook
                date={scheduleDate}
                onDateChange={setScheduleDate}
                confirmed={dayLoaded === scheduleDate ? schedule : []}
                pending={dayPending}
                blocked={dayLoaded === scheduleDate ? blocked : []}
                loading={dayLoaded !== scheduleDate}
                nowMs={nowMs}
                freshIds={freshIds}
                onBookSlot={(time) => setSheet({ date: scheduleDate, time })}
                onDecide={decide}
                onCancel={cancelBooking}
              />
            )}
            {tab === "zahtjevi" && (
              <>
                <h2 className="m-0! mb-6! text-3xl! leading-[1.05]! font-semibold! tracking-tight! text-white sm:mb-8! sm:text-4xl!">Zahtjevi</h2>
                <RequestsList requests={requests} freshIds={freshIds} nowMs={nowMs} onDecide={decide} onShowDay={showDay} />
              </>
            )}
            {tab === "radno" && (
              <div className="space-y-16">
                <WorkingHoursEditor />
                <TimeOffManager />
              </div>
            )}
            {tab === "zavrseni" && (
              <>
                <h2 className="m-0! mb-6! text-3xl! leading-[1.05]! font-semibold! tracking-tight! text-white sm:mb-8! sm:text-4xl!">Završeni termini</h2>
                <HistoryList history={history} />
              </>
            )}
          </div>
        </div>

        <NewRequestToast arrivals={arrivals} onShow={showArrivals} onDismiss={dismissArrivals} />

        <AnimatePresence>
          {sheet && (
            <NewBookingSheet
              key="new-booking"
              barber={barberName}
              services={services}
              initialDate={sheet.date}
              initialTime={sheet.time}
              nowMs={nowMs}
              onClose={() => setSheet(null)}
              onCreated={(date) => {
                setSheet(null);
                setScheduleDate(date);
                selectTab("raspored");
                void refreshAll().catch(() => setError("Nije moguće osvježiti termine"));
              }}
            />
          )}
        </AnimatePresence>
      </section>
    </MotionConfig>
  );
}
