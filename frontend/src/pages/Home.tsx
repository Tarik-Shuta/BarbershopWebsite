import { Link } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import enterijer from "../assets/benterijer.webp";
import logo from "../assets/logo.webp";
import BarbersSection from "../components/BarbersSection.tsx";
import Prices from "../components/Prices.tsx";
import ContactSection from "../components/ContactSection.tsx";
import { DIRECTIONS_URL, SHOP_ADDRESS } from "../components/home/shop.ts";
import SalonBand from "../components/home/SalonBand.tsx";
import SectionIntro from "../components/home/SectionIntro.tsx";
import { arrowNudge, delay, primaryButton, secondaryButton, sectionShell } from "../components/home/styles.ts";
import { scrollToHomeSection } from "../lib/smoothScroll.ts";

const BarbershopMap = lazy(() => import("../components/BarbershopMap.tsx"));

const heroFacts = [
    { label: "Adresa", value: SHOP_ADDRESS, href: DIRECTIONS_URL },
    { label: "Naš tim", value: "Harun, Kenan i Ajdin", wide: true },
    { label: "Rezervacija", value: "Online ili direktnim pozivom", wide: true },
];

export default function Home() {
    const [showMap, setShowMap] = useState(false);

    return (
        <div className="overflow-hidden bg-[#041426] text-left text-white">
            {/* HERO: the salon photo is the stage; text sits on the darker left side of the gradient. */}
            <section id="top" className="relative isolate flex min-h-[min(calc(100svh-5rem),46rem)] flex-col overflow-hidden">
                <img
                    src={enterijer}
                    alt=""
                    fetchPriority="high"
                    decoding="async"
                    className="hero-media absolute inset-0 -z-20 h-full w-full object-cover object-[62%_center] lg:object-center"
                />
                {/* Legibility: a flat tint everywhere, a deep left-to-right gradient from sm, and a fade into the page below. */}
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[#041426]/60 sm:bg-transparent sm:bg-linear-to-r sm:from-[#041426]/95 sm:via-[#041426]/70 sm:to-[#041426]/15" />
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-56 bg-linear-to-t from-[#041426] to-transparent" />
                <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-24 bg-linear-to-b from-[#041426]/70 to-transparent" />

                <div className={`${sectionShell} flex flex-1 flex-col justify-center py-12 sm:py-14`}>
                    <div className="max-w-2xl">
                        <p className="hero-fade text-base font-medium text-white/85" style={delay(120)}>
                            Urban Barbershop
                        </p>

                        <h1
                            className="hero-rise mt-4! mb-0! text-5xl! leading-[0.98]! font-semibold! tracking-[-0.045em]! text-white! sm:text-6xl! lg:text-[4.25rem]!"
                            style={delay(120, 28)}
                        >
                            Stil počinje <span className="block text-cyan-300">ovdje.</span>
                        </h1>

                        <p className="hero-rise mt-5! max-w-lg text-base leading-7 text-pretty text-white/80" style={delay(240, 14)}>
                            Profesionalno šišanje, precizno oblikovanje i moderna atmosfera u srcu Urban Barbershopa.
                        </p>

                        <div className="hero-rise mt-8 flex flex-col gap-3 sm:flex-row" style={delay(330, 8)}>
                            <Link to="/book" className={`${primaryButton} sm:min-w-40`}>
                                Zakaži termin
                                <ArrowRight aria-hidden="true" className={`size-4 ${arrowNudge}`} />
                            </Link>
                            <a
                                href="/#usluge"
                                onClick={(event) => {
                                    event.preventDefault();
                                    // Same landing point as the header's "Usluge" link (the section's scroll-margin clears the header).
                                    scrollToHomeSection("usluge", 0);
                                }}
                                className={`${secondaryButton} sm:min-w-40`}
                            >
                                Pogledaj usluge
                            </a>
                        </div>
                    </div>
                </div>

                {/* Facts strip: decoration, fades in last. */}
                <div className="hero-fade border-t border-white/10 bg-[#041426]/40 backdrop-blur-md" style={delay(520)}>
                    <dl className={`${sectionShell} grid grid-cols-1 sm:grid-cols-3 sm:divide-x sm:divide-white/10`}>
                        {heroFacts.map((fact) => (
                            <div key={fact.label} className={`py-3 sm:block sm:px-6 sm:py-4 sm:first:pl-0 ${fact.wide ? "hidden" : ""}`}>
                                <dt className="text-sm text-white/55">{fact.label}</dt>
                                <dd className="text-sm font-medium sm:text-base text-white/90">
                                    {fact.href ? (
                                        <a href={fact.href} target="_blank" rel="noreferrer" className="group relative inline-flex items-center gap-1.5 after:absolute after:-inset-y-2.5 after:inset-x-0 transition-colors duration-200 hover:text-cyan-200">
                                            {fact.value}
                                            <ArrowUpRight aria-hidden="true" className="size-3.5 text-cyan-300 transition-transform duration-200 ease-out-strong group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                                        </a>
                                    ) : fact.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            {/* O NAMA */}
            <section id="o-nama" aria-labelledby="about-heading" className="relative scroll-mt-24 py-14 sm:py-16 lg:py-20">
                <div className={`${sectionShell} grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-16`}>
                    <div className="lg:col-span-5">
                        <SectionIntro eyebrow="O nama" title="Stil počinje dobrim šišanjem." headingId="about-heading">
                            <p>
                                Urban Barbershop je mjesto za dobar stil, precizno šišanje i opuštenu atmosferu.
                                Svakom klijentu pristupamo individualno kako bi dobio frizuru i izgled koji mu stvarno odgovaraju.
                            </p>
                        </SectionIntro>

                        <a
                            data-reveal
                            style={delay(120)}
                            href={DIRECTIONS_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="group mt-6 flex max-w-sm items-center gap-4 border-t border-white/10 pt-5"
                        >
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-cyan-300/25 bg-cyan-300/[0.07] text-cyan-300">
                                <MapPin aria-hidden="true" className="size-5" />
                            </span>
                            <span className="min-w-0">
                                <span className="block text-base font-medium text-white">{SHOP_ADDRESS}</span>
                                <span className="mt-0.5 flex items-center gap-1 text-sm text-white/60 transition-colors duration-200 group-hover:text-cyan-200">
                                    Otvori navigaciju
                                    <ArrowUpRight aria-hidden="true" className="size-3.5 transition-transform duration-200 ease-out-strong group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                                </span>
                            </span>
                        </a>
                    </div>

                    {/* Map: loads Mapbox only when the visitor asks for it. */}
                    <div data-reveal style={delay(90)} className="lg:col-span-7">
                        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#071c33] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.8)]">
                            <div className="h-64 sm:h-80 lg:h-96">
                                {showMap ? (
                                    <Suspense
                                        fallback={
                                            <div role="status" className="flex h-full w-full items-center justify-center text-sm text-white/55">
                                                Učitavanje mape…
                                            </div>
                                        }
                                    >
                                        <div className="data-in h-full">
                                            <BarbershopMap />
                                        </div>
                                    </Suspense>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setShowMap(true)}
                                        className="group relative flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden text-sm font-semibold text-cyan-300 transition-colors duration-200 hover:text-cyan-200 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-cyan-300"
                                    >
                                        {/* Map-like grid with a glow under the pin. */}
                                        <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-size-[48px_48px] mask-[radial-gradient(circle_at_50%_45%,black,transparent_75%)]" />
                                        <span aria-hidden="true" className="absolute top-[45%] left-1/2 size-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-400/10 opacity-70 blur-3xl transition-opacity duration-300 group-hover:opacity-100" />

                                        <span className="relative flex size-16 items-center justify-center rounded-full border border-cyan-300/30 bg-[#041426]/80 shadow-[0_0_0_8px_rgba(34,211,238,0.06)] transition-transform duration-300 ease-out-strong group-hover:-translate-y-1 group-active:scale-[0.97]">
                                            <MapPin aria-hidden="true" className="size-7" strokeWidth={1.6} />
                                        </span>
                                        <span className="relative">Prikaži mapu</span>
                                        <span className="relative text-xs font-normal text-white/60">{SHOP_ADDRESS}</span>
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <BarbersSection />
            <Prices />
            <SalonBand />
            <ContactSection />

            <footer className="border-t border-white/[0.07] bg-[#03101f]">
                <div className={`${sectionShell} flex flex-col gap-4 py-8 md:flex-row md:items-center md:justify-between`}>
                    <div className="flex items-center gap-4">
                        <img src={logo} alt="" width={171} height={168} loading="lazy" className="h-12 w-auto" />
                        <div>
                            <p className="text-lg font-semibold text-white">Urban Barbershop</p>
                            <p className="mt-0.5! text-sm text-white/55">Stil. Preciznost. Urban.</p>
                        </div>
                    </div>

                    <div className="flex flex-col gap-1 text-sm text-white/55 md:items-end">
                        <a href={DIRECTIONS_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center transition-colors duration-200 hover:text-white">
                            {SHOP_ADDRESS}
                        </a>
                        <p className="text-xs text-white/50">© {new Date().getFullYear()} Urban Barbershop</p>
                    </div>
                </div>
            </footer>
        </div>
    );
}
