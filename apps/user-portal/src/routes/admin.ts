import { Elysia } from "elysia";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth";
import { userService } from "../services/userService";
import { userRepo } from "../repo/userRepo";
import { HttpError } from "../lib/httpError";

const CreateUserSchema = z.object({
  username: z.string().min(1),
  email: z.string().optional(),
  role: z.enum(["ADMIN", "MANAGER", "ASSOCIATE"]),
  org: z.enum(["ADFLEX", "ADLFLEX", "ADFFLEX", "ADLFEX", "ULTRA", "MB"]),
  initialPassword: z.string().optional(),
});

function normalizeOrg(input: string) {
  const upper = input.toUpperCase();
  if (upper === "ULTRA") return "ULTRA";
  if (upper === "MB") return "MB";
  return "ADFLEX";
}

export const adminRoutes = new Elysia({ prefix: "/api/admin/users" })
  .post("/", async ({ body, headers }) => {
    const claims = await requireAuth(headers);
    requireRole(claims.role, ["ADMIN"]);
    if (claims.isTemp)
      throw new HttpError(403, "Temporary token only allows password change");

    const data = CreateUserSchema.parse(body);
    return await userService.createUser({
      ...data,
      org: normalizeOrg(data.org),
    });
  })
  .post("/:id/reset", async ({ params, headers }) => {
    const claims = await requireAuth(headers);
    requireRole(claims.role, ["ADMIN"]);
    if (claims.isTemp)
      throw new HttpError(403, "Temporary token only allows password change");

    userService.resetPassword(params.id);
    return "Password has been reset to initial value";
  })
  .get("/", async ({ headers }) => {
    const claims = await requireAuth(headers);
    requireRole(claims.role, ["ADMIN"]);
    if (claims.isTemp)
      throw new HttpError(403, "Temporary token only allows password change");

    // Spring trả entity list → ở đây trả object (không trả hash)
    const users = await userRepo.findAll();
    return users.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role,
      org: u.org,
      forceChangePassword: u.forceChangePassword,
      isActive: u.isActive,
      createdAt: u.createdAt,
    }));
  });
