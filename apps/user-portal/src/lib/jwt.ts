import { SignJWT, jwtVerify } from "jose";
import type { Role } from "../types";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error("JWT_SECRET missing/too short");
  return new TextEncoder().encode(s);
};

const expiresMs = () => Number(process.env.JWT_EXPIRES_MS ?? 86400000);

export type JwtClaims = {
  sub: string; // username
  role: Role;
  isTemp: boolean;
};

export async function signToken(input: JwtClaims) {
  return await new SignJWT({ role: input.role, isTemp: input.isTemp })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(input.sub)
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + expiresMs()) / 1000))
    .sign(secret());
}

export async function verifyToken(token: string): Promise<JwtClaims> {
  const { payload } = await jwtVerify(token, secret());
  const sub = payload.sub;
  const role = payload.role;
  const isTemp = payload.isTemp;

  if (typeof sub !== "string") throw new Error("Invalid token: sub");
  if (role !== "ADMIN" && role !== "MANAGER" && role !== "ASSOCIATE")
    throw new Error("Invalid token: role");
  if (typeof isTemp !== "boolean") throw new Error("Invalid token: isTemp");

  return { sub, role, isTemp };
}
