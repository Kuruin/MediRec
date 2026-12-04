# Job queue

Research for issue #9 (map: #1). Checked 2026-12-04. Builds on #7 (Python + FastAPI async, psycopg 3, one package `apps/api` with an API entry point and a worker entry point, deployed twice), #8 (Supabase in `ap-south-1`; free projects pause after a week idle), #2 (MVP core and extended scope) and #16 (email through Amazon SES Mumbai). Hosting is still open in #10, so the hosting assumptions are listed in section 6. Prices are in USD and change often; re-check them before spending money.

## Question

Which background-job mechanism should run Upload processing, given Python/FastAPI and Supabase Mumbai? Compare ARQ + Redis, Celery, Dramatiq, Postgres-backed queues inside Supabase (pgmq / Supabase Queues + pg_cron, procrastinate, a plain `SKIP LOCKED` table) and managed services (Google Cloud Tasks, Inngest, Trigger.dev). Cover retries, idempotency, scheduling, async Python, India residency of queued payloads, free-tier cost, extra moving parts, ARQ's maintenance status and how the worker is woken.

### The jobs

| Job | Tier | Shape |
|---|---|---|
| Process an Upload (LLM vision call, seconds to a minute) | core | Must retry on transient errors (LLM 429/5xx, timeouts) and be idempotent: running it twice must not create duplicate Reports or Findings |
| Email reminders from prescriptions | extended | Scheduled: a periodic sweep ("what is due in the next N minutes?") then send via SES |
| Inbound WhatsApp message | extended | Meta's webhook must get HTTP 200; Meta retries failures "for up to 7 days" and warns that retries "can result in duplicate webhook notifications" ([Meta webhooks](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks)). So: acknowledge fast, dedupe on the WhatsApp message ID, enqueue the real work |

Volume is tiny (a demo with tens to hundreds of Uploads), so throughput is not a criterion. Simplicity, residency and free-tier fit are.

## TL;DR

- **ARQ is in maintenance-only mode.** Its README says "arq is in maintenance only mode", and issue #510 (Oct 2025) says the maintainers will fix critical security issues but "don't expect work on new fixes" ([arq README](https://github.com/python-arq/arq), [arq #510](https://github.com/python-arq/arq/issues/510)). It still ships releases (0.28.0 on 2026-04-16 added Python 3.14). It also **does not retry on ordinary exceptions**: only `Retry`, `RetryJob` and cancellation are retried; anything else marks the job failed (`arq/worker.py`, `run_job`).
- **Upstash does have Mumbai (`ap-south-1`)** ([Upstash regions](https://upstash.com/docs/redis/features/globaldatabase)), but its free tier is 500K commands/month ([Upstash pricing](https://upstash.com/pricing/redis)) and an idle ARQ worker polls every 0.5 s by default (`poll_delay=0.5`), which is roughly 5 million polls a month. ARQ + Upstash free does not fit without tuning, and it adds a second data store holding patient job payloads.
- **Celery** has no native `async def` tasks (only third-party forks/plugins), and **Dramatiq** needs RabbitMQ or Redis plus an external scheduler (it recommends APScheduler). Both add a broker for no gain at our size.
- **Postgres-backed queues fit best.** The queue lives in the Supabase database that is already in Mumbai, so queued payloads never leave India, there is no new service, and enqueueing can share a transaction with the database write that creates the Upload.
- **Managed services:** Google Cloud Tasks has `asia-south1` (Mumbai) and `asia-south2` (Delhi) ([Cloud Tasks locations](https://docs.cloud.google.com/tasks/docs/locations)) and is a good push-based option if hosting ends up on Cloud Run. **Inngest** runs in the US (AWS us-east-2 and Ashburn, Virginia) ([Inngest security](https://www.inngest.com/docs/learn/security)) and **Trigger.dev** runs in us-east-1, us-west-2 and eu-central-1 ([Trigger.dev changelog, 2026-07-13](https://trigger.dev/changelog/us-west-2)); neither offers India, so both are out for patient payloads.
- **Recommendation: procrastinate on the Supabase Postgres database**, run by the `apps/api` worker entry point as an always-on async process. It has async workers, per-task retry strategies with exponential backoff, cron-style periodic tasks, queueing locks for dedupe and LISTEN/NOTIFY wake-ups. Make each job idempotent in our own schema regardless of the queue. If #10 picks scale-to-zero hosting, switch the wake-up to push (Cloud Tasks Mumbai, or pg_cron + pg_net calling the worker) as described in section 6.

## 1. Comparison

| Option | Retries | Idempotency help | Scheduling | Async Python | Where queued payloads live | Free-tier fit | Extra moving parts | Worker wake-up |
|---|---|---|---|---|---|---|---|---|
| **ARQ + Redis (Upstash)** | `max_tries` (default 5), but **only** when the job raises `Retry`/`RetryJob` or is cancelled; other exceptions fail the job (`arq/worker.py`) | `_job_id` stops the same job being enqueued again until it finishes and its result expires; docs warn "Jobs may be called more than once!" ([arq docs](https://arq-docs.helpmanual.io/)) | Built-in `cron_jobs`, unique per scheduled time across workers ([arq docs](https://arq-docs.helpmanual.io/)) | Native asyncio | Redis. Upstash lists Mumbai `ap-south-1` ([Upstash regions](https://upstash.com/docs/redis/features/globaldatabase)) | Upstash free: 1 DB, 500K commands/month, 250 MB; then $0.20 per 100K commands ([Upstash pricing](https://upstash.com/pricing/redis)). Default 0.5 s polling alone is about 5.2M commands/month | Redis service + account; a second store of health data to secure | Always-on worker polling Redis |
| **Celery** | `Task.retry` / `autoretry_for`; FAQ warns a raised exception "is still acknowledged" and recommends `acks_late` only for idempotent tasks ([Celery FAQ](https://docs.celeryq.dev/en/stable/faq.html)) | None built in | Celery beat (a separate process) | **No native `async def` tasks** in Celery 5.7 (Nov 2026); async needs third-party `celery-asyncio`/`acelery` ([celery-asyncio](https://pypi.org/project/celery-asyncio/)) | Broker (Redis/RabbitMQ) | Needs a hosted broker | Broker + beat process | Always-on worker |
| **Dramatiq** (2.2.1, Sep 2026) | Retries middleware with exponential backoff, on by default | None built in | **None**: docs recommend APScheduler ([Dramatiq cookbook](https://dramatiq.io/cookbook.html)) | `async def` actors via the optional AsyncIO middleware ([Dramatiq cookbook](https://dramatiq.io/cookbook.html)) | Broker (RabbitMQ or Redis) | Needs a hosted broker | Broker + scheduler | Always-on worker |
| **pgmq / Supabase Queues + Supabase Cron** | No retry policy: a read message reappears after its visibility timeout (`vt`); `read_ct` counts reads so you write your own max-attempts/dead-letter logic ([pgmq](https://github.com/pgmq/pgmq)) | "Exactly once to a consumer within a customizable visibility window" ([Supabase Queues](https://supabase.com/docs/guides/queues)) | Supabase Cron (pg_cron), "every second to once a year"; Supabase suggests at most 8 concurrent jobs, each under 10 minutes ([Supabase Cron](https://supabase.com/docs/guides/cron)) | Any client (SQL functions); `pgmq-py` exists | Supabase Postgres, Mumbai | Inside the existing free project | None new (extensions) | Consumer polls `pgmq.read()`; or pg_cron + HTTP request pushes to the worker |
| **procrastinate** (3.12.0, 2026-11-19) | `retry=N`, or `RetryStrategy(max_attempts, wait, exponential_wait, retry_exceptions)` per task ([procrastinate retries](https://procrastinate.readthedocs.io/en/stable/howto/advanced/retry.html)) | `queueing_lock` (refuse a second queued job with the same key) and `lock` (run jobs with the same key one at a time) | `@app.periodic(cron=...)` periodic tasks ([procrastinate docs](https://procrastinate.readthedocs.io/en/stable/)) | Async-first: "the recommended way to use it"; psycopg 3 connector ([procrastinate docs](https://procrastinate.readthedocs.io/en/stable/)) | Supabase Postgres, Mumbai | Inside the existing free project | None new (a Python library plus its tables) | Always-on worker; LISTEN/NOTIFY on by default (`listen_notify=True`) with a 5 s polling fallback (`procrastinate/worker.py`) |
| **Plain `SKIP LOCKED` table** | Whatever we write | Whatever we write | pg_cron or our own loop | Yes (psycopg 3) | Supabase Postgres, Mumbai | Free | None new, but more of our own code | Our own polling or LISTEN/NOTIFY |
| **Google Cloud Tasks** | Per-queue retry config with backoff | Named tasks dedupe | Schedule time per task; Cloud Scheduler for cron | Push over HTTP to any endpoint (so any language) | `asia-south1` Mumbai / `asia-south2` Delhi ([Cloud Tasks locations](https://docs.cloud.google.com/tasks/docs/locations)) | Free monthly allowance (about 1M operations a month per Google's pricing page, which did not render for us; check [Cloud Tasks pricing](https://cloud.google.com/tasks/pricing)) | GCP project, service account, OIDC auth on the worker endpoint | **Push**: HTTP request wakes a scale-to-zero service |
| **Inngest** | Step retries built in | Event IDs dedupe | Cron functions | Python SDK | **US only** (AWS us-east-2 and Ashburn, Virginia) ([Inngest security](https://www.inngest.com/docs/learn/security)) | Free: 50k executions/month, 5 concurrent steps; Pro from $99/month ([Inngest pricing](https://www.inngest.com/pricing)) | SaaS account | Push (calls our endpoint) |
| **Trigger.dev** | Built in | Idempotency keys | Up to 10 schedules on free | Tasks are TypeScript; Python only as scripts via a build extension ([Trigger.dev pricing](https://trigger.dev/pricing)) | us-east-1, us-west-2, eu-central-1; **no India** ([changelog](https://trigger.dev/changelog/us-west-2)) | Free: $5 compute credit/month, 20 concurrent runs, 1-day logs ([Trigger.dev pricing](https://trigger.dev/pricing)) | SaaS account, TS runtime | Runs on their machines |

## 2. ARQ in detail

- **Maintenance status.** The README now opens with "In maintenance only mode" pointing at issue #510, opened 2025-10-18 by the maintainer: the Pydantic team doesn't "have time right now to put significant effort into arq", will "continue to fix critical security issues", and will not archive the repo, "but don't expect work on new fixes" ([arq #510](https://github.com/python-arq/arq/issues/510)). Releases continue at a slow pace: 0.27.0 (2026-02-02) and 0.28.0 (2026-04-16, Python 3.14 support); no commits since 2026-04-16 (checked through the GitHub API). For a project that must keep running until at least March 2027 this is usable but a risk with no upside over a maintained alternative.
- **Retry semantics.** In `Worker.run_job`, an exception is retried only if it is `Retry`, `RetryJob` or `asyncio.CancelledError`; otherwise it is logged as failed and finished (`arq/worker.py`, lines ~610-634 at 0.28.0). We would have to wrap every LLM call to convert transient errors into `Retry(defer=...)`. Default `max_tries=5`, `job_timeout=300`, `keep_result=3600`.
- **Upstash and Mumbai.** Upstash lists "Mumbai, India (ap-south-1)" among supported AWS regions and lets the user pick "a single primary region" ([Upstash regions](https://upstash.com/docs/redis/features/globaldatabase)). The page does not say explicitly that the free tier lets you pick the primary region; it does say the free tier allows global databases with at most one read region. Confirm in the console that the primary (and any replica) is `ap-south-1` only.
- **Command budget.** ARQ's worker polls the queue every `poll_delay` (default 0.5 s) (`arq/worker.py`). Two polls a second is about 5.2 million a month, ten times the 500K free commands ([Upstash pricing](https://upstash.com/pricing/redis)), before counting health checks, cron and actual jobs. Raising `poll_delay` to 10 s brings idle polling to about 260K/month but adds up to 10 s latency. Pay-as-you-go at $0.20 per 100K would be about $10/month at the default. Workable, but it is a cost and a knob that Postgres options do not have.

## 3. Postgres-backed queues in Supabase

All three variants keep job payloads in the Supabase database in `ap-south-1`, which #8 already approved, and add nothing to deploy. They also give **transactional enqueue**: the row for the Upload and its processing job are committed together, so there is never an Upload without a job or a job for an Upload that was rolled back. Redis and managed queues cannot offer that.

**pgmq / Supabase Queues.** Supabase Queues is "a Postgres-native durable Message Queue system with guaranteed delivery built on the pgmq database extension" ([Supabase Queues](https://supabase.com/docs/guides/queues)). The API is `send` (with optional delay), `read` (with visibility timeout `vt`), `delete`, `archive` and `pop`; unacknowledged messages reappear after `vt`, and `read_ct` shows how many times each was read ([pgmq](https://github.com/pgmq/pgmq)). It is a message queue, not a task framework: retries with backoff, max attempts, dead-letter handling and the worker loop are ours to write. Its strength is when the producer is SQL itself (triggers, pg_cron).

**procrastinate.** A Python task queue that uses PostgreSQL 13+ "to store task definitions, manage locks and dispatch tasks", async-first, with retries, periodic tasks and locks ([procrastinate docs](https://procrastinate.readthedocs.io/en/stable/)). Actively maintained (3.11.0 on 2026-11-10, 3.12.0 on 2026-11-19, about 1.5k GitHub stars). Notes for our setup:
- It needs its own tables and functions. Add procrastinate's schema SQL as a Supabase CLI migration (the single source of truth for schema per #7), and put it in its own schema, not `public`, so PostgREST does not expose it.
- LISTEN/NOTIFY needs a session connection. Supabase's direct connection and session-mode pooler (port 5432) support LISTEN/NOTIFY; transaction mode (6543) does not ([Supabase connecting](https://supabase.com/docs/guides/database/connecting-to-postgres)). Direct connections are IPv6 unless you buy the IPv4 add-on, so from an IPv4-only host use the session pooler. If NOTIFY is unavailable, the worker still finds jobs by polling every 5 s.
- Its docs say the authors "were not really involved" in production deployments and ask for reports, so expect to read source when something is unclear.

**Plain `SKIP LOCKED` table.** A `jobs` table polled with `SELECT ... FOR UPDATE SKIP LOCKED` is about 100 lines and has no dependencies, but we would be re-implementing retries, backoff, scheduling, stuck-job recovery and locks that procrastinate already has and tests.

## 4. Idempotency and retries (needed whatever we pick)

Every option here delivers at least once (ARQ: "Jobs may be called more than once!"; pgmq: redelivery after `vt`; procrastinate: retries; Meta: duplicate webhooks). So idempotency belongs in our schema, not the queue:

- **Upload processing:** give the Upload a status column (`pending` → `processing` → `done`/`failed`) and an attempt counter. The job takes the Upload ID only (no file bytes or health data in the payload). Write all Reports and Findings for an Upload in **one transaction** that first deletes anything already derived from that Upload (or upserts on a deterministic key such as Upload ID + Report index), then sets `done`. A crash mid-job leaves nothing half-written; a rerun replaces rather than duplicates. Use procrastinate's `queueing_lock=f"upload:{id}"` so a double click cannot queue two jobs.
- **Retries:** retry only transient failures (timeouts, 429, 5xx) with exponential backoff, for example `RetryStrategy(max_attempts=5, exponential_wait=5, retry_exceptions={...})`. Treat a bad extraction (the LLM returned invalid JSON twice) as a permanent failure shown to the Patient, not something to retry forever. Note procrastinate retries indefinitely if `retry=True` without `max_attempts` ([procrastinate retries](https://procrastinate.readthedocs.io/en/stable/howto/advanced/retry.html)).
- **Timeouts:** set an explicit HTTP timeout on the LLM call (say 120 s) so a hung call fails and retries.
- **Reminders:** record each send in a `reminder_sends` table with a unique key (reminder ID + due date). The periodic sweep inserts first and only sends when the insert succeeded, so overlapping sweeps or retries do not double-send. Per #16, reminders carry no medication names.
- **WhatsApp:** the FastAPI webhook verifies the signature, inserts the WhatsApp message ID into a table with a unique constraint, enqueues a job in the same transaction, and returns 200 at once. A duplicate delivery hits the unique constraint and is acknowledged without a second job.

## 5. Scheduling

- **procrastinate:** `@app.periodic(cron="*/5 * * * *")` on a task that sweeps due reminders. Periodic deferral runs inside the worker, so it needs the worker running.
- **Supabase Cron (pg_cron):** runs inside the database whether or not our worker is up, from every second to once a year ([Supabase Cron](https://supabase.com/docs/guides/cron)). It can insert a job row (or call `procrastinate`'s defer function) or make an HTTP request to wake a worker. Useful for scale-to-zero hosting, and also for the scheduled ping #8 needs against the free-tier pause.
- **ARQ:** `cron_jobs`. **Celery:** beat. **Dramatiq:** none (APScheduler). **Cloud Tasks:** per-task schedule time, plus Cloud Scheduler for cron.

On the free-tier pause from #8: we did not find Supabase documentation saying whether a worker's regular queries count as activity, so keep the explicit scheduled ping rather than relying on the worker's polling.

## 6. How the worker is woken, and the hosting assumptions (#10)

This is the choice that depends on #10.

- **If hosting gives us an always-on process** (a VM such as an EC2/Lightsail instance in Mumbai or Oracle Cloud Free in Mumbai/Hyderabad, a Render/Railway-style background worker, or a container with min instances 1): run `procrastinate worker` from `apps/api` as the second deployment from #7. It wakes on NOTIFY within milliseconds and falls back to 5 s polling. This is the recommended setup.
- **If hosting is scale-to-zero** (Cloud Run with min instances 0, serverless functions): a long-lived worker would be shut down. Two push options keep the same job code:
  - **Cloud Tasks in `asia-south1`**: the API creates a task that POSTs `{upload_id}` to an authenticated worker endpoint; Cloud Tasks handles retries and backoff. Payloads (just IDs) stay in Mumbai. Natural if #10 chooses Cloud Run in Mumbai; adds a GCP project and service-account auth.
  - **pg_cron + HTTP request** (Supabase Cron can "make an HTTP request" ([Supabase Cron](https://supabase.com/docs/guides/cron))): a cron job every minute checks for pending jobs and pings the worker endpoint, which then drains the procrastinate queue (`run_worker_async(wait=False)`) before exiting. Up to a minute of latency, no new service.
  - In both cases the request must stay open for the whole LLM call (up to about a minute), so the host's request timeout must allow it.
- **Connection type:** the worker needs a session-capable connection for LISTEN/NOTIFY (direct, IPv6 or the paid IPv4 add-on; or the session pooler on 5432). If #10 picks an IPv4-only host, use the session pooler.
- **Residency:** whatever #10 picks, the worker reads health data (the Upload file) and calls the LLM, so it must itself run in India. The queue choice does not change that requirement; it only ensures the queue adds no non-India hop.

## 7. Moving parts

| Option | New services to run or sign up for |
|---|---|
| procrastinate / pgmq / `SKIP LOCKED` | 0 (worker process already planned in #7) |
| Cloud Tasks | 1 (GCP project + queue + IAM) |
| ARQ + Upstash | 1 (Redis account, credentials, second store of health-adjacent data) |
| Dramatiq | 1-2 (broker + APScheduler process or in-worker scheduler) |
| Celery | 2 (broker + beat) |
| Inngest / Trigger.dev | 1 SaaS, but rejected on residency |

## Recommendation

**Use procrastinate on the existing Supabase Postgres (Mumbai), run by the `apps/api` worker entry point as an always-on async worker.**

- It keeps queued payloads in the database #8 already approved for India, adds no service, and allows enqueueing in the same transaction as the Upload row.
- It covers all three jobs: Upload processing with `RetryStrategy` (bounded, exponential, transient exceptions only) and a `queueing_lock` per Upload; reminders with a periodic task; WhatsApp by enqueueing from the webhook after a unique-insert dedupe.
- Idempotency lives in our schema (status column, one-transaction writes, unique keys for sends and WhatsApp message IDs), so the design survives a later change of queue.
- Keep job payloads to IDs only.
- Drop ARQ: it is maintenance-only, it does not retry ordinary exceptions, and Upstash free does not cover its default polling. Its Mumbai region is not enough to outweigh that. Drop Celery (no native async, two extra processes), Dramatiq (broker plus external scheduler) and Inngest/Trigger.dev (no India region).
- **Fallback depending on #10:** if hosting is scale-to-zero, keep procrastinate as the store and wake the worker by push. Use Cloud Tasks `asia-south1` if we are on GCP; otherwise use a pg_cron HTTP ping. If procrastinate proves awkward (for example with LISTEN/NOTIFY through the pooler), pgmq via Supabase Queues plus a short worker loop is the next step, still with no new service.
- Update the README stack (which currently says ARQ) when the ADR is written.

## Sources

- arq: [README](https://github.com/python-arq/arq), [issue #510](https://github.com/python-arq/arq/issues/510), [docs](https://arq-docs.helpmanual.io/), `arq/worker.py` at v0.28.0 (read through the GitHub API), releases via `gh release list -R python-arq/arq`
- Upstash: [regions / global database](https://upstash.com/docs/redis/features/globaldatabase), [Redis pricing](https://upstash.com/pricing/redis)
- Celery: [FAQ](https://docs.celeryq.dev/en/stable/faq.html), [celery-asyncio fork](https://pypi.org/project/celery-asyncio/), release v5.7.0 (2026-11-05) via `gh release list -R celery/celery`
- Dramatiq: [cookbook](https://dramatiq.io/cookbook.html), release v2.2.1 (2026-09-02) via `gh release list -R Bogdanp/dramatiq`
- Supabase: [Queues](https://supabase.com/docs/guides/queues), [Cron](https://supabase.com/docs/guides/cron), [Connecting to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)
- pgmq: [README](https://github.com/pgmq/pgmq)
- procrastinate: [docs](https://procrastinate.readthedocs.io/en/stable/), [retry how-to](https://procrastinate.readthedocs.io/en/stable/howto/advanced/retry.html), `procrastinate/worker.py` and `procrastinate/tasks.py` (GitHub), releases via `gh release list -R procrastinate-org/procrastinate`
- Google Cloud Tasks: [locations](https://docs.cloud.google.com/tasks/docs/locations), [pricing](https://cloud.google.com/tasks/pricing) (did not render; free allowance not verified)
- Inngest: [security](https://www.inngest.com/docs/learn/security), [pricing](https://www.inngest.com/pricing)
- Trigger.dev: [pricing](https://trigger.dev/pricing), [US West region changelog](https://trigger.dev/changelog/us-west-2)
- Meta: [WhatsApp Cloud API webhooks](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks)
