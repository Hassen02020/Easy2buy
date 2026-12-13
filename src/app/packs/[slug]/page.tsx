import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackPage } from "@/components/pack/PackPage";
import { listPacks, loadPack, packAmounts } from "@/lib/catalogue/load";

export const dynamic = "force-dynamic"; // la visibilité dépend de l'environnement et de l'état du pack

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pack = loadPack((await params).slug);
  if (!pack) return { title: "Pack introuvable", robots: { index: false, follow: false } };
  return {
    title: pack.seo.titre,
    description: pack.seo.description,
    // tant que le pack n'est pas « PRÊT À PUBLIER », jamais indexable
    robots: pack.statut === "PRÊT À PUBLIER" ? undefined : { index: false, follow: false },
  };
}

export default async function Page({ params }: Props) {
  const pack = loadPack((await params).slug);
  if (!pack) notFound();
  const amounts = packAmounts(pack);
  const related = listPacks().filter((p) => p.slug !== pack.slug).slice(0, 3);
  const orderable = pack.statut === "PRÊT À PUBLIER" && pack.logistique.disponibilite.stock > 0;
  return <PackPage pack={pack} amounts={amounts} related={related} orderable={orderable} />;
}
