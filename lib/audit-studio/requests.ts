"use client";
// The FRA queue only needs HTTP requests. Keep the visit editor and its
// offline upload dependencies out of that page's browser bundle.
export const studioError = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Something went wrong. Retry without closing this page.";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api/audit-studio/${path}`, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response
    .json()
    .catch(() => ({ error: "The server could not be reached." }));
  if (!response.ok)
    throw new ApiError(data.error || "Request failed.", response.status);
  return data;
}
