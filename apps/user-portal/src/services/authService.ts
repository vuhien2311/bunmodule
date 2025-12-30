import { HttpError } from "../lib/httpError";
import { signToken } from "../lib/jwt";
import { userRepo } from "../repo/userRepo";

export const authService = {
  async login(input: { username: string; password: string }) {
    const user = await userRepo.findByUsername(input.username);
    if (!user) throw new HttpError(401, "Invalid credentials");

    const ok = await Bun.password.verify(input.password, user.passwordHash);
    if (!ok) throw new HttpError(401, "Invalid credentials");

    const token = await signToken({
      sub: user.username,
      role: user.role,
      isTemp: user.forceChangePassword,
    });

    return {
      token,
      requirePasswordChange: user.forceChangePassword,
    };
  },
};
