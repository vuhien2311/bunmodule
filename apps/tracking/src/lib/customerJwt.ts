import { SignJWT, jwtVerify } from "jose";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error("JWT_SECRET missing/too short");
  return new TextEncoder().encode(s);
};

const expiresMs = () => Number(process.env.JWT_EXPIRES_MS ?? 86400000);

export type CustomerClaims = {
  sub: string;
  leadId: string;
  trackingToken: string;
};

export async function createCustomerToken(
  leadId: string,
  trackingToken: string
) {
  const exp = Math.floor((Date.now() + expiresMs()) / 1000);

  return await new SignJWT({
    typ: "customer",
    lead_id: leadId,
    tracking_token: trackingToken,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(leadId)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(secret());
}

export async function verifyCustomerToken(token: string): Promise<CustomerClaims> {
  const { payload } = await jwtVerify(token, secret());

  if (payload.typ !== "customer") {
    throw new Error("Invalid token type");
  }

  const leadId = payload.lead_id;
  const trackingToken = payload.tracking_token;
  const sub = payload.sub;

  if (typeof leadId !== "string") throw new Error("Invalid token: lead_id");
  if (typeof trackingToken !== "string")
    throw new Error("Invalid token: tracking_token");
  if (typeof sub !== "string") throw new Error("Invalid token: sub");

  return { sub, leadId, trackingToken };
}
