# LLM provider and model shortlist

Research for [#5](https://github.com/Kuruin/MediSynth/issues/5) (map: [#1](https://github.com/Kuruin/MediSynth/issues/1)).
Checked against first-party docs on **2026-12-04**. Model lists and region tables change often, so re-check the cited pages before you sign up.

## The question

Which LLM providers and models can MediSynth use to turn an Upload (a PDF, a phone photo of a lab report, or a handwritten prescription, sometimes in Hindi or Marathi) into Findings, given these constraints?

- Data stays in India: inference runs in India, not only storage.
- The provider does not train on API data, and a DPA is available.
- The model accepts images (vision).
- Quality on Indian languages is good enough.
- The cost per Report fits free tiers plus credits.

## Answer in one paragraph

Only two frontier-class options give a **documented guarantee that inference runs in India** today:

1. **Claude Sonnet 5 (or Claude Haiku 4.5) on Amazon Bedrock**, called with the `in.` geo inference profile from `ap-south-1`. That profile routes only between Mumbai and Hyderabad.
2. **Gemini 3.5 Flash (or Gemini 3.5 Flash-Lite) on Vertex AI `asia-south1`**, but **only through Batch inference**. Standard pay-as-you-go online calls to `asia-south1` carry no in-India ML-processing guarantee.

Azure OpenAI in South India offers only older models regionally (`gpt-4o` 2024-11-20 and `gpt-4.1-mini`). Its Data Zone option spans all of Asia Pacific, not India alone. Sarvam is India-native and strong on printed Indic text, but its no-training terms are not clearly documented.

**Shortlist for the extraction prototype:** Gemini 3.5 Flash (Vertex `asia-south1`, batch), Claude Sonnet 5 (Bedrock `in.` profile), and Sarvam Document AI as the India-native baseline. Details are in [Shortlist](#shortlist).

## 1. India-region availability, model by model

### Vertex AI (Google Cloud), `asia-south1` Mumbai

| Model | Available in `asia-south1` | In-India ML processing commitment |
| --- | --- | --- |
| `gemini-3.5-flash` | Yes | Yes (see the caveat below) |
| `gemini-3.5-flash-lite` | Yes | Yes (see the caveat below) |
| `gemini-2.5-flash` (128k context) | Yes | Yes (see the caveat below); the 1M-context variant: No |
| `gemini-3.8-live` | Yes | Not listed |
| Gemini 3.6/3.7/3.8 Flash, Gemini 4 family, Gemini 2.5 Pro, Gemini 3.1 Pro | **No** | No |
| Claude, Mistral, Grok (partner models) | **No** (none ticked for Mumbai) | No India column at all |
| `asia-south2` Delhi | Not listed for any generative model | — |

Sources: [Vertex locations](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations) and the [Data residency, ML processing table](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency). Both pages were last updated 2026-12-04.

**Caveat (important).** The data residency page says that for Gemini generative models, *"regional online ML processing outside the US and EU requires Single Zone Provisioned Throughput."* The [Supported capabilities](https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/supported-capabilities) table lists the following for *standard regional endpoints outside the US and EU*:

- **Standard PayGo: No.** Online calls are not guaranteed to be processed in India.
- **Batch inference: Yes.**
- **Single Zone PT (SZPT): Yes.** This is a paid capacity commitment and does not fit a student budget.

The page also says: *"If a capability is not explicitly listed, ML processing is not guaranteed to occur in a specific location."*

So for real Reports on Vertex, the residency-safe path is **Batch inference in `asia-south1`**. MediSynth already processes Uploads asynchronously through ARQ, so batch fits the architecture. Batch latency, though, is minutes to hours, not seconds, and the prototype should measure it. Online PayGo is fine for development with synthetic or de-identified data. The global endpoint gives no residency guarantee at all.

### Amazon Bedrock, `ap-south-1` Mumbai and `ap-south-2` Hyderabad

Bedrock has three ways to reach a model: **In-Region** (a single Region), **Geo** cross-Region (within a geography), and **Global** (anywhere). For India, the important finding is that a **Geo: India** profile exists (prefix `in.`). Its destination Regions are only **ap-south-1 (Mumbai) and ap-south-2 (Hyderabad)**. See the model cards for [Claude Sonnet 5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5.html) and [Claude Haiku 4.5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-4-5.html).

| Model (vision-capable) | Mumbai / Hyderabad access | Stays in India? |
| --- | --- | --- |
| **Claude Sonnet 5** | Geo `in.anthropic.claude-sonnet-5` (+ Global) | **Yes, through `in.`** |
| **Claude Haiku 4.5** | Geo `in.anthropic.claude-haiku-4-5-20251001-v1:0` (+ Global) | **Yes, through `in.`** |
| Claude Opus 5 | Geo (+ Global); the Region table also marks In-Region on `bedrock-mantle` in Mumbai | Yes, through Geo |
| Claude Sonnet 5.5, Haiku 5.5, Opus 5.5, Opus 4.6–4.8, Sonnet 4.6, Fable 5.x | **Global only** | **No** |
| Amazon Nova Pro / Lite | Geo (APAC-type routing) in Mumbai | Not India-only |
| Qwen3 VL 235B A22B, Gemma 3 (4B/12B/27B), Mistral Large 3, NVIDIA Nemotron Nano 12B v2 VL, Kimi K2.5 | **In-Region** Mumbai | Yes (single Region) |

Source: [Bedrock Regional availability by model](https://docs.aws.amazon.com/bedrock/latest/userguide/models-region-compatibility.html), parsed for `ap-south-1` and `ap-south-2`.

Notes:

- The Sonnet 5 model card marks the `in.` profile as one of the *"inference profiles with limited model selection"*. New Claude versions may not reach it, and none of the 5.5-series models has. Sonnet 5's EOL date is *"no sooner than June 30, 2027"*.
- The Region table marks Sonnet 5 and Opus 5 as In-Region on `bedrock-mantle` in Mumbai, but the Sonnet 5 model card does not list Mumbai under mantle. Rely on the `in.` profile, which both pages agree on.
- AWS warns that you should *"call GetInferenceProfile from every source Region … and verify all destination Regions"* rather than trust the prefix alone ([inference profile support](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html)). Do this once when the account is set up.

### Azure OpenAI (Microsoft Foundry): South India

The regional tables list **South India** for Azure OpenAI models. Central India and West India are not listed. Source: [Region availability for Foundry Models sold by Azure](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure-region-availability), updated 2026-10-19.

| Deployment type | Models in `southindia` | Where prompts are processed |
| --- | --- | --- |
| **Standard (regional)** | `gpt-4o` (2024-11-20), `gpt-4.1-mini` (2025-04-14), embeddings, whisper | In the deployment's geography (India) |
| Data Zone Standard | gpt-5.2, 5.4, 5.4-mini, 5.6-sol, 6.1-sol/terra, 6.2-astra/sol, … | Anywhere in the **Asia Pacific** data zone |
| Global Standard | the full current catalog | Any Azure region worldwide |
| Regional Provisioned | gpt-4.1, gpt-5, gpt-5-mini, gpt-5.1, gpt-5.4-mini, … | India, but needs PTU capacity (not affordable) |

Only two older vision models run pay-as-you-go **inside India** on Azure.

### India-hosted options

| Option | What it is | Residency and terms | Fit |
| --- | --- | --- | --- |
| **Sarvam Document AI / Sarvam Vision** | A 3B document VLM. Covers 22 Indian languages plus English. Offers Parse (Markdown/HTML) and Extract (JSON schema) ([docs](https://docs.sarvam.ai/api/getting-started/models/sarvam-vision.md)) | Claims India residency. Its developer page says inputs are not used for training. Document AI keeps uploads and results **for 45 days by default**; enterprise plans can set zero retention ([data retention](https://docs.sarvam.ai/doc-ai/resources/data-retention.md)). A third-party summary of its terms says the opposite on training, so get the DPA in writing | Good India-native baseline. Weaker on handwriting (see section 4) |
| Yotta Shakti Cloud, Krutrim Cloud | GPU clouds in India hosting open models | India data centres ([Yotta](https://yotta.com/blog/myshakti-indias-first-sovereign-b2c-gen-ai-chatbot/), [TechCrunch on Krutrim](https://techcrunch.com/2026/05/05/indias-first-genai-unicorn-shifts-to-cloud-services-as-ai-model-ambitions-face-reality/)) | Raw infrastructure with no managed frontier vision model. Too much ops work for 4 students |
| Open VLMs In-Region on Bedrock Mumbai | Qwen3-VL-235B, Gemma 3, and others (see the Bedrock table) | Same AWS terms as Claude on Bedrock | Fallback if the `in.` Claude profile goes away |

One press report says OpenAI now offers API inference residency in India ([Inc42](https://inc42.com/?p=580012)). No first-party doc confirmed it, so it is excluded here.

## 2. Data use, no-training terms, DPA and BAA

| Provider | Trains on API data? | Retention and abuse monitoring | DPA / BAA |
| --- | --- | --- | --- |
| **Vertex AI** | *"Google won't use your data to train or fine-tune any AI/ML models without your prior permission or instruction."* ([data governance](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance)) | Caching is **on by default**; an admin turns it off with `disableCache: true`. Google *"may log prompts to detect potential abuse"*. Request-response logging is off by default | Cloud Data Processing Addendum. Agent Platform (Vertex) is on the [HIPAA covered list](https://cloud.google.com/security/compliance/hipaa) |
| **Amazon Bedrock** | Model providers *"don't have access to Amazon Bedrock logs or to customer prompts and completions"* ([data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)) | Set `data_retention_mode: none` per Region for zero retention. Sonnet 5 and Haiku 4.5 do not require retention. Only Claude Fable 5.x requires `aws_review` (30-day retention plus human review) ([data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html), [abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)) | AWS DPA. Bedrock is on the [HIPAA eligible list](https://aws.amazon.com/compliance/hipaa-eligible-services-reference/) |
| **Azure OpenAI** | Prompts and completions *"are NOT used to train any generative AI foundation models without your permission"* and are not available to OpenAI ([data privacy](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/openai/data-privacy)) | Abuse monitoring may store flagged samples for human review. "Modified abuse monitoring" needs an application, and it **will not be offered for models released on or after 2026-11-01** | [Microsoft Products and Services DPA](https://aka.ms/DPA) |
| **Sarvam** | Claimed no; not confirmed in a primary contract document | 45-day default retention for Document AI | DPA referenced in its [Terms](https://www.sarvam.ai/terms-of-use) |
| Gemini API free tier (AI Studio) | **Yes**: *"human reviewers may read, annotate, and process your API input and output"* ([terms](https://aistudio.google.com/docs/terms)) | — | **Never send real Reports here** |

A BAA is a US HIPAA instrument and has no legal weight in India. What matters for the DPDP Act is a DPA, no training on our data, and controllable retention. Bedrock gives the cleanest switch for this, `data_retention_mode: none`, and it can be enforced with an SCP.

## 3. Vision support

All shortlisted models accept images:

- **Gemini 3.5 Flash and Flash-Lite** accept text, image, video and audio ([pricing table, input types](https://cloud.google.com/vertex-ai/generative-ai/pricing)).
- **Claude Sonnet 5 and Haiku 4.5** accept text and image (Bedrock model cards).
- **gpt-4o and gpt-4.1-mini** accept text and image ([Azure model page](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/concepts/models)).
- **Sarvam Vision** accepts PDF, PNG, JPG and ZIP, with a page limit per request.

## 4. Indian-language quality (OCR on Devanagari)

Neither source below is independent and peer-reviewed. Treat both as directional, and let the hands-on spike decide.

- **"Can OCR-VLMs Read Devanagari?"** ([arXiv 2606.29213](https://arxiv.org/abs/2606.29213), June 2026, single author). On real scans: Gemini 2.5 Flash **86.3** chrF++, Claude Opus 4.7 **82.2**, Qwen3-VL-8B 75.2, GPT-5.5 **58.5**. On clean text, all systems score 91–98. The gap appears on real phone and scan quality.
- **Bodhan IndicOCR model card** ([Hugging Face](https://huggingface.co/bodhan-ai/indic-ocr), self-reported by a vendor). Word accuracy:

  | Model | Hindi printed | Marathi printed | Hindi handwritten | Marathi handwritten |
  | --- | --- | --- | --- | --- |
  | Gemini 3.1 Pro | 96.3 | 94.5 | **83.1** | **79.0** |
  | Sarvam Vision | 95.7 | 93.9 | 72.3 | 61.8 |

  Claude was not tested.

Takeaways:

- The Gemini family leads on handwriting, which matters for prescriptions.
- Claude is close behind on printed Devanagari.
- Sarvam is on par with the leaders for printed text but drops sharply on handwriting.
- GPT results are inconsistent across sources.
- Gemini 3.1 Pro is **not** offered in `asia-south1`. The models we can actually use there are 3.5 Flash and Flash-Lite, so the spike has to measure them directly.

## 5. Rough cost per Report

Assumptions: a typical Report is 2 pages of photos. That gives about **5,000 input tokens** (about 1,100–1,600 tokens per page image, plus about 1,500 tokens of prompt and schema) and about **2,000 output tokens** (JSON Findings plus brief reasoning). Prices are in USD per 1M tokens for the India-resident path.

| Model and path | Input / output price | ≈ cost per Report | ≈ 1,000 Reports |
| --- | --- | --- | --- |
| Gemini 3.5 Flash, `asia-south1` **batch** | $0.825 / $4.95 (non-global, 50% batch) | **$0.014** | $14 |
| Gemini 3.5 Flash, `asia-south1` online (no residency guarantee) | $1.65 / $9.90 | $0.028 | $28 |
| Gemini 3.5 Flash-Lite, `asia-south1` batch | $0.165 / $1.375 | $0.004 | $4 |
| **Claude Sonnet 5**, Bedrock `in.` | $2.20 / $11 (list $2/$10 + 10% regional premium) | **$0.033** | $33 |
| Claude Haiku 4.5, Bedrock `in.` | $1.10 / $5.50 | $0.017 | $17 |
| Azure `gpt-4.1-mini`, South India regional | $0.44 / $1.76 | $0.006 | $6 |
| Azure `gpt-4o` 2024-11-20, South India regional | $2.75 / $11 | $0.036 | $36 |
| Qwen3-VL-235B, Bedrock Mumbai In-Region | $0.62 / $3.13 | $0.009 | $9 |
| Sarvam Document AI Extract (basic) | ₹1 per page | ≈ ₹2 + GST | ≈ ₹2,000 |

Price sources:

- [Vertex pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing): "Non-global" rows; *"Gemini models are available in batch mode at 50% discount."*
- [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing): *"Regional and multi-region endpoints include a 10 percent premium over global endpoints"* on Bedrock.
- [Azure retail prices API](https://prices.azure.com/api/retail/prices) for `southindia` (`Inp regnl` / `Outp regnl` meters).
- [Bedrock pricing](https://aws.amazon.com/bedrock/pricing/) for Qwen3-VL in Mumbai.
- [Sarvam pricing](https://docs.sarvam.ai/api/getting-started/pricing/llms.txt).

At MVP volumes, every option costs under $50 per 1,000 Reports, so credits will cover it. Cost should not decide the choice; residency and quality should.

## 6. Free credits for students and startups

| Programme | Amount | Covers the shortlisted models? |
| --- | --- | --- |
| AWS Free Tier (new account) | $100 at signup + up to $100 for activities; 6 months ([AWS Free](https://aws.amazon.com/free/)) | Claude on Bedrock is **billed through AWS Marketplace**, and general promo credits usually exclude Marketplace. Check the Eligible Services list on the credit |
| AWS Activate | Varies by tier | **Yes.** The Activate terms (Jan 2026) allow credits to offset *"AWS Marketplace … third-party foundation models available on Amazon Bedrock"* ([Activate terms](https://aws.amazon.com/activate/terms), [AWS Startups post](https://aws.amazon.com/startups/learn/aws-activate-credits-now-accepted-for-third-party-models-on-amazon-bedrock/)) |
| Google for Startups Cloud: Start tier | $2,000, 1 year, pre-funded startups ([pre-seed](https://cloud.google.com/startup/pre-seed), [benefits](https://cloud.google.com/startup/benefits)) | **Yes** for Gemini. Third-party models are excluded |
| Google Cloud free trial | New-account trial credit (amount not re-verified here) | Yes for Gemini |
| Azure for Students | $100, 12 months, no card, full-time students ([Azure for Students](https://azure.microsoft.com/en-us/free/students)) | "Most Azure products". Azure OpenAI is not explicitly confirmed |
| Microsoft for Startups | Up to $150k across levels; Level 1 ≈ $1,000 ([changes](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)) | Azure OpenAI is included |
| Sarvam | ₹100 free on signup; credits never expire | Yes |

## Shortlist

### 1. Gemini 3.5 Flash on Vertex AI `asia-south1`, through Batch inference

- **Why:** It is the only Gemini model generation offered in Mumbai with an India ML-processing commitment. The Gemini family has the best published Indic handwriting results. It is the cheapest strong option, at about $0.014 per Report. Google for Startups credits cover it.
- **Risks:**
  - Residency holds **only for batch** (or SZPT), and batch latency may be too slow for "upload, then see Findings".
  - Caching is on by default and must be disabled.
  - The newer Flash models (3.6–3.8) are not in Mumbai yet.
- **Swap in** `gemini-3.5-flash-lite` if its quality holds up, for about 4× lower cost.

### 2. Claude Sonnet 5 on Amazon Bedrock, through the `in.` geo profile (Mumbai + Hyderabad)

- **Why:** It is India-resident for **online** (synchronous) calls. It has zero-retention mode (`data_retention_mode: none`), strong vision, and strong printed-Devanagari results for the Claude family. It costs about $0.033 per Report. AWS Activate credits cover it.
- **Swap in** Claude Haiku 4.5, also on the `in.` profile, as the cheaper tier at about $0.017 per Report.
- **Risks:**
  - The `in.` profile has "limited model selection", and the Claude 5.5 models are Global-only in India.
  - Sonnet 5 EOL is no sooner than 2027-06-30.
  - The AWS Free Tier credits may not cover Marketplace-billed Claude.

### 3. Sarvam Document AI (Sarvam Vision) as the India-native baseline

- **Why:** It is built in India for Indic documents and returns structured JSON through Extract. It costs about ₹1 per page. It shows whether a specialist OCR beats general LLMs on our real Reports, and it could serve as a pre-OCR step.
- **Conditions before any real Report goes in:** a signed DPA or a written statement of no training, plus zero retention. The default retention is 45 days.
- **Risks:** self-reported handwriting scores are much lower than Gemini's.

**Dropped:**

- **Azure OpenAI:** only gpt-4o (2024-11-20) and gpt-4.1-mini run pay-as-you-go inside India. Data Zone is APAC-wide, and modified abuse monitoring is being withdrawn for new models.
- **Vertex Claude:** not in Mumbai.
- **Bedrock Claude 5.5 models:** Global-only in India.
- **Gemini API free tier:** it trains on inputs.

**Fallback** if the `in.` profile disappears: Qwen3-VL-235B In-Region on Bedrock Mumbai.

## What the prototype should measure

1. Field-level accuracy of the extracted Findings on de-identified Reports in four groups: printed English PDFs, phone photos, handwritten prescriptions, and Hindi/Marathi Reports.
2. End-to-end latency, especially **Vertex batch turnaround in `asia-south1`**.
3. Run `GetInferenceProfile` from `ap-south-1` and confirm the `in.` destinations are only `ap-south-1` and `ap-south-2`.
4. Real token counts per Report, to replace the estimates in section 5.

## Open questions

- Will Google extend standard PayGo residency to `asia-south1`, or can we get SZPT at student scale? Either would remove the batch-only constraint.
- Sarvam's training clause in its DPA, and whether its API runs on Azure Central India.
- Whether AWS Free Tier credits (not Activate) apply to Marketplace-billed Claude on Bedrock.
