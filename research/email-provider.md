# Transactional email provider

Research for issue #16 (map: #1). Checked 2026-12-04. Builds on #11 (email-only login: Supabase email OTP or magic link, custom SMTP required) and #8 (Supabase in `ap-south-1`). Prices are in USD, exclude tax, and change often, so re-check them before you commit money.

## Question

Which transactional email provider should send login OTPs and magic links (Supabase Auth custom SMTP) now, and medication and follow-up reminders (MVP extended) later? Candidates: Amazon SES (Mumbai), Resend, Brevo, Postmark, SendGrid, Zoho ZeptoMail, plus any other strong option. Compare free-tier volume, the sandbox / approval process, deliverability to Gmail and Indian inboxes, domain and DNS setup, where data lives and how long logs are kept, and how easily each plugs into Supabase Auth's SMTP. Also decide whether reminder emails should name medications.

## TL;DR

- **Every option needs our own domain.** Gmail requires SPF or DKIM from all senders, and none of these providers will let us send "From" a Gmail address with proper alignment. Budget a cheap domain (about Rs 100-1,000/year) and put mail on a subdomain.
- **Amazon SES in Mumbai (`ap-south-1`) is the only candidate that keeps sending and logs in India by default.** It has an SMTP endpoint in Mumbai, costs $0.10 per 1,000 emails, and is paid by AWS credits (Activate, or the $200 new-account Free Tier credits). The catch is the **sandbox**: you can only send to verified addresses until AWS grants production access, which takes up to 96 hours for a first response and can be refused.
- **Resend is the easiest to set up** (3,000/month, 100/day free) but stores all account data, logs and metadata **in the US**, whatever sending region you pick. **Brevo** (300/day free) stores in the **EU** and keeps logs **indefinitely by default**. **Postmark** (100/month free) is US-only. **SendGrid no longer has a free plan**, only a one-time 60-day trial.
- **Zoho ZeptoMail has an India data centre** and is cheap (first 10,000-email credit free), so it is the main alternative if SES access is refused. Its India SMTP host is not documented publicly, so confirm it in the dashboard.
- **Reminder emails should not name medications.** Send "You have a reminder in MediSynth" plus a link that needs login. Emails sit forever in the user's mailbox, show up in lock-screen previews, and sit in provider logs.
- **Recommendation: Amazon SES in `ap-south-1`, through Supabase custom SMTP.** Apply for production access early (now, not in February). Use Resend's free tier only as a stop-gap for development while the SES request is pending, with no real health data in it. Details are at the end.

## 1. Comparison

| Provider | Free tier | After the free tier | Approval before sending to anyone | Data location | Log retention | Supabase SMTP |
|---|---|---|---|---|---|---|
| **Amazon SES (`ap-south-1`)** | No standing free allowance for accounts created after 15 Jul 2025. New accounts get up to $200 Free Tier credits usable on SES (6-month free plan, credits valid 12 months). Older accounts: 3,000 message charges/month for 12 months ([SES pricing](https://aws.amazon.com/ses/pricing/); [SES FAQ](https://aws.amazon.com/ses/faqs/)) | $0.10 per 1,000 emails + $0.12/GB attachments ([SES pricing](https://aws.amazon.com/ses/pricing/)) | **Yes: sandbox**, per region. Only verified recipients, 200/day, 1/second until production access is granted ([sandbox docs](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)) | The AWS Region you pick, here Mumbai ([AWS Data Privacy FAQ](https://aws.amazon.com/compliance/data-privacy-faq/)) | SES keeps no browsable message log by default. Event data only goes where you stream it (CloudWatch, Firehose, S3). The suppression list keeps addresses until you delete them ([deleting personal data](https://docs.aws.amazon.com/ses/latest/dg/deleting-personal-data.html)) | `email-smtp.ap-south-1.amazonaws.com`, ports 587/465 ([SES endpoints](https://docs.aws.amazon.com/general/latest/gr/ses.html)). SMTP credentials are region-specific IAM credentials |
| **Resend** | 3,000/month, **100/day**, 3 domains, 30-day data retention ([Resend pricing](https://resend.com/pricing)) | Pro $20/month for 50,000, then $0.90 per 1,000. Free has no overage: you are notified and must upgrade ([Resend pricing](https://resend.com/pricing)) | No separate review. Domain verification only | Sending regions: us-east-1, eu-west-1, sa-east-1, ap-northeast-1. **No India region.** Account data, metadata and logs are "stored in the United States regardless of the sending region" ([Resend regions](https://resend.com/docs/dashboard/domains/regions)) | 30 days (Free and Pro) ([Resend pricing](https://resend.com/pricing)) | Listed by Supabase. `smtp.resend.com`, user `resend`, password = API key |
| **Brevo** | 300 emails/day, forever, no card ([Brevo free SMTP](https://www.brevo.com/free-smtp-server); [Brevo email API](https://www.brevo.com/features/email-api/)) | Paid plans by monthly volume (pricing page did not render for us; check [brevo.com/pricing](https://www.brevo.com/pricing/)) | Account activation review by Brevo (not documented in detail on pages we could read) | **EU**: OVH in France and Germany, Google Cloud in Belgium ([Brevo data storage location](https://help.brevo.com/hc/en-us/articles/360001005510)) | **Indefinitely by default**, configurable in Settings > Transactional emails > Retention rules. Over 10M events: 24 months ([Brevo log retention](https://help.brevo.com/hc/en-us/articles/4415743225746)) | Listed by Supabase. `smtp-relay.brevo.com:587` |
| **Postmark** | 100 emails/month, no overage ([Postmark pricing](https://postmarkapp.com/pricing)) | Basic $15/month for 10,000, then $1.80 per 1,000 ([Postmark pricing](https://postmarkapp.com/pricing)) | **Yes**: a pending account can only send to its own verified domain until a manual review (about 1 day) ([Postmark account approval](https://postmarkapp.com/support/article/1084-how-does-the-account-approval-process-work)) | **US** (Deft data centre near Chicago, and AWS). "No plans to add servers in the EU" ([Postmark EU privacy](https://postmarkapp.com/euprivacy)) | Free plan: full retention. Paid: 45 days default, up to 365 days as a paid add-on ([Postmark pricing](https://postmarkapp.com/pricing)) | Listed by Supabase. Best known for deliverability of auth mail |
| **Twilio SendGrid** | **None.** Free plans retired from 28 May 2025. New accounts get a one-time 60-day trial at 100 emails/day ([Twilio changelog](https://www.twilio.com/en-us/changelog/changes-coming-to-sendgrid-s-free-plans); [SendGrid trial plan](https://support.sendgrid.com/hc/en-us/articles/35270136965403)) | Sending stops when the trial ends unless you pick a paid plan. Essentials from $19.95/month | Trial account; identity checks | US by default; EU data residency is a paid option ([SendGrid data residency](https://www.twilio.com/docs/sendgrid/data-residency)) | Not checked (the trial makes it a non-starter) | Listed by Supabase. `smtp.sendgrid.net`, user `apikey` |
| **Zoho ZeptoMail** | First credit (10,000 emails) free. Credits last 6 months ([ZeptoMail pricing](https://www.zoho.com/zeptomail/pricing.html)) | Pay-as-you-go credits of 10,000 emails. Zoho's homepage shows about $2.50 per credit; the INR price did not render for us ([ZeptoMail pricing](https://www.zoho.com/zeptomail/pricing.html)) | Domain verification. Zoho says it is transactional-only; we could not read its account-review rules | **Choose the India data centre** by signing up at the `.in` domain. The hosting region "depends on the Zoho domain" used at sign-up ([Zoho CPaaS GDPR page](https://www.zoho.com/zeptomail/gdpr.html)) | Message content kept only if you opt in, for 60 days. Activity logs 1 year ([Zoho CPaaS GDPR page](https://www.zoho.com/zeptomail/gdpr.html)) | Listed by Supabase. Docs show `smtp.zeptomail.com`, user `emailapikey`, ports 465/587 ([ZeptoMail SMTP](https://www.zoho.com/zeptomail/help/smtp-api.html)). A `.in` host appears only in a community post, so **check the SMTP tab of an India account** |
| **Mailtrap** (extra option) | 4,000/month, 150/day, 1 domain, 3 days of logs ([Mailtrap pricing](https://mailtrap.io/pricing/?tab=email-api); [Mailtrap plans](https://docs.mailtrap.io/account-and-organization/billing/plans)) | $15/month for 10,000 | Domain verification and compliance check | Not checked (EU/US company; no India region found) | 3 days on free | Generic SMTP; works with Supabase |

All of the above are listed (or work as generic SMTP) in Supabase's custom SMTP guide, which names Resend, AWS SES, Postmark, Twilio SendGrid, ZeptoMail and Brevo ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).

## 2. Amazon SES production access (the sandbox)

- Every new account starts in the sandbox **in each region separately**. In the sandbox you can send only to verified addresses or domains, at most 200 messages per 24 hours, 1 per second ([SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)). This is enough for the 4 of us to test login with verified addresses, but not for demo users.
- **To get out:** SES console > Account dashboard > *Request production access*. Pick **Transactional**, give a **website URL**, up to 4 contact emails, and tick the acknowledgement that you only mail people who asked for it and that you handle bounces and complaints. The CLI equivalent is `aws sesv2 put-account-details --production-access-enabled --mail-type TRANSACTIONAL ...` ([SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)).
- **Timing:** AWS gives a first response **within 96 hours**. Longer if they ask for more information ([SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)).
- **To improve the odds** (AWS's own hint is to verify your domain first): verify the domain with Easy DKIM before applying, have the landing page live on that domain with a privacy note, describe exactly what is sent (sign-in codes and magic links triggered by the user; later, opt-in reminders), state expected volume (hundreds per month), and say how bounces/complaints are handled (SES account-level suppression list + an SNS topic). New accounts are sometimes refused on the first try, which is why the request should go in now rather than right before the demo.
- After approval the default quotas rise; the defaults in the sandbox are 200/24h and 1/second, both adjustable ([SES quotas](https://docs.aws.amazon.com/general/latest/gr/ses.html)).

## 3. Deliverability to Gmail and Indian inboxes

- **Gmail rules for all senders** (since Feb 2024): SPF **or** DKIM on the sending domain (DKIM keys of at least 1024 bits, 2048 recommended), valid forward and reverse DNS, TLS, and spam rate below 0.3% in Postmaster Tools. **Bulk senders** (over 5,000/day to Gmail) also need SPF **and** DKIM **and** DMARC (`p=none` is fine), From-domain alignment, and one-click unsubscribe for marketing mail ([Google sender guidelines](https://support.google.com/a/answer/81126)). We will be far below 5,000/day, but setting up all three costs nothing and makes us future-proof.
- **Outlook.com/Hotmail** applied the same SPF + DKIM + DMARC rules to high-volume senders from 5 May 2025, sending failures to Junk ([Microsoft Outlook blog](https://techcommunity.microsoft.com/blog/outlook/strengthening-email-ecosystem-outlook%E2%80%99s-new-requirements-for-high%E2%80%90volume-senders/4399730)). Yahoo has similar rules ([Yahoo sender best practices](https://senders.yahooinc.com/best-practices)).
- **Indian inboxes:** most Indian users are on Gmail, so Gmail's rules decide most of our deliverability. Rediffmail and Indian corporate/government mail (for example NIC) publish no sender guidelines that we could find, so we have no first-party data on them. Treat them as "standard SPF/DKIM/DMARC plus a good reputation". Test with a few real addresses during the demo build.
- **What actually decides inbox placement for us:** our own domain's authentication and reputation, low complaint/bounce rates, and not looking like spam (plain text plus simple HTML, no link shorteners, a consistent From name). All six providers send from shared IP pools with decent reputations, so for our volume **the provider matters less than the DNS setup**. Postmark has the strongest reputation for auth mail; SES shared IPs are fine for transactional mail when the domain is authenticated. Supabase's own guide recommends OTP over magic links partly because link-scanning by corporate mail filters can consume magic links ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).

## 4. Domain and DNS setup

**Do we need our own domain?** Yes. Resend, Postmark, ZeptoMail and Mailtrap require a verified domain. SES can verify a single email address, but you cannot add DKIM/SPF for `gmail.com`, so mail "from" a Gmail address fails DMARC alignment and lands in spam ([SES custom MAIL FROM](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html)). SES production access also asks for a website URL. So buy a domain (the landing page in `apps/main` needs one anyway).

**Recommended layout** (example: domain `medisynth.example`):

| Purpose | Record |
|---|---|
| Send auth mail from `no-reply@auth.medisynth.example` (a subdomain keeps reputation separate from any future marketing/reminder stream) | Verify `auth.medisynth.example` as an SES domain identity |
| **DKIM** (SES Easy DKIM) | 3 CNAME records that SES generates, pointing at `dkim.amazonses.com` ([SES endpoints, DKIM domains](https://docs.aws.amazon.com/general/latest/gr/ses.html)) |
| **SPF** via custom MAIL FROM `bounce.auth.medisynth.example` | `MX 10 feedback-smtp.ap-south-1.amazonses.com` and `TXT "v=spf1 include:amazonses.com ~all"` on that MAIL FROM subdomain. Exactly one MX record ([SES custom MAIL FROM](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html)) |
| **DMARC** | `TXT _dmarc.medisynth.example "v=DMARC1; p=none; rua=mailto:dmarc@medisynth.example"`. Move to `p=quarantine` once reports are clean |

Notes:
- With a custom MAIL FROM, SPF **and** DKIM both align, so DMARC passes either way ([SES custom MAIL FROM](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html)). Without it, DKIM alone still gives DMARC alignment.
- SES can take up to 72 hours to detect the MX record ([SES custom MAIL FROM](https://docs.aws.amazon.com/ses/latest/dg/mail-from.html)). Cloudflare DNS (free) is the easiest place to add these records.
- Other providers need the same three ideas (DKIM keys, SPF or a return-path CNAME, DMARC). Each generates the exact records in its dashboard.

## 5. Data location and logs (DPDP view)

- An email address is personal data. A reminder that names a medication is health data. India-only residency is our own stricter rule (DPDP itself does not require blanket localisation, see #8).
- **SES in `ap-south-1`:** AWS states you choose the Region where your content is stored and it will not be moved out except as needed to provide the service or comply with law ([AWS Data Privacy FAQ](https://aws.amazon.com/compliance/data-privacy-faq/)). SES has no browsable sent-mail log unless you build one (event publishing to CloudWatch/SNS/Firehose, all in-region if you configure them so). SES scans attachments for malware ([SES FAQ](https://aws.amazon.com/ses/faqs/)). Suppression-list entries stay until deleted ([deleting personal data](https://docs.aws.amazon.com/ses/latest/dg/deleting-personal-data.html)).
- **ZeptoMail (India DC):** in India if you sign up on the India domain. Content stored only if enabled (60 days), activity logs 1 year ([Zoho CPaaS GDPR page](https://www.zoho.com/zeptomail/gdpr.html)).
- **Resend:** US storage for all logs and metadata, 30 days ([Resend regions](https://resend.com/docs/dashboard/domains/regions)).
- **Brevo:** EU storage, logs and email previews kept **indefinitely** unless you set a retention rule ([Brevo data storage](https://help.brevo.com/hc/en-us/articles/360001005510); [Brevo retention](https://help.brevo.com/hc/en-us/articles/4415743225746)). If used, set the shortest retention.
- **Postmark:** US storage, full retention on free, 45 days on paid ([Postmark EU privacy](https://postmarkapp.com/euprivacy); [Postmark pricing](https://postmarkapp.com/pricing)).
- **Supabase side:** the email is built by Supabase Auth and handed to the SMTP server. Supabase's own logs live in the EU (see #8), so keep email addresses out of custom log lines where possible.

## 6. Plugging into Supabase Auth

- Supabase's built-in sender only mails project team members and allows **2 emails/hour** with no SLA, so custom SMTP is required for any real login ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).
- Fields: host, port, user, password, sender email, sender name (Dashboard > Authentication > SMTP, or the Management API) ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).
- After you switch on custom SMTP, Supabase starts at **30 emails/hour** to protect the new sender. The limit is adjustable under Rate Limits. OTP/magic-link requests for the same user are limited to one per 60 seconds by default ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp); [Supabase rate limits](https://supabase.com/docs/guides/auth/rate-limits)).
- **SES values:** host `email-smtp.ap-south-1.amazonaws.com`, port 587 (STARTTLS) or 465, user/password = **SES SMTP credentials** created in the SES console for `ap-south-1` (an IAM user with `ses:SendRawEmail`; SMTP credentials are per region) ([SES endpoints](https://docs.aws.amazon.com/general/latest/gr/ses.html)). Every provider in the table is a five-field copy-paste; none is materially harder.
- **Reminders (later)** do not go through Supabase. Send them from the FastAPI/ARQ worker with the SES API (boto3 `sesv2.send_email`) from the same verified domain, ideally from a separate subdomain/configuration set so a reminder complaint cannot hurt login mail. Supabase's **Send Email hook** is the alternative if we ever want Auth mail to go through our own code ([Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).

## 7. Should reminder emails leave out medication names?

**Yes. Send a content-free nudge and keep the details behind login.** For example: subject "You have a reminder in MediSynth", body "Open MediSynth to see today's reminder" with a link to the app.

Why:
- **Email is not a private channel.** Messages stay in the user's mailbox (and its backups) indefinitely, often in a shared family account or on a shared phone, and the subject line shows on lock screens and in notification previews.
- **Provider logs.** Depending on the provider, subjects and sometimes full bodies are kept for 30 days (Resend), 45 days (Postmark paid), 60 days if enabled (ZeptoMail) or indefinitely by default (Brevo) (sources in section 5). A medication name in a subject turns those logs into health records outside our control.
- **DPDP purpose limitation and minimisation.** A reminder's purpose is to bring the user back; it does not need the drug name. Keeping it out means the email system never handles health data, which makes the residency question for email much simpler.
- **Deliverability.** Drug names are classic spam-filter triggers.
- Let a user opt in later to "include details in reminders" if there is demand, with a clear warning. Not for the MVP.

## 8. Recommendation

1. **Use Amazon SES in Mumbai (`ap-south-1`) as Supabase Auth's custom SMTP**, and later as the sender for reminders from FastAPI. It keeps email processing in India, matches our AWS fallback and Bedrock plans, costs about $0.10 per 1,000 emails (effectively free on Activate or Free Tier credits at our volume), and has a Mumbai SMTP endpoint.
2. **Start now:** buy the domain, put DNS on Cloudflare, verify `auth.<domain>` in SES with Easy DKIM, set a custom MAIL FROM and a DMARC `p=none` record, get the landing page live, and then **request production access** as Transactional. Allow a week in case AWS asks follow-up questions.
3. **While SES is in the sandbox,** the team can test login by verifying each team member's address in SES (200/day is plenty). If a demo is due before approval, switch Supabase's SMTP to **Resend free** (3,000/month, 100/day) as a stop-gap. It is a five-field change. Accept that its logs are in the US and send only login mail through it.
4. **If AWS refuses production access,** use **Zoho ZeptoMail on the India data centre** (first 10,000 emails free, cheap credits afterwards). Confirm its India SMTP host and account-review rules when signing up.
5. **Not recommended:** SendGrid (no free plan, 60-day trial only), Postmark (100/month free, US-only), Brevo as the long-term sender (EU storage, indefinite logs by default; fine for experiments if retention is shortened).
6. **Reminder emails carry no medication names.** Use a generic nudge with a link behind login.
7. After switching to custom SMTP, raise Supabase's email rate limit from 30/hour to a sensible value (for example 100/hour) and keep the 60-second per-user OTP limit.

## Open points

- The ZeptoMail India SMTP hostname and INR credit price were not in public docs we could read.
- Brevo's paid pricing page and free-plan help article did not render (403); free-plan numbers come from Brevo's product pages.
- We found no first-party sender guidelines for Rediffmail or Indian government/corporate mail.
- AWS does not publish approval rates for SES production access; the "sometimes refused at first" note is based on common reports, not an AWS statement.
