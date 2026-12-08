export default function PageLoader({ label = 'Učitavanje…' }: { label?: string }) {
    return (
        <div
            role="status"
            aria-live="polite"
            className="flex min-h-[calc(100svh-5rem)] flex-col items-center justify-center gap-4 bg-[#041426]"
        >
            <span className="flex flex-col items-center" aria-hidden="true">
                <span className="h-1.5 w-5 rounded-t-full bg-white/80" />
                <span className="barber-pole h-12 w-5 rounded-sm shadow-[0_0_30px_rgba(34,211,238,0.25)]" />
                <span className="h-1.5 w-5 rounded-b-full bg-white/80" />
            </span>
            <p className="text-sm tracking-wide text-white/55">{label}</p>
        </div>
    )
}
