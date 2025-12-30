import { verifyToken } from "../lib/jwt";

export async function requireAuth(headers: Record<string, string | undefined>) {
  const auth = headers["authorization"];
  if (!auth?.startsWith("Bearer ")) {
    return { ok: false as const, error: "Missing Bearer token" };
  }

  const token = auth.slice("Bearer ".length).trim();
  try {
    const claims = await verifyToken(token);
    return { ok: true as const, claims };
  } catch {
    return { ok: false as const, error: "Invalid token" };
  }
}
