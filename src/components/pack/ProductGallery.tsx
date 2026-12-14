"use client";

import { useState } from "react";
import type { Lang } from "@/lib/payments/format";
import type { PackImage } from "@/lib/catalogue/types";
import { PACK_TEXT } from "@/lib/catalogue/text";
import { cx } from "@/components/advance/ui";

/** Galerie : image sélectionnable par boutons (clavier et tactile). Chaque image porte son texte alternatif FR/AR. */
export function ProductGallery({ slug, images, lang }: { slug: string; images: PackImage[]; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  const [i, setI] = useState(0);
  if (images.length === 0) return null;
  const cur = images[i];
  const illustration = images.some((x) => !x.photo_reelle);
  const file = (x: PackImage) => `/packs/${slug}/images/${x.fichier.replace(/^images\//, "")}`;
  return (
    <section aria-label={tx.gallery} data-testid="product-gallery">
      <figure className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG servis par une route dédiée */}
        <img src={file(cur)} alt={lang === "ar" ? cur.alt_ar : cur.alt_fr} width={cur.largeur} height={cur.hauteur} className="mx-auto h-auto max-h-[70vh] w-full object-contain" />
        <figcaption className="px-3 py-2 text-xs text-gray-600" data-testid="gallery-caption">
          {tx.imageOf(i + 1, images.length)}{illustration ? ` — ${tx.galleryNote}` : ""}
        </figcaption>
      </figure>
      <ul className="mt-2 flex max-w-full gap-2 overflow-x-auto pb-1" aria-label={tx.gallery}>
        {images.map((x, k) => (
          <li key={x.fichier} className="shrink-0">
            <button type="button" onClick={() => setI(k)} aria-current={k === i} aria-label={`${tx.showImage} ${k + 1}`}
              className={cx("block min-h-12 min-w-12 overflow-hidden rounded-lg border-2 bg-white", k === i ? "border-accent-600" : "border-gray-200")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={file(x)} alt="" width={64} height={64} className="h-16 w-16 object-cover object-top" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
