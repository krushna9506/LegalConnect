// Client-side LegalBot AI Research & Drafting Engine (Spark-compatible, zero Cloud Functions needed)
// Supports built-in Indian Legal Knowledge Engine (BNS 2023 / BNSS 2023 / BSA 2023 / IPC / CrPC / NI Act / Consumer Act / TPA)
// plus optional live Gemini / OpenAI / Groq keys configured in Vite env vars.

export interface LegalDeadlineAction {
  type: 'TASK' | string;
  title: string;
  description: string;
  dueDate: string;
  priority: string;
}

const IPC_TO_BNS_MAP: Record<string, string> = {
  '302': 'Section 103 BNS (Punishment for Murder — Death or Life Imprisonment + Fine)',
  '304A': 'Section 106 BNS (Causing death by negligence / Rash driving)',
  '307': 'Section 109 BNS (Attempt to murder)',
  '376': 'Section 64 BNS (Punishment for Rape)',
  '379': 'Section 303(2) BNS (Theft — Imprisonment up to 3 years or fine or both)',
  '420': 'Section 318(4) BNS (Cheating and dishonestly inducing delivery of property — Up to 7 years + Fine)',
  '406': 'Section 316 BNS (Criminal Breach of Trust)',
  '498A': 'Section 85 & 86 BNS (Cruelty by Husband or relatives)',
  '506': 'Section 351 BNS (Criminal Intimidation)',
  '499': 'Section 356 BNS (Defamation — includes community service option under BNS)',
  '124A': 'Section 152 BNS (Acts endangering sovereignty, unity, and integrity of India)',
  '323': 'Section 115(2) BNS (Voluntarily causing hurt)',
  '34': 'Section 3(5) BNS (Joint liability / Common intention)',
  '120B': 'Section 61(2) BNS (Criminal Conspiracy)'
};

const CRPC_TO_BNSS_MAP: Record<string, string> = {
  '154': 'Section 173 BNSS (Information in cognizable cases / FIR & Zero FIR / e-FIR)',
  '41': 'Section 35 BNSS (When police may arrest without warrant)',
  '41A': 'Section 35(3) BNSS (Notice of appearance before police officer)',
  '167': 'Section 187 BNSS (Procedure when investigation exceeds 24 hours / Police custody)',
  '437': 'Section 480 BNSS (Bail in non-bailable offences by Magistrate)',
  '438': 'Section 482 BNSS (Anticipatory Bail)',
  '439': 'Section 483 BNSS (Special powers of High Court or Court of Session regarding bail)',
  '173': 'Section 193 BNSS (Report of police officer / Chargesheet)',
  '82': 'Section 84 BNSS (Proclamation for person absconding)'
};

const LEGALBOT_SYSTEM_PROMPT = `CRITICAL ROLE & STYLE GUIDELINES:
You are LegalBot (NyayaAI), LegalConnect's AI Legal Research Counsel specialized in the legal system of the Republic of India, assisting verified advocates and law firms.

COMMUNICATION STYLE:
1. Be direct, authoritative, and concise. Answer the legal research question cleanly using structured headings, bold statutory sections, and crisp bullet points (never use raw markdown pipe tables).
2. Always cross-reference new Bharatiya Nyaya Sanhita (BNS, 2023) and BNSS (2023) sections alongside legacy IPC (1860) and CrPC (1973) sections, plus BSA (2023) where evidentiary rules apply.
3. For criminal provisions, state Cognizable/Non-Cognizable, Bailable/Non-Bailable, and competent trial court.
4. For civil/commercial/consumer/tenancy notices, cite exact limitation and cure deadlines.
5. Domain Restriction: Strictly handle Indian law, statutory research, case strategy, procedural compliance, and legal notice drafting. Decline non-legal queries politely. Always note that AI research assists verified counsel and does not replace signed legal opinions.`;

function isGreetingQuery(query: string): boolean {
  const trimmed = query.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  return [
    'hi', 'hello', 'hey', 'namaste', 'namaskar',
    'good morning', 'good afternoon', 'good evening',
    'who are you', 'what can you do', 'help', 'start', 'introduce yourself'
  ].includes(trimmed);
}

function hasLegalContext(query: string): boolean {
  const lower = query.toLowerCase();
  const keywords = [
    'law', 'legal', 'court', 'judge', 'justice', 'statute', 'section', 'act',
    'bns', 'ipc', 'bnss', 'crpc', 'bsa', 'cpc', 'fir', 'police', 'arrest',
    'bail', 'anticipatory', 'custody', 'warrant', 'summons', 'chargesheet',
    'magistrate', 'session', 'high court', 'supreme court', 'tribunal',
    'advocate', 'lawyer', 'attorney', 'counsel', 'client', 'bar council', 'firm',
    'cheque', 'dishonour', 'bounce', '138', 'ni act', 'promissory',
    'theft', 'murder', 'cheat', 'fraud', 'extortion', 'defamation', 'assault',
    'cruelty', 'dowry', '498a', '302', '307', '376', '420', '506', '304',
    'tenant', 'landlord', 'rent', 'eviction', 'lease', 'property', 'deed',
    'registry', 'possession', 'dispute', 'suit', 'plaintiff', 'defendant',
    'contract', 'agreement', 'breach', 'indemnity', 'damages', 'liability',
    'consumer', 'deficiency', 'rera', 'arbitrat\\w*', 'mediation', 'settlement',
    'divorce', 'maintenance', 'alimony', 'marriage', 'succession',
    'will', 'probate', 'inheritance', 'partition', 'affidavit', 'power of attorney',
    'notary', 'notice', 'demand notice', 'petition', 'appeal', 'revision', 'writ',
    'pil', 'quash', 'stay', 'injunction', 'limitation', 'cognizable', 'bailable',
    'cyber', 'it act', 'copyright', 'trademark', 'patent', 'ipr', 'infringement',
    'tax', 'gst', 'company', 'insolvency', 'ibc', 'nclt', 'penalty', 'fine',
    'imprisonment', 'offence', 'crime', 'rights', 'accused', 'employment', 'salary',
    'victim', 'witness', 'trial', 'evidence', 'testimony', 'investigation',
    'traffic', 'driving', 'helmet', 'challan', 'rto', 'motor vehicle', 'mva', 'case', 'matter'
  ];
  return keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
}

function isExplicitNonLegalQuery(query: string): boolean {
  if (!query || hasLegalContext(query)) return false;
  const lower = query.toLowerCase();
  const triggers = [
    'tell me a joke', 'make me laugh', 'funny joke',
    'write a poem', 'write a song', 'sing a song', 'lyrics of',
    'write code', 'python code', 'java code', 'javascript code', 'react code', 'c++ code',
    'recipe for', 'how to cook', 'how to make cake',
    'cricket score', 'football score', 'movie review', 'box office',
    'calculate ', 'solve math', 'weather in', 'horoscope'
  ];
  return triggers.some((t) => lower.includes(t));
}

export function getStatuteMappingForQuery(query: string): string | null {
  if (!query) return null;
  const lower = query.toLowerCase();

  for (const [sec, desc] of Object.entries(IPC_TO_BNS_MAP)) {
    const keyLower = sec.toLowerCase();
    if (lower.includes(`ipc ${keyLower}`) || lower.includes(`${keyLower} ipc`) || lower.includes(`section ${keyLower}`)) {
      return `Legacy IPC § ${sec} ➔ ${desc}`;
    }
  }
  for (const [sec, desc] of Object.entries(CRPC_TO_BNSS_MAP)) {
    const keyLower = sec.toLowerCase();
    if (lower.includes(`crpc ${keyLower}`) || lower.includes(`${keyLower} crpc`) || lower.includes(`section ${keyLower}`)) {
      return `Legacy CrPC § ${sec} ➔ ${desc}`;
    }
  }
  if (lower.includes('cheque') || lower.includes('138') || lower.includes('dishonour')) {
    return 'Section 138, Negotiable Instruments Act, 1881';
  }
  if (lower.includes('bail') || lower.includes('anticipatory')) {
    return 'BNSS § 480, 482 & 483 (Formerly CrPC § 437, 438, 439)';
  }
  if (lower.includes('fir') || lower.includes('zero fir')) {
    return 'BNSS § 173 (Formerly CrPC § 154)';
  }
  if (lower.includes('eviction') || lower.includes('tenant') || lower.includes('lease') || lower.includes('106') || lower.includes('108')) {
    return 'Sections 106 & 108, Transfer of Property Act, 1882';
  }
  if (lower.includes('consumer') || lower.includes('deficiency') || lower.includes('refund')) {
    return 'Sections 2(9) & 35, Consumer Protection Act, 2019';
  }
  return null;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function parseLegalDeadlineActions(text: string): LegalDeadlineAction[] {
  const actions: LegalDeadlineAction[] = [];
  if (!text) return actions;

  const explicitRegex = /\[ACTION:\s*CREATE_TASK\s*([^|]+)\|([^|]+)\|([^|]+)\|([^\]]+)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = explicitRegex.exec(text)) !== null) {
    actions.push({
      type: 'TASK',
      title: match[1].trim(),
      description: match[2].trim(),
      dueDate: match[3].trim(),
      priority: match[4].trim().toLowerCase()
    });
  }

  const lower = text.toLowerCase();
  if (lower.includes('15 days') && (lower.includes('138') || lower.includes('cheque') || lower.includes('notice'))) {
    actions.push({
      type: 'TASK',
      title: 'Sec 138 NI Act: Track 15-Day Cure Window',
      description: 'Monitor mandatory 15-day statutory grace period from notice receipt before filing Sec 138/142 complaint.',
      dueDate: addDaysIso(15),
      priority: 'high'
    });
  } else if (lower.includes('30 days') && (lower.includes('notice') || lower.includes('statutory') || lower.includes('consumer'))) {
    actions.push({
      type: 'TASK',
      title: 'Statutory Notice / Limitation Checkpoint (30 Days)',
      description: 'Verify dispatch proof, acknowledgment receipt, and statutory limitation deadline.',
      dueDate: addDaysIso(30),
      priority: 'high'
    });
  }
  if (lower.includes('bail') && (lower.includes('anticipatory') || lower.includes('bnss') || lower.includes('482'))) {
    actions.push({
      type: 'TASK',
      title: 'File Anticipatory Bail Application (BNSS § 482)',
      description: 'Compile FIR/complaint annexures and file before Sessions Court / High Court.',
      dueDate: addDaysIso(3),
      priority: 'urgent'
    });
  }
  if ((lower.includes('tenancy') || lower.includes('eviction')) && lower.includes('106')) {
    actions.push({
      type: 'TASK',
      title: 'Serve Sec 106 TPA Termination Notice (15 Days)',
      description: 'Dispatch notice ending with tenancy month via Registered Post AD & preserve tracking.',
      dueDate: addDaysIso(15),
      priority: 'high'
    });
  }

  return actions;
}

export function buildNoticeDraftResponse(payload: {
  noticeType: string;
  senderName: string;
  recipientName: string;
  facts: string;
}): string {
  const today = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
  const sender = payload.senderName?.trim() || '[Client / Sender Name]';
  const recipient = payload.recipientName?.trim() || '[Recipient / Opposite Party]';
  const coreFacts = payload.facts?.trim() || 'Defaulted contractual / statutory obligation under applicable Indian law.';
  const lowerType = String(payload.noticeType || '').toLowerCase();

  let statuteHeader = 'Under Applicable Civil & Commercial Statutes of India';
  let demandWindow = '15 days';
  let reliefClause = 'settle all legitimate claims, dues, and damages in full';

  if (lowerType.includes('138') || lowerType.includes('cheque')) {
    statuteHeader = 'Under Section 138 read with Section 142 of the Negotiable Instruments Act, 1881';
    demandWindow = '15 days';
    reliefClause = 'pay the dishonoured cheque amount cleanly via NEFT/RTGS/Demand Draft, failing which criminal prosecution under Sec. 138 NI Act (imprisonment up to 2 years and/or fine up to twice the cheque amount) shall be initiated within the 30-day statutory window';
  } else if (lowerType.includes('tenancy') || lowerType.includes('eviction') || lowerType.includes('rent')) {
    statuteHeader = 'Under Section 106 of the Transfer of Property Act, 1882 & Applicable Rent Control Law';
    demandWindow = '15 days (expiring with end of tenancy month)';
    reliefClause = 'clear all arrears of rent/mesne profits and hand over vacant, peaceful possession of the demised premises';
  } else if (lowerType.includes('consumer')) {
    statuteHeader = 'Under Sections 2(9) & 35 of the Consumer Protection Act, 2019';
    demandWindow = '15 days';
    reliefClause = 'refund the full consideration paid along with compensation for deficiency in service and unfair trade practice, failing which a formal complaint shall be instituted before the competent Consumer Disputes Redressal Commission';
  } else if (lowerType.includes('employment') || lowerType.includes('salary')) {
    statuteHeader = 'Under Payment of Wages / Industrial Disputes & Indian Contract Act, 1872';
    demandWindow = '15 days';
    reliefClause = 'release all withheld salary, notice pay, relieving letter, and statutory dues with interest';
  }

  return [
    `### Draft Statutory Legal Notice`,
    `**Governing Provision:** ${statuteHeader}`,
    `**Date:** ${today}`,
    ``,
    `**TO:** ${recipient}`,
    `**ON BEHALF OF CLIENT:** ${sender}`,
    ``,
    `**SUBJECT:** Formal Legal Notice — ${payload.noticeType || 'Statutory Demand Notice'}`,
    ``,
    `**1. Statement of Facts:**`,
    `- ${coreFacts}`,
    ``,
    `**2. Legal Breach & Statutory Liability:**`,
    `- Your acts and omissions constitute an actionable breach/offence ${statuteHeader}, causing recurring financial loss and prejudice to our client.`,
    ``,
    `**3. Requisition & Compliance Period:**`,
    `- You are hereby called upon within **${demandWindow}** from receipt of this Legal Notice to ${reliefClause}.`,
    ``,
    `*Prepared via LegalConnect AI Notice Drafter — review facts, exhibits, and annexure dates before dispatch via Registered Post AD & Email.*`
  ].join('\n');
}

function buildRefusalMessage(): string {
  return [
    `⚖️ **Legal Domain Restriction**`,
    ``,
    `I am **LegalBot**, dedicated strictly to **Indian legal research, statutory provisions, court procedures, and legal drafting** for LegalConnect advocates and law firms.`,
    ``,
    `Please ask a question related to Indian Law (e.g., BNS/IPC mappings, BNSS bail provisions, Sec 138 NI Act notices, Consumer Act 2019, or attached matter strategy).`
  ].join('\n');
}

function generateOfflineLegalKnowledgeResponse(
  query: string,
  caseData: any,
  documents: Array<{ id: string; title: string }> = []
): string {
  if (!query) return buildRefusalMessage();
  if (isGreetingQuery(query)) {
    return [
      `👋 **Hello! I am LegalBot (LegalConnect AI Research Counsel).**`,
      ``,
      `Specialized in the **Indian Legal System** (BNS 2023, BNSS 2023, BSA 2023, legacy IPC/CrPC, NI Act § 138, Consumer Protection Act 2019, and TPA) for advocates and law firms.`,
      ``,
      `**How I assist your practice today:**`,
      `- **Statute Cross-Referencing:** BNS ↔ IPC & BNSS ↔ CrPC instant mappings`,
      `- **Procedural Strategy:** Bail (BNSS § 480/482/483), FIR & *Arnesh Kumar* safeguards`,
      `- **Legal Notice Drafting:** Sec 138 NI Act, Tenancy (§ 106 TPA), Consumer Deficiency, Recovery & Employment`,
      `- **Case-Aware Research:** Select any Case Matter above to analyze timelines, pleadings, and deadlines`
    ].join('\n');
  }

  if (isExplicitNonLegalQuery(query)) return buildRefusalMessage();
  const lower = query.toLowerCase().trim();

  if (lower.includes('traffic') || lower.includes('driving') || lower.includes('helmet') || lower.includes('challan') || lower.includes('license') || lower.includes('seatbelt') || lower.includes('drunk')) {
    return [
      `### Traffic Rules & Penalties (Motor Vehicles Amendment Act, 2019)`,
      `- **Red Light / Dangerous Driving (Sec. 184):** ₹1,000–₹5,000 fine and/or 3-month license suspension.`,
      `- **No Helmet (Sec. 194D):** ₹1,000 fine + 3-month license disqualification (rider & pillion).`,
      `- **No License (Sec. 181):** ₹5,000 fine; **Uninsured Vehicle (Sec. 196):** ₹2,000 (first) / ₹4,000 (repeat).`,
      `- **Drunk Driving (Sec. 185):** Up to ₹10,000 fine and/or 6 months imprisonment (BAC > 30mg/100ml).`,
      `- **Digital Validity (Rule 139 CMVR):** DigiLocker / mParivahan documents are legally valid.`
    ].join('\n');
  }

  if (lower.includes('murder') || lower.includes('302') || lower.includes('103 bns')) {
    return [
      `### Punishment for Murder — Section 103 BNS (2023) / Legacy Section 302 IPC`,
      `- **Governing Provision:** **Section 103(1) BNS** (effective July 1, 2024) | Legacy **Section 302 IPC**.`,
      `- **Punishment:** Death penalty or Imprisonment for Life, plus mandatory fine.`,
      `- **Mob Lynching (Sec. 103(2) BNS):** Group of 5+ persons acting in concert on prohibited grounds faces death or life imprisonment for each member.`,
      `- **Classification:** Cognizable, Non-Bailable, Exclusively triable by the **Court of Session**.`
    ].join('\n');
  }

  if (lower.includes('cheat') || lower.includes('fraud') || lower.includes('420') || lower.includes('318')) {
    return [
      `### Cheating & Fraud — Section 318(4) BNS (2023) / Legacy Section 420 IPC`,
      `- **Punishment:** Up to **7 years** imprisonment + fine.`,
      `- **Classification:** Cognizable, Non-Bailable, Compoundable only with permission of Court and consent of victim.`,
      `- **Essential Ingredients:** Fraudulent/dishonest inducement at inception resulting in delivery of property or valuable security.`
    ].join('\n');
  }

  if (lower.includes('theft') || lower.includes('stolen') || lower.includes('379') || lower.includes('303')) {
    return [
      `### Law on Theft — Section 303(2) BNS (2023) / Legacy Section 379 IPC`,
      `- **Punishment:** Up to **3 years** imprisonment, or fine, or both.`,
      `- **Community Service Provision:** For petty theft (< ₹5,000) by a first-time offender upon return of property, Courts may award community service under BNS.`,
      `- **Classification:** Cognizable, Non-Bailable, triable by any Magistrate.`
    ].join('\n');
  }

  if (lower.includes('cheque') || lower.includes('138') || lower.includes('dishonour') || lower.includes('bounce')) {
    return [
      `### Section 138, Negotiable Instruments Act, 1881 — Cheque Dishonour`,
      `**1. Mandatory Statutory Timelines:**`,
      `- **Bank Return Memo ➔ Demand Notice:** Issue written notice within **30 days** of bank memo.`,
      `- **Statutory Cure Period:** Drawer has **15 days** from notice receipt to pay.`,
      `- **Complaint Filing (Sec. 142):** File before Judicial Magistrate within **30 days** after expiry of the 15-day grace period.`,
      `**2. Penalty:** Imprisonment up to **2 years**, or fine up to **twice the cheque amount**, or both.`
    ].join('\n');
  }

  if (lower.includes('bail') || lower.includes('anticipatory') || lower.includes('438') || lower.includes('482') || lower.includes('480')) {
    return [
      `### Bail Framework — BNSS, 2023 (Formerly CrPC, 1973)`,
      `- **Regular Bail by Magistrate (BNSS § 480 / CrPC § 437):** Discretionary in non-bailable offences not carrying death/life imprisonment.`,
      `- **Anticipatory Bail (BNSS § 482 / CrPC § 438):** Pre-arrest protection before Sessions Court or High Court (*Sushila Aggarwal v. State (NCT of Delhi), (2020) 5 SCC 1* — protection may continue till end of trial).`,
      `- **High Court / Sessions Special Powers (BNSS § 483 / CrPC § 439):** Broad discretion with conditions (passport surrender, IO cooperation).`
    ].join('\n');
  }

  if (lower.includes('bns') || lower.includes('ipc') || lower.includes('bnss') || lower.includes('crpc')) {
    return [
      `### Key Criminal Code Cross-Reference (BNS/BNSS 2023 vs IPC/CrPC)`,
      `- **Murder:** IPC § 302 ➔ **BNS § 103** (Non-Bailable, Court of Session)`,
      `- **Attempt to Murder:** IPC § 307 ➔ **BNS § 109**`,
      `- **Cheating / Fraud:** IPC § 420 ➔ **BNS § 318(4)** (Up to 7 yrs + Fine)`,
      `- **Criminal Breach of Trust:** IPC § 406 ➔ **BNS § 316**`,
      `- **Cruelty (Matrimonial):** IPC § 498A ➔ **BNS § 85 & 86**`,
      `- **FIR / Zero FIR / e-FIR:** CrPC § 154 ➔ **BNSS § 173**`,
      `- **Anticipatory Bail:** CrPC § 438 ➔ **BNSS § 482** | **Regular Bail:** CrPC § 437 ➔ **BNSS § 480**`,
      `- **Notice Before Arrest:** CrPC § 41A ➔ **BNSS § 35(3)** (*Arnesh Kumar* safeguards)`
    ].join('\n');
  }

  if (lower.includes('rent') || lower.includes('tenant') || lower.includes('eviction') || lower.includes('106') || lower.includes('lease')) {
    return [
      `### Tenancy, Lease & Eviction (Transfer of Property Act, 1882 & Rent Acts)`,
      `- **Termination Notice (Section 106 TPA):** Monthly tenancies require **15 days** written notice; agricultural/manufacturing leases require **6 months** notice.`,
      `- **Lessee Rights & Repairs (Section 108 TPA):** Covers quiet enjoyment, essential utility maintenance, and lock-in force majeure covenants.`,
      `- **Eviction Grounds:** Rent default after notice, unauthorized sub-letting, bona fide requirement, or material damage.`
    ].join('\n');
  }

  if (lower.includes('fir') || lower.includes('police') || lower.includes('arrest') || lower.includes('warrant')) {
    return [
      `### FIR & Arrest Safeguards — BNSS, 2023`,
      `- **FIR / Zero FIR (BNSS § 173 / CrPC § 154):** Mandatory registration for cognizable offences; Zero FIR valid across any police station regardless of territorial jurisdiction; e-FIR requires signature verification within 3 days.`,
      `- **Arrest Safeguards (BNSS § 35 & *Arnesh Kumar* Guidelines):** Offences ≤ 7 years require prior Notice of Appearance (**BNSS § 35(3)**) before arrest unless documented necessity exists.`,
      `- **Medical & Custody Protections:** Right to counsel, intimation to relative/friend, and medical examination (**BNSS § 53**).`
    ].join('\n');
  }

  const matterPrefix = caseData
    ? `**Matter Context:** ${caseData.title} (${caseData.category}) · Status: ${String(caseData.status || '').toUpperCase()} · Documents: ${documents.length}\n\n`
    : '';

  return [
    `### Legal Research Memo (Indian Law)`,
    matterPrefix + `Regarding **"${query.trim()}"**:`,
    `- **Statutory Assessment:** Verify applicability under BNS/BNSS/BSA (post-July 1, 2024) or governing civil/commercial enactments (Contract Act 1872, TPA 1882, Consumer Protection Act 2019, NI Act 1881, IBC).`,
    `- **Limitation Check:** Verify statutory notice/limitation timelines under the Limitation Act, 1963 (30 days Sec 138 notice, 15-day TPA eviction notice, 2 years Consumer Commission filing, 3 years civil recovery).`,
    `- **Forum & Strategy:** Confirm pecuniary & territorial jurisdiction, preserve primary electronic/documentary exhibits under **BSA § 63** (formerly IEA § 65B certificate), and issue a formal demand notice prior to litigation.`
  ].join('\n');
}

async function callLiveLLM({
  preferredProvider,
  systemPrompt,
  userPrompt
}: {
  preferredProvider: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ provider: string; text: string } | null> {
  if (preferredProvider === 'built-in') return null;

  const geminiKey = import.meta.env.VITE_GEMINI_API_KEY || '';
  const groqKey = import.meta.env.VITE_GROQ_API_KEY || '';
  const openaiKey = import.meta.env.VITE_OPENAI_API_KEY || '';

  const tryGemini = async () => {
    if (!geminiKey) return null;
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }] })
      }
    );
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? { provider: 'gemini', text } : null;
  };

  const tryOpenAI = async () => {
    if (!openaiKey) return null;
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content;
    return text ? { provider: 'openai', text } : null;
  };

  const tryGroq = async () => {
    if (!groqKey) return null;
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKey}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content;
    return text ? { provider: 'groq', text } : null;
  };

  const order =
    preferredProvider === 'openai'
      ? [tryOpenAI, tryGemini, tryGroq]
      : preferredProvider === 'groq'
      ? [tryGroq, tryGemini, tryOpenAI]
      : [tryGemini, tryOpenAI, tryGroq];

  for (const fn of order) {
    try {
      const out = await fn();
      if (out) return out;
    } catch (err) {
      console.warn('Live AI provider fallback:', err);
    }
  }
  return null;
}

export async function runLegalChatbotQuery({
  query,
  caseData = null,
  documents = [],
  history = [],
  preferredProvider = 'auto',
  noticePayload = null,
  lawyerName = 'Counsel',
  firmName = null
}: {
  query: string;
  caseData?: any;
  documents?: Array<{ id: string; title: string }>;
  history?: Array<{ sender_role: string; content: string }>;
  preferredProvider?: string;
  noticePayload?: { noticeType: string; senderName: string; recipientName: string; facts: string } | null;
  lawyerName?: string;
  firmName?: string | null;
}) {
  const effectiveQuery = noticePayload
    ? `Draft Indian Legal Notice (${noticePayload.noticeType}) for ${noticePayload.senderName} against ${noticePayload.recipientName}: ${noticePayload.facts}`
    : String(query || '').trim();

  const statuteCitation = getStatuteMappingForQuery(effectiveQuery);

  if (isExplicitNonLegalQuery(effectiveQuery)) {
    return {
      provider: 'built-in',
      analysis: buildRefusalMessage(),
      statuteCitation: null,
      detectedActions: [] as LegalDeadlineAction[]
    };
  }

  const caseContext = caseData
    ? `\nACTIVE CASE CONTEXT (${firmName || 'Chambers'}):\n- Matter: ${caseData.title} (${caseData.category})\n- Status: ${caseData.status}\n- Next Step: ${caseData.next_hearing_or_step}\n- Recent Timeline:\n${(caseData.events || [])
        .slice(0, 5)
        .map((e: any) => `  * ${e.action}: ${e.details}`)
        .join('\n')}\n- Vault Documents: ${documents.map((d) => d.title).join(', ') || 'None'}`
    : '';

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.sender_role === 'user' ? 'Advocate' : 'LegalBot'}: ${m.content.slice(0, 400)}`)
    .join('\n');

  const userPrompt = [
    `Requesting Counsel: ${lawyerName}${firmName ? ` (${firmName})` : ''}`,
    caseContext,
    recentHistory ? `\nCONVERSATION HISTORY:\n${recentHistory}` : '',
    `\nQUERY:\n${effectiveQuery}`
  ]
    .filter(Boolean)
    .join('\n');

  const live = await callLiveLLM({
    preferredProvider,
    systemPrompt: LEGALBOT_SYSTEM_PROMPT,
    userPrompt
  });

  if (live) {
    return {
      provider: live.provider,
      analysis: live.text,
      statuteCitation,
      detectedActions: parseLegalDeadlineActions(`${live.text} ${effectiveQuery}`)
    };
  }

  const offlineText = noticePayload
    ? buildNoticeDraftResponse(noticePayload)
    : generateOfflineLegalKnowledgeResponse(effectiveQuery, caseData, documents);

  return {
    provider: 'built-in',
    analysis: offlineText,
    statuteCitation,
    detectedActions: parseLegalDeadlineActions(`${offlineText} ${effectiveQuery}`)
  };
}
