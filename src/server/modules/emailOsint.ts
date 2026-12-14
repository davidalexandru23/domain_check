import crypto from "node:crypto";
import type { EmailOsintProfile, HandlePlatformMatch } from "../../shared/types.js";
import { unique } from "../utils.js";

const ROLE_PREFIXES = new Set([
  "office", "contact", "info", "admin", "administrator", "support", "help", "sales",
  "vanzari", "comenzi", "comercial", "hr", "jobs", "cariere", "billing", "facturare",
  "accounting", "contabilitate", "legal", "gdpr", "dpo", "privacy", "security",
  "abuse", "postmaster", "hostmaster", "webmaster", "noreply", "no-reply", "hello",
  "marketing", "press", "media", "team", "secretariat", "receptie", "it"
]);

const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.ro", "outlook.com", "hotmail.com",
  "live.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com",
  "zoho.com", "gmx.com", "mail.com", "yandex.com", "yandex.ru", "fastmail.com"
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com",
  "temp-mail.org", "yopmail.com", "sharklasers.com", "throwawaymail.com",
  "getnada.com", "trashmail.com", "dispostable.com", "maildrop.cc", "mohmal.com"
]);

const safeFetch = async (url: string, timeoutMs: number, headers: Record<string, string> = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; DomainASM-OSINT/1.0)",
        ...headers
      }
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
};

export const classifyEmailAddress = (email: string): NonNullable<EmailOsintProfile["classification"]> => {
  const [localRaw = "", domainRaw = ""] = email.toLowerCase().trim().split("@");
  const local = localRaw.split("+")[0];
  const isRoleBased = ROLE_PREFIXES.has(local);
  const isFreeWebmail = FREE_WEBMAIL_DOMAINS.has(domainRaw);
  const isDisposable = DISPOSABLE_DOMAINS.has(domainRaw);

  let category: NonNullable<EmailOsintProfile["classification"]>["category"] = "Personală / Corporate";
  if (isDisposable) category = "Email temporar (Disposable)";
  else if (isRoleBased) category = "Adresă de rol (Role-based)";
  else if (isFreeWebmail) category = "Webmail gratuit";

  return { isRoleBased, isFreeWebmail, isDisposable, category };
};

const fetchGravatar = async (email: string, timeoutMs: number): Promise<EmailOsintProfile["gravatar"]> => {
  const hash = crypto.createHash("md5").update(email.trim().toLowerCase()).digest("hex");
  try {
    const res = await safeFetch(`https://en.gravatar.com/${hash}.json`, Math.min(timeoutMs, 4000));
    if (!res.ok) return { found: false };
    const data = (await res.json()) as any;
    const entry = data?.entry?.[0];
    if (!entry) return { found: false };
    return {
      found: true,
      displayName: entry.displayName || entry.preferredUsername,
      avatarUrl: entry.thumbnailUrl || `https://www.gravatar.com/avatar/${hash}?s=128`,
      location: entry.currentLocation,
      about: entry.aboutMe,
      profileUrl: entry.profileUrl,
      accounts: Array.isArray(entry.accounts)
        ? entry.accounts.map((a: any) => ({ name: a.shortname || a.domain || "Cont", url: a.url })).filter((a: any) => a.url)
        : []
    };
  } catch {
    return { found: false };
  }
};

const fetchPgpKeys = async (email: string, timeoutMs: number): Promise<EmailOsintProfile["pgpKeys"]> => {
  try {
    const res = await safeFetch(
      `https://keyserver.ubuntu.com/pks/lookup?op=index&options=mr&search=${encodeURIComponent(email)}`,
      Math.min(timeoutMs, 4500)
    );
    if (!res.ok) return [];
    const text = await res.text();
    const keys: EmailOsintProfile["pgpKeys"] = [];
    let current: EmailOsintProfile["pgpKeys"][number] | null = null;

    for (const line of text.split("\n")) {
      const parts = line.split(":");
      if (parts[0] === "pub" && parts[1]) {
        if (current) keys.push(current);
        const ts = Number.parseInt(parts[4] || "", 10);
        current = {
          keyId: parts[1].slice(-16),
          createdAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000).toISOString().split("T")[0] : undefined,
          uids: [],
          relatedEmails: []
        };
      } else if (parts[0] === "uid" && current && parts[1]) {
        const uid = decodeURIComponent(parts[1]);
        current.uids.push(uid);
        const emailMatches = uid.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
        if (emailMatches) {
          for (const em of emailMatches) {
            if (!current.relatedEmails.includes(em.toLowerCase())) {
              current.relatedEmails.push(em.toLowerCase());
            }
          }
        }
      }
    }
    if (current) keys.push(current);
    return keys.slice(0, 8);
  } catch {
    return [];
  }
};

const fetchXposedOrNot = async (email: string, timeoutMs: number): Promise<EmailOsintProfile["breaches"]> => {
  try {
    const res = await safeFetch(
      `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email.toLowerCase())}`,
      Math.min(timeoutMs, 4500)
    );
    if (res.status === 404) {
      return { checked: true, count: 0, names: [], source: "XposedOrNot" };
    }
    if (!res.ok) return { checked: false, count: 0, names: [], source: "XposedOrNot" };
    const data = (await res.json()) as any;
    const raw = data?.breaches?.[0];
    const names = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
    return {
      checked: true,
      count: names.length,
      names: unique(names).slice(0, 30),
      source: "XposedOrNot"
    };
  } catch {
    return { checked: false, count: 0, names: [], source: "XposedOrNot" };
  }
};

export const discoverHandleProfiles = async (handle: string, timeoutMs: number): Promise<HandlePlatformMatch[]> => {
  const clean = handle.trim().replace(/^@+/, "");
  if (!clean || clean.length < 2 || clean.length > 40 || !/^[a-zA-Z0-9._-]+$/.test(clean)) return [];
  const t = Math.min(timeoutMs, 4000);
  const enc = encodeURIComponent(clean);

  const checks: Array<Promise<HandlePlatformMatch | null>> = [
    // 1. GitHub API
    safeFetch(`https://api.github.com/users/${enc}`, t, { accept: "application/vnd.github+json" })
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        if (!j?.login) return null;
        return {
          platform: "GitHub",
          url: j.html_url || `https://github.com/${j.login}`,
          username: j.login,
          displayName: j.name || undefined,
          bio: j.bio || undefined,
          avatarUrl: j.avatar_url || undefined,
          extra: [j.company, j.location, j.public_repos != null ? `${j.public_repos} repo-uri` : undefined].filter(Boolean).join(" • ")
        };
      })
      .catch(() => null),

    // 2. GitLab API
    safeFetch(`https://gitlab.com/api/v4/users?username=${enc}`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const arr = (await r.json()) as any[];
        const u = Array.isArray(arr) ? arr[0] : undefined;
        if (!u?.username) return null;
        return {
          platform: "GitLab",
          url: u.web_url || `https://gitlab.com/${u.username}`,
          username: u.username,
          displayName: u.name || undefined,
          avatarUrl: u.avatar_url || undefined
        };
      })
      .catch(() => null),

    // 3. HackerNews Firebase API
    safeFetch(`https://hacker-news.firebaseio.com/v0/user/${enc}.json`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        if (!j?.id) return null;
        return {
          platform: "Hacker News",
          url: `https://news.ycombinator.com/user?id=${j.id}`,
          username: j.id,
          extra: j.karma != null ? `Karma: ${j.karma}` : undefined
        };
      })
      .catch(() => null),

    // 4. Dev.to API
    safeFetch(`https://dev.to/api/users/by_username?url=${enc}`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        if (!j?.username) return null;
        return {
          platform: "Dev.to",
          url: `https://dev.to/${j.username}`,
          username: j.username,
          displayName: j.name || undefined,
          bio: j.summary || undefined,
          avatarUrl: j.profile_image || undefined,
          extra: j.location || undefined
        };
      })
      .catch(() => null),

    // 5. Reddit JSON
    safeFetch(`https://www.reddit.com/user/${enc}/about.json`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        const d = j?.data;
        if (!d?.name || d.is_suspended) return null;
        return {
          platform: "Reddit",
          url: `https://www.reddit.com/user/${d.name}`,
          username: d.name,
          extra: d.total_karma != null ? `Karma: ${d.total_karma}` : undefined
        };
      })
      .catch(() => null),

    // 6. Keybase API
    safeFetch(`https://keybase.io/_/api/1.0/user/lookup.json?usernames=${enc}`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        const u = j?.them?.[0];
        if (!u?.basics?.username) return null;
        return {
          platform: "Keybase",
          url: `https://keybase.io/${u.basics.username}`,
          username: u.basics.username,
          displayName: u.profile?.full_name || undefined,
          bio: u.profile?.bio || undefined,
          extra: u.profile?.location || undefined
        };
      })
      .catch(() => null),

    // 7. DockerHub API
    safeFetch(`https://hub.docker.com/v2/users/${enc}/`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        if (!j?.username) return null;
        return {
          platform: "DockerHub",
          url: `https://hub.docker.com/u/${j.username}`,
          username: j.username,
          displayName: j.full_name || undefined,
          extra: [j.company, j.location].filter(Boolean).join(" • ") || undefined
        };
      })
      .catch(() => null),

    // 8. npm registry maintainer search
    safeFetch(`https://registry.npmjs.org/-/v1/search?text=maintainer:${enc}&size=1`, t)
      .then(async (r) => {
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        if (!j?.total || j.total < 1) return null;
        return {
          platform: "npm",
          url: `https://www.npmjs.com/~${clean}`,
          username: clean,
          extra: `${j.total} pachete publicate`
        };
      })
      .catch(() => null)
  ];

  const settled = await Promise.all(checks);
  return settled.filter((m): m is HandlePlatformMatch => m !== null);
};

export const collectEmailOsint = async (params: {
  email?: string;
  handle?: string;
  timeoutMs: number;
}): Promise<EmailOsintProfile> => {
  const { email, handle, timeoutMs } = params;
  const classification = email ? classifyEmailAddress(email) : undefined;

  // For role-based emails like office@ or contact@, skip username discovery (too generic / noisy)
  const shouldDiscoverHandle = Boolean(handle && (!classification || !classification.isRoleBased));

  const [gravatar, pgpKeys, breaches, handleProfiles] = await Promise.all([
    email ? fetchGravatar(email, timeoutMs) : Promise.resolve(undefined),
    email ? fetchPgpKeys(email, timeoutMs) : Promise.resolve([]),
    email ? fetchXposedOrNot(email, timeoutMs) : Promise.resolve(undefined),
    shouldDiscoverHandle && handle ? discoverHandleProfiles(handle, timeoutMs) : Promise.resolve([])
  ]);

  return {
    email,
    handle,
    classification,
    gravatar,
    pgpKeys,
    breaches,
    handleProfiles
  };
};
