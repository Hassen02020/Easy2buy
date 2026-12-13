"use client";

/**
 * PackPage — modèle réutilisable de page produit : galerie et vidéo, nom, prix, disponibilité, avantages,
 * composition, guide, caractéristiques, FAQ, livraison et retours, commande et paiement.
 * Les 12 packs partagent ce modèle ; seules les données (catalogue/packs/NN-slug/pack.json) changent.
 */
import { LangToggle } from "@/components/advance/AdvanceShell";
import { Alert, Card } from "@/components/advance/ui";
import { PACK_TEXT } from "@/lib/catalogue/text";
import type { PackData, PackSummary } from "@/lib/catalogue/types";
import { useLang } from "@/lib/useLang";
import { ProductBenefits } from "./ProductBenefits";
import { ProductComposition } from "./ProductComposition";
import { ProductFAQ } from "./ProductFAQ";
import { ProductGallery } from "./ProductGallery";
import { ProductHero } from "./ProductHero";
import { ProductOrderPanel } from "./ProductOrderPanel";
import { ProductSpecifications } from "./ProductSpecifications";
import { ProductUsageGuide } from "./ProductUsageGuide";
import { ProductVideo } from "./ProductVideo";
import { RelatedPacks } from "./RelatedPacks";

export interface PackPageAmounts { price: number; advance: number; productsBalance: number }

export function PackPage({ pack, amounts, related, orderable }: { pack: PackData; amounts: PackPageAmounts; related: PackSummary[]; orderable: boolean }) {
  const { lang, setLang } = useLang();
  const tx = PACK_TEXT[lang];
  return (
    <div className="min-h-screen break-words bg-gray-50 font-sans text-gray-900">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:font-bold focus:text-brand-800">{tx.skip}</a>
      <header className="bg-brand-700 text-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-2 py-3 sm:px-4">
          <a href="/" className="flex min-h-11 items-center text-xl font-extrabold tracking-tight">Easy2Buy</a>
          <nav aria-label={tx.packs} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href="/packs" className="flex min-h-11 items-center text-sm font-semibold underline-offset-2 hover:underline">{tx.packs}</a>
            <LangToggle lang={lang} setLang={setLang} />
          </nav>
        </div>
      </header>
      <main id="contenu" tabIndex={-1} className="mx-auto max-w-3xl space-y-4 px-4 py-5 pb-16">
        {pack.statut !== "PRÊT À PUBLIER" && (
          <Alert tone={pack.statut === "BLOQUÉ" ? "danger" : "warning"} title={`${tx.preview} — ${tx.status[pack.statut]}`} testId="preview-banner">
            {tx.previewNote}
          </Alert>
        )}
        <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <ProductGallery slug={pack.slug} images={pack.images} lang={lang} />
          <ProductHero pack={pack} lang={lang} price={amounts.price} orderable={orderable} />
        </div>
        <ProductVideo videos={[]} lang={lang} />
        <ProductBenefits pack={pack} lang={lang} />
        <ProductComposition pack={pack} lang={lang} />
        <ProductUsageGuide pack={pack} lang={lang} />
        <ProductSpecifications pack={pack} lang={lang} />
        <ProductFAQ faq={pack.faq} lang={lang} />
        <Card aria-labelledby="dr-h" data-testid="delivery-returns">
          <h2 id="dr-h" className="text-xl font-bold text-brand-800">{tx.delivery} · {tx.returns}</h2>
          <p className="mt-2 text-sm"><b>{tx.delivery} :</b> {tx.deliveryText}</p>
          <p className="mt-1 text-sm"><b>{tx.returns} :</b> {tx.returnsText}</p>
        </Card>
        <ProductOrderPanel lang={lang} price={amounts.price} advance={amounts.advance} productsBalance={amounts.productsBalance} orderable={orderable} />
        <RelatedPacks packs={related} lang={lang} />
      </main>
    </div>
  );
}
