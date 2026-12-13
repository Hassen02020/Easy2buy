/**
 * advance-i18n.ts — textes FR / AR de l'interface « avance de 20 % ».
 * Règle éditoriale : on ne promet jamais ce que le système ne garantit pas (aucun « succès » avant vérification
 * serveur, aucune promesse de remboursement non validée juridiquement).
 */
import type { CustomerPaymentState } from "./customer-view";
import type { Lang } from "./format";

type Tone = "info" | "success" | "warning" | "danger";

export interface StateText { title: string; body: (a: { time?: string }) => string; tone: Tone }

export interface AdvanceStrings {
  lang: string;
  steps: [string, string, string];
  recap: { title: string; qty: string; subtotal: string; discounts: string; delivery: string; zone: (z: string) => string; total: string; loading: string; error: string; retry: string };
  advance: { rule: string; now: string; atDelivery: string; atDeliveryHint: string };
  explainer: { title: string; points: [string, string, string, (amount: string) => string] };
  methods: { title: string; hint: string; noneTitle: string; noneBody: string; contact: string };
  cta: { pay: (amount: string) => string; busy: string; back: string; retry: string; newOrder: string; payAgain: (amount: string) => string };
  errors: { generic: string; unavailable: string; stock: string; tooMany: string; network: string; invalidLink: string };
  status: Record<CustomerPaymentState, StateText>;
  confirmed: { orderNumber: string; advanceReceived: string; balanceLeft: string; delivery: string; handToCourier: string; nextTitle: string; next: [string, string, (amount: string) => string] };
  returnNotice: string;
  deadline: (time: string) => string;
  langLabel: string;
  trust: string;
  skip: string;
}

export const ADVANCE_TEXT: Record<Lang, AdvanceStrings> = {
  fr: {
    lang: "Français",
    steps: ["Récapitulatif", "Avance de 20 %", "Confirmation"],
    recap: {
      title: "Récapitulatif de la commande", qty: "Qté", subtotal: "Sous-total produits", discounts: "Remises",
      delivery: "Frais de livraison", zone: (z) => `Zone : ${z}`, total: "Total de la commande",
      loading: "Calcul de votre commande…", error: "Impossible de calculer votre commande pour le moment.", retry: "Réessayer",
    },
    advance: {
      rule: "L'avance est de 20 % du montant des produits après remises. La livraison n'est pas comptée dans l'avance.",
      now: "À payer maintenant (avance de 20 %)",
      atDelivery: "À payer au livreur à la livraison",
      atDeliveryHint: "80 % des produits + frais de livraison",
    },
    explainer: {
      title: "Comment ça marche",
      points: [
        "Vous payez 20 % maintenant.",
        "Cette avance confirme la commande uniquement après vérification par notre serveur. Le simple retour depuis le site de paiement ne suffit pas.",
        "Le reste se paie au livreur, à la livraison.",
        (a) => `Vous remettrez exactement ${a} au livreur.`,
      ],
    },
    methods: {
      title: "Moyen de paiement de l'avance",
      hint: "Choisissez comment payer l'avance.",
      noneTitle: "Le paiement de l'avance n'est pas disponible pour le moment",
      noneBody: "Votre commande n'a pas été enregistrée et rien n'a été débité. Vous pouvez réessayer plus tard ou nous contacter.",
      contact: "Nous contacter",
    },
    cta: {
      pay: (a) => `Payer l'avance de ${a}`, busy: "Traitement en cours…", back: "Retour", retry: "Réessayer",
      newOrder: "Passer une nouvelle commande", payAgain: (a) => `Payer l'avance de ${a}`,
    },
    errors: {
      generic: "Une erreur est survenue. Veuillez réessayer.",
      unavailable: "Le paiement de l'avance est momentanément indisponible. Votre commande n'a pas été enregistrée.",
      stock: "Certains articles ne sont plus disponibles. Votre panier doit être mis à jour.",
      tooMany: "Trop de tentatives. Réessayez dans quelques minutes.",
      network: "Connexion impossible. Vérifiez votre réseau puis réessayez.",
      invalidLink: "Ce lien de suivi est invalide.",
    },
    status: {
      awaiting: { tone: "info", title: "Avance en attente", body: ({ time }) => `Votre commande est réservée${time ? ` jusqu'à ${time}` : ""}. Elle sera confirmée dès que votre paiement aura été vérifié.` },
      processing: { tone: "info", title: "Vérification du paiement", body: () => "Nous vérifions votre paiement auprès du prestataire. Cela peut prendre quelques instants. Ne payez pas une seconde fois." },
      confirmed: { tone: "success", title: "Paiement vérifié : commande confirmée", body: () => "Merci. Votre avance a bien été reçue et vérifiée par notre serveur." },
      failed: { tone: "danger", title: "Paiement échoué", body: () => "Votre paiement n'a pas abouti. Votre commande n'est pas confirmée. Vous pouvez réessayer avec le même moyen ou un autre." },
      expired: { tone: "warning", title: "Délai de paiement dépassé", body: () => "Le délai pour payer l'avance est dépassé : la commande n'est pas confirmée. Si un montant a été débité, contactez-nous avec votre numéro de commande." },
      cancelled: { tone: "warning", title: "Commande annulée", body: () => "Cette commande est annulée. Si vous aviez payé une avance, notre équipe vous contactera au sujet de son traitement." },
      refund_pending: { tone: "info", title: "Remboursement en cours", body: () => "Le remboursement de votre avance est en cours de traitement. Le délai dépend de votre moyen de paiement." },
      partially_refunded: { tone: "info", title: "Remboursement partiel effectué", body: () => "Une partie de votre avance vous a été remboursée. Contactez-nous pour toute question." },
      refunded: { tone: "success", title: "Remboursement effectué", body: () => "Votre avance vous a été remboursée." },
    },
    confirmed: {
      orderNumber: "Numéro de commande", advanceReceived: "Avance reçue", balanceLeft: "Solde restant", delivery: "dont frais de livraison",
      handToCourier: "Montant à remettre au livreur", nextTitle: "Et maintenant ?",
      next: ["Notre équipe prépare votre commande.", "Le livreur vous contacte pour la livraison.", (a) => `Vous lui remettez ${a} à la réception.`],
    },
    returnNotice: "Vous revenez du site de paiement. La commande n'est confirmée qu'après vérification par notre serveur : cette page se met à jour automatiquement.",
    deadline: (t) => `avant ${t}`,
    langLabel: "Langue",
    trust: "Paiement sécurisé : nous ne voyons jamais vos données bancaires.",
    skip: "Aller au contenu",
  },
  ar: {
    lang: "العربية",
    steps: ["ملخص الطلبية", "عربون 20٪", "التأكيد"],
    recap: {
      title: "ملخص الطلبية", qty: "الكمية", subtotal: "مجموع المنتجات", discounts: "التخفيضات",
      delivery: "معلوم التوصيل", zone: (z) => `المنطقة: ${z}`, total: "المجموع الكلي للطلبية",
      loading: "جارٍ احتساب طلبيتكم…", error: "تعذّر احتساب طلبيتكم حاليا.", retry: "إعادة المحاولة",
    },
    advance: {
      rule: "العربون يساوي 20٪ من قيمة المنتجات بعد التخفيضات، ولا يشمل معلوم التوصيل.",
      now: "المبلغ المطلوب الآن (عربون 20٪)",
      atDelivery: "المبلغ المستحق للمُوزّع عند التسليم",
      atDeliveryHint: "80٪ من المنتجات + معلوم التوصيل",
    },
    explainer: {
      title: "كيف يتمّ ذلك",
      points: [
        "تدفعون 20٪ الآن.",
        "لا تُؤكَّد الطلبية بهذا العربون إلا بعد التحقق منه من طرف خوادمنا. مجرّد العودة من موقع الدفع لا يكفي.",
        "يُدفع الباقي للمُوزّع عند التسليم.",
        (a) => `ستسلّمون للمُوزّع بالضبط ${a}.`,
      ],
    },
    methods: {
      title: "وسيلة دفع العربون",
      hint: "اختاروا طريقة دفع العربون.",
      noneTitle: "دفع العربون غير متاح حاليا",
      noneBody: "لم يتم تسجيل طلبيتكم ولم يُخصم أي مبلغ. يمكنكم المحاولة لاحقا أو الاتصال بنا.",
      contact: "اتصلوا بنا",
    },
    cta: {
      pay: (a) => `ادفعوا العربون: ${a}`, busy: "جارٍ المعالجة…", back: "رجوع", retry: "إعادة المحاولة",
      newOrder: "طلبية جديدة", payAgain: (a) => `ادفعوا العربون: ${a}`,
    },
    errors: {
      generic: "حدث خطأ. يرجى إعادة المحاولة.",
      unavailable: "دفع العربون غير متاح مؤقتا. لم يتم تسجيل طلبيتكم.",
      stock: "بعض المنتجات لم تعد متوفرة. يجب تحديث السلة.",
      tooMany: "محاولات كثيرة. أعيدوا المحاولة بعد دقائق.",
      network: "تعذّر الاتصال. تحققوا من الشبكة ثم أعيدوا المحاولة.",
      invalidLink: "رابط المتابعة غير صالح.",
    },
    status: {
      awaiting: { tone: "info", title: "العربون في الانتظار", body: ({ time }) => `طلبيتكم محجوزة${time ? ` إلى غاية ${time}` : ""}. ستُؤكَّد بمجرّد التحقق من دفعكم.` },
      processing: { tone: "info", title: "جارٍ التحقق من الدفع", body: () => "نتحقق من دفعكم لدى مزوّد الخدمة. قد يستغرق ذلك لحظات. لا تدفعوا مرة ثانية." },
      confirmed: { tone: "success", title: "تم التحقق من الدفع: الطلبية مؤكّدة", body: () => "شكرا. تم استلام عربونكم والتحقق منه من طرف خوادمنا." },
      failed: { tone: "danger", title: "فشل الدفع", body: () => "لم تتم عملية الدفع. طلبيتكم غير مؤكّدة. يمكنكم إعادة المحاولة بنفس الوسيلة أو بوسيلة أخرى." },
      expired: { tone: "warning", title: "انتهت مهلة الدفع", body: () => "انتهت مهلة دفع العربون: الطلبية غير مؤكّدة. إذا خُصم مبلغ، اتصلوا بنا مع رقم الطلبية." },
      cancelled: { tone: "warning", title: "الطلبية ملغاة", body: () => "هذه الطلبية ملغاة. إذا كنتم قد دفعتم عربونا، سيتصل بكم فريقنا بخصوص التعامل معه." },
      refund_pending: { tone: "info", title: "الاسترجاع جارٍ", body: () => "يجري استرجاع عربونكم. تختلف المدة حسب وسيلة الدفع." },
      partially_refunded: { tone: "info", title: "تم استرجاع جزء من العربون", body: () => "تم استرجاع جزء من عربونكم. اتصلوا بنا لأي استفسار." },
      refunded: { tone: "success", title: "تم الاسترجاع", body: () => "تم استرجاع عربونكم." },
    },
    confirmed: {
      orderNumber: "رقم الطلبية", advanceReceived: "العربون المستلم", balanceLeft: "الباقي", delivery: "منه معلوم التوصيل",
      handToCourier: "المبلغ الذي ستسلّمونه للمُوزّع", nextTitle: "وماذا بعد؟",
      next: ["يُحضّر فريقنا طلبيتكم.", "يتصل بكم المُوزّع للتسليم.", (a) => `تسلّمونه ${a} عند الاستلام.`],
    },
    returnNotice: "لقد عدتم من موقع الدفع. لا تُؤكَّد الطلبية إلا بعد التحقق من طرف خوادمنا، وتتحدّث هذه الصفحة تلقائيا.",
    deadline: (t) => `قبل ${t}`,
    langLabel: "اللغة",
    trust: "دفع آمن: لا نطّلع أبدا على معطياتكم البنكية.",
    skip: "تخطّي إلى المحتوى",
  },
};
