import { barberPhotos } from "./barberPhotos.ts"
import SectionIntro from "./home/SectionIntro.tsx"
import { delay, sectionShell } from "./home/styles.ts"

const barbers = [
    { name: "Harun", role: "Barber", description: "Vlasnik" },
    { name: "Kenan", role: "Barber", description: "" },
    { name: "Ajdin", role: "Barber", description: "" },
].map((barber) => ({
    ...barber,
    image: barberPhotos[barber.name]?.src,
    imagePosition: barberPhotos[barber.name]?.position,
}))

// Shrinking gaps read as a wave rather than a metronome.
const cardDelays = [0, 90, 150]

export default function BarbersSection() {
    return (
        <section id="nas-tim" aria-labelledby="barbers-heading" className="relative scroll-mt-24 border-t border-white/[0.06] py-14 sm:py-16 lg:py-20">
            <div className={`${sectionShell} xl:grid xl:grid-cols-12 xl:gap-12`}>
                <div className="mb-8 flex flex-col gap-4 sm:mb-10 xl:col-span-4 xl:mb-0">
                    <SectionIntro eyebrow="Naš tim" title="Upoznajte naše barbere." headingId="barbers-heading" />
                    <p data-reveal style={delay(90)} className="max-w-sm text-base leading-7 text-pretty text-white/65">
                        Tri barbera, jedan cilj - da pronađete stil koji vam najbolje odgovara.
                    </p>
                </div>

                {/* Phones: a swipeable row with the next card peeking in. Larger screens: a grid. */}
                <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:col-span-8">
                    {barbers.map((barber, index) => (
                        <article
                            key={barber.name}
                            data-reveal
                            style={delay(cardDelays[index] ?? 0)}
                            className="group relative isolate w-[70%] max-w-72 shrink-0 snap-center overflow-hidden rounded-2xl border border-white/10 bg-[#071c33] sm:w-auto sm:max-w-none"
                        >
                            <div className="aspect-4/5 overflow-hidden">
                                {barber.image ? (
                                    <img
                                        src={barber.image}
                                        alt={`${barber.name}, barber u Urban Barbershopu`}
                                        loading="lazy"
                                        decoding="async"
                                        className={`h-full w-full object-cover ${barber.imagePosition} transition-transform duration-700 ease-out-strong group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
                                    />
                                ) : (
                                    <div
                                        aria-label={`Portret za ${barber.name} uskoro`}
                                        role="img"
                                        className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_35%,rgba(34,211,238,0.16),transparent_36%),linear-gradient(145deg,#0a2947,#041426)]"
                                    >
                                        <span className="text-7xl font-bold tracking-[-0.06em] text-white/10">
                                            {barber.name.charAt(0)}
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-[#041426] via-[#041426]/30 to-transparent" />

                            <div className="absolute inset-x-0 bottom-0 p-5">
                                <h3 className="text-2xl leading-none font-semibold tracking-[-0.03em] text-white">
                                    {barber.name}
                                </h3>
                                <p className="mt-1.5! text-sm text-white/75">
                                    {barber.description || barber.role}
                                </p>
                            </div>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}
