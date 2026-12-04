# Phone OTP login in India

Research for issue #11 (map: #1). Checked 2026-12-04. Prices exclude 18% GST unless stated, and change often, so re-check them before you commit money.

## Question

Can the MVP use phone-number OTP login in India? What does TRAI DLT registration need and how long does it take? What does each provider charge per OTP (Twilio, MSG91, Supabase/Firebase phone auth)? Is WhatsApp OTP a workable alternative? Recommend phone OTP, WhatsApp OTP, or email-only for the MVP.

## TL;DR

- **Domestic SMS OTP needs DLT registration, and DLT needs a business entity.** In practice that means a PAN (company PAN, or personal PAN for a sole proprietor), proof of business (GST, incorporation, or Shop & Establishment certificate) and an authorisation letter on letterhead. There is a one-time fee of about Rs 5,900 + GST. Four students with no registered entity cannot realistically register.
- **The international route skips DLT but costs about 30-40x more.** Twilio's India page says international traffic needs "No DLT registration", but it costs $0.0832 per segment (roughly Rs 7) and the sender ID is replaced with a random short number.
- **WhatsApp OTP is cheap and needs no DLT.** An Indian authentication template costs about Rs 0.115 per delivered message. An unverified Meta business portfolio can still send to 250 unique users per day, and a free test number can message 5 recipients. It does need a Meta business portfolio, a phone number, and a send-SMS/WhatsApp hook.
- **Recommendation: email-only (email OTP or magic link through Supabase plus a custom SMTP provider) for the MVP.** WhatsApp OTP is the first upgrade once there is a registered entity or real users, and DLT-registered SMS OTP (via MSG91) comes at go-live. Details are in the recommendation section below.

## 1. TRAI DLT registration

TRAI's commercial-communication rules (TCCCPR 2018) require anyone sending A2P SMS to Indian numbers over domestic routes to register on an operator's Distributed Ledger Technology (DLT) portal (Jio TrueConnect, Airtel, Vi VILPower, BSNL, and others). You need three things: a **Principal Entity** (the business), a **Header** (the sender ID, e.g. `MEDSYN`), and pre-approved **content templates** (the OTP text with variables). Supabase's own phone-login docs give India's TRAI DLT rules as an example of country rules you must follow ([Supabase phone login](https://supabase.com/docs/guides/auth/phone-login)).

**Entity types**
- Enterprise / Principal Entity: the business sending to its own users. Telemarketer and Aggregator are the other two types ([Infobip DLT guide](https://www.infobip.com/docs/essentials/asia-registration/dlt-registration)).
- Jio lists these company types: Private Limited, LLP, Partnership, Sole Proprietor, Trust, Society ([Exotel DLT entity registration](https://developer.exotel.com/docs/sms-support/dlt-entity-registration)). None of the sources lists a plain individual or student as an entity type.

**Documents** (these vary slightly by operator)
- PAN card. It must be the organisation's PAN. "For sole proprietors, a personal PAN card may suffice" ([MSG91 required documents](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms/Required-Documents---DLT-Registration)).
- One proof of business: GST certificate, Certificate of Incorporation, Shop & Establishment licence, TAN, FSSAI, or import/export code ([Infobip](https://www.infobip.com/docs/essentials/asia-registration/dlt-registration)).
- A Letter of Authorisation on company letterhead (on the portal's template), plus ID proof of the authorised person ([MSG91](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms/Required-Documents---DLT-Registration); [Exotel](https://developer.exotel.com/docs/sms-support/dlt-entity-registration)).
- The name must match the incorporation certificate exactly. Exotel calls mismatches the most common reason for rejection.

**Can students or individuals register?** Not as individuals in practice. Third-party guides disagree on whether a sole proprietor's personal PAN plus voter ID is enough. No source, and no operator portal we could reach, confirms that an unregistered individual can be a Principal Entity. A college or incubator could register as the entity (Society/Trust), but that is an institutional decision, not ours.

**Cost and time**
- Entity fee: about Rs 5,900 + GST one-time on Jio, Airtel, and Vi, and free on the other portals once you are registered on one ([Exotel](https://developer.exotel.com/docs/sms-support/dlt-entity-registration); [Infobip](https://www.infobip.com/docs/essentials/asia-registration/dlt-registration)).
- Entity approval: 3-5 business days (Jio, Vi), 5-7 (Airtel), 5-10 (BSNL). Header and template registration add about 3-5 business days each ([Exotel](https://developer.exotel.com/docs/sms-support/dlt-entity-registration)).
- Realistic end to end: **about 1.5-3 weeks**, plus however long it takes to set up a legal entity if there is none (GST or proprietorship registration takes weeks on its own).

## 2. Per-SMS OTP cost and DLT handling by provider

| Provider | India price | DLT handling | Works with |
|---|---|---|---|
| **Twilio Programmable SMS** | $0.0832 per segment (≈ Rs 7), plus a $0.001 fee on failed messages ([Twilio India pricing](https://www.twilio.com/en-us/sms/pricing/in)) | **International route: no DLT needed.** The sender ID is replaced with a random 5-9 digit short number. Domestic route: your own DLT entity and header must be done first, and sender provisioning takes about 10 business days ([Twilio India guidelines](https://www.twilio.com/en-us/guidelines/in/sms)) | Supabase (built-in provider) |
| **Twilio Verify** | $0.05 per successful verification **plus** the channel fee (SMS as above, WhatsApp at Meta's rate) ([Twilio Verify pricing](https://www.twilio.com/en-us/verify/pricing)) | Same as above. Free trial with no card | Supabase (built-in `twilio_verify` provider, which also supports a WhatsApp channel) |
| **MSG91** | Rs 0.25 per OTP at the 5k pack, down to about Rs 0.18 at volume, + 18% GST ([MSG91 OTP pricing](https://msg91.com/in/pricing/otp); [MSG91 SMS pricing](https://msg91.com/in/pricing/sms)) | Domestic route. You need your **own** DLT entity, header, and template. MSG91 helps with registration, but the KYC is yours | Supabase via the **Send SMS Hook**. Supabase's docs name Msg91 as the example India provider ([Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook)) |
| **Firebase / Identity Platform phone auth** | About $0.07 per SMS to India (≈ Rs 6). Google's page says the first 10 SMS per day are not billed. **Blaze plan required**, since Spark lists phone-auth SMS as "Not applicable" ([Firebase pricing](https://firebase.google.com/pricing); [Identity Platform pricing](https://cloud.google.com/identity-platform/pricing)) | Google sends the SMS itself on international routes. You do no DLT work, and you get no sender-ID control | Firebase Auth only |
| **Supabase phone auth** | No SMS of its own. You pay whichever provider you plug in: Twilio, Twilio Verify, MessageBird, Vonage, or TextLocal (community) ([Supabase phone login](https://supabase.com/docs/guides/auth/phone-login)). The default limit is 30 SMS/hour ([rate limits](https://supabase.com/docs/guides/auth/rate-limits)) | Depends on the provider. The Send SMS Hook lets you use MSG91 or WhatsApp instead | - |

Notes:
- Firebase's exact India per-SMS rate came from search snippets of Google's page plus a third-party comparison ([Authgear](https://www.authgear.com/post/best-otp-service-providers/)), because the pricing table did not render for us. Older snippets show $0.06. Treat it as about $0.06-0.07.
- Clerk: we could not reach a Clerk page on India SMS (the docs URL returned 404). Check Clerk's pricing page before choosing it for phone auth.
- **Cost at MVP scale.** Assume 4 testers plus about 30 demo users, with about 300 OTPs in total. That works out to about Rs 2,100 on Twilio or about Rs 1,800 on Firebase (beyond the 10/day free). MSG91 would be about Rs 90, but only after DLT. None of this is large, but every route needs a card on file, and Firebase also moves you to the Blaze plan.

## 3. WhatsApp OTP (authentication templates)

**What it is.** Meta requires codes sent over WhatsApp to use an **authentication template**. The text is fixed and cannot be customised, with an optional security disclaimer and an expiry warning (1-90 min). Buttons can be copy-code, one-tap autofill (Android, and iOS 26+ via keyboard suggestions), or zero-tap (Android only). Codes go only to the user's primary device ([Meta authentication templates](https://developers.facebook.com/docs/whatsapp/business-management-api/authentication-templates)).

**Cost**
- Since 1 July 2025 Meta charges **per delivered message** by category and country. Undelivered messages are free. The 1,000 free monthly messages apply to service conversations, **not** authentication ([Meta WhatsApp pricing](https://developers.facebook.com/docs/whatsapp/pricing)).
- India authentication rate: **about Rs 0.115 per message** (≈ $0.0014) + GST, billed in INR since 1 Jan 2026 ([ChatMaxima India rates](https://chatmaxima.com/whatsapp-api-pricing/india/); [Monty Mobile](https://montymobile.com/blogs/whatsapp-business-api-pricing-in-india-inr-rates-gst-and-the-2026-currency-migration-deadline)). We could not open Meta's rate-card file directly, and one reseller lists Rs 0.145.
- **Trap: authentication-international.** India has a separate, much higher rate (cited around Rs 2.5 or $0.03) when the sending WhatsApp Business Account is registered **outside** India, and Meta raised it from 1 April 2026 ([Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing); [Authgear](https://www.authgear.com/post/whatsapp-api-pricing)). Register the business portfolio and number in India.
- Through Twilio Verify you also pay the $0.05 per verification on top. Calling Meta's Cloud API directly (via the Supabase Send SMS Hook) avoids that fee.

**Setup**
1. A Meta developer app and a business portfolio, which gives you a WhatsApp Business Account plus a **free test number**. The test number can message up to 5 recipient numbers for free while you develop ([Meta Cloud API get started](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/)). That is enough for a 4-person team and a demo device.
2. For real users, register your own phone number (any number that can take an SMS or voice code and is not already on WhatsApp) with a display name. New portfolios can register 2 numbers ([Meta business phone numbers](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/phone-numbers/)).
3. Create and get approval for the authentication template, and add a payment method for paid messages.
4. Wire it in: either Supabase Send SMS Hook to the Meta Cloud API (an Edge Function or our FastAPI), or Supabase's `twilio_verify` provider with the WhatsApp channel.

**Business verification**
- **It is not required to start.** New, unverified business portfolios get a messaging limit of **250** unique users per rolling 24 h. Verification is one of three ways to raise the limit to 2,000, and the limit then grows to 10k, 100k, and unlimited ([Meta messaging limits](https://developers.facebook.com/docs/whatsapp/messaging-limits)). Verification also raises the phone-number cap from 2 to 20.
- Verification itself needs legal business documents (registration certificate, GST, utility bill, and similar that match the business name and address). That is the same entity problem as DLT, but the MVP does not need it.
- Caveat: users without WhatsApp, or who want SMS, would have no fallback.

## 4. Options compared for the MVP

| | Email OTP / magic link | WhatsApp OTP | SMS OTP (DLT, MSG91) | SMS OTP (intl, Twilio/Firebase) |
|---|---|---|---|---|
| Needs a legal entity | No | Not for ≤250 users/day | **Yes** | No |
| Lead time | Hours | 1-3 days | 1.5-3 weeks + entity | Hours |
| Cost per login | Free (SMTP free tier) | ≈ Rs 0.115 | ≈ Rs 0.2 | ≈ Rs 6-7 |
| Card on file | No | Yes | Yes (prepaid) | Yes (Firebase Blaze too) |
| Delivery reliability in India | Good | Good | Best | Random sender, filtered more often |
| Supabase fit | Built in (needs custom SMTP: the built-in sender allows only 2 emails/hour, per [rate limits](https://supabase.com/docs/guides/auth/rate-limits)) | Send SMS Hook or Twilio Verify | Send SMS Hook | Built-in Twilio provider |

## Recommendation

**MVP: email-only login** (Supabase email OTP or magic link) with a free-tier custom SMTP provider configured, because the built-in limit of 2 emails/hour breaks any demo.

Why:
- It needs no entity, no DLT, no card, and no lead time. That fits 4 students on free tiers with no real patients yet.
- Domestic SMS OTP is blocked on DLT, and DLT is blocked on having a registered business.
- The no-DLT SMS routes (Twilio international, Firebase) work, but cost about Rs 7 per OTP, use unbranded random senders, and push Firebase onto Blaze. They add cost and payment setup for little MVP value.

**Next step, when phone login matters** (a pilot with real users): add **WhatsApp OTP** through the Supabase Send SMS Hook to the Meta Cloud API, with the WABA registered in India. It costs about Rs 0.115 per OTP, needs no DLT, and the unverified 250-users/day limit is enough for a pilot. It also lines up with the WhatsApp channel listed under "Not yet specified" in #1.

**At real-patient go-live** (which needs a legal entity anyway for DPDP): do DLT registration and add **MSG91 SMS OTP** via the same hook as the fallback for users without WhatsApp. Complete Meta business verification at the same time.

Design implication: build auth so that phone and WhatsApp can be added without migration. Key users by Supabase `auth.users.id`, not by email, and allow linking identities later.

## Open questions / unverified

- Meta's official India authentication rate in INR. The rate-card file could not be opened, so the figure comes from resellers (Rs 0.115, with one outlier at Rs 0.145).
- Firebase's exact current India SMS rate ($0.06 vs $0.07).
- Whether any operator portal accepts an individual (non-proprietor) PAN as a Principal Entity. No primary source was reachable.
- Clerk's India SMS support and pricing.
