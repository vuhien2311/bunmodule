import { Elysia } from "elysia";
import { authRoutes } from "./routes/auth";
import { adminRoutes } from "./routes/admin";
import { seedSystemUsers } from "./seeders/userSeeder";

type UserPortalAppOptions = {
  healthPath?: string;
};

export async function createUserPortalApp(
  options: UserPortalAppOptions = {}
) {
  await seedSystemUsers();

  const healthPath = options.healthPath ?? "/health";

  return new Elysia()
    .get(healthPath, () => ({ ok: true, app: "user-portal" }))
    .use(authRoutes)
    .use(adminRoutes)
    .onError(({ code, error, set }) => {
      const status =
        (error as any)?.status ?? (code === "VALIDATION" ? 400 : 500);

      set.status = status;
      return {
        error: (error as any)?.message ?? "Internal Server Error",
      };
    });
}
