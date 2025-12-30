import dotenv from "dotenv";
import path from "path";

// Load root .env (monorepo-safe)
dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), override: true });

const { createUserPortalApp } = await import("./app");

const port = Number(process.env.USER_PORTAL_PORT ?? 8082);

async function main() {
  const app = await createUserPortalApp();
  app.listen(port);
  console.log(`user-portal running at http://localhost:${port}`);
  return app;
}

main().catch((err) => {
  console.error("Failed to start user-portal:", err);
  process.exit(1);
});
