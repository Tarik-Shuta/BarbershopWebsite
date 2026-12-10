import cors from "cors";
import helmet from "helmet";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";

import { authRouter } from "./routes/auth.js";
import { bookingsRouter } from "./routes/bookings.js";
import { timeOffRouter } from "./routes/timeOff.js";
import { workingHoursRouter } from "./routes/workingHours.js";
import { prisma } from "./lib/prisma.js";
import { getFrontendUrls } from "./lib/config.js";
import { BOOKING_HORIZON_DAYS, CANCELLATION_CUTOFF_HOURS, CLOSED_WEEKDAYS, MAX_ACTIVE_BOOKINGS_PER_USER, SERVICES } from "./lib/shopConfig.js";

class DisallowedOriginError extends Error {}

const app = express();
app.disable("x-powered-by");

// The hosted service terminates HTTPS at its reverse proxy. Trust its forwarded
// protocol so request.secure reflects the original browser connection.
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "1");
if (!Number.isInteger(proxyHops) || proxyHops < 0) throw new Error("TRUST_PROXY_HOPS must be a non-negative integer");
app.set("trust proxy", proxyHops);

const frontendUrls = getFrontendUrls();

// Standard security headers (nosniff, frame denial, a strict CSP, HSTS, no referrer
// leaks). The API only serves JSON, so helmet's defaults fit without exceptions.
app.use(helmet());

app.use(
    cors({
      origin(origin, callback) {
        // Allow requests without an Origin header:
        // curl, Postman, server-to-server requests, etc.
        if (!origin) {
          callback(null, true);
          return;
        }

        if (frontendUrls.includes(origin)) {
          callback(null, true);
          return;
        }

        callback(new DisallowedOriginError("Origin not allowed"));
      },
      credentials: true,
    })
);

app.use(express.json({ limit: "10kb" }));

// Simple API test that does NOT depend on PostgreSQL.
app.get("/", (_request: Request, response: Response) => {
  response.json({
    status: "ok",
    message: "Urban Barbershop API is running",
  });
});

// Health check including database connection. Also served under /api so the
// frontend can reach it through its same-origin /api proxy.
app.get(["/health", "/api/health"], async (_request: Request, response: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    response.json({
      status: "ok",
      database: "connected",
      message: "Urban Barbershop API is running",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    response.status(503).json({
      status: "error",
      database: "disconnected",
      message: "The API is running but cannot reach its database",
    });
  }
});

app.use("/api/auth", authRouter);
app.get("/api/services", (_request: Request, response: Response) => {
  response.json({ services: SERVICES });
});
app.get("/api/booking-rules", (_request: Request, response: Response) => {
  response.json({ horizonDays: BOOKING_HORIZON_DAYS, maxActiveBookings: MAX_ACTIVE_BOOKINGS_PER_USER, cancellationCutoffHours: CANCELLATION_CUTOFF_HOURS, closedWeekdays: CLOSED_WEEKDAYS });
});
app.get("/api/barbers", async (_request: Request, response: Response) => {
  const users = await prisma.user.findMany({
    where: { role: "BARBER", barberName: { not: null } },
    select: { barberName: true },
    orderBy: { barberName: "asc" },
  });
  response.json({ barbers: users.map(({ barberName }) => barberName).filter((name): name is string => name !== null) });
});
app.use("/api/bookings", bookingsRouter);
app.use("/api/time-off", timeOffRouter);
app.use("/api/working-hours", workingHoursRouter);

// 404 handler
app.use((_request: Request, response: Response) => {
  response.status(404).json({
    error: "Ruta nije pronađena",
  });
});

// Global error handler
app.use(
    (
        error: unknown,
        _request: Request,
        response: Response,
        _next: NextFunction
    ) => {
      const errorType =
          typeof error === "object" &&
          error !== null &&
          "type" in error
              ? (error as { type?: string }).type
              : undefined;

      if (errorType === "entity.parse.failed") {
        response.status(400).json({
          error: "Neispravan JSON u zahtjevu",
        });
        return;
      }

      if (errorType === "entity.too.large") {
        response.status(413).json({
          error: "Zahtjev je prevelik",
        });
        return;
      }

      if (error instanceof DisallowedOriginError) {
        response.status(403).json({ error: "Zahtjev nije dozvoljen sa ove adrese" });
        return;
      }

      console.error("API request failed:", error);

      response.status(500).json({
        error: "Greška na serveru. Pokušajte ponovo.",
      });
    }
);

export { app };
