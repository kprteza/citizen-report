# X posting rules

Cost control: default `X_POST_INCLUDE_MAP_LINKS=0` — location via **attached map image**
(~$0.015/post). URLs in tweet text cost ~$0.20/post.

## Common pattern

1. **Suspected** — first qualifying report: region label from geo (prefecture/municipality),
   optional vetted citizen photo, copy mentions anonymous tip when a photo is included.
2. **Confirmed** — after correlation: OSM map image (and road route for biker gangs).
   Supporting citizen photos may attach when locally screened (see below).
3. **Thread reply** — some types send **one** follow-up reply on correlation instead of a
   second top-level post. Root `social_post_id` is stored on the origin report.

## Per issue type

| Type | First report | Correlation (2+) |
|------|--------------|------------------|
| `illegal_garbage_dumping` | No post | Map + confirmed count |
| `noise_nuisance` | No post | Map + confirmed count |
| `biker_gang` | No post | **Road route** map A→B (OSRM snap to nearest road) |
| `accident` | Suspected **if photo** | Map if no earlier post, or 2nd report without photo on 1st |
| `barbecue_without_following_rules` | Same as accident | Same as accident |
| `bear_sighting` | Suspected (photo optional) | **One reply** e.g. “あと3件の目撃” |
| `arson` | Suspected | **One confirmation reply** with map |

## @-mentions (police and officials)

**Not wired into posting** — implementation lives in `service/src/infrastructure/police/`
(`postMentions.ts`, `japanPoliceDirectory.ts`) for future go-live. Posts never include
`@` handles today.

While `X_POST_TESTING=1` (default in `.env.docker`): `[testing]` prefix, fake poster,
no live tweets.

## Citizen photos

- Never post raw photos without screening.
- **Phase 1:** server posts map only; citizen photo attachment gated behind
  `POST_USER_PHOTOS=1` after mobile on-device screening ships.
- Mobile should run OSS NSFW/violence classifiers before upload (planned).

## Configuration

Rules live in `service/config/issue-types.json` → `posting` block, interpreted by
`service/src/domain/postingPolicy.ts`.

## Biker gang routing

Reports may be acoustic (reporter not on the route). Map uses **OSRM driving** geometry
between the two observation points snapped to the road network, not a straight line.
