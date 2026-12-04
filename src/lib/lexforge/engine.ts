// LexForge core: deterministic, local, citation-grounded agents. No statute text is ever generated here;
// every quote is an exact substring of an uploaded document.

export type Topic =
  | "localization"
  | "transfer_restriction"
  | "cross_border_access"
  | "retention"
  | "retention_limit"
  | "erasure"
  | "breach";

export const TOPIC_LABELS: Record<Topic, string> = {
  localization: "Data localization",
  transfer_restriction: "Cross-border transfer restriction",
  cross_border_access: "Cross-border audit / regulator access",
  retention: "Mandatory data retention",
  retention_limit: "Retention limit",
  erasure: "Right to erasure",
  breach: "Breach notification",
};

export interface Section {
  number: string;
  title: string;
  text: string;
}

export interface DocVersion {
  version: number;
  text: string;
  at: string;
  note: string;
}

export interface LegalDoc {
  id: string;
  name: string;
  jurisdiction: string;
  version: number;
  text: string;
  sections: Array<Section>;
  uploadedAt: string;
  history: Array<DocVersion>;
}

export interface Obligation {
  id: string;
  docId: string;
  docName: string;
  docVersion: number;
  jurisdiction: string;
  section: string;
  sectionTitle: string;
  topic: Topic;
  quote: string;
  hours?: number;
  days?: number;
  years?: number;
}

export type VerificationStatus = "Verified" | "Unverified";

export interface Conflict {
  id: string;
  key: string;
  a: Obligation;
  b: Obligation;
  type: "Direct" | "Indirect";
  explanation: string;
  resolution: string;
  status: VerificationStatus;
  legalReview: boolean;
}

export interface ArchArea {
  area: string;
  statutoryBasis: Array<string>;
  recommendations: Array<string>;
}

export interface RetrievalHit {
  docId: string;
  docName: string;
  jurisdiction: string;
  section: string;
  title: string;
  score: number;
}

export interface ClaimCheck {
  claim: string;
  docName: string;
  section: string;
  quote: string;
  status: VerificationStatus;
  reason: string;
}

export interface AgentLogEntry {
  agent: string;
  message: string;
}

export interface AnalysisInput {
  name: string;
  product: string;
  feature: string;
  jurisdictions: Array<string>;
  sector: string;
  docIds: Array<string>;
}

export interface AnalysisVersion {
  version: number;
  createdAt: string;
  reason: string;
  docVersions: Record<string, number>;
  hits: Array<RetrievalHit>;
  obligations: Array<Obligation>;
  conflicts: Array<Conflict>;
  architecture: Array<ArchArea>;
  checklist: Array<string>;
  policy: string;
  claims: Array<ClaimCheck>;
  log: Array<AgentLogEntry>;
  impact?: ImpactReport;
}

export interface Analysis {
  id: string;
  input: AnalysisInput;
  versions: Array<AnalysisVersion>;
}

export interface ImpactReport {
  docName: string;
  section: string;
  oldText: string;
  newText: string;
  affectedObligations: Array<string>;
  removedConflicts: Array<string>;
  addedConflicts: Array<string>;
  changedConflicts: Array<string>;
  outdatedRecommendations: Array<string>;
  regeneratedAreas: Array<string>;
}

// ---------- Ingestion ----------

const HEADER = /^\s*(?:Section|Article|Sec\.|§)\s*([0-9]+[A-Za-z0-9.()-]*)\s*[.:\u2014\u2013-]?\s*(.*)$/u;

export function parseSections(text: string): Array<Section> {
  const lines = text.split("\n");
  const starts: Array<{ offset: number; number: string; title: string }> = [];
  let offset = 0;
  for (const line of lines) {
    const m = HEADER.exec(line);
    if (m !== null) {
      starts.push({ offset, number: m[1] ?? "", title: (m[2] ?? "").trim() });
    }
    offset += line.length + 1;
  }
  return starts.map((s, i) => {
    const next = starts[i + 1];
    const end = next === undefined ? text.length : next.offset;
    return { number: s.number, title: s.title, text: text.slice(s.offset, end).trim() };
  });
}

export function createDoc(id: string, name: string, jurisdiction: string, text: string, at: string): LegalDoc {
  return {
    id,
    name,
    jurisdiction,
    version: 1,
    text,
    sections: parseSections(text),
    uploadedAt: at,
    history: [{ version: 1, text, at, note: "Initial upload" }],
  };
}

// ---------- Retrieval (BM25) ----------

const STOP = new Set("the a an of to and or in on for by with is are be shall may any such this that from at as within".split(" "));

export function tokenize(s: string): Array<string> {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

const TOPIC_QUERY = "store stored territory transfer outside abroad retain retention erase erasure delete deletion breach notify access regulator audit records";

export function retrieve(query: string, docs: Array<LegalDoc>): Array<RetrievalHit> {
  const units = docs.flatMap((d) => d.sections.map((s) => ({ d, s, toks: tokenize(s.text) })));
  if (units.length === 0) {
    return [];
  }
  const avg = units.reduce((n, u) => n + u.toks.length, 0) / units.length;
  const df = new Map<string, number>();
  for (const u of units) {
    for (const t of new Set(u.toks)) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const q = tokenize(`${query} ${TOPIC_QUERY}`);
  const k1 = 1.4;
  const b = 0.75;
  return units
    .flatMap((u) => {
      let score = 0;
      for (const t of new Set(q)) {
        const tf = u.toks.filter((x) => x === t).length;
        if (tf === 0) {
          continue;
        }
        const n = df.get(t) ?? 0;
        const idf = Math.log(1 + (units.length - n + 0.5) / (n + 0.5));
        score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * u.toks.length) / avg));
      }
      if (score <= 0) {
        return [];
      }
      return [{
        docId: u.d.id,
        docName: u.d.name,
        jurisdiction: u.d.jurisdiction,
        section: u.s.number,
        title: u.s.title,
        score: Math.round(score * 100) / 100,
      }];
    })
    .toSorted((x, y) => y.score - x.score);
}

// ---------- Regulatory analysis ----------

const PATTERNS: Array<[Topic, RegExp]> = [
  ["localization", /(stored|store|kept|maintain\w*)\b.{0,80}(within the territory|within .{0,30}borders|in-country|locally)/iu],
  ["transfer_restriction", /(shall not|only|prohibit\w*).{0,40}transfer\w*.{0,80}(outside|abroad|third countr|foreign)|transfer\w*.{0,80}(outside|abroad).{0,80}(unless|only|prohibit)/iu],
  ["cross_border_access", /(regulator|authority|auditor|supervis\w*).{0,160}(access|inspect|produce).{0,160}(outside|wherever|abroad|foreign)/iu],
  ["retention_limit", /shall not retain.{0,120}\d+\s*(years?|months?)/iu],
  ["retention", /(?<!not )retain.{0,120}\d+\s*(years?|months?)/iu],
  ["erasure", /\b(erase|erasure|delete|deletion)\b/iu],
  ["breach", /breach.{0,200}\d+\s*hours|\d+\s*hours.{0,200}breach/iu],
];

function num(re: RegExp, s: string): number | undefined {
  const m = re.exec(s);
  if (m === null) {
    return undefined;
  }
  return Number(m[1]);
}

export function splitSentences(body: string): Array<string> {
  return body
    .split(/(?<=[.;])\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function sentenceObligations(d: LegalDoc, s: Section, sentence: string, startIndex: number): Array<Obligation> {
  if (!/\b(shall|must|may require|may request)\b/iu.test(sentence)) {
    return [];
  }
  const out: Array<Obligation> = [];
  for (const [topic, re] of PATTERNS) {
    if (!re.test(sentence) || (topic === "erasure" && /retain/iu.test(sentence))) {
      continue;
    }
    const ob: Obligation = {
      id: `${d.id}:${s.number}:${topic}:${startIndex + out.length}`,
      docId: d.id,
      docName: d.name,
      docVersion: d.version,
      jurisdiction: d.jurisdiction,
      section: s.number,
      sectionTitle: s.title,
      topic,
      quote: sentence,
    };
    const h = num(/(\d+)\s*hours/iu, sentence);
    const dy = num(/(\d+)\s*(?:business\s+)?days/iu, sentence);
    const y = num(/(\d+)\s*years?/iu, sentence);
    if (h !== undefined) {
      ob.hours = h;
    }
    if (dy !== undefined) {
      ob.days = dy;
    }
    if (y !== undefined) {
      ob.years = y;
    }
    out.push(ob);
  }
  return out;
}

export function extractObligations(docs: Array<LegalDoc>): Array<Obligation> {
  const out: Array<Obligation> = [];
  for (const d of docs) {
    for (const s of d.sections) {
      const nl = s.text.indexOf("\n");
      const body = nl === -1 ? s.text : s.text.slice(nl + 1);
      for (const sentence of splitSentences(body)) {
        out.push(...sentenceObligations(d, s, sentence, out.length));
      }
    }
  }
  return out;
}

// ---------- Citation verification (rule-based) ----------

export interface CitationResult {
  status: VerificationStatus;
  reason: string;
}

export function verifyCitation(docs: Array<LegalDoc>, docId: string, section: string, quote: string): CitationResult {
  const d = docs.find((x) => x.id === docId);
  if (d === undefined) {
    return { status: "Unverified", reason: "Source document not found in corpus" };
  }
  const s = d.sections.find((x) => x.number === section);
  if (s === undefined) {
    return { status: "Unverified", reason: `Section ${section} does not exist in ${d.name}` };
  }
  if (quote.trim().length < 15) {
    return { status: "Unverified", reason: "Quote too short to verify" };
  }
  if (!s.text.includes(quote) || !d.text.includes(quote)) {
    return { status: "Unverified", reason: "Quoted text does not match the current source wording" };
  }
  return { status: "Verified", reason: `Exact match in ${d.name} v${d.version}, Section ${section}` };
}

export function verifyObligation(docs: Array<LegalDoc>, o: Obligation): VerificationStatus {
  return verifyCitation(docs, o.docId, o.section, o.quote).status;
}

// ---------- Conflict detection ----------

function pairKey(a: Obligation, b: Obligation, kind: string): string {
  return [`${a.docId}:${a.section}`, `${b.docId}:${b.section}`].toSorted().join("|") + `|${kind}`;
}

export function detectConflicts(obs: Array<Obligation>, docs: Array<LegalDoc>): Array<Conflict> {
  const out: Array<Conflict> = [];
  const seen = new Set<string>();
  const add = (a: Obligation, b: Obligation, kind: string, type: "Direct" | "Indirect", explanation: string, resolution: string, review: boolean): void => {
    const key = pairKey(a, b, kind);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const ok = verifyObligation(docs, a) === "Verified" && verifyObligation(docs, b) === "Verified";
    out.push({
      id: `C-${String(out.length + 1).padStart(3, "0")}`,
      key,
      a,
      b,
      type,
      explanation,
      resolution,
      status: ok ? "Verified" : "Unverified",
      legalReview: review || !ok,
    });
  };
  for (const a of obs) {
    for (const b of obs) {
      if (a.jurisdiction === b.jurisdiction || a.id === b.id) {
        continue;
      }
      const ref = (o: Obligation): string => `${o.jurisdiction} §${o.section}`;
      if (a.topic === "localization" && b.topic === "cross_border_access") {
        add(a, b, "loc-access", "Direct",
          `${ref(a)} requires data to be stored in-territory, while ${ref(b)} lets a foreign regulator require access to records wherever they are stored. Granting remote access from abroad may conflict with the localization requirement.`,
          "Keep the primary copy in-region. Serve the foreign regulator through a supervised, read-only access gateway hosted in-region (no bulk export), with per-request legal approval, field-level minimisation and full audit logging. Whether in-region remote viewing satisfies both laws requires legal review.",
          true);
      }
      if (a.topic === "transfer_restriction" && b.topic === "cross_border_access") {
        add(a, b, "transfer-access", "Direct",
          `${ref(a)} restricts transfers outside the jurisdiction, while ${ref(b)} may require providing records to a foreign regulator.`,
          "Route every regulator request through a transfer-assessment step: release data only where the restricting statute's own conditions are met (e.g. an approved recipient country); otherwise escalate to legal counsel. Never release data by default.",
          true);
      }
      if (a.topic === "retention" && b.topic === "erasure") {
        add(a, b, "ret-erase", "Direct",
          `${ref(a)} mandates retaining records for ${a.years ?? "a fixed"} year(s), while ${ref(b)} grants an erasure right with a deadline. An erasure request may cover data the other statute requires to be kept.`,
          "Honour every erasure request: erase all data not covered by the retention statute within the stated deadline. Move only records that the retention clause names into a segregated, access-restricted retention vault, flagged with the statutory basis and auto-deleted when the retention period ends. Tell the data subject which records are retained and why. Whether the retention clause overrides erasure for those records requires legal review.",
          true);
      }
      if (a.topic === "retention" && b.topic === "retention_limit" && a.years !== undefined && b.years !== undefined && a.years > b.years) {
        add(a, b, "ret-limit", "Direct",
          `${ref(a)} requires keeping records for ${a.years} years, while ${ref(b)} forbids keeping personal information longer than ${b.years} years.`,
          "Partition records by the customer's governing jurisdiction so each statute applies only to its own data subjects. Where one record falls under both statutes, the conflict is unresolved and must go to legal review.",
          true);
      }
      if (a.topic === "breach" && b.topic === "breach" && a.hours !== undefined && b.hours !== undefined && a.hours < b.hours) {
        add(a, b, "breach", "Indirect",
          `Both statutes require breach notification but with different deadlines (${ref(a)}: ${a.hours} hours; ${ref(b)}: ${b.hours} hours) and possibly different recipients.`,
          `Run one incident workflow with a separate timer per jurisdiction, each set to the deadline stated in its statute (${a.hours}h and ${b.hours}h). Starting all notifications by the earliest deadline is an operational choice; no statutory deadline is changed.`,
          false);
      }
      if (a.topic === "localization" && b.topic === "localization" && a.docId < b.docId) {
        add(a, b, "loc-loc", "Indirect",
          `Both ${ref(a)} and ${ref(b)} require in-territory storage, creating overlapping localization obligations.`,
          "Deploy a separate regional data store per jurisdiction and pin each data subject's records to their jurisdiction's region.",
          false);
      }
    }
  }
  return out;
}

// ---------- Mandatory-rights safeguards ----------

const FORBIDDEN: Array<[RegExp, string]> = [
  [/(disable|remove|skip|ignore|deny)\w*\s+(all\s+)?(erasure|deletion)/iu, "Removes a mandatory erasure right"],
  [/(extend|delay|postpone|shorten)\w*\s+.{0,30}(notification|deadline)/iu, "Alters a statutory breach notification deadline"],
  [/(skip|avoid|bypass|circumvent)\w*\s+.{0,30}(notif|regulator|obligation|localization)/iu, "Circumvents a mandatory obligation"],
  [/(waive|weaken)\w*\s+.{0,30}(right|obligation)/iu, "Weakens a mandatory right"],
];

export function checkSafeguards(text: string): Array<string> {
  return FORBIDDEN.flatMap(([re, why]) => (re.test(text) ? [why] : []));
}

// ---------- Architecture & policy ----------

function cite(o: Obligation): string {
  return `${o.docName}, Section ${o.section} (${o.jurisdiction})`;
}

export interface ArchitectureResult {
  areas: Array<ArchArea>;
  checklist: Array<string>;
}

export function generateArchitecture(obs: Array<Obligation>, conflicts: Array<Conflict>): ArchitectureResult {
  const by = (t: Topic): Array<Obligation> => obs.filter((o) => o.topic === t);
  const loc = by("localization");
  const tr = [...by("transfer_restriction"), ...by("cross_border_access")];
  const ret = [...by("retention"), ...by("retention_limit")];
  const er = by("erasure");
  const br = by("breach");
  const regions = [...new Set(loc.map((o) => o.jurisdiction))];
  const areas: Array<ArchArea> = [
    {
      area: "Recommended system architecture",
      statutoryBasis: [...new Set(obs.map((o) => cite(o)))],
      recommendations: [
        "Jurisdiction-aware service layer: every record is tagged with the data subject's governing jurisdiction at write time.",
        "Central policy engine evaluates each read, export, retention and deletion action against the cited statutory obligations.",
        conflicts.some((c) => c.legalReview) ? "Unresolved conflicts are routed to a legal-review queue; affected features stay disabled until signed off." : "No conflicts currently require legal review.",
      ],
    },
    {
      area: "Data storage and processing",
      statutoryBasis: loc.map((o) => cite(o)),
      recommendations: regions.length > 0
        ? [`Dedicated regional data stores for: ${regions.join(", ")}. Primary copies never leave their region.`, "Encryption keys are held in the same region as the data they protect."]
        : ["No localization obligation found in the corpus; a single region may be used, subject to legal review."],
    },
    {
      area: "Cross-border data transfer controls",
      statutoryBasis: tr.map((o) => cite(o)),
      recommendations: tr.length > 0
        ? ["Every outbound transfer passes a transfer-assessment gate that checks the destination against the restricting statute's conditions.", "Regulator access requests use an in-region, read-only gateway with request-level legal approval; no bulk exports."]
        : ["No transfer restriction found in the corpus."],
    },
    {
      area: "Access control policies",
      statutoryBasis: [...loc, ...tr].map((o) => cite(o)),
      recommendations: ["Role-based access with jurisdiction scoping: staff only see data for the jurisdictions they are cleared for.", "Break-glass access for regulator requests needs two approvers and is time-boxed."],
    },
    {
      area: "Audit logging",
      statutoryBasis: [...tr, ...br].map((o) => cite(o)),
      recommendations: ["Append-only, tamper-evident log of every access, transfer, erasure and notification, stored in-region.", "Each log entry records the statutory basis relied on for the action."],
    },
    {
      area: "Data retention and deletion workflows",
      statutoryBasis: [...ret, ...er].map((o) => cite(o)),
      recommendations: [
        ...er.map((o) => `Erasure requests under ${o.jurisdiction} §${o.section} are completed within the deadline stated in that section${o.days === undefined ? "" : ` (${o.days} days)`}.`),
        ...ret.map((o) => `Records covered by ${o.jurisdiction} §${o.section} are handled according to that section${o.years === undefined ? "" : ` (${o.years} years)`}, then deleted automatically.`),
        "Data held under a retention obligation is moved to a segregated vault, restricted to compliance staff, and is never used for other purposes.",
      ],
    },
    {
      area: "Breach notification workflows",
      statutoryBasis: br.map((o) => cite(o)),
      recommendations: br.length > 0
        ? [...br.map((o) => `Timer for ${o.jurisdiction}: notify as required by §${o.section} within ${o.hours ?? "the stated"} hours.`), "Incident commander gets a single dashboard showing every running jurisdictional clock."]
        : ["No breach notification obligation found in the corpus."],
    },
  ];
  const checklist = [
    ...obs.map((o) => `[${o.jurisdiction} §${o.section}] Implement control for: ${TOPIC_LABELS[o.topic]}`),
    ...conflicts.flatMap((c) => (c.legalReview ? [`[${c.id}] Obtain qualified legal sign-off before launch`] : [])),
    "Re-run LexForge whenever a statute in the corpus is amended",
  ];
  return { areas, checklist };
}

export function generatePolicy(input: AnalysisInput, obs: Array<Obligation>, conflicts: Array<Conflict>, areas: Array<ArchArea>): string {
  const lines: Array<string> = [
    `# Compliance Policy & Technical Specification — ${input.name}`,
    "",
    `Product: ${input.product}`,
    `Feature: ${input.feature}`,
    `Sector: ${input.sector}`,
    `Jurisdictions: ${input.jurisdictions.join(", ")}`,
    "",
    "> DRAFT — not legal advice. Must be reviewed by qualified legal professionals before implementation.",
    "",
    "## 1. Statutory requirements (verbatim)",
  ];
  for (const o of obs) {
    lines.push(`- **${TOPIC_LABELS[o.topic]}** — ${cite(o)}: "${o.quote}"`);
  }
  lines.push("", "## 2. Conflicts", "");
  for (const c of conflicts) {
    lines.push(`- **${c.id} (${c.type}, ${c.status})** ${c.explanation}${c.legalReview ? " **[Requires legal review]**" : ""}`);
  }
  lines.push("", "## 3. Technical recommendations (not statutory text)");
  for (const a of areas) {
    lines.push("", `### ${a.area}`);
    for (const r of a.recommendations) {
      lines.push(`- ${r}`);
    }
    if (a.statutoryBasis.length > 0) {
      lines.push(`- _Basis:_ ${a.statutoryBasis.join("; ")}`);
    }
  }
  return lines.join("\n");
}

// ---------- Pipeline ----------

export function runPipeline(input: AnalysisInput, allDocs: Array<LegalDoc>, version: number, reason: string, at: string): AnalysisVersion {
  const docs = allDocs.filter((d) => input.docIds.includes(d.id) && input.jurisdictions.includes(d.jurisdiction));
  const log: Array<AgentLogEntry> = [];
  const hits = retrieve(`${input.product} ${input.feature} ${input.sector}`, docs);
  log.push({ agent: "Document Retrieval Agent", message: `Ranked ${hits.length} statutory sections from ${docs.length} document(s).` });
  const obs = extractObligations(docs);
  log.push({ agent: "Regulatory Analysis Agent", message: `Extracted ${obs.length} obligations across ${new Set(obs.map((o) => o.jurisdiction)).size} jurisdiction(s).` });
  const conflicts = detectConflicts(obs, docs);
  log.push({ agent: "Conflict Detection Agent", message: `Found ${conflicts.filter((c) => c.type === "Direct").length} direct and ${conflicts.filter((c) => c.type === "Indirect").length} indirect conflicts.` });
  const claims: Array<ClaimCheck> = obs.map((o) => {
    const v = verifyCitation(docs, o.docId, o.section, o.quote);
    return { claim: TOPIC_LABELS[o.topic], docName: o.docName, section: o.section, quote: o.quote, status: v.status, reason: v.reason };
  });
  log.push({ agent: "Legal Verification Agent", message: `${claims.filter((c) => c.status === "Verified").length}/${claims.length} citations verified verbatim against the corpus.` });
  const { areas, checklist } = generateArchitecture(obs, conflicts);
  const violations = areas.flatMap((a) => a.recommendations.flatMap(checkSafeguards));
  log.push({ agent: "Architecture Agent", message: `Generated ${areas.length} architecture areas. Safeguard violations: ${violations.length}.` });
  const policy = generatePolicy(input, obs, conflicts, areas);
  log.push({ agent: "Policy Generation Agent", message: "Generated compliance policy and technical specification." });
  const docVersions: Record<string, number> = {};
  for (const d of docs) {
    docVersions[d.id] = d.version;
  }
  return { version, createdAt: at, reason, docVersions, hits, obligations: obs, conflicts, architecture: areas, checklist, policy, claims, log };
}

// ---------- Amendments ----------

export function amendDoc(doc: LegalDoc, section: string, newSectionText: string, at: string): LegalDoc {
  const s = doc.sections.find((x) => x.number === section);
  if (s === undefined) {
    throw new Error(`Section ${section} not found`);
  }
  const text = doc.text.replace(s.text, newSectionText.trim());
  const version = doc.version + 1;
  return { ...doc, text, version, sections: parseSections(text), history: [...doc.history, { version, text, at, note: `Amended Section ${section}` }] };
}

export function wordDiff(a: string, b: string): Array<{ op: "same" | "add" | "del"; text: string }> {
  const x = a.split(/\s+/u);
  const y = b.split(/\s+/u);
  const dp: Array<Array<number>> = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      const row = dp[i] ?? [];
      row[j] = x[i] === y[j] ? (dp[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(dp[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const out: Array<{ op: "same" | "add" | "del"; text: string }> = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      out.push({ op: "same", text: x[i] ?? "" });
      i++;
      j++;
    } else if (j < y.length && (i >= x.length || (dp[i]?.[j + 1] ?? 0) >= (dp[i + 1]?.[j] ?? 0))) {
      out.push({ op: "add", text: y[j] ?? "" });
      j++;
    } else {
      out.push({ op: "del", text: x[i] ?? "" });
      i++;
    }
  }
  return out;
}

function label(c: Conflict): string {
  return `${c.id}: ${c.a.jurisdiction} §${c.a.section} vs ${c.b.jurisdiction} §${c.b.section}`;
}

export function reEvaluate(analysis: Analysis, oldDoc: LegalDoc, newDocs: Array<LegalDoc>, section: string, at: string): Analysis {
  const prev = analysis.versions.at(-1);
  const newDoc = newDocs.find((d) => d.id === oldDoc.id);
  if (prev === undefined || newDoc === undefined) {
    return analysis;
  }
  const next = runPipeline(analysis.input, newDocs, prev.version + 1, `Amendment: ${oldDoc.name} §${section}`, at);
  const prevKeys = new Map(prev.conflicts.map((c) => [c.key, c]));
  const nextKeys = new Map(next.conflicts.map((c) => [c.key, c]));
  const touches = (c: Conflict): boolean => [c.a, c.b].some((o) => o.docId === oldDoc.id && o.section === section);
  const changed = next.conflicts.filter((c) => {
    const p = prevKeys.get(c.key);
    return p !== undefined && touches(c) && (p.a.quote !== c.a.quote || p.b.quote !== c.b.quote || p.explanation !== c.explanation);
  });
  const newSec = newDoc.sections.find((s) => s.number === section);
  const oldSec = oldDoc.sections.find((s) => s.number === section);
  const isAmended = (o: Obligation): boolean => o.docId === oldDoc.id && o.section === section;
  const outdated = prev.obligations.flatMap((o) =>
    isAmended(o) && verifyCitation(newDocs, o.docId, o.section, o.quote).status === "Unverified"
      ? [`${TOPIC_LABELS[o.topic]} recommendation based on "${o.quote}" no longer matches the statute`]
      : [],
  );
  const regenerated = next.architecture.flatMap((a) =>
    a.statutoryBasis.some((s) => s.includes(newDoc.name) && s.includes(`Section ${section} `)) ? [a.area] : [],
  );
  next.impact = {
    docName: newDoc.name,
    section,
    oldText: oldSec?.text ?? "",
    newText: newSec?.text ?? "",
    affectedObligations: [...prev.obligations, ...next.obligations].flatMap((o) => (isAmended(o) ? [`${TOPIC_LABELS[o.topic]} (v${o.docVersion}): ${o.quote}`] : [])),
    removedConflicts: prev.conflicts.flatMap((c) => (nextKeys.has(c.key) ? [] : [label(c)])),
    addedConflicts: next.conflicts.flatMap((c) => (prevKeys.has(c.key) ? [] : [label(c)])),
    changedConflicts: changed.map((c) => label(c)),
    outdatedRecommendations: outdated,
    regeneratedAreas: regenerated,
  };
  next.log.push({ agent: "Amendment Monitoring Agent", message: `Detected amendment to ${newDoc.name} §${section} (v${oldDoc.version} → v${newDoc.version}); analysis re-evaluated as version ${next.version}.` });
  return { ...analysis, versions: [...analysis.versions, next] };
}
