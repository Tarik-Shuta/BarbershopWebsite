import { barberPhotos } from "./barberPhotos.ts";
import SectionIntro from "./home/SectionIntro.tsx";
import { DIRECTIONS_URL, SHOP_ADDRESS } from "./home/shop.ts";
import { delay, sectionShell } from "./home/styles.ts";

const barbers = [
    { name: "Harun", phone: "060 346 4465", href: "tel:+387603464465" },
    { name: "Kenan", phone: "062 072 671", href: "tel:+38762072671" },
    { name: "Ajdin", phone: "061 465 931", href: "tel:+38761465931" },
];

const EMAIL = "urbanbarbershop@gmail.com";

const textLink =
    "text-white underline decoration-white/30 decoration-1 underline-offset-4 transition-colors duration-200 hover:decoration-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300";

export default function ContactSection() {
    return (
        <section id="kontakt" aria-labelledby="contact-heading" className="relative scroll-mt-24 py-14 sm:py-16 lg:py-20">
            <div className={`${sectionShell} grid gap-10 lg:grid-cols-12 lg:gap-16`}>
                <SectionIntro eyebrow="Kontakt" title="Vrijeme je za novi stil." headingId="contact-heading" className="lg:col-span-5">
                    <p>Odaberite svog barbera i rezervišite termin direktnim pozivom.</p>
                    <p className="mt-5!">
                        Za ostale upite, pišite nam na{" "}
                        <a href={`mailto:${EMAIL}`} className={`${textLink} [overflow-wrap:anywhere]`}>{EMAIL}</a>
                        {" "}ili nas posjetite u salonu,{" "}
                        <a href={DIRECTIONS_URL} target="_blank" rel="noreferrer" className={textLink}>{SHOP_ADDRESS}</a>.
                    </p>
                </SectionIntro>

                {/* The numbers are what people come here for, so they get the size. */}
                <ul data-reveal style={delay(90)} className="divide-y divide-white/10 border-y border-white/10 lg:col-span-7">
                    {barbers.map((barber) => {
                        const photo = barberPhotos[barber.name];
                        return (
                            <li key={barber.name}>
                                <a
                                    href={barber.href}
                                    aria-label={`Pozovi barbera ${barber.name} na ${barber.phone}`}
                                    className="group flex items-center gap-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 sm:gap-6"
                                >
                                    {photo && (
                                        <img
                                            src={photo.src}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className={`h-18 w-15 shrink-0 rounded-lg object-cover sm:h-20 sm:w-16 ${photo.position}`}
                                        />
                                    )}
                                    <span className="min-w-0 flex-1 text-lg text-white/75">{barber.name}</span>
                                    <span className="shrink-0 text-xl font-semibold tracking-tight whitespace-nowrap text-white tabular-nums transition-colors duration-200 group-hover:text-cyan-300 group-active:text-cyan-300 sm:text-2xl">
                                        {barber.phone}
                                    </span>
                                </a>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </section>
    );
}
