import { Elysia } from "elysia";
import type { LeadPayload } from "../dto/lead";
import { leadService } from "../services/leadService";
import { SpamProtectionService } from "../services/spamProtectionService";

const apiKey =
  process.env.PROFILE_API_KEY ?? process.env.APP_API_KEY ?? "";
const spamService = new SpamProtectionService();

const VN_LEAD_PHONE_REGEX = /^(0[3|5|7|8|9])[0-9]{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeString(value: unknown) {
  if (value == null) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function parseCharterCapital(value: unknown) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function parsePayload(body: any): LeadPayload {
  if (!body || typeof body !== "object" || !body.data) {
    throw new Error("Missing data");
  }

  const data = body.data as Record<string, unknown>;
  const tenNguoiGui = normalizeString(data.ten_nguoi_gui);
  if (!tenNguoiGui) {
    throw new Error("Tên người gửi không được để trống");
  }

  const sdt = normalizeString(data.sdt);
  if (!sdt) {
    throw new Error("Số điện thoại không được để trống");
  }
  if (!VN_LEAD_PHONE_REGEX.test(sdt)) {
    throw new Error("Số điện thoại không hợp lệ (định dạng VN)");
  }

  const email = normalizeString(data.email);
  if (email && !EMAIL_REGEX.test(email)) {
    throw new Error("Email không hợp lệ");
  }

  return {
    ten_nguoi_gui: tenNguoiGui,
    sdt,
    email,
    dia_chi_dn: normalizeString(data.dia_chi_dn),
    ten_dn_option_1: normalizeString(data.ten_dn_option_1),
    ten_dn_option_2: normalizeString(data.ten_dn_option_2),
    ten_dn_option_3: normalizeString(data.ten_dn_option_3),
    ten_dn_option_4: normalizeString(data.ten_dn_option_4),
    ten_dn_option_5: normalizeString(data.ten_dn_option_5),
    nganh_nghe: normalizeString(data.nganh_nghe),
    nhu_cau: normalizeString(data.nhu_cau),
    mb_ref_id: normalizeString(data.mb_ref_id),
    charter_capital: parseCharterCapital(data.charter_capital),
  };
}

function getClientIp(headers: Record<string, string | undefined>) {
  const forwarded = headers["x-forwarded-for"];
  if (forwarded) return forwarded.split(",")[0].trim();
  const proxy = headers["proxy-client-ip"];
  if (proxy) return proxy.trim();
  const real = headers["x-real-ip"];
  if (real) return real.trim();
  return "unknown";
}

export const webhookRoutes = new Elysia({ prefix: "/api/webhooks" }).post(
  "/google-form",
  async ({ headers, body, set }) => {
    try {
      const headerKey = headers["x-api-key"] ?? headers["X-Api-Key"];
      if (!apiKey || !headerKey || headerKey !== apiKey) {
        set.status = 401;
        return "Invalid API Key";
      }

      const ip = getClientIp(headers);
      spamService.validateRateLimit(ip, 3, 60);

      const payload = parsePayload(body);
      const lead = await leadService.processIncomingLead(payload);

      const isDuplicate = Boolean(lead.is_duplicate);
      set.status = isDuplicate ? 200 : 201;

      return {
        id: lead.id,
        status: lead.status,
      };
    } catch (err: any) {
      const message = err?.message ?? "Bad Request";
      set.status = message.includes("quá nhanh") ? 429 : 400;
      return message;
    }
  }
);
