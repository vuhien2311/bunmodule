type RateLimitEntry = {
  count: number;
  expiresAt: number;
};

const VN_PHONE_REGEX = /^(0|84)(3|5|7|8|9)[0-9]{8}$/;

export class SpamProtectionService {
  private requestCounts = new Map<string, RateLimitEntry>();

  validateRateLimit(ip: string, limit: number, windowSeconds = 60) {
    const now = Date.now();
    const entry = this.requestCounts.get(ip);

    if (!entry || entry.expiresAt <= now) {
      this.requestCounts.set(ip, {
        count: 1,
        expiresAt: now + windowSeconds * 1000,
      });
      return;
    }

    if (entry.count >= limit) {
      throw new Error("Bạn thao tác quá nhanh! Vui lòng thử lại sau 1 phút.");
    }

    entry.count += 1;
    this.requestCounts.set(ip, entry);
  }

  validatePhoneNumber(phone: string) {
    if (!phone || !VN_PHONE_REGEX.test(phone)) {
      throw new Error("Số điện thoại không hợp lệ (Phải là số VN 10 số)");
    }
  }
}
