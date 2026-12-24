import { spawn } from "node:child_process";
import crypto from "node:crypto";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

export const nowIso = () => new Date().toISOString();

export const id = () => crypto.randomUUID();

const PHONE_CANDIDATE_REGEX = /^(?:tel:)?\+?[0-9][0-9\s().-]{6,22}$/i;

export const isPhoneLikeInput = (raw: string): boolean => {
  const t = raw.trim();
  if (/^sips?:/i.test(t)) return true;
  if (net.isIP(t) !== 0) return false;
  if (!PHONE_CANDIDATE_REGEX.test(t)) return false;
  const digits = t.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
};

export const normalizeTarget = (target: string) => {
  const trimmed = target.trim();
  if (isPhoneLikeInput(trimmed)) {
    return /^sips?:/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;
  }
  const lower = trimmed.toLowerCase();
  const withoutScheme = lower.replace(/^https?:\/\//, "");
  return withoutScheme.split("/")[0].replace(/:\d+$/, "");
};

export type TargetContext = { type: "domain" | "ip" | "email" | "handle" | "phone"; normalized: string; original: string; handle?: string };

export const parseTargetContext = (target: string): TargetContext => {
  const original = target.trim();
  const trimmedLower = original.toLowerCase();

  // Direct handle lookup: @username (without domain)
  if (trimmedLower.startsWith("@") && !trimmedLower.includes(".")) {
    const handle = trimmedLower.replace(/^@+/, "").trim();
    return { type: "handle", normalized: handle, original, handle };
  }

  // Direct SIP / SIPS URI
  if (/^sips?:/i.test(original)) {
    return { type: "phone", normalized: trimmedLower, original };
  }

  const normalized = trimmedLower.replace(/^https?:\/\//, "").split("/")[0].replace(/:\d+$/, "");

  if (normalized.includes("@")) {
    const parts = normalized.split("@");
    return { type: "email", normalized: parts[parts.length - 1], original, handle: parts[0] };
  }

  if (net.isIP(normalized) !== 0) {
    return { type: "ip", normalized, original };
  }

  // Phone number (RO local 07xx/031x/037x or international +40/+1/0040...)
  if (isPhoneLikeInput(original)) {
    return { type: "phone", normalized: original, original };
  }

  // Plain handle without dots (e.g. "torvalds")
  if (!normalized.includes(".") && /^[a-z0-9._-]{2,40}$/i.test(normalized)) {
    return { type: "handle", normalized, original, handle: normalized };
  }

  return { type: "domain", normalized, original };
};



export const unique = <T>(values: T[]) => Array.from(new Set(values.filter(Boolean)));


export const fetchJson = async <T>(url: string, timeoutMs: number): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "domain-asm-osint/1.0 defensive scanner" }
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
};

export const fetchText = async (url: string, timeoutMs: number): Promise<string> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "domain-asm-osint/1.0 defensive scanner" },
      redirect: "follow"
    });
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};

export const runCommand = (command: string, args: string[], timeoutMs: number) =>
  new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (data) => {
      stdout += String(data);
    });
    child.stderr.on("data", (data) => {
      stderr += String(data);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: error.message });
    });
  });

export const limitList = <T>(values: T[], max: number) => values.slice(0, Math.max(0, max));

export const delayByPolicy = (ms: number) => sleep(Math.max(0, ms));

export const classifyProvider = (org?: string) => {
  const value = (org ?? "").toLowerCase();
  if (/(cloudflare|akamai|fastly|cloudfront|cdn77|bunny|incapsula|imperva|sucuri)/.test(value)) return "cdn" as const;
  if (/(amazon|aws|google|microsoft|azure|digitalocean|linode|hetzner|ovh|oracle|vultr|contabo|scaleway)/.test(value)) return "cloud" as const;
  if (/(telecom|communications|broadband|internet|isp|cable|mobile|cellular|orange|vodafone|digi|rcs[\s&-]*rds|telekom|upc|t-mobile|verizon|at&t|comcast|movistar|sfr|telefonica|o2|three|lycamobile)/.test(value)) return "isp" as const;
  if (value) return "enterprise" as const;
  return "unknown" as const;
};

export const stripHtml = (html: string) => html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");




export const processInChunks = async <T, R>(items: T[], chunkSize: number, asyncFn: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const chunkResults = await Promise.all(chunk.map(asyncFn));
    results.push(...chunkResults);
  }
  return results;
};
