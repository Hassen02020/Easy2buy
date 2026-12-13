# Dossier de relecture de l'arabe (locuteur tunisien)

> **395 textes** à relire. Statut actuel : **À RELIRE** pour tous ; aucun relecteur n'a validé ces textes. Fichier tableur : `relecture-arabe.csv` (id, français, arabe actuel, statut, arabe corrigé, commentaire).

## Consignes au relecteur
1. Public : clients tunisiens (achat en ligne, mobile). Ton simple, chaleureux, poli ; pas de traduction mot à mot du français.
2. Le texte mélange un arabe standard simple et quelques tournures tunisiennes (ex. « باش », « كان », « برشا », « توّا ») : **harmoniser** selon l'usage local ; garder l'arabe standard pour les avertissements de sécurité, les conditions et le paiement.
3. Vérifier : sens, fautes, genre/nombre, vocabulaire d'usage tunisien (ex. « بيت الماء », « الستوك »), cohérence des noms de produits, chiffres et unités (« د.ت », latin digits).
4. **Ne jamais ajouter** de promesse, de caractéristique, de garantie ni de délai absent du français.
5. Pour chaque ligne : mettre `VALIDÉ`, `CORRIGÉ` (avec la correction) ou `À REFAIRE`.

## Priorités
- **Critique** : précautions et avertissements, paiement (avance 20 %, solde, livraison), retours, FAQ paiement.
- **Important** : noms de packs et slogans, bénéfices, accroches.
- **Utile** : guides, mots-clés SEO.

## Aperçu (20 premiers textes)
| id | Français | Arabe actuel |
|---|---|---|
| R01.nom | Bacs de réfrigérateur empilables transparents | علب ثلاجة شفافة قابلة للتراكب |
| R01.quantite | 1 set de 4 bacs (hypothèse de composition) | طقم من 4 علب (فرضية تركيب) |
| R01.fonction | Séparer et ranger les aliments dans le réfrigérateur pour les voir d'un coup d'œil. | فرز الأكل وترتيبه في الثلاجة باش يتشاف مرّة وحدة. |
| R01.entretien | Lavage à la main recommandé ; passage au lave-vaisselle seulement si la notice l'autorise. | الغسيل باليد أحسن ؛ آلة غسيل الأواني كان إذا المصنّع يسمح. |
| R01.precautions | Plastique au contact des aliments : certificat de contact alimentaire exigé avant vente. Fragile aux chocs. | بلاستيك يلامس الأكل: لازم شهادة ملامسة الأغذية قبل البيع. يتكسّر مع الضربات. |
| R01.etape1 | Laver les bacs à l'eau tiède savonneuse et bien sécher avant le premier usage (à confirmer selon la notice). | غسل العلب بماء دافي وصابون وتنشيفها مليح قبل أول استعمال (حسب إرشادات المصنّع). |
| R01.etape2 | Ranger par catégorie : laitages, légumes, restes. | ترتيب الأكل حسب النوع: ملبّنات، خضرة، بقايا. |
| R01.etape3 | Empiler uniquement si le modèle reçu est annoncé empilable. | التراكب يكون كان إذا النموذج الواصل معلَّم قابل للتراكب. |
| R02.nom | Boîtes hermétiques alimentaires | علب أكل محكمة الغلق |
| R02.quantite | 1 set de 5 boîtes (hypothèse de composition) | طقم من 5 علب (فرضية تركيب) |
| R02.fonction | Conserver et transporter les aliments dans des boîtes fermées. | حفظ الأكل ونقله في علب مسكّرة. |
| R02.entretien | Laver à la main ; ne pas chauffer au micro-ondes ni au four sans mention explicite du fabricant. | غسل باليد ؛ ما تسخّنش في المايكرو-وند ولا الفرن كان إذا المصنّع كتب إنو يسمح. |
| R02.precautions | Contact alimentaire : certificat et absence d'odeur à contrôler ; joints qui peuvent fuir ; fragile. | ملامسة الأغذية: لازم شهادة وغياب الريحة ؛ الجوانب ممكن تسرّب ؛ هشّة. |
| R02.etape1 | Laver avant le premier usage et bien sécher (à confirmer selon la notice). | غسل قبل أول استعمال وتنشيف مليح (حسب إرشادات المصنّع). |
| R02.etape2 | Laisser refroidir les plats avant de fermer. | نخلّيو الأكل يبرد قبل ما نسكّرو العلبة. |
| R02.etape3 | Vérifier que le couvercle est bien clipsé. | نتأكدو إلي الغطاء مسكّر مليح. |
| R03.nom | Pinces de scellage et sacs zip réutilisables | ملاقط إغلاق وأكياس زيب قابلة لإعادة الاستعمال |
| R03.quantite | 1 lot (quantité exacte à confirmer par devis) | مجموعة (العدد بالضبط يتأكّد بعد عرض الثمن) |
| R03.fonction | Fermer les paquets entamés et ranger de petites portions. | تسكير الأكياس المفتوحة وتخزين حصص صغيرة. |
| R03.entretien | Rincer à l'eau tiède et sécher à l'envers. | شطف بماء دافي وتنشيف مع قلب الكيس. |

Total : 395 lignes dans le CSV. Après relecture, les corrections seront reportées dans `_generateur/data_*.py` puis les fichiers régénérés.
