import dotenv from "dotenv";
import path from "path";
import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";

dotenv.config({ path: path.resolve(process.cwd(), ".env"), override: true });

const port = Number(process.env.APP_PORT ?? 8081);

async function main() {
  const { createTrackingApp } = await import("./apps/tracking/src/app");
  const { createUserPortalApp } = await import("./apps/user-portal/src/app");
  const { createCustomerProfileApp } = await import(
    "./apps/customer-profile/src/app"
  );

  const trackingApp = await createTrackingApp({
    enableCors: false,
    healthPath: "/health/tracking",
  });
  const userPortalApp = await createUserPortalApp({
    healthPath: "/health/user-portal",
  });
  const customerProfileApp = createCustomerProfileApp({
    healthPath: "/health/customer-profile",
  });

  new Elysia()
    .use(
      cors({
        origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["*"],
        credentials: false,
        maxAge: 3600,
      })
    )
    .get("/health", () => ({ ok: true, app: "adflex" }))
    .use(trackingApp)
    .use(userPortalApp)
    .use(customerProfileApp)
    .listen(port);

  console.log(`adflex running at http://localhost:${port}`);
}

main().catch((err) => {
  console.error("Failed to start adflex app:", err);
  process.exit(1);
});
