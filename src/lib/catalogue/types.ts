/** Types du catalogue de packs (fichiers catalogue/packs/NN-slug/pack.json). Montants en millimes entiers. */
export type Bi<T = string> = { fr: T; ar: T };

export type PackStatus = "BROUILLON" | "À VÉRIFIER" | "VALIDÉ" | "PRÊT À PUBLIER" | "BLOQUÉ";

export interface PackItem {
  ref: string;
  nom_fr: string;
  nom_ar: string;
  quantite: number | null;
  quantite_fr: string;
  quantite_ar: string;
  incluse: boolean;
  fonction_fr: string;
  fonction_ar: string;
  contact_alimentaire: boolean;
  appareil_electrique: boolean;
}

export interface PackSpecArticle {
  ref: string;
  nom_fr: string;
  nom_ar: string;
  marque: string | null;
  sku_fournisseur: string | null;
  matiere: string | null;
  couleur: string | null;
  dimensions_mm: string | null;
  poids_g: number | null;
  garantie: string | null;
  compatibilite: string | null;
  accessoires_non_inclus_fr: string[];
  precautions_fr: string;
  precautions_ar: string;
  a_renseigner: string[];
}

export interface PackImage {
  fichier: string;
  role: string;
  largeur: number;
  hauteur: number;
  nature: "ILLUSTRATION" | "PHOTO";
  photo_reelle: boolean;
  alt_fr: string;
  alt_ar: string;
}

export interface PackGuideArticle {
  ref: string;
  nom: Bi;
  fonction: Bi;
  etapes: Bi<string[]>;
  entretien: Bi;
  precautions: Bi;
}

export interface PackData {
  schema: 1;
  slug: string;
  numero: number;
  dossier: string;
  statut: PackStatus;
  motif_blocage: string | null;
  nom: Bi;
  slogan: Bi;
  univers: string;
  sous_categorie: string;
  prix_millimes: number;
  avance_millimes: number;
  solde_produits_millimes: number;
  probleme: Bi;
  public: Bi;
  situations: Bi<string[]>;
  benefices: Bi<string[]>;
  accroche: Bi;
  description_courte: Bi;
  composition: PackItem[];
  articles_specifications: PackSpecArticle[];
  logistique: {
    colis: { poids_total_g: number | null; dimensions_mm: string | null; emballage: string; nombre_de_references: number; nombre_de_pieces: number | null };
    disponibilite: { stock: number; statut: string; note: string };
    delai_preparation_jours: number | null;
    livraison: { zones: string; delais_transporteur: string | null; note: string };
    conditions_retour: string;
    article_manquant_ou_abime: string;
  };
  faq: { q: Bi; r: Bi }[];
  guide: {
    statut: string;
    note_fr: string;
    note_ar: string;
    montage: Bi;
    conseils: Bi;
    conservation: Bi;
    erreurs: Bi;
    depannage: Bi;
    articles: PackGuideArticle[];
  };
  seo: { url: string; titre: string; description: string; mots_cles_fr: string[]; mots_cles_ar: string[] };
  images: PackImage[];
  videos: unknown[];
}

/** Résumé d'un pack pour les listes. */
export interface PackSummary {
  slug: string;
  nom: Bi;
  slogan: Bi;
  statut: PackStatus;
  prix_millimes: number;
  articles: number;
  univers: string;
}
