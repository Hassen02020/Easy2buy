# -*- coding: utf-8 -*-
"""Rentabilité d'un pack, en millimes entiers (arithmétique exacte par fractions, arrondi final au millime).

TOUTES les valeurs d'entrée sont des HYPOTHÈSES non vérifiées (aucun devis, aucun fournisseur contacté).
Règle du projet : prix <= 99 TND ; marge >= 10 TND par commande LIVRÉE ET PAYÉE, toutes charges comprises.
"""
from fractions import Fraction as F
from data_refs import ESTIM

SEUIL_MARGE = 10000        # millimes
PRIX_MAX = 99000           # millimes
AVANCE_PCT = F(20, 100)

HYP = dict(
    coef_rendu=F(145, 100),          # prix de départ -> coût rendu en Tunisie (fret, douane, dédouanement)
    emballage=1500,                  # millimes par commande
    pub_par_commande=10000,          # millimes, par commande PASSÉE
    confirmation=1000,               # millimes, par commande passée
    taux_refus=F(18, 100),           # refus / injoignable
    cout_refus=9000,                 # millimes (aller + retour/manutention)
    perte_marchandise_refus=F(8, 100),
    provision_casse=F(2, 100),       # % du coût marchandise rendu, sur colis livré
    frais_paiement_pct=F(2, 100),    # % de l'avance encaissée en ligne  (HYPOTHÈSE : aucun prestataire contacté)
    frais_paiement_fixe=300,         # millimes par commande passée (HYPOTHÈSE)
    autres_variables=0,              # non évalué
    livraison="facturée au client à part ; coût transporteur neutre si livré (non modélisé)",
)

def millimes(x):                      # arrondi au plus proche, 0,5 vers le haut
    return int((x + F(1, 2)) // 1)

def advance(price_m):
    return millimes(F(price_m) * AVANCE_PCT)

def compute(refs, price_tnd, hyp=None, fob_factor=1):
    H = {**HYP, **(hyp or {})}
    price = millimes(F(str(price_tnd)) * 1000)
    fob = sum(F(str(ESTIM[r][0])) * 1000 for r in refs) * F(fob_factor)
    comp = sum(F(str(ESTIM[r][1])) * 1000 for r in refs)
    rendu = fob * H["coef_rendu"]
    d = 1 - H["taux_refus"]
    appro = rendu - fob
    casse = rendu * H["provision_casse"]
    pub = F(H["pub_par_commande"]) / d
    conf = F(H["confirmation"]) / d
    pay = (H["frais_paiement_pct"] * advance(price) + H["frais_paiement_fixe"]) / d
    refus = H["taux_refus"] * (H["cout_refus"] + H["perte_marchandise_refus"] * rendu) / d
    autres = F(H["autres_variables"])
    charges = fob + appro + H["emballage"] + casse + pub + conf + pay + refus + autres
    marge = price - charges
    lines = [
        ("prix_de_vente", price),
        ("cout_composants_depart", -fob),
        ("approvisionnement_fret_douane", -appro),
        ("emballage", -F(H["emballage"])),
        ("provision_casse_defaut", -casse),
        ("publicite", -pub),
        ("confirmation_commande", -conf),
        ("frais_de_paiement", -pay),
        ("provision_refus_et_retours", -refus),
        ("autres_charges_variables", -autres),
    ]
    rounded = {k: millimes(v) for k, v in lines}
    marge_m = sum(rounded.values())     # somme des lignes affichées : le total est toujours cohérent avec le détail
    return dict(
        prix=price, concurrent_estime=millimes(comp), fob=millimes(fob), rendu=millimes(rendu),
        lignes=rounded,
        marge=marge_m,
        avance=advance(price), solde_produits=price - advance(price),
        competitif=price <= F(85, 100) * comp,
        ratio_concurrent=float(F(price) / comp),
    )
