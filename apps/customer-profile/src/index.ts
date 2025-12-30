import dotenv from "dotenv";
import path from "path";

// Load root .env (monorepo-safe)
dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), override: true });

const { createCustomerProfileApp } = await import("./app");

const port = Number(
  process.env.CUSTOMER_PROFILE_PORT ?? process.env.PROFILE_PORT ?? 8083
);

const app = createCustomerProfileApp();
app.listen(port);

console.log(`customer-profile running at http://localhost:${port}`);
