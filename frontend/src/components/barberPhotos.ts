import Harun from "../assets/Harun.webp"
import Kenan from "../assets/kenan.jpg"
import Ajdin from "../assets/ajdin.jpg"

// Barbers come from the backend by name; their portraits live here so every page shows the same photo.
export const barberPhotos: Record<string, { src: string; position: string } | undefined> = {
    Harun: { src: Harun, position: "object-[center_35%]" },
    Kenan: { src: Kenan, position: "object-[center_35%]" },
    Ajdin: { src: Ajdin, position: "object-[center_35%]" },
}
