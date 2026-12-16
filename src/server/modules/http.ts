import net from "node:net";
import tls from "node:tls";
import dgram from "node:dgram";
import type { ActiveOptions, HttpProfile, TlsProfile } from "../../shared/types.js";
import { normalizeTarget, stripHtml, unique } from "../utils.js";
import { decodeEdgePop } from "./providers.js";

const headerObject = (headers: Headers) => {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    result[key.toLowerCase()] = value;
  });
  return result;
};

const cookieMeta = (headers: Headers) => {
  const raw = headers.get("set-cookie");
  if (!raw) return [];
  return raw.split(/,(?=[^;]+?=)/).map((cookie) => {
    const parts = cookie.split(";").map((part) => part.trim());
    return { name: parts[0]?.split("=")[0] ?? "cookie", flags: parts.slice(1).map((part) => part.split("=")[0]) };
  });
};

const wappalyzerSignatures = [
  { name: "WordPress", match: (h: Record<string, string>, html: string) => html.includes("wp-content") || Boolean(h["link"]?.includes("api.w.org")) },
  { name: "WooCommerce", match: (_h: Record<string, string>, html: string) => html.includes("woocommerce") },
  { name: "Shopify", match: (h: Record<string, string>, html: string) => Boolean(h["x-shopify-stage"] || html.includes("cdn.shopify.com")) },
  { name: "PrestaShop", match: (_h: Record<string, string>, html: string) => /prestashop/i.test(html) },
  { name: "Magento", match: (_h: Record<string, string>, html: string) => html.includes("Mage.Cookies") || html.includes("magento") },
  { name: "React", match: (_h: Record<string, string>, html: string) => html.includes("data-reactroot") || html.includes("react-dom") },
  { name: "Vue.js", match: (_h: Record<string, string>, html: string) => html.includes("data-v-") },
  { name: "Next.js", match: (h: Record<string, string>, html: string) => html.includes("_next/static") || Boolean(h["x-powered-by"]?.includes("Next.js")) },
  { name: "PHP", match: (h: Record<string, string>, _html: string) => Boolean(h["x-powered-by"]?.includes("PHP") || h["set-cookie"]?.includes("PHPSESSID")) },
  { name: "Express", match: (h: Record<string, string>, _html: string) => Boolean(h["x-powered-by"]?.includes("Express")) },
  { name: "LiteSpeed", match: (h: Record<string, string>, _html: string) => Boolean(/litespeed/i.test(h["server"] ?? "") || h["x-litespeed-cache"] || /litespeed/i.test(h["x-turbo-charged-by"] ?? "")) },
  { name: "Nginx", match: (h: Record<string, string>, _html: string) => Boolean(/nginx/i.test(h["server"] ?? "")) },
  { name: "Apache", match: (h: Record<string, string>, _html: string) => Boolean(/apache/i.test(h["server"] ?? "")) },
  { name: "Cloudflare", match: (h: Record<string, string>, _html: string) => Boolean(/cloudflare/i.test(h["server"] ?? "") || h["cf-ray"]) }
];

const detectTech = (headers: Record<string, string>, html: string, advanced: boolean) => {
  const tech: string[] = [];
  if (advanced) {
    for (const sig of wappalyzerSignatures) {
      if (sig.match(headers, html)) tech.push(sig.name);
    }
  } else {
    const text = `${Object.values(headers).join(" ")} ${html}`.toLowerCase();
    if (text.includes("wordpress")) tech.push("WordPress");
    if (text.includes("react")) tech.push("React");
    if (text.includes("next.js")) tech.push("Next.js");
  }
  if (headers.server && !tech.includes(`Server: ${headers.server}`)) tech.push(`Server: ${headers.server}`);
  if (headers["x-powered-by"]) tech.push(`Powered: ${headers["x-powered-by"]}`);
  return unique(tech);
};

const detectHostingHints = (headers: Record<string, string>): string[] => {
  const hints: string[] = [];
  if (headers["x-litespeed-cache"] || /litespeed/i.test(headers["x-turbo-charged-by"] ?? "") || /litespeed/i.test(headers["server"] ?? "")) {
    hints.push("LiteSpeed (frecvent pe cPanel / Shared Hosting)");
  }
  if (headers["x-kinsta-cache"]) hints.push("Kinsta Managed WordPress");
  if (headers["x-pantheon-styx-hostname"]) hints.push("Pantheon Hosting");
  if (headers["x-shopify-stage"] || headers["x-shopid"]) hints.push("Shopify SaaS");
  if (headers["x-vercel-id"]) hints.push("Vercel Edge");
  if (headers["x-nf-request-id"]) hints.push("Netlify");
  if (headers["x-sucuri-id"]) hints.push("Sucuri WAF");
  if (headers["x-powered-by"]?.toLowerCase().includes("plesk")) hints.push("Plesk Control Panel");
  if (headers["x-wp-engine"] || headers["wpe-backend"]) hints.push("WP Engine");
  return unique(hints);
};

const extractEntityHints = (html: string): HttpProfile["entityHints"] | undefined => {
  const sources: string[] = [];
  let companyName: string | undefined;
  let taxId: string | undefined;
  let email: string | undefined;
  let phone: string | undefined;
  let address: string | undefined;
  let agency: string | undefined;

  // 1. JSON-LD schema.org/Organization or LocalBusiness
  const ldMatches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const nodes = Array.isArray(parsed) ? parsed : parsed["@graph"] ? parsed["@graph"] : [parsed];
      for (const node of nodes) {
        const type = String(node?.["@type"] ?? "");
        if (/Organization|LocalBusiness|Corporation|Store/i.test(type)) {
          const name = node.legalName || node.name;
          if (typeof name === "string" && name.trim().length > 1 && !companyName) {
            companyName = name.trim();
            sources.push("JSON-LD (schema.org)");
          }
          if (typeof node.email === "string" && !email) email = node.email.replace(/^mailto:/i, "").trim();
          if (typeof node.telephone === "string" && !phone) phone = node.telephone.trim();
          if (typeof node.taxID === "string" && !taxId) taxId = node.taxID.trim();
          if (node.address && !address) {
            if (typeof node.address === "string") address = node.address.trim();
            else if (typeof node.address === "object") {
              const parts = [node.address.streetAddress, node.address.addressLocality, node.address.addressCountry].filter(Boolean);
              if (parts.length) address = parts.join(", ");
            }
          }
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }

  // 2. Visible text extraction (RO/EU company names, CUI/CIF, agency credit, email)
  const plainText = stripHtml(html).replace(/\s+/g, " ");

  const cuiMatch = plainText.match(/\b(?:C\.?U\.?I\.?|C\.?I\.?F\.?)\s*:?\s*(RO\s?\d{4,10}|\d{5,10})\b/i);
  if (cuiMatch?.[1] && !taxId) {
    taxId = cuiMatch[1].replace(/\s+/g, "").toUpperCase();
    sources.push("HTML (CUI/CIF)");
  }

  if (!companyName) {
    const srlMatch = plainText.match(/\b([A-ZĂÂÎȘȚ][A-Za-zăâîșțĂÂÎȘȚ0-9&\-\s]{2,45}\s+(?:S\.?R\.?L\.?|S\.?A\.?|P\.?F\.?A\.?|GmbH|Ltd\.?|Inc\.?|LLC))\b/);
    if (srlMatch?.[1]) {
      companyName = srlMatch[1].trim();
      sources.push("HTML (denumire firmă)");
    }
  }

  if (!companyName) {
    const copyMatch = plainText.match(/(?:©|Copyright)\s*(?:20\d{2}(?:\s*-\s*20\d{2})?)?\s*([A-ZĂÂÎȘȚ][A-Za-zăâîșțĂÂÎȘȚ0-9&\-\s.]{2,45})/i);
    if (copyMatch?.[1]) {
      const cleaned = copyMatch[1].replace(/\b(toate drepturile|all rights|reserved|rezervate).*$/i, "").trim();
      if (cleaned.length >= 3) {
        companyName = cleaned;
        sources.push("HTML (Copyright)");
      }
    }
  }

  const agencyMatch = plainText.match(/(?:realizat de|web\s*design\s*(?:by|de)|created by|dezvoltat de|site realizat de)\s*:?\s*([A-ZĂÂÎȘȚa-z0-9][A-Za-zăâîșțĂÂÎȘȚ0-9\-\s.]{2,35})/i);
  if (agencyMatch?.[1]) {
    agency = agencyMatch[1].trim();
  }

  if (!email) {
    const emailMatch = plainText.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    if (emailMatch?.[1] && !/example\.com|sentry\.io|wixpress/i.test(emailMatch[1])) {
      email = emailMatch[1].toLowerCase();
    }
  }

  if (!companyName && !taxId && !agency && !email) return undefined;
  return { companyName, taxId, email, phone, address, agency, sources: unique(sources) };
};

const extractTrackingIds = (html: string): string[] => {
  const ids: string[] = [];
  for (const m of html.matchAll(/\b(G-[A-Z0-9]{6,12}|GTM-[A-Z0-9]{5,10}|UA-\d{5,10}-\d+|ca-pub-\d{10,18})\b/g)) {
    ids.push(m[1]);
  }
  return unique(ids).slice(0, 10);
};

const extractThirdPartyServices = (html: string): NonNullable<HttpProfile["thirdPartyServices"]> => {
  const payments: string[] = [];
  const crmChat: string[] = [];
  const analytics: string[] = [];

  // Payments (RO + Global)
  if (/netopia|mobilpay/i.test(html)) payments.push("Netopia / mobilPay");
  if (/js\.stripe\.com|stripe\.com\/v3/i.test(html)) payments.push("Stripe");
  if (/payu\.ro|payu\.com/i.test(html)) payments.push("PayU");
  if (/euplatesc\.ro/i.test(html)) payments.push("EuPlătesc");
  if (/paypal\.com\/sdk|paypalobjects/i.test(html)) payments.push("PayPal");
  if (/klarna/i.test(html)) payments.push("Klarna");
  if (/librapay/i.test(html)) payments.push("LibraPay");

  // CRM / Chat / Marketing
  if (/client\.crisp\.chat/i.test(html)) crmChat.push("Crisp Chat");
  if (/embed\.tawk\.to/i.test(html)) crmChat.push("Tawk.to");
  if (/widget\.intercom\.io/i.test(html)) crmChat.push("Intercom");
  if (/static\.zdassets\.com|zendesk/i.test(html)) crmChat.push("Zendesk");
  if (/js\.hs-scripts\.com|hubspot/i.test(html)) crmChat.push("HubSpot");
  if (/cdn\.livechatinc\.com/i.test(html)) crmChat.push("LiveChat");
  if (/chimpstatic\.com|mailchimp/i.test(html)) crmChat.push("Mailchimp");
  if (/static\.klaviyo\.com/i.test(html)) crmChat.push("Klaviyo");
  if (/widget\.trustpilot\.com/i.test(html)) crmChat.push("Trustpilot");

  // Analytics & Pixels
  if (/googletagmanager\.com\/gtm\.js/i.test(html)) analytics.push("Google Tag Manager");
  if (/googletagmanager\.com\/gtag\/js|google-analytics\.com/i.test(html)) analytics.push("Google Analytics");
  if (/connect\.facebook\.net.*fbevents\.js|fbq\(/i.test(html)) analytics.push("Meta Pixel");
  if (/analytics\.tiktok\.com/i.test(html)) analytics.push("TikTok Pixel");
  if (/static\.hotjar\.com/i.test(html)) analytics.push("Hotjar");
  if (/clarity\.ms\/tag/i.test(html)) analytics.push("Microsoft Clarity");

  return {
    payments: unique(payments),
    crmChat: unique(crmChat),
    analytics: unique(analytics)
  };
};

const extractCspDomains = (headers: Record<string, string>): string[] => {
  const csp = headers["content-security-policy"] || headers["content-security-policy-report-only"];
  if (!csp) return [];
  const domains: string[] = [];
  const matches = csp.matchAll(/(?:https?:\/\/|\*\.)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/gi);
  for (const m of matches) {
    const d = m[1].toLowerCase().replace(/^\*\./, "");
    if (d.includes(".") && !/^(self|none|unsafe-inline|unsafe-eval|strict-dynamic|data|blob|ws|wss)$/i.test(d)) {
      domains.push(d);
    }
  }
  return unique(domains).slice(0, 40);
};

const extractOperatorHints = (headers: Record<string, string>, html: string, footerAgency?: string): HttpProfile["operatorHints"] | undefined => {
  const wpThemeMatch = html.match(/\/wp-content\/themes\/([a-z0-9_-]+)\//i);
  const generatorMatch = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']generator["']/i);
  const authorMatch = html.match(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']author["']/i);

  const wpTheme = wpThemeMatch?.[1];
  const generator = generatorMatch?.[1]?.trim() || headers["x-generator"];
  const author = authorMatch?.[1]?.trim();
  const poweredBy = headers["x-powered-by"];

  if (!wpTheme && !generator && !author && !poweredBy && !footerAgency) return undefined;
  return { wpTheme, generator, author, poweredBy, footerAgency };
};

const extractAssetCdns = (html: string): string[] => {
  const cdns: string[] = [];
  if (/amazonaws\.com\/|s3[.-][a-z0-9-]+\.amazonaws\.com/i.test(html)) cdns.push("AWS S3");
  if (/cloudfront\.net/i.test(html)) cdns.push("AWS CloudFront");
  if (/b-cdn\.net|bunnycdn/i.test(html)) cdns.push("BunnyCDN");
  if (/res\.cloudinary\.com/i.test(html)) cdns.push("Cloudinary");
  if (/cdn\.shopify\.com/i.test(html)) cdns.push("Shopify CDN");
  if (/storage\.googleapis\.com/i.test(html)) cdns.push("Google Cloud Storage");
  if (/blob\.core\.windows\.net/i.test(html)) cdns.push("Azure Blob Storage");
  return unique(cdns);
};

const sensitivePaths = ["/.env", "/robots.txt", "/.git/config", "/swagger.json", "/sitemap.xml", "/phpinfo.php", "/config.json"];
const probeSensitiveFiles = async (baseUrl: string, timeoutMs: number) => {
  const found: string[] = [];
  await Promise.all(
    sensitivePaths.map(async (path) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 2000));
        const res = await fetch(`${baseUrl}${path}`, { method: "HEAD", signal: controller.signal });
        clearTimeout(timer);
        if (res.status === 200) found.push(path);
      } catch {}
    })
  );
  return found;
};

const probeVhost = async (url: string, hostHeader: string, timeoutMs: number) => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 2000));
    const res = await fetch(url, { headers: { Host: hostHeader }, signal: controller.signal });
    clearTimeout(timer);
    return res.status;
  } catch {
    return undefined;
  }
};

const probeQuic = (host: string, timeoutMs: number): Promise<boolean> => {
  return new Promise((resolve) => {
    const client = dgram.createSocket("udp4");
    const timer = setTimeout(() => {
      try { client.close(); } catch {}
      resolve(false);
    }, Math.min(timeoutMs, 2000));
    timer.unref();

    client.on("message", () => {
      clearTimeout(timer);
      try { client.close(); } catch {}
      resolve(true);
    });
    client.on("error", () => {
      clearTimeout(timer);
      try { client.close(); } catch {}
      resolve(false);
    });
    client.connect(443, normalizeTarget(host), () => {
      client.send(Buffer.from("0c00000000000000000000000000000000", "hex"), (err) => {
        if (err) {
          clearTimeout(timer);
          try { client.close(); } catch {}
          resolve(false);
        }
      });
    });
  });
};

const fetchSingleScheme = async (host: string, scheme: "https" | "http", options: ActiveOptions): Promise<HttpProfile> => {
  const url = `${scheme}://${normalizeTarget(host)}`;
  const reqTimeout = Math.min(options.timeoutMs, 8000);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), reqTimeout);
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; domain-asm-osint/1.0)" }
    });
    clearTimeout(timer);
    const html = (await res.text()).slice(0, 250000);
    const headers = headerObject(res.headers);
    const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();

    const entityHints = extractEntityHints(html);
    const profile: HttpProfile = {
      url,
      status: res.status,
      redirects: res.redirected ? [res.url] : [],
      title,
      headers,
      cookies: cookieMeta(res.headers),
      technologies: detectTech(headers, html, options.wappalyzer),
      edgePop: decodeEdgePop(headers),
      hostingHints: detectHostingHints(headers),
      entityHints,
      trackingIds: extractTrackingIds(html),
      assetCdns: extractAssetCdns(html),
      thirdPartyServices: extractThirdPartyServices(html),
      cspDomains: extractCspDomains(headers),
      operatorHints: extractOperatorHints(headers, html, entityHints?.agency)
    };

    if (options.dirbust) {
      profile.sensitiveFiles = await probeSensitiveFiles(url, options.timeoutMs);
    }
    if (options.vhostProbe) {
      const [internalStatus, localStatus] = await Promise.all([
        probeVhost(url, `internal.${normalizeTarget(host)}`, options.timeoutMs),
        probeVhost(url, "localhost", options.timeoutMs)
      ]);
      profile.vhostResponses = {};
      if (internalStatus) profile.vhostResponses[`internal.${normalizeTarget(host)}`] = internalStatus;
      if (localStatus) profile.vhostResponses["localhost"] = localStatus;
    }
    if (options.quicProbe && scheme === "https") {
      const hasAltSvc = headers["alt-svc"]?.includes("h3");
      profile.quicSupported = hasAltSvc || (await probeQuic(host, options.timeoutMs));
    }

    return profile;
  } catch {
    return { url, redirects: [], headers: {}, cookies: [], technologies: [] };
  }
};

export const collectHttp = async (host: string, options: ActiveOptions): Promise<HttpProfile[]> => {
  // Fetch HTTPS first; only probe HTTP if HTTPS failed (cuts requests in half on modern HTTPS sites)
  const httpsProfile = await fetchSingleScheme(host, "https", options);
  if (httpsProfile.status) {
    return [httpsProfile];
  }
  const httpProfile = await fetchSingleScheme(host, "http", options);
  return [httpsProfile, httpProfile];
};

export const inspectTls = (host: string, timeoutMs: number): Promise<TlsProfile | undefined> =>
  new Promise((resolve) => {
    const norm = normalizeTarget(host);
    const tlsOptions: tls.ConnectionOptions = {
      host: norm,
      port: 443,
      timeout: Math.min(timeoutMs, 6000),
      rejectUnauthorized: false
    };
    if (net.isIP(norm) === 0) {
      tlsOptions.servername = norm;
    }
    const socket = tls.connect(tlsOptions, () => {
        const cert = socket.getPeerCertificate(true);
        const cipher = socket.getCipher();
        const san = typeof cert.subjectaltname === "string" ? cert.subjectaltname.replace(/DNS:/g, "").split(", ").filter(Boolean) : [];
        const subjectOrg = cert.subject?.O ? `O=${cert.subject.O}` : "";
        const subjectCn = cert.subject?.CN ? `CN=${cert.subject.CN}` : "";
        const subjectFormatted = [subjectOrg, subjectCn].filter(Boolean).join(", ") || (cert.subject ? Object.values(cert.subject).join(" ") : undefined);

        resolve({
          host: normalizeTarget(host),
          validFrom: cert.valid_from,
          validTo: cert.valid_to,
          issuer: cert.issuer ? Object.values(cert.issuer).join(" ") : undefined,
          subject: subjectFormatted,
          san,
          protocol: socket.getProtocol() ?? undefined,
          cipher: cipher?.name
        });
        socket.end();
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve(undefined);
    });
    socket.on("error", () => resolve(undefined));
  });
