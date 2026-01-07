import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";

import { requireAuth } from "./middleware/auth";
import { seedMilestoneConfigs } from "./seeders/milestoneConfigSeeder";
import { seedRevenueSplitting } from "./seeders/revenueSplittingSeeder";
import { seedMockData } from "./seeders/mockDataSeeder";
import { prisma } from "@packages/database";
import { leadsRoutes } from "./routes/leads";
import { adminDocumentRoutes } from "./routes/adminDocuments";
import { adminProofRoutes } from "./routes/adminProofs";
import { customerPortalRoutes } from "./routes/customerPortal";
import { customerRoutes } from "./routes/customer";
import { notificationRoutes } from "./routes/notifications";
import { progressRoutes } from "./routes/progress";
import { ordersRoutes } from "./routes/orders";
import { milestoneRoutes } from "./routes/milestone";
import { documentRoutes } from "./routes/documents";
import { reportsRoutes } from "./routes/reports";
import { packageItemsRoutes } from "./routes/packageItems";
import { partnersRoutes } from "./routes/partners";
import { startSlaMonitor } from "./services/slaMonitor";
import { startRenewalMonitor } from "./services/renewalMonitor";

type TrackingAppOptions = {
  enableCors?: boolean;
  healthPath?: string;
};

export async function createTrackingApp(options: TrackingAppOptions = {}) {
  await seedMilestoneConfigs();
  await seedRevenueSplitting();  // AC Scenarios: Partners + Package Items

  // Auto-seed mock data if DB is empty (for testing convenience)
  const orderCount = await prisma.orders.count();
  if (orderCount === 0) {
    await seedMockData();
  }

  startSlaMonitor();
  startRenewalMonitor();

  let app = new Elysia();
  if (options.enableCors !== false) {
    app = app.use(
      cors({
        origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["*"],
        credentials: false,
        maxAge: 3600,
      })
    );
  }

  const healthPath = options.healthPath ?? "/health";

  return app
    .get(healthPath, () => ({ ok: true, app: "tracking" }))
    .get("/me", async ({ headers, set }) => {
      const auth = await requireAuth(headers);
      if (!auth.ok) {
        set.status = 401;
        return { error: auth.error };
      }
      return {
        username: auth.claims.sub,
        role: auth.claims.role,
        isTemp: auth.claims.isTemp,
      };
    })
    .use(leadsRoutes)
    .use(adminDocumentRoutes)
    .use(adminProofRoutes)
    .use(customerPortalRoutes)
    .use(customerRoutes)
    .use(notificationRoutes)
    .use(progressRoutes)
    .use(ordersRoutes)
    .use(milestoneRoutes)
    .use(documentRoutes)
    .use(reportsRoutes)
    .use(packageItemsRoutes)
    .use(partnersRoutes)
    .onError(({ code, error, set }) => {
      if (code === "VALIDATION") {
        set.status = 400;
        return {
          error: "Bad Request",
          detail: (error as any)?.message ?? String(error),
        };
      }
      set.status = (error as any)?.status ?? 500;
      return { error: (error as any)?.message ?? "Internal Server Error" };
    });
}
