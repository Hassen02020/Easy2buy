"use client";

import type { Lang } from "@/lib/payments/format";
import { PACK_TEXT } from "@/lib/catalogue/text";
import { Alert } from "@/components/advance/ui";

/** Vidéo du pack. Tant qu'aucune vidéo réelle n'existe, l'état est explicite (aucun faux lecteur). */
export function ProductVideo({ videos, lang }: { videos: { src: string; title: string }[]; lang: Lang }) {
  const tx = PACK_TEXT[lang];
  if (videos.length === 0) return <Alert tone="info" title={tx.video} testId="video-none">{tx.videoNone}</Alert>;
  return (
    <section aria-label={tx.video}>
      {videos.map((v) => (
        <video key={v.src} controls preload="none" className="w-full rounded-2xl" aria-label={v.title}>
          <source src={v.src} />
        </video>
      ))}
    </section>
  );
}
