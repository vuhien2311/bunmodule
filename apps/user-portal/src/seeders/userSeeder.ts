import { prisma } from "@packages/database";

async function upsertUser(params: {
  username: string;
  email: string;
  role: "ADMIN" | "MANAGER" | "ASSOCIATE";
  org: "ADFLEX" | "ULTRA" | "MB";
}) {
  const existing = await prisma.user.findUnique({
    where: { username: params.username },
  });
  if (existing) return { created: false as const };

  const initialPassword = Buffer.from(
    crypto.getRandomValues(new Uint8Array(12))
  ).toString("base64url");
  const hash = await Bun.password.hash(initialPassword);

  await prisma.user.create({
    data: {
      id: crypto.randomUUID(),
      username: params.username,
      email: params.email,
      role: params.role,
      org: params.org,
      passwordHash: hash,
      initialPasswordHash: hash,
      forceChangePassword: true,
      isActive: true,
      createdAt: new Date(),
    },
  });

  return { created: true as const, initialPassword };
}

export async function seedSystemUsers() {
  const results: any[] = [];

  results.push(
    await upsertUser({
      username: "admin",
      email: "admin@adflex.vn",
      role: "ADMIN",
      org: "ADFLEX",
    })
  );

  results.push(
    await upsertUser({
      username: "ultra",
      email: "ultra@adflex.vn",
      role: "MANAGER",
      org: "ULTRA",
    })
  );

  // In ra password 1 lần khi vừa tạo
  if (results[0]?.created)
    console.log("[seed] admin initialPassword:", results[0].initialPassword);
  if (results[1]?.created)
    console.log("[seed] ultra initialPassword:", results[1].initialPassword);
}
