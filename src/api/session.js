import { useSyncExternalStore } from "react";
import { teamSharingEnabled } from "./teamDiagrams";

let email = teamSharingEnabled ? undefined : null;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const currentEmail = () => email;
export const useSession = () => useSyncExternalStore(subscribe, currentEmail);

function update(value) {
  email = value;
  listeners.forEach((listener) => listener());
}

async function request(method, body) {
  const response = await fetch("/api/session", {
    method,
    cache: "no-store",
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok)
    throw Object.assign(new Error(), { status: response.status });
  return response.json();
}

export async function refreshSession() {
  if (!teamSharingEnabled) return;
  const previous = email;
  try {
    const result = await request("GET");
    if (email === previous) update(result.email || null);
  } catch {
    if (email === undefined) update(null);
  }
}
export async function signIn(email, password) {
  const result = await request("POST", { email, password });
  update(result.email);
}
export async function signOut() {
  await request("DELETE");
  update(null);
}
