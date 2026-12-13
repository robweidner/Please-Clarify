export const REPLY_RETURN_PARAM = "reply-return";
const STORAGE_KEY = "please-clarify:reply-return";
const MAX_AGE = 10 * 60 * 1000;

export const isReplyId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export function replyIdFromHash(hash: string): string | null {
  const id = hash.startsWith("#answered/") ? hash.slice("#answered/".length) : "";
  return isReplyId(id) ? id.toLowerCase() : null;
}

type ReturnStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function rememberReplyReturn(storage: ReturnStorage, id: string | null, now = Date.now()) {
  storage.removeItem(STORAGE_KEY);
  if (id && isReplyId(id)) storage.setItem(STORAGE_KEY, JSON.stringify({ id, createdAt: now }));
}

export function takeReplyReturn(storage: ReturnStorage, now = Date.now()): string | null {
  const raw = storage.getItem(STORAGE_KEY);
  storage.removeItem(STORAGE_KEY);
  try {
    const intent = raw ? JSON.parse(raw) : null;
    if (typeof intent?.id !== "string" || !isReplyId(intent.id) || !Number.isFinite(intent.createdAt)) return null;
    const age = now - intent.createdAt;
    return age >= 0 && age <= MAX_AGE ? intent.id.toLowerCase() : null;
  } catch {
    return null;
  }
}
