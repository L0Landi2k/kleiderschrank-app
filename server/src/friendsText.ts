import type { Wish } from '../../src/domain/friends';
import type { Category } from '../../src/domain/types';

import type { PushKind } from './push';

/**
 * Texte der Seiten ohne App (/f/…, /i/…) und der Push-Nachrichten in den neun App-Sprachen.
 * Bewusst hier statt im App-Katalog: Der Worker lädt die App-Übersetzungen nicht.
 */

export const TEXT_LANGS = ['de', 'en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'tr'] as const;
export type TextLang = (typeof TEXT_LANGS)[number];

export const textLang = (raw: string | null | undefined): TextLang => {
  const base = (raw ?? '').toLowerCase().split(/[-_]/)[0];
  return (TEXT_LANGS as readonly string[]).includes(base) ? (base as TextLang) : 'en';
};

/** Sprache des Browsers: erste bekannte aus Accept-Language, ohne Angabe Deutsch. */
export function acceptedLang(request: Request): TextLang {
  const header = request.headers.get('accept-language');
  if (!header || header.trim() === '*') return 'de';
  const known = header
    .split(',')
    .map((p) => p.trim().split(';')[0].toLowerCase().split('-')[0])
    .find((l) => (TEXT_LANGS as readonly string[]).includes(l));
  return (known as TextLang | undefined) ?? 'en';
}

export const PUSH_TEXTS: Record<TextLang, Record<PushKind, string>> = {
  de: {
    "ask": "{name} fragt dich",
    "answer": "{name} hat geantwortet",
    "answer_link": "Neue Antwort über deinen Link",
    "friend": "{name} ist jetzt mit dir verbunden",
    "request": "{name} möchte sich verbinden",
    "group": "{name} lädt dich in eine Gruppe ein",
    "worn": "{name} trägt das Outfit",
    "worn_changed": "{name} hat einen Tipp übernommen"
},
  en: {
    "ask": "{name} is asking you",
    "answer": "{name} replied",
    "answer_link": "New reply through your link",
    "friend": "{name} is now connected with you",
    "request": "{name} wants to connect",
    "group": "{name} invites you to a group",
    "worn": "{name} is wearing the outfit",
    "worn_changed": "{name} took a tip"
},
  fr: {
    "ask": "{name} te demande ton avis",
    "answer": "{name} a répondu",
    "answer_link": "Nouvelle réponse via ton lien",
    "friend": "{name} et toi êtes maintenant en contact",
    "request": "{name} souhaite entrer en contact",
    "group": "{name} t’invite dans un groupe",
    "worn": "{name} porte la tenue",
    "worn_changed": "{name} a suivi un conseil"
},
  es: {
    "ask": "{name} te pregunta",
    "answer": "{name} ha respondido",
    "answer_link": "Nueva respuesta por tu enlace",
    "friend": "{name} ya está en tu lista de amigos",
    "request": "{name} quiere conectar contigo",
    "group": "{name} te invita a un grupo",
    "worn": "{name} lleva el outfit",
    "worn_changed": "{name} ha seguido un consejo"
},
  it: {
    "ask": "{name} ti chiede un parere",
    "answer": "{name} ha risposto",
    "answer_link": "Nuova risposta dal tuo link",
    "friend": "{name} è ora in contatto con te",
    "request": "{name} vuole collegarsi con te",
    "group": "{name} ti invita in un gruppo",
    "worn": "{name} indossa l’outfit",
    "worn_changed": "{name} ha seguito un consiglio"
},
  nl: {
    "ask": "{name} vraagt je iets",
    "answer": "{name} heeft geantwoord",
    "answer_link": "Nieuw antwoord via je link",
    "friend": "{name} is nu met je verbonden",
    "request": "{name} wil met je verbinden",
    "group": "{name} nodigt je uit voor een groep",
    "worn": "{name} draagt de outfit",
    "worn_changed": "{name} heeft een tip overgenomen"
},
  pl: {
    "ask": "{name} pyta Cię o zdanie",
    "answer": "{name}: nowa odpowiedź",
    "answer_link": "Nowa odpowiedź przez Twój link",
    "friend": "{name} jest teraz wśród Twoich znajomych",
    "request": "{name} chce się z Tobą połączyć",
    "group": "{name} zaprasza Cię do grupy",
    "worn": "{name} ma na sobie ten strój",
    "worn_changed": "{name}: rada wykorzystana"
},
  pt: {
    "ask": "{name} quer a tua opinião",
    "answer": "{name} respondeu",
    "answer_link": "Nova resposta pelo teu link",
    "friend": "{name} já está ligado a ti",
    "request": "{name} quer ligar-se a ti",
    "group": "{name} convida-te para um grupo",
    "worn": "{name} está a usar o outfit",
    "worn_changed": "{name} seguiu uma sugestão"
},
  tr: {
    "ask": "{name} sana soruyor",
    "answer": "{name} yanıtladı",
    "answer_link": "Bağlantından yeni yanıt",
    "friend": "{name} artık seninle bağlantıda",
    "request": "{name} seninle bağlantı kurmak istiyor",
    "group": "{name} seni bir gruba davet ediyor",
    "worn": "{name} kombini giyiyor",
    "worn_changed": "{name} bir öneriyi uyguladı"
},
};

export interface PageTexts {
  asks: string;
  left: string;
  leftLast: string;
  like: string;
  change: string;
  name: string;
  send: string;
  private: string;
  sentChange: string;
  tipTitle: string;
  tipText: string;
  how: string;
  tipSend: string;
  tipSkip: string;
  thanks: string;
  edit: string;
  promoTitle: string;
  promoText: string;
  promoButton: string;
  goneTitle: string;
  goneText: string;
  limit: string;
  words: string;
  report: string;
  reportTitle: string;
  reportText: string;
  rInappropriate: string;
  rPerson: string;
  rInsult: string;
  rOther: string;
  reportSend: string;
  reported: string;
  back: string;
  privacy: string;
  imprint: string;
  cookie: string;
  inviteTitle: string;
  inviteText: string;
  inviteOpen: string;
  inviteCode: string;
  inviteGone: string;
  inviteGoneText: string;
}

export const PAGE_TEXTS: Record<TextLang, PageTexts> = {
  de: {
    "asks": "{name} fragt dich",
    "left": "Noch {n} Tage offen",
    "leftLast": "Heute noch offen",
    "like": "Gefällt mir",
    "change": "Lieber anders",
    "name": "Dein Vorname (freiwillig)",
    "send": "Antwort an {name} schicken",
    "private": "Nur {name} sieht deine Antwort und deinen Namen.",
    "sentChange": "{name} weiß: lieber anders",
    "tipTitle": "Magst du einen Tipp geben?",
    "tipText": "Freiwillig. Was würdest du tauschen?",
    "how": "Wie lieber?",
    "tipSend": "Tipp dazugeben",
    "tipSkip": "Nein, fertig",
    "thanks": "{name} sieht deine Antwort",
    "edit": "Antwort ändern",
    "promoTitle": "Und was ziehst du an?",
    "promoText": "Tuckly macht aus deinen eigenen Sachen jeden Morgen ein Outfit. Kostenlos für bis zu {n} Teile.",
    "promoButton": "Tuckly ansehen",
    "goneTitle": "Diese Frage ist vorbei",
    "goneText": "Sie wurde beendet oder die 7 Tage sind um. Das Outfit ist gelöscht.",
    "limit": "Hier haben schon sehr viele geantwortet. Danke trotzdem!",
    "words": "Bitte trage einen anderen Namen ein.",
    "report": "Melden",
    "reportTitle": "Was stimmt hier nicht?",
    "reportText": "Wir prüfen das innerhalb von 24 Stunden. {name} erfährt nicht, wer gemeldet hat.",
    "rInappropriate": "Anstößiger Inhalt",
    "rPerson": "Zeigt jemanden ohne Erlaubnis",
    "rInsult": "Beleidigung oder Belästigung",
    "rOther": "Etwas anderes",
    "reportSend": "Meldung abschicken",
    "reported": "Danke, wir schauen es uns an",
    "back": "Zurück",
    "privacy": "Datenschutz",
    "imprint": "Impressum",
    "cookie": "Ein Cookie merkt sich nur deine Antwort. Nach 7 Tagen ist alles gelöscht.",
    "inviteTitle": "{name} möchte sich mit dir verbinden",
    "inviteText": "In Tuckly schickt ihr euch Outfits und fragt nach eurer Meinung. Den Schrank sieht dabei niemand.",
    "inviteOpen": "In Tuckly öffnen",
    "inviteCode": "Noch keine App? Hol dir Tuckly und gib dort unter „Freunde & Familie“ diesen Code ein:",
    "inviteGone": "Diese Einladung gilt nicht mehr",
    "inviteGoneText": "Sie wurde schon benutzt oder ist abgelaufen. Bitte frag nach einer neuen."
},
  en: {
    "asks": "{name} is asking you",
    "left": "Open for {n} more days",
    "leftLast": "Open until later today",
    "like": "I like it",
    "change": "Change something",
    "name": "Your first name (optional)",
    "send": "Send reply to {name}",
    "private": "Only {name} sees your reply and your name.",
    "sentChange": "{name} knows: change something",
    "tipTitle": "Want to give a tip?",
    "tipText": "Optional. What would you swap?",
    "how": "How instead?",
    "tipSend": "Add tip",
    "tipSkip": "No, done",
    "thanks": "{name} can see your reply",
    "edit": "Change reply",
    "promoTitle": "And what are you wearing?",
    "promoText": "Tuckly turns your own clothes into an outfit every morning. Free for up to {n} items.",
    "promoButton": "See Tuckly",
    "goneTitle": "This question is over",
    "goneText": "It was closed or the 7 days are up. The outfit has been deleted.",
    "limit": "Lots of people have replied already. Thanks anyway!",
    "words": "Please enter a different name.",
    "report": "Report",
    "reportTitle": "What’s wrong here?",
    "reportText": "We check this within 24 hours. {name} won’t learn who reported it.",
    "rInappropriate": "Offensive content",
    "rPerson": "Shows someone without permission",
    "rInsult": "Insult or harassment",
    "rOther": "Something else",
    "reportSend": "Send report",
    "reported": "Thanks, we’ll take a look",
    "back": "Back",
    "privacy": "Privacy",
    "imprint": "Legal notice",
    "cookie": "A cookie only remembers your reply. Everything is deleted after 7 days.",
    "inviteTitle": "{name} wants to connect with you",
    "inviteText": "In Tuckly you send each other outfits and ask for an opinion. Nobody sees your wardrobe.",
    "inviteOpen": "Open in Tuckly",
    "inviteCode": "No app yet? Get Tuckly and enter this code under “Friends & family”:",
    "inviteGone": "This invitation is no longer valid",
    "inviteGoneText": "It was already used or has expired. Please ask for a new one."
},
  fr: {
    "asks": "{name} te demande ton avis",
    "left": "Encore {n} jours",
    "leftLast": "Encore ouvert aujourd’hui",
    "like": "J’aime",
    "change": "Plutôt autrement",
    "name": "Ton prénom (facultatif)",
    "send": "Envoyer la réponse à {name}",
    "private": "Seule la personne qui demande ({name}) voit ta réponse et ton prénom.",
    "sentChange": "{name} sait : plutôt autrement",
    "tipTitle": "Tu veux donner un conseil ?",
    "tipText": "Facultatif. Que changerais-tu ?",
    "how": "Comment plutôt ?",
    "tipSend": "Ajouter le conseil",
    "tipSkip": "Non, terminé",
    "thanks": "{name} voit ta réponse",
    "edit": "Modifier la réponse",
    "promoTitle": "Et toi, tu mets quoi ?",
    "promoText": "Tuckly compose chaque matin une tenue avec tes propres vêtements. Gratuit jusqu’à {n} pièces.",
    "promoButton": "Découvrir Tuckly",
    "goneTitle": "Cette question est terminée",
    "goneText": "Elle a été fermée ou les 7 jours sont écoulés. La tenue est supprimée.",
    "limit": "Il y a déjà beaucoup de réponses. Merci quand même !",
    "words": "Merci d’indiquer un autre prénom.",
    "report": "Signaler",
    "reportTitle": "Quel est le problème ?",
    "reportText": "Nous vérifions sous 24 heures. {name} ne saura pas qui a signalé.",
    "rInappropriate": "Contenu choquant",
    "rPerson": "Montre quelqu’un sans son accord",
    "rInsult": "Insulte ou harcèlement",
    "rOther": "Autre chose",
    "reportSend": "Envoyer le signalement",
    "reported": "Merci, nous allons vérifier",
    "back": "Retour",
    "privacy": "Confidentialité",
    "imprint": "Mentions légales",
    "cookie": "Un cookie retient seulement ta réponse. Tout est supprimé après 7 jours.",
    "inviteTitle": "{name} souhaite entrer en contact avec toi",
    "inviteText": "Dans Tuckly, vous vous envoyez des tenues et demandez un avis. Personne ne voit ton dressing.",
    "inviteOpen": "Ouvrir dans Tuckly",
    "inviteCode": "Pas encore l’app ? Installe Tuckly et saisis ce code sous « Amis et famille » :",
    "inviteGone": "Cette invitation n’est plus valable",
    "inviteGoneText": "Elle a déjà été utilisée ou a expiré. Demande-en une nouvelle."
},
  es: {
    "asks": "{name} te pregunta",
    "left": "Quedan {n} días",
    "leftLast": "Abierto solo hoy",
    "like": "Me gusta",
    "change": "Mejor cambiar algo",
    "name": "Tu nombre (opcional)",
    "send": "Enviar respuesta a {name}",
    "private": "Solo {name} ve tu respuesta y tu nombre.",
    "sentChange": "{name} ya lo sabe: mejor cambiar algo",
    "tipTitle": "¿Quieres dar un consejo?",
    "tipText": "Opcional. ¿Qué cambiarías?",
    "how": "¿Cómo mejor?",
    "tipSend": "Añadir consejo",
    "tipSkip": "No, listo",
    "thanks": "{name} ve tu respuesta",
    "edit": "Cambiar respuesta",
    "promoTitle": "¿Y tú qué te pones?",
    "promoText": "Tuckly crea cada mañana un outfit con tu propia ropa. Gratis hasta {n} prendas.",
    "promoButton": "Ver Tuckly",
    "goneTitle": "Esta pregunta ha terminado",
    "goneText": "Se cerró o ya pasaron los 7 días. El outfit se ha borrado.",
    "limit": "Ya hay muchísimas respuestas. ¡Gracias igualmente!",
    "words": "Escribe otro nombre, por favor.",
    "report": "Denunciar",
    "reportTitle": "¿Qué ocurre?",
    "reportText": "Lo revisamos en 24 horas. {name} no sabrá quién lo ha denunciado.",
    "rInappropriate": "Contenido ofensivo",
    "rPerson": "Muestra a alguien sin permiso",
    "rInsult": "Insulto o acoso",
    "rOther": "Otra cosa",
    "reportSend": "Enviar denuncia",
    "reported": "Gracias, lo revisaremos",
    "back": "Atrás",
    "privacy": "Privacidad",
    "imprint": "Aviso legal",
    "cookie": "Una cookie solo recuerda tu respuesta. Todo se borra a los 7 días.",
    "inviteTitle": "{name} quiere conectar contigo",
    "inviteText": "En Tuckly os enviáis outfits y pedís opinión. Nadie ve tu armario.",
    "inviteOpen": "Abrir en Tuckly",
    "inviteCode": "¿Aún no tienes la app? Descarga Tuckly e introduce este código en «Amigos y familia»:",
    "inviteGone": "Esta invitación ya no es válida",
    "inviteGoneText": "Ya se usó o ha caducado. Pide una nueva."
},
  it: {
    "asks": "{name} ti chiede un parere",
    "left": "Ancora {n} giorni",
    "leftLast": "Aperto ancora per oggi",
    "like": "Mi piace",
    "change": "Meglio cambiare",
    "name": "Il tuo nome (facoltativo)",
    "send": "Invia la risposta a {name}",
    "private": "Solo {name} vede la tua risposta e il tuo nome.",
    "sentChange": "{name} lo sa: meglio cambiare",
    "tipTitle": "Vuoi dare un consiglio?",
    "tipText": "Facoltativo. Cosa cambieresti?",
    "how": "Come meglio?",
    "tipSend": "Aggiungi consiglio",
    "tipSkip": "No, ho finito",
    "thanks": "{name} vede la tua risposta",
    "edit": "Modifica risposta",
    "promoTitle": "E tu cosa ti metti?",
    "promoText": "Tuckly crea ogni mattina un outfit con i tuoi vestiti. Gratis fino a {n} capi.",
    "promoButton": "Scopri Tuckly",
    "goneTitle": "Questa domanda è chiusa",
    "goneText": "È stata chiusa o i 7 giorni sono passati. L’outfit è stato eliminato.",
    "limit": "Ci sono già moltissime risposte. Grazie lo stesso!",
    "words": "Inserisci un altro nome.",
    "report": "Segnala",
    "reportTitle": "Cosa non va?",
    "reportText": "Controlliamo entro 24 ore. {name} non saprà chi ha segnalato.",
    "rInappropriate": "Contenuto offensivo",
    "rPerson": "Mostra qualcuno senza permesso",
    "rInsult": "Insulto o molestia",
    "rOther": "Altro",
    "reportSend": "Invia segnalazione",
    "reported": "Grazie, controlleremo",
    "back": "Indietro",
    "privacy": "Privacy",
    "imprint": "Note legali",
    "cookie": "Un cookie ricorda solo la tua risposta. Dopo 7 giorni tutto viene eliminato.",
    "inviteTitle": "{name} vuole collegarsi con te",
    "inviteText": "In Tuckly vi mandate outfit e chiedete un parere. Nessuno vede il tuo armadio.",
    "inviteOpen": "Apri in Tuckly",
    "inviteCode": "Non hai ancora l’app? Scarica Tuckly e inserisci questo codice in “Amici e famiglia”:",
    "inviteGone": "Questo invito non è più valido",
    "inviteGoneText": "È già stato usato o è scaduto. Chiedine uno nuovo."
},
  nl: {
    "asks": "{name} vraagt je iets",
    "left": "Nog {n} dagen open",
    "leftLast": "Alleen vandaag nog open",
    "like": "Vind ik leuk",
    "change": "Liever anders",
    "name": "Je voornaam (optioneel)",
    "send": "Antwoord naar {name} sturen",
    "private": "Alleen {name} ziet je antwoord en je naam.",
    "sentChange": "{name} weet het: liever anders",
    "tipTitle": "Wil je een tip geven?",
    "tipText": "Optioneel. Wat zou je ruilen?",
    "how": "Hoe liever?",
    "tipSend": "Tip toevoegen",
    "tipSkip": "Nee, klaar",
    "thanks": "{name} ziet je antwoord",
    "edit": "Antwoord wijzigen",
    "promoTitle": "En wat trek jij aan?",
    "promoText": "Tuckly maakt elke ochtend een outfit van je eigen kleding. Gratis tot {n} stuks.",
    "promoButton": "Bekijk Tuckly",
    "goneTitle": "Deze vraag is voorbij",
    "goneText": "Hij is gesloten of de 7 dagen zijn om. De outfit is verwijderd.",
    "limit": "Er zijn al heel veel antwoorden. Toch bedankt!",
    "words": "Vul een andere naam in.",
    "report": "Melden",
    "reportTitle": "Wat klopt er niet?",
    "reportText": "We bekijken dit binnen 24 uur. {name} krijgt niet te horen wie het meldde.",
    "rInappropriate": "Aanstootgevende inhoud",
    "rPerson": "Toont iemand zonder toestemming",
    "rInsult": "Belediging of intimidatie",
    "rOther": "Iets anders",
    "reportSend": "Melding versturen",
    "reported": "Bedankt, we kijken ernaar",
    "back": "Terug",
    "privacy": "Privacy",
    "imprint": "Colofon",
    "cookie": "Een cookie onthoudt alleen je antwoord. Na 7 dagen is alles verwijderd.",
    "inviteTitle": "{name} wil met je verbinden",
    "inviteText": "In Tuckly sturen jullie elkaar outfits en vragen jullie om een mening. Niemand ziet je kast.",
    "inviteOpen": "Openen in Tuckly",
    "inviteCode": "Nog geen app? Download Tuckly en vul deze code in onder ‘Vrienden & familie’:",
    "inviteGone": "Deze uitnodiging is niet meer geldig",
    "inviteGoneText": "Hij is al gebruikt of verlopen. Vraag om een nieuwe."
},
  pl: {
    "asks": "{name} pyta Cię o zdanie",
    "left": "Otwarte jeszcze przez {n} dni",
    "leftLast": "Otwarte jeszcze dziś",
    "like": "Podoba mi się",
    "change": "Wolę inaczej",
    "name": "Twoje imię (opcjonalnie)",
    "send": "Wyślij odpowiedź: {name}",
    "private": "Twoją odpowiedź i imię widzi tylko {name}.",
    "sentChange": "{name} już wie: wolę inaczej",
    "tipTitle": "Chcesz coś podpowiedzieć?",
    "tipText": "Opcjonalnie. Co byś zmienił(a)?",
    "how": "Jak lepiej?",
    "tipSend": "Dodaj podpowiedź",
    "tipSkip": "Nie, gotowe",
    "thanks": "{name} widzi Twoją odpowiedź",
    "edit": "Zmień odpowiedź",
    "promoTitle": "A Ty w co się ubierzesz?",
    "promoText": "Tuckly co rano układa strój z Twoich ubrań. Za darmo do {n} rzeczy.",
    "promoButton": "Zobacz Tuckly",
    "goneTitle": "To pytanie jest już zamknięte",
    "goneText": "Zostało zamknięte lub minęło 7 dni. Strój został usunięty.",
    "limit": "Jest już bardzo dużo odpowiedzi. Mimo to dziękujemy!",
    "words": "Wpisz inne imię.",
    "report": "Zgłoś",
    "reportTitle": "Co jest nie tak?",
    "reportText": "Sprawdzimy to w ciągu 24 godzin. {name} nie dowie się, kto zgłosił.",
    "rInappropriate": "Obraźliwe treści",
    "rPerson": "Pokazuje kogoś bez zgody",
    "rInsult": "Obraza lub nękanie",
    "rOther": "Coś innego",
    "reportSend": "Wyślij zgłoszenie",
    "reported": "Dziękujemy, sprawdzimy to",
    "back": "Wstecz",
    "privacy": "Prywatność",
    "imprint": "Nota prawna",
    "cookie": "Plik cookie zapamiętuje tylko Twoją odpowiedź. Po 7 dniach wszystko zostaje usunięte.",
    "inviteTitle": "{name} chce się z Tobą połączyć",
    "inviteText": "W Tuckly wysyłacie sobie stroje i pytacie o zdanie. Nikt nie widzi Twojej szafy.",
    "inviteOpen": "Otwórz w Tuckly",
    "inviteCode": "Nie masz jeszcze aplikacji? Pobierz Tuckly i wpisz ten kod w „Znajomi i rodzina”:",
    "inviteGone": "To zaproszenie jest już nieważne",
    "inviteGoneText": "Zostało już użyte lub wygasło. Poproś o nowe."
},
  pt: {
    "asks": "{name} quer a tua opinião",
    "left": "Aberto por mais {n} dias",
    "leftLast": "Aberto só hoje",
    "like": "Gosto",
    "change": "Mudava algo",
    "name": "O teu nome (opcional)",
    "send": "Enviar resposta a {name}",
    "private": "Só {name} vê a tua resposta e o teu nome.",
    "sentChange": "{name} já sabe: mudavas algo",
    "tipTitle": "Queres dar uma sugestão?",
    "tipText": "Opcional. O que trocavas?",
    "how": "Como preferias?",
    "tipSend": "Juntar sugestão",
    "tipSkip": "Não, já está",
    "thanks": "{name} vê a tua resposta",
    "edit": "Alterar resposta",
    "promoTitle": "E tu, o que vestes?",
    "promoText": "O Tuckly cria todas as manhãs um outfit com a tua roupa. Grátis até {n} peças.",
    "promoButton": "Ver o Tuckly",
    "goneTitle": "Esta pergunta terminou",
    "goneText": "Foi encerrada ou já passaram os 7 dias. O outfit foi apagado.",
    "limit": "Já há muitas respostas. Obrigado na mesma!",
    "words": "Escreve outro nome, por favor.",
    "report": "Denunciar",
    "reportTitle": "O que está errado?",
    "reportText": "Verificamos em 24 horas. {name} não saberá quem denunciou.",
    "rInappropriate": "Conteúdo ofensivo",
    "rPerson": "Mostra alguém sem autorização",
    "rInsult": "Insulto ou assédio",
    "rOther": "Outra coisa",
    "reportSend": "Enviar denúncia",
    "reported": "Obrigado, vamos verificar",
    "back": "Voltar",
    "privacy": "Privacidade",
    "imprint": "Aviso legal",
    "cookie": "Um cookie guarda apenas a tua resposta. Após 7 dias tudo é apagado.",
    "inviteTitle": "{name} quer ligar-se a ti",
    "inviteText": "No Tuckly enviam outfits um ao outro e pedem opinião. Ninguém vê o teu armário.",
    "inviteOpen": "Abrir no Tuckly",
    "inviteCode": "Ainda não tens a app? Instala o Tuckly e introduz este código em «Amigos e família»:",
    "inviteGone": "Este convite já não é válido",
    "inviteGoneText": "Já foi usado ou expirou. Pede um novo."
},
  tr: {
    "asks": "{name} sana soruyor",
    "left": "{n} gün daha açık",
    "leftLast": "Bugün son gün",
    "like": "Beğendim",
    "change": "Bir şey değişsin",
    "name": "Adın (isteğe bağlı)",
    "send": "Yanıtı gönder: {name}",
    "private": "Yanıtını ve adını yalnızca {name} görür.",
    "sentChange": "{name} biliyor: bir şey değişsin",
    "tipTitle": "Bir öneri vermek ister misin?",
    "tipText": "İsteğe bağlı. Neyi değiştirirdin?",
    "how": "Nasıl olsun?",
    "tipSend": "Öneriyi ekle",
    "tipSkip": "Hayır, bitti",
    "thanks": "{name} yanıtını görüyor",
    "edit": "Yanıtı değiştir",
    "promoTitle": "Peki sen ne giyiyorsun?",
    "promoText": "Tuckly her sabah kendi kıyafetlerinden bir kombin hazırlar. {n} parçaya kadar ücretsiz.",
    "promoButton": "Tuckly’ye bak",
    "goneTitle": "Bu soru sona erdi",
    "goneText": "Kapatıldı veya 7 gün doldu. Kombin silindi.",
    "limit": "Zaten çok sayıda yanıt var. Yine de teşekkürler!",
    "words": "Lütfen başka bir ad gir.",
    "report": "Bildir",
    "reportTitle": "Sorun nedir?",
    "reportText": "24 saat içinde inceleriz. {name} kimin bildirdiğini öğrenmez.",
    "rInappropriate": "Uygunsuz içerik",
    "rPerson": "Birini izinsiz gösteriyor",
    "rInsult": "Hakaret veya taciz",
    "rOther": "Başka bir şey",
    "reportSend": "Bildirimi gönder",
    "reported": "Teşekkürler, inceleyeceğiz",
    "back": "Geri",
    "privacy": "Gizlilik",
    "imprint": "Künye",
    "cookie": "Çerez yalnızca yanıtını hatırlar. 7 gün sonra her şey silinir.",
    "inviteTitle": "{name} seninle bağlantı kurmak istiyor",
    "inviteText": "Tuckly’de birbirinize kombin gönderip fikir sorarsınız. Dolabını kimse görmez.",
    "inviteOpen": "Tuckly’de aç",
    "inviteCode": "Uygulama yok mu? Tuckly’yi indir ve bu kodu “Arkadaşlar ve aile” bölümüne gir:",
    "inviteGone": "Bu davet artık geçerli değil",
    "inviteGoneText": "Zaten kullanılmış veya süresi dolmuş. Yenisini iste."
},
};

export const PART_TEXTS: Record<TextLang, Record<Category, string>> = {
  de: {
    "tops": "Oberteil",
    "bottoms": "Unterteil",
    "dresses": "Kleid",
    "outerwear": "Jacke",
    "shoes": "Schuhe",
    "bags": "Tasche",
    "jewelry": "Schmuck",
    "accessories": "Accessoire"
},
  en: {
    "tops": "Top",
    "bottoms": "Bottoms",
    "dresses": "Dress",
    "outerwear": "Jacket",
    "shoes": "Shoes",
    "bags": "Bag",
    "jewelry": "Jewellery",
    "accessories": "Accessory"
},
  fr: {
    "tops": "Haut",
    "bottoms": "Bas",
    "dresses": "Robe",
    "outerwear": "Veste",
    "shoes": "Chaussures",
    "bags": "Sac",
    "jewelry": "Bijoux",
    "accessories": "Accessoire"
},
  es: {
    "tops": "Parte de arriba",
    "bottoms": "Parte de abajo",
    "dresses": "Vestido",
    "outerwear": "Chaqueta",
    "shoes": "Zapatos",
    "bags": "Bolso",
    "jewelry": "Joyas",
    "accessories": "Accesorio"
},
  it: {
    "tops": "Sopra",
    "bottoms": "Sotto",
    "dresses": "Vestito",
    "outerwear": "Giacca",
    "shoes": "Scarpe",
    "bags": "Borsa",
    "jewelry": "Gioielli",
    "accessories": "Accessorio"
},
  nl: {
    "tops": "Bovenstuk",
    "bottoms": "Onderstuk",
    "dresses": "Jurk",
    "outerwear": "Jas",
    "shoes": "Schoenen",
    "bags": "Tas",
    "jewelry": "Sieraden",
    "accessories": "Accessoire"
},
  pl: {
    "tops": "Góra",
    "bottoms": "Dół",
    "dresses": "Sukienka",
    "outerwear": "Kurtka",
    "shoes": "Buty",
    "bags": "Torebka",
    "jewelry": "Biżuteria",
    "accessories": "Dodatek"
},
  pt: {
    "tops": "Parte de cima",
    "bottoms": "Parte de baixo",
    "dresses": "Vestido",
    "outerwear": "Casaco",
    "shoes": "Sapatos",
    "bags": "Mala",
    "jewelry": "Joias",
    "accessories": "Acessório"
},
  tr: {
    "tops": "Üst",
    "bottoms": "Alt",
    "dresses": "Elbise",
    "outerwear": "Ceket",
    "shoes": "Ayakkabı",
    "bags": "Çanta",
    "jewelry": "Takı",
    "accessories": "Aksesuar"
},
};

export const WISH_TEXTS: Record<TextLang, Record<Wish, string>> = {
  de: {
    "lighter": "Heller",
    "color": "Andere Farbe",
    "casual": "Lässiger",
    "dressier": "Schicker"
},
  en: {
    "lighter": "Lighter",
    "color": "Different colour",
    "casual": "More casual",
    "dressier": "Dressier"
},
  fr: {
    "lighter": "Plus clair",
    "color": "Autre couleur",
    "casual": "Plus décontracté",
    "dressier": "Plus chic"
},
  es: {
    "lighter": "Más claro",
    "color": "Otro color",
    "casual": "Más informal",
    "dressier": "Más elegante"
},
  it: {
    "lighter": "Più chiaro",
    "color": "Altro colore",
    "casual": "Più casual",
    "dressier": "Più elegante"
},
  nl: {
    "lighter": "Lichter",
    "color": "Andere kleur",
    "casual": "Casualer",
    "dressier": "Netter"
},
  pl: {
    "lighter": "Jaśniej",
    "color": "Inny kolor",
    "casual": "Swobodniej",
    "dressier": "Bardziej elegancko"
},
  pt: {
    "lighter": "Mais claro",
    "color": "Outra cor",
    "casual": "Mais casual",
    "dressier": "Mais chique"
},
  tr: {
    "lighter": "Daha açık",
    "color": "Başka renk",
    "casual": "Daha rahat",
    "dressier": "Daha şık"
},
};
