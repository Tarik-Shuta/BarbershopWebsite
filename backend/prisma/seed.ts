import "dotenv/config";
import { hashPassword } from "../src/lib/auth.js";
import { prisma } from "../src/lib/prisma.js";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to run the seed script in production.");
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 8) throw new Error("SEED_PASSWORD is required and must be at least 8 characters.");

  const passwordHash = await hashPassword(password);
  for (const barberName of ["Harun", "Kenan", "Ajdin"]) {
    const email = `${barberName.toLowerCase()}@urban-barbershop.local`;
    const data = { email, name: barberName, phone: "+387600000000", passwordHash, role: "BARBER" as const, barberName };
    const existingBarber = await prisma.user.findUnique({ where: { barberName }, select: { id: true } });
    if (existingBarber) {
      await prisma.user.update({ where: { id: existingBarber.id }, data });
    } else {
      await prisma.user.upsert({ where: { email }, update: data, create: data });
    }
  }
  await prisma.user.upsert({
    where: { email: "customer@urban-barbershop.local" },
    update: { name: "Demo Customer", phone: "+387600000001", passwordHash, role: "CUSTOMER", barberName: null },
    create: { email: "customer@urban-barbershop.local", name: "Demo Customer", phone: "+387600000001", passwordHash, role: "CUSTOMER" },
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
