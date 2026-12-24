import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { parsePhoneNumberFromString, type CountryCode, type NumberType } from "libphonenumber-js/max";
import type { PhoneInfraCategory, PhoneLineTypeCategory, PhoneOsintProfile } from "../../shared/types.js";
import { serverConfig } from "../config.js";

const RO_AREA_CODES: Record<string, string> = {
  "1": "București / Ilfov",
  "30": "Suceava",
  "31": "Botoșani",
  "32": "Iași",
  "33": "Neamț",
  "34": "Bacău",
  "35": "Vaslui",
  "36": "Galați",
  "37": "Vrancea",
  "38": "Buzău",
  "39": "Brăila",
  "40": "Tulcea",
  "41": "Constanța",
  "42": "Călărași",
  "43": "Ialomița",
  "44": "Prahova",
  "45": "Dâmbovița",
  "46": "Giurgiu",
  "47": "Teleorman",
  "48": "Argeș",
  "49": "Olt",
  "50": "Vâlcea",
  "51": "Dolj",
  "52": "Mehedinți",
  "53": "Gorj",
  "54": "Hunedoara",
  "55": "Caraș-Severin",
  "56": "Timiș",
  "57": "Arad",
  "58": "Alba",
  "59": "Bihor",
  "60": "Sălaj",
  "61": "Satu Mare",
  "62": "Maramureș",
  "63": "Bistrița-Năsăud",
  "64": "Cluj",
  "65": "Mureș",
  "66": "Harghita",
  "67": "Covasna",
  "68": "Brașov",
  "69": "Sibiu"
};

interface PrefixRule {
  prefix: string;
  operator: string;
  domain?: string;
  category: string;
  isNomadicVoip?: boolean;
  voipLikelihood: "low" | "medium" | "high";
  notes: string;
}

const RO_PREFIX_RULES: PrefixRule[] = [
  {
    prefix: "371",
    operator: "Operatori VoIP / Enterprise (ex. Orange / GTS / Digi / Voxbone)",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Bloc ANCOM 0371 — numere independente de locație, alocate frecvent pentru SIP Trunk, Cloud PBX și servicii VoIP."
  },
  {
    prefix: "372",
    operator: "Vodafone România / Enterprise VoIP",
    domain: "vodafone.ro",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Bloc ANCOM 0372 — numere independente de locație (VoIP / fixe nomadice / centrale virtuale)."
  },
  {
    prefix: "373",
    operator: "Operatori alternativi VoIP (ANCOM 0373)",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Bloc ANCOM 0373 — numere independente de locație (VoIP / SIP / call-center)."
  },
  {
    prefix: "374",
    operator: "Orange România / Enterprise VoIP",
    domain: "orange.ro",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Bloc ANCOM 0374 — numere independente de locație (Orange Business / SIP Trunk / VoIP)."
  },
  {
    prefix: "376",
    operator: "Operatori VoIP / SIP Internaționali (ex. Bandwidth/Voxbone, BICS, Euroweb)",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Bloc ANCOM 0376 — utilizat frecvent de furnizori VoIP / DID internaționali și centrale cloud."
  },
  {
    prefix: "37",
    operator: "Operator VoIP / Independent de locație (ANCOM 037x)",
    category: "nomadic_voip",
    isNomadicVoip: true,
    voipLikelihood: "high",
    notes: "Domeniul 037x este rezervat în PNN ANCOM pentru numere independente de locație (VoIP, PBX cloud, SIP)."
  },
  { prefix: "700", operator: "Lycamobile / MVNO", domain: "lycamobile.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 0700 (alocare inițială Lycamobile / MVNO)." },
  { prefix: "701", operator: "Operatori MVNO / Mobil alternativ (ANCOM 0701)", category: "mobile", voipLikelihood: "medium", notes: "Bloc 0701 — alocat operatorilor MVNO / servicii mobile virtuale." },
  { prefix: "711", operator: "Telekom România Mobile (alocare inițială)", domain: "telekom.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 0711 alocat inițial Telekom România Mobile." },
  { prefix: "712", operator: "Orange România (alocare inițială)", domain: "orange.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 0712 alocat inițial Orange România." },
  { prefix: "72", operator: "Vodafone România (alocare inițială)", domain: "vodafone.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 072x alocat inițial Vodafone România." },
  { prefix: "73", operator: "Vodafone România (alocare inițială)", domain: "vodafone.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 073x alocat inițial Vodafone România." },
  { prefix: "74", operator: "Orange România (alocare inițială)", domain: "orange.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 074x alocat inițial Orange România." },
  { prefix: "75", operator: "Orange România (alocare inițială)", domain: "orange.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 075x alocat inițial Orange România." },
  { prefix: "76", operator: "Telekom România Mobile (alocare inițială)", domain: "telekom.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 076x alocat inițial Telekom România Mobile (fost Cosmote)." },
  { prefix: "77", operator: "Digi / RCS & RDS (alocare inițială)", domain: "digi.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 077x alocat inițial Digi (RCS & RDS)." },
  { prefix: "78", operator: "Telekom România Mobile (alocare inițială)", domain: "telekom.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 078x alocat inițial Telekom România Mobile / Zapp." },
  { prefix: "790", operator: "Vodafone România (alocare inițială)", domain: "vodafone.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 0790 alocat inițial Vodafone România." },
  { prefix: "799", operator: "Orange România (alocare inițială)", domain: "orange.ro", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 0799 alocat inițial Orange România." },
  { prefix: "79", operator: "Operator Mobil România (ANCOM 079x)", category: "mobile", voipLikelihood: "low", notes: "Bloc mobil 079x alocat operatorilor mobili din România." },
  { prefix: "800", operator: "Serviciu TelVerde / Toll-Free (ANCOM 0800)", category: "toll_free", voipLikelihood: "medium", notes: "Număr cu acces gratuit (0800); deseori terminat pe centrale VoIP/Call-Center." },
  { prefix: "801", operator: "Serviciu cu cost partajat (ANCOM 0801)", category: "shared_cost", voipLikelihood: "medium", notes: "Număr cu cost partajat (0801), utilizat de call-centere / instituții." },
  { prefix: "900", operator: "Serviciu cu tarif special / Premium Rate (ANCOM 0900)", category: "premium_rate", voipLikelihood: "medium", notes: "Număr cu suprataxă (0900)." },
  { prefix: "903", operator: "Serviciu cu tarif special / Premium Rate (ANCOM 0903)", category: "premium_rate", voipLikelihood: "medium", notes: "Număr cu suprataxă (0903)." },
  { prefix: "906", operator: "Serviciu cu tarif special / Premium Rate (ANCOM 0906)", category: "premium_rate", voipLikelihood: "medium", notes: "Număr cu suprataxă (0906)." },
  { prefix: "300", operator: "M2M / IoT / Servicii speciale (ANCOM 0300)", category: "m2m_iot", voipLikelihood: "low", notes: "Bloc 0300 — resurse dedicate comunicațiilor M2M / telemetrie." }
];

const CPAAS_VOIP_PATTERNS: Array<{ pattern: RegExp; vendor: string }> = [
  { pattern: /\btwilio\b/i, vendor: "Twilio" },
  { pattern: /\bbandwidth\b|\bvoxbone\b/i, vendor: "Bandwidth / Voxbone" },
  { pattern: /\btelnyx\b/i, vendor: "Telnyx" },
  { pattern: /\bvonage\b|\bnexmo\b/i, vendor: "Vonage / Nexmo" },
  { pattern: /\bsinch\b|\binteliquent\b/i, vendor: "Sinch / Inteliquent" },
  { pattern: /\bplivo\b/i, vendor: "Plivo" },
  { pattern: /\binfobip\b/i, vendor: "Infobip" },
  { pattern: /\bringcentral\b/i, vendor: "RingCentral" },
  { pattern: /\b3cx\b/i, vendor: "3CX" },
  { pattern: /\bsipgate\b/i, vendor: "Sipgate" },
  { pattern: /\bzadarma\b/i, vendor: "Zadarma" },
  { pattern: /\baircall\b/i, vendor: "Aircall" },
  { pattern: /\bdidww\b/i, vendor: "DIDWW" },
  { pattern: /\bbics\b/i, vendor: "BICS" },
  { pattern: /\b8x8\b/i, vendor: "8x8" },
  { pattern: /\bgenesys\b/i, vendor: "Genesys" },
  { pattern: /\bdialpad\b/i, vendor: "Dialpad" },
  { pattern: /\bzoom\b/i, vendor: "Zoom Phone" },
  { pattern: /\bsip2sip\b|\bag-projects\b/i, vendor: "SIP2SIP / AG Projects" }
];

const CLOUD_PATTERNS: Array<{ pattern: RegExp; vendor: string }> = [
  { pattern: /\bamazon\b|\baws\b|\bcompute\.amazonaws\b/i, vendor: "Amazon AWS" },
  { pattern: /\bgoogle\b|\bgcp\b|\b1e100\b/i, vendor: "Google Cloud" },
  { pattern: /\bmicrosoft\b|\bazure\b|\bteams\b/i, vendor: "Microsoft Azure / Teams" },
  { pattern: /\boracle\b|\boci\b/i, vendor: "Oracle Cloud" },
  { pattern: /\bcloudflare\b/i, vendor: "Cloudflare" }
];

const HOSTING_PATTERNS: Array<{ pattern: RegExp; vendor: string }> = [
  { pattern: /\bovh\b/i, vendor: "OVHcloud" },
  { pattern: /\bhetzner\b/i, vendor: "Hetzner" },
  { pattern: /\bdigitalocean\b/i, vendor: "DigitalOcean" },
  { pattern: /\bvultr\b|\bchoopa\b/i, vendor: "Vultr / Choopa" },
  { pattern: /\blinode\b|\bakamai\b/i, vendor: "Akamai / Linode" },
  { pattern: /\bvoxility\b/i, vendor: "Voxility" },
  { pattern: /\bm247\b/i, vendor: "M247" },
  { pattern: /\bcontabo\b/i, vendor: "Contabo" },
  { pattern: /\bleaseweb\b/i, vendor: "Leaseweb" },
  { pattern: /\bscaleway\b|\bonline\.net\b/i, vendor: "Scaleway" },
  { pattern: /\bequinix\b/i, vendor: "Equinix" }
];

const TELECOM_PATTERNS: Array<{ pattern: RegExp; vendor: string }> = [
  { pattern: /\brcs[- ]?&?[- ]?rds\b|\bdigi\b/i, vendor: "Digi / RCS & RDS" },
  { pattern: /\borange\b|\bromtelecom\b/i, vendor: "Orange" },
  { pattern: /\bvodafone\b|\bupc\b/i, vendor: "Vodafone" },
  { pattern: /\btelekom\b|\bcosmote\b|\bdtag\b/i, vendor: "Telekom" },
  { pattern: /\bgts\b|\beuroweb\b|\bprime telecom\b/i, vendor: "GTS / Euroweb / Prime Telecom" },
  { pattern: /\bcolt\b/i, vendor: "Colt Technology Services" },
  { pattern: /\blumen\b|\blevel\s?3\b/i, vendor: "Lumen / Level3" },
  { pattern: /\btata\b/i, vendor: "Tata Communications" }
];

const UCAAS_TXT_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /twilio/i, label: "Twilio" },
  { pattern: /ringcentral/i, label: "RingCentral" },
  { pattern: /3cx/i, label: "3CX" },
  { pattern: /zoom/i, label: "Zoom" },
  { pattern: /microsoft|outlook|ms=/i, label: "Microsoft 365 / Teams" },
  { pattern: /google-site-verification/i, label: "Google Workspace" },
  { pattern: /vonage|nexmo/i, label: "Vonage" },
  { pattern: /bandwidth|voxbone/i, label: "Bandwidth / Voxbone" },
  { pattern: /telnyx/i, label: "Telnyx" },
  { pattern: /genesys/i, label: "Genesys" },
  { pattern: /aircall/i, label: "Aircall" },
  { pattern: /infobip/i, label: "Infobip" },
  { pattern: /sinch/i, label: "Sinch" }
];

function mapLibNumberType(t: NumberType | undefined): PhoneLineTypeCategory {
  switch (t) {
    case "MOBILE": return "mobile";
    case "FIXED_LINE":
    case "FIXED_LINE_OR_MOBILE": return "fixed_line";
    case "VOIP": return "voip";
    case "TOLL_FREE": return "toll_free";
    case "PREMIUM_RATE": return "premium_rate";
    case "SHARED_COST": return "shared_cost";
    case "UAN": return "uan";
    case "PAGER": return "pager";
    default: return "unknown";
  }
}

function normalizeLineType(raw: unknown): PhoneLineTypeCategory {
  const s = String(raw ?? "").toLowerCase().replace(/[\s_-]+/g, "");
  if (!s) return "unknown";
  if (s.includes("nonfixedvoip")) return "non_fixed_voip";
  if (s.includes("fixedvoip")) return "fixed_voip";
  if (s.includes("voip")) return "voip";
  if (s.includes("mobile") || s.includes("wireless") || s.includes("cellular")) return "mobile";
  if (s.includes("landline") || s.includes("fixed")) return "fixed_line";
  if (s.includes("tollfree")) return "toll_free";
  if (s.includes("premium")) return "premium_rate";
  if (s.includes("shared")) return "shared_cost";
  if (s.includes("pager")) return "pager";
  return "unknown";
}

export function classifyPhoneInfra(text: string): { category: PhoneInfraCategory; vendor?: string } {
  for (const { pattern, vendor } of CPAAS_VOIP_PATTERNS) if (pattern.test(text)) return { category: "cpaas_voip", vendor };
  for (const { pattern, vendor } of CLOUD_PATTERNS) if (pattern.test(text)) return { category: "cloud_hyperscaler", vendor };
  for (const { pattern, vendor } of HOSTING_PATTERNS) if (pattern.test(text)) return { category: "hosting_datacenter", vendor };
  for (const { pattern, vendor } of TELECOM_PATTERNS) if (pattern.test(text)) return { category: "telecom_isp", vendor };
  return text.trim() ? { category: "enterprise_other" } : { category: "unknown" };
}

export function lookupAncomPnn(nationalNumber: string): NonNullable<PhoneOsintProfile["ancom"]> {
  const digits = nationalNumber.replace(/\D/g, "").replace(/^0/, "");
  const sortedRules = [...RO_PREFIX_RULES].sort((a, b) => b.prefix.length - a.prefix.length);

  for (const rule of sortedRules) {
    if (digits.startsWith(rule.prefix)) {
      return {
        matched: true,
        prefix: `0${rule.prefix}`,
        category: rule.category,
        originalOperator: rule.operator,
        operatorDomain: rule.domain,
        isNomadicVoip: Boolean(rule.isNomadicVoip),
        voipLikelihood: rule.voipLikelihood,
        portabilityNote:
          "Alocarea ANCOM PNN indică operatorul inițial al blocului. Pentru operatorul curent (dacă numărul a fost portat) folosește portabilitate.ro sau un conector live din .env.",
        notes: rule.notes
      };
    }
  }

  const getArea = () => (digits.startsWith("21") || digits.startsWith("31") ? RO_AREA_CODES["1"] : RO_AREA_CODES[digits.slice(1, 3)]);

  if (digits.startsWith("2")) {
    const region = getArea();
    const areaPrefix = digits.startsWith("21") ? "021" : `0${digits.slice(0, 3)}`;
    return {
      matched: true,
      prefix: areaPrefix,
      category: "geographic_incumbent",
      region,
      originalOperator: "Orange Romania Communications (fost Telekom / Romtelecom)",
      operatorDomain: "orange.ro",
      isNomadicVoip: false,
      voipLikelihood: "low",
      portabilityNote: "Bloc geografic 02x (alocare istorică Romtelecom/Telekom). Poate fi portat ulterior către un operator VoIP/SIP.",
      notes: region ? `Număr geografic fix (${areaPrefix} — ${region}).` : `Număr geografic fix (${areaPrefix}).`
    };
  }

  if (digits.startsWith("3")) {
    const region = getArea();
    const areaPrefix = digits.startsWith("31") ? "031" : `0${digits.slice(0, 3)}`;
    let operator = "Operator alternativ fix / VoIP fix (Digi, Vodafone, Orange, GTS, Voxbone, Euroweb)";
    let domain: string | undefined;
    if (digits.startsWith("314")) {
      operator = "Digi / RCS & RDS (bloc 0314xx — fix / VoIP)";
      domain = "digi.ro";
    } else if (digits.startsWith("311") || digits.startsWith("318")) {
      operator = "Operator alternativ fix / SIP Enterprise (ex. Vodafone / GTS / Orange Business)";
    }
    return {
      matched: true,
      prefix: areaPrefix,
      category: "geographic_alternative_voip",
      region,
      originalOperator: operator,
      operatorDomain: domain,
      isNomadicVoip: false,
      voipLikelihood: "medium",
      portabilityNote: "Blocurile geografice 03x sunt alocate operatorilor alternativi și sunt utilizate frecvent pentru linii VoIP fixe, SIP Trunk și centrale PBX.",
      notes: region ? `Număr geografic alternativ / VoIP fix (${areaPrefix} — ${region}).` : `Număr geografic alternativ / VoIP fix (${areaPrefix}).`
    };
  }

  return {
    matched: false,
    prefix: digits.slice(0, 3) ? `0${digits.slice(0, 3)}` : "",
    category: "unknown",
    originalOperator: "Necunoscut în PNN local",
    isNomadicVoip: false,
    voipLikelihood: "low",
    portabilityNote: "Prefix neidentificat în tabelul PNN local.",
    notes: "Format numeric atipic pentru Planul Național de Numerotație din România."
  };
}

export function e164ToEnumDomain(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  return `${digits.split("").reverse().join(".")}.e164.arpa`;
}

export function extractEnumUri(regexp: string, replacement: string): string | undefined {
  if (regexp) {
    const delim = regexp[0];
    if (delim) {
      const parts = regexp.split(delim);
      if (parts.length >= 3 && parts[2]) return parts[2];
    }
  }
  if (replacement && replacement !== ".") return replacement;
  return undefined;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      })
    ]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function safeFetchJson(
  url: string,
  timeoutMs: number,
  headers?: Record<string, string>
): Promise<{ statusCode: number; json: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json, application/rdap+json",
        "user-agent": "domain-asm-osint/1.0",
        ...(headers ?? {})
      },
      redirect: "follow",
      signal: controller.signal
    });
    if (!res.ok) return { statusCode: res.status, json: null };
    const data = (await res.json()) as unknown;
    return { statusCode: res.status, json: data && typeof data === "object" ? (data as Record<string, unknown>) : null };
  } catch {
    return { statusCode: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
}

async function passiveTlsProbe(host: string, port: number, timeoutMs: number) {
  return new Promise<PhoneOsintProfile["dnsInfra"]["tlsProbes"][number] | null>((resolve) => {
    let settled = false;
    const finish = (val: PhoneOsintProfile["dnsInfra"]["tlsProbes"][number] | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const socket = tls.connect({
      host,
      port,
      servername: net.isIP(host) ? undefined : host,
      rejectUnauthorized: false,
      timeout: timeoutMs
    });
    const timer = setTimeout(() => {
      socket.destroy();
      finish(null);
    }, timeoutMs);
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      try {
        const cert = socket.getPeerCertificate();
        const protocol = socket.getProtocol() ?? undefined;
        const sanRaw = typeof cert.subjectaltname === "string" ? cert.subjectaltname : "";
        const san = sanRaw ? sanRaw.split(",").map((s) => s.trim().replace(/^DNS:/i, "")).filter(Boolean) : [];
        const subjectCn = typeof cert.subject?.CN === "string" ? cert.subject.CN : Array.isArray(cert.subject?.CN) ? cert.subject.CN[0] : undefined;
        const issuer = typeof cert.issuer?.O === "string" ? cert.issuer.O : typeof cert.issuer?.CN === "string" ? cert.issuer.CN : undefined;
        socket.destroy();
        if (!subjectCn && !issuer && san.length === 0) return finish(null);
        finish({ host, port, subjectCn, issuer, san: san.slice(0, 12), validFrom: cert.valid_from, validTo: cert.valid_to, protocol });
      } catch {
        socket.destroy();
        finish(null);
      }
    });
    socket.once("error", () => {
      clearTimeout(timer);
      socket.destroy();
      finish(null);
    });
  });
}

function extractRdapEntity(rdap: Record<string, unknown>): { org?: string; abuseEmail?: string; registrar?: string } {
  const entities = Array.isArray(rdap.entities) ? rdap.entities : [];
  let org: string | undefined;
  let abuseEmail: string | undefined;
  let registrar: string | undefined;
  const visit = (list: unknown[]) => {
    for (const ent of list) {
      if (!ent || typeof ent !== "object") continue;
      const e = ent as Record<string, unknown>;
      const roles = Array.isArray(e.roles) ? e.roles.map(String) : [];
      const vcard = Array.isArray(e.vcardArray) && Array.isArray(e.vcardArray[1]) ? (e.vcardArray[1] as unknown[]) : [];
      let fn: string | undefined;
      let email: string | undefined;
      for (const prop of vcard) {
        if (!Array.isArray(prop) || prop.length < 4) continue;
        if (prop[0] === "fn" && typeof prop[3] === "string") fn = prop[3];
        if (prop[0] === "email" && typeof prop[3] === "string") email = prop[3];
      }
      if (roles.includes("registrar") && fn && !registrar) registrar = fn;
      if ((roles.includes("registrant") || roles.includes("administrative") || roles.includes("technical")) && fn && !org) org = fn;
      if (roles.includes("abuse") && email && !abuseEmail) abuseEmail = email;
      if (!org && fn) org = fn;
      if (Array.isArray(e.entities)) visit(e.entities);
    }
  };
  visit(entities);
  return { org, abuseEmail, registrar };
}

export function getPhoneProviderStatuses(): PhoneOsintProfile["providerStatuses"] {
  const cfg = serverConfig.phoneOsint;
  return [
    { id: "libphonenumber", name: "libphonenumber-js (E.164)", tier: "free", enabled: true, description: "Normalizare E.164, validare, țară și tip linie." },
    { id: "ancom_pnn", name: "ANCOM PNN (România)", tier: "free", enabled: true, description: "Planul Național de Numerotație RO: operator inițial, județ, blocuri VoIP 037x." },
    { id: "dns_enum_sip_asn", name: "ENUM + SIP DNS + RIPEstat ASN + RDAP + TLS", tier: "free", enabled: true, description: "Infrastructură VoIP, servere SIP, IP→ASN/BGP, Datacenter/Cloud și certificat TLS." },
    { id: "telnyx", name: "Telnyx Number Lookup", tier: "optional_api", enabled: Boolean(cfg.telnyxApiKey), description: "Carrier live, LRN, VoIP, MCC/MNC (TELNYX_API_KEY)." },
    { id: "twilio", name: "Twilio Lookup v2", tier: "optional_api", enabled: Boolean(cfg.twilioAccountSid && cfg.twilioAuthToken), description: "fixedVoip vs nonFixedVoip, carrier, MCC/MNC (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN)." },
    { id: "ipqs", name: "IPQualityScore Phone", tier: "optional_api", enabled: Boolean(cfg.ipqsApiKey), description: "VoIP / virtual / prepaid / scor risc (IPQS_API_KEY)." },
    { id: "portabilitate_ro", name: "Portabilitate RO (ANCOM)", tier: "optional_api", enabled: Boolean(cfg.portabilitateRoApiKey), description: "Operator curent după portare RO (PORTABILITATE_RO_API_KEY)." }
  ];
}

export function parsePhoneOrSip(rawInput: string, defaultCountry: CountryCode = "RO"): PhoneOsintProfile["parsed"] {
  const raw = rawInput.trim();
  if (/^sips?:/i.test(raw)) {
    const isSips = /^sips:/i.test(raw);
    const withoutScheme = raw.replace(/^sips?:/i, "");
    const [addrPart, ...paramParts] = withoutScheme.split(";");
    const params = Object.fromEntries(
      paramParts.map((p) => p.split("=")).filter(([k]) => Boolean(k)).map(([k, v]) => [k.trim().toLowerCase(), (v ?? "").trim().toLowerCase()])
    );
    let sipUser: string | undefined;
    let hostPort = addrPart;
    if (addrPart.includes("@")) {
      const idx = addrPart.lastIndexOf("@");
      sipUser = addrPart.slice(0, idx);
      hostPort = addrPart.slice(idx + 1);
    }
    let sipDomain = hostPort;
    let sipPort: number | undefined;
    const colonIdx = hostPort.lastIndexOf(":");
    if (colonIdx > 0 && !hostPort.includes("]")) {
      const p = Number(hostPort.slice(colonIdx + 1));
      if (Number.isInteger(p) && p > 0 && p <= 65535) {
        sipPort = p;
        sipDomain = hostPort.slice(0, colonIdx);
      }
    }
    return {
      raw,
      normalized: raw.toLowerCase(),
      kind: "sip_uri",
      sipUser: sipUser || undefined,
      sipDomain: sipDomain.replace(/^\[|\]$/g, "").toLowerCase(),
      sipPort,
      sipTransport: params.transport || (isSips ? "tls" : undefined)
    };
  }

  const candidate = raw.replace(/^tel:/i, "").replace(/^00/, "+");
  const parsed = parsePhoneNumberFromString(candidate, defaultCountry);
  if (!parsed) {
    throw new Error(`Număr de telefon sau SIP URI invalid: "${raw}"`);
  }
  return {
    raw,
    normalized: parsed.number,
    kind: "phone",
    e164: parsed.number,
    nationalFormat: parsed.formatNational(),
    internationalFormat: parsed.formatInternational(),
    countryCode: parsed.country,
    countryCallingCode: parsed.countryCallingCode,
    nationalNumber: parsed.nationalNumber,
    isValid: parsed.isValid(),
    isPossible: parsed.isPossible(),
    libLineType: mapLibNumberType(parsed.getType())
  };
}

async function queryOptionalLiveProviders(e164: string): Promise<PhoneOsintProfile["liveProviders"]> {
  const cfg = serverConfig.phoneOsint;
  const timeoutMs = cfg.apiTimeoutMs;
  const tasks: Array<Promise<PhoneOsintProfile["liveProviders"][number]>> = [];

  if (cfg.portabilitateRoApiKey && e164.startsWith("+40")) {
    tasks.push((async () => {
      const t0 = Date.now();
      const national = `0${e164.slice(3)}`;
      const sep = cfg.portabilitateRoUrl.includes("?") ? "&" : "?";
      const { statusCode, json } = await safeFetchJson(`${cfg.portabilitateRoUrl}${sep}number=${encodeURIComponent(national)}`, timeoutMs, {
        Authorization: `Bearer ${cfg.portabilitateRoApiKey}`,
        "X-API-Key": cfg.portabilitateRoApiKey
      });
      if (statusCode < 200 || statusCode >= 300 || !json) {
        return { provider: "portabilitate_ro", enabled: true, ok: false, latencyMs: Date.now() - t0, error: `HTTP ${statusCode}` };
      }
      return {
        provider: "portabilitate_ro",
        enabled: true,
        ok: true,
        latencyMs: Date.now() - t0,
        carrierName: typeof json.current_operator === "string" ? json.current_operator : typeof json.operator === "string" ? json.operator : undefined,
        originalCarrier: typeof json.original_operator === "string" ? json.original_operator : undefined,
        isPorted: typeof json.ported === "boolean" ? json.ported : typeof json.is_ported === "boolean" ? json.is_ported : undefined,
        portedDate: typeof json.ported_date === "string" ? json.ported_date : undefined,
        country: "RO"
      };
    })());
  }

  if (cfg.telnyxApiKey) {
    tasks.push((async () => {
      const t0 = Date.now();
      const { statusCode, json } = await safeFetchJson(`https://api.telnyx.com/v2/number_lookup/${encodeURIComponent(e164)}?type=carrier`, timeoutMs, {
        Authorization: `Bearer ${cfg.telnyxApiKey}`
      });
      const data = json?.data as Record<string, unknown> | undefined;
      if (statusCode < 200 || statusCode >= 300 || !data) {
        return { provider: "telnyx", enabled: true, ok: false, latencyMs: Date.now() - t0, error: `HTTP ${statusCode}` };
      }
      const carrier = (data.carrier as Record<string, unknown>) ?? {};
      const portability = (data.portability as Record<string, unknown>) ?? {};
      const lineType = normalizeLineType(carrier.type ?? portability.line_type);
      return {
        provider: "telnyx",
        enabled: true,
        ok: true,
        latencyMs: Date.now() - t0,
        carrierName: typeof carrier.name === "string" ? carrier.name : typeof portability.spid_carrier_name === "string" ? portability.spid_carrier_name : undefined,
        lineType,
        isVoip: lineType === "voip" || lineType === "fixed_voip" || lineType === "non_fixed_voip",
        isPorted: typeof portability.ported_status === "string" ? portability.ported_status.toLowerCase() === "y" : undefined,
        portedDate: typeof portability.ported_date === "string" ? portability.ported_date : undefined,
        mcc: typeof carrier.mobile_country_code === "string" ? carrier.mobile_country_code : undefined,
        mnc: typeof carrier.mobile_network_code === "string" ? carrier.mobile_network_code : undefined,
        country: typeof data.country_code === "string" ? data.country_code : undefined
      };
    })());
  }

  if (cfg.twilioAccountSid && cfg.twilioAuthToken) {
    tasks.push((async () => {
      const t0 = Date.now();
      const auth = Buffer.from(`${cfg.twilioAccountSid}:${cfg.twilioAuthToken}`).toString("base64");
      const { statusCode, json } = await safeFetchJson(
        `https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(e164)}?Fields=line_type_intelligence`,
        timeoutMs,
        { Authorization: `Basic ${auth}` }
      );
      if (statusCode < 200 || statusCode >= 300 || !json) {
        return { provider: "twilio", enabled: true, ok: false, latencyMs: Date.now() - t0, error: `HTTP ${statusCode}` };
      }
      const lti = (json.line_type_intelligence as Record<string, unknown>) ?? {};
      const lineType = normalizeLineType(lti.type);
      return {
        provider: "twilio",
        enabled: true,
        ok: true,
        latencyMs: Date.now() - t0,
        carrierName: typeof lti.carrier_name === "string" ? lti.carrier_name : undefined,
        lineType,
        isVoip: lineType === "voip" || lineType === "fixed_voip" || lineType === "non_fixed_voip",
        mcc: typeof lti.mobile_country_code === "string" ? lti.mobile_country_code : undefined,
        mnc: typeof lti.mobile_network_code === "string" ? lti.mobile_network_code : undefined,
        country: typeof json.country_code === "string" ? json.country_code : undefined
      };
    })());
  }

  if (cfg.ipqsApiKey) {
    tasks.push((async () => {
      const t0 = Date.now();
      const { statusCode, json } = await safeFetchJson(
        `https://www.ipqualityscore.com/api/json/phone/${encodeURIComponent(cfg.ipqsApiKey)}/${encodeURIComponent(e164)}`,
        timeoutMs
      );
      if (statusCode < 200 || statusCode >= 300 || !json || json.success === false) {
        return { provider: "ipqs", enabled: true, ok: false, latencyMs: Date.now() - t0, error: typeof json?.message === "string" ? json.message : `HTTP ${statusCode}` };
      }
      const lineType = json.VOIP === true ? "voip" : normalizeLineType(json.line_type);
      return {
        provider: "ipqs",
        enabled: true,
        ok: true,
        latencyMs: Date.now() - t0,
        carrierName: typeof json.carrier === "string" && json.carrier ? json.carrier : undefined,
        lineType,
        isVoip: Boolean(json.VOIP),
        mcc: typeof json.mcc === "string" && json.mcc !== "N/A" ? json.mcc : undefined,
        mnc: typeof json.mnc === "string" && json.mnc !== "N/A" ? json.mnc : undefined,
        riskScore: typeof json.fraud_score === "number" ? json.fraud_score : undefined,
        prepaid: typeof json.prepaid === "boolean" ? json.prepaid : undefined,
        active: typeof json.active === "boolean" ? json.active : undefined,
        country: typeof json.country === "string" ? json.country : undefined
      };
    })());
  }

  return Promise.all(tasks);
}

const phoneCache = new Map<string, { expiresAt: number; data: PhoneOsintProfile }>();

export async function collectPhoneOsint(rawQuery: string, defaultCountry: CountryCode = "RO"): Promise<PhoneOsintProfile> {
  const started = Date.now();
  const parsed = parsePhoneOrSip(rawQuery, defaultCountry);
  const cacheKey = `${parsed.kind}:${parsed.normalized}`;
  const ttl = serverConfig.phoneOsint.cacheTtlSeconds;
  if (ttl > 0) {
    const hit = phoneCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return { ...hit.data, cached: true, durationMs: Date.now() - started };
    }
  }

  const timeoutMs = serverConfig.phoneOsint.dnsTimeoutMs;
  const sourcesUsed: string[] = [];
  const warnings: string[] = [];

  let ancom: PhoneOsintProfile["ancom"];
  if (parsed.kind === "phone") {
    sourcesUsed.push("libphonenumber-js");
    if (parsed.countryCode === "RO" && parsed.nationalNumber) {
      ancom = lookupAncomPnn(parsed.nationalNumber);
      sourcesUsed.push("ancom-pnn-local");
    }
  }

  let inspectedDomain = parsed.sipDomain;
  let domainSource: PhoneOsintProfile["dnsInfra"]["domainSource"] = parsed.kind === "sip_uri" ? "sip_uri" : undefined;
  if (!inspectedDomain && ancom?.operatorDomain) {
    inspectedDomain = ancom.operatorDomain;
    domainSource = "operator_reference";
  }

  // ENUM lookup for E.164
  const enumDomain = parsed.e164 ? e164ToEnumDomain(parsed.e164) : undefined;
  const enumRecords: PhoneOsintProfile["dnsInfra"]["enumRecords"] = [];
  if (enumDomain) {
    sourcesUsed.push("dns-enum-e164");
    const naptr = await withTimeout(dns.resolveNaptr(enumDomain), timeoutMs, []);
    for (const r of naptr) {
      const extractedUri = extractEnumUri(r.regexp, r.replacement);
      enumRecords.push({ ...r, extractedUri });
      if (domainSource !== "sip_uri" && extractedUri && /^sips?:/i.test(extractedUri)) {
        const m = extractedUri.match(/@([^:;/?]+)/);
        if (m?.[1]) {
          inspectedDomain = m[1].toLowerCase();
          domainSource = "enum_naptr";
        }
      }
    }
  }

  const srvRecords: PhoneOsintProfile["dnsInfra"]["srvRecords"] = [];
  const naptrRecords: PhoneOsintProfile["dnsInfra"]["naptrRecords"] = [];
  const ucaasTxtHints: string[] = [];
  const hosts: PhoneOsintProfile["dnsInfra"]["hosts"] = [];
  const tlsProbes: PhoneOsintProfile["dnsInfra"]["tlsProbes"] = [];
  let domainRegistration: PhoneOsintProfile["dnsInfra"]["domainRegistration"];

  const liveProvidersPromise = parsed.e164 ? queryOptionalLiveProviders(parsed.e164) : Promise.resolve([]);

  if (inspectedDomain) {
    sourcesUsed.push("dns-sip-discovery", "rdap");
    const srvQueries = [
      { qname: `_sips._tcp.${inspectedDomain}`, protocol: "sips-tcp" },
      { qname: `_sip._tcp.${inspectedDomain}`, protocol: "sip-tcp" },
      { qname: `_sip._udp.${inspectedDomain}`, protocol: "sip-udp" },
      { qname: `_turn._udp.${inspectedDomain}`, protocol: "turn-udp" },
      { qname: `_stun._udp.${inspectedDomain}`, protocol: "stun-udp" }
    ];

    const [srvRes, domNaptr, txtRes, domRdapRes] = await Promise.all([
      Promise.all(srvQueries.map(async (q) => ({ q, recs: await withTimeout(dns.resolveSrv(q.qname), timeoutMs, []) }))),
      withTimeout(dns.resolveNaptr(inspectedDomain), timeoutMs, []),
      withTimeout(dns.resolveTxt(inspectedDomain), timeoutMs, [] as string[][]),
      safeFetchJson(`https://rdap.org/domain/${encodeURIComponent(inspectedDomain)}`, timeoutMs)
    ]);

    if (domRdapRes.json) {
      const ent = extractRdapEntity(domRdapRes.json);
      const ns = Array.isArray(domRdapRes.json.nameservers)
        ? domRdapRes.json.nameservers.map((n) => (n && typeof n === "object" && typeof (n as Record<string, unknown>).ldhName === "string" ? String((n as Record<string, unknown>).ldhName) : "")).filter(Boolean)
        : undefined;
      domainRegistration = {
        domain: inspectedDomain,
        registrar: ent.registrar || ent.org,
        nameservers: ns
      };
    }

    for (const { q, recs } of srvRes) {
      for (const r of recs) {
        srvRecords.push({ service: q.qname, protocol: q.protocol, host: r.name.replace(/\.$/, ""), port: r.port, priority: r.priority, weight: r.weight });
      }
    }
    for (const r of domNaptr) {
      if (/sip|e2u/i.test(r.service)) {
        naptrRecords.push({ ...r, extractedUri: extractEnumUri(r.regexp, r.replacement) });
      }
    }
    const joinedTxt = txtRes.map((p) => p.join("")).join("\n");
    const seenHints = new Set<string>();
    for (const { pattern, label } of UCAAS_TXT_PATTERNS) {
      if (pattern.test(joinedTxt) && !seenHints.has(label)) {
        seenHints.add(label);
        ucaasTxtHints.push(label);
      }
    }

    const targetHosts = new Set<string>();
    for (const s of srvRecords) if (s.host && s.host !== ".") targetHosts.add(s.host);
    if (targetHosts.size === 0 || domainSource === "sip_uri") targetHosts.add(inspectedDomain);

    const ipToHost = new Map<string, string>();
    await Promise.all(
      Array.from(targetHosts).slice(0, 6).map(async (host) => {
        const [v4, v6] = await Promise.all([
          withTimeout(dns.resolve4(host), timeoutMs, [] as string[]),
          withTimeout(dns.resolve6(host), timeoutMs, [] as string[])
        ]);
        for (const ip of [...v4.slice(0, 2), ...v6.slice(0, 1)]) {
          if (!ipToHost.has(ip)) ipToHost.set(ip, host);
        }
      })
    );

    const enriched = await Promise.all(
      Array.from(ipToHost.entries()).slice(0, 6).map(async ([ip, sourceHost]) => {
        const [ptr, netRes, rdapRes] = await Promise.all([
          withTimeout(dns.reverse(ip), timeoutMs, [] as string[]),
          safeFetchJson(`https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}`, timeoutMs),
          safeFetchJson(`https://rdap.org/ip/${encodeURIComponent(ip)}`, timeoutMs)
        ]);
        let asn: string | undefined;
        let bgpPrefix: string | undefined;
        let asnHolder: string | undefined;
        const netData = netRes.json?.data as Record<string, unknown> | undefined;
        if (netData) {
          if (typeof netData.prefix === "string") bgpPrefix = netData.prefix;
          if (Array.isArray(netData.asns) && netData.asns.length > 0) asn = `AS${String(netData.asns[0]).replace(/^AS/i, "")}`;
        }
        if (asn) {
          const asRes = await safeFetchJson(`https://stat.ripe.net/data/as-overview/data.json?resource=${encodeURIComponent(asn)}`, timeoutMs);
          const asData = asRes.json?.data as Record<string, unknown> | undefined;
          if (asData && typeof asData.holder === "string") asnHolder = asData.holder;
        }
        const rdapEnt = rdapRes.json ? extractRdapEntity(rdapRes.json) : {};
        const rdapNetName = typeof rdapRes.json?.name === "string" ? rdapRes.json.name : undefined;
        const country = typeof rdapRes.json?.country === "string" ? rdapRes.json.country : undefined;
        const { category, vendor } = classifyPhoneInfra([asnHolder, rdapNetName, rdapEnt.org, ...ptr].filter(Boolean).join(" "));
        return {
          ip,
          version: (net.isIPv6(ip) ? 6 : 4) as 4 | 6,
          sourceHost,
          ptr,
          asn,
          asnHolder,
          bgpPrefix,
          country,
          rdapNetName,
          rdapOrg: rdapEnt.org,
          rdapHandle: typeof rdapRes.json?.handle === "string" ? rdapRes.json.handle : undefined,
          rdapAbuseEmail: rdapEnt.abuseEmail,
          infraCategory: category,
          matchedVendor: vendor
        };
      })
    );
    hosts.push(...enriched);
    if (hosts.length > 0) sourcesUsed.push("ripestat-asn");

    const sipsTargets = srvRecords.filter((s) => s.protocol === "sips-tcp").slice(0, 2);
    const probed = await Promise.all(sipsTargets.map((t) => passiveTlsProbe(t.host, t.port, serverConfig.phoneOsint.tlsTimeoutMs)));
    for (const p of probed) if (p) tlsProbes.push(p);
    if (tlsProbes.length > 0) sourcesUsed.push("sip-tls-probe");
  }

  const liveProviders = await liveProvidersPromise;
  for (const lp of liveProviders) {
    if (lp.ok) sourcesUsed.push(`api-${lp.provider}`);
    else if (lp.error) warnings.push(`Provider ${lp.provider}: ${lp.error}`);
  }

  // Summary correlation
  const isDirectInfra = domainSource !== "operator_reference";
  const vendors = new Set<string>();
  for (const h of hosts) if (h.matchedVendor) vendors.add(h.matchedVendor);
  if (isDirectInfra) for (const hint of ucaasTxtHints) vendors.add(hint);

  const okLive = liveProviders.filter((p) => p.ok);
  const livePort = okLive.find((p) => p.provider === "portabilitate_ro");
  const liveTwilio = okLive.find((p) => p.provider === "twilio");
  const liveTelnyx = okLive.find((p) => p.provider === "telnyx");
  const liveIpqs = okLive.find((p) => p.provider === "ipqs");

  const lineType: PhoneLineTypeCategory =
    liveTwilio?.lineType && liveTwilio.lineType !== "unknown"
      ? liveTwilio.lineType
      : liveTelnyx?.lineType && liveTelnyx.lineType !== "unknown"
        ? liveTelnyx.lineType
        : liveIpqs?.lineType && liveIpqs.lineType !== "unknown"
          ? liveIpqs.lineType
          : ancom?.isNomadicVoip
            ? "voip"
            : parsed.kind === "sip_uri"
              ? "voip"
              : parsed.libLineType ?? "unknown";

  const originalAllocator = livePort?.originalCarrier ?? ancom?.originalOperator;
  const liveCarrier = livePort?.carrierName ?? liveTwilio?.carrierName ?? liveTelnyx?.carrierName ?? liveIpqs?.carrierName;
  const currentProvider =
    liveCarrier ??
    (parsed.kind === "phone" ? originalAllocator : undefined) ??
    (hosts[0]?.asnHolder ? `${hosts[0].asnHolder}${hosts[0].asn ? ` (${hosts[0].asn})` : ""}` : undefined) ??
    originalAllocator ??
    "Necunoscut (doar surse gratuite disponibile)";

  const isPorted = typeof livePort?.isPorted === "boolean" ? livePort.isPorted : typeof liveTelnyx?.isPorted === "boolean" ? liveTelnyx.isPorted : null;
  const liveConfirmsVoip = okLive.some((p) => p.isVoip === true);
  const hasSipRecords = isDirectInfra && (srvRecords.length > 0 || enumRecords.length > 0);
  const hasCpaasOrCloud = isDirectInfra && hosts.some((h) => ["cpaas_voip", "cloud_hyperscaler", "hosting_datacenter"].includes(h.infraCategory));

  let voipConfidence: PhoneOsintProfile["summary"]["voipConfidence"] = "low";
  if (liveConfirmsVoip || lineType === "fixed_voip" || lineType === "non_fixed_voip" || parsed.kind === "sip_uri") voipConfidence = "confirmed";
  else if (ancom?.isNomadicVoip || (hasSipRecords && hasCpaasOrCloud) || parsed.libLineType === "voip") voipConfidence = "high";
  else if (ancom?.voipLikelihood === "medium" || hasSipRecords || (isDirectInfra && ucaasTxtHints.length > 0)) voipConfidence = "medium";

  const primaryHost = hosts[0];
  const primaryInfrastructure = primaryHost
    ? [primaryHost.asn, primaryHost.asnHolder || primaryHost.rdapOrg || primaryHost.rdapNetName, primaryHost.country ? `[${primaryHost.country}]` : undefined].filter(Boolean).join(" · ")
    : undefined;

  const highlights: string[] = [];
  if (ancom?.matched) highlights.push(`ANCOM PNN (${ancom.prefix}): ${ancom.originalOperator}${ancom.region ? ` — ${ancom.region}` : ""}.`);
  if (isPorted === true) highlights.push(`Număr PORTAT: operator curent ${currentProvider} (alocator inițial: ${originalAllocator ?? "N/A"}).`);
  else if (isPorted === null && parsed.countryCode === "RO" && okLive.length === 0) highlights.push("Portabilitatea live (operator curent vs. inițial) necesită cheie API opțională (.env) sau verificare pe portabilitate.ro.");
  if (enumRecords.length > 0) highlights.push(`ENUM (e164.arpa): ${enumRecords.length} înregistrări NAPTR.`);
  if (srvRecords.length > 0) highlights.push(`Infrastructură SIP descoperită (${srvRecords.length} înregistrări SRV pe ${inspectedDomain}).`);
  if (primaryInfrastructure) highlights.push(`${domainSource === "operator_reference" ? `Rețea de referință alocator (${inspectedDomain})` : "Infrastructură IP/ASN"}: ${primaryInfrastructure}.`);
  if (tlsProbes[0]) highlights.push(`Certificat TLS SIP (${tlsProbes[0].host}:${tlsProbes[0].port}): CN=${tlsProbes[0].subjectCn ?? "N/A"}, Issuer=${tlsProbes[0].issuer ?? "N/A"}.`);

  const report: PhoneOsintProfile = {
    query: rawQuery.trim(),
    queriedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    cached: false,
    parsed,
    summary: {
      headline: parsed.kind === "phone" ? `${parsed.internationalFormat ?? parsed.normalized} — ${currentProvider}` : `${parsed.normalized} — ${primaryInfrastructure ?? currentProvider}`,
      lineType,
      isVoipSuspected: ["confirmed", "high", "medium"].includes(voipConfidence),
      voipConfidence,
      currentProvider,
      originalAllocator,
      isPorted,
      mcc: liveTwilio?.mcc ?? liveTelnyx?.mcc ?? liveIpqs?.mcc,
      mnc: liveTwilio?.mnc ?? liveTelnyx?.mnc ?? liveIpqs?.mnc,
      primaryInfrastructure,
      infraCategory: primaryHost?.infraCategory ?? "unknown",
      detectedVendors: Array.from(vendors),
      highlights
    },
    ancom,
    dnsInfra: {
      enumDomain,
      enumRecords,
      inspectedDomain,
      domainSource,
      domainRegistration,
      srvRecords,
      naptrRecords,
      ucaasTxtHints,
      hosts,
      tlsProbes,
      warnings: []
    },
    liveProviders,
    providerStatuses: getPhoneProviderStatuses(),
    sourcesUsed,
    warnings
  };

  if (ttl > 0) phoneCache.set(cacheKey, { expiresAt: Date.now() + ttl * 1000, data: report });
  return report;
}
