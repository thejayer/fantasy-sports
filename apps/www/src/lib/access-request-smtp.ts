import nodemailer from "nodemailer";

import {
  ACCESS_REQUEST_SUBJECT,
  containsHeaderUnsafe,
  formatAccessRequestBody,
  stripHeaderUnsafe,
  type AccessRequestFields,
} from "@/lib/access-request";

export const SMTP_ENV_KEYS = [
  "SJ_ACCESS_REQUEST_TO",
  "SJ_SMTP_HOST",
  "SJ_SMTP_PORT",
  "SJ_SMTP_USER",
  "SJ_SMTP_PASS",
  "SJ_SMTP_FROM",
] as const;

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  to: string;
};

export const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
export const SMTP_GREETING_TIMEOUT_MS = 10_000;
export const SMTP_SOCKET_TIMEOUT_MS = 20_000;

export type SmtpTransportOptions = {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  auth: { user: string; pass: string };
};

export type AccessRequestMail = {
  from: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
};

export type MailTransport = {
  sendMail: (mail: AccessRequestMail) => Promise<unknown>;
};

export type SendAccessRequestMail = (
  fields: AccessRequestFields,
) => Promise<void>;

const EMAIL_HEADER_RE = /^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

function readRequired(env: NodeJS.Dict<string>, key: string): string | null {
  const value = env[key]?.trim() ?? "";
  if (!value || containsHeaderUnsafe(value)) return null;
  return value;
}

function parsePort(raw: string): number | null {
  if (!/^[0-9]+$/.test(raw)) return null;
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

function parseAddress(raw: string): string | null {
  if (!EMAIL_HEADER_RE.test(raw) || containsHeaderUnsafe(raw)) return null;
  return raw;
}

/**
 * Fail closed: missing/invalid config returns `{ ok: false }` with no mention
 * of which env var failed. Callers must not log the env object or secrets.
 */
export function readSmtpConfig(
  env: NodeJS.Dict<string> = process.env,
): { ok: true; config: SmtpConfig } | { ok: false } {
  const host = readRequired(env, "SJ_SMTP_HOST");
  const portRaw = readRequired(env, "SJ_SMTP_PORT");
  const user = readRequired(env, "SJ_SMTP_USER");
  const passRaw = env.SJ_SMTP_PASS;
  const pass =
    typeof passRaw === "string" &&
    passRaw.length > 0 &&
    !containsHeaderUnsafe(passRaw)
      ? passRaw
      : null;
  const fromRaw = readRequired(env, "SJ_SMTP_FROM");
  const toRaw = readRequired(env, "SJ_ACCESS_REQUEST_TO");
  if (!host || !portRaw || !user || !pass || !fromRaw || !toRaw) {
    return { ok: false };
  }
  const port = parsePort(portRaw);
  const from = parseAddress(fromRaw);
  const to = parseAddress(toRaw);
  if (port === null || !from || !to) return { ok: false };
  return { ok: true, config: { host, port, user, pass, from, to } };
}

/** Port 465 = implicit TLS. 587 (and any other valid port) = STARTTLS. */
export function smtpTransportOptions(config: SmtpConfig): SmtpTransportOptions {
  const implicitTls = config.port === 465;
  return {
    host: config.host,
    port: config.port,
    secure: implicitTls,
    requireTLS: !implicitTls,
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    auth: { user: config.user, pass: config.pass },
  };
}

export function buildAccessRequestMail(
  config: SmtpConfig,
  fields: AccessRequestFields,
): AccessRequestMail {
  const replyTo = stripHeaderUnsafe(fields.email);
  return {
    from: config.from,
    to: config.to,
    replyTo,
    subject: ACCESS_REQUEST_SUBJECT,
    text: formatAccessRequestBody(fields),
  };
}

export function createSmtpTransport(config: SmtpConfig): MailTransport {
  return nodemailer.createTransport(smtpTransportOptions(config));
}

export function createSendAccessRequestMail(
  config: SmtpConfig,
  transport: MailTransport = createSmtpTransport(config),
): SendAccessRequestMail {
  return async (fields) => {
    await transport.sendMail(buildAccessRequestMail(config, fields));
  };
}
