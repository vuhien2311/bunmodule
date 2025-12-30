import { jwtVerify } from "jose";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error("JWT_SECRET missing/too short");
  return new TextEncoder().encode(s);
};

export type JwtClaims = {
  sub: string;
  role: "ADMIN" | "MANAGER" | "ASSOCIATE";
  isTemp: boolean;
};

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
