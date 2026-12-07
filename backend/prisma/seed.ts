import "dotenv/config";
import { hashPassword } from "../src/lib/auth.js";
import { prisma } from "../src/lib/prisma.js";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const explicitForce = process.argv.includes("--force");
  const isLocalDatabase = databaseUrl ? ["localhost", "127.0.0.1", "::1"].includes(new URL(databaseUrl).hostname) : false;
  if (!isLocalDatabase && !explicitForce) {
    throw new Error("Refusing to seed a non-local database. Set DATABASE_URL to localhost or pass --force explicitly.");
  }
  if (process.env.NODE_ENV === "production" && !explicitForce) throw new Error("Refusing to run the seed script in production without --force.");
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 8) throw new Error("SEED_PASSWORD is required and must be at least 8 characters.");

  const passwordHash = await hashPassword(password);
  for (const barberName of ["Harun", "Kenan", "Ajdin"]) {
    const email = `${barberName.toLowerCase()}@urban-barbershop.local`;
    const data = { email, name: barberName, phone: "+387600000000", passwordHash, role: "BARBER" as const, barberName };
    const existingBarber = await prisma.user.findFirst({ where: { OR: [{ barberName }, { email }] }, select: { id: true } });
    if (!existingBarber) await prisma.user.create({ data });
  }
  const customerEmail = "customer@urban-barbershop.local";
  const existingCustomer = await prisma.user.findUnique({ where: { email: customerEmail }, select: { id: true } });
  if (!existingCustomer) await prisma.user.create({
    data: { email: customerEmail, name: "Demo Customer", phone: "+387600000001", passwordHash, role: "CUSTOMER" },
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
