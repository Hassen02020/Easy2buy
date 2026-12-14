# -*- coding: utf-8 -*-
"""Génère catalogue/packs/NN-slug/* pour les 12 packs. Usage : python3 build.py (depuis _generateur/)."""
import json, os, shutil, sys
from data_refs import REFS
from data_packs import P
import econ
import visuals, guides

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "packs"))
NOW = "2026-12-13"

def money_fr(m):  # millimes -> « 69,90 DT »
    s = f"{m/1000:.3f}"
    s = s[:-1] if s.endswith("0") else s
    return s.replace(".", ",") + " DT"
def money_ar(m):
    s = f"{m/1000:.3f}"
    s = s[:-1] if s.endswith("0") else s
    return s.replace(".", ",") + " د.ت"
def w(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f: f.write(text)
def wj(path, obj): w(path, json.dumps(obj, ensure_ascii=False, indent=2) + "\n")

MISSING = ["marque", "sku_fournisseur", "matiere", "couleur", "dimensions_mm", "poids_g", "garantie", "photo_reelle", "notice_fabricant"]

def dirname(p): return f"{p['num']:02d}-{p['slug']}"

def comp_items(p):
    out = []
    for r in p["refs"]:
        d = REFS[r]
        out.append(dict(ref=r, nom_fr=d["fr"], nom_ar=d["ar"], quantite=d["qty"], quantite_fr=d["qty_fr"], quantite_ar=d["qty_ar"],
                        incluse=True, fonction_fr=d["fn_fr"], fonction_ar=d["fn_ar"],
                        contact_alimentaire=d["food"], appareil_electrique=d["electric"]))
    return out

def specs(p):
    items = []
    for r in p["refs"]:
        d = REFS[r]
        acc_non = ["Adaptateur secteur USB (non inclus)"] if r == "R19" else []
        items.append(dict(
            ref=r, nom_fr=d["fr"], nom_ar=d["ar"],
            marque=None, sku_fournisseur=None, matiere=None, couleur=None, dimensions_mm=None, poids_g=None,
            garantie=None, photo_reelle=None, notice_fabricant=None,
            compatibilite=None, accessoires_inclus=None, accessoires_non_inclus_fr=acc_non,
            fonction_fr=d["fn_fr"], fonction_ar=d["fn_ar"],
            precautions_fr=d["caution_fr"], precautions_ar=d["caution_ar"],
            a_renseigner=list(MISSING), statut="A_RENSEIGNER"))
    n_known = [REFS[r]["qty"] for r in p["refs"]]
    return dict(
        articles=items,
        colis=dict(poids_total_g=None, dimensions_mm=None, emballage="carton ou mailer renforcé avec calage (hypothèse, non validée)",
                   nombre_de_references=len(p["refs"]), nombre_de_pieces=(sum(n_known) if all(n is not None for n in n_known) else None),
                   statut="A_RENSEIGNER"),
        disponibilite=dict(stock=0, statut="NON_VERIFIEE", note="Aucun stock : rien n'a été acheté ni commandé."),
        delai_preparation_jours=None,
        livraison=dict(zones="Tunisie ; zones et tarifs = grille Easy2Buy existante (calculateDeliveryFee), frais affichés séparément",
                       delais_transporteur=None, note="Délais et tarifs transporteurs non inventés : à confirmer par devis."),
        suivi="Lien de suivi par jeton aléatoire (fonction existante du site)",
        article_manquant_ou_abime="Procédure proposée : photo du colis et des articles à la livraison, signalement dans les 48 h via les contacts Easy2Buy ; remplacement ou solution selon la politique de retour (à valider).",
        conditions_retour="EN ATTENTE DE VALIDATION commerciale et juridique (aucune clause inventée ; l'avance n'est pas déclarée automatiquement non remboursable).",
    )

def eco_json(p):
    e = econ.compute(p["refs"], p["price"])
    b = econ.compute(p["base_refs"], p["base_price"])
    ok_marge = e["marge"] >= econ.SEUIL_MARGE
    ok_prix = e["prix"] <= econ.PRIX_MAX
    if p["status"] == "BLOQUÉ":
        verdict = "BLOQUÉ"
    elif ok_marge and ok_prix:
        verdict = "SEUIL ATTEINT SOUS HYPOTHÈSES (non vérifié)"
    else:
        verdict = "BLOQUÉ"
    return dict(
        devise="TND", unite="millimes (entiers)", statut_donnees="HYPOTHESES_NON_VERIFIEES",
        prix_vente_millimes=e["prix"], prix_max_millimes=econ.PRIX_MAX, seuil_marge_millimes=econ.SEUIL_MARGE,
        marge_par_commande_livree_et_payee_millimes=e["marge"], seuil_atteint=ok_marge, prix_sous_plafond=ok_prix,
        verdict=verdict,
        avance_20_pct_millimes=e["avance"], solde_produits_a_la_livraison_millimes=e["solde_produits"],
        livraison="facturée séparément (grille existante) ; non incluse dans ces montants",
        detail_par_commande_livree_millimes=e["lignes"],
        concurrent_estime_millimes=e["concurrent_estime"], prix_vs_concurrent_estime=round(e["ratio_concurrent"], 3), prix_competitif_estime=e["competitif"],
        hypotheses={k: (str(v) if not isinstance(v, int) else v) for k, v in econ.HYP.items()},
        composition_reference_etude=dict(refs=p["base_refs"], prix_millimes=b["prix"], marge_millimes=b["marge"], competitif=b["competitif"]),
        ajustement_fr=p["change_fr"],
        note="Aucun prix de départ, fournisseur, stock, frais de paiement ni prix concurrent n'est vérifié. À remplacer par des devis.",
    )

# ------------------------------------------------------------------ textes
def list_items_fr(p): return [f"{REFS[r]['fr']} — {REFS[r]['qty_fr']}" for r in p["refs"]]
def list_items_ar(p): return [f"{REFS[r]['ar']} — {REFS[r]['qty_ar']}" for r in p["refs"]]

def meta(p):
    n = len(p["refs"])
    title = f"{p['fr']} : pack de {n} articles | Easy2Buy"
    desc = f"{p['slogan_fr']} Pack de {n} articles à {money_fr(econ.millimes(econ.F(str(p['price']))*1000))}. Avance de 20 % en ligne, solde à la livraison."
    return title, desc

def advance_fr(price_m):
    a = econ.advance(price_m)
    return f"Avance de 20 % sur les produits : **{money_fr(a)}** à payer en ligne ; solde des produits **{money_fr(price_m - a)}** + frais de livraison à régler au livreur à la réception. Confirmation seulement après vérification par nos serveurs."
def advance_ar(price_m):
    a = econ.advance(price_m)
    return f"عربون 20٪ من ثمن المنتوجات : **{money_ar(a)}** تخلّصو أونلاين ؛ والباقي من ثمن المنتوجات **{money_ar(price_m - a)}** + معلوم التوصيل تخلّصو للموزّع كي توصلك الطلبية. التأكيد يتمّ كان بعد التحقق من طرف خوادمنا."

def faq(p):
    price_m = econ.millimes(econ.F(str(p["price"])) * 1000)
    a = econ.advance(price_m)
    items = [
     (f"Que contient exactement le pack « {p['fr']} » ?", "Le contenu est listé article par article dans la composition. " + " ; ".join(list_items_fr(p)) + ". Les quantités marquées « à confirmer » seront figées après devis fournisseur.",
      f"شنوّة بالضبط في باك « {p['ar']} » ؟", "المحتوى مكتوب قطعة بقطعة. " + " ؛ ".join(list_items_ar(p)) + ". الكميات المكتوب عليها «تتأكّد» تتثبّت بعد عرض الثمن."),
     ("Comment se passe le paiement ?", f"Vous payez une avance de 20 % sur les produits ({money_fr(a)}) en ligne ; le reste des produits ({money_fr(price_m-a)}) et la livraison se règlent au livreur. La commande n'est confirmée qu'après vérification serveur ; un simple retour depuis le site de paiement ne suffit pas.",
      "كيفاش الدفع ؟", f"تخلّص عربون 20٪ من ثمن المنتوجات ({money_ar(a)}) أونلاين ؛ والباقي ({money_ar(price_m-a)}) ومعلوم التوصيل للموزّع. الطلبية ما تتأكّدش كان بعد التحقق من طرف الخادم ؛ الرجوع من موقع الدفع وحدو ما يكفيش."),
     ("Les frais de livraison sont-ils inclus ?", "Non. Ils sont calculés selon votre zone et affichés séparément avant la commande.", "معلوم التوصيل داخل في الثمن ؟", "لا. يتحسب حسب منطقتك ويظهر مفصّل قبل الطلب."),
     ("Quel est le délai de livraison ?", "Le délai n'est pas encore confirmé : il dépendra du stock et du transporteur. Il sera indiqué ici avant toute vente.", "قدّاش وقت التوصيل ؟", "الوقت مازال ما تأكّدش: يتعلّق بالستوك وشركة التوصيل. يتكتب هنا قبل أي بيع."),
     ("Puis-je retourner le pack ?", "Les conditions de retour sont en cours de validation commerciale et juridique ; elles seront publiées ici.", "نجّم نرجّع الباك ؟", "شروط الرجوع تحت المراجعة التجارية والقانونية ؛ تتنشر هنا."),
     ("Que faire si un article manque ou est abîmé ?", "Prenez des photos à la réception et contactez-nous rapidement ; nous proposerons une solution selon la politique validée.", "شنوّة نعمل كان قطعة ناقصة ولا مضرورة ؟", "صوّر عند الاستلام واتصل بينا بسرعة ؛ نقترحو حلّ حسب السياسة المصادق عليها."),
    ]
    if any(REFS[r]["electric"] for r in p["refs"]):
        items.append(("Les articles électriques sont-ils conformes ?", "La conformité CE/RoHS doit être prouvée avant toute vente ; tant qu'elle ne l'est pas, le pack n'est pas commercialisé.",
                      "الأجهزة الكهربائية مطابقة ؟", "لازم نثبّتو شهادة CE/RoHS قبل أي بيع ؛ وقبل ذلك الباك ما يتباعش."))
    if "R19" in p["refs"]:
        items.append(("La lampe est-elle livrée avec un adaptateur secteur ?", "Non : elle se branche sur un port USB (ordinateur ou adaptateur USB non inclus).", "المصباح يجي بمحوّل كهرباء ؟", "لا: يتوصّل بمنفذ USB (كمبيوتر ولا محوّل USB غير مضمّن)."))
    if any(REFS[r]["food"] for r in p["refs"]):
        items.append(("Les articles sont-ils adaptés au contact alimentaire ?", "Les articles destinés aux aliments ne seront vendus qu'avec un certificat de contact alimentaire vérifié.",
                      "الأشياء صالحة لملامسة الأكل ؟", "الحوايج الخاصّة بالأكل ما تتباعش كان مع شهادة ملامسة أغذية مثبّتة."))
    return items

def fiche_fr(p, eco):
    price_m = eco["prix_vente_millimes"]
    title, desc = meta(p)
    L = []
    L.append(f"# {p['fr']}\n")
    L.append(f"> **ÉTAT : {p['status']}** — {('BLOQUÉ : ' + p['block_fr']) if p['status']=='BLOQUÉ' else 'contenu à vérifier ; non prêt à vendre (composition, coûts, stock et notices non vérifiés).'}\n")
    L.append(f"*{p['slogan_fr']}*\n")
    L.append("## A. Identité commerciale\n")
    L.append(f"- **Nom français :** {p['fr']}\n- **Nom arabe :** {p['ar']}\n- **Slogan :** {p['slogan_fr']}\n- **Univers / sous-catégorie :** {p['universe']} / {p['sub']}")
    L.append(f"- **Problème résolu :** {p['problem_fr']}\n- **Public :** {p['aud_fr']}")
    L.append("- **Situations d'usage :** " + " ; ".join(p["sit_fr"]))
    L.append("- **Trois bénéfices :**\n" + "\n".join(f"  {i+1}. {b}" for i, b in enumerate(p["ben_fr"])))
    L.append("- **Arguments vérifiables :** nombre d'articles et composition listés ci-dessous ; prix et avance calculés par le site ; paiement du reste à la livraison. *(Aucun argument de qualité n'est avancé tant qu'aucun échantillon n'est testé.)*\n")
    L.append("## B. Composition exacte\n")
    L.append("| Article | Quantité | Fonction | Précautions |\n|---|---|---|---|")
    for r in p["refs"]:
        d = REFS[r]; L.append(f"| {d['fr']} | {d['qty_fr']} | {d['fn_fr']} | {d['caution_fr']} |")
    L.append("\nMarque, SKU, matière, couleur, dimensions, poids, garantie, photo réelle et notice : **À RENSEIGNER** (voir `specifications.json`).\n")
    L.append("## C. Description commerciale\n")
    L.append(f"- **Titre SEO :** {title}\n- **Accroche :** {p['hooks_fr'][0]}\n- **Description courte :** {desc}")
    L.append(f"\n**Description détaillée.** {p['problem_fr']} Le pack « {p['fr']} » réunit {len(p['refs'])} articles pensés pour y répondre : " + "; ".join(REFS[r]['fr'].lower() for r in p["refs"]) + ". Il s'adresse à : " + p["aud_fr"].rstrip(".").lower() + ". Il est utile notamment dans ces situations : " + " ; ".join(s.rstrip(".").lower() for s in p["sit_fr"]) + ".\n")
    L.append("**Avantages concrets :** " + " ".join(p["ben_fr"]) + "\n")
    L.append("**Caractéristiques techniques :** à renseigner après réception des échantillons (`specifications.json`).\n")
    L.append("**Contenu de la boîte :**\n" + "\n".join(f"- {x}" for x in list_items_fr(p)) + "\n")
    L.append("**Questions fréquentes :** voir `faq.md`.\n")
    L.append("**Livraison :** frais calculés selon la zone et affichés séparément ; délai non confirmé.  \n**Retours :** conditions en attente de validation commerciale et juridique.\n")
    L.append("## Prix et paiement\n")
    L.append(f"- **Prix de vente :** {money_fr(price_m)} (plafond 99 DT respecté)\n- {advance_fr(price_m)}\n")
    L.append("## Rentabilité (hypothèses non vérifiées)\n")
    L.append(f"- Marge estimée par commande livrée et payée : **{money_fr(eco['marge_par_commande_livree_et_payee_millimes'])}** (seuil exigé : 10,00 DT) → **{eco['verdict']}**\n- Ajustement par rapport à l'étude : {p['change_fr']}\n")
    return "\n".join(L)

def fiche_ar(p, eco):
    price_m = eco["prix_vente_millimes"]
    L = []
    L.append(f"# {p['ar']}\n")
    L.append(f"> **الحالة : {'محظور' if p['status']=='BLOQUÉ' else 'تحت المراجعة'}** — المحتوى للمراجعة ؛ غير جاهز للبيع (التركيب والتكلفة والستوك والإرشادات لم يتم التحقق منها). يُنصح بمراجعة النصّ من متحدّث تونسي قبل النشر.\n")
    L.append(f"*{p['slogan_ar']}*\n")
    L.append("## الهوية التجارية\n")
    L.append(f"- **الاسم بالفرنسية :** {p['fr']}\n- **الاسم بالعربية :** {p['ar']}\n- **الشعار :** {p['slogan_ar']}\n- **القسم :** {p['universe']} / {p['sub']}")
    L.append(f"- **المشكل إلي يحلّو :** {p['problem_ar']}\n- **لمن :** {p['aud_ar']}")
    L.append("- **أوقات الاستعمال :** " + " ؛ ".join(p["sit_ar"]))
    L.append("- **ثلاثة فوائد :**\n" + "\n".join(f"  {i+1}. {b}" for i, b in enumerate(p["ben_ar"])) + "\n")
    L.append("## المحتوى بالضبط\n")
    L.append("| القطعة | الكمية | الوظيفة | تنبيهات |\n|---|---|---|---|")
    for r in p["refs"]:
        d = REFS[r]; L.append(f"| {d['ar']} | {d['qty_ar']} | {d['fn_ar']} | {d['caution_ar']} |")
    L.append("\nالماركة، رقم المرجع، المادة، اللون، المقاسات، الوزن، الضمان، الصورة الحقيقية والإرشادات : **تتعمّر لاحقا** (`specifications.json`).\n")
    L.append("## الوصف\n")
    L.append(f"{p['problem_ar']} باك « {p['ar']} » يجمع {len(p['refs'])} قطع باش يعاون على هذا المشكل : " + " ؛ ".join(REFS[r]['ar'] for r in p["refs"]) + ".\n")
    L.append("**الفوائد :** " + " ".join(p["ben_ar"]) + "\n")
    L.append("**التوصيل :** المعلوم يتحسب حسب منطقتك ويظهر مفصّل ؛ الوقت مازال ما تأكّدش.  \n**الرجوع :** الشروط تحت المراجعة التجارية والقانونية.\n")
    L.append("## الثمن والدفع\n")
    L.append(f"- **الثمن :** {money_ar(price_m)} (تحت سقف 99 د.ت)\n- {advance_ar(price_m)}\n")
    return "\n".join(L)

def seo_md(p, eco):
    title, desc = meta(p)
    price_m = eco["prix_vente_millimes"]
    a = econ.advance(price_m)
    ads = [f"{p['hooks_fr'][0]}", f"{p['hooks_fr'][1]}", f"{p['hooks_fr'][2]}",
           f"Avance de seulement {money_fr(a)} (20 % des produits), le reste à la livraison.",
           f"{len(p['refs'])} articles dans un seul pack à {money_fr(price_m)}."]
    ads_ar = [p["hooks_ar"][0], p["hooks_ar"][1], p["hooks_ar"][2],
              f"عربون كان {money_ar(a)} (20٪ من المنتوجات) والباقي عند التوصيل.", f"{len(p['refs'])} قطع في باك وحد بـ {money_ar(price_m)}."]
    L = [f"# SEO et réseaux sociaux — {p['fr']}\n", f"> État : {p['status']} — **ne rien publier** (aucune diffusion autorisée ; contenus non vérifiés).\n",
         f"- **URL courte :** `/packs/{p['slug']}`\n- **Méta-titre ({len(title)} car.) :** {title}\n- **Méta-description ({len(desc)} car.) :** {desc}",
         "- **Mots-clés FR :** " + ", ".join(p["kw_fr"]), "- **Mots-clés AR :** " + "، ".join(p["kw_ar"]), "",
         "## Textes alternatifs des images\nVoir `images/manifest.json` (chaque image est une **illustration de travail**, pas une photo du produit).\n",
         "## Légende Facebook\n" + f"{p['fr']} — {p['slogan_fr']}\n{p['problem_fr']}\nContenu : " + ", ".join(REFS[r]['fr'].lower() for r in p['refs']) + f".\nPrix : {money_fr(price_m)}. Avance de 20 % ({money_fr(a)}), solde et livraison au livreur.\n",
         "## Légende Instagram\n" + f"{p['hooks_fr'][0]}\n{p['slogan_fr']} Pack de {len(p['refs'])} articles — {money_fr(price_m)}.\nAvance 20 %, reste à la livraison.\n#Easy2Buy #Tunisie #" + p["kw_fr"][0].replace(" ", ""),
         "\n## Texte TikTok\n" + f"{p['hooks_fr'][1]} {len(p['refs'])} articles, {money_fr(price_m)}. Avance 20 %, reste à la livraison.",
         "\n## Script publicitaire Meta (non diffusé)\n" + f"1. Accroche : {p['hooks_fr'][0]}\n2. Problème : {p['problem_fr']}\n3. Solution : le pack {p['fr']} ({len(p['refs'])} articles : " + ", ".join(REFS[r]['fr'].lower() for r in p['refs']) + ").\n4. Preuve : composition exacte listée sur la page.\n5. Appel à l'action : commandez avec une avance de 20 %.",
         "\n## Trois angles publicitaires\n" + "\n".join(f"{i+1}. {x}" for i, x in enumerate(p["angles"])),
         "\n## Cinq accroches alternatives (FR)\n" + "\n".join(f"{i+1}. {x}" for i, x in enumerate(ads)),
         "\n## خمس جمل جذب (AR)\n" + "\n".join(f"{i+1}. {x}" for i, x in enumerate(ads_ar)),
         "\n## Garde-fou\nAucune promesse de résultat, d'économie chiffrée ou de qualité non prouvée. Toute promesse doit rester conforme à la composition réelle et aux caractéristiques vérifiées."]
    return "\n".join(L)

def faq_md(p):
    L = [f"# FAQ — {p['fr']} / {p['ar']}\n"]
    for qf, af, qa, aa in faq(p):
        L += [f"**{qf}**  \n{af}\n", f"**{qa}**  \n{aa}\n"]
    return "\n".join(L)

# ------------------------------------------------------------------ vidéo
def video(p, eco):
    n = len(p["refs"]); price_m = eco["prix_vente_millimes"]; a = econ.advance(price_m)
    names_fr = [REFS[r]["fr"] for r in p["refs"]]
    shots = [
     (0, 3, "Plan serré : le problème (scène à tourner)", p["problem_fr"], "Hook : " + p["hooks_fr"][0]),
     (3, 8, "Gestes du quotidien avec le désordre / le besoin", p["problem_fr"], p["sit_fr"][0]),
     (8, 14, f"Plan à plat : les {n} articles du pack, un à un", "Voici le pack " + p["fr"] + " : " + ", ".join(x.lower() for x in names_fr) + ".", f"{n} articles"),
     (14, 20, "Mise en situation réelle avec chaque bénéfice", " ".join(p["ben_fr"][:2]), p["ben_fr"][0]),
     (20, 25, "Écran de prix + avance", f"{money_fr(price_m)}. Avance de 20 %, le reste à la livraison.", f"{money_fr(price_m)} · Avance 20 % : {money_fr(a)}"),
    ]
    seg = 30 // max(n, 1)
    t = 5
    shots2 = [(0, 5, "Présentation du pack, plan large", f"Le pack {p['fr']} contient {n} articles.", f"{p['fr']}")]
    for r in p["refs"]:
        d = REFS[r]
        shots2.append((t, t + seg, f"Gros plan : {d['fr']}, démonstration d'usage", d["fn_fr"] + " " + d["use_fr"][0], d["fr"]))
        t += seg
    shots2.append((t, t + 5, "Précautions essentielles", "Précautions : " + " ".join(REFS[r]["caution_fr"].split(".")[0] + "." for r in p["refs"][:2]), "Précautions"))
    t += 5
    shots2.append((t, t + 5, "Résultat attendu, sans promesse chiffrée", "Un usage plus simple au quotidien, selon l'utilisation.", "À vous de jouer"))
    t += 5
    return dict(main=shots, expl=shots2, total_main=25, total_expl=t)

def storyboard(p, eco):
    v = video(p, eco)
    L = [f"# Storyboard — {p['fr']}\n", "> **Aucune vidéo n'a été tournée ni publiée.** Les scènes ci-dessous sont à filmer avec les VRAIS articles reçus ; une animation (Remotion ou autre) ne remplace pas ces prises de vue. Musique : à choisir dans une bibliothèque libre de droits dont la licence sera vérifiée (aucune sélectionnée). Format 9:16, 1080×1920.\n",
         "## Vidéo principale (25 s)\n| Temps | Plan | Texte à l'écran | Voix off |\n|---|---|---|---|"]
    for s, e, plan, vo, txt in v["main"]:
        L.append(f"| {s}–{e} s | {plan} | {txt} | {vo} |")
    L += ["", f"## Vidéo explicative ({v['total_expl']} s)", "| Temps | Plan | Texte à l'écran | Voix off |", "|---|---|---|---|"]
    for s, e, plan, vo, txt in v["expl"]:
        L.append(f"| {s}–{e} s | {plan} | {txt} | {vo} |")
    L += ["", "## Version courte publicitaire (8 s)", f"0–3 s : {p['hooks_fr'][0]} · 3–6 s : les {len(p['refs'])} articles · 6–8 s : {money_fr(eco['prix_vente_millimes'])}, avance 20 %.",
          "", "## Miniature", f"Fond clair, pack en plan large (photo réelle quand elle existera), titre « {p['fr']} », bandeau orange avec le prix. Texte alternatif : « Miniature de la vidéo {p['fr']} ».",
          "", "## Sous-titres", "Sous-titres FR et AR incrustés (fichiers .srt à produire après montage), contraste élevé, 2 lignes maximum.",
          "", "## Consignes de montage", "Rythme : 1 plan = 2 à 4 s ; transitions simples ; logo Easy2Buy en fin de vidéo ; aucun avant/après truqué ; aucune promesse chiffrée ; montrer uniquement les articles réellement inclus.",
          "", "## Remotion", "Non installé (licence à vérifier, non utilisé). Option ultérieure pour assembler textes animés et sous-titres, à partir des prises de vue réelles."]
    return "\n".join(L)

def script(p, eco, lang):
    v = video(p, eco); price_m = eco["prix_vente_millimes"]; a = econ.advance(price_m)
    if lang == "fr":
        L = [f"# Scripts vidéo (FR) — {p['fr']}\n", "> Brouillon, non tourné, non publié.\n", "## Vidéo principale (25 s) — voix off",
             f"{p['hooks_fr'][0]} {p['problem_fr']} Découvrez le pack {p['fr']} : " + ", ".join(REFS[r]['fr'].lower() for r in p['refs']) + f". {p['ben_fr'][0]} {p['ben_fr'][1]} Pour {money_fr(price_m)}, avec une avance de 20 % : {money_fr(a)} ; le reste à la livraison.",
             "\n## Vidéo explicative — voix off"]
        for s, e, plan, vo, txt in v["expl"]: L.append(f"- [{s}–{e} s] {vo}")
        L += ["\n## Version courte (8 s)", f"{p['hooks_fr'][0]} {len(p['refs'])} articles, {money_fr(price_m)}. Avance 20 %, reste à la livraison."]
    else:
        L = [f"# سكريبت الفيديو (AR تونسي) — {p['ar']}\n", "> مسودة، ما تصوّرتش وما تنشرتش.\n", "## الفيديو الرئيسي (25 ثانية) — صوت",
             f"{p['hooks_ar'][0]} {p['problem_ar']} اكتشف باك {p['ar']} : " + "، ".join(REFS[r]['ar'] for r in p['refs']) + f". {p['ben_ar'][0]} {p['ben_ar'][1]} بـ {money_ar(price_m)} ، تعطي عربون 20٪ : {money_ar(a)} ؛ والباقي عند التوصيل.",
             "\n## الفيديو الشرحي — صوت"]
        for s, e, plan, vo, txt in v["expl"]:
            L.append(f"- [{s}–{e} ث] " + (REFS[[r for r in p['refs'] if REFS[r]['fr'] in txt][0]]["fn_ar"] if any(REFS[r]['fr'] in txt for r in p['refs']) else ("انتبه للتنبيهات الأساسية." if "Précautions" in txt else p["slogan_ar"])))
        L += ["\n## النسخة القصيرة (8 ثواني)", f"{p['hooks_ar'][0]} {len(p['refs'])} قطع بـ {money_ar(price_m)}. عربون 20٪ والباقي عند التوصيل."]
    return "\n".join(L)

# ------------------------------------------------------------------ qualité
FORBIDDEN = ["garanti", "100 %", "100%", "meilleur", "le moins cher", "résultat garanti", "médical", "certifié"]

def build_pack(p):
    d = os.path.join(ROOT, dirname(p))
    if os.path.isdir(d): shutil.rmtree(d)
    eco = eco_json(p)
    sp = specs(p)
    price_m = eco["prix_vente_millimes"]
    title, desc = meta(p)
    wj(os.path.join(d, "rentabilite.json"), eco)
    wj(os.path.join(d, "specifications.json"), sp)
    wj(os.path.join(d, "composition.json"), dict(
        pack=p["slug"], regle="La composition annoncée doit correspondre exactement à ce que le client reçoit.",
        articles=comp_items(p), nombre_de_references=len(p["refs"]), statut_composition="BROUILLON (non figée avant devis)"))
    w(os.path.join(d, "fiche-produit-fr.md"), fiche_fr(p, eco))
    w(os.path.join(d, "fiche-produit-ar.md"), fiche_ar(p, eco))
    w(os.path.join(d, "faq.md"), faq_md(p))
    w(os.path.join(d, "seo.md"), seo_md(p, eco))
    w(os.path.join(d, "video-script-fr.md"), script(p, eco, "fr"))
    w(os.path.join(d, "video-script-ar.md"), script(p, eco, "ar"))
    w(os.path.join(d, "video-storyboard.md"), storyboard(p, eco))
    w(os.path.join(d, "videos", "LISEZMOI.md"), "Aucune vidéo produite : elles exigent de vraies prises de vue des articles reçus. Voir `../video-storyboard.md`.\n")
    imgs = visuals.build(p, d, REFS, money_fr, money_ar, eco)
    guides.build(p, d, REFS)
    w(os.path.join(d, "sources", "sources.md"),
      f"# Sources — {p['fr']}\n\n- Compositions et coûts : étude interne estimée (aucun devis).\n- Prix concurrents : estimations internes, non relevées.\n- Notices fabricant : **aucune lue** (aucun échantillon).\n- Photos : **aucune photo réelle** ; images = illustrations de travail produites par script.\n- Règles de paiement : code du dépôt (`src/lib/money.ts`).\n- Rien n'a été acheté ni demandé à un fournisseur.\n")
    # contenu pour la place de marché (un seul fichier)
    wj(os.path.join(d, "pack.json"), dict(
        schema=1, slug=p["slug"], numero=p["num"], dossier=dirname(p), statut=p["status"], motif_blocage=p["block_fr"] or None,
        statut_sections=dict(identite="À VÉRIFIER", composition="BROUILLON", rentabilite=eco["verdict"], images="BROUILLON (illustrations)", videos="BROUILLON (scripts)", guide="À VÉRIFIER", seo="À VÉRIFIER", logistique="À RENSEIGNER"),
        nom=dict(fr=p["fr"], ar=p["ar"]), slogan=dict(fr=p["slogan_fr"], ar=p["slogan_ar"]),
        univers=p["universe"], sous_categorie=p["sub"], prix_millimes=price_m, avance_millimes=eco["avance_20_pct_millimes"],
        solde_produits_millimes=eco["solde_produits_a_la_livraison_millimes"],
        probleme=dict(fr=p["problem_fr"], ar=p["problem_ar"]), public=dict(fr=p["aud_fr"], ar=p["aud_ar"]),
        situations=dict(fr=p["sit_fr"], ar=p["sit_ar"]), benefices=dict(fr=p["ben_fr"], ar=p["ben_ar"]),
        accroche=dict(fr=p["hooks_fr"][0], ar=p["hooks_ar"][0]),
        description_courte=dict(fr=f"{p['problem_fr']} Ce pack réunit {len(p['refs'])} articles.", ar=f"{p['problem_ar']} الباك هذا يجمع {len(p['refs'])} قطع."),
        composition=comp_items(p), articles_specifications=sp["articles"],
        logistique=dict(colis=sp["colis"], disponibilite=sp["disponibilite"], delai_preparation_jours=None, livraison=sp["livraison"], conditions_retour=sp["conditions_retour"], article_manquant_ou_abime=sp["article_manquant_ou_abime"]),
        faq=[dict(q=dict(fr=a, ar=c), r=dict(fr=b, ar=e)) for a, b, c, e in faq(p)],
        guide=guides.structured(p, REFS),
        seo=dict(url=f"/packs/{p['slug']}", titre=title, description=desc, mots_cles_fr=p["kw_fr"], mots_cles_ar=p["kw_ar"]),
        images=imgs, videos=[], avertissement="Aucune donnée de ce fichier n'est vérifiée auprès d'un fournisseur ; images = illustrations, pas des photos du produit.",
    ))
    return eco

def main():
    os.makedirs(ROOT, exist_ok=True)
    idx = []
    for p in P:
        eco = build_pack(p)
        idx.append(dict(numero=p["num"], slug=p["slug"], dossier=dirname(p), nom_fr=p["fr"], nom_ar=p["ar"], univers=p["universe"],
                        statut=p["status"], prix_millimes=eco["prix_vente_millimes"], marge_millimes=eco["marge_par_commande_livree_et_payee_millimes"],
                        avance_millimes=eco["avance_20_pct_millimes"], verdict_economique=eco["verdict"], articles=len(p["refs"])))
    wj(os.path.join(ROOT, "..", "index.json"), dict(schema=1, genere_le=NOW, avertissement="Données non vérifiées ; aucun pack n'est prêt à publier.", packs=idx))
    print("ok", len(idx), "packs")

if __name__ == "__main__":
    main()
