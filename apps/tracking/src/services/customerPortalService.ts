import { prisma } from "@packages/database";

async function ensureTrackingToken(leadId: string) {
  const lead = await prisma.leads.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error("Lead not found");

  if (lead.tracking_token) return lead;

  return prisma.leads.update({
    where: { id: leadId },
    data: { tracking_token: crypto.randomUUID(), updated_at: new Date() },
  });
}

function generateAccessCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes)
    .map((b) => alphabet[b % alphabet.length])
    .join("");
}

async function ensureAccessCode(leadId: string) {
  const lead = await prisma.leads.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error("Lead not found");

  if (lead.access_code) return { lead, plain: null };

  const plain = generateAccessCode();
  const hash = await Bun.password.hash(plain);

  const updated = await prisma.leads.update({
    where: { id: leadId },
    data: { access_code: hash, updated_at: new Date() },
  });

  return { lead: updated, plain };
}

async function resetAccessCode(leadId: string) {
  const lead = await prisma.leads.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error("Lead not found");

  const plain = generateAccessCode();
  const hash = await Bun.password.hash(plain);

  const updated = await prisma.leads.update({
    where: { id: leadId },
    data: { access_code: hash, updated_at: new Date() },
  });

  return { lead: updated, plain };
}

function buildLink(baseUrl: string, token: string) {
  const trimmed = baseUrl.endsWith("/")
    ? baseUrl.slice(0, baseUrl.length - 1)
    : baseUrl;
  if (trimmed.endsWith("/track")) return `${trimmed}/${token}`;
  return `${trimmed}/track/${token}`;
}

export const customerPortalService = {
  async ensurePortal(leadId: string) {
    const leadWithToken = await ensureTrackingToken(leadId);
    const { lead, plain } = await ensureAccessCode(leadId);

    return {
      leadId: lead.id,
      trackingToken: lead.tracking_token,
      accessCode: plain,
      lead,
      leadWithToken,
    };
  },

  async resetPortalPasscode(leadId: string) {
    const leadWithToken = await ensureTrackingToken(leadId);
    const { lead, plain } = await resetAccessCode(leadId);

    return {
      leadId: lead.id,
      trackingToken: lead.tracking_token,
      accessCode: plain,
      lead,
      leadWithToken,
    };
  },

  async getPortalLink(leadId: string) {
    const lead = await ensureTrackingToken(leadId);
    return { leadId: lead.id, trackingToken: lead.tracking_token };
  },

  buildLink,
};
