# Can a social search result support a dated inventory?

Run `bun evaluation/treg/samples.ts` and `bun test tests/treg.test.ts`.
The [fixtures](samples.ts) use invented garden notices. They reproduce
the counts and gaps below without querying a service. No raw posts, account
details, credentials or provider receipts are distributed.

## Pilot observations

On 2026-12-19 a public NASA sample through Treg returned one successful
page per route. Facebook and Instagram used the NASA account, X used
`from:NASA`, and TikTok and YouTube searched for NASA. Keyword hits can
include other publishers. These are different sampling frames.

| Endpoint                         | Row path                             | Rows | Exact dates | Continuation       | Charge in micro-USD |
| -------------------------------- | ------------------------------------ | ---: | ----------: | ------------------ | ------------------: |
| `crawl4ai.facebook.user.posts`   | `rows[]`                             |   10 |          10 | Cursor             |                1350 |
| `crawl4ai.instagram.user.posts`  | `rows[]`                             |   12 |          12 | Partial, no cursor |                 900 |
| `tikhub.tiktok.search.videos`    | `data.search_item_list[].aweme_info` |    5 |           5 | Cursor             |                1000 |
| `getxapi.x.search.posts`         | `tweets[]`                           |   20 |          20 | Cursor after retry |                 330 |
| `crawl4ai.youtube.search.videos` | `rows[]`                             |   20 |           0 | Cursor             |                 950 |

The 67 rows cost 4530 micro-USD in promotional credit. The initial X
request returned HTTP 429 at zero cost. This single run cannot estimate
historical yield, sustained throughput or pricing at scale. No second
page or comment thread was tested. IDs were distinct within each page.

## Handoff to an offline study

Pass the decoded successful response body and matching route to
[`audit`](audit.ts). Keep transport status, endpoint, query, authorized
scope, capture time, input and output cursors, cost and source revision
with the caller. A transport failure must stay a failure. Record a retry
as a separate attempt. Check access again before following a cursor.

- Preserve native string IDs within each platform. Repeated IDs remain
  visible for reconciliation. A reply's conversation ID identifies a
  thread. Only an explicit parent ID establishes a direct reply.
- One Facebook post lacked text. Counts of comments are metrics, not
  comment records. A caption or snippet still requires body review.
- Instagram reported partial coverage even without a continuation.
  `partial: false` means no partial flag was raised. Neither flag nor
  cursor proves exhaustion of the expected source inventory.
- TikTok supplied epoch seconds. X supplied UTC dates with weekday names.
  YouTube supplied 16 relative labels and four missing dates. Resolve
  those against authoritative video details before assigning a window.
  A video title does not count as post text.

Keep results as [inventory candidates](../../docs/inventory.md) until
identity, author, revision, body, exact publication time and grant are
verified. A listing alone supplies no review or negative evidence.
Withhold comparisons until an independent expected frame and comparable
windows are established. See the [backfill guide](../../docs/backfill.md).
