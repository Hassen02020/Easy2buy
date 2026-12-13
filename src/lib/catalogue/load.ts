/**
 * Chargeur du catalogue (serveur uniquement). Lit catalogue/packs/NN-slug/pack.json.
 *
 * RÈGLE DE VISIBILITÉ : en production, seul un pack « PRÊT À PUBLIER » est visible. Tant qu'un pack est à vérifier,
 * brouillon ou bloqué (composition, coûts, stock, notices non vérifiés), il est introuvable pour le public.
 * L'aperçu interne se fait en développement, ou en production avec CATALOGUE_PREVIEW=1 (jamais défini par ce code).
 */
import fs from "node:fs";
import path from "node:path";
import { ADVANCE_PERCENT, computeOrderAmounts, toDecimalString } from "@/lib/money";
import type { PackData, PackStatus, PackSummary } from "./types";

const ROOT = path.join(process.cwd(), "catalogue", "packs");
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isPreviewAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.CATALOGUE_PREVIEW === "1";
}

export function isVisible(status: PackStatus): boolean {
  return status === "PRÊT À PUBLIER" || isPreviewAllowed();
}

function dirOf(slug: string): string | null {
  if (!SLUG.test(slug) || !fs.existsSync(ROOT)) return null;
  const d = fs.readdirSync(ROOT).find((n) => n.replace(/^\d+-/, "") === slug);
  return d ? path.join(ROOT, d) : null;
}

/** Vue publique : retire tout champ interne (états de travail, motif de blocage, avertissements) avant tout envoi au navigateur. */
function toPublic(raw: PackData & Record<string, unknown>): PackData {
  const { statut_sections: _s, avertissement: _a, ...rest } = raw;
  void _s; void _a;
  return { ...(rest as PackData), motif_blocage: null };
}

export function loadPack(slug: string): PackData | null {
  const d = dirOf(slug);
  if (!d) return null;
  const p = JSON.parse(fs.readFileSync(path.join(d, "pack.json"), "utf8")) as PackData & Record<string, unknown>;
  return isVisible(p.statut) ? toPublic(p) : null;
}

export function listPacks(): PackSummary[] {
  if (!fs.existsSync(ROOT)) return [];
  return fs
    .readdirSync(ROOT)
    .sort()
    .map((n) => JSON.parse(fs.readFileSync(path.join(ROOT, n, "pack.json"), "utf8")) as PackData)
    .filter((p) => isVisible(p.statut))
    .map((p) => ({ slug: p.slug, nom: p.nom, slogan: p.slogan, statut: p.statut, prix_millimes: p.prix_millimes, articles: p.composition.length, univers: p.univers }));
}

/** Chemin d'un fichier public du pack (image, PDF), ou null s'il n'est pas autorisé : liste blanche stricte. */
export function packFilePath(slug: string, kind: "images" | "guide", file: string): string | null {
  const d = dirOf(slug);
  const pack = loadPack(slug);
  if (!d || !pack || !FILE.test(file)) return null;
  if (kind === "images") {
    if (!pack.images.some((i) => i.fichier === `images/${file}`)) return null;
    return path.join(d, "images", file);
  }
  if (file !== "guide-utilisation-fr.pdf" && file !== "guide-utilisation-ar.pdf") return null;
  const p = path.join(d, file);
  return fs.existsSync(p) ? p : null;
}

/**
 * Montants affichés pour un pack : calculés avec les fonctions d'argent existantes (entiers, arrondi au millime),
 * jamais en virgule flottante. La livraison n'est pas incluse : elle est calculée au panier selon la zone.
 */
export function packAmounts(pack: Pick<PackData, "prix_millimes">) {
  const a = computeOrderAmounts([{ unitPrice: toDecimalString(pack.prix_millimes), quantity: 1 }], 0);
  return { price: a.productsSubtotal, advance: a.advance, productsBalance: a.productsBalance, advancePercent: ADVANCE_PERCENT };
}
