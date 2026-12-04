# Audio summaries: text-to-speech provider

Research for [#15](https://github.com/Kuruin/MediSynth/issues/15) (map: [#1](https://github.com/Kuruin/MediSynth/issues/1), scope: [#2](https://github.com/Kuruin/MediSynth/issues/2)).
Checked against first-party docs on **2026-12-04**. Voice lists, regions and prices change often, so re-check the cited pages before you sign up.

## The question

Which text-to-speech (TTS) provider should read Patient summaries aloud in English, Hindi and Marathi for MVP extended? A Patient summary is a few hundred words of plain-language text about one Report. It is for elderly and low-literacy users, and it can contain health details, so the data-in-India rule from the map applies.

## Answer in one paragraph

Use **Sarvam Bulbul (`bulbul:v4-flash`)** as the provider. It is the only candidate that is built for Indic speech, has Marathi personas, offers a pronunciation dictionary for medical terms, says it hosts in India, and lets you set API retention to zero. Keep **Azure Speech in Central India** as the fallback. Its data terms are the clearest of all (real-time text and audio are not stored, and processing stays in the resource region), but it has only two Marathi voices. **Google Cloud TTS** is out: its Mumbai region supports none of the TTS models. **Amazon Polly** is out: it has no Marathi voice, and Hindi in Mumbai is a single neural voice. **Bhashini** is out for now: its APIs are documented as proof-of-concept only. Generate audio **lazily, on first play, then store it** in Supabase Storage. Do not pre-generate every language for every Report.

## 1. Comparison

Cost per summary assumes about **2,000 characters per language** (300 words of English is about 1,800 characters; Devanagari text of the same length is similar). INR figures use about ₹85 per US$1 and are rough.

| | Sarvam Bulbul v4 Flash | Azure Speech (Central India) | Google Cloud TTS | Amazon Polly (Mumbai) | Bhashini |
| --- | --- | --- | --- | --- | --- |
| Hindi | Yes, many personas | 9 neural + 4 MAI-Voice-2 HD | Chirp 3 HD (30), Neural2, WaveNet | Kajal (neural), Aditi (standard) | Listed, not documented |
| Marathi | Yes, dedicated personas | 2 neural (Aarohi, Manohar) | Chirp 3 HD (30), WaveNet, Standard | **None** | Listed, not documented |
| English (India) | Yes, including code-mixed `enhi` personas | Many, including HD | Many | Kajal, Aditi, Raveena | — |
| Processing in India | Says yes: production on Azure Central India, India-only residency for Indian customers | **Yes**: data processed in the resource region | **No**: Mumbai supports no TTS model | Neural in `ap-south-1`; generative not in Mumbai | Government-hosted; terms unpublished |
| Data use and retention | Retention set per workspace; **zero retention supported for Model APIs**; default is indefinite until an Owner sets it; DPA on request | **Real-time text and audio not stored** | Not logged (data-logging page) | May be used for service improvement unless you **opt out** in AWS Organizations | Unpublished |
| List price | ₹20 per 10K chars (v4 Flash), ₹30 (v3) | $15 per 1M chars (neural), $22 (HD) | $30 per 1M (Chirp 3 HD) | $16 per 1M (neural) | "Paid version" on request |
| Cost per summary (1 language) | **≈ ₹4** | ≈ $0.03 (≈ ₹2.6) | ≈ $0.06 | ≈ $0.03 | — |
| Free tier and credits | ₹100 signup credit, never expires (≈ 25 summaries) | F0: 0.5M chars per month (≈ 250 summaries) | 1M chars per month on Chirp 3 HD | 1M neural chars per month for 12 months | Free for PoC |
| Pronunciation control | `dict_id` pronunciation dictionary; no SSML | SSML, phonemes, custom lexicon | SSML (varies by voice) | SSML, lexicons | — |
| API maturity | Young but documented; REST, HTTP and WebSocket streaming; 2,500 chars per REST request; 150 req/min on pay-as-you-go | Very mature; SDKs, batch synthesis | Very mature | Very mature | PoC-grade |

Sources for each cell are in [Sources](#sources).

## 2. Provider notes

### Sarvam Bulbul

- **Models.** `bulbul:v4-flash` is the newest and is recommended for new integrations, with 200+ personas named `<name>_<language>_<style>`. `bulbul:v3` is the default if `model` is omitted, with 37 speakers. Speaker IDs are not interchangeable between models. ([TTS API reference](https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert), [Bulbul model page](https://docs.sarvam.ai/api-reference-docs/getting-started/models/bulbul))
- **Languages.** 11 codes including `hi-IN`, `mr-IN` and `en-IN`. Code-mixed Hindi and English is supported. Sarvam recommends native script, because romanised Indic input lowers quality.
- **Limits.** 1 to 2,500 characters per REST request, so a long summary may need splitting at sentence boundaries and joining. HTTP streaming takes up to 3,500 characters. Output codecs include MP3 and Opus.
- **Medical terms.** No medical-specific guidance or benchmark is published. The tool for it is a **pronunciation dictionary** (`dict_id`): "control how brand names, acronyms and domain terms are spoken". `enable_preprocessing` normalises English words, numbers and dates.
- **Data.** Model APIs support "No retention (0 days)", set by an org Owner under Settings → Workspace → Data policy. Until it is set, data is kept **indefinitely**, and changes are not retroactive, so set it before the first real call ([data retention](https://docs.sarvam.ai/api/platform/data-retention)). The [trust center](https://www.sarvam.ai/trust-center) says data stays "In India, for Indian customers", production runs on Azure Central India, customer data is not used to train models for other customers, a DPA is available on request, ISO 27001 is certified, and SOC 2 Type II is available under NDA. These are trust-center statements rather than contract terms, so get the DPA in writing before real patients.
- **Commercial use.** Output made with free signup credits carries the same production rights as paid output ([commercial licensing](https://docs.sarvam.ai/api/getting-started/commercial-licensing)).
- **Price.** ₹20 per 10K characters on v4 Flash, ₹30 on v3; ₹100 free credit that never expires ([pricing](https://www.sarvam.ai/api-pricing), [docs pricing](https://docs.sarvam.ai/api-reference-docs/getting-started/pricing)). A startup programme is linked from the pricing page, but its terms are not published.

### Azure Speech (Central India)

Not in the ticket's list, but it is the strongest non-Indic option on residency and data terms.

- **Region.** `centralindia` supports neural TTS, MAI voices, HD voices and batch synthesis. "Azure Speech stores and processes speech data in the region where you create your resource." `southindia` is not supported for standalone Speech ([regions](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/regions), updated 2026-12-01).
- **Data.** "Microsoft doesn't retain or store the text that you provide with the real-time synthesis text to speech API", and it does not store real-time output audio either ([TTS data, privacy and security](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security)).
- **Voices.** Marathi has only `mr-IN-AarohiNeural` and `mr-IN-ManoharNeural`, both standard neural with no HD voice. Hindi has nine neural voices and four MAI-Voice-2 HD voices ([language support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts)).
- **Price.** $15 per 1M characters (S1 neural) and $22 per 1M (neural HD) in Central India ([Azure Retail Prices API](https://prices.azure.com/api/retail/prices), queried 2026-12-04). F0 gives 0.5M neural characters free each month ([pricing](https://azure.microsoft.com/en-us/pricing/details/speech/)).

### Google Cloud TTS

- **Region (decisive).** The regional endpoints table lists Mumbai (`asia-south1`), but **no** TTS model (Gemini 2.5 Flash/Pro TTS, Chirp 3 HD, Chirp 3 Instant Custom Voice) is marked as supported there. Only Tokyo and Singapore are ticked in Asia Pacific ([regional endpoints](https://docs.cloud.google.com/text-to-speech/docs/endpoints), updated 2026-12-02). Calls go to the global endpoint, so text is processed outside India.
- **Voices.** Hindi and Marathi both have 30 Chirp 3 HD voices, plus WaveNet and Standard. Hindi also has Neural2 ([voice list](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types)). On voice range for Marathi, Google is the best option.
- **Data.** Google says Cloud TTS does not log customer text or audio ([data logging](https://docs.cloud.google.com/text-to-speech/docs/data-logging)).
- **Price.** Chirp 3 HD costs $30 per 1M characters with 1M free per month; WaveNet and Standard cost $4 per 1M with 4M free ([pricing](https://cloud.google.com/text-to-speech/pricing)). Google for Startups credits would cover it.
- **Verdict.** Out while the data-in-India rule applies. If Google later ticks Mumbai for Chirp 3 HD, it becomes a strong contender.

### Amazon Polly (Mumbai)

- **Voices (decisive).** There is **no Marathi** voice. Hindi has Kajal (neural and generative), Aditi (standard), and Arjun and Kiara (generative only) ([available voices](https://docs.aws.amazon.com/polly/latest/dg/available-voices.html)).
- **Region.** Neural voices are available in `ap-south-1` ([neural voices](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html)). Generative voices are **not** offered in Mumbai ([generative voices](https://docs.aws.amazon.com/polly/latest/dg/generative-voices.html)).
- **Data.** Polly is on the list of AI services that "may use and store customer content for service improvement … in an AWS Region outside of the AWS Region where you are using the service" unless you attach an AI services opt-out policy ([opt-out policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html), [supported services](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out_all.html)).
- **Price.** $16 per 1M neural characters; 1M free per month for 12 months ([pricing](https://aws.amazon.com/polly/pricing/)). AWS Activate credits would cover it, but without Marathi it cannot meet the requirement.

### Bhashini

- Bhashini's API docs say: "Usage of these APIs shall be for the purposes of PoC only." Production use requires contacting the Bhashini team for a paid version, and no prices, rate limits, SLA or data-handling terms are published ([Bhashini APIs](https://bhashini.gitbook.io/bhashini-apis)).
- **Verdict.** Not usable for the MVP without a separate agreement. Worth one email if the team wants a government-backed option later.

### Self-hosted open model (not recommended for MVP)

AI4Bharat's **Indic Parler-TTS** is Apache-2.0 licensed, has about 0.9B parameters, and supports Hindi and Marathi. It reports native-speaker scores of about 85% for Hindi and 77% for Marathi ([model card](https://huggingface.co/ai4bharat/indic-parler-tts)). Self-hosting keeps all data in India, but it needs a GPU host, which does not fit free tiers. Treat it as a later option.

## 3. Voice quality and medical terms

No provider publishes a Hindi or Marathi quality benchmark on medical text, and none of these claims can be settled on paper. Two things matter more than the choice of vendor:

1. **Write the summary for the ear.** The extraction call that writes the Patient summary (see #2) can also write a TTS-friendly version: units spelled out ("milligrams per decilitre", not "mg/dL"), no bare abbreviations (HbA1c → "H-b-A-one-c" or "sugar average over three months"), numbers in words where the voice might misread them, and short sentences. This is free and works with any provider.
2. **Keep a pronunciation dictionary** for the roughly 60 catalogue tests and their units, using Sarvam's `dict_id` (or an SSML lexicon on Azure). The test catalogue is already fixed, so this list is bounded.

**Validation step:** before building, run a short blind listening test. Take 5 real, de-identified Patient summaries per language, voice each with Sarvam v4 Flash, Sarvam v3 and Azure, and have a few elderly Hindi and Marathi speakers (such as family members) rate clarity and naturalness. Cost: well under the ₹100 Sarvam credit plus the Azure free tier.

## 4. Generate once and store, or on demand?

**Generate lazily on first play, then store.**

- **Why store.** Audio for a Report does not change unless the summary changes, so regenerating it on each play pays again for the same output. Stored audio also starts playing at once, which matters on slow phone connections.
- **Why lazy rather than eager.** Each Report has three languages, and most patients will play one or none. Pre-generating all three triples the cost for audio nobody hears. On first press of "Listen", call the TTS provider in the backend (an ARQ job or a direct FastAPI call), save the file, and return a signed URL. Later plays serve the stored file.
- **Storage.** Use a private Supabase Storage bucket in `ap-south-1`, with paths such as `{patient_id}/{report_id}/{lang}-{summary_hash}.mp3`, access through RLS and short-lived signed URLs. MP3 or Opus at 32–64 kbps mono makes a 2-minute summary about 0.5–1 MB. The Supabase Free plan includes 1 GB of storage ([Supabase pricing](https://supabase.com/pricing)), which covers about a thousand clips.
- **Invalidation.** Put a hash of the summary text in the file name. A Correction that regenerates the summary produces a new hash, so stale audio is never served. Delete the old file when the summary changes.
- **Deletion.** Audio files are derived data, so the hard-delete cascade for an Upload (#2) must remove them too.
- **Do not store on the provider.** Use real-time APIs only, so the provider keeps no copy (Azure by default; Sarvam with zero retention set).

## Recommendation

1. **Provider: Sarvam Bulbul `v4-flash`**, with `hi-IN`, `mr-IN` and `en-IN` personas. Before the first real Report: set Model APIs retention to **0 days**, request the **DPA**, and build a pronunciation dictionary for the test catalogue. Budget is about ₹4 per played summary per language; the ₹100 credit covers development.
2. **Fallback: Azure Speech in `centralindia`**, F0 tier. Use it if the listening test rates Sarvam's Marathi below Azure's, or if Sarvam's DPA is not available in writing. Accept only two Marathi voices.
3. **Drop** Google Cloud TTS (no TTS in Mumbai), Amazon Polly (no Marathi) and Bhashini (PoC-only terms).
4. **Architecture:** lazy generation on first play, stored in Supabase Storage keyed by summary hash, deleted with the Upload. Ask the extraction LLM for a TTS-friendly summary.
5. **Before ADR:** run the 5-summaries-per-language blind listening test described in section 3.

## Sources

- Sarvam: [TTS API reference](https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert) · [Bulbul models](https://docs.sarvam.ai/api-reference-docs/getting-started/models/bulbul) · [API pricing](https://www.sarvam.ai/api-pricing) · [docs pricing and rate limits](https://docs.sarvam.ai/api-reference-docs/getting-started/pricing) · [data retention](https://docs.sarvam.ai/api/platform/data-retention) · [trust center](https://www.sarvam.ai/trust-center) · [commercial licensing](https://docs.sarvam.ai/api/getting-started/commercial-licensing)
- Azure: [Speech regions](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/regions) · [language support (TTS)](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts) · [TTS data, privacy and security](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/text-to-speech/data-privacy-security) · [Speech pricing](https://azure.microsoft.com/en-us/pricing/details/speech/) · [Azure Retail Prices API](https://prices.azure.com/api/retail/prices) (filter `armRegionName eq 'centralindia'`)
- Google: [regional endpoints](https://docs.cloud.google.com/text-to-speech/docs/endpoints) · [voices](https://docs.cloud.google.com/text-to-speech/docs/list-voices-and-types) · [pricing](https://cloud.google.com/text-to-speech/pricing) · [data logging](https://docs.cloud.google.com/text-to-speech/docs/data-logging)
- AWS: [Polly voices](https://docs.aws.amazon.com/polly/latest/dg/available-voices.html) · [neural voices and regions](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html) · [generative voices and regions](https://docs.aws.amazon.com/polly/latest/dg/generative-voices.html) · [Polly pricing](https://aws.amazon.com/polly/pricing/) · [AI services opt-out](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html) · [opt-out service list](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out_all.html)
- Bhashini: [Bhashini APIs](https://bhashini.gitbook.io/bhashini-apis)
- AI4Bharat: [Indic Parler-TTS model card](https://huggingface.co/ai4bharat/indic-parler-tts)
- Supabase: [pricing](https://supabase.com/pricing)
