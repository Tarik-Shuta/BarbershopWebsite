import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import enterijer from "../../assets/benterijer.webp";
import { arrowNudge, primaryButton, sectionHeading, sectionShell } from "./styles.ts";

/** The salon photo again, framed: the window opens as it scrolls in (data-reveal="frame" in index.css). */
export default function SalonBand() {
    return (
        <section aria-labelledby="salon-heading" className="py-6 sm:py-10">
            <div className={sectionShell}>
                <div data-reveal="frame" className="relative isolate overflow-hidden rounded-3xl border border-white/10">
                    <img
                        src={enterijer}
                        alt="Enterijer Urban Barbershopa"
                        loading="lazy"
                        decoding="async"
                        className="frame-media absolute inset-0 -z-20 h-full w-full object-cover object-[70%_center]"
                    />
                    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-r from-[#041426]/95 via-[#041426]/75 to-[#041426]/20" />

                    <div className="flex min-h-80 flex-col justify-end gap-6 p-6 sm:p-10 lg:flex-row lg:items-end lg:justify-between lg:p-12">
                        <div>
                            <h2 id="salon-heading" className={sectionHeading}>
                                Stil. Preciznost. Urban.
                            </h2>
                            <p className="mt-3! max-w-md text-base leading-7 text-white/75">
                                Odaberite barbera, uslugu i termin, a mi ćemo se pobrinuti za ostalo.
                            </p>
                        </div>
                        <Link to="/book" className={`${primaryButton} self-start lg:self-end`}>
                            Zakaži termin
                            <ArrowRight aria-hidden="true" className={`size-4 ${arrowNudge}`} />
                        </Link>
                    </div>
                </div>
            </div>
        </section>
    );
}
