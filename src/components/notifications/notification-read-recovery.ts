import type { NotificationItem } from "@/server/notifications/read-model";
type Consumer = "bell" | "center";
type ReadToken = { consumer: Consumer; sequence: number; commit: number; acknowledgement: number; acknowledgements: number };
/** Ordering only: foreign attempts do not replace another consumer's usable read. */
export function createNotificationReadRecovery() {
  let commit = 0, acknowledgement = 0, acknowledgements = 0;
  const sequences: Record<Consumer, number> = { bell: 0, center: 0 };
  const listeners = new Set<(items: NotificationItem[]) => void>();
  const current = (token: ReadToken) => token.sequence === sequences[token.consumer]
    && token.commit === commit && token.acknowledgement === acknowledgement;
  return {
    beginRead: (consumer: Consumer = "center"): ReadToken => ({ consumer, sequence: ++sequences[consumer], commit, acknowledgement, acknowledgements }),
    isCurrent: current,
    beginAcknowledgement() {
      acknowledgement++; acknowledgements++;
      let finished = false;
      return () => { if (!finished) { finished = true; acknowledgements--; } };
    },
    subscribe(listener: (items: NotificationItem[]) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    recover(token: ReadToken, items: NotificationItem[]) {
      if (!current(token) || token.acknowledgements || acknowledgements) return false;
      commit++;
      for (const listener of listeners) listener(items);
      return true;
    },
  };
}
export const notificationReadRecovery = createNotificationReadRecovery();
