import { Elysia } from "elysia";
import { z } from "zod";
import { authService } from "../services/authService";
import { userService } from "../services/userService";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../lib/httpError";

const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const ChangePasswordSchema = z.object({
  oldPassword: z.string().optional(),
  newPassword: z.string().min(1),
  confirmPassword: z.string().min(1),
});

const RegisterAdminSchema = z.object({
  username: z.string().min(1).optional(), // Spring hardcode "admin" check, request username vẫn cho phép
  email: z.string().optional(),
  org: z.enum(["ADFLEX", "ADLFLEX", "ADFFLEX", "ADLFEX", "ULTRA", "MB"]).optional(),
  initialPassword: z.string().optional(),
});

function normalizeOrg(input?: string | null) {
  if (!input) return "ADFLEX";
  const upper = input.toUpperCase();
  if (upper === "ULTRA") return "ULTRA";
  if (upper === "MB") return "MB";
  return "ADFLEX";
}

export const authRoutes = new Elysia({ prefix: "/api/auth" })
  .post("/login", async ({ body }) => {
    const data = LoginSchema.parse(body);
    return await authService.login(data);
  })
  .post("/change-password", async ({ body, headers }) => {
    const claims = await requireAuth(headers);
    const data = ChangePasswordSchema.parse(body);

    await userService.changePassword({
      username: claims.sub,
      oldPassword: data.oldPassword,
      newPassword: data.newPassword,
      confirmPassword: data.confirmPassword,
      isTempToken: claims.isTemp,
    });

    return "Password changed successfully";
  })
  .post("/register-admin", async ({ body }) => {
    const data = RegisterAdminSchema.parse(body);

    // y chang Spring: nếu đã có admin thì không cho đăng ký lại
    if (await userService.findByUsername("admin")) {
      throw new HttpError(400, "First admin already registered.");
    }

    const res = await userService.createUser({
      username: "admin",
      email: data.email ?? "",
      role: "ADMIN",
      org: normalizeOrg(data.org),
      initialPassword: data.initialPassword,
    });

    return res;
  });
