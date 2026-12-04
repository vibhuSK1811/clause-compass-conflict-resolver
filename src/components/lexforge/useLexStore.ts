import { useEffect, useState } from "react";
import { z } from "zod";
import { SAMPLE_CORPUS } from "@/lib/lexforge/corpus";
import { createDoc } from '@/lib/lexforge/engine';
import type { Analysis, LegalDoc } from '@/lib/lexforge/engine';

const KEY = "lexforge-state-v1";

interface Stored {
  docs: Array<LegalDoc>;
  analyses: Array<Analysis>;
}

const storedSchema = z.object({
  docs: z.array(z.custom<LegalDoc>((v) => v !== null && v !== undefined)),
  analyses: z.array(z.custom<Analysis>((v) => v !== null && v !== undefined)),
});

function loadStored(raw: string | null): Stored | null {
  if (raw === null) {
    return null;
  }
  try {
    const r = storedSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function seedDocs(): Array<LegalDoc> {
  const at = new Date().toISOString();
  return SAMPLE_CORPUS.map((d) => createDoc(crypto.randomUUID(), d.name, d.jurisdiction, d.text, at));
}

export interface LexStore {
  ready: boolean;
  docs: Array<LegalDoc>;
  analyses: Array<Analysis>;
  setDocs: (d: Array<LegalDoc>) => void;
  setAnalyses: (a: Array<Analysis>) => void;
}

export function useLexStore(): LexStore {
  const [ready, setReady] = useState(false);
  const [docs, setDocs] = useState<Array<LegalDoc>>([]);
  const [analyses, setAnalyses] = useState<Array<Analysis>>([]);
  useEffect(() => {
    const parsed = loadStored(window.localStorage.getItem(KEY));
    if (parsed === null) {
      setDocs(seedDocs());
    } else {
      setDocs(parsed.docs);
      setAnalyses(parsed.analyses);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) {
      window.localStorage.setItem(KEY, JSON.stringify({ docs, analyses }));
    }
  }, [ready, docs, analyses]);
  return { ready, docs, analyses, setDocs, setAnalyses };
}
