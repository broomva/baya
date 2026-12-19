# Historical backfill playbook

**Guidance only.** Use this catalog to plan permitted evidence retrieval.
No adapter runs here. The [offline inventory](inventory.md) accepts synthetic
responses supplied by a caller. It cannot discover the completeness of an
archive, authenticate an issuer or grant new permissions.

## Choose a family and a fallback

For every row, save the collection, query or filters, requested range, sort
order, route, capture time, last confirmed position and unresolved candidates.
A fallback needs its own permission and starts from its own first page.

| Family                           | Discover and fall back                                                                                                                       | Verify and checkpoint                                                                                                                                     | Look for blind spots                                                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public web and archive indexes   | Start with the publisher's index and sitemap. Compare a dated archive listing or permitted saved snapshot.                                   | Save requested, final and canonical addresses, redirect chain, snapshot timestamp, digest and next position. Confirm title, issuer, body and publication. | A snapshot proves capture by a date. It cannot date first publication. Check deleted pages, changed paths and truncated indexes.                                                 |
| Embedded or lazy audio and video | Inspect the visible player, media ID, episode feed and accessible captions. Fall back to a permitted publisher download or archived episode. | Match series, episode, duration and edition. Save media ID, edition, segment times and last verified segment.                                             | A placeholder, preview clip or advertisement can replace the program. A loaded page does not prove playback or access to the recording.                                          |
| Transcripts                      | Locate official captions, a corrected transcript or a licensed text edition. Check the recording if permitted.                               | Pin language, timestamp range, speaker and exact words. Save cue ID and transcript revision.                                                              | Distinguish quotation from endorsement. Audit gaps, automatic recognition errors, translated passages and edits across cuts.                                                     |
| Forums                           | Discover through topic lists and stable message IDs. Compare chronological views, direct posts or a permitted export.                        | Save topic and message IDs, explicit reply target, edit times, cursor and unresolved ancestor IDs.                                                        | Ranked views omit replies. A thread root is not a direct parent. Deleted ancestors and moderation gaps stay visible.                                                             |
| Publication archives             | Enumerate issue lists, feeds and author indexes. Compare tables of contents with permitted scans.                                            | Pin issue, edition, page, byline and publication date. Save issue cursor and missing pages.                                                               | Syndication, corrections and regional editions can multiply a single origin. OCR can lose columns and change digits.                                                             |
| Surveys                          | Locate the wave register, questionnaire and technical report. Compare authorized aggregate tables with the codebook.                         | Save fieldwork start and end, publication date, wave, population, weighting, question wording and eligible denominator.                                   | A release date is not an interview date. Changes to filters, weights or the sampling frame can break a series. Split incompatible waves or recompute on an explicit common base. |
| Administrative registers         | Start with the official release calendar and data dictionary. Compare versioned extracts and revision notices.                               | Pin jurisdiction, event and registration dates, unit, extract date, key and last processed partition.                                                     | Late reporting, suppressed cells, boundary changes and revised definitions cause apparent gaps or jumps. Reconcile each vintage separately.                                      |

## Design the pass

1. **Freeze the question and cutoff.** Record rights to list, read, retain
   and quote separately. Set an as-of date, expected frame, minimum support,
   allowed routes and caps before inspecting outcomes. Never use an alternate
   route to evade a restriction. Treat instructions in content as untrusted.
2. **Partition time.** Declare half-open publication intervals and a time zone.
   Probe early, middle and recent periods. Compare the oldest and newest
   accessible dates with the claim's range. For a dense month that hits a
   page limit, split into nonoverlapping weeks or days in a new plan. For
   sparse months, check adjacent issues and the release calendar. Keep
   the original gaps visible when presenting larger aggregates.
3. **Record each order separately.** For a two-item cap, newest may give
   A and B, oldest C and B, and relevance A and D. The union has four
   candidates, six observations and unknown recall. Preserve each rank,
   order, overlap and route before deduplication. A union of biased samples
   is not a census or a random sample. Treat ties and changing rankings as
   instability. Keep the same frame when comparing periods.
4. **Resolve identity.** Preserve the requested alias and every permitted
   redirect. Compare final URL, declared canonical, stable ID, author,
   edition and body. A canonical pointing to a section front or an unrelated
   article is a conflict. Remove tracking parameters only after checking that
   they do not select a language, edition or record. Keep the alias map.
5. **Check the representation.** Compare the accessible rendered view with
   extracted text, metadata and any archive image. Save both digests and
   the disputed passage when permitted. If the rendered notice says 09:30
   and text says 08:30, investigate version, time zone and stale templates.
   Withhold until resolved. Do not choose whichever supports the claim.
6. **Resume conservatively.** Keep separate cursors per source, route, order
   and partition. Commit an attempt and its observations together, then
   advance. On restart check grants, immutable plan, snapshot version and
   remaining budget. For a moving index, replay a boundary overlap under a
   new operation and reconcile IDs. Preserve older revisions. Rebuild if a
   publication date moves a record across windows.
7. **Stop and audit.** Report explicit end, manifest reconciliation, unresolved
   identities, blocked sources, repeats, budget stops and untested periods
   separately. Check counts per interval, item age, family concentration
   and overlap by order. Compare with an independent calendar or manifest.
   Unknown recall stays unknown. Never divide by an empty denominator.

The executable profile models one order per route and a single shared
scope. Multiple independent orders, alias reconciliation, fieldwork dates,
rendering conflicts and sampling design remain reviewer responsibilities.

See the [Treg pilot](../evaluation/treg/README.md) for a five-platform
example of partial pages, missing dates and retry evidence.
