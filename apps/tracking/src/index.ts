import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), override: true });

const { createTrackingApp } = await import("./app");

const port = Number(process.env.TRACKING_PORT ?? 8081);

async function main() {
  const app = await createTrackingApp();
  app.listen(port);
  console.log(`tracking running at http://localhost:${port}`);
}

main().catch((err) => {
  console.error("Failed to start tracking:", err);
  process.exit(1);
});
