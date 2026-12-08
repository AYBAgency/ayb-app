/**
 * Publieke pagina's zonder login, nodig voor de App Store en Google Play:
 * /privacy, /support en /account-verwijderen (NL, FR, EN via ?lang=fr|en).
 * Ze staan hier tot getayb.io online is; daarna neemt de website dezelfde tekst over.
 * Houd de inhoud gelijk met het privacy-etiket in de stores (store-checklist, sectie 3).
 */

type Lang = 'nl' | 'fr' | 'en';
const CONTACT = 'info@ayb.agency';
const UPDATED: Record<Lang, string> = { nl: '8 december 2026', fr: '8 décembre 2026', en: '8 December 2026' };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function pickLang(url: URL, req: Request): Lang {
  const q = url.searchParams.get('lang');
  if (q === 'nl' || q === 'fr' || q === 'en') return q;
  const a = (req.headers.get('accept-language') ?? '').toLowerCase();
  if (a.startsWith('fr')) return 'fr';
  if (a.startsWith('en')) return 'en';
  return 'nl';
}

const NAV: Record<Lang, [string, string, string]> = {
  nl: ['Privacy', 'Support', 'Account verwijderen'],
  fr: ['Confidentialité', 'Support', 'Supprimer le compte'],
  en: ['Privacy', 'Support', 'Delete account'],
};

function shell(lang: Lang, path: string, title: string, body: string) {
  const [p, s, d] = NAV[lang];
  const langs = (['nl', 'fr', 'en'] as Lang[]).map((l) => `<a href="${path}?lang=${l}"${l === lang ? ' class="on"' : ''}>${l.toUpperCase()}</a>`).join('');
  return new Response(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · AYB</title><meta name="robots" content="index,follow">
<style>
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:#080B12;color:#E8EAED;font:16px/1.65 Manrope,system-ui,-apple-system,"Segoe UI",sans-serif;overflow-x:hidden}
.wrap{max-width:760px;margin:0 auto;padding:28px 20px 72px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid #1E2430;padding-bottom:16px}
.logo{font:600 26px/1 "Cormorant Garamond",Georgia,serif;letter-spacing:.22em;color:#E8EAED;text-decoration:none}.logo b{color:#C8A56B;font-weight:600}
nav a{color:#9EA5B0;text-decoration:none;margin-right:14px;font-size:14px}nav a.on,nav a:hover{color:#C8A56B}
.langs a{color:#9EA5B0;text-decoration:none;font-size:13px;margin-right:8px}.langs a.on{color:#C8A56B}
h1{font:500 44px/1.1 "Cormorant Garamond",Georgia,serif;margin:40px 0 6px;color:#fff}
h2{font:600 15px/1.3 Manrope,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#C8A56B;margin:36px 0 8px}
p,li{color:#C9CED6}a{color:#C8A56B}small{color:#7B8390}ul{padding-left:20px}
.card{border:1px solid #1E2430;background:#0D1119;padding:22px;margin-top:24px}
label{display:block;font-size:14px;color:#9EA5B0;margin:14px 0 6px}
input{width:100%;padding:12px 14px;background:#080B12;border:1px solid #2A3140;color:#fff;font:inherit;border-radius:0}
input:focus{outline:none;border-color:#C8A56B}
button{margin-top:20px;width:100%;padding:14px;background:#C8A56B;color:#080B12;border:0;font:600 16px Manrope,system-ui,sans-serif;cursor:pointer;border-radius:0}
button.danger{background:#B3433B;color:#fff}button:disabled{opacity:.5}
.msg{margin-top:16px;padding:12px 14px;border:1px solid #2A3140}.msg.ok{border-color:#3C8D5A;color:#BFE5CC}.msg.err{border-color:#B3433B;color:#F2C6C2}
footer{margin-top:56px;border-top:1px solid #1E2430;padding-top:16px;font-size:13px;color:#7B8390}
</style>
<div class="wrap"><header><a class="logo" href="/privacy?lang=${lang}">A<b>Y</b>B</a>
<div><nav><a href="/privacy?lang=${lang}"${path === '/privacy' ? ' class="on"' : ''}>${p}</a><a href="/support?lang=${lang}"${path === '/support' ? ' class="on"' : ''}>${s}</a><a href="/account-verwijderen?lang=${lang}"${path === '/account-verwijderen' ? ' class="on"' : ''}>${d}</a></nav>
<span class="langs">${langs}</span></div></header>
${body}
<footer>AYB agency · BE 1035.979.301 · <a href="mailto:${CONTACT}">${CONTACT}</a></footer></div></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' },
  });
}

/* ---------------- privacybeleid ---------------- */
const PRIVACY: Record<Lang, { t: string; intro: string; s: [string, string][] }> = {
  nl: {
    t: 'Privacybeleid',
    intro: `Dit beleid geldt voor de app AYB (iPad, iPhone en Android) en de website getayb.io. Laatst bijgewerkt op ${UPDATED.nl}.`,
    s: [
      ['Wie zijn wij', `AYB agency, ondernemingsnummer BE 1035.979.301, België, is verantwoordelijk voor de verwerking van uw gegevens. Vragen over privacy: <a href="mailto:${CONTACT}">${CONTACT}</a>.`],
      ['Welke gegevens', `<ul>
<li><b>Uw account:</b> naam, e-mailadres, telefoonnummer, bedrijfsgegevens (bedrijfsnaam, adres, btw-nummer, vak) en uw wachtwoord, dat wij alleen versleuteld (gehasht) bewaren.</li>
<li><b>Wat u in de app invoert:</b> klanten, werfadressen, metingen, plannen, offertes, handtekeningen, notities, planning en uren van uw ploegen. Zo kunt u op meerdere toestellen werken, kan uw ploeg meewerken en kan uw klant zijn offerte via een eigen link bekijken en tekenen.</li>
<li><b>Technisch:</b> een account-ID en aanmeldsessies, en mislukte aanmeldpogingen (maximaal 15 minuten) tegen misbruik.</li>
<li><b>Demo-aanvragen op de website:</b> naam, e-mailadres, telefoonnummer, bedrijf, vak en uw bericht.</li>
<li><b>Abonnement:</b> betalen gebeurt alleen op de website, via onze betaalprovider (Mollie). Wij zien geen volledige kaartgegevens.</li>
</ul>`],
      ['Wat wij niet verzamelen', `Geen locatie van uw toestel, geen foto's, geen contactpersonen uit uw toestel, geen gezondheidsgegevens, geen reclame-ID. Wij volgen u niet over andere apps of websites (geen tracking) en tonen geen reclame. Wij verkopen uw gegevens nooit.`],
      ['Microfoon, spraak en Bluetooth', `<ul>
<li><b>Spraak:</b> als u maten inspreekt, zet de spraakherkenning van Apple of Google uw stem om in tekst. AYB bewaart geen geluid, alleen de tekst die in uw meting of notitie komt.</li>
<li><b>Bluetooth:</b> alleen om uw laser of meettoestel te verbinden en de gemeten afstand te ontvangen.</li>
</ul>`],
      ['Waarom', `Wij gebruiken uw gegevens alleen om de app te laten werken (uitvoering van de overeenkomst), om uw account te beveiligen (gerechtvaardigd belang) en om wettelijke verplichtingen na te komen, zoals het bewaren van onze eigen facturen.`],
      ['Gegevens van uw klanten', `Voor de gegevens van uw klanten bent u, de vakman, verantwoordelijk. AYB verwerkt ze alleen in uw opdracht en om de app te laten werken (als verwerker). AYB stuurt uw klanten zelf geen mails of sms: facturen vertrekken uit uw eigen facturatieprogramma, andere berichten uit uw eigen mail- of sms-app.`],
      ['Met wie wij gegevens delen', `<ul>
<li><b>Cloudflare</b> (hosting van onze server en database).</li>
<li><b>Resend</b> (alleen de mail met uw bevestigingscode bij een nieuw account).</li>
<li><b>Mollie</b> (betaling van uw abonnement op de website).</li>
<li><b>Uw facturatieprogramma</b> (Odoo, Billit, Teamleader of Moneybird), alleen als u dat zelf koppelt. Uw toegangssleutel bewaren wij versleuteld.</li>
<li><b>Kaartdiensten:</b> om de luchtfoto en het 3D-model van een werfadres te tonen, vraagt de app dat adres op bij Digitaal Vlaanderen, PDOK (Nederland) en, waar beschikbaar, Google Maps. Het weerbericht voor de planning komt van Open-Meteo.</li>
</ul>Sommige van deze diensten kunnen gegevens buiten de Europese Unie verwerken. Dat gebeurt dan met de standaardcontractbepalingen van de Europese Commissie.`],
      ['Hoe lang', `Wij bewaren uw gegevens zolang u een account hebt. Verwijdert u uw account, dan wissen wij alles meteen uit onze actieve database en binnen 30 dagen ook uit de back-ups. Facturen van uw abonnement bewaren wij zo lang als de wet vraagt (7 jaar). Demo-aanvragen wissen wij na 12 maanden als er geen account van kwam.`],
      ['Beveiliging', `Alle verkeer is versleuteld (HTTPS). Wachtwoorden en pincodes bewaren wij alleen als hash. Na te veel foute pogingen wordt aanmelden tijdelijk geblokkeerd.`],
      ['Uw rechten', `U mag uw gegevens inkijken, verbeteren, laten wissen of meenemen, en bezwaar maken tegen een verwerking. Mail naar <a href="mailto:${CONTACT}">${CONTACT}</a>; wij antwoorden binnen 30 dagen. Uw account wissen kan ook zelf, in de app of op <a href="/account-verwijderen?lang=nl">deze pagina</a>. Bent u niet tevreden, dan kunt u klacht indienen bij de Gegevensbeschermingsautoriteit (België, gegevensbeschermingsautoriteit.be) of de Autoriteit Persoonsgegevens (Nederland, autoriteitpersoonsgegevens.nl).`],
      ['Kinderen', `AYB is een zakelijke app voor vakmensen en is niet bedoeld voor personen jonger dan 16 jaar.`],
      ['Wijzigingen', `Passen wij dit beleid aan, dan staat de nieuwe versie hier met een nieuwe datum. Bij belangrijke wijzigingen verwittigen wij u in de app.`],
    ],
  },
  fr: {
    t: 'Politique de confidentialité',
    intro: `Cette politique s'applique à l'app AYB (iPad, iPhone et Android) et au site getayb.io. Dernière mise à jour : ${UPDATED.fr}.`,
    s: [
      ['Qui sommes-nous', `AYB agency, numéro d'entreprise BE 1035.979.301, Belgique, est responsable du traitement de vos données. Questions : <a href="mailto:${CONTACT}">${CONTACT}</a>.`],
      ['Quelles données', `<ul>
<li><b>Votre compte :</b> nom, adresse e-mail, téléphone, données de l'entreprise (nom, adresse, numéro de TVA, métier) et votre mot de passe, que nous conservons uniquement sous forme chiffrée (hachée).</li>
<li><b>Ce que vous saisissez dans l'app :</b> clients, adresses de chantier, mesures, plans, devis, signatures, notes, planning et heures de vos équipes. Ainsi vous travaillez sur plusieurs appareils, votre équipe peut collaborer et votre client peut consulter et signer son devis via un lien personnel.</li>
<li><b>Données techniques :</b> un identifiant de compte, les sessions de connexion et les tentatives de connexion échouées (15 minutes maximum) contre les abus.</li>
<li><b>Demandes de démo sur le site :</b> nom, e-mail, téléphone, entreprise, métier et votre message.</li>
<li><b>Abonnement :</b> le paiement se fait uniquement sur le site, via notre prestataire de paiement (Mollie). Nous ne voyons pas les données complètes de votre carte.</li>
</ul>`],
      ['Ce que nous ne collectons pas', `Pas de localisation de votre appareil, pas de photos, pas de contacts de votre appareil, pas de données de santé, pas d'identifiant publicitaire. Aucun suivi (tracking) sur d'autres apps ou sites, aucune publicité. Nous ne vendons jamais vos données.`],
      ['Micro, voix et Bluetooth', `<ul>
<li><b>Voix :</b> si vous dictez des mesures, la reconnaissance vocale d'Apple ou de Google convertit votre voix en texte. AYB ne conserve aucun son, uniquement le texte de votre mesure ou note.</li>
<li><b>Bluetooth :</b> uniquement pour connecter votre laser ou appareil de mesure et recevoir la distance mesurée.</li>
</ul>`],
      ['Pourquoi', `Nous utilisons vos données uniquement pour faire fonctionner l'app (exécution du contrat), pour sécuriser votre compte (intérêt légitime) et pour respecter nos obligations légales, comme la conservation de nos propres factures.`],
      ['Données de vos clients', `Vous, le professionnel, êtes responsable des données de vos clients. AYB les traite uniquement sur vos instructions et pour faire fonctionner l'app (en tant que sous-traitant). AYB n'envoie lui-même ni e-mails ni SMS à vos clients : les factures partent de votre propre logiciel de facturation, les autres messages de votre propre app e-mail ou SMS.`],
      ['Avec qui nous partageons', `<ul>
<li><b>Cloudflare</b> (hébergement du serveur et de la base de données).</li>
<li><b>Resend</b> (uniquement l'e-mail avec votre code de confirmation lors d'un nouveau compte).</li>
<li><b>Mollie</b> (paiement de votre abonnement sur le site).</li>
<li><b>Votre logiciel de facturation</b> (Odoo, Billit, Teamleader ou Moneybird), uniquement si vous le connectez vous-même. Votre clé d'accès est conservée chiffrée.</li>
<li><b>Services cartographiques :</b> pour afficher la photo aérienne et le modèle 3D d'une adresse de chantier, l'app consulte cette adresse auprès de Digitaal Vlaanderen, PDOK (Pays-Bas) et, si disponible, Google Maps. La météo du planning vient d'Open-Meteo.</li>
</ul>Certains de ces services peuvent traiter des données hors de l'Union européenne, alors avec les clauses contractuelles types de la Commission européenne.`],
      ['Durée de conservation', `Nous conservons vos données tant que vous avez un compte. Si vous supprimez votre compte, nous effaçons tout immédiatement de notre base active, et des sauvegardes dans les 30 jours. Les factures de votre abonnement sont conservées le temps exigé par la loi (7 ans). Les demandes de démo sont effacées après 12 mois si aucun compte n'a été créé.`],
      ['Sécurité', `Tout le trafic est chiffré (HTTPS). Les mots de passe et codes PIN sont conservés uniquement sous forme de hachage. Après trop de tentatives erronées, la connexion est temporairement bloquée.`],
      ['Vos droits', `Vous pouvez consulter, corriger, effacer ou emporter vos données, et vous opposer à un traitement. Écrivez à <a href="mailto:${CONTACT}">${CONTACT}</a> ; nous répondons dans les 30 jours. Vous pouvez aussi supprimer votre compte vous-même, dans l'app ou sur <a href="/account-verwijderen?lang=fr">cette page</a>. Vous pouvez introduire une plainte auprès de l'Autorité de protection des données (Belgique, autoriteprotectiondonnees.be) ou de l'Autoriteit Persoonsgegevens (Pays-Bas).`],
      ['Enfants', `AYB est une app professionnelle et ne s'adresse pas aux personnes de moins de 16 ans.`],
      ['Modifications', `Si nous modifions cette politique, la nouvelle version figure ici avec une nouvelle date. En cas de changement important, nous vous prévenons dans l'app.`],
    ],
  },
  en: {
    t: 'Privacy policy',
    intro: `This policy applies to the AYB app (iPad, iPhone and Android) and the website getayb.io. Last updated: ${UPDATED.en}.`,
    s: [
      ['Who we are', `AYB agency, company number BE 1035.979.301, Belgium, is the controller of your data. Privacy questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.`],
      ['What we collect', `<ul>
<li><b>Your account:</b> name, email address, phone number, business details (company name, address, VAT number, trade) and your password, which we only store hashed.</li>
<li><b>What you enter in the app:</b> customers, site addresses, measurements, plans, quotes, signatures, notes, scheduling and your crews' hours. This lets you work on several devices, lets your crew collaborate and lets your customer view and sign their quote through a personal link.</li>
<li><b>Technical:</b> an account ID, sign-in sessions and failed sign-in attempts (kept for at most 15 minutes) to prevent abuse.</li>
<li><b>Demo requests on the website:</b> name, email, phone, company, trade and your message.</li>
<li><b>Subscription:</b> payment happens only on the website, through our payment provider (Mollie). We never see full card details.</li>
</ul>`],
      ['What we do not collect', `No device location, no photos, no contacts from your device, no health data, no advertising ID. We do not track you across other apps or websites and show no ads. We never sell your data.`],
      ['Microphone, speech and Bluetooth', `<ul>
<li><b>Speech:</b> when you dictate measurements, Apple's or Google's speech recognition turns your voice into text. AYB stores no audio, only the resulting text in your measurement or note.</li>
<li><b>Bluetooth:</b> only to connect your laser or measuring device and receive the measured distance.</li>
</ul>`],
      ['Why', `We use your data only to provide the app (performance of contract), to keep your account secure (legitimate interest) and to meet legal obligations such as keeping our own invoices.`],
      ['Your customers\' data', `You, the tradesperson, are the controller of your customers' data. AYB processes it only on your behalf to run the app (as a processor). AYB itself sends no email or SMS to your customers: invoices are sent from your own invoicing software, other messages from your own email or SMS app.`],
      ['Who we share data with', `<ul>
<li><b>Cloudflare</b> (hosting of our server and database).</li>
<li><b>Resend</b> (only the email with your confirmation code for a new account).</li>
<li><b>Mollie</b> (payment of your subscription on the website).</li>
<li><b>Your invoicing software</b> (Odoo, Billit, Teamleader or Moneybird), only if you connect it yourself. Your access key is stored encrypted.</li>
<li><b>Map services:</b> to show the aerial photo and 3D model of a site address, the app looks up that address with Digitaal Vlaanderen, PDOK (Netherlands) and, where available, Google Maps. Weather for scheduling comes from Open-Meteo.</li>
</ul>Some of these services may process data outside the European Union; where they do, the European Commission's standard contractual clauses apply.`],
      ['How long', `We keep your data as long as you have an account. When you delete your account, everything is removed from our live database immediately and from backups within 30 days. Subscription invoices are kept as long as the law requires (7 years). Demo requests are deleted after 12 months if no account was created.`],
      ['Security', `All traffic is encrypted (HTTPS). Passwords and PIN codes are stored only as hashes. After too many failed attempts, sign-in is temporarily blocked.`],
      ['Your rights', `You may access, correct, delete or export your data, and object to processing. Email <a href="mailto:${CONTACT}">${CONTACT}</a>; we reply within 30 days. You can also delete your account yourself, in the app or on <a href="/account-verwijderen?lang=en">this page</a>. You may lodge a complaint with the Belgian Data Protection Authority (dataprotectionauthority.be) or the Dutch Autoriteit Persoonsgegevens.`],
      ['Children', `AYB is a business app for tradespeople and is not intended for anyone under 16.`],
      ['Changes', `If we change this policy, the new version appears here with a new date. For important changes we notify you in the app.`],
    ],
  },
};

export function privacyPage(lang: Lang) {
  const d = PRIVACY[lang];
  return shell(lang, '/privacy', d.t, `<h1>${d.t}</h1><p><small>${d.intro}</small></p>${d.s.map(([h, b]) => `<h2>${h}</h2>${b.startsWith('<ul>') ? b : `<p>${b}</p>`}`).join('\n')}`);
}

/* ---------------- support ---------------- */
const SUPPORT: Record<Lang, { t: string; intro: string; q: [string, string][] }> = {
  nl: {
    t: 'Support',
    intro: `Vragen of een probleem met AYB? Mail naar <a href="mailto:${CONTACT}">${CONTACT}</a> met uw naam, bedrijf en wat er gebeurt. Wij antwoorden op werkdagen binnen 1 werkdag.`,
    q: [
      ['Ik ben mijn wachtwoord vergeten', `Mail ons vanaf het e-mailadres van uw account. Wij maken een tijdelijk wachtwoord dat u daarna zelf wijzigt bij Account.`],
      ['Mijn laser verbindt niet', `Zet Bluetooth aan en geef AYB toestemming voor Bluetooth. Kies bij Meten uw toestel. Staat uw merk er niet bij, gebruik dan de leermodus, de toetsenbordmodus of typ de maat in. Mail ons merk en model, dan voegen wij het toe.`],
      ['Hoe meldt mijn ploeg zich aan?', `Elke ploeg meldt zich aan met de bedrijfscode en een eigen pincode. Die maakt u aan bij Instellingen.`],
      ['Hoe koppel ik mijn facturatieprogramma?', `Bij Instellingen kiest u Odoo, Billit, Teamleader of Moneybird. Facturen vertrekken daarna uit uw eigen programma.`],
      ['Abonnement wijzigen of opzeggen', `Abonnementen beheert u op getayb.io, niet in de app. Opzeggen kan op elk moment, met ingang van de volgende periode.`],
      ['Account verwijderen', `In de app bij Account, of op <a href="/account-verwijderen?lang=nl">deze pagina</a>.`],
    ],
  },
  fr: {
    t: 'Support',
    intro: `Une question ou un problème avec AYB ? Écrivez à <a href="mailto:${CONTACT}">${CONTACT}</a> avec votre nom, votre entreprise et ce qui se passe. Nous répondons les jours ouvrables dans un délai d'un jour ouvrable.`,
    q: [
      ['J\'ai oublié mon mot de passe', `Écrivez-nous depuis l'adresse e-mail de votre compte. Nous créons un mot de passe temporaire que vous modifiez ensuite vous-même dans Compte.`],
      ['Mon laser ne se connecte pas', `Activez le Bluetooth et autorisez AYB à l'utiliser. Choisissez votre appareil dans Mesurer. Votre marque n'est pas listée ? Utilisez le mode apprentissage, le mode clavier ou saisissez la mesure. Envoyez-nous la marque et le modèle, nous l'ajouterons.`],
      ['Comment mon équipe se connecte-t-elle ?', `Chaque équipe se connecte avec le code entreprise et son propre code PIN, que vous créez dans Paramètres.`],
      ['Comment connecter mon logiciel de facturation ?', `Dans Paramètres, choisissez Odoo, Billit, Teamleader ou Moneybird. Les factures partent ensuite de votre propre logiciel.`],
      ['Modifier ou résilier l\'abonnement', `Les abonnements se gèrent sur getayb.io, pas dans l'app. Résiliation possible à tout moment, à partir de la période suivante.`],
      ['Supprimer le compte', `Dans l'app, sous Compte, ou sur <a href="/account-verwijderen?lang=fr">cette page</a>.`],
    ],
  },
  en: {
    t: 'Support',
    intro: `Questions or a problem with AYB? Email <a href="mailto:${CONTACT}">${CONTACT}</a> with your name, company and what is happening. We reply on working days within 1 working day.`,
    q: [
      ['I forgot my password', `Email us from your account's email address. We create a temporary password that you then change yourself under Account.`],
      ['My laser does not connect', `Turn on Bluetooth and allow AYB to use it. Choose your device under Measure. Brand not listed? Use learning mode, keyboard mode or type the measurement. Send us the brand and model and we will add it.`],
      ['How does my crew sign in?', `Each crew signs in with the company code and its own PIN, which you create under Settings.`],
      ['How do I connect my invoicing software?', `Under Settings, choose Odoo, Billit, Teamleader or Moneybird. Invoices are then sent from your own software.`],
      ['Change or cancel my subscription', `Subscriptions are managed on getayb.io, not in the app. You can cancel at any time, effective from the next period.`],
      ['Delete my account', `In the app under Account, or on <a href="/account-verwijderen?lang=en">this page</a>.`],
    ],
  },
};

export function supportPage(lang: Lang) {
  const d = SUPPORT[lang];
  return shell(lang, '/support', d.t, `<h1>${d.t}</h1><p>${d.intro}</p>${d.q.map(([h, b]) => `<h2>${h}</h2><p>${b}</p>`).join('\n')}`);
}

/* ---------------- account verwijderen ---------------- */
const DEL: Record<Lang, Record<string, string>> = {
  nl: {
    t: 'Account verwijderen',
    intro: 'Hier verwijdert u uw AYB-account en al uw gegevens. Dat kan ook in de app, bij Account.',
    what: 'Wat wordt gewist',
    list: '<ul><li>uw account, aanmeldgegevens en alle aangemelde toestellen;</li><li>al uw klanten, metingen, plannen, offertes, handtekeningen, notities en planning;</li><li>de logins van uw ploegen en de links van uw klanten (die werken meteen niet meer);</li><li>de koppeling met uw facturatieprogramma (facturen in dat programma zelf blijven daar staan).</li></ul>',
    when: 'Termijn',
    whenT: 'Meteen uit onze actieve database, binnen 30 dagen ook uit de back-ups. Alleen de facturen van uw AYB-abonnement bewaren wij zolang de wet dat vraagt (7 jaar). Een lopend abonnement zegt u op getayb.io op.',
    form: 'Bevestig met uw aanmeldgegevens',
    email: 'E-mailadres', pass: 'Wachtwoord', btn: 'Mijn account definitief verwijderen',
    confirm: 'Dit kan niet ongedaan worden. Klik nog eens om te bevestigen.',
    done: 'Uw account en al uw gegevens zijn verwijderd. U mag de app nu van uw toestel wissen.',
    alt: `Lukt het niet, of kunt u niet meer aanmelden? Mail vanaf het e-mailadres van uw account naar <a href="mailto:${CONTACT}?subject=Account%20verwijderen">${CONTACT}</a> met als onderwerp "Account verwijderen". Wij wissen alles binnen 30 dagen en bevestigen per mail.`,
  },
  fr: {
    t: 'Supprimer le compte',
    intro: 'Ici, vous supprimez votre compte AYB et toutes vos données. C\'est aussi possible dans l\'app, sous Compte.',
    what: 'Ce qui est effacé',
    list: '<ul><li>votre compte, vos identifiants et tous les appareils connectés ;</li><li>tous vos clients, mesures, plans, devis, signatures, notes et planning ;</li><li>les accès de vos équipes et les liens de vos clients (ils cessent de fonctionner immédiatement) ;</li><li>la connexion à votre logiciel de facturation (les factures dans ce logiciel y restent).</li></ul>',
    when: 'Délai',
    whenT: 'Immédiatement de notre base active, et des sauvegardes dans les 30 jours. Seules les factures de votre abonnement AYB sont conservées le temps exigé par la loi (7 ans). Un abonnement en cours se résilie sur getayb.io.',
    form: 'Confirmez avec vos identifiants',
    email: 'Adresse e-mail', pass: 'Mot de passe', btn: 'Supprimer définitivement mon compte',
    confirm: 'Cette action est irréversible. Cliquez encore une fois pour confirmer.',
    done: 'Votre compte et toutes vos données ont été supprimés. Vous pouvez maintenant désinstaller l\'app.',
    alt: `Ça ne marche pas, ou vous ne pouvez plus vous connecter ? Écrivez depuis l'adresse de votre compte à <a href="mailto:${CONTACT}?subject=Supprimer%20le%20compte">${CONTACT}</a> avec l'objet « Supprimer le compte ». Nous effaçons tout dans les 30 jours et confirmons par e-mail.`,
  },
  en: {
    t: 'Delete account',
    intro: 'Here you delete your AYB account and all your data. You can also do this in the app, under Account.',
    what: 'What is deleted',
    list: '<ul><li>your account, sign-in details and all signed-in devices;</li><li>all your customers, measurements, plans, quotes, signatures, notes and scheduling;</li><li>your crews\' logins and your customers\' links (they stop working immediately);</li><li>the connection to your invoicing software (invoices inside that software stay there).</li></ul>',
    when: 'Timing',
    whenT: 'Immediately from our live database, and from backups within 30 days. Only invoices for your AYB subscription are kept as long as the law requires (7 years). Cancel an active subscription on getayb.io.',
    form: 'Confirm with your sign-in details',
    email: 'Email address', pass: 'Password', btn: 'Permanently delete my account',
    confirm: 'This cannot be undone. Click once more to confirm.',
    done: 'Your account and all your data have been deleted. You can now remove the app from your device.',
    alt: `Not working, or can no longer sign in? Email <a href="mailto:${CONTACT}?subject=Delete%20account">${CONTACT}</a> from your account's email address with the subject "Delete account". We delete everything within 30 days and confirm by email.`,
  },
};

export function deletePage(lang: Lang) {
  const d = DEL[lang];
  const js = JSON.stringify({ confirm: d.confirm, done: d.done, btn: d.btn });
  return shell(lang, '/account-verwijderen', d.t, `<h1>${d.t}</h1><p>${d.intro}</p>
<h2>${d.what}</h2>${d.list}<h2>${d.when}</h2><p>${d.whenT}</p>
<div class="card"><h2 style="margin-top:0">${d.form}</h2>
<form id="f" autocomplete="on"><label for="e">${d.email}</label><input id="e" type="email" autocomplete="username" required>
<label for="p">${d.pass}</label><input id="p" type="password" autocomplete="current-password" required minlength="1">
<button id="b" class="danger" type="submit">${d.btn}</button></form><div id="m" class="msg" hidden></div></div>
<p style="margin-top:24px"><small>${d.alt}</small></p>
<script>
(function(){var T=${js},f=document.getElementById('f'),b=document.getElementById('b'),m=document.getElementById('m'),armed=false;
function show(t,ok){m.hidden=false;m.className='msg '+(ok?'ok':'err');m.textContent=t;}
f.addEventListener('submit',async function(ev){ev.preventDefault();
 if(!armed){armed=true;b.textContent=T.confirm;return;}
 b.disabled=true;m.hidden=true;var email=document.getElementById('e').value,pw=document.getElementById('p').value;
 try{var r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:email,password:pw})});
  var j=await r.json();if(!r.ok)throw new Error(j.error||r.status);
  var d=await fetch('/api/account',{method:'DELETE',headers:{'content-type':'application/json',authorization:'Bearer '+j.token},body:JSON.stringify({password:pw})});
  var k=await d.json();if(!d.ok)throw new Error(k.error||d.status);
  f.hidden=true;show(T.done,true);
 }catch(e){show(String(e.message||e),false);b.disabled=false;armed=false;b.textContent=T.btn;}
});})();
</script>`);
}
