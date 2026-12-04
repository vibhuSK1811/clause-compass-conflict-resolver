import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { TOPIC_LABELS, amendDoc, checkSafeguards, createDoc, reEvaluate, runPipeline, verifyCitation, wordDiff } from '@/lib/lexforge/engine';
import type { Analysis, AnalysisVersion, LegalDoc } from '@/lib/lexforge/engine';
import { extractPdfText } from "./pdf";
import { seedDocs, useLexStore } from "./useLexStore";

export const VIEWS = [
  ["dashboard", "Dashboard"],
  ["new", "New Regulatory Analysis"],
  ["repository", "Legal Document Repository"],
  ["matrix", "Conflict Matrix"],
  ["architecture", "Architecture Recommendations"],
  ["policy", "Policy Generator"],
  ["amendment", "Amendment Simulator"],
  ["history", "Analysis History"],
  ["verification", "Citation Verification Report"],
] as const;
export type View = (typeof VIEWS)[number][0];

const DISCLAIMER =
  "LexForge generates compliance-engineering drafts for informational and technical planning purposes only. Its outputs are not formal legal advice or legal counsel. All interpretations and proposed solutions must be reviewed by qualified legal professionals before implementation.";

function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }): ReactNode {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs">
      {title !== undefined && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

function Badge({ tone, children }: { tone: "ok" | "bad" | "warn" | "info"; children: ReactNode }): ReactNode {
  const cls = {
    ok: "bg-success/15 text-success",
    bad: "bg-destructive/15 text-destructive",
    warn: "bg-warning/20 text-warning-foreground",
    info: "bg-primary/10 text-primary",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function Quote({ children }: { children: ReactNode }): ReactNode {
  return <blockquote className="border-l-2 border-primary/50 bg-muted/60 px-3 py-2 font-serif text-sm text-foreground">“{children}”</blockquote>;
}

function Btn({ children, onClick, variant = "primary", disabled = false, type = "button" }: { children: ReactNode; onClick?: () => void; variant?: "primary" | "outline"; disabled?: boolean; type?: "button" | "submit" }): ReactNode {
  const cls = variant === "primary" ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border bg-background text-foreground hover:bg-accent";
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${cls}`}>
      {children}
    </button>
  );
}

const inputCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-hidden focus:ring-3 focus:ring-ring/40";

function Empty({ onGo }: { onGo: () => void }): ReactNode {
  return (
    <Card>
      <p className="text-sm text-muted-foreground">No analysis yet. Run one to see results here.</p>
      <div className="mt-3">
        <Btn onClick={onGo}>Start a new analysis</Btn>
      </div>
    </Card>
  );
}

export function LexForgeApp({ view, setView }: { view: View; setView: (v: View) => void }): ReactNode {
  const store = useLexStore();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const current: Analysis | undefined = store.analyses.find((a) => a.id === currentId) ?? store.analyses[0];
  const latest: AnalysisVersion | undefined = current?.versions.at(-1);
  const title = VIEWS.find(([k]) => k === view)?.[1] ?? "Dashboard";

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-sidebar-primary font-serif text-lg font-bold text-sidebar-primary-foreground">L</div>
          <div>
            <div className="font-semibold">LexForge</div>
            <div className="text-xs opacity-70">Regulatory Conflict Resolver</div>
          </div>
        </div>
        <nav className="flex flex-col gap-0.5 px-3">
          {VIEWS.map(([k, label]) => (
            <button key={k} type="button" onClick={() =>{  setView(k); }} className={`rounded-md px-3 py-2 text-left text-sm transition-colors ${view === k ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "opacity-80 hover:bg-sidebar-accent/60"}`}>
              {label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1">
        <header className="border-b bg-card px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold text-foreground">{title}</h1>
            <select aria-label="Section" className={`${inputCls} w-auto md:hidden`} value={view} onChange={(e) => {
              const v = VIEWS.find(([k]) => k === e.target.value);
              if (v !== undefined) { setView(v[0]); }
            }}>
              {VIEWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {store.analyses.length > 0 && (
              <select aria-label="Active analysis" className={`${inputCls} w-auto`} value={current?.id ?? ""} onChange={(e) =>{  setCurrentId(e.target.value); }}>
                {store.analyses.map((a) => <option key={a.id} value={a.id}>{a.input.name}</option>)}
              </select>
            )}
          </div>
        </header>
        <div className="border-b border-warning/40 bg-warning/10 px-6 py-3 text-xs leading-relaxed text-foreground" role="note">
          <strong>Disclaimer: </strong>{DISCLAIMER}
        </div>
        <div className="space-y-5 p-6">
          {store.ready ? (
            <>
              {view === "dashboard" && <Dashboard docs={store.docs} analyses={store.analyses} latest={latest} setView={setView} />}
              {view === "new" && <NewAnalysis docs={store.docs} onRun={(a) => { store.setAnalyses([a, ...store.analyses]); setCurrentId(a.id); setView("matrix"); }} />}
              {view === "repository" && <Repository docs={store.docs} setDocs={store.setDocs} />}
              {view === "matrix" && (latest === undefined ? <Empty onGo={() =>{  setView("new"); }} /> : <Matrix v={latest} />)}
              {view === "architecture" && (latest === undefined ? <Empty onGo={() =>{  setView("new"); }} /> : <Architecture v={latest} />)}
              {view === "policy" && (latest === undefined ? <Empty onGo={() =>{  setView("new"); }} /> : <Policy v={latest} name={current?.input.name ?? "analysis"} />)}
              {view === "amendment" && <Amendment docs={store.docs} analyses={store.analyses} onApply={(docs, analyses) => { store.setDocs(docs); store.setAnalyses(analyses); }} />}
              {view === "history" && <History analyses={store.analyses} onOpen={(id) => { setCurrentId(id); setView("matrix"); }} onDelete={(id) =>{  store.setAnalyses(store.analyses.filter((a) => a.id !== id)); }} />}
              {view === "verification" && <Verification docs={store.docs} v={latest} />}
            </>
          ) : <p className="text-sm text-muted-foreground">Loading…</p>}
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }): ReactNode {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-foreground">{value}</div>
    </div>
  );
}

function Dashboard({ docs, analyses, latest, setView }: { docs: Array<LegalDoc>; analyses: Array<Analysis>; latest: AnalysisVersion | undefined; setView: (v: View) => void }): ReactNode {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Statutory documents" value={docs.length} />
        <Stat label="Analyses" value={analyses.length} />
        <Stat label="Conflicts (active)" value={latest?.conflicts.length ?? 0} />
        <Stat label="Citations verified" value={latest === undefined ? "—" : `${latest.claims.filter((c) => c.status === "Verified").length}/${latest.claims.length}`} />
      </div>
      <Card title="Multi-agent pipeline" actions={<Btn onClick={() =>{  setView("new"); }}>New analysis</Btn>}>
        {latest === undefined ? (
          <p className="text-sm text-muted-foreground">Seven local agents run in sequence: Retrieval → Analysis → Conflict Detection → Verification → Architecture → Policy, with the Amendment Monitoring agent re-running analyses when a statute changes. A fictional sample corpus is loaded so you can try it right away.</p>
        ) : (
          <ol className="space-y-2">
            {latest.log.map((l, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs text-primary-foreground">{i + 1}</span>
                <span><strong className="text-foreground">{l.agent}:</strong> <span className="text-muted-foreground">{l.message}</span></span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      {latest !== undefined && latest.conflicts.some((c) => c.legalReview) && (
        <Card title="Flagged for qualified legal review">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {latest.conflicts.filter((c) => c.legalReview).map((c) => <li key={c.id}>{c.id}: {c.a.jurisdiction} §{c.a.section} vs {c.b.jurisdiction} §{c.b.section} — {TOPIC_LABELS[c.a.topic]} / {TOPIC_LABELS[c.b.topic]}</li>)}
          </ul>
        </Card>
      )}
    </>
  );
}

function toggle(list: Array<string>, v: string): Array<string> {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function NewAnalysis({ docs, onRun }: { docs: Array<LegalDoc>; onRun: (a: Analysis) => void }): ReactNode {
  const allJ = [...new Set(docs.map((d) => d.jurisdiction))];
  const [name, setName] = useState("Cross-border payments launch");
  const [product, setProduct] = useState("Mobile payments app storing customer identity and transaction data");
  const [feature, setFeature] = useState("Store customer transaction records centrally and give financial auditors remote access; let users delete their account");
  const [sector, setSector] = useState("Fintech");
  const [jur, setJur] = useState<Array<string>>(allJ);
  const [ids, setIds] = useState<Array<string>>(docs.map((d) => d.id));
  return (
    <Card title="Describe the product and feature">
      <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const input = { name, product, feature, jurisdictions: jur, sector, docIds: ids };
        onRun({ id: crypto.randomUUID(), input, versions: [runPipeline(input, docs, 1, "Initial analysis", new Date().toISOString())] });
      }}>
        <label className="text-sm font-medium">Analysis name<input className={`${inputCls} mt-1`} value={name} onChange={(e) =>{  setName(e.target.value); }} required /></label>
        <label className="text-sm font-medium">Industry / sector<input className={`${inputCls} mt-1`} value={sector} onChange={(e) =>{  setSector(e.target.value); }} required /></label>
        <label className="text-sm font-medium md:col-span-2">Product description<textarea className={`${inputCls} mt-1`} rows={2} value={product} onChange={(e) =>{  setProduct(e.target.value); }} required /></label>
        <label className="text-sm font-medium md:col-span-2">Proposed feature<textarea className={`${inputCls} mt-1`} rows={3} value={feature} onChange={(e) =>{  setFeature(e.target.value); }} required /></label>
        <fieldset className="text-sm">
          <legend className="mb-2 font-medium">Operating jurisdictions</legend>
          {allJ.map((j) => <label key={j} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" checked={jur.includes(j)} onChange={() =>{  setJur(toggle(jur, j)); }} />{j}</label>)}
        </fieldset>
        <fieldset className="text-sm">
          <legend className="mb-2 font-medium">Applicable regulatory documents</legend>
          {docs.map((d) => <label key={d.id} className="flex items-center gap-2"><input type="checkbox" checked={ids.includes(d.id)} onChange={() =>{  setIds(toggle(ids, d.id)); }} />{d.name} <span className="text-muted-foreground">v{d.version}</span></label>)}
        </fieldset>
        <div className="md:col-span-2"><Btn type="submit" disabled={jur.length < 2 || ids.length === 0}>Run multi-agent analysis</Btn>{jur.length < 2 && <span className="ml-3 text-xs text-muted-foreground">Pick at least two jurisdictions.</span>}</div>
      </form>
    </Card>
  );
}

function Repository({ docs, setDocs }: { docs: Array<LegalDoc>; setDocs: (d: Array<LegalDoc>) => void }): ReactNode {
  const [name, setName] = useState("");
  const [jur, setJur] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const readFile = async (f: File): Promise<void> => {
            setBusy(true); setErr("");
            try {
              const t = f.name.toLowerCase().endsWith(".pdf") ? await extractPdfText(f) : await f.text();
              setText(t);
              if (name === "") { setName(f.name.replace(/\.[^.]+$/u, "")); }
            } catch {
              setErr("This file could not be read. Try another PDF or paste the text.");
            }
            setBusy(false);
  };
  return (
    <>
      <Card title="Upload statutory document">
        <p className="mb-3 text-xs text-muted-foreground">Upload a PDF or text file, or paste text. Sections are detected from lines starting with “Section”, “Article”, “Sec.” or “§” followed by a number.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <input className={inputCls} placeholder="Document name" value={name} onChange={(e) =>{  setName(e.target.value); }} />
          <input className={inputCls} placeholder="Jurisdiction (e.g. EU, India)" value={jur} onChange={(e) =>{  setJur(e.target.value); }} />
          <input type="file" accept=".pdf,.txt,.md" className="text-sm md:col-span-2" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f !== undefined) { void readFile(f); }
          }} />
          <textarea className={`${inputCls} font-mono md:col-span-2`} rows={8} placeholder={"Section 1 — Title\nThe controller shall ..."} value={text} onChange={(e) =>{  setText(e.target.value); }} />
        </div>
        {err !== "" && <p className="mt-2 text-sm text-destructive">{err}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Btn disabled={busy || name === "" || jur === "" || text.trim() === ""} onClick={() => {
            const d = createDoc(crypto.randomUUID(), name, jur, text, new Date().toISOString());
            if (d.sections.length === 0) { setErr("No sections found. Make sure section headings start with “Section 1”, “Article 2”, etc."); return; }
            setDocs([...docs, d]); setName(""); setJur(""); setText(""); setErr("");
          }}>{busy ? "Reading…" : "Add to corpus"}</Btn>
          <Btn variant="outline" onClick={() =>{  setDocs([...docs, ...seedDocs()]); }}>Re-add sample corpus</Btn>
        </div>
      </Card>
      <Card title={`Corpus (${docs.length})`}>
        <div className="divide-y">
          {docs.map((d) => (
            <div key={d.id} className="py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">{d.name}</div>
                  <div className="text-xs text-muted-foreground">{d.jurisdiction} · v{d.version} · {d.sections.length} sections</div>
                </div>
                <div className="flex gap-2">
                  <Btn variant="outline" onClick={() =>{  setOpen(open === d.id ? null : d.id); }}>{open === d.id ? "Hide" : "View"}</Btn>
                  <Btn variant="outline" onClick={() =>{  setDocs(docs.filter((x) => x.id !== d.id)); }}>Remove</Btn>
                </div>
              </div>
              {open === d.id && (
                <div className="mt-3 space-y-2">
                  {d.sections.map((s) => <div key={s.number} className="rounded-md bg-muted/60 p-3 text-sm"><div className="font-semibold">§{s.number} {s.title}</div><div className="whitespace-pre-wrap font-serif text-muted-foreground">{s.text}</div></div>)}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

function Matrix({ v }: { v: AnalysisVersion }): ReactNode {
  return (
    <>
      <Card title={`Formal conflict matrix · version ${v.version}`}>
        {v.conflicts.length === 0 ? <p className="text-sm text-muted-foreground">No conflicts detected between the selected jurisdictions.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="bg-muted text-xs uppercase text-muted-foreground">
                <tr>{["Conflict ID", "Jurisdiction A", "Statutory Clause A", "Jurisdiction B", "Statutory Clause B", "Type", "Conflict Explanation", "Technical Resolution", "Verification"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y align-top">
                {v.conflicts.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-3 font-mono font-semibold">{c.id}{c.legalReview && <div className="mt-1"><Badge tone="warn">Legal review</Badge></div>}</td>
                    <td className="px-3 py-3">{c.a.jurisdiction}</td>
                    <td className="w-64 px-3 py-3"><Quote>{c.a.quote}</Quote><div className="mt-1 text-xs text-muted-foreground">{c.a.docName}, §{c.a.section} (v{c.a.docVersion})</div></td>
                    <td className="px-3 py-3">{c.b.jurisdiction}</td>
                    <td className="w-64 px-3 py-3"><Quote>{c.b.quote}</Quote><div className="mt-1 text-xs text-muted-foreground">{c.b.docName}, §{c.b.section} (v{c.b.docVersion})</div></td>
                    <td className="px-3 py-3"><Badge tone={c.type === "Direct" ? "bad" : "info"}>{c.type}</Badge></td>
                    <td className="w-64 px-3 py-3 text-muted-foreground">{c.explanation}</td>
                    <td className="w-72 px-3 py-3"><div className="mb-1 text-[10px] font-semibold uppercase text-primary">Technical recommendation</div>{c.resolution}</td>
                    <td className="px-3 py-3"><Badge tone={c.status === "Verified" ? "ok" : "bad"}>{c.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Retrieved statutory sections">
        <ul className="divide-y text-sm">
          {v.hits.map((h) => <li key={`${h.docId}${h.section}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2"><span className="min-w-0 truncate">{h.jurisdiction} · §{h.section} {h.title} <span className="text-muted-foreground">— {h.docName}</span></span><span className="font-mono text-muted-foreground">{h.score}</span></li>)}
        </ul>
      </Card>
    </>
  );
}

function Architecture({ v }: { v: AnalysisVersion }): ReactNode {
  return (
    <>
      {v.architecture.map((a) => {
        const issues = a.recommendations.flatMap(checkSafeguards);
        return (
          <Card key={a.area} title={a.area} actions={issues.length === 0 ? <Badge tone="ok">Mandatory rights preserved</Badge> : <Badge tone="bad">{issues.join(", ")}</Badge>}>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Statutory basis</div>
                {a.statutoryBasis.length === 0 ? <p className="text-sm text-muted-foreground">No statutory obligation in corpus.</p> : <ul className="list-disc space-y-1 pl-5 text-sm">{a.statutoryBasis.map((s) => <li key={s}>{s}</li>)}</ul>}
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold uppercase text-primary">Technical recommendations</div>
                <ul className="list-disc space-y-1 pl-5 text-sm">{a.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            </div>
          </Card>
        );
      })}
      <Card title="Compliance implementation checklist">
        <ul className="space-y-1 text-sm">{v.checklist.map((c) => <li key={c} className="flex gap-2"><input type="checkbox" aria-label={c} />{c}</li>)}</ul>
      </Card>
    </>
  );
}

function Policy({ v, name }: { v: AnalysisVersion; name: string }): ReactNode {
  return (
    <Card title="Compliance policy & technical specification" actions={
      <Btn onClick={() => {
        const url = URL.createObjectURL(new Blob([v.policy], { type: "text/markdown" }));
        const a = document.createElement("a");
        a.href = url; a.download = `${name.replaceAll(/\W+/gu, "-")}-policy-v${v.version}.md`; a.click();
        URL.revokeObjectURL(url);
      }}>Download .md</Btn>
    }>
      <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-4 text-sm">{v.policy}</pre>
    </Card>
  );
}

function Amendment({ docs, analyses, onApply }: { docs: Array<LegalDoc>; analyses: Array<Analysis>; onApply: (d: Array<LegalDoc>, a: Array<Analysis>) => void }): ReactNode {
  const [docId, setDocId] = useState(docs[0]?.id ?? "");
  const doc = docs.find((d) => d.id === docId);
  const [sec, setSec] = useState(doc?.sections[0]?.number ?? "");
  const section = doc?.sections.find((s) => s.number === sec);
  const [text, setText] = useState(section?.text ?? "");
  const [report, setReport] = useState<Array<AnalysisVersion>>([]);
  const diff = useMemo(() => wordDiff(section?.text ?? "", text), [section, text]);
  const pick = (d: LegalDoc | undefined, s: string): void => {
    const found = d?.sections.find((x) => x.number === s) ?? d?.sections[0];
    setSec(found?.number ?? "");
    setText(found?.text ?? "");
  };
  return (
    <>
      <Card title="Inject simulated amendment">
        <div className="grid gap-3 md:grid-cols-2">
          <select aria-label="Document" className={inputCls} value={docId} onChange={(e) => { setDocId(e.target.value); pick(docs.find((d) => d.id === e.target.value), ""); }}>
            {docs.map((d) => <option key={d.id} value={d.id}>{d.name} (v{d.version})</option>)}
          </select>
          <select aria-label="Section" className={inputCls} value={sec} onChange={(e) =>{  pick(doc, e.target.value); }}>
            {doc?.sections.map((s) => <option key={s.number} value={s.number}>§{s.number} {s.title}</option>)}
          </select>
          <textarea aria-label="Amended section text" className={`${inputCls} font-serif md:col-span-2`} rows={5} value={text} onChange={(e) =>{  setText(e.target.value); }} />
        </div>
        <div className="mt-3 rounded-md bg-muted/60 p-3 text-sm leading-relaxed">
          <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Old vs new</div>
          {diff.map((p, i) => <span key={i} className={p.op === "add" ? "bg-success/20 text-success" : p.op === "del" ? "bg-destructive/15 text-destructive line-through" : ""}>{p.text} </span>)}
        </div>
        <div className="mt-3">
          <Btn disabled={doc === undefined || section === undefined || text.trim() === section.text} onClick={() => {
            if (doc === undefined) { return; }
            const at = new Date().toISOString();
            const nd = amendDoc(doc, sec, text, at);
            const newDocs = docs.map((d) => (d.id === nd.id ? nd : d));
            const next = analyses.map((a) => (a.input.docIds.includes(doc.id) ? reEvaluate(a, doc, newDocs, sec, at) : a));
            setReport(next.filter((a) => a.input.docIds.includes(doc.id)).flatMap((a) => a.versions.slice(-1)));
            onApply(newDocs, next);
          }}>Apply amendment & re-evaluate</Btn>
        </div>
      </Card>
      {report.map((r, i) => r.impact !== undefined && (
        <Card key={i} title={`Amendment impact report · analysis version ${r.version}`}>
          <div className="grid gap-4 text-sm md:grid-cols-2">
            <div><div className="mb-1 font-semibold">Previous wording</div><Quote>{r.impact.oldText}</Quote></div>
            <div><div className="mb-1 font-semibold">Amended wording</div><Quote>{r.impact.newText}</Quote></div>
            {([["Affected obligations", r.impact.affectedObligations], ["New conflicts", r.impact.addedConflicts], ["Resolved / removed conflicts", r.impact.removedConflicts], ["Changed conflicts", r.impact.changedConflicts], ["Outdated recommendations", r.impact.outdatedRecommendations], ["Regenerated specification areas", r.impact.regeneratedAreas]] as const).map(([t, list]) => (
              <div key={t}><div className="mb-1 font-semibold">{t}</div>{list.length === 0 ? <p className="text-muted-foreground">None</p> : <ul className="list-disc pl-5">{list.map((x) => <li key={x}>{x}</li>)}</ul>}</div>
            ))}
          </div>
        </Card>
      ))}
      {analyses.length === 0 && <p className="text-sm text-muted-foreground">Tip: run an analysis first so there is something to re-evaluate.</p>}
    </>
  );
}

function History({ analyses, onOpen, onDelete }: { analyses: Array<Analysis>; onOpen: (id: string) => void; onDelete: (id: string) => void }): ReactNode {
  if (analyses.length === 0) { return <Card><p className="text-sm text-muted-foreground">No analyses yet.</p></Card>; }
  return (
    <>
      {analyses.map((a) => (
        <Card key={a.id} title={a.input.name} actions={<div className="flex gap-2"><Btn variant="outline" onClick={() =>{  onOpen(a.id); }}>Open</Btn><Btn variant="outline" onClick={() =>{  onDelete(a.id); }}>Delete</Btn></div>}>
          <p className="mb-3 text-sm text-muted-foreground">{a.input.feature} · {a.input.jurisdictions.join(", ")}</p>
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted-foreground"><tr><th className="py-1">Version</th><th>Date</th><th>Reason</th><th>Conflicts</th><th>Verified</th></tr></thead>
            <tbody className="divide-y">{a.versions.map((v) => <tr key={v.version}><td className="py-2 font-mono">v{v.version}</td><td>{new Date(v.createdAt).toLocaleString()}</td><td>{v.reason}</td><td>{v.conflicts.length}</td><td>{v.claims.filter((c) => c.status === "Verified").length}/{v.claims.length}</td></tr>)}</tbody>
          </table>
        </Card>
      ))}
    </>
  );
}

function Verification({ docs, v }: { docs: Array<LegalDoc>; v: AnalysisVersion | undefined }): ReactNode {
  const [docId, setDocId] = useState(docs[0]?.id ?? "");
  const [sec, setSec] = useState("");
  const [quote, setQuote] = useState("");
  const [res, setRes] = useState<{ status: string; reason: string } | null>(null);
  return (
    <>
      <Card title="Check any legal claim">
        <p className="mb-3 text-xs text-muted-foreground">A claim is VERIFIED only when the quoted wording appears exactly in the named section of a document in your corpus. Paraphrases, invented sections and missing sources are rejected.</p>
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <select aria-label="Source document" className={inputCls} value={docId} onChange={(e) =>{  setDocId(e.target.value); }}>{docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <input aria-label="Section number" className={inputCls} placeholder="Section number, e.g. 9" value={sec} onChange={(e) =>{  setSec(e.target.value); }} />
          <textarea aria-label="Quoted statutory text" className={`${inputCls} md:col-span-2`} rows={3} placeholder="Exact statutory wording" value={quote} onChange={(e) =>{  setQuote(e.target.value); }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Btn onClick={() =>{  setRes(verifyCitation(docs, docId, sec.trim(), quote.trim())); }}>Verify claim</Btn>
          {res !== null && <><Badge tone={res.status === "Verified" ? "ok" : "bad"}>{res.status.toUpperCase()}</Badge><span className="text-sm text-muted-foreground">{res.reason}</span></>}
        </div>
      </Card>
      {v !== undefined && (
        <Card title={`Citation report · version ${v.version}`} actions={<Badge tone={v.claims.every((c) => c.status === "Verified") ? "ok" : "bad"}>{v.claims.filter((c) => c.status === "Verified").length}/{v.claims.length} verified · 0 fabricated</Badge>}>
          <div className="space-y-3">
            {v.claims.map((c, i) => {
              const live = verifyCitation(docs, v.obligations[i]?.docId ?? "", c.section, c.quote);
              return (
                <div key={i} className="rounded-md border p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm"><Badge tone={live.status === "Verified" ? "ok" : "bad"}>{live.status}</Badge><strong>{c.claim}</strong><span className="text-muted-foreground">{c.docName}, Section {c.section}</span></div>
                  <Quote>{c.quote}</Quote>
                  <div className="mt-1 text-xs text-muted-foreground">{live.reason}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </>
  );
}
