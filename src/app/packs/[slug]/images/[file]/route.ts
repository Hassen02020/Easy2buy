import fs from "node:fs";
import { packFilePath } from "@/lib/catalogue/load";

export const dynamic = "force-dynamic";

/** Sert une image listée dans le manifeste du pack (liste blanche stricte, aucun chemin libre). */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await ctx.params;
  const p = packFilePath(slug, "images", file);
  if (!p || !file.endsWith(".svg")) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(p), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "x-content-type-options": "nosniff",
      // SVG isolé : aucun script ni ressource externe
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
      "cache-control": "public, max-age=300",
    },
  });
}
