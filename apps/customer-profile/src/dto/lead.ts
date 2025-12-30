export type LeadPayload = {
  ten_nguoi_gui: string;
  sdt: string;
  email?: string | null;
  dia_chi_dn?: string | null;
  ten_dn_option_1?: string | null;
  ten_dn_option_2?: string | null;
  ten_dn_option_3?: string | null;
  ten_dn_option_4?: string | null;
  ten_dn_option_5?: string | null;
  nganh_nghe?: string | null;
  nhu_cau?: string | null;
  mb_ref_id?: string | null;
  charter_capital?: number | null;
};
export type WebhookRequest = {
  data: LeadPayload;
};
export type LeadResponse = {
  id: string;
  status: string;
};
