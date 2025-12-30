import { prisma } from "@packages/database";
import type { LeadPayload } from "../dto/lead";
import { eventBus } from "../events/eventBus";
function toBigInt(value: unknown) {
  if (value == null || value === "") return null;
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return BigInt(Math.trunc(value));
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return null;
    return BigInt(Math.trunc(parsed));
  }
  return null;
}
function isBlank(value: string | null | undefined) {
  return value == null || value.trim() === "";
}
export const leadService = {
  async processIncomingLead(payload: LeadPayload) {
    const rawPhone = payload.sdt;
    const normalizedPhone = this.normalizePhoneNumber(rawPhone);
    const existing = await prisma.leads.findUnique({
      where: { phone: normalizedPhone },
    });
    if (existing) {
      const saved = await prisma.leads.update({
        where: { id: existing.id },
        data: {
          is_duplicate: true,
          updated_at: new Date(),
        },
      });
      eventBus.emit("leadDuplicate", {
        leadId: saved.id,
        phone: saved.phone,
        name: saved.full_name,
      });
      return saved;
    }
    const nameOptions = [
      payload.ten_dn_option_1,
      payload.ten_dn_option_2,
      payload.ten_dn_option_3,
      payload.ten_dn_option_4,
      payload.ten_dn_option_5,
    ].filter((value) => !isBlank(value));
    const saved = await prisma.leads.create({
      data: {
        id: crypto.randomUUID(),
        mb_ref_id: payload.mb_ref_id ?? null,
        full_name: payload.ten_nguoi_gui,
        phone: normalizedPhone,
        email: payload.email ?? null,
        business_name_options: nameOptions,
        business_address: payload.dia_chi_dn ?? null,
        charter_capital: toBigInt(payload.charter_capital),
        industry_needs: payload.nhu_cau ?? null,
        is_duplicate: false,
        status: "NEW",
        assigned_to_org: "ULTRA",
        created_at: new Date(),
        updated_at: new Date(),
      },
    });
    eventBus.emit("leadCreated", {
      leadId: saved.id,
      phone: saved.phone,
      name: saved.full_name,
      email: saved.email,
    });
    return saved;
  },
  normalizePhoneNumber(phone: string | null) {
    if (phone == null) return "";
    let cleaned = phone.trim();
    cleaned = cleaned.replace(/[^\d+]/g, "");
    if (cleaned.startsWith("+84")) {
      cleaned = "0" + cleaned.substring(3);
    } else if (cleaned.startsWith("84") && !cleaned.startsWith("840")) {
      cleaned = "0" + cleaned.substring(2);
    }
    cleaned = cleaned.replace(/\+/g, "");
    return cleaned;
  },
};
