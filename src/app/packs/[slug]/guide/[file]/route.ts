import fs from "node:fs";
import { packFilePath } from "@/lib/catalogue/load";

export const dynamic = "force-dynamic";

/** Sert guide-utilisation-fr.pdf / guide-utilisation-ar.pdf d'un pack visible ; tout autre nom est refusé. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await ctx.params;
  const p = packFilePath(slug, "guide", file);
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(fs.readFileSync(p), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${file}"`, "x-content-type-options": "nosniff", "cache-control": "public, max-age=300" },
  });
}
