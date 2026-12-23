"use client";

import { useId, useState, type FormEvent } from "react";

import {
  ACCESS_REQUEST_CONFIRMATION,
  ACCESS_REQUEST_UNAVAILABLE,
  HONEYPOT_FIELD,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  validateAccessRequestFields,
  type FieldErrors,
} from "@/lib/access-request";

type Status =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string; fields?: FieldErrors };

export function RequestAccessForm() {
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const pending = status.kind === "pending";
  const fields = status.kind === "error" ? status.fields : undefined;
  const formError =
    status.kind === "error" && !status.fields ? status.message : undefined;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const local = validateAccessRequestFields({ name, email, note });
    if (!local.ok) {
      setStatus({
        kind: "error",
        message: "Check the highlighted fields.",
        fields: local.fields,
      });
      return;
    }

    setStatus({ kind: "pending" });
    try {
      const res = await fetch("/api/access-request", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: local.value.name,
          email: local.value.email,
          note: local.value.note,
          [HONEYPOT_FIELD]: honeypot,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        message?: string;
        fields?: FieldErrors;
      } | null;

      if (res.status === 202 && body?.message) {
        setStatus({ kind: "done", message: body.message });
        return;
      }
      if (res.status === 400 && body?.fields) {
        setStatus({
          kind: "error",
          message: "Check the highlighted fields.",
          fields: body.fields,
        });
        return;
      }
      if (res.status === 429) {
        setStatus({
          kind: "error",
          message: "Too many requests. Try again later.",
        });
        return;
      }
      setStatus({
        kind: "error",
        message: body?.message || ACCESS_REQUEST_UNAVAILABLE,
      });
    } catch {
      setStatus({ kind: "error", message: ACCESS_REQUEST_UNAVAILABLE });
    }
  }

  return (
    <div className="login-request">
      <button
        type="button"
        className="login-request-toggle"
        aria-expanded={open}
        aria-controls={formId}
        onClick={() => setOpen((value) => !value)}
      >
        Request access
      </button>
      {open ? (
        status.kind === "done" ? (
          <p className="login-request-ok" role="status">
            {status.message || ACCESS_REQUEST_CONFIRMATION}
          </p>
        ) : (
          <form
            id={formId}
            className="login-request-form"
            onSubmit={onSubmit}
            noValidate
          >
            <div className="login-request-field">
              <label htmlFor={`${formId}-name`}>Name</label>
              <input
                id={`${formId}-name`}
                name="name"
                type="text"
                autoComplete="name"
                required
                maxLength={MAX_NAME_LENGTH}
                value={name}
                disabled={pending}
                placeholder="Your name"
                aria-invalid={fields?.name ? true : undefined}
                aria-describedby={fields?.name ? `${formId}-name-err` : undefined}
                onChange={(event) => setName(event.target.value)}
              />
              {fields?.name ? (
                <p id={`${formId}-name-err`} className="login-request-error">
                  {fields.name}
                </p>
              ) : null}
            </div>
            <div className="login-request-field">
              <label htmlFor={`${formId}-email`}>Email</label>
              <input
                id={`${formId}-email`}
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                maxLength={MAX_EMAIL_LENGTH}
                value={email}
                disabled={pending}
                placeholder="you@example.com"
                aria-invalid={fields?.email ? true : undefined}
                aria-describedby={
                  fields?.email ? `${formId}-email-err` : undefined
                }
                onChange={(event) => setEmail(event.target.value)}
              />
              {fields?.email ? (
                <p id={`${formId}-email-err`} className="login-request-error">
                  {fields.email}
                </p>
              ) : null}
            </div>
            <div className="login-request-field">
              <label htmlFor={`${formId}-note`}>Note</label>
              <textarea
                id={`${formId}-note`}
                name="note"
                required
                maxLength={MAX_NOTE_LENGTH}
                rows={3}
                value={note}
                disabled={pending}
                placeholder="How you know the league"
                aria-invalid={fields?.note ? true : undefined}
                aria-describedby={fields?.note ? `${formId}-note-err` : undefined}
                onChange={(event) => setNote(event.target.value)}
              />
              {fields?.note ? (
                <p id={`${formId}-note-err`} className="login-request-error">
                  {fields.note}
                </p>
              ) : null}
            </div>
            <div className="login-request-hp" aria-hidden="true">
              <label htmlFor={`${formId}-website`}>Website</label>
              <input
                id={`${formId}-website`}
                name={HONEYPOT_FIELD}
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
              />
            </div>
            {formError ? (
              <p className="login-request-error" role="alert">
                {formError}
              </p>
            ) : null}
            <button
              className="login-button login-request-submit"
              type="submit"
              disabled={pending}
            >
              {pending ? "Sending…" : "Send request"}
            </button>
          </form>
        )
      ) : null}
    </div>
  );
}
