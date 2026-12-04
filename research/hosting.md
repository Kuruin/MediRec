# Hosting for web, API and workers

Research for issue #10 (map: #1). Checked 2026-12-04. Builds on #7 (Python/FastAPI, one package deployed twice as API and worker; all patient data goes through FastAPI), #8 (Supabase in `ap-south-1`), #5 (LLM shortlist: Vertex `asia-south1` batch, Bedrock `in.` profile, Sarvam), #16 (SES Mumbai) and #2 (MVP scope, including a WhatsApp webhook and scheduled reminders in MVP extended). The job-queue choice (#9) is being researched in parallel; section 6 lists which conclusions depend on it. Prices are USD, exclude tax, and change often.

## Question

Where do the Next.js web app, the FastAPI API and the worker run, for the MVP (free tiers plus credits, no real patients, due about March 2027) and on the later path to real patients in India? Candidates: Vercel `bom1`, Railway, Render, Fly.io `bom`, Google Cloud Run `asia-south1`, AWS Mumbai (App Runner, ECS Fargate, Lambda), Azure Central India.

## TL;DR

- **Three of the candidates have no India region and drop out for anything that touches patient data:** Railway (nearest is Singapore), Render (nearest is Singapore) and **Fly.io, whose region list no longer includes `bom`** ([Railway regions](https://docs.railway.com/reference/deployment-regions); [Render regions](https://render.com/docs/regions); [Fly.io regions](https://docs.fly.io/reference/regions)).
- **AWS App Runner is closed to new customers.** AWS now points new users to **ECS Express Mode** (Fargate + an Application Load Balancer, no extra charge beyond the resources) ([App Runner availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)).
- **Vercel `bom1` runs the function code in Mumbai, but Vercel does not promise that nothing leaves India.** Routing Middleware runs in all regions, runtime-log storage location is not documented, and Vercel's compliance page says it "may transfer data to and in the United States". The Hobby plan is also limited to "personal or non-commercial use" ([Vercel compliance](https://vercel.com/docs/security/compliance); [function regions](https://vercel.com/docs/functions/configuring-functions/region); [Vercel terms §4](https://vercel.com/legal/terms)). Fine for the web app **if patient data never passes through it** (browser calls FastAPI directly).
- **Cloud Run `asia-south1` is the best fit for API and worker in the MVP.** Mumbai is a Tier 1 (cheapest) region, the request-based free tier (2M requests, 180k vCPU-s, 360k GiB-s per month) applies, services scale to zero, the default `*.run.app` URL is public HTTPS with a valid certificate (enough for the WhatsApp webhook), Secret Manager is built in, and GitHub Actions deploys keylessly via OIDC. Catch: **custom-domain mapping is not available in `asia-south1`**, so a custom API domain needs a load balancer later ([Cloud Run locations](https://docs.cloud.google.com/run/docs/locations); [free tier](https://docs.cloud.google.com/free/docs/free-cloud-features); [domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains)).
- **AWS Mumbai (ECS Express Mode or Lambda) is the strong alternative**, and the better one if the extraction prototype picks Claude on Bedrock and AWS Activate credits arrive. Supabase runs on AWS `ap-south-1`, and Supabase PrivateLink exists only on AWS (Team/Enterprise plans). Downside: an ALB is always billed, so there is no true scale-to-zero for ECS.
- **The worker's shape depends on #9.** A push queue (Cloud Tasks or Pub/Sub on GCP, SQS on AWS) lets the worker be a scale-to-zero HTTP service. ARQ on Redis needs an always-on worker plus a Redis in India, which is the most expensive combination and breaks the free tier.
- **Recommendation:** MVP = Next.js on Vercel Hobby (functions pinned to `bom1`, no patient data through it) + API and worker on Cloud Run `asia-south1` from one image + Cloud Scheduler for reminders and the Supabase keep-alive. Go-live = stay on Cloud Run (it is already production hosting), add a regional external load balancer for a custom domain, and move the web app to Vercel Pro or to Cloud Run. Keep everything in containers so the AWS route stays a one-week switch. Details in section 7.

## 1. Comparison

| Platform | India region | Free tier / credits | Scale-to-zero, cold starts, long jobs | Secrets, private path to Supabase | Public HTTPS (WhatsApp webhook) | Cron | GitHub Actions |
|---|---|---|---|---|---|---|---|
| **Vercel** | `bom1` = AWS `ap-south-1` Mumbai ([regions](https://vercel.com/docs/regions)). Default is `iad1`; Hobby allows one function region ([function regions](https://vercel.com/docs/functions/configuring-functions/region)) | Hobby free: 1M invocations, 4 active CPU-hours, 360 GB-hrs memory per month. **Non-commercial only.** Pro $20 per developer seat/month ([Hobby](https://vercel.com/docs/plans/hobby); [terms](https://vercel.com/legal/terms)) | Functions, max 300 s on Hobby, up to 800 s on Pro ([Hobby](https://vercel.com/docs/plans/hobby)). Not a place for a Python worker | Encrypted env vars. Private networking (Secure Compute) is Enterprise only ([compliance](https://vercel.com/docs/security/compliance)) | Yes | Hobby: **once a day**, ±59 min. Pro: per minute ([cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing)) | Native Git integration, or `vercel` CLI |
| **Railway** | **No.** US West, US East, Amsterdam, Singapore ([regions](https://docs.railway.com/reference/deployment-regions)) | Free plan: $5 usage/month, 1 project, 3 services, services sleep. Hobby $5/month ([pricing](https://docs.railway.com/reference/pricing/free-trial)) | Always-on on Hobby | Env vars; private network `*.railway.internal` between services ([private networking](https://docs.railway.com/reference/private-networking)) | Yes | Min 5 min apart, not minute-accurate ([cron](https://docs.railway.com/reference/cron-jobs)) | Git auto-deploy |
| **Render** | **No.** Oregon, Ohio, Virginia, Frankfurt, Singapore ([regions](https://render.com/docs/regions)) | Free web services only; **background workers and cron are not free**; free Postgres expires after 30 days ([free](https://render.com/docs/free)) | Free web services spin down after 15 min; spin-up takes about a minute ([free](https://render.com/docs/free)) | Env vars, private network | Yes | Paid only | Git auto-deploy |
| **Fly.io** | **No.** `bom` is not in the current region list; nearest is `sin` ([regions](https://docs.fly.io/reference/regions)) | Free plan: $1 credit without a card, $5/month usage with a card, max 3 Machines ([pricing](https://docs.fly.io/about/pricing)) | Machines can auto-stop | Fly secrets, private 6PN network | Yes | Machine schedules only | `flyctl` in Actions |
| **Cloud Run `asia-south1`** | Yes, Mumbai, **Tier 1** pricing (Delhi `asia-south2` is Tier 2) ([locations](https://docs.cloud.google.com/run/docs/locations)) | Request-based: 2M requests, 180k vCPU-s, 360k GiB-s per month per billing account ([free tier](https://docs.cloud.google.com/free/docs/free-cloud-features)). $300 trial credit for 90 days ([same](https://docs.cloud.google.com/free/docs/free-cloud-features)). Google for Startups Start tier $2,000 (see `research/llm-provider.md`) | Services scale to zero; cold starts are seconds for a Python image and can be removed with min instances (idle min instances bill at a lower rate) ([min instances](https://docs.cloud.google.com/run/docs/configuring/min-instances)). Request timeout up to 60 min ([timeout](https://docs.cloud.google.com/run/docs/configuring/request-timeout)). Jobs up to 168 h ([jobs](https://docs.cloud.google.com/run/docs/create-jobs)). Worker pools for always-on pull workers, manual scaling ([worker pools](https://docs.cloud.google.com/run/docs/deploy-worker-pools)) | Secret Manager as env vars or mounted files ([secrets](https://docs.cloud.google.com/run/docs/configuring/services/secrets)). No private path to Supabase (PrivateLink is AWS-only); use TLS to the Supavisor pooler | Yes: `*.run.app` with a Google-managed cert. **Custom-domain mapping not offered in `asia-south1`** (preview, other regions only); use a load balancer ([domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains)) | Cloud Scheduler → HTTP endpoint or Cloud Run job ([Scheduler](https://docs.cloud.google.com/scheduler/docs/overview)) | Keyless OIDC (Workload Identity Federation) ([GitHub docs](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-google-cloud-platform)) |
| **AWS App Runner** | Mumbai, but **closed to new customers** ([availability change](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)) | n/a | n/a | n/a | n/a | n/a | n/a |
| **AWS ECS Express Mode (Fargate)** | Yes, in every region with ECS and Fargate ([Express Mode](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/express-service-overview.html)) | No standing free tier for Fargate. New accounts: $100 + up to $100 credits, 6-month free plan ([AWS Free Tier](https://aws.amazon.com/free/)). Activate credits if granted | **No scale-to-zero** in practice: min 1 task plus an ALB at about $0.0225/h + LCUs (US East rate) ([ELB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/)), plus $0.005/h per public IPv4 ([IPv4 pricing](https://docs.aws.amazon.com/vpc/latest/ipam/pricing.html)). Fargate ARM about $0.032/vCPU-h, $0.0036/GB-h (US East) ([Fargate pricing](https://aws.amazon.com/fargate/pricing/)). No cold starts, no time limit | Secrets Manager / SSM. **Supabase PrivateLink (VPC Lattice) is AWS-only, same region, Team/Enterprise plans** ([PrivateLink](https://supabase.com/docs/guides/platform/privatelink)) | Yes, ALB with ACM cert, custom domain supported | EventBridge Scheduler | Official `amazon-ecs-deploy-express-service` action with OIDC ([migration guide](https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html)) |
| **AWS Lambda** | Yes, Mumbai | Always-free monthly allowance on Lambda (not re-verified on the current Free Tier page) | Scale-to-zero, cold starts. Timeout up to **1,800 s (30 min)** ([timeout](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html)). Fits SQS-triggered workers | Secrets Manager; same PrivateLink story as ECS | Function URL or API Gateway | EventBridge Scheduler | OIDC + SAM/CDK |
| **Azure Container Apps, Central India** | Yes, Central India (Pune) has 3 availability zones; South India (Chennai) and India South Central (Hyderabad) also exist ([Azure regions](https://learn.microsoft.com/en-us/azure/reliability/regions-list)) | Consumption plan: 180k vCPU-s, 360k GiB-s, 2M requests per month free ([billing](https://learn.microsoft.com/en-us/azure/container-apps/billing)). Azure for Students $100 for 12 months, no card ([students](https://azure.microsoft.com/en-us/free/students)) | Apps scale to zero; Jobs (manual, cron, event-driven via KEDA) ([jobs](https://learn.microsoft.com/en-us/azure/container-apps/jobs)) | Container Apps secrets / Key Vault; no private path to Supabase | Yes | Scheduled jobs (cron, UTC) ([jobs](https://learn.microsoft.com/en-us/azure/container-apps/jobs)) | `azure/login` with OIDC |

## 2. The web app: does Vercel `bom1` keep data in India?

Partly. With `"regions": ["bom1"]`, Vercel Functions (server components, route handlers, server actions) execute in AWS Mumbai ([function regions](https://vercel.com/docs/functions/configuring-functions/region)). But:

- **Routing Middleware (Next.js `middleware`/`proxy`) is deployed to all regions regardless of the region setting** ([function regions](https://vercel.com/docs/functions/configuring-functions/region)). Any request body or cookie it reads is processed wherever the user's request lands.
- **TLS is terminated in "the Vercel region the request is routed to"**, after a global PoP ([regions](https://vercel.com/docs/regions)). For Indian users that should be `bom1`, but it is not a guarantee.
- **Where runtime logs are stored is not documented**, and Vercel "may transfer data to and in the United States and anywhere else in the world where Vercel or its service providers maintain data processing operations" ([compliance](https://vercel.com/docs/security/compliance)).
- **Hobby is for "personal or non-commercial use" only** ([terms §4](https://vercel.com/legal/terms)). A student MVP not open to the public fits; a live product for real patients does not.

**Design consequence (cheap, and it removes the question):** Next.js already holds no patient data at rest (#7). Also keep patient data out of Vercel *in transit*: patient screens fetch from FastAPI **in the browser** (Supabase JWT in the `Authorization` header, CORS allow-list on the API), and server components render only the shell, marketing pages and non-sensitive data. Do not put PII in middleware, URLs or `console.log`. Then Vercel serves code, not health data, and its residency gaps stop mattering. Uploads already go browser → Supabase Storage directly (#7).

If a later decision needs server-rendered patient pages, run Next.js in India on infrastructure we control: `output: "standalone"` in a container on Cloud Run `asia-south1` (or ECS). That is the same container pipeline as the API.

## 3. API and worker

### Connecting to Supabase from any host

- Supabase direct connections are **IPv6-only** on Free/Pro; the Supavisor pooler is IPv4 on all plans ([connecting](https://supabase.com/docs/guides/database/connecting-to-postgres)). Cloud Run, Lambda and most PaaS egress over IPv4, so use the **pooler**: session mode (5432) for the long-lived worker, transaction mode (6543) for the scale-to-zero API. With transaction mode, disable prepared statements (psycopg 3: `prepare_threshold=None`). The RLS-as-user pattern from #8 (`SET LOCAL ROLE authenticated` + `set_config(..., true)`) is transaction-scoped, so it works through the transaction pooler.
- **Network restrictions** (IP allow-list) apply to pooled and direct connections, not to the HTTPS APIs (Auth, Storage, PostgREST) ([network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)). Cloud Run egress IPs are ephemeral unless you add Cloud NAT, which the docs warn can add 30 s+ cold starts with Direct VPC egress ([Direct VPC](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)). For the MVP, rely on TLS + a strong DB password in Secret Manager; add NAT and an allow-list at go-live.
- **A truly private path exists only on AWS:** Supabase PrivateLink, same region, Team or Enterprise plan ([PrivateLink](https://supabase.com/docs/guides/platform/privatelink)). That is a go-live consideration, not an MVP one.
- **Free-tier pause:** Supabase Free pauses after a week idle (#8). A Cloud Scheduler job hitting a FastAPI `/health/db` endpoint daily keeps it awake.

### Cloud Run shape

- **API:** a Cloud Run service, request-based billing, `min-instances=0` during development and `1` during the demo window (idle min instances bill at the reduced idle rate ([min instances](https://docs.cloud.google.com/run/docs/configuring/min-instances))).
- **Worker:** same image, different entry point. The right Cloud Run resource depends on #9 (section 6): a push-triggered service (scale to zero, 60 min request limit), a job (up to 168 h), or a worker pool (always on).
- **WhatsApp webhook:** Meta requires HTTPS with a valid certificate, rejects self-signed certs, sends a `GET` with `hub.challenge` to verify, expects `200 OK` on every event and retries for up to 36 hours, so handlers must be idempotent; validate `X-Hub-Signature-256` ([Meta webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started)). The `*.run.app` URL qualifies. The webhook handler should only verify, store and enqueue, then return 200 quickly; the worker does the extraction.
- **Custom domain:** not available via domain mapping in `asia-south1` ([domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains)). For the MVP, call the API at its `run.app` URL. At go-live, front it with a load balancer and a managed certificate. A *regional* external Application Load Balancer in `asia-south1` keeps TLS termination in India; the *global* one, which Google recommends, terminates at Google's edge. Treat this as a go-live task and confirm regional LB support for serverless NEGs then.
- **Cost if something must stay always on:** instance-based billing charges the whole instance lifetime; snapshots of the pricing page show about $0.000018 per vCPU-second for Tier 1, i.e. roughly $47/month for one always-on vCPU before memory (Google's pricing page did not render for us; check [Cloud Run pricing](https://cloud.google.com/run/pricing) before committing). The instance-based free tier is 240k vCPU-s, about 67 vCPU-hours a month, so an always-on worker leaves the free tier within days.

### AWS shape (the alternative)

- **ECS Express Mode** in `ap-south-1`: one call creates a Fargate service, an ALB with TLS, autoscaling and a URL; you pay only for those resources ([Express Mode](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/express-service-overview.html)). Rough always-on floor at US-East rates: ALB about $16/month + public IPv4s about $3.65 each + a 0.25 vCPU / 0.5 GB ARM task about $7/month (Mumbai rates are slightly higher). Express Mode shares one ALB across services with the same networking, so API + worker do not pay for two. Credits cover this easily; the free tier does not.
- **Lambda** is the scale-to-zero AWS option: SQS-triggered worker (30 min timeout fits one-minute LLM calls), the API via a function URL using a FastAPI adapter, EventBridge Scheduler for reminders. It adds packaging work (container-image Lambdas, adapter) that Cloud Run does not need.
- **Why AWS might win later:** Supabase runs on AWS `ap-south-1`, so same-region latency is lowest and PrivateLink becomes possible; SES (#16) and Bedrock `in.` (#5) are already AWS. The team will have an AWS account anyway for SES.

## 4. Co-locating with the LLM cloud

It matters less than it looks.

- **Latency:** an LLM call takes up to a minute; the hop between GCP Mumbai and AWS Mumbai is milliseconds. Irrelevant.
- **Residency:** Cloud Run `asia-south1` and AWS `ap-south-1` are both Mumbai. Either can call either LLM without data leaving India, as long as the LLM endpoint itself is India-resident (#5: Vertex batch in `asia-south1`, or Bedrock `in.`).
- **Credentials:** this is the real difference. On the same cloud, the workload identity (Cloud Run service account → Vertex; ECS task role → Bedrock) needs no stored keys. Cross-cloud, store a scoped key in the secret manager, or federate (AWS accepts Google-signed identity tokens via `AssumeRoleWithWebIdentity`). Manageable either way.
- **Credits:** one credit pool is simpler. Google for Startups covers Gemini and Cloud Run; AWS Activate covers Bedrock third-party models and Fargate (#5).
- **Vertex batch:** batch jobs read from and write to Cloud Storage in the same region, so if Gemini wins, a GCP project and bucket in `asia-south1` exist anyway, and hosting there means one fewer cross-cloud credential.

So: if the extraction prototype picks **Gemini**, Cloud Run is clearly right. If it picks **Claude on Bedrock**, Cloud Run still works (federated or key-based Bedrock access), but ECS Express Mode or Lambda becomes equally reasonable, especially once Activate credits land. Hosting does not need to wait for #5's prototype if everything ships as one container image.

## 5. Reminders and other cron

| Need | MVP choice | Notes |
|---|---|---|
| Medication/follow-up reminder sweep (MVP extended) | Cloud Scheduler → authenticated `POST /internal/reminders/run` on the API (or a Cloud Run job) every 15 min | The handler enqueues SES sends; emails carry no medication names (#16) |
| Supabase keep-alive | Cloud Scheduler daily | Only while on Supabase Free |
| Vertex batch result polling (if Gemini batch) | Cloud Scheduler every few minutes, or Pub/Sub notification | Depends on #5 prototype |

Vercel Hobby cron is once per day with ±59 min precision, so it cannot run reminders ([cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing)). An alternative that keeps scheduling inside the database is Supabase `pg_cron` + `pg_net` calling the API, which is host-neutral if we ever move. Cloud Scheduler includes a small number of free jobs per billing account (3 per Google's pricing page historically; not re-verified, page did not render), which covers these three jobs.

## 6. What depends on the queue decision (#9)

| If #9 picks | Worker on Cloud Run | Worker on AWS | Free-tier fit |
|---|---|---|---|
| **A push queue** (Cloud Tasks / Pub/Sub push on GCP; SQS → Lambda on AWS) | A second Cloud Run service from the same image, request-based billing, scale to zero. Cloud Tasks HTTP handlers allow up to 30 min with OIDC auth and retries ([Cloud Tasks](https://docs.cloud.google.com/tasks/docs/creating-http-target-tasks)) | Lambda on SQS | **Best.** Pays only per extraction |
| **A Postgres-backed queue** (jobs table in Supabase with `SKIP LOCKED`, e.g. Procrastinate) | Needs a long-lived poller: worker pool or min-instance service, always billed. Or poll from a Cloud Scheduler-triggered job every minute | ECS task (min 1) | OK on credits. No extra infrastructure; data stays in Supabase |
| **ARQ on Redis** (the README's current assumption) | Long-lived worker (always billed) **plus a Redis in India**. Memorystore is not free; Upstash lists AWS and GCP but its pricing page does not confirm a Mumbai region ([Upstash pricing](https://upstash.com/docs/redis/overall/pricing)) | ECS task + ElastiCache, or Upstash if it offers Mumbai | **Worst.** Two always-on pieces, and Redis residency must be checked |

This report assumes the worker is triggered per Upload and that one extraction finishes in well under 30 minutes (#5 measured about a minute per online call). Vertex **batch** turnaround may be minutes to hours (#5); in that case the worker submits the batch and a scheduled poller collects results, so no request ever waits on it.

## 7. Recommendation

**MVP (now to March 2027):**

1. **Web:** Vercel Hobby, functions pinned to `bom1`. No patient data through Vercel: patient views fetch from FastAPI in the browser. No PII in middleware or logs.
2. **API:** Cloud Run service in `asia-south1`, built by GitHub Actions with Workload Identity Federation, secrets in Secret Manager, Supavisor transaction-mode connection. `min-instances=0`, raised to 1 for the demo.
3. **Worker:** the same image as a second Cloud Run service, triggered by push (Cloud Tasks) if #9 allows it; otherwise a worker pool. Avoid adding Redis unless #9 has a strong reason.
4. **Cron:** Cloud Scheduler for reminders, the Supabase keep-alive and any batch polling.
5. **WhatsApp:** webhook on the API's `run.app` URL; verify the signature, store, enqueue, return 200.
6. **Credits:** apply for Google for Startups (Start tier) now; until it lands, the $300 trial and the free tier cover this. The AWS account (needed for SES anyway) is the fallback host.
7. **Write a Dockerfile, not platform config.** One image with two entry points keeps Cloud Run, ECS and Azure Container Apps interchangeable.

**Go-live path (after the MVP):**

1. **API and worker stay on Cloud Run `asia-south1`.** It is already production hosting, so "moving to production" is configuration, not a migration: a regional external load balancer with a managed cert for `api.<domain>`, Cloud NAT with a static IP plus Supabase network restrictions, min instances ≥ 1, budgets and alerts, log retention checked (Cloud Logging buckets can be pinned to a region).
2. **Web:** upgrade to Vercel Pro ($20 per developer seat/month) to satisfy the commercial-use terms, keeping patient data off Vercel. If DPDP review wants zero non-India processors on the request path, move Next.js to a standalone container on Cloud Run in the same pipeline.
3. **Switch to AWS Mumbai instead if** the prototype picks Claude on Bedrock and Activate credits arrive, **or** we need Supabase PrivateLink (Team plan). Then: ECS Express Mode for API + worker (or Lambda + SQS), EventBridge Scheduler, Secrets Manager. With a container-first build this is about a week of work, mainly infrastructure-as-code and DNS.

**Rejected:** Railway, Render and Fly.io (no India region; Fly no longer lists `bom`). App Runner (closed to new customers). Azure Container Apps Central India is technically equivalent to Cloud Run (same free grant, cron and event jobs), but it brings no LLM co-location after #5 dropped Azure OpenAI and only $100 of student credit; keep it as a third option.

## 8. Open questions

- #9: push queue, Postgres queue or ARQ (section 6).
- #5 prototype: Gemini (favours Cloud Run) or Claude on Bedrock (makes AWS equally good).
- Confirm on the live pricing pages: Cloud Run Tier 1 rates and worker-pool pricing, Cloud Scheduler free jobs, Lambda's always-free allowance under the 2025 Free Tier, Mumbai ALB and Fargate rates.
- Whether a regional external Application Load Balancer in `asia-south1` supports Cloud Run serverless NEGs (needed for a custom domain with India-only TLS termination).
- Whether Upstash offers a Mumbai region, only if #9 picks Redis.
