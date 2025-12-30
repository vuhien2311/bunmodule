import { prisma } from "@packages/database";

export const userRepo = {
  findByUsername(username: string) {
    return prisma.user.findUnique({ where: { username } });
  },

  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },

  findAll() {
    return prisma.user.findMany({ orderBy: { createdAt: "desc" } });
  },

  create(data: {
    username: string;
    email?: string | null;
    role: "ADMIN" | "MANAGER" | "ASSOCIATE";
    org: "ADFLEX" | "ULTRA" | "MB";
    passwordHash: string;
    initialPasswordHash: string;
    forceChangePassword: boolean;
    isActive: boolean;
  }) {
    return prisma.user.create({
      data: {
        // schema: id @db.Uuid nhưng không @default(uuid()) => tự gen
        id: crypto.randomUUID(),
        username: data.username,
        email: data.email ?? "",
        role: data.role,
        org: data.org,
        passwordHash: data.passwordHash,
        initialPasswordHash: data.initialPasswordHash,
        forceChangePassword: data.forceChangePassword,
        isActive: data.isActive,
        createdAt: new Date(),
      },
    });
  },

  updateByUsername(username: string, data: any) {
    return prisma.user.update({ where: { username }, data });
  },

  updateById(id: string, data: any) {
    return prisma.user.update({ where: { id }, data });
  },
};
