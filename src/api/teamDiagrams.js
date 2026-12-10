const base = "/api/team-diagrams";

export const teamSharingEnabled =
  import.meta.env.VITE_TEAM_SHARING ||
  window.__DRAWDB_CONFIG__?.teamSharing === "true";

export function teamUrl(id, token) {
  return new URL(
    `/editor/team/${id}${token ? "#" + token : ""}`,
    window.location.origin,
  ).href;
}

export async function teamRequest({
  id,
  token,
  method = "GET",
  body,
  action,
  signal,
}) {
  const url = id ? `${base}/${id}${action ? "/" + action : ""}` : base;
  const response = await fetch(url, {
    method,
    signal,
    cache: "no-store",
    redirect: "error",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (response.status === 401)
    window.dispatchEvent(new Event("drawdb-session-expired"));
  if (!response.ok)
    throw Object.assign(new Error("Team request failed"), {
      status: response.status,
    });
  return response.json();
}
