import type { CSSProperties } from "react";

// Shared Home styles. Presses scale to 0.97 in 160ms so every button answers the tap;
// hover only changes colour (Tailwind gates `hover:` to devices that can hover).
const pressable =
    "transition-[transform,background-color,border-color,color,box-shadow] duration-160 ease-out-strong active:scale-[0.97] motion-reduce:active:scale-100";

const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300";

export const primaryButton = `group inline-flex min-h-12 lg:min-h-11 items-center justify-center gap-2 rounded-full bg-cyan-400 px-6 text-sm font-semibold text-[#041426] shadow-[0_10px_30px_-10px_rgba(34,211,238,0.6)] hover:bg-cyan-300 ${pressable} ${focusRing}`;

export const secondaryButton = `inline-flex min-h-12 lg:min-h-11 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.06] px-6 text-sm font-medium text-white backdrop-blur-md hover:border-white/40 hover:bg-white/10 ${pressable} ${focusRing}`;

/** Arrow inside a button: nudges right on hover. */
export const arrowNudge =
    "transition-transform duration-200 ease-out-strong group-hover:translate-x-0.5 motion-reduce:transition-none";

/** Per-element stagger, read by the reveal and hero animations in index.css. */
export function delay(ms: number, rise?: number): CSSProperties {
    return { "--delay": `${ms}ms`, ...(rise === undefined ? {} : { "--rise": `${rise}px` }) } as CSSProperties;
}

export const sectionShell = "mx-auto w-full max-w-7xl px-5 text-left sm:px-6 lg:px-8";

// The global h2 rule in index.css is unlayered and beats Tailwind utilities, hence the `!`.
export const sectionHeading =
    "m-0! max-w-xl text-3xl! leading-[1.1]! font-semibold! tracking-[-0.035em]! text-balance text-white! sm:text-4xl!";
