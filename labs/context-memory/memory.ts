export interface Scope { tenantId: string; customerId: string }
export type ReplyChannel = 'email' | 'chat';

export function sameScope(left: Scope, right: Scope): boolean {
  return left.tenantId === right.tenantId && left.customerId === right.customerId;
}

type MemoryChange = { source: 'user' | 'summary' | 'tool'; revision: number } &
  ({ value: ReplyChannel; expiresAt: number } | { value: null });
type StoredPreference = { revision: number; value: ReplyChannel; expiresAt: number } |
  { revision: number; value: null };
export interface MemorySnapshot { scope: Scope; entry: StoredPreference }

/** Хранит подтверждённый канал ответа. Оба идентификатора задаёт приложение. */
export class PreferenceMemory {
  private readonly entries = new Map<string, StoredPreference>();

  apply(scope: Scope, change: MemoryChange, now: number): boolean {
    return change.source === 'user' && this.accept(scope, change, now);
  }

  snapshot(scope: Scope, now: number): MemorySnapshot | undefined {
    if (!Number.isFinite(now)) return undefined;
    this.read(scope, now);
    const entry = this.entries.get(JSON.stringify([scope.tenantId, scope.customerId]));
    if (entry) return { scope: { tenantId: scope.tenantId, customerId: scope.customerId }, entry: { ...entry } };
  }

  restoreTrusted(scope: Scope, snapshot: MemorySnapshot, now: number): boolean {
    return sameScope(scope, snapshot.scope) && this.accept(scope, snapshot.entry, now);
  }

  private accept(scope: Scope, change: StoredPreference, now: number): boolean {
    if (!Number.isFinite(now) || !Number.isSafeInteger(change.revision) || change.revision < 1) return false;
    const key = JSON.stringify([scope.tenantId, scope.customerId]);
    if ((this.entries.get(key)?.revision ?? 0) >= change.revision) return false;
    if (change.value !== null &&
      ((change.value !== 'email' && change.value !== 'chat') || !Number.isFinite(change.expiresAt))) return false;
    if (change.value === null || change.expiresAt <= now) {
      // Версия удаления нужна для отклонения старой доставки, самого значения здесь больше нет.
      this.entries.set(key, { revision: change.revision, value: null });
      return true;
    }
    this.entries.set(key, { revision: change.revision, value: change.value, expiresAt: change.expiresAt });
    return true;
  }

  read(scope: Scope, now: number): ReplyChannel | undefined {
    if (!Number.isFinite(now)) return undefined;
    const key = JSON.stringify([scope.tenantId, scope.customerId]);
    const entry = this.entries.get(key);
    if (!entry || entry.value === null) return undefined;
    if (entry.expiresAt <= now) {
      this.entries.set(key, { revision: entry.revision, value: null });
      return undefined;
    }
    return entry.value;
  }
}
