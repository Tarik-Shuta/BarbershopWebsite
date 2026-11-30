const DEFAULT_FRONTEND_URLS = "http://localhost:5173,https://urban-barbershop.onrender.com";

export function getFrontendUrls(): string[] {
  return (process.env.FRONTEND_URL ?? DEFAULT_FRONTEND_URLS)
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
}
