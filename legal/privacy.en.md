# Privacy Policy for the Tuckly app

Last updated: 26 December 2026

This policy applies to the app "Tuckly: Smart Wardrobe" (Android, iOS, web version), the browser extension "Tuckly – Send to try-on",
the public poll pages of Tuckly and the website tuckly.de.

## 1. Controller

Andreas Eßer, ModernMasterpieces (Tuckly is a brand of ModernMasterpieces), Am Schachenwald 32, 83527 Haag i. OB, Germany. Email: support@tuckly.de

No data protection officer has been appointed because the legal requirements (§ 38 BDSG) are not met.

## 2. Summary

- Tuckly needs **no account with name, email or password.** On first launch the app creates an anonymous account (random ID).
- **Your wardrobe lives primarily on your device.** Photos, items, outfits, diary and style profile are stored locally.
- For AI features, **photos of your clothes and – if you use the Studio with your own model – a photo of you** are sent to the AI
  services **Anthropic (Claude)** and **Google (Gemini)**. This only happens after you have explicitly consented in the app.
  According to their terms, these providers do **not use the data to train** their models.
- We do not sell data, show ads or use advertising tracking.
- You can delete your account and all data on our servers at any time in the app (Profile → Account → Delete account).

## 3. What we process, why, and on what legal basis

### 3.1 Anonymous account and device identifier

On first launch the app creates an account with a random ID (e.g. `u_…`) and a secret access key stored in your device's secure
storage. On our server we store: account ID, hash of the access key, creation date, subscription tier and term, trial status, usage
counters (e.g. number of recognised items, try-ons), the cost of AI calls, when the app last contacted us (to within 6 hours) and the
number of your sorted-out, not yet sold items (only the number, nothing about the items). We use the last two only in aggregate to decide
when features such as the marketplace are worthwhile.

To ensure the free quotas can only be used once per device, the app sends a device identifier (Android: Android ID; iOS: a random
identifier stored only on this device). We store **only an irreversible hash** of it. This hash remains on a list "device
is already known" (without any link to account data) even after account deletion, so free quotas and the referral bonus cannot be reused by
deleting and re-creating accounts.

- Purpose: providing the app, quota accounting, abuse prevention.
- Legal basis: Art. 6(1)(b) GDPR; for binding free quotas to a device Art. 6(1)(f) GDPR (legitimate interest in protecting the free quotas). Access to the
  device identifier under § 25(2) no. 2 TDDDG (strictly necessary).

**Recovery code:** on request the app creates a code to move your account to a new device. We store only a hash of it.

### 3.2 Your wardrobe data on the device

Photos of your clothes, cut-out images, item details (category, colour, brand, size, price, condition), outfits, wear diary, ratings,
style profile, trips, settings and reminder times are stored **locally on your device** (in the web version: in your browser's
storage). We have no access to them unless you use cloud backup (3.6). **Background removal** runs on your device.

### 3.3 AI features (Anthropic Claude, Google Gemini)

| Feature | What is sent | Service |
|---|---|---|
| Recognise item (category, colour, brand, condition …), label photo | photo of the item or label, brands in your wardrobe as a hint | Anthropic |
| New-price lookup | brand, item type, women/men (no photo) | Anthropic (with web search) |
| Shop-style photo, extracting an item from a group photo | photo of the item | Google |
| Studio model / personal model | **a photo of you** (full body), optionally a second **photo from behind** for the back view (sent once, not stored), the generated model images | Google |
| Dressing the model, try-on | model image (default or your personal one), item images | Google |
| Checking the dressed item (default model only) | item image, default model wearing the item (no photo of you) | Anthropic |
| Shop try-on / purchase advice | screenshot or product image from a shop, short summary of your wardrobe (categories, colours, styles – no photos) | Anthropic, Google |
| Style chat | your messages, summary of your wardrobe and style profile | Anthropic |
| Order email import (3.8) | text of the forwarded order email | Anthropic |
| Trip from a booking screenshot (3.8, only on request) | screenshot of your booking | Anthropic |
| Describing your own occasion (only on request) | the text you enter for it (no calendar events, no photos) | Anthropic |

**Photos of you:** a full-body photo is very personal. It may allow inferences about appearance, body shape or – e.g. through clothing
or aids – religion or health. We use it **only** to create your personal try-on model and dress it. There is **no biometric
identification**. If you prefer not to upload a photo, use the built-in default model.

- Legal basis: your **consent** under Art. 6(1)(a) GDPR. The app asks for two separate consents:
  1. **Photos of your clothes to the AI services** (recognition, shop photos, dressing) – on first launch. As AI is the core of the
     app, Tuckly cannot be used without this consent.
  2. **Your own photo for the personal Studio model** – separately, only when you upload a photo. Insofar as the photo reveals special
     categories of data, this is also explicit consent under Art. 9(2)(a) GDPR.
- Withdrawal: you can withdraw both at any time (Profile → Privacy). If you withdraw consent for your own photo, we delete your personal
  model on the device; with cloud backup enabled, the images are also removed from the server with the next backup. The app returns
  to the default model. If you withdraw AI consent, the app asks again the next time you open it; without consent it cannot be used.
  Your wardrobe stays on your device.
- Providers:
  - **Anthropic PBC** (USA) / Anthropic Ireland Ltd.: commercial API data is not used for training and is deleted within 30 days;
    if flagged for policy violations it may be kept for up to 2 years.
  - **Google LLC / Google Ireland Ltd.** (Gemini API, paid tier): not used for training; kept for 55 days for abuse monitoring.
  - Both providers' data processing terms (Art. 28 GDPR) apply.
- Our server does **not** store images when forwarding them to the AI services; it only counts cost and quota. (Images are stored only
  in features that say so: cloud backup, shop inbox, polls, marketplace, partner link, outfit questions to friends.)
- AI-generated images (shop photos, personal model, try-ons) are labelled "AI-generated" in the app; tapping the label lets you report
  an inappropriate result by email to support@tuckly.de.

### 3.4 Our server (Cloudflare)

Our backend runs on **Cloudflare, Inc.** (Workers, D1 database, R2 storage). Cloudflare necessarily processes your IP address and
connection data. We store IP addresses **only as hashes**, for abuse prevention (e.g. limits on new accounts or requests per network and
day). Anomalies (limit reached, rejected requests) are logged with account ID and IP hash and deleted after 90 days.
Legal basis: Art. 6(1)(b) and (f) GDPR. Cloudflare's data processing terms apply; data is stored in Cloudflare's global network, including outside the EU (see section 4).

### 3.5 Subscriptions and purchases (Apple, Google, RevenueCat)

You buy subscriptions via the App Store or Google Play; Apple/Google process the payment and we receive **no payment details**. We use
**RevenueCat, Inc.** (USA) to manage subscriptions; it receives your anonymous account ID and store receipts and tells us tier, term,
price and refunds. Legal basis: Art. 6(1)(b) and (c) GDPR. Billing records are kept for statutory periods (up to 10 years).
This also applies to one-off purchases (try-on pack, model change, gift subscription). For a gift code we store the code, the account that
bought it and the account that redeems it, with the time. If you delete your account we remove the link to it; a gifted code that has not
been redeemed yet stays redeemable for the recipient.

### 3.6 Cloud backup (optional)

If you enable cloud backup, we store your wardrobe content (items, outfits, diary, style profile, trips), item images (without original
photos) and – if present – your **personal Studio model** in Cloudflare R2, so you can move to a new device with your recovery code.
Turning it off or "Delete backup" removes it from the server. Legal basis: Art. 6(1)(b) GDPR.

### 3.7 Browser extension and shop inbox

With the Chrome extension you can right-click a product image in an online shop and send it to the app: the image, the page URL and
product details shown on the page (name, brand, price, sizes, materials). The extension reads pages **only when you trigger it** and
stores no browsing history. The item waits in your inbox on our server until the app fetches it or you delete it. Unsaved shop try-ons
are deleted automatically after 30 days. Legal basis: Art. 6(1)(b) GDPR.

### 3.8 Forwarding order emails (only once enabled)

You can forward order confirmations to your personal Tuckly address. The email is received via **Cloudflare Email Routing**, evaluated
once (structured shop data or Anthropic Claude, to find items, images and product links) and **not stored**. We keep only a short log
(time, shop, number of items; at most the last 20 entries) and the found product images/details in your inbox until you accept or delete
them. Only forward emails you received yourself. Legal basis: Art. 6(1)(b) GDPR.

**Travel bookings:** if you forward a booking confirmation (hotel, holiday flat, flight), we read only the **place(s) and travel dates**
from the email's structured data, without AI. This trip draft stays on our server until the app picks it up or you discard it, at most
30 days. Name, booking number and price are not taken over. If you share a booking from another app (e.g. Booking.com, Airbnb) with Tuckly
or paste a link or text, **your device** loads the page itself and reads the place and dates; our server is not involved. Only if you
explicitly tap "Choose a booking screenshot" is that image sent to Anthropic to read the place and dates; it is not stored. As with any
trip, the place is sent to Open-Meteo to get the weather.

### 3.9 "Which outfit?" polls and invitations (only once enabled)

When you start a poll, we upload the **cut-out images of the selected items** (no photos of you) and your question and create a public
page with a random URL. Anyone with the link can view and vote. After 7 days we delete images and individual votes; the result stays
visible to you for 30 more days. Voters: the page sets one strictly necessary cookie (random ID) so each person votes once and stores a
hash of the IP address against mass voting; no scripts, third-party content or tracking. Legal basis: Art. 6(1)(f) GDPR, § 25(2) no. 2
TDDDG. Referral codes: we store who invited whom (account IDs) and hashed device IDs so a bonus is granted once per device.
For the inviter's free month we note when the invited person first paid for a subscription (date only, no amount) and extend a running
subscription by one month at the store via RevenueCat. Anyone who joins a household for free gets one month of Plus once per device; for
this we store a hashed device ID.

### 3.10 Marketplace (only once enabled)

For buying and selling we process listings (images, description, price, attributes), orders, buyer–seller messages, complaints with
photos, ratings, warnings and bans (with reasons). Payments and payouts run through **Stripe Payments Europe, Ltd.** (Stripe Connect),
which collects sellers' name, address, bank details and ID documents under its own responsibility. The buyer's shipping address is
shared with the seller for shipping. You enter the shipping address yourself when buying; it is used only for that shipment. Legal basis: Art. 6(1)(b), (c) (DSA, tax law incl. DAC7) and (f) GDPR
(fraud prevention, preventing banned persons from re-registering via device hash and payment account).

### 3.11 Weather and location

For weather-based suggestions the app requests forecasts from **Open-Meteo** (Switzerland), sending the place you chose (or its
coordinates) and, technically, your IP address. The app does **not use GPS**. Legal basis: Art. 6(1)(b) GDPR.

### 3.12 Calendar (optional)

If you allow it, the app reads events from your device calendar to suggest occasions. Events are processed **only on your device**.

### 3.13 Reminders

Reminders and tips (e.g. before a trip or a change in the weather, about favourite pieces you have not worn in a while, or about your
children's sizes and winter clothes) are **local notifications** on your device, planned from the data on the device; calendar events
never leave it. We use no push service for this;
a push service is only used for friends and groups (3.22) if you allow it there.

#### News by email (optional)

In your profile you can optionally enter an email address to receive news and offers from Tuckly now and then, for example a
come-back offer about a month after your subscription ended, or a reminder if you have not opened the app for about a month (at most
every two months, at most three such emails in total). For this we store with your account at Cloudflare: the address, the language,
time and wording ID of your consent, time and IP address of the confirmation (proof), the day you last used the app, and time and type
of the last email sent. To select emails we also use your subscription tier and the end of your last subscription. We only write to you
after you confirm via the link in our email (double opt-in); if you do not confirm, we delete the address after 7 days. Legal basis is
your consent (Art. 6(1)(a) GDPR, § 7(2) German Unfair Competition Act). You can withdraw it at any time via the unsubscribe link in every
email, in your profile or by emailing support@tuckly.de; we then delete the address immediately. Emails are sent via Brevo (Sendinblue
SAS, 106 boulevard Haussmann, 75008 Paris, France) as our processor (Art. 28 GDPR); Brevo processes the data in the EU.

### 3.14 Crash reports (Sentry)

To fix bugs, the app sends crash and error reports to **Sentry** (Functional Software, Inc., USA; data stored in the **EU region,
Frankfurt**): error message, stack trace, app version, OS, device model, time and your anonymous account ID. **No photos, wardrobe
content, text you enter or IP addresses are stored**; no screenshots, no performance tracing, no console output, URLs without
query strings. Reports are deleted after at most 90 days. You can switch crash reports off at any
time (consent dialog or Profile → Privacy). Legal basis: Art. 6(1)(f) GDPR. Sentry's data processing terms apply.

### 3.15 App updates

The app downloads updates via **Expo Application Services** (650 Industries, Inc., USA), which necessarily receives IP address, app
version and platform. Legal basis: Art. 6(1)(f) GDPR.

### 3.16 Support

If you email us, we process your email address and message to handle your request and delete them once resolved unless retention is
required. Emails to @tuckly.de are received by Cloudflare Email Routing and forwarded to our mailbox at Zoho Mail (Zoho
Corporation B.V., Utrecht, Netherlands).

**Reporting a problem in the app:** If you use "Report a problem or share an idea", we store your text, the screenshots you attach and technical
details (app version, device model, operating system, language, plan, number of items and the names of the screens you opened last) together with
your account ID on our server at Cloudflare. To work on it, we keep a copy with a shortened account ID in a non-public workspace at GitHub (GitHub, Inc.,
USA). You attach screenshots yourself; please check what they show. Legal basis: Art. 6(1)(b) and (f) GDPR (fixing problems, improving the app). We
delete reports after 180 days or together with your account.

### 3.17 Website tuckly.de

The website is delivered via Cloudflare (Cloudflare Workers). When you visit it, Cloudflare processes technically necessary connection
data (IP address, time, page requested, browser identifier) to deliver the page and protect it against attacks (Art. 6(1)(f) GDPR).
Cloudflare keeps it only briefly under its own rules. Fonts and images are loaded from our own server.

#### Cookie-free visitor counting

To know how many people visit the website and where they come from, we count each page view in our database at Cloudflare (D1): time,
page, source (the domain of the referring page, e.g. google.de, campaign parameters in the link such as `utm_source`, and the app if you open
the page inside Instagram or TikTok), country, region and city (derived by Cloudflare from the IP address), device type, operating system,
browser and preferred language. We do not store the IP address itself. To count visitors per day we compute a shortened hash of IP address,
browser identifier and a random key that we delete after one day; it cannot be traced back to you and does not allow recognising you across
days. If you join the waitlist, we store this daily hash with your entry to see which source brings sign-ups. We set no cookies for this and
read nothing from your device. Legal basis is our legitimate interest in improving our website and advertising (Art. 6(1)(f) GDPR). Entries
are deleted after 14 months.

#### Google Analytics (only with consent)

If you choose "Alle akzeptieren" (accept all) in the notice on the website, we use Google Analytics 4 by Google Ireland Limited (Gordon House,
Barrow Street, Dublin 4, Ireland). Google sets cookies (e.g. `_ga`, up to 2 years) and processes your IP address (truncated in the EU, not
stored), device and browser data, approximate location, pages viewed, time on page, source and events such as joining the waitlist. With
**Google Signals**, Google links this data with information from Google accounts of people who are signed in and have allowed personalised
ads; we only receive aggregated, estimated figures on age groups, gender and interests of our visitors, never about individuals. Purpose:
understanding who is interested in Tuckly, improving the website and targeting our advertising. Legal basis is your consent (Art. 6(1)(a) GDPR,
§ 25(1) TDDDG). Without consent the website loads nothing from Google. Google may transfer data to the USA; Google LLC is certified under
the EU-US Data Privacy Framework (Art. 45 GDPR). We have concluded Google's data processing terms. Analytics data is deleted after 14 months.
You can withdraw your consent at any time via "Cookie-Einstellungen" at the bottom of every page; the Google cookies are then deleted. You can
view and delete your activity stored by Google at https://myactivity.google.com and turn off personalised ads at https://adssettings.google.com.
We store your choice itself in your browser's storage (not a cookie) for 12 months.

#### Waitlist

If you join the waitlist, we store your email address, the time, the wording of your consent, the section of the page where you signed up
and a shortened, daily rotating hash of your IP address (abuse protection: at most 5 sign-ups per hour) in our database at Cloudflare (D1).
Purpose: to tell you when Tuckly is available in the stores; there is no newsletter. Legal basis is your consent (Art. 6(1)(a) GDPR), which
you can withdraw at any time by emailing support@tuckly.de or via the unsubscribe link in our email. We send these emails via Brevo (Sendinblue SAS,
106 boulevard Haussmann, 75008 Paris, France) as our processor (Art. 28 GDPR); Brevo processes the data in the EU. After you sign up,
Brevo sends you a confirmation email (double opt-in). Only when you click the link does your address join our list at Brevo; Brevo
stores the time and IP address of the confirmation as proof. If you do not confirm, we will not email you again. We delete your address when you
unsubscribe, at the latest 6 months after the launch message.

### 3.18 Linking with a partner (optional)

You can link your wardrobe with **one** other person ("Partner & family"). One of you creates an invite code (valid 7 days, single use;
we store only a hash), the other enters it. We process: the **name** you choose for the link and your sharing settings; your **shared
wardrobe** while "Share my wardrobe" is on: the cut-out images of your items and the details an outfit needs (type, colours, pattern,
fit, season, occasions, wear count). **Not** shared: diary, prices, brands, notes, original photos and sorted-out items. Your personal
studio model (an AI image of you) is shared only if you turn on the separate switch "Share my model", together with the item layers
fitted to it; and **outfit suggestions** between the two of you (item identifiers, optionally a short message).
The only recipient is the person you linked with. The data is stored on our server at Cloudflare. When you turn sharing off, we delete
your shared wardrobe from the server immediately; when one of you unlinks or deletes their account, we also delete all suggestions.
Images already loaded by the other person's app are removed from its cache at the next sync. Suggestions are deleted after 30 days at
the latest. Legal basis: Art. 6(1)(b) GDPR (a feature you turn on yourself).

### 3.19 Family plan and child profiles (optional)

With the "Family" subscription the plan applies to **both adults** of a linked household (3.18); we store the number of booked child
profiles with the paying account and bill both adults' AI costs together. Parents can create **profiles** for their children (with
"Family" or "Premium"). A child profile is not an account: children do not sign in, and there is **no photo, no body image and no AI
processing**. We store only the child's **name** (first name or nickname, freely chosen), **date of birth** and **current clothing
size**, and the **list of garments** as an inventory (type, size, warmth class, quantity, TOG rating for sleeping bags, optional note).
From date of birth and size the app calculates on the device which size is typical, what has been outgrown, what is missing from the
basics and what to pack for a trip. These are guidance values, not medical advice. In the first year of life the app can suggest from this
list what the child wears for sleep or outdoors (fixed rules, no AI); the temperature you enter for this and the switch "Premature,
feverish or ill?" stay on your device and are not stored. The data is stored on our server at Cloudflare so
that both parents see the same list; the only recipient is the person you are linked with. You enter the data as a person with
parental responsibility. You can remove a profile at any time; we then delete it together with its list. If you unlink, each of you
keeps a copy of the list; deleting your account deletes your copy. If the subscription ends, the list stays readable until you remove
it or delete your account. Legal basis: Art. 6(1)(b) GDPR (a feature you use yourself).

### 3.20 Usage statistics (anonymous, our own server)

To see which features help and where Tuckly falls short, our own server (Cloudflare, see 3.4) counts which steps are reached in the
app, e.g. "first item added", "Studio opened", "subscription page opened", "purchase started/completed", "reminder delivered/opened"
(with the reminder type), plus the days the app was used and subscription events from RevenueCat (trial, payment, cancellation,
expiry). For each step we store the first time it was reached, with timestamp, and the days on which it occurred, each with your
anonymous account ID, plus daily totals without any account link. We also analyse, in aggregated form, the counters and cost log we
already keep for your plan's quotas and for abuse protection (see 3.4), e.g. how many images and items accrue per user on average, how
many accounts are close to their limits and how long it takes to reach a step. No additional data is collected for this; the analysis
is used to adjust features and prices. **No photos, wardrobe content, text you enter, location or advertising ID; nothing is shared with third
parties and no third-party analytics or advertising services are used.** You can switch usage statistics off at any time (consent
dialog or Profile → Privacy → "Analyse usage anonymously"); the app then stops sending steps. Active days are deleted after 400 days,
everything linked to your account at the latest when the account is deleted. Legal basis: Art. 6(1)(f) GDPR (legitimate interest in a
useful, economically viable app) and Section 25(2) no. 2 TDDDG for sending from the app.

### 3.21 Offers from partner shops (only once enabled)

Under "What you're missing" the app may show matching products from shops that pay us a commission on purchases. Every offer is labelled
"Ad". Your device works out which items you are missing. Our server only receives the identifiers of the missing basics (e.g. "trench coat"),
your country from the device settings and women/men; we do not store this request. Product images are loaded through our own server, so the
shop learns nothing about you before you tap. When you tap an offer, we count the click as a daily total without any link to your account and
open the shop in your browser through a partner link. The link only says which basic the offer belonged to, nothing about you. From then on the
shop and its affiliate network process data under their own responsibility (e.g. IP address, cookies to attribute the purchase); their privacy
notices apply. The network only tells us that a commission was earned and how much, not who bought. "Try on for real" uses the shop try-on with
the product image. Legal basis: Art. 6(1)(f) GDPR (legitimate interest in funding the app).

### 3.22 Friends, groups and outfit questions (only once enabled)

You can send outfits to friends, to groups or by link and get a short reply ("Ask friends"). We process: the **name** you choose for this and
when you accepted the sharing rules; **who you are connected with**, open requests, groups (name and members) and whom you blocked (we never
access your address book; connections are only made through an invite code, valid 7 days, single use, stored as a hash, or a request within a
shared group); each **outfit you send**: the cut-out images of the items, their type (e.g. "shoes") and your question. Diary, prices, brands and
the rest of your wardrobe are not shared. Your personal studio model (an AI image of you) is only sent if you choose "My model" when sending;
and **replies** (heart, "I'd change it" with a tip, choice between outfits, short message) and whether you have seen an outfit.
Who sees what: people asked directly see the outfit and their own reply. In a group all members see the outfits and replies of that group; you
only join after agreeing. Anyone who has a link can open it, even without the app. That page sets a strictly necessary cookie (random
identifier, so that each person replies once and can change the reply) and uses a hash of the IP address against mass clicks. It loads no
scripts and no third-party content.
**Notifications on your phone** (e.g. "Lena is asking you") are only sent if you allow them. We then store a push address of your device and
your language and hand notifications to Expo (650 Industries, USA), which delivers them via Apple or Google. They contain the person's name and the
question, no images.
**Reports:** when you report an outfit or reply we store an excerpt, the reason and the accounts involved in order to check it (for links a hash
instead of an account). The reported person does not learn who reported.
Outfits, images and replies are deleted after 7 days, immediately when withdrawn; reports after 90 days; push addresses when they become
invalid, at the latest 180 days after the last sync. Deleting your account deletes your name, connections, own groups, outfits and replies.
Legal bases: Art. 6(1)(b) GDPR (a feature you use yourself), (a) (notifications, can be withdrawn in the device settings at any time), (f)
(protection against abuse, handling reports), Section 25(2) TDDDG (cookie on the reply page).

## 4. Recipients and international transfers

Recipients are only the providers named above: Cloudflare, Anthropic, Google, RevenueCat, Sentry, Expo, Open-Meteo, Brevo, GitHub (problem reports only), Apple/Google as
stores and – marketplace only – Stripe and the other party. Some are located in or process data in the USA. Transfers are based on the
**EU–US Data Privacy Framework adequacy decision** (Art. 45 GDPR) where the provider is certified, otherwise on **Standard Contractual
Clauses** (Art. 46(2)(c) GDPR).

## 5. Retention

- Device data: until you delete it or uninstall the app.
- Server account: until you delete it.
- Cloud backup: until you delete it or your account.
- Polls: images and votes 7 days, result 30 more days.
- Partner link: shared wardrobe until you turn sharing off or the link ends; suggestions 30 days at most; invite code 7 days.
- Outfit questions to friends, groups or by link: images and replies 7 days; invitations 7 days; reports 90 days; name, connections and groups until you delete them or your account.
- Problem reports from the app: 180 days, at the latest until the account is deleted.
- Child profiles: until you remove the profile or delete your account.
- Waitlist: until you unsubscribe, at the latest 6 months after the launch message.
- News by email: until you withdraw consent or delete your account; unconfirmed addresses 7 days.
- Usage statistics: active days 400 days, account-linked steps until the account is deleted, daily totals without account link indefinitely.
- Website visitor counting and Google Analytics: 14 months.
- Abuse log: 90 days. Hashes of known devices: as long as free quotas are offered.
- AI providers: see 3.3. Billing data: statutory periods (up to 10 years).

## 6. Your rights

You have the right of access (Art. 15), rectification (16), erasure (17), restriction (18), data portability (20) and to object to
processing based on legitimate interests (21 GDPR). You can withdraw consent at any time with effect for the future (Art. 7(3)).
In the app you can delete your account, delete your cloud backup and withdraw AI consent (Profile → Privacy). As we don't know your
name, please include your account ID (Profile → Account) in email requests. You may lodge a complaint with a supervisory authority, e.g.
the Bavarian Data Protection Authority (BayLDA), Promenade 18, 91522 Ansbach, Germany.

### Right to object (Art. 21 GDPR)

**Where we process data on the basis of legitimate interests (Art. 6(1)(f) GDPR), e.g. abuse protection, binding free quotas to a device, usage statistics or crash
reports, you may object at any time on grounds relating to your particular situation. We will then stop, unless we can demonstrate
compelling legitimate grounds that override your interests or the processing serves legal claims. You can switch off crash reports and usage statistics in
the app; for everything else, email support@tuckly.de.**

## 7. No obligation, no automated decisions

You are not obliged to provide data; without consent to the AI transfers Tuckly cannot be used (see 3.3); stored wardrobe data stays
on your device.
Suggestions, price estimates and purchase advice are recommendations; there is no automated decision with legal or similarly
significant effect under Art. 22 GDPR.

## 8. Children

Tuckly is intended for people aged 16 and over.

## 9. Security

All connections are encrypted (TLS). Access keys are kept in the device's secure storage and only as hashes on the server.

## 10. Changes

We update this policy when the app or the law changes. The current version is always available in the app (Profile → Legal) and at
https://tuckly.de/datenschutz.
