import { describe, expect, it, vi } from "vitest";

import { ACCESS_REQUEST_SUBJECT } from "./access-request";
import {
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_ENV_KEYS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
  buildAccessRequestMail,
  createSendAccessRequestMail,
  readSmtpConfig,
  smtpTransportOptions,
} from "./access-request-smtp";

const VALID_ENV = {
  SJ_ACCESS_REQUEST_TO: "ops@example.com",
  SJ_SMTP_HOST: "smtp.agentmail.to",
  SJ_SMTP_PORT: "465",
  SJ_SMTP_USER: "smtp-user",
  SJ_SMTP_PASS: "smtp-pass",
  SJ_SMTP_FROM: "alerts@example.com",
};

describe("readSmtpConfig", () => {
  it("accepts a complete env set", () => {
    expect(readSmtpConfig(VALID_ENV)).toEqual({
      ok: true,
      config: {
        host: "smtp.agentmail.to",
        port: 465,
        user: "smtp-user",
        pass: "smtp-pass",
        from: "alerts@example.com",
        to: "ops@example.com",
      },
    });
  });

  it.each([...SMTP_ENV_KEYS])(
    "fail-closes when %s is missing without naming it in the result",
    (key) => {
      const env = { ...VALID_ENV };
      delete env[key as keyof typeof env];
      const result = readSmtpConfig(env);
      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toMatch(/SJ_/);
      expect(JSON.stringify(result)).not.toMatch(/smtp-pass/);
    },
  );

  it("rejects a non-numeric or out-of-range port", () => {
    expect(readSmtpConfig({ ...VALID_ENV, SJ_SMTP_PORT: "0" }).ok).toBe(false);
    expect(readSmtpConfig({ ...VALID_ENV, SJ_SMTP_PORT: "70000" }).ok).toBe(
      false,
    );
    expect(readSmtpConfig({ ...VALID_ENV, SJ_SMTP_PORT: "abc" }).ok).toBe(false);
  });
});

describe("smtpTransportOptions", () => {
  it("uses implicit TLS on 465 and STARTTLS on 587", () => {
    const implicit = smtpTransportOptions({
      host: "smtp.agentmail.to",
      port: 465,
      user: "u",
      pass: "p",
      from: "alerts@example.com",
      to: "ops@example.com",
    });
    expect(implicit.secure).toBe(true);
    expect(implicit.requireTLS).toBe(false);
    expect(implicit.connectionTimeout).toBe(SMTP_CONNECTION_TIMEOUT_MS);
    expect(implicit.greetingTimeout).toBe(SMTP_GREETING_TIMEOUT_MS);
    expect(implicit.socketTimeout).toBe(SMTP_SOCKET_TIMEOUT_MS);

    const starttls = smtpTransportOptions({
      host: "smtp.agentmail.to",
      port: 587,
      user: "u",
      pass: "p",
      from: "alerts@example.com",
      to: "ops@example.com",
    });
    expect(starttls.secure).toBe(false);
    expect(starttls.requireTLS).toBe(true);
  });
});

describe("buildAccessRequestMail / send", () => {
  const config = {
    host: "smtp.agentmail.to",
    port: 465,
    user: "u",
    pass: "p",
    from: "alerts@example.com",
    to: "ops@example.com",
  };
  const fields = {
    name: "Ada",
    email: "ada@sj.com",
    note: "I know the league from the group chat.",
  };

  it("never puts user input in From and keeps a plain-text body", () => {
    const mail = buildAccessRequestMail(config, fields);
    expect(mail.from).toBe("alerts@example.com");
    expect(mail.from).not.toContain("ada@sj.com");
    expect(mail.to).toBe("ops@example.com");
    expect(mail.replyTo).toBe("ada@sj.com");
    expect(mail.subject).toBe(ACCESS_REQUEST_SUBJECT);
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.text).toContain("Ada");
    expect(mail.text).toContain("ada@sj.com");
    expect(mail.text).toContain("group chat");
    expect(mail.text).not.toMatch(/<html/i);
  });

  it("sends through the injected transport", async () => {
    const sendMail = vi.fn(async () => ({ messageId: "test" }));
    const send = createSendAccessRequestMail(config, { sendMail });
    await send(fields);
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "alerts@example.com",
        to: "ops@example.com",
        replyTo: "ada@sj.com",
        subject: ACCESS_REQUEST_SUBJECT,
      }),
    );
  });
});
