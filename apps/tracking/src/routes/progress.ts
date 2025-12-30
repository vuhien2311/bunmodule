import { Elysia } from "elysia";
import { progressService } from "../services/progressService";

// tương đương @RequestMapping("/api/leads") :contentReference[oaicite:3]{index=3}
export const progressRoutes = new Elysia({ name: "progressRoutes" }).group(
  "/api/leads",
  (app) =>
    app
      // Giai đoạn 1 — Khởi tạo STEP_CONSULT cho lead mới :contentReference[oaicite:4]{index=4}
      .post("/:leadId/init-progress", async ({ params }) => {
        return await progressService.onLeadCreated(params.leadId);
      })

      // Giai đoạn 2 — Xác nhận package hoặc chỉ tạo Addon :contentReference[oaicite:5]{index=5}
      .post("/:leadId/confirm-package", async ({ params, body }) => {
        const b = (body ?? {}) as any;

        const packageCode =
          b.package_code != null ? String(b.package_code) : null;

        const addons: string[] | null = Array.isArray(b.addons)
          ? b.addons.map((x: any) => String(x))
          : null;

        const isPaid =
          b.is_paid != null
            ? Boolean(b.is_paid === true || b.is_paid === "true")
            : false;

        // CASE A: addon only (không có gói) :contentReference[oaicite:6]{index=6}
        if (!packageCode || !packageCode.trim()) {
          return await progressService.confirmPackage(
            params.leadId,
            null,
            addons,
            false
          );
        }

        // CASE B: gói 1 / gói 2 :contentReference[oaicite:7]{index=7}
        return await progressService.confirmPackage(
          params.leadId,
          packageCode,
          addons,
          isPaid
        );
      })

      // Giai đoạn 2 — Update milestone: START / COMPLETE / FAIL :contentReference[oaicite:8]{index=8}
      .post("/:leadId/progress/:milestoneCode", async ({ params, body }) => {
        const b = (body ?? {}) as any;

        return await progressService.updateProgress(
          params.leadId,
          params.milestoneCode,
          String(b.action ?? ""),
          b.proof_doc_id != null ? String(b.proof_doc_id) : null,
          b.proof_file_link != null ? String(b.proof_file_link) : null,
          b.note != null ? String(b.note) : null
        );
      })

      // Giai đoạn 3 — API lấy toàn bộ step đã tạo của lead :contentReference[oaicite:9]{index=9}
      .get("/:leadId/progress", async ({ params }) => {
        return await progressService.getLeadMilestones(params.leadId);
      })

      /**
       * Cập nhật thông tin hồ sơ (trừ số điện thoại). :contentReference[oaicite:10]{index=10}
       */
      .patch("/:leadId", async ({ params, body }) => {
        return await progressService.updateLeadInfo(params.leadId, body as any);
      })
);
