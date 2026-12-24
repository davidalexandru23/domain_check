import { describe, expect, it } from "vitest";
import { isPhoneLikeInput, normalizeTarget, parseTargetContext } from "../server/utils.js";
import { classifyPhoneInfra, e164ToEnumDomain, extractEnumUri, lookupAncomPnn, parsePhoneOrSip } from "../server/modules/phoneOsint.js";

describe("Domain ASM — Unified search bar target detection", () => {
  it("detects phone numbers and SIP URIs without breaking domains, IPs, emails, or handles", () => {
    expect(parseTargetContext("0722123456").type).toBe("phone");
    expect(parseTargetContext("+40 374 123 456").type).toBe("phone");
    expect(parseTargetContext("sip:office@sip2sip.info").type).toBe("phone");
    expect(parseTargetContext("interportgaz.ro").type).toBe("domain");
    expect(parseTargetContext("1.1.1.1").type).toBe("ip");
    expect(parseTargetContext("contact@interportgaz.ro").type).toBe("email");
    expect(parseTargetContext("@torvalds").type).toBe("handle");
    expect(parseTargetContext("torvalds").type).toBe("handle");
    expect(isPhoneLikeInput("1.1.1.1")).toBe(false);
    expect(normalizeTarget("sip:Office@Sip2Sip.Info:5061")).toBe("sip:office@sip2sip.info:5061");
  });
});

describe("Domain ASM — Phone & VoIP OSINT helpers", () => {
  it("parses RO phone numbers and SIP URIs", () => {
    const ro = parsePhoneOrSip("0722 123 456");
    expect(ro.kind).toBe("phone");
    expect(ro.e164).toBe("+40722123456");
    expect(ro.countryCode).toBe("RO");

    const sip = parsePhoneOrSip("sips:pbx@voice.example.ro:5061;transport=tls");
    expect(sip.kind).toBe("sip_uri");
    expect(sip.sipDomain).toBe("voice.example.ro");
    expect(sip.sipPort).toBe(5061);
  });

  it("identifies ANCOM PNN blocks and VoIP nomadic 037x", () => {
    const voip = lookupAncomPnn("374123456");
    expect(voip.isNomadicVoip).toBe(true);
    expect(voip.voipLikelihood).toBe("high");
    expect(voip.prefix).toBe("0374");

    const digi = lookupAncomPnn("314012345");
    expect(digi.region).toBe("București / Ilfov");
    expect(digi.originalOperator).toContain("Digi");
  });

  it("converts E.164 to ENUM and classifies telecom/cloud/CPaaS infra", () => {
    expect(e164ToEnumDomain("+40374123456")).toBe("6.5.4.3.2.1.4.7.3.0.4.e164.arpa");
    expect(extractEnumUri("!^.*$!sip:info@pbx.ro!", "")).toBe("sip:info@pbx.ro");
    expect(classifyPhoneInfra("TWILIO - Twilio, Inc.").category).toBe("cpaas_voip");
    expect(classifyPhoneInfra("LEASEWEB-DE-FRA-10").category).toBe("hosting_datacenter");
    expect(classifyPhoneInfra("DIGI-RO DIGI ROMANIA S.A.").category).toBe("telecom_isp");
  });
});
