import { Elysia } from "elysia";
import { webhookRoutes } from "./routes/webhook";
import { registerNotificationHandlers } from "./notification/notificationEventHandler";

type CustomerProfileAppOptions = {
  healthPath?: string;
};

export function createCustomerProfileApp(
  options: CustomerProfileAppOptions = {}
) {
  registerNotificationHandlers();

  const healthPath = options.healthPath ?? "/health";

  return new Elysia()
    .get(healthPath, () => ({ ok: true, app: "customer-profile" }))
    .use(webhookRoutes)
    .onError(({ code, error, set }) => {
      const status =
        (error as any)?.status ?? (code === "VALIDATION" ? 400 : 500);

      set.status = status;
      return { error: (error as any)?.message ?? "Internal Server Error" };
    });
}
