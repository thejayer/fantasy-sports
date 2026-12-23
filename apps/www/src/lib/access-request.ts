/**
 * Login-card access request: shared copy, field limits, and JSON parsing.
 * Client-safe — no SMTP, no env reads, no allowlist lookup.
 */

export const ACCESS_REQUEST_CONFIRMATION =
  "Request received. We'll follow up if a seat is available.";

export const ACCESS_REQUEST_UNAVAILABLE =
  "Unable to send right now. Try again later.";

export const ACCESS_REQUEST_SUBJECT = "Access request";

export const MAX_NAME_LENGTH = 80;
export const MAX_EMAIL_LENGTH = 254;
export const MAX_NOTE_LENGTH = 500;
export const MAX_HONEYPOT_LENGTH = 200;
export const MAX_BODY_BYTES = 8 * 1024;

/** Hidden field name. Bots that fill it get the same generic confirmation. */
export const HONEYPOT_FIELD = "website";

const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export type AccessRequestFields = {
  name: string;
  email: string;
  note: string;
};

export type FieldErrors = Partial<Record<"name" | "email" | "note", string>>;

export function containsHeaderUnsafe(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

export function stripHeaderUnsafe(value: string): string {
  return value.replace(/[\r\n\0]+/g, " ").trim();
}

export function normalizeAccessEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isHoneypotFilled(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateAccessRequestFields(
  input: unknown,
):
  | { ok: true; value: AccessRequestFields }
  | { ok: false; fields: FieldErrors } {
  const record =
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const fields: FieldErrors = {};

  const nameRaw = typeof record.name === "string" ? record.name.trim() : "";
  if (!nameRaw) {
    fields.name = "Enter your name.";
  } else if (nameRaw.length > MAX_NAME_LENGTH) {
    fields.name = `Name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  } else if (containsHeaderUnsafe(nameRaw)) {
    fields.name = "Enter a valid name.";
  }

  const emailRaw =
    typeof record.email === "string" ? normalizeAccessEmail(record.email) : "";
  if (!emailRaw) {
    fields.email = "Enter a valid email.";
  } else if (emailRaw.length > MAX_EMAIL_LENGTH || containsHeaderUnsafe(emailRaw)) {
    fields.email = "Enter a valid email.";
  } else if (!EMAIL_RE.test(emailRaw)) {
    fields.email = "Enter a valid email.";
  }

  const noteRaw = typeof record.note === "string" ? record.note.trim() : "";
  if (!noteRaw) {
    fields.note = "Tell us how you know the league.";
  } else if (noteRaw.length > MAX_NOTE_LENGTH) {
    fields.note = `Keep this to ${MAX_NOTE_LENGTH} characters or fewer.`;
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return {
    ok: true,
    value: {
      name: nameRaw,
      email: emailRaw,
      note: noteRaw.replace(/\r\n/g, "\n").replace(/\r/g, "\n"),
    },
  };
}

export function formatAccessRequestBody(fields: AccessRequestFields): string {
  return [
    "A visitor asked for Strictly Jayers access.",
    "",
    `Name: ${stripHeaderUnsafe(fields.name)}`,
    `Email: ${stripHeaderUnsafe(fields.email)}`,
    "",
    "How they know the league:",
    fields.note.replace(/\r/g, ""),
  ].join("\n");
}

export function contentTypeIsJson(contentType: string | null): boolean {
  if (!contentType) return false;
  const type = contentType.split(";")[0]?.trim().toLowerCase();
  return type === "application/json";
}

export type ParsedAccessRequestBody =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: 400 | 413 | 415 };

/** True when Content-Length is a number larger than the byte cap. */
export function declaredContentLengthOverCap(headers: Headers): boolean {
  const raw = headers.get("content-length")?.trim() ?? "";
  if (!/^[0-9]+$/.test(raw)) return false;
  return Number(raw) > MAX_BODY_BYTES;
}

async function readBodyCapped(
  request: Request,
): Promise<{ ok: true; raw: string } | { ok: false; status: 400 | 413 }> {
  if (declaredContentLengthOverCap(request.headers)) {
    return { ok: false, status: 413 };
  }
  const body = request.body;
  if (!body) {
    try {
      const fallback = await request.text();
      const bytes = new TextEncoder().encode(fallback);
      if (bytes.byteLength > MAX_BODY_BYTES) {
        return { ok: false, status: 413 };
      }
      return { ok: true, raw: fallback };
    } catch {
      return { ok: false, status: 400 };
    }
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (total + value.byteLength > MAX_BODY_BYTES) {
        try {
          await reader.cancel();
        } catch {
          /* already closed */
        }
        return { ok: false, status: 413 };
      }
      total += value.byteLength;
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, raw: new TextDecoder().decode(buf) };
}

export async function parseAccessRequestJson(
  request: Request,
): Promise<ParsedAccessRequestBody> {
  if (!contentTypeIsJson(request.headers.get("content-type"))) {
    return { ok: false, status: 415 };
  }
  const read = await readBodyCapped(request);
  if (!read.ok) return read;
  const raw = read.raw;
  if (!raw.trim()) {
    return { ok: false, status: 400 };
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, status: 400 };
    }
    return { ok: true, value: value as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400 };
  }
}
