import type { Metadata } from "next";
import { PackList } from "@/components/pack/PackList";
import { isPreviewAllowed, listPacks } from "@/lib/catalogue/load";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const packs = listPacks();
  return { title: "Packs Easy2Buy", robots: packs.every((p) => p.statut === "PRÊT À PUBLIER") && packs.length > 0 ? undefined : { index: false, follow: false } };
}

export default function Page() {
  return <PackList packs={listPacks()} preview={isPreviewAllowed()} />;
}
