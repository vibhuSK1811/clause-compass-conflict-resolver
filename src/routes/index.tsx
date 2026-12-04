import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { LexForgeApp, VIEWS } from '@/components/lexforge/LexForgeApp';
import type { View } from '@/components/lexforge/LexForgeApp';

const searchSchema = z.object({ view: z.string().optional() });

function toView(raw: string | undefined): View {
  const hit = VIEWS.find(([k]) => k === raw);
  return hit === undefined ? "dashboard" : hit[0];
}

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "LexForge — Cross-Jurisdictional Regulatory Conflict Resolver" },
      { name: "description", content: "Citation-grounded multi-agent analysis of conflicting regulations across jurisdictions." },
      { property: "og:title", content: "LexForge — Regulatory Conflict Resolver" },
      { property: "og:description", content: "Citation-grounded multi-agent analysis of conflicting regulations across jurisdictions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const view = toView(Route.useSearch().view);
  const navigate = Route.useNavigate();
  return <LexForgeApp view={view} setView={(v) => void navigate({ search: { view: v } })} />;
}
