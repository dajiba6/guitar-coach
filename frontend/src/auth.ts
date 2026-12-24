export type User = { id: number; username: string };
export type SongEntry = { id: string; title: string; source: string };

async function request(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<any> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    credentials: "include",
    ...init,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/api/login" && path !== "/api/me") {
    if (await me()) {
      if (retry && !init.method) return request(path, init, false);
      throw new Error("请求未完成，请重试");
    }
    window.dispatchEvent(new Event("session-expired"));
    throw new Error("登录已过期，请重新登录");
  }
  if (!response.ok)
    throw new Error(
      typeof data.error === "string" ? data.error : "账号服务暂时不可用",
    );
  return data;
}

export type PracticeStats = {
  today: string;
  days: Record<string, number>;
  longest: number;
  average: number;
};

export async function practiceStats(userId: number): Promise<PracticeStats> {
  const data = await request("/api/practice");
  if (data.userId !== userId) throw new Error("账号已切换，请刷新页面");
  return data;
}

export function recordPractice(userId: number, start: number, end: number) {
  return request("/api/practice", {
    method: "POST",
    body: JSON.stringify({ userId, start, end }),
    keepalive: true,
  });
}

export async function me(): Promise<User | null> {
  const data = await request("/api/me");
  return data.user ?? null;
}

export async function register(username: string, password: string) {
  const data = await request("/api/register", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  return data.user as User;
}

export async function login(username: string, password: string) {
  const data = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  return data.user as User;
}

export async function logout() {
  await request("/api/logout", { method: "POST" });
}

export async function listSongs(userId: number): Promise<{
  songs: SongEntry[];
  selected: string;
}> {
  const data = await request("/api/songs");
  if (data.userId !== userId) throw new Error("账号已切换，请刷新页面");
  return data;
}

export async function saveSong(entry: SongEntry) {
  const data = await request("/api/songs", {
    method: "POST",
    body: JSON.stringify(entry),
  });
  return data.song as SongEntry;
}

export async function deleteSong(id: string) {
  await request("/api/songs/" + encodeURIComponent(id), { method: "DELETE" });
}

export async function selectSong(id: string) {
  await request("/api/songs/selected", {
    method: "PUT",
    body: JSON.stringify({ id }),
  });
}

const localKey = "yixian.songs.v1";
export async function migrateLocalSongs(user: User) {
  const flag = "yixian.songs.migrated." + user.id;
  if (localStorage.getItem(flag)) return;
  try {
    const data = JSON.parse(localStorage.getItem(localKey) || "{}");
    const entries: SongEntry[] = Array.isArray(data.songs) ? data.songs : [];
    for (const entry of entries) {
      if (typeof entry?.source !== "string" || typeof entry.title !== "string")
        continue;
      await saveSong({
        id: typeof entry.id === "string" && entry.id ? entry.id : "",
        title: entry.title,
        source: entry.source,
      });
    }
    localStorage.setItem(flag, "1");
  } catch {
    // Keep the local copy until a later login can upload it.
  }
}

export type AgentAccess = { token: string };

export function agentAccess(
  userId: number,
  method: "PUT" | "POST",
): Promise<AgentAccess> {
  return request("/api/agent", {
    method,
    headers: { "X-Kama-Account": String(userId) },
  });
}

export type Ranking = {
  rank: number;
  name: string;
  seconds: number;
  me: boolean;
};
export async function leaderboard(userId: number): Promise<Ranking[]> {
  const data = await request("/api/leaderboard");
  if (data.userId !== userId) throw new Error("账号已切换，请刷新页面");
  return data.entries;
}
