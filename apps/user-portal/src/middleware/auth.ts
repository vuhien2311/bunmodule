import { HttpError } from "../lib/httpError";
import { verifyToken } from "../lib/jwt";
import type { Role } from "../types";

export async function requireAuth(headers: Record<string, string | undefined>) {
  const auth = headers["authorization"];
  if (!auth?.startsWith("Bearer "))
    throw new HttpError(401, "Missing Bearer token");

  const token = auth.slice("Bearer ".length).trim();
  try {
    return await verifyToken(token);
  } catch {
    throw new HttpError(401, "Invalid token");
  }
}

export function requireRole(userRole: Role, allowed: Role[]) {
  if (!allowed.includes(userRole)) throw new HttpError(403, "Forbidden");
}
