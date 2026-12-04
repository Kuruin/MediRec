# Stripping personal identifiers before LLM calls

Research for [#12](https://github.com/Kuruin/MediSynth/issues/12), feeding the MVP spec in [#13](https://github.com/Kuruin/MediSynth/issues/13) (map: [#1](https://github.com/Kuruin/MediSynth/issues/1), builds on the LLM shortlist in [#5](https://github.com/Kuruin/MediSynth/issues/5) and [`research/llm-provider.md`](https://github.com/Kuruin/MediSynth/blob/research/llm-provider/research/llm-provider.md)).
Checked on **2026-12-04**. Legal points are read from the official Gazette text. This is a student team's reading, not legal advice. Get it reviewed before real-patient go-live.

## The question

Must personal identifiers be removed before an Upload (text or image) goes to the extraction LLM, given the provider's data-use terms and the DPDP Act? If so, how, and what does it cost in extraction accuracy? What should the MVP do?

The shortlisted providers are:

- **Gemini 3.5 Flash** on Vertex AI `asia-south1` (batch).
- **Claude Sonnet 5** on Bedrock with the `in.` profile and `data_retention_mode: none`.
- **Sarvam Document AI**, which keeps data 45 days by default and has no documented no-training commitment.

## Answer in one paragraph

**De-identification is not legally required. It is one optional safeguard among several.** The DPDP Act requires a **valid contract** with the processor (s. 8(2)). It also requires **reasonable security safeguards** that cover the processor's processing (s. 8(5)). From May 2027, Rule 6 adds a contract clause on safeguards and minimum measures. Rule 6 names "masking" and "obfuscation" only as examples, next to encryption. A lab report with the name blacked out is still **personal data**, because the barcode, UHID, lab, dates and values still make the patient identifiable. So masking does not take MediSynth out of the Act or remove the need for a processor contract.

Masking a phone photo of a Hindi or Marathi report reliably is hard, because OCR is weakest on exactly these documents. It also removes fields extraction needs: the Report date, and the patient name used to check that the Upload belongs to the account. **Recommendation for the MVP:** rely on contract terms and provider configuration (India region, zero retention, no training). Add **cheap, high-precision minimisation**: strip file metadata, and mask only Aadhaar, phone and email found with validated patterns. Don't send account identifiers in prompts. Keep the name and dates in the image, and match the name server-side. Do **not** build full image redaction for the MVP. Details are in [Recommendation](#recommendation-for-the-mvp).

## 1. What DPDP requires when an LLM provider processes health data

### Status of the law (as of 2026-12-04)

- The DPDP Rules, 2025 were notified on **13 November 2025** (G.S.R. 846(E)). Rule 1(4) brings Rules 3, 5 to 16, 22 and 23, which include **Rule 6 (security) and Rule 8 (retention)**, into force **eighteen months after publication**, around **13 to 14 May 2027**. Source: [Gazette text on meity.gov.in](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf).
- The core sections of the Act, including s. 8, come into force in the same 18-month tranche. s. 44(2), which removes s. 43A of the IT Act (and with it the SPDI Rules, 2011), is also in that tranche. **Until then, the IT Act s. 43A and SPDI Rules apply.** Under those rules, "medical records and history" is sensitive personal data. Sources: [Taxmann: SPDI vs DPDP](https://www.taxmann.com/post/blog/spdi-rules-vs-dpdp-act), [Chambers: regime takes effect](https://chambers.com/articles/s-r-data-india-s-digital-personal-data-protection-regime-takes-effect).
- MeitY has **proposed shortening** the 18 months, reportedly to 12 months (mainly for Significant Data Fiduciaries) and to as little as 90 days for Rule 8(3). As of this check, **no amendment had been notified**. Sources: [Chambers: MeitY plans to cut timeline](https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs), [Mondaq: compression proposed](https://webiis08.mondaq.com/india/privacy-protection/1760380/compression-of-dpdp-enforcement-timeline-proposed-by-meity).
- **For MediSynth:** the MVP (around March 2027) is not opened to real patients (map #1). The DPDP duties take effect around the time of a real-patient pilot, so design for them now.

### What the Act says (official text: [DPDP Act 2023, meity.gov.in](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf))

- **s. 2(t):** "personal data" means *"any data about an individual who is identifiable by or in relation to such data."* The Act has **no separate "sensitive" or "health" category**. Health data is ordinary personal data under DPDP, though the processing still has to be lawful and secure.
- **s. 8(1):** the Data Fiduciary (MediSynth) stays responsible for processing done "on its behalf by a Data Processor", *"irrespective of any agreement to the contrary."* The LLM provider's terms do not move that responsibility to the provider.
- **s. 8(2):** a Fiduciary may involve a Data Processor *"only under a valid contract."* The Act gives no clause template.
- **s. 8(5):** the Fiduciary must protect personal data, *"including in respect of any processing undertaken … by a Data Processor, by taking reasonable security safeguards to prevent personal data breach."* Failing this carries a penalty of up to ₹250 crore (Schedule, item 1).
- **s. 8(7):** the Fiduciary must erase data on consent withdrawal or when the purpose is served, and *"cause its Data Processor to erase"* it.
- **s. 6(1):** consent is *"limited to such personal data as is necessary for such specified purpose."* This is the data-minimisation hook.
- **s. 16:** cross-border transfer is allowed except to countries the government blacklists. India-only processing is a **project given** (map #1), not a DPDP mandate.

### What the Rules add (Rule 6, in force around May 2027)

Rule 6(1) lists **minimum** safeguards:

- (a) *"appropriate data security measures, such as securing of personal data through encryption, obfuscation, masking or the use of virtual tokens mapped to that personal data"*
- (b) access control
- (c) logs and monitoring
- (d) backups
- (e) keeping logs **for one year**
- (f) *"appropriate provision in the contract entered into between such Data Fiduciary and such a Data Processor … for taking reasonable security safeguards"*
- (g) technical and organisational measures

Rule 8(3) separately requires the Fiduciary to keep personal data, traffic data and **processing logs for at least one year**, including processing done by a Processor. Our own logs of each LLM call (Upload id, model, time, outcome) meet this. This does **not** require the LLM provider to keep the prompt.

### What this means for an LLM call with "no training, zero retention"

| Requirement | How we meet it with the shortlisted providers |
| --- | --- |
| Valid contract (s. 8(2)) | Vertex: Google Cloud terms plus the Cloud Data Processing Addendum. Bedrock: AWS Customer Agreement plus the AWS DPA. Sarvam: a written agreement is needed (none documented). |
| Security clause in the contract (Rule 6(1)(f)) | The cloud DPAs include security commitments. Record which DPA version we accepted. |
| No training | Vertex: *"Google won't use your data to train or fine-tune any AI/ML models without your prior permission"* ([Vertex ZDR](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/vertex-ai-zero-data-retention)). Bedrock: model providers never see prompts ([Bedrock data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)). |
| Zero retention and erasure (s. 8(7)) | **Bedrock:** set `data_retention_mode: none`. Then *"no request or response data is written to durable storage by AWS or shared with the model provider"* ([Bedrock data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)). Sonnet 5 is not on the list of models that require retention ([abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)). Enforce it with an SCP or IAM condition on `DataRetentionMode`. **Vertex:** caching is on by default (kept up to 24 h). Turn it off with `disableCache: true`. Leave request-response logging off and don't use Google Search or Maps grounding. Google *"may log prompts to detect potential abuse"* unless an exception is granted ([Vertex ZDR](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/vertex-ai-zero-data-retention)). **Sarvam:** 45-day default retention ([#5](https://github.com/Kuruin/MediSynth/issues/5)). |
| Access control, logs, one-year retention of logs (Rule 6(1)(b), (c), (e), Rule 8(3)) | Our side: IAM least privilege, and one audit-log row per LLM call. |
| Data minimisation (s. 6(1)) | Send only the Upload and a fixed prompt. No account email, phone or user id in the prompt. See §3. |

**Bottom line:** with Bedrock (`in.` + `none`) or Vertex (batch in `asia-south1`, caching off), MediSynth can meet the Act by **contract plus configuration** without de-identifying. Sarvam needs a no-training, low-retention agreement first. Masking would add the most value there, because its default terms are the weakest.

## 2. Is de-identification required, or just good practice?

**Good practice, not a requirement.**

- No section of the Act or Rules requires removing identifiers before processor processing. Rule 6(1)(a) lists masking or obfuscation as examples (*"such as"*) of data security measures, alongside encryption. Encryption in transit and at rest, which both clouds provide, is also listed.
- **Masking does not create anonymous data.** A report photo with the name removed still has the lab name and address, a barcode or QR, a sample or UHID number, the referring doctor and exact dates. The patient stays *"identifiable by or in relation to such data"* (s. 2(t)). So every DPDP duty still applies to the masked image, and the processor contract is still needed.
- What masking does buy is **lower impact if a breach happens** at the processor, plus a stronger "reasonable safeguards" story under s. 8(5). It also helps if we ever use a provider with weaker terms. The README already promises *"personal identifiers are removed before text is sent to an LLM"*. Either keep that promise in its narrow form (§4) or reword the README.

## 3. Options and their accuracy cost

### What the identifier fields are for in extraction

| Field on the Upload | Needed for | If masked |
| --- | --- | --- |
| **Patient name** | Checking that the Upload belongs to the account holder. One account is one patient, and dependant profiles are out of scope (map #1), so a family member's report uploaded by mistake must be caught. | We can't detect wrong-patient Uploads. We'd have to ask the patient every time. |
| **Age and sex** | Choosing the right reference range when the report prints several (for example, Hb ranges for men and women). Also a cross-check for the name match. | Some ranges become ambiguous, which can mis-flag Findings as abnormal. |
| **Report date, sample collection date, prescription date** | Placing the Report on the **Timeline**, ordering trend points, and spotting duplicates. This is the most important non-clinical field. | The Timeline breaks. The upload time is a poor stand-in for old reports. |
| Lab or hospital name, doctor name and registration number | Provenance shown to doctors. Prescriber on prescriptions. Part of duplicate detection. | Provenance is lost. These are identifiers of the doctor or lab, not the patient. |
| Lab ID, UHID, barcode | Optional duplicate detection. | Little loss. |
| **Aadhaar, phone, email, address** | Nothing in extraction. | **No loss.** Safe to mask. |

So the identifiers extraction **needs** are the name, age, sex and dates. The ones it **never** needs are Aadhaar, phone, email and address.

### Option A: rely on contract terms alone

- **Accuracy cost: none.** The model sees the whole Upload.
- **Engineering cost: lowest.** It's configuration plus a record of which DPA we accepted.
- **Legal fit:** meets s. 8(2) and s. 8(5) with the shortlisted cloud providers, if zero retention is configured and audited.
- **Gaps:** Vertex may still log prompts for abuse monitoring. If the retention setting drifts, data is kept. Sarvam can't be used this way without a written agreement.

### Option B: Presidio on text, with Indian recognisers

[Presidio](https://github.com/data-privacy-stack/presidio) moved from `microsoft/presidio` to `data-privacy-stack/presidio`. The latest release is 2.2.366 (2026-10-27).

- **India recognisers:** Aadhaar (with a Verhoeff checksum), PAN, passport, voter ID, vehicle registration and GSTIN ([source](https://github.com/data-privacy-stack/presidio/tree/main/presidio-analyzer/presidio_analyzer/predefined_recognizers/country_specific/india)). They are **disabled by default** (`enabled: false` in `default_recognizers.yaml`), so we'd have to turn them on. The phone recogniser includes `IN` in its default regions.
- **Names:** `PERSON` comes from spaCy `en_core_web_lg`, an English model, by default ([conf/default.yaml](https://github.com/data-privacy-stack/presidio/blob/main/presidio-analyzer/presidio_analyzer/conf/default.yaml)). It has no Hindi or Marathi pipeline out of the box. Indic NER models exist, such as AI4Bharat's IndicNER with F1 above 80 on 7 of 11 languages ([Naamapadam, ACL 2023](https://aclanthology.org/2023.acl-long.582)). But they aren't wired into Presidio, and they're trained on news, not lab-report headers.
- **Measured accuracy (English clinical notes):** in a 2025 study, Presidio reached recall 0.76 to 0.80 but precision only 0.17 to 0.34. All de-identification tools over-redacted, and many false positives removed clinically relevant content ([Aghakasiri et al., arXiv 2509.14464](https://arxiv.org/abs/2509.14464)). On Indian reports we expect lower name recall, because Indian names are often missing from English gazetteers and Devanagari has no capitalisation. **That 0.2 to 0.3 of missed identifiers is why text redaction alone is not a reliable guarantee.**
- **Fit:** this only works on text. Our extraction input is an **image**, so Presidio needs an OCR step first (Option C). For digital PDFs (pdfplumber text), Presidio could redact the text layer, but the LLM still receives the page image.

### Option C: mask image regions with OCR, bounding boxes and fill

- **How:** [presidio-image-redactor](https://presidio.dataprivacystack.org/image-redactor/) runs OCR (Tesseract by default, or Azure Document Intelligence), runs the analyser on the words, and fills their bounding boxes. Its docs say it is *"still in beta and not production ready."* Azure Document Intelligence is not India-resident by default, and India-only processing is a given for the project.
- **Accuracy cost, in two directions:**
  1. **Missed identifiers (false negatives).** OCR on skewed, glare-affected phone photos and on Devanagari or handwriting is the weak link. #5 found that classical OCR trails the vision LLMs on exactly these inputs. A name that OCR can't read can't be masked.
  2. **Damaged clinical content (false positives).** Over-redaction is the documented failure mode. A date regex will also hit sample dates, and a phone regex can hit numeric results or reference ranges. Every wrong box hides a Finding from the LLM, and the extraction quietly loses it.
- **Cost:** a second OCR pipeline to run, tune and test across languages. That's significant work for 4 students before March 2027, and it adds latency to every Upload.

### Option D: crop the report header

- **Idea:** the patient block is usually at the top of a lab report, so drop the top N% of page 1.
- **Accuracy cost: high.** The header block on Indian lab reports usually holds the **collection and report dates, age and sex, sample type and referring doctor** next to the name. Cropping it loses the Timeline date and reference-range context. Layouts vary by lab. Prescriptions put the name mid-page and in handwriting. Multi-page reports repeat the header. Crop too little and the identifiers leak; crop too much and results are lost.
- **Verdict:** crude, and it fails in both directions. Not recommended.

### Option E: hybrid, with minimisation where it's cheap and contract terms for the rest

1. **Configuration:** Bedrock `in.` with `data_retention_mode: none`, enforced by an SCP. Vertex batch in `asia-south1` with caching off and no grounding. Sarvam only after a written no-training, no-retention agreement.
2. **Strip metadata** before the call. Re-encode images to drop EXIF (GPS, device). For PDFs, drop author and producer metadata and render pages to images. This has no accuracy cost.
3. **Keep account identifiers out of the prompt.** Send the Upload id only, never the account email, phone or user id. This has no accuracy cost.
4. **Optional, high-precision masking of fields extraction never needs:** Aadhaar (12 digits passing Verhoeff), Indian mobile numbers (`[6-9]\d{9}` with a +91/0 prefix or a "Mob/Ph" context word) and email. Use the OCR word boxes from the extraction spike or the vision LLM's own coordinates. Validated patterns rarely hit clinical values, so the accuracy cost is close to zero. If OCR misses one, we fall back to the contract. Do this only if the spike shows the boxes are reliable.
5. **Keep the name, age, sex and dates in the image.** The LLM returns them as structured fields. The **server** fuzzy-matches the name with the profile and asks the patient to confirm on a mismatch. Extraction output is stored in Supabase under RLS, not at the provider.

- **Accuracy cost:** about zero for steps 1 to 3. Small, and measurable in the spike, for step 4.
- **Privacy gain:** the identifiers most useful to an attacker (Aadhaar, phone, location) never leave our infrastructure.

### Comparison

| Option | Effect on extraction accuracy | Identifier coverage | Build effort | Recommended for MVP |
| --- | --- | --- | --- | --- |
| A. Contract only | None | None (relies on terms) | Very low | As the base |
| B. Presidio on text | N/A alone (input is an image). Over-redaction risk on text | Recall about 0.8 in English, lower expected for Indic | Medium | No |
| C. OCR + box masking | Medium to high: missed boxes and hidden Findings, worst on Hindi, Marathi and handwriting | Partial | High | No |
| D. Crop header | High: loses dates, age and sex | Partial and erratic | Low | No |
| **E. Hybrid** | About zero | Aadhaar, phone, email and metadata removed. Name and dates protected by contract | Low | **Yes** |

## Recommendation for the MVP

1. **Base: contract plus configuration (Option A).**
   - Accept and record the Google Cloud and AWS DPAs.
   - Set Bedrock `data_retention_mode: none` with an SCP guard.
   - Disable Vertex caching and grounding, and request the abuse-logging exception if it's offered to us.
   - Use Sarvam only after a written no-training, no-retention agreement.
2. **Add cheap minimisation (Option E, steps 2 to 4).**
   - Strip EXIF and PDF metadata.
   - Send no account identifiers in prompts.
   - Mask Aadhaar, phone and email with validated patterns, but only if the extraction spike shows the boxes are reliable.
3. **Do not mask the name, age, sex or dates.** Extraction needs them for the Timeline date, reference ranges and the wrong-patient check. Do the name match server-side after extraction.
4. **Use only synthetic or de-identified Reports in development.** Use them for the spike and for any online PayGo Vertex calls, which carry no India guarantee. This is where heavy de-identification belongs: manually redact sample reports before they enter the repo or reach a non-resident endpoint.
5. **Log every LLM call** in the audit log (Upload id, model, region, time, outcome; no content) and keep it for one year (Rule 6(1)(e), Rule 8(3)).
6. **Update the README.** Change "personal identifiers are removed before text is sent to an LLM" to describe what we actually do: Aadhaar, phone and email masked, metadata stripped, and providers bound to no-training, zero-retention, India-region terms.
7. **Revisit before the real-patient pilot.** By then Rule 6 is in force (around May 2027, or earlier if MeitY shortens the timeline). Get the processor contracts and this design reviewed by someone qualified.

## Open questions for the extraction spike

- How often do the validated Aadhaar and phone patterns hit on real (de-identified) Indian reports, and how often do they hit a clinical value by mistake?
- Can the chosen vision LLM return reliable bounding boxes for identifiers, so no separate OCR pass is needed?
- How accurate is server-side name matching against Devanagari or transliterated names on reports?

## Sources

- DPDP Rules, 2025, G.S.R. 846(E), 13 Nov 2025: [meity.gov.in PDF](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
- DPDP Act, 2023: [meity.gov.in PDF](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf)
- PIB backgrounder on the DPDP Rules (18-month phase-in): [static.pib.gov.in](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf)
- Commencement and SPDI transition: [Taxmann](https://www.taxmann.com/post/blog/spdi-rules-vs-dpdp-act), [Chambers](https://chambers.com/articles/s-r-data-india-s-digital-personal-data-protection-regime-takes-effect)
- Proposed timeline cut (not notified): [Chambers](https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs), [Mondaq](https://webiis08.mondaq.com/india/privacy-protection/1760380/compression-of-dpdp-enforcement-timeline-proposed-by-meity)
- Vertex AI zero data retention: [docs.cloud.google.com](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/vertex-ai-zero-data-retention)
- Bedrock: [data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html), [data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html), [abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html)
- Presidio: [repo](https://github.com/data-privacy-stack/presidio), [image redactor docs](https://presidio.dataprivacystack.org/image-redactor/)
- Aghakasiri et al., "Not What the Doctor Ordered", 2025: [arXiv 2509.14464](https://arxiv.org/abs/2509.14464)
- Mhaske et al., "Naamapadam", ACL 2023: [aclanthology](https://aclanthology.org/2023.acl-long.582)
- LLM shortlist: [#5](https://github.com/Kuruin/MediSynth/issues/5), [`research/llm-provider.md`](https://github.com/Kuruin/MediSynth/blob/research/llm-provider/research/llm-provider.md)
