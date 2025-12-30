import type { EventMap } from "./types";
type Handler<T> = (payload: T) => void | Promise<void>;
type HandlerMap<Events extends Record<string, any>> = {
  [K in keyof Events]?: Handler<Events[K]>[];
};
export class EventBus<Events extends Record<string, any>> {
  private handlers: HandlerMap<Events> = {};
  on<K extends keyof Events>(event: K, handler: Handler<Events[K]>) {
    const list = this.handlers[event] ?? [];
    list.push(handler);
    this.handlers[event] = list;
  }
  emit<K extends keyof Events>(event: K, payload: Events[K]) {
    const list = this.handlers[event] ?? [];
    for (const handler of list) {
      queueMicrotask(() => {
        try {
          void handler(payload);
        } catch (err) {
          console.error("Event handler failed", err);
        }
      });
    }
  }
}
export const eventBus = new EventBus<EventMap>();
