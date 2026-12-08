import { useEffect, useState } from 'react'
import { refreshSession, useBackendStatus, wakeBackend } from '../lib/session.ts'

const MESSAGES = [
    'Brusimo makaze…',
    'Palimo svjetla u salonu…',
    'Spremamo stolicu za vas…',
    'Zagrijavamo mašinice…',
    'Još samo trenutak…',
]

// Typical cold start; the bar eases toward full over roughly this long.
const EXPECTED_WAKE_MS = 40_000
const READY_LINGER_MS = 1_400

export default function ServerWakeNotice() {
    const { status, since } = useBackendStatus()
    const [now, setNow] = useState(() => Date.now())
    const [wasWaking, setWasWaking] = useState(false)

    // Remember that we showed the wake-up notice so a "ready" confirmation can follow it.
    if (status === 'waking' && !wasWaking) setWasWaking(true)

    useEffect(() => {
        if (status !== 'waking') return
        const timer = window.setInterval(() => setNow(Date.now()), 250)
        return () => window.clearInterval(timer)
    }, [status])

    useEffect(() => {
        if (status !== 'ready' || !wasWaking) return
        const timer = window.setTimeout(() => setWasWaking(false), READY_LINGER_MS)
        return () => window.clearTimeout(timer)
    }, [status, wasWaking])

    const visible = status === 'waking' || status === 'unreachable' || (status === 'ready' && wasWaking)
    if (!visible) return null

    const elapsed = Math.max(0, now - since)
    const progress = status === 'waking' ? 0.06 + 0.88 * (1 - Math.exp(-elapsed / (EXPECTED_WAKE_MS / 2.5))) : 1
    const message = MESSAGES[Math.floor(elapsed / 4_000) % MESSAGES.length]

    const retry = () => {
        void wakeBackend().then((ok) => { if (ok) void refreshSession() })
    }

    return (
        <div
            role="status"
            aria-live="polite"
            className="server-wake-enter pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex justify-center px-4"
        >
            <div className="pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#071c33]/90 text-left shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7)] backdrop-blur-xl">
                <div className="flex items-start gap-4 p-4">
                    <BarberPole state={status} />
                    <div className="min-w-0 flex-1">
                        {status === 'ready' ? (
                            <>
                                <p className="text-sm font-semibold text-white">Spremni smo!</p>
                                <p className="mt-0.5 text-xs text-white/60">Server je budan. Uživajte.</p>
                            </>
                        ) : status === 'unreachable' ? (
                            <>
                                <p className="text-sm font-semibold text-white">Server ne odgovara</p>
                                <p className="mt-0.5 text-xs text-white/60">Provjerite internet vezu i pokušajte ponovo.</p>
                                <button
                                    onClick={retry}
                                    className="mt-2 rounded-full bg-cyan-400 px-4 py-1.5 text-xs font-semibold text-[#071c33] transition-colors hover:bg-cyan-300"
                                >
                                    Pokušaj ponovo
                                </button>
                            </>
                        ) : (
                            <>
                                <p className="text-sm font-semibold text-white">Server se budi</p>
                                <p key={message} className="server-wake-message mt-0.5 text-xs text-cyan-200/80">{message}</p>
                                <p className="mt-1 text-[11px] leading-snug text-white/45">
                                    Prvo učitavanje nakon pauze može potrajati do minute.
                                </p>
                            </>
                        )}
                    </div>
                </div>
                <div className="h-1 w-full bg-white/5">
                    <div
                        className={`h-full transition-[width] duration-500 ease-out ${status === 'unreachable' ? 'bg-amber-300/80' : 'server-wake-bar'}`}
                        style={{ width: `${progress * 100}%` }}
                    />
                </div>
            </div>
        </div>
    )
}

function BarberPole({ state }: { state: string }) {
    if (state === 'ready') {
        return (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-400/15 text-cyan-300">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path className="server-wake-check" d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
            </span>
        )
    }
    return (
        <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center" aria-hidden="true">
            <span className="h-1 w-3 rounded-t-full bg-white/80" />
            <span className={`barber-pole h-7 w-3 rounded-sm ${state === 'unreachable' ? 'barber-pole-paused opacity-60' : ''}`} />
            <span className="h-1 w-3 rounded-b-full bg-white/80" />
        </span>
    )
}
