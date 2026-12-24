import React, { useState } from "react";
import {
  BookOpen,
  Shield,
  Server,
  Activity,
  Mail,
  AlertTriangle,
  Info,
  Network,
  Radar,
  CheckCircle,
  ChevronDown,
  Menu,
  X,
  HelpCircle,
  Layers,
  KeyRound
} from "lucide-react";

export function Documentation({ onClose }: { onClose: () => void }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { id: "cautari", label: "1. Prezentare & Tipuri de căutări" },
    { id: "hosting", label: "2. Hosting, RIPE & Legături conexe" },
    { id: "ip-threat", label: "3. Analiză IP & Activitate malițioasă" },
    { id: "subdomenii", label: "4. Subdomenii, Arhivă Web & Istoric" },
    { id: "email", label: "5. Analiză Email & Handle" },
    { id: "graf-export", label: "6. Graf 2D, Corelații, Diff & Export" },
    { id: "motor", label: "7. Motorul de corelare a dovezilor" },
    { id: "clasificari", label: "8. Clasificări & Interpretare" },
    { id: "scenarii", label: "9. Scenarii frecvente & Principii" },
    { id: "env", label: "10. Configurare .env & Chei API" },
    { id: "limitari", label: "11. Limitări tehnice" },
    { id: "glosar", label: "12. Glosar de termeni" }
  ];

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
      const details = el.querySelector("details");
      if (details && !details.open) details.open = true;
    }
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-panel">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-panel border-b border-line px-4 py-3 flex justify-between items-center shadow-lg">
        <div>
          <h1 className="text-lg md:text-xl font-bold flex items-center gap-2 text-ink">
            <BookOpen className="text-cyanx shrink-0" /> Documentație Domain ASM
          </h1>
          <p className="text-xs text-muted hidden md:block mt-0.5">
            Ghid complet pentru utilizarea platformei, interpretarea rezultatelor și configurarea variabilelor opționale din .env.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="lg:hidden text-muted hover:text-ink">
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-panel2 border border-line rounded hover:bg-panel3 text-sm font-semibold text-ink transition-colors"
          >
            Înapoi la scanare
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden relative">
        {/* Table of Contents */}
        <div
          className={`absolute inset-0 z-40 bg-panel lg:static lg:block lg:w-64 border-r border-line overflow-y-auto p-4 transition-transform duration-300 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="lg:hidden flex justify-between items-center mb-5">
            <h3 className="font-bold text-cyanx">Cuprins</h3>
            <button onClick={() => setMobileMenuOpen(false)} className="text-muted">
              <X size={20} />
            </button>
          </div>
          <ul className="space-y-1 pb-10">
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => scrollTo(item.id)}
                  className="text-left w-full px-2.5 py-2 text-xs text-muted hover:text-ink hover:bg-panel2 rounded transition-colors"
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 scroll-smooth">
          <div className="max-w-4xl mx-auto space-y-5 pb-20">
            {/* 1. PREZENTARE & TIPURI DE CAUTARI */}
            <div id="cautari" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-cyanx/40" open>
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2 text-cyanx">
                    <Radar size={18} /> 1. Prezentare generală & Tipuri de căutări
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-3">
                  <p>
                    <strong className="text-ink">Domain ASM</strong> analizează și corelează date publice despre domenii, adrese IP, adrese de email,
                    conturi publice (<code>@handle</code>) și numere de telefon. Toate sursele externe independente sunt interogate în paralel,
                    iar aplicația funcționează integral cu surse gratuite, fără chei API obligatorii.
                  </p>
                  <p>Bara principală recunoaște automat formatul țintei introduse și rulează fluxul potrivit:</p>
                  <div className="grid md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded bg-panel border border-line space-y-1">
                      <div className="font-semibold text-cyanx">Domeniu (ex: interportgaz.ro)</div>
                      <p>
                        Rulează analiza completă: WHOIS / RDAP, DNS extins (A, AAAA, NS, MX, TXT, SPF, CNAME, SOA), descoperire subdomenii din
                        6 surse, HTTP / TLS, analiză RIPE și hosting, BGP Upstreams, Wayback Machine, fișiere standard, istoric DNS / MX /
                        certificate și legături conexe.
                      </p>
                    </div>
                    <div className="p-3 rounded bg-panel border border-line space-y-1">
                      <div className="font-semibold text-cyanx">Adresă IP (ex: 93.122.250.222, 1.1.1.1)</div>
                      <p>
                        Rulează analiza dedicată de rețea: tip de utilizare (Rețea mobilă APN / CGNAT / PAT, ISP rezidențial, VPN / Proxy, CDN,
                        VPS / Datacenter), consens geolocație din 3 surse (IP-API, ipinfo.io, ipwho.is), detalii bloc RIPE, verificare FCrDNS,
                        reputație malițioasă din 9 surse, Shodan InternetDB, Reverse IP și Passive DNS istoric.
                      </p>
                    </div>
                    <div className="p-3 rounded bg-panel border border-line space-y-1">
                      <div className="font-semibold text-cyanx">Adresă Email (ex: contact@domeniu.ro)</div>
                      <p>
                        Rulează fluxul orientat pe email: clasificare adresă (personală, de rol, webmail gratuit sau temporară), Gravatar, chei
                        publice PGP, breșe XposedOrNot, căutare pe handle, politici SPF / DMARC / DKIM / BIMI / MTA-STS / TLS-RPT, atribuire
                        servere MX și istoric MX.
                      </p>
                    </div>
                    <div className="p-3 rounded bg-panel border border-line space-y-1">
                      <div className="font-semibold text-cyanx">Handle (@username) & Telefon (+40...)</div>
                      <p>
                        <strong className="text-ink">@handle:</strong> verifică în paralel prezența pe 8 platforme publice (GitHub, GitLab,
                        Reddit, Hacker News, Dev.to, Keybase, DockerHub, npm).
                        <br />
                        <strong className="text-ink">Telefon:</strong> analiză tehnică telecom / VoIP (operator, prefix, validare și portabilitate).
                      </p>
                    </div>
                  </div>
                  <div className="bg-panel p-3 rounded border border-line text-xs space-y-1.5">
                    <div>
                      <strong className="text-ink">Pornire rapidă:</strong> apasă <code className="text-cyanx">Enter</code> în bara de căutare
                      sau butonul <em>Pornește scanarea</em>.
                    </div>
                    <div>
                      <strong className="text-ink">Navigare directă între rezultate:</strong> poți da click pe orice IP, subdomeniu, server MX,
                      domeniu din Reverse IP / Reverse NS / TLS SAN / CSP sau adresă de email pentru a porni imediat o analiză dedicată pe acea
                      entitate.
                    </div>
                    <div>
                      <strong className="text-ink">Istoric local (IndexedDB):</strong> scanările rămân salvate local în browser. Poți selecta
                      și copia direct criteriul, poți șterge intrări individuale sau poți folosi butonul <strong>Ștergere căutări</strong> pentru
                      a goli complet istoricul și a elibera memoria.
                    </div>
                  </div>
                </div>
              </details>
            </div>

            {/* 2. HOSTING, RIPE & LEGATURI CONEXE */}
            <div id="hosting" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Server className="text-cyanx" size={18} /> 2. Analiză Hosting, RIPE & Legături conexe
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-3">
                  <p>
                    Secțiunea <strong className="text-ink">Analiză Hosting, Operator & Lanț Fizic</strong> separă clar proprietarul blocului
                    IP, furnizorul de găzduire, serverul fizic și operatorul tehnic (agenția) care administrează site-ul:
                  </p>
                  <ul className="list-disc pl-5 space-y-2 text-xs">
                    <li>
                      <strong className="text-ink">Alocare RIPEstat și relația de hosting:</strong> extrage <code>inetnum</code>,{" "}
                      <code>netname</code>, <code>status</code> (de exemplu <code>ASSIGNED PI</code> față de <code>ASSIGNED PA</code>),{" "}
                      <code>mnt-by</code>, <code>org</code> și <code>abuse-mailbox</code>. Pe baza lor clasifică infrastructura în:{" "}
                      <strong>Infrastructură In-House / Proprie</strong>, <strong>Reseller / Sub-alocare</strong>,{" "}
                      <strong>Furnizor Direct (VPS / Dedicat)</strong>, <strong>Shared Hosting</strong> sau <strong>CDN / Proxy Edge</strong>.
                    </li>
                    <li>
                      <strong className="text-ink">Panou de administrare și nume fizic de server:</strong> detectează pasiv panouri precum{" "}
                      <code>cPanel / WHM</code>, <code>Plesk</code>, <code>DirectAdmin</code>, <code>HestiaCP</code>, <code>Proxmox VE</code>,{" "}
                      <code>Portainer</code> sau platforme <code>Managed PaaS</code> (din porturile InternetDB, subdomenii de serviciu și headere
                      HTTP) și extrage numele fizic al serverului din PTR, certificatul TLS sau SOA.
                    </li>
                    <li>
                      <strong className="text-ink">Amprentă Operator / Agenție:</strong> extrage administratorul zonei DNS (<code>SOA hostmaster</code>),
                      tema WordPress, etichetele <code>&lt;meta generator/author&gt;</code>, creditele din footer și <code>/humans.txt</code>.
                    </li>
                    <li>
                      <strong className="text-ink">BGP Upstreams & Datacentere fizice:</strong> traduce ASN-urile de transit în nume reale de
                      operatori (de exemplu Digi, M247, Voxility, Cogent, Lumen) și afișează datacenter-ele și punctele IXP din PeeringDB.
                    </li>
                    <li>
                      <strong className="text-ink">Legături conexe (grupate pe tab-uri):</strong>
                      <ul className="list-disc pl-5 mt-1 space-y-1">
                        <li>
                          <strong>Reverse NS:</strong> pentru nameservere proprii (excluzând furnizorii masivi gen Cloudflare sau AWS), listează
                          celelalte domenii găzduite pe același nameserver.
                        </li>
                        <li>
                          <strong>TLS SAN Co-Hosting:</strong> alte domenii incluse pe același certificat SSL.
                        </li>
                        <li>
                          <strong>Domenii CSP:</strong> API-uri, portaluri și servicii cloud autorizate în header-ul{" "}
                          <code>Content-Security-Policy</code>.
                        </li>
                        <li>
                          <strong>ads.txt Publishers:</strong> ID-uri de publisher și rețele media asociate domeniului.
                        </li>
                      </ul>
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 3. ANALIZA IP & ACTIVITATE MALITIOASA */}
            <div id="ip-threat" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Shield className="text-cyanx" size={18} /> 3. Analiză detaliată IP & Activitate malițioasă
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-3">
                  <p>
                    Atât la căutarea directă a unui IP, cât și pentru IP-urile principale ale unui domeniu, platforma agregă în paralel date de
                    rețea, geolocație și reputație:
                  </p>
                  <ul className="list-disc pl-5 space-y-2 text-xs">
                    <li>
                      <strong className="text-ink">Clasificare precisă a tipului de IP:</strong> separă <strong>Rețea Mobilă (APN / CGNAT / PAT)</strong>{" "}
                      (de exemplu pool-uri de date mobile Orange, Vodafone sau Digi), <strong>ISP Rezidențial / Broadband</strong>,{" "}
                      <strong>VPN / Proxy</strong>, <strong>CDN Anycast</strong>, <strong>Shared Hosting</strong> și{" "}
                      <strong>Server Datacenter / VPS</strong>.
                    </li>
                    <li>
                      <strong className="text-ink">Consens geolocație din 3 surse:</strong> compară rezultatele din <code>IP-API</code>,{" "}
                      <code>ipinfo.io</code> și <code>ipwho.is</code>, afișând consensul, fusul orar, codul poștal, coordonatele GPS și link-uri
                      directe către OpenStreetMap și Google Maps. Pe rețele mobile sau ISP rezidențiale, locația indică gateway-ul operatorului,
                      nu poziția exactă a utilizatorului.
                    </li>
                    <li>
                      <strong className="text-ink">Anatomia blocului RIPE & FCrDNS:</strong> calculează dimensiunea blocului CIDR (de exemplu{" "}
                      <code>/18</code> = 16.384 adrese) și intervalul complet, compară sub-alocarea RIPE cu ruta BGP anunțată și verifică{" "}
                      <strong>FCrDNS</strong> (dacă hostname-ul din PTR se rezolvă înapoi în același IP).
                    </li>
                    <li>
                      <strong className="text-ink">Reputație și activitate malițioasă (scor 0–100):</strong>
                      <ul className="list-disc pl-5 mt-1 space-y-1">
                        <li>
                          <strong>5 liste publice de amenințări păstrate în memorie</strong> (actualizate automat la 6 ore, fără limite de
                          interogare): <code>Spamhaus DROP</code> (CIDR), <code>Blocklist.de</code>, <code>CINS Army</code>,{" "}
                          <code>EmergingThreats Compromised</code> și <code>Abuse.ch Feodo C2</code>.
                        </li>
                        <li>
                          <strong>Surse live gratuite:</strong> <code>GreyNoise Community</code> (clasificare malițios, scanner activ sau serviciu
                          legitim RIOT), <code>StopForumSpam</code>, <code>SANS ISC DShield</code> și <code>Shodan InternetDB</code> (porturi
                          pasive, software CPE, etichete și CVE-uri).
                        </li>
                        <li>
                          <strong>DNSBL & Tor:</strong> verificare paralelă pe 7 liste RBL (Spamhaus ZEN, CBL Abuseat, SpamCop, Barracuda, SORBS,
                          UCEPROTECT, s5h), detectare <code>Tor Exit Node</code> și validare <code>RPKI ROA</code>.
                        </li>
                      </ul>
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 4. SUBDOMENII, ARHIVA WEB & ISTORIC */}
            <div id="subdomenii" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Network className="text-cyanx" size={18} /> 4. Subdomenii, Arhivă Web & Istoric DNS / MX / Certificate
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-2.5 text-xs">
                  <ul className="list-disc pl-5 space-y-2">
                    <li>
                      <strong className="text-ink">Descoperire subdomenii din 6 surse în paralel:</strong> Certificate Transparency (
                      <code>crt.sh</code> și <code>CertSpotter</code>), <code>AlienVault OTX</code>, <code>AnubisDB</code>,{" "}
                      <code>HackerTarget</code>, istoricul DNS și o listă extinsă de ~60 de subdomenii uzuale (<code>cpanel</code>,{" "}
                      <code>webmail</code>, <code>vpn</code>, <code>portal</code>, <code>api</code>, <code>staging</code> etc.).
                    </li>
                    <li>
                      <strong className="text-ink">Analiză și filtrare subdomenii:</strong> pentru fiecare subdomeniu se rezolvă <code>A</code> și{" "}
                      <code>CNAME</code>, se atribuie categoria (Web, Email, Admin/Panel, API/Dev, VPN, CDN), se face o verificare HTTP rapidă și
                      se evidențiază subdomeniile <strong>Non-CDN / Direct</strong> sau potențialele <strong>Dangling CNAME</strong>.
                    </li>
                    <li>
                      <strong className="text-ink">Istoric DNS, MX și Certificate pe mai mulți ani:</strong> reunește și deduplică rezultatele din{" "}
                      <code>DNS Live</code>, <code>Mnemonic</code> (domeniu exact și subdomenii), <code>Robtex</code> (domeniu principal plus{" "}
                      <code>mail.</code>, <code>webmail.</code>, <code>cpanel.</code>, <code>ftp.</code>, <code>www.</code>) și{" "}
                      <code>crt.sh</code> (grupat pe emitent, SAN și an, pentru a păstra întreaga cronologie). Tabelul include filtre rapide pe tip
                      și afișează intervalul istoric descoperit.
                    </li>
                    <li>
                      <strong className="text-ink">Arhivă Web și servicii terțe:</strong> prima și ultima captură din <code>Wayback Machine</code>,
                      analiza fișierelor <code>security.txt</code>, <code>robots.txt</code> și <code>sitemap.xml</code>, plus identificarea
                      procesatorilor de plăți (Netopia, Stripe, PayU, EuPlătesc), a platformelor Chat/CRM și a codurilor de Analytics/Tracking.
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 5. ANALIZA EMAIL & HANDLE */}
            <div id="email" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Mail className="text-cyanx" size={18} /> 5. Analiză Email & Handle
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-2.5 text-xs">
                  <ul className="list-disc pl-5 space-y-2">
                    <li>
                      <strong className="text-ink">Clasificarea adresei de email:</strong> stabilește automat dacă adresa este{" "}
                      <code>Personală / Corporate</code>, <code>Adresă de rol</code> (de exemplu <code>office@</code>, <code>contact@</code>,{" "}
                      <code>admin@</code>), <code>Webmail gratuit</code> sau <code>Email temporar (Disposable)</code>.
                    </li>
                    <li>
                      <strong className="text-ink">Identitate publică și breșe:</strong> verifică în paralel <code>Gravatar</code> (nume, avatar,
                      locație), <code>PGP Keyservers</code> (chei publice și adrese de email asociate), <code>XposedOrNot</code> (breșe publice
                      cunoscute, fără parole) și prezența pe 8 platforme publice pentru numele de utilizator (<code>GitHub</code>,{" "}
                      <code>GitLab</code>, <code>Reddit</code>, <code>Hacker News</code>, <code>Dev.to</code>, <code>Keybase</code>,{" "}
                      <code>DockerHub</code>, <code>npm</code>).
                    </li>
                    <li>
                      <strong className="text-ink">Securitatea serviciului de email:</strong> verifică <code>SPF</code> (cu extragerea
                      mecanismelor <code>include:</code> și a adreselor <code>ip4:</code>), <code>DMARC</code>, <code>DKIM</code> (selectori
                      uzuali), <code>BIMI</code> (cu afișarea logo-ului SVG oficial), <code>MTA-STS</code> și <code>TLS-RPT</code>.
                    </li>
                    <li>
                      <strong className="text-ink">Separarea față de analiza Web:</strong> pentru un domeniu, toate datele de email sunt grupate
                      într-o secțiune separată (<em>Serviciu Email & Securitate</em>); pentru o adresă de email, acestea sunt aduse în prim-plan.
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 6. GRAF 2D, CORELATII, DIFF & EXPORT */}
            <div id="graf-export" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Layers className="text-cyanx" size={18} /> 6. Diagramă 2D, Corelații locale, Comparație & Export
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-2.5 text-xs">
                  <ul className="list-disc pl-5 space-y-2">
                    <li>
                      <strong className="text-ink">Diagrama de relații 2D:</strong> oferă o vedere rapidă a legăturilor dintre țintă, entitate /
                      CUI, strat CDN, IP origin, furnizor de hosting, servere MX și profiluri publice. Nodurile marcate permit deschiderea unei
                      analize noi printr-un simplu click.
                    </li>
                    <li>
                      <strong className="text-ink">Corelații automate din istoricul local:</strong> verifică scanările salvate în browser și
                      semnalează legături reale bazate pe: <strong>IP dedicat comun</strong> (excluzând automat CDN-urile, serverele MX publice
                      Google/Microsoft și serverele de shared hosting cu foarte multe domenii), <strong>CUI / CIF identic</strong>,{" "}
                      <strong>Tracking ID comun (GTM / GA4)</strong>, <strong>email de contact corporate</strong>,{" "}
                      <strong>nameserver propriu comun</strong>, <strong>admin DNS (SOA) comun</strong>, <strong>Publisher ID din ads.txt</strong>{" "}
                      și <strong>certificat SSL partajat (SAN)</strong>.
                    </li>
                    <li>
                      <strong className="text-ink">Comparație în timp (Diff):</strong> atunci când aceeași țintă a fost scanată de mai multe ori,
                      butonul <em>Compară cu scanarea anterioară</em> afișează diferențele pe IP-uri, înregistrări MX și porturi deschise.
                    </li>
                    <li>
                      <strong className="text-ink">Export raport:</strong> poți descărca raportul în format <strong>Markdown (.md)</strong>, îl
                      poți tipări / salva ca <strong>PDF</strong> (cu layout dedicat de print) sau poți inspecta secțiunea colapsabilă cu{" "}
                      <strong>Date JSON brute</strong>.
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 7. MOTORUL DE CORELARE A DOVEZILOR */}
            <div id="motor" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Activity className="text-cyanx" size={18} /> 7. Cum funcționează motorul de corelare a dovezilor
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-3">
                  <p>
                    Sistemul nu tratează o singură observație ca adevăr absolut. O înregistrare DNS <code>A</code>, un certificat TLS, un ASN sau
                    un <code>PTR</code> sunt semnale individuale care se corelează pentru a construi concluzia finală.
                  </p>
                  <div className="grid md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded bg-panel border border-greenx/30">
                      <div className="font-bold text-greenx mb-1">SUSȚINE</div>
                      <p>
                        Semnal tehnic care confirmă asocierea (de exemplu: IP prezent în DNS, certificat TLS cu domeniul în SAN, răspuns HTTP cu
                        titlul corect, PTR potrivit).
                      </p>
                    </div>
                    <div className="p-3 rounded bg-panel border border-redx/30">
                      <div className="font-bold text-redx mb-1">CONTRADICE</div>
                      <p>
                        Semnal care infirmă rolul de server origin direct (de exemplu: headere și ASN de CDN/WAF, server exclusiv de email MX fără
                        servicii web).
                      </p>
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <div className="font-bold text-ink mb-1">NEUTRU</div>
                      <p>
                        Observație fără concluzie decisivă (de exemplu: timeout HTTP cauzat de firewall sau lipsa unui PTR). Un semnal neutru nu
                        penalizează automat candidatul.
                      </p>
                    </div>
                  </div>
                  <p className="text-xs">
                    <strong className="text-ink">Puterea dovezii vs. Nivelul de încredere:</strong> fiecare semnal individual are o putere
                    (<em>Puternic</em>, <em>Mediu</em>, <em>Slab</em>), în timp ce <em>Nivelul de încredere</em> (Ridicat, Mediu, Scăzut) reflectă
                    consistența concluziei agregate din toate sursele.
                  </p>
                </div>
              </details>
            </div>

            {/* 8. CLASIFICARI & INTERPRETARE */}
            <div id="clasificari" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <CheckCircle className="text-cyanx" size={18} /> 8. Clasificări & Interpretarea rezultatelor
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-xs text-muted space-y-2.5">
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-cyanx block mb-1">Origin Web direct / probabil</strong>
                      IP-ul răspunde direct pentru aplicația web, fără semnale de proxy CDN, susținut de DNS, TLS și HTTP.
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-amberx block mb-1">Edge CDN / WAF</strong>
                      Nod intermediar (Cloudflare, Fastly, Akamai, CloudFront) care preia traficul public și ascunde IP-ul serverului origin.
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-purple-300 block mb-1">Shared Hosting</strong>
                      Server partajat între mai multe domenii (panou cPanel/Plesk sau multe site-uri pe același IP). Rămâne un origin valid, dar
                      nu aparține exclusiv unui singur client.
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-ink block mb-1">Neconcludent (scor egal)</strong>
                      Mai multe IP-uri au dovezi echivalente (tipic pentru load balancing sau cluster multi-nod). Nu este o eroare de scanare.
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-greenx block mb-1">Confirmat vs. Dedus vs. Nedeterminat</strong>
                      <em>Confirmat</em> = dovadă directă; <em>Dedus</em> = corelație din BGP / RIPE / structura rețelei; <em>Nedeterminat</em> =
                      date publice insuficiente (sistemul nu inventează atribuiri).
                    </div>
                    <div className="p-3 rounded bg-panel border border-line">
                      <strong className="text-ink block mb-1">Diferența RIR (RIPE) vs. BGP (ASN)</strong>
                      Proprietarul legal al blocului IP (RIR) poate fi diferit de operatorul care anunță ruta BGP. Această diferență indică adesea
                      un reseller, o sub-alocare sau un datacenter de colocare.
                    </div>
                  </div>
                </div>
              </details>
            </div>

            {/* 9. SCENARII FRECVENTE & PRINCIPII */}
            <div id="scenarii" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <HelpCircle className="text-cyanx" size={18} /> 9. Scenarii frecvente & Principii de interpretare
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-xs text-muted space-y-2">
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>
                      <strong className="text-ink">Site protejat de Cloudflare:</strong> IP-ul web este Anycast CDN; pentru indicii despre
                      hostingul real, verifică subdomeniile <em>Non-CDN / Direct</em>, înregistrările <code>SPF ip4:</code>, panoul detectat
                      (de exemplu <code>cPanel / WHM</code>) și istoricul DNS / <code>mail.*</code>.
                    </li>
                    <li>
                      <strong className="text-ink">Email migrat pe Google Workspace / Microsoft 365:</strong> serverele MX curente aparțin Google
                      sau Microsoft, însă istoricul DNS/MX și subdomeniul <code>mail.</code> pot arăta furnizorul inițial de hosting.
                    </li>
                    <li>
                      <strong className="text-ink">Adresă IP de pe telefon mobil (CGNAT / PAT):</strong> un IP din pool-uri precum{" "}
                      <code>RO-ORANGE-APN</code> este partajat simultan de sute sau mii de dispozitive mobile; nu este un server VPS, iar
                      geolocația indică doar gateway-ul operatorului.
                    </li>
                    <li>
                      <strong className="text-ink">Timeout la HTTP sau porturi blocate:</strong> lipsa unui răspuns înseamnă de cele mai multe ori
                      firewall sau filtrare, nu neapărat că IP-ul nu aparține infrastructurii analizate.
                    </li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 10. CONFIGURARE .ENV & CHEI API OPTIONALE */}
            <div id="env" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-amberx/40" open>
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2 text-amberx">
                    <KeyRound size={18} /> 10. Configurare .env & Chei API opționale
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-sm text-muted space-y-4">
                  <div className="bg-panel p-3 rounded border-l-4 border-greenx text-xs">
                    <strong className="text-greenx">Notă:</strong> Aplicația funcționează complet <strong>fără nicio cheie API</strong>. Toate
                    cheile de mai jos sunt <strong>opționale</strong> — dacă le adaugi în <code>.env</code> sau în variabilele de mediu din
                    Coolify, sursele respective se activează automat.
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase text-cyanx mb-2">1. Chei API opționale — Istoric DNS / MX & Reputație IP</h4>
                    <div className="overflow-x-auto rounded border border-line">
                      <table className="min-w-full text-left text-xs">
                        <thead className="bg-panel text-muted uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-2">Variabilă .env</th>
                            <th className="px-3 py-2">Serviciu</th>
                            <th className="px-3 py-2">Ce aduce în plus</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">OTX_API_KEY</td>
                            <td className="px-3 py-2 font-medium text-ink">AlienVault OTX (cont gratuit)</td>
                            <td className="px-3 py-2">
                              Activează arhiva <strong>Passive DNS</strong> din OTX (istoric A, MX, NS și subdomenii pe 5–10 ani) în tabelul de
                              Istoric DNS.
                            </td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">SECURITYTRAILS_API_KEY</td>
                            <td className="px-3 py-2 font-medium text-ink">SecurityTrails (free tier)</td>
                            <td className="px-3 py-2">
                              Adaugă istoricul pe termen lung pentru înregistrările <strong>A, MX și NS (10+ ani)</strong>, deduplicat automat cu
                              celelalte surse.
                            </td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">ABUSEIPDB_API_KEY</td>
                            <td className="px-3 py-2 font-medium text-ink">AbuseIPDB v2 (free tier 1.000/zi)</td>
                            <td className="px-3 py-2">
                              Adaugă scorul de abuz <strong>AbuseIPDB (0–100%)</strong> și numărul de rapoarte în secțiunea de reputație IP și în
                              verdictul de risc.
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase text-cyanx mb-2">2. Chei API opționale — Modulul Telefon / VoIP</h4>
                    <div className="overflow-x-auto rounded border border-line">
                      <table className="min-w-full text-left text-xs">
                        <thead className="bg-panel text-muted uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-2">Variabilă .env</th>
                            <th className="px-3 py-2">Serviciu</th>
                            <th className="px-3 py-2">Ce aduce în plus</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">TELNYX_API_KEY</td>
                            <td className="px-3 py-2 font-medium text-ink">Telnyx Number Lookup</td>
                            <td className="px-3 py-2">Interogare live pentru operator, tip linie (mobil / fix / VoIP) și portabilitate.</td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">
                              TWILIO_ACCOUNT_SID
                              <br />
                              TWILIO_AUTH_TOKEN
                            </td>
                            <td className="px-3 py-2 font-medium text-ink">Twilio Lookup v2</td>
                            <td className="px-3 py-2">Identificare operator și tip de linie în timp real (necesită ambele variabile).</td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">IPQS_API_KEY</td>
                            <td className="px-3 py-2 font-medium text-ink">IPQualityScore</td>
                            <td className="px-3 py-2">Scor de fraudă/spam, detecție VoIP și verificarea stării active a numărului.</td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">
                              PORTABILITATE_RO_API_KEY
                              <br />
                              PORTABILITATE_RO_URL
                            </td>
                            <td className="px-3 py-2 font-medium text-ink">Portabilitate RO</td>
                            <td className="px-3 py-2">Verifică dacă un număr românesc a fost portat în altă rețea față de operatorul inițial.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold uppercase text-cyanx mb-2">3. Variabile de server, securitate și performanță</h4>
                    <div className="overflow-x-auto rounded border border-line">
                      <table className="min-w-full text-left text-xs">
                        <thead className="bg-panel text-muted uppercase text-[11px]">
                          <tr>
                            <th className="px-3 py-2">Variabilă .env</th>
                            <th className="px-3 py-2">Valoare implicită</th>
                            <th className="px-3 py-2">Rol</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">APP_PASSWORD</td>
                            <td className="px-3 py-2 font-mono">(gol)</td>
                            <td className="px-3 py-2">
                              Activează autentificarea cu parolă în interfață și protejează rutele <code>/api/scans</code>.
                            </td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">PORT</td>
                            <td className="px-3 py-2 font-mono">5105</td>
                            <td className="px-3 py-2">
                              Portul intern pe care ascultă backend-ul (aliniat cu <code>nginx.conf</code> în Docker / Coolify).
                            </td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">
                              ENABLE_ACTIVE_SCAN
                              <br />
                              ENABLE_NMAP
                              <br />
                              ENABLE_TRACEROUTE
                              <br />
                              ENABLE_INFRASTRUCTURE_TRACE
                            </td>
                            <td className="px-3 py-2 font-mono">true / true / false / true</td>
                            <td className="px-3 py-2">
                              Activează sau dezactivează modulele de rețea (Nmap rapid <code>-T4</code> pe IP-uri non-CDN, traceroute, RIPE /
                              PeeringDB).
                            </td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">
                              SCAN_MAX_HOSTS
                              <br />
                              SCAN_MAX_PORTS
                              <br />
                              SCAN_DEFAULT_TIMEOUT_MS
                              <br />
                              SCAN_DEFAULT_RATE_LIMIT_MS
                            </td>
                            <td className="px-3 py-2 font-mono">30 / 20 / 15000 / 0</td>
                            <td className="px-3 py-2">Limite de adâncime, timeout și pauză între cereri pentru motorul paralel de scanare.</td>
                          </tr>
                          <tr className="bg-panel/50">
                            <td className="px-3 py-2 font-mono text-cyanx">
                              OSINT_CACHE_TTL_SECONDS
                              <br />
                              OSINT_DNS_TIMEOUT_MS
                              <br />
                              OSINT_TLS_TIMEOUT_MS
                              <br />
                              OSINT_API_TIMEOUT_MS
                            </td>
                            <td className="px-3 py-2 font-mono">3600 / 4000 / 3500 / 6000</td>
                            <td className="px-3 py-2">Durata cache-ului și timeout-urile specifice modulului Telefon / VoIP.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </details>
            </div>

            {/* 11. LIMITARI TEHNICE */}
            <div id="limitari" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="text-amberx" size={18} /> 11. Limitări tehnice
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-xs text-muted space-y-1.5">
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>Sursele publice gratuite pot avea întârzieri de indexare sau acoperire parțială pe domenii foarte noi sau foarte vechi.</li>
                    <li>Un domeniu protejat strict de un CDN / WAF (fără scurgeri în subdomenii, SPF sau istoric DNS) nu își va expune IP-ul origin.</li>
                    <li>Geolocația IP pe rețele mobile și rezidențiale ISP are precizie la nivel de țară sau nod regional, nu de adresă stradală.</li>
                    <li>Politica de confidențialitate GDPR redactează frecvent datele titularului din WHOIS / RDAP.</li>
                  </ul>
                </div>
              </details>
            </div>

            {/* 12. GLOSAR */}
            <div id="glosar" className="scroll-mt-20">
              <details className="group bg-panel2 rounded-lg border border-line">
                <summary className="font-bold text-base md:text-lg p-4 cursor-pointer hover:bg-panel3 transition-colors flex items-center justify-between select-none">
                  <span className="flex items-center gap-2">
                    <Info className="text-cyanx" size={18} /> 12. Glosar de termeni tehnici
                  </span>
                  <span className="text-muted group-open:rotate-180 transition-transform">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="p-4 pt-3 border-t border-line text-xs text-muted">
                  <div className="grid md:grid-cols-2 gap-3">
                    <div><strong className="text-cyanx">ASN:</strong> Autonomous System Number — identificator unic de rețea în rutarea BGP.</div>
                    <div><strong className="text-cyanx">BGP:</strong> protocolul global prin care operatorii anunță prefixele IP.</div>
                    <div><strong className="text-cyanx">RIR / RIPE / RDAP:</strong> registrele regionale care alocă blocuri de adrese IP (în Europa: RIPE NCC).</div>
                    <div><strong className="text-cyanx">RPKI / ROA:</strong> mecanism criptografic care validează dacă un ASN are dreptul să anunțe un prefix IP.</div>
                    <div><strong className="text-cyanx">PTR / FCrDNS:</strong> rezolvare inversă (IP → hostname) și confirmarea că acel hostname rezolvă înapoi în același IP.</div>
                    <div><strong className="text-cyanx">APN / CGNAT / PAT:</strong> mecanisme prin care operatorii mobili partajează aceleași IP-uri publice între mulți abonați.</div>
                    <div><strong className="text-cyanx">Anycast vs. Unicast:</strong> Anycast rutează același IP către cel mai apropiat nod CDN; Unicast indică un server fizic concret.</div>
                    <div><strong className="text-cyanx">SPF / DKIM / DMARC / BIMI / MTA-STS:</strong> standarde DNS pentru autentificarea, criptarea și protecția traficului de email.</div>
                    <div><strong className="text-cyanx">SAN (TLS):</strong> lista tuturor domeniilor acoperite de același certificat SSL/TLS.</div>
                    <div><strong className="text-cyanx">CSP:</strong> Content-Security-Policy — header HTTP care enumeră domeniile externe autorizate de o aplicație web.</div>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
