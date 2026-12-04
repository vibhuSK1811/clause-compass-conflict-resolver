import { describe, expect, it } from "vitest";
import { SAMPLE_CORPUS } from "@/lib/lexforge/corpus";
import { amendDoc, checkSafeguards, createDoc, reEvaluate, runPipeline, verifyCitation } from '@/lib/lexforge/engine';
import type { Analysis, AnalysisInput, LegalDoc } from '@/lib/lexforge/engine';

const AT = "2026-01-01T00:00:00.000Z";
const docs: Array<LegalDoc> = SAMPLE_CORPUS.map((d, i) => createDoc(`d${i}`, d.name, d.jurisdiction, d.text, AT));
const input: AnalysisInput = {
  name: "Payments",
  product: "Cross-border payments app",
  feature: "Store customer transaction records and share with auditors",
  jurisdictions: ["Northland", "Eastmark", "Southvale"],
  sector: "Fintech",
  docIds: docs.map((d) => d.id),
};
const result = runPipeline(input, docs, 1, "test", AT);
const topicsOf = (j: string): Array<string> => result.conflicts.filter((c) => c.a.jurisdiction === j || c.b.jurisdiction === j).map((c) => `${c.a.topic}/${c.b.topic}`);

describe("conflict detection", () => {
  it("flags data localization versus cross-border audit access as direct", () => {
    const c = result.conflicts.find((x) => x.a.topic === "localization" && x.b.topic === "cross_border_access");
    expect(c?.type).toBe("Direct");
    expect(c?.legalReview).toBe(true);
  });
  it("flags data retention versus right to erasure", () => {
    expect(topicsOf("Eastmark")).toContain("retention/erasure");
  });
  it("flags differing breach notification deadlines without changing them", () => {
    const c = result.conflicts.find((x) => x.a.topic === "breach" && x.a.jurisdiction === "Eastmark" && x.b.jurisdiction === "Northland");
    expect(c?.a.hours).toBe(24);
    expect(c?.b.hours).toBe(72);
    expect(c?.resolution).toContain("24h");
    expect(c?.resolution).toContain("72h");
  });
});

describe("citation verification", () => {
  it("every generated citation matches the source corpus verbatim", () => {
    for (const o of result.obligations) {
      expect(verifyCitation(docs, o.docId, o.section, o.quote).status).toBe("Verified");
    }
    for (const c of result.conflicts) {
      expect(c.status).toBe("Verified");
    }
  });
  it("rejects a fabricated section number", () => {
    expect(verifyCitation(docs, "d0", "99", "Personal data of Northland residents shall be stored").status).toBe("Unverified");
  });
  it("rejects an unverified claim whose wording is not in the statute", () => {
    expect(verifyCitation(docs, "d0", "9", "the controller shall notify the authority within 7 days").status).toBe("Unverified");
  });
  it("rejects a citation to a missing document", () => {
    expect(verifyCitation(docs, "missing", "4", "Personal data of Northland residents shall be stored").status).toBe("Unverified");
  });
});

describe("mandatory rights preservation", () => {
  it("generated recommendations never weaken mandatory rights", () => {
    const text = result.architecture.flatMap((a) => a.recommendations).join("\n");
    expect(checkSafeguards(text)).toEqual([]);
  });
  it("rejects a workaround that removes erasure or extends deadlines", () => {
    expect(checkSafeguards("Disable erasure for premium users")).not.toEqual([]);
    expect(checkSafeguards("Extend the breach notification deadline to 10 days")).not.toEqual([]);
  });
});

describe("amendments", () => {
  it("re-evaluates an analysis when a conflicting amendment lands", () => {
    const analysis: Analysis = { id: "a1", input, versions: [result] };
    const old = docs[1];
    if (old === undefined) {
      throw new Error("missing doc");
    }
    const amended = amendDoc(old, "18", "Section 18 — Incident Reporting\nA regulated entity shall report any security breach affecting customer data to the Eastmark Financial Regulator within 12 hours of detection.", AT);
    const all = docs.map((d) => (d.id === amended.id ? amended : d));
    const next = reEvaluate(analysis, old, all, "18", AT);
    const v2 = next.versions[1];
    expect(next.versions).toHaveLength(2);
    expect(amended.version).toBe(2);
    expect(v2?.impact?.outdatedRecommendations.length).toBeGreaterThan(0);
    expect(v2?.obligations.find((o) => o.section === "18")?.hours).toBe(12);
    expect(verifyCitation(all, old.id, "18", "within 24 hours of detection").status).toBe("Unverified");
  });
});
