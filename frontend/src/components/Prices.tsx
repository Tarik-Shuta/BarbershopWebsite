import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import haircut1 from "../assets/Haircut1.webp"
import haircut2 from "../assets/Haircut2.webp"
import haircut3 from "../assets/Haircut3.webp"
import haircut4 from "../assets/Haircut4.webp"
import { loadServices, type Service } from "../lib/services.ts";
import SectionIntro from "./home/SectionIntro.tsx";
import { arrowNudge, delay, primaryButton, sectionShell } from "./home/styles.ts";

const haircutImages = [haircut1, haircut3, haircut4, haircut2];

const mosaicDelays = [60, 120, 160, 190];

function HaircutCard({ image, className = "", index }: { image: string; className?: string; index: number }) {
    return (
        <figure
            data-reveal
            style={delay(mosaicDelays[index] ?? 0)}
            className={`group relative isolate m-0 overflow-hidden rounded-2xl border border-white/10 bg-[#071c33] ${className}`}
        >
            <img
                src={image}
                alt="Primjer frizure iz Urban Barbershopa"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-700 ease-out-strong group-hover:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
        </figure>
    );
}

type Status = "loading" | "ready" | "error";

export default function Prices() {
    const [services, setServices] = useState<Service[]>([]);
    const [status, setStatus] = useState<Status>("loading");

    useEffect(() => {
        let active = true;
        void loadServices()
            .then((items) => {
                if (!active) return;
                setServices(items);
                setStatus("ready");
            })
            .catch(() => { if (active) setStatus("error"); });
        return () => { active = false; };
    }, []);

    return (
        <section id="usluge" aria-labelledby="services-heading" className="relative scroll-mt-24 border-t border-white/[0.06] py-14 sm:py-16 lg:py-20">
            <div className={`${sectionShell} grid gap-10 lg:grid-cols-12 lg:gap-14`}>
                <div className="lg:col-span-7">
                    <SectionIntro eyebrow="Usluge" title="Stil u svakom detalju." headingId="services-heading">
                        <p>Precizno šišanje, uređivanje brade i stil koji vam odgovara.</p>
                    </SectionIntro>

                    <article data-reveal style={delay(90)} className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
                        <div className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-4">
                            <h3 className="text-lg font-semibold tracking-tight text-white">Cjenovnik</h3>
                            <p className="text-sm text-white/55">Urban Barbershop</p>
                        </div>

                        {/* Fixed-height placeholders while loading so the card doesn't jump when prices arrive. */}
                        {status === "loading" && (
                            <ul aria-hidden="true">
                                {[0, 1, 2, 3, 4, 5].map((row) => (
                                    <li key={row} className="flex items-center gap-4 border-b border-white/[0.06] py-3 last:border-0">
                                        <span className="my-1 h-4 w-36 animate-pulse rounded-full bg-white/[0.07]" />
                                        <span className="flex-1" />
                                        <span className="h-4 w-14 animate-pulse rounded-full bg-white/[0.07]" />
                                    </li>
                                ))}
                            </ul>
                        )}

                        {status === "error" && (
                            <p role="status" className="py-8 text-sm text-white/50">
                                Cjenovnik trenutno nije dostupan. Pozovite nas za informacije.
                            </p>
                        )}

                        {status === "ready" && (
                            <ul className="data-in">
                                {services.map((service) => (
                                    <li
                                        key={service.name}
                                        className="flex items-center gap-3 border-b border-white/[0.06] py-3 last:border-0"
                                    >
                                        <span className="min-w-0 text-sm font-medium text-white sm:text-base">{service.name}</span>
                                        <span aria-hidden="true" className="mx-1 min-w-4 flex-1 border-b border-dotted border-white/15" />
                                        <span className="shrink-0 text-sm font-semibold tabular-nums text-cyan-300 sm:text-base">{service.price}</span>
                                    </li>
                                ))}
                            </ul>
                        )}

                        <div className="mt-4 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-center">
                            <p className="text-sm text-white/60">Spremni za svoj novi stil?</p>
                            <Link to="/book" className={primaryButton}>
                                Zakaži termin
                                <ArrowRight aria-hidden="true" className={`size-4 ${arrowNudge}`} />
                            </Link>
                        </div>
                    </article>
                </div>

                {/* Two offset columns on phones and laptops; a single row of four on tablets. */}
                <div className="grid grid-cols-2 gap-3 self-center sm:max-lg:grid-cols-4 lg:col-span-5">
                    <div className="flex flex-col gap-3 sm:max-lg:contents">
                        <HaircutCard index={0} image={haircutImages[0]} className="aspect-4/5" />
                        <HaircutCard index={2} image={haircutImages[1]} className="aspect-square sm:max-lg:aspect-4/5" />
                    </div>
                    <div className="flex flex-col gap-3 pt-8 sm:max-lg:contents">
                        <HaircutCard index={1} image={haircutImages[2]} className="aspect-square sm:max-lg:aspect-4/5" />
                        <HaircutCard index={3} image={haircutImages[3]} className="aspect-4/5" />
                    </div>
                </div>
            </div>
        </section>
    );
}
