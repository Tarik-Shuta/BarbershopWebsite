import type { ReactNode } from "react";
import { sectionHeading } from "./styles.ts";

export default function SectionIntro({
    eyebrow,
    title,
    headingId,
    children,
    className = "",
}: {
    eyebrow: string;
    title: string;
    headingId?: string;
    children?: ReactNode;
    className?: string;
}) {
    return (
        <div data-reveal className={className}>
            <p className="text-sm text-cyan-300 sm:text-base">{eyebrow}</p>
            <h2 id={headingId} className={`mt-2! ${sectionHeading}`}>
                {title}
            </h2>
            {children && (
                <div className="mt-4 max-w-xl text-base leading-7 text-pretty text-white/65">
                    {children}
                </div>
            )}
        </div>
    );
}
