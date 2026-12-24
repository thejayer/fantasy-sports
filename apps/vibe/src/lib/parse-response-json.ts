/**
 * Read a fetch Response as JSON without throwing on HTML/proxy bodies.
 * Non-OK responses fall back to `Request failed (status).` when there is
 * no `{ error: string }` field.
 */

export type ParsedResponse<T> = {
  data: T | null;
  error: string | null;
};

function statusError(status: number): string {
  return `Request failed (${status}).`;
}

export async function parseResponseJson<T>(
  res: Response,
): Promise<ParsedResponse<T>> {
  const fallback = statusError(res.status);
  let text = "";
  try {
    text = await res.text();
  } catch {
    return { data: null, error: fallback };
  }

  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      return { data: null, error: fallback };
    }
  } else {
    parsed = {};
  }

  const data =
    parsed && typeof parsed === "object" ? (parsed as T) : null;
  if (!res.ok) {
    const message =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : fallback;
    return { data, error: message };
  }
  return { data, error: null };
}
