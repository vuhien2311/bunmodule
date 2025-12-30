import { HttpError } from "../lib/httpError";
import type { OrgFixed, Role } from "../types";
import { userRepo } from "../repo/userRepo";

function isPasswordValid(pw: string) {
  return (
    typeof pw === "string" &&
    pw.length >= 8 &&
    /[A-Z]/.test(pw) &&
    /\d/.test(pw)
  );
}

function generateRandomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  // base64url (không padding) tương tự Spring Base64 url safe
  return Buffer.from(bytes).toString("base64url");
}

export const userService = {
  findByUsername(username: string) {
    return userRepo.findByUsername(username);
  },

  async createUser(input: {
    username: string;
    email?: string | null;
    role: Role;
    org: OrgFixed;
    initialPassword?: string | null;
  }) {
    const existing = await userRepo.findByUsername(input.username);
    if (existing) {
      throw new HttpError(400, "Username already exists");
    }

    const initialPassword = input.initialPassword?.trim()
      ? input.initialPassword.trim()
      : generateRandomPassword();

    const hashedInitial = await Bun.password.hash(initialPassword);

    const created = await userRepo.create({
      username: input.username,
      email: input.email ?? "",
      role: input.role,
      org: input.org,
      passwordHash: hashedInitial,
      initialPasswordHash: hashedInitial,
      forceChangePassword: true,
      isActive: true,
    });

    return {
      id: created.id,
      username: created.username,
      email: created.email,
      initialPassword, // raw only returned once (giống Spring)
    };
  },

  async changePassword(params: {
    username: string;
    oldPassword?: string | null;
    newPassword: string;
    confirmPassword: string;
    isTempToken: boolean;
  }) {
    const user = await userRepo.findByUsername(params.username);
    if (!user) throw new HttpError(404, "User not found");

    if (!params.isTempToken) {
      const ok = await Bun.password.verify(
        params.oldPassword ?? "",
        user.passwordHash
      );
      if (!ok) throw new HttpError(400, "Old password incorrect");
    }

    if (params.newPassword !== params.confirmPassword) {
      throw new HttpError(400, "New password and confirmation do not match");
    }

    if (!isPasswordValid(params.newPassword)) {
      throw new HttpError(
        400,
        "Password must be at least 8 chars, include 1 uppercase and 1 number"
      );
    }

    const newHash = await Bun.password.hash(params.newPassword);

    await userRepo.updateByUsername(user.username, {
      passwordHash: newHash,
      forceChangePassword: false,
    });

    return { ok: true };
  },

  async resetPassword(id: string) {
    const user = await userRepo.findById(id);
    if (!user) throw new HttpError(404, "User not found");
    if (!user.initialPasswordHash) {
      throw new HttpError(400, "Initial password hash not found for this user");
    }

    await userRepo.updateById(user.id, {
      passwordHash: user.initialPasswordHash,
      forceChangePassword: true,
    });

    return { ok: true };
  },
};
