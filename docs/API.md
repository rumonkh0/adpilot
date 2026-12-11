# AdPilot — API Contract

> Place at `docs/API.md`. This is the **contract**: written before the code, enforced by contract tests. The generated Swagger (`/docs`) must match it.
> Companions: `docs/ARCHITECTURE.md` (design), `docs/DATA_MODEL.md` (tables).
> Agents (Antigravity): implement controllers and zod schemas to match this file. If you must deviate, stop and ask.

---

## 1. Conventions

### 1.1 Base
- Base URL: `/api/v1`
- Content type: `application/json; charset=utf-8`
- OpenAPI/Swagger UI: `/docs`
- Versioning: breaking changes go to `/api/v2`. Additive changes (new optional fields) are allowed in `v1`.

### 1.2 Authentication & Roles
- **Admin Login (`POST /auth/setup`, `/auth/login`, `/auth/refresh`, `/auth/logout`):** Email + scrypt-hashed password authentication issuing signed HS256 JWT access tokens (`Authorization: Bearer <accessToken>`) and revocable SHA-256 hashed refresh tokens backed by `auth_sessions`. Role model starts with `ADMIN` (`@Roles('ADMIN')`), ready for future multi-role expansion.
- **Static API Token (`Authorization: Bearer <API_TOKEN>`):** Optional service/demo bearer token (`AUTH_ALLOW_STATIC_API_TOKEN=true` default). Set `AUTH_ALLOW_STATIC_API_TOKEN=false` in production to enforce user JWT login on all protected routes.
- **`X-Actor: <name>`:** Used only for static `API_TOKEN` requests; authenticated `USER_JWT` requests automatically override `actor` with the verified user email and stamp `actorUserId` / `createdByUserId` / `approvedByUserId`.
- Missing, expired, revoked, or invalid token → `401 AUTH_REQUIRED`; insufficient role → `403 PERMISSION_DENIED`.

### 1.3 Request ID
Every response carries `x-request-id`. Send your own `x-request-id` to propagate it; otherwise one is generated. It appears in logs, `audit_log`, `api_call_log`, and error bodies.

### 1.4 Common query parameters (analytics + list endpoints)

| Param | Type | Notes |
|---|---|---|
| `from`, `to` | `YYYY-MM-DD` | Inclusive, account-local days. Default: last 30 days ending yesterday |
| `platform` | `GOOGLE` \| `META` | Omit for both |
| `accountId` | uuid | Omit for all accounts |
| `campaignId` | uuid | Filter to a specific campaign |
| `adGroupId` | uuid | Filter to a specific Google Ad Group / Meta Ad Set |
| `compareTo` | `none` \| `previous` | `previous` = the equal-length period immediately before |
| `limit` | int (1–200, default 50) | Tables only |
| `cursor` | string | Opaque, from the previous `nextCursor` |
| `sort`, `order` | field name, `asc`\|`desc` | Per-endpoint allowed fields |

### 1.5 Data formats

| Kind | Format | Example |
|---|---|---|
| Money | **string** micros + sibling `currency` | `"costMicros": "1250000", "currency": "USD"` |
| Decimals (conversions) | string | `"conversions": "12.5000"` |
| Ratios (CTR, ROAS, shares) | JSON number | `"ctr": 0.0213, "roas": 3.4` |
| Counts | integer | `"clicks": 1840` |
| Date | `YYYY-MM-DD` | `"2026-11-29"` |
| Timestamp | ISO 8601 UTC | `"2026-11-30T08:15:00.000Z"` |
| IDs | uuid string (internal) | `externalId` is the platform id |

Money is **never** a JSON number. 1 currency unit = 1,000,000 micros.

### 1.6 Pagination
Table endpoints return:
```json
{ "data": [ ... ], "nextCursor": "eyJpZCI6...", "total": null }
```
`nextCursor` is `null` on the last page. Aggregate endpoints (overview, cross-channel) return a single object and are not paginated.

### 1.7 Errors
All errors use this shape:
```json
{
  "code": "GUARDRAIL_BLOCKED",
  "message": "Daily budget 80.00 USD exceeds the maximum 50.00 USD for this account.",
  "details": { "rule": "maxDailyBudget", "limitMicros": "50000000", "actualMicros": "80000000" },
  "requestId": "6f1d0a7e-..."
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/query failed schema validation. `details.issues[]` lists `{path, message}` |
| 401 | `AUTH_REQUIRED` | Missing or invalid token |
| 403 | `PERMISSION_DENIED` | Platform scope/role missing (message names it, e.g. "Meta: ads_management") |
| 404 | `NOT_FOUND` | Entity doesn't exist |
| 409 | `VERSION_CONFLICT` | Draft `version` is stale |
| 409 | `INVALID_STATE` | Transition not allowed from the draft's current status (or sync already running) |
| 422 | `GUARDRAIL_BLOCKED` | A guardrail refused the operation (also audited as `BLOCKED`) |
| 422 | `PLATFORM_VALIDATION_FAILED` | Platform's validate-only call rejected the payload |
| 422 | `NOT_SUPPORTED` | Feature not available on that platform (e.g., search terms on Meta) |
| 422 | `CURRENCY_MISMATCH` | Cross-account aggregation attempted across different currencies |
| 429 | `RATE_LIMITED` | Platform or API rate limit. Includes `Retry-After` |
| 502 | `PLATFORM_ERROR` | Upstream error after retries |
| 503 | `CONNECTION_UNAVAILABLE` | Connection `EXPIRED`/`FAILED`/circuit open |
| 500 | `INTERNAL_ERROR` | Unexpected. Always includes `requestId` |

### 1.8 Idempotency
`POST /drafts/:id/publish` and `/activate` are idempotent per draft: repeating them returns the existing result instead of creating a second campaign. Concurrent edits are protected by `version`.

---

## 2. Analytics (Google Ads, Meta Ads & Cross-Channel)

All analytics read from the database only. Aggregate totals are computed at **campaign level** (`entityType = 'CAMPAIGN'`) unless drilling down into a lower level to avoid double-counting.

### 2.1 `GET /analytics/overview`

Query: common params (§1.4).

```json
{
  "period": { "from": "2026-11-01", "to": "2026-11-29" },
  "compareTo": { "from": "2026-10-03", "to": "2026-10-31" },
  "currency": "USD",
  "totals": {
    "costMicros": "12500000000",
    "impressions": 2840000,
    "clicks": 61200,
    "ctr": 0.0215,
    "cpcMicros": "204000",
    "conversions": "1480.0000",
    "conversionValueMicros": "46200000000",
    "roas": 3.7,
    "cpaMicros": "8445000"
  },
  "deltaPct": { "costMicros": 8.2, "clicks": 5.1, "conversions": 11.4, "roas": 2.9 },
  "byPlatform": [
    { "platform": "GOOGLE", "costMicros": "7100000000", "impressions": 1520000, "clicks": 38100, "conversions": "910.0000", "conversionValueMicros": "29100000000", "roas": 4.1, "cpaMicros": "7802197" },
    { "platform": "META",   "costMicros": "5400000000", "impressions": 1320000, "clicks": 23100, "conversions": "570.0000", "conversionValueMicros": "17100000000", "roas": 3.2, "cpaMicros": "9473684" }
  ],
  "sparklines": {
    "costMicros": [ { "date": "2026-11-01", "value": "410000000" } ],
    "conversions": [ { "date": "2026-11-01", "value": "48.0000" } ]
  },
  "pacing": {
    "monthBudgetMicros": "15000000000",
    "spentMicros": "12500000000",
    "expectedMicros": "14500000000",
    "status": "UNDER"
  },
  "topCampaigns": [ { "campaignId": "uuid", "name": "Brand - Search", "platform": "GOOGLE", "roas": 6.2 } ],
  "bottomCampaigns": [ { "campaignId": "uuid", "name": "Prospecting - Reels", "platform": "META", "roas": 0.9 } ],
  "alerts": { "open": 4, "critical": 1 }
}
```
`pacing.status`: `UNDER` | `ON_TRACK` | `OVER`. `previous` period fields are omitted when `compareTo=none`.

### 2.2 `GET /analytics/timeseries`

Daily trend data for any main chart across Overview, Google Ads, Meta Ads, or entity drill-down views.
Extra query: `entityType` (`CAMPAIGN` default | `AD_GROUP` | `AD` | `KEYWORD`), `entityId` (optional uuid), `groupBy` (`none` default | `platform`).

```json
{
  "period": { "from": "2026-11-01", "to": "2026-11-29" },
  "currency": "USD",
  "series": [
    {
      "date": "2026-11-01",
      "platform": null,
      "costMicros": "410000000",
      "impressions": 94000,
      "clicks": 2100,
      "ctr": 0.0223,
      "cpcMicros": "195238",
      "conversions": "48.0000",
      "conversionValueMicros": "1520000000",
      "roas": 3.71,
      "cpaMicros": "8541666",
      "reach": 71000,
      "frequency": 1.32,
      "impressionShare": 0.68,
      "lostIsBudget": 0.21,
      "lostIsRank": 0.11
    }
  ],
  "previousSeries": [],
  "annotations": [
    { "id": "uuid", "date": "2026-11-12", "text": "Eid sale starts", "platform": null }
  ]
}
```

### 2.2.1 `GET /analytics/entities/:type/:id`

Returns detail and historical performance for one Google or Meta ad (`AD`) or ad
group (`AD_GROUP`, a Meta ad set). Use the local entity UUID. The response includes
the advertiser and hierarchy, selected period, currency, daily series, and period
totals. Pass `from`, `to`, and `compareTo=previous|none`. An optional platform,
account, campaign, or ad-group scope must match the entity.

A missing reporting period has `totals: null` and an empty daily series. Reported
zeros remain zero. CPA is null when there are no conversions. Ad and group
rows in `/analytics/campaigns` expose `hasMetrics` to distinguish a missing period
from reported zeros. When using
`/analytics/timeseries` with `adGroupId`, the default grain is the group itself.
Pass `entityType=AD` to aggregate daily ad rows from that group. Device, placement,
and other dimensional breakdowns remain available at campaign level.

### 2.3 `GET /analytics/campaigns`

Multi-level drill-down table supporting both Google Ads and Meta Ads hierarchies.
Extra query:
- `level` = `campaign` (default) | `ad_group` | `ad` | `keyword` (Google only)
- `status` = `ACTIVE` | `PAUSED` | `REMOVED` | `ARCHIVED` | `PENDING_REVIEW` | `DISAPPROVED`
- `parentId` = parent uuid (`campaignId` when `level=ad_group|keyword`, `adGroupId` when `level=ad`)
- `q` = search substring by name/keyword text
- `sort` ∈ `costMicros|clicks|impressions|conversions|roas|ctr|cpcMicros|cpaMicros|impressionShare|frequency|qualityScore`

```json
{
  "data": [
    {
      "id": "uuid",
      "externalId": "1234567890",
      "platform": "GOOGLE",
      "accountId": "uuid",
      "parentId": null,
      "name": "Brand - Search",
      "status": "ACTIVE",
      "level": "campaign",
      "currency": "USD",
      "dailyBudgetMicros": "25000000",
      "objective": "SALES",
      "channelType": "SEARCH",
      "biddingStrategy": "MAXIMIZE_CONVERSIONS",
      "learningStatus": null,
      "quality": null,
      "metrics": {
        "costMicros": "2100000000", "impressions": 310000, "clicks": 14200,
        "ctr": 0.0458, "cpcMicros": "147887", "conversions": "610.0000",
        "conversionValueMicros": "13000000000", "roas": 6.2, "cpaMicros": "3442622",
        "impressionShare": 0.71, "lostIsBudget": 0.18, "lostIsRank": 0.11,
        "reach": null, "frequency": null,
        "videoViews3s": null, "thruPlays": null
      },
      "deltaPct": { "costMicros": 4.0, "roas": -1.2 }
    }
  ],
  "nextCursor": null
}
```
Level-specific fields returned on items:
- **`level=ad_group`**: includes `dailyBudgetMicros`, `bidAmountMicros`, `learningStatus` (Meta: `LEARNING` | `LEARNING_LIMITED` | `ACTIVE`), and `targeting`.
- **`level=ad`**: includes `creativeId`, `disapprovalReason`, Meta `quality` object (`{ qualityRanking, engagementRanking, conversionRanking }`), and video metrics (`videoViews3s`, `thruPlays`, `videoP25`, `videoP50`, `videoP75`, `videoP100`).
- **`level=keyword`** (Google only; returns `422 NOT_SUPPORTED` if `platform=META`): includes `matchType`, `avgCpcMicros`, and `quality` object (`{ qualityScore, expectedCtr, adRelevance, landingPageExperience }`).

### 2.4 `GET /analytics/breakdown`

Extra query: `type` (required) = `device|placement|age_gender|country|region|hour_of_day|day_of_week|hour_x_day|network`; `metric` = `costMicros|clicks|conversions|roas` (default `costMicros`).

```json
{
  "type": "hour_x_day",
  "metric": "conversions",
  "currency": "USD",
  "rows": [
    { "value": "mon|14", "costMicros": "52000000", "impressions": 9100, "clicks": 310,
      "ctr": 0.0341, "conversions": "14.0000", "conversionValueMicros": "420000000", "roas": 8.1 }
  ]
}
```
Breakdown `value` formats are defined in `DATA_MODEL.md` §4.3.

### 2.5 `GET /analytics/search-terms` (Google)

Extra query: `wasteOnly` (bool), `minCostMicros` (default `5000000`), `campaignId`, `adGroupId`, `q` (substring). On `platform=META` → `422 NOT_SUPPORTED`.

```json
{
  "data": [
    {
      "term": "free ad templates",
      "campaignId": "uuid",
      "adGroupId": "uuid",
      "matchType": "BROAD",
      "costMicros": "38000000",
      "impressions": 1900,
      "clicks": 74,
      "conversions": "0.0000",
      "isWaste": true,
      "suggestedNegative": { "text": "free", "matchType": "PHRASE" }
    }
  ],
  "summary": { "wastedCostMicros": "910000000", "wasteSharePct": 7.3 },
  "nextCursor": null
}
```

### 2.6 `GET /analytics/quality-score` (Google)

Summarizes Google Keyword Quality Score health and component bottlenecks (`expectedCtr`, `adRelevance`, `landingPageExperience`). On `platform=META` → `422 NOT_SUPPORTED`.

```json
{
  "spendWeightedQualityScore": 6.8,
  "distribution": [
    { "score": 3, "keywordCount": 14, "costMicros": "420000000" },
    { "score": 8, "keywordCount": 62, "costMicros": "1950000000" }
  ],
  "componentBreakdown": {
    "expectedCtr": { "BELOW_AVERAGE": 18, "AVERAGE": 45, "ABOVE_AVERAGE": 37 },
    "adRelevance": { "BELOW_AVERAGE": 9, "AVERAGE": 41, "ABOVE_AVERAGE": 50 },
    "landingPageExperience": { "BELOW_AVERAGE": 22, "AVERAGE": 48, "ABOVE_AVERAGE": 30 }
  },
  "lowScoreKeywords": [
    {
      "keywordId": "uuid", "adGroupId": "uuid", "campaignId": "uuid",
      "text": "cheap crm software", "matchType": "BROAD", "qualityScore": 3,
      "expectedCtr": "BELOW_AVERAGE", "adRelevance": "AVERAGE", "landingPageExperience": "BELOW_AVERAGE",
      "costMicros": "185000000", "conversions": "1.0000"
    }
  ]
}
```

### 2.7 `GET /analytics/auction-insights` (Google)

Returns competitor auction overlap for Google campaigns (`auction_insights` table). On `platform=META` → `422 NOT_SUPPORTED`.

```json
{
  "data": [
    {
      "competitorDomain": "competitor-a.com",
      "impressionShare": 0.54,
      "overlapRate": 0.48,
      "outrankingShare": 0.39
    }
  ]
}
```

### 2.8 `GET /analytics/creatives`

Creative performance, Meta video retention funnel (`3s → ThruPlay → P25 → P50 → P75 → P100`), and Google RSA asset performance labels (`BEST | GOOD | LOW`).
Extra query: `type` (`RSA | PMAX_ASSET_GROUP | IMAGE | VIDEO | CAROUSEL`).

```json
{
  "data": [
    {
      "creativeId": "uuid",
      "platform": "META",
      "type": "VIDEO",
      "name": "Reel - Summer Hook v2",
      "headline": "Summer Collection",
      "callToAction": "SHOP_NOW",
      "thumbnailUrl": "https://...",
      "adCount": 2,
      "currency": "USD",
      "metrics": {
        "costMicros": "840000000", "impressions": 420000, "clicks": 6800,
        "ctr": 0.0162, "conversions": "92.0000", "conversionValueMicros": "2760000000",
        "roas": 3.29, "frequency": 3.8
      },
      "videoFunnel": {
        "views3s": 168000, "hookRate": 0.40,
        "thruPlays": 63000, "holdRate": 0.15,
        "p25": 120000, "p50": 84000, "p75": 52000, "p100": 31000
      },
      "assets": null
    }
  ],
  "nextCursor": null
}
```

### 2.9 `GET /analytics/creative-fatigue`

Query: common + `minSeverity`. Detection: rising `frequency` and falling CTR over a trailing window.

```json
{
  "data": [
    {
      "creativeId": "uuid",
      "adId": "uuid",
      "name": "Reel - Summer Hook v2",
      "platform": "META",
      "severity": "WARNING",
      "windowDays": 14,
      "frequency": { "start": 1.9, "end": 4.6 },
      "ctr": { "start": 0.021, "end": 0.011 },
      "estimatedWasteMicros": "210000000",
      "recommendation": "Rotate in a new creative variation."
    }
  ]
}
```

### 2.10 `GET /analytics/cross-channel`

```json
{
  "period": { "from": "2026-11-01", "to": "2026-11-29" },
  "currency": "USD",
  "blended": {
    "revenueMicros": "51000000000",
    "spendMicros": "12500000000",
    "mer": 4.08,
    "newCustomers": 1120,
    "ncacMicros": "11160000"
  },
  "platformClaimed": {
    "conversions": "1480.0000",
    "actualOrders": 1315,
    "overClaimPct": 12.5
  },
  "channelMix": [
    { "platform": "GOOGLE", "spendSharePct": 56.8, "revenueSharePct": 61.0 },
    { "platform": "META",   "spendSharePct": 43.2, "revenueSharePct": 39.0 }
  ],
  "marginal": [
    {
      "campaignId": "uuid", "name": "Prospecting - Reels", "platform": "META",
      "averageRoas": 2.1, "marginalRoas": 0.7, "curveFit": { "r2": 0.88 }
    }
  ],
  "discrepancies": [
    { "date": "2026-11-12", "type": "DOUBLE_CLAIM", "orders": 41, "note": "Both platforms claimed the same orders" }
  ]
}
```
Multi-currency workspaces normalize ad spend, order revenue, and profits via `exchange_rates` into `WORKSPACE_CURRENCY`. If a required FX rate pair is not configured → `422 CURRENCY_MISMATCH` (see `DATA_MODEL.md` §5.4).

### 2.11 `POST /analytics/budget-simulator`

Body:
```json
{
  "period": { "from": "2026-10-01", "to": "2026-10-31" },
  "shifts": [ { "from": { "platform": "META" }, "to": { "platform": "GOOGLE" }, "percent": 20 } ]
}
```
Rules: `percent` 1–100. Optional `campaignId` inside `from`/`to` for campaign-level shifts.

Response:
```json
{
  "currency": "USD",
  "baseline":  { "spendMicros": "12500000000", "revenueMicros": "46200000000" },
  "scenario":  { "spendMicros": "12500000000", "revenueMicros": "48100000000" },
  "delta":     { "revenueMicros": "1900000000", "revenuePct": 4.1 },
  "assumptions": [ "Diminishing-returns curves fitted per campaign (see marginal ROAS)." ],
  "confidence": "MEDIUM"
}
```
Read-only. Never changes any budget.

---

## 3. Campaign, Ad Group/Ad Set, Ad, Creative & Keyword Management

Every platform mutation follows the golden write pipeline: **Validate → Guardrail Check → Execute (PAUSED-first for creations) → Audit Log (`before`/`after`)**.

### 3.1 Draft State Machine
```
DRAFT → VALIDATED → (PENDING_APPROVAL → APPROVED) → PUBLISHING → PUBLISHED → ACTIVATED
   └────────┴────────────────┴────────────────────────┴──► REJECTED | FAILED
```
`PUBLISHING` is the atomic claim state while calling the platform adapter; `PUBLISHED` = exists on the platform, **still PAUSED** (or executed for `BUDGET_CHANGE` / `STATUS_CHANGE`). Invalid transitions → `409 INVALID_STATE`.

### 3.2 `POST /drafts` → `201`

Supports creating a full campaign hierarchy (`kind: "CAMPAIGN"`), adding an Ad Group / Meta Ad Set to an existing campaign (`kind: "AD_GROUP"`), adding an Ad (`kind: "AD"`), or staging a budget/status change (`kind: "BUDGET_CHANGE" | "STATUS_CHANGE"`).

Body:
```json
{
  "accountId": "uuid",
  "kind": "CAMPAIGN",
  "payload": { }
}
```

**Google search campaign payload (`kind: "CAMPAIGN"`)**
```json
{
  "platform": "GOOGLE",
  "name": "Winter Sale - Search",
  "dailyBudgetMicros": "20000000",
  "currency": "USD",
  "bidding": { "strategy": "MAXIMIZE_CONVERSIONS" },
  "geoTargets": ["BD"],
  "languages": ["en", "bn"],
  "adGroups": [
    {
      "name": "Winter Jackets",
      "bidAmountMicros": "500000",
      "keywords": [ { "text": "winter jacket", "matchType": "PHRASE" } ],
      "negativeKeywords": [ { "text": "free", "matchType": "PHRASE" } ],
      "ads": [
        {
          "type": "RSA",
          "headlines": ["Winter Jackets", "Up to 40% Off", "Free Delivery"],
          "descriptions": ["Shop warm, stylish jackets.", "Order today, delivered fast."],
          "finalUrl": "https://example.com/winter"
        }
      ]
    }
  ]
}
```
Limits enforced by validation: RSA 3–15 headlines (≤30 chars), 2–4 descriptions (≤90 chars).

**Meta campaign payload (`kind: "CAMPAIGN"`)**
```json
{
  "platform": "META",
  "name": "Winter Sale - Conversions",
  "objective": "OUTCOME_SALES",
  "dailyBudgetMicros": "30000000",
  "currency": "USD",
  "specialAdCategories": [],
  "adSets": [
    {
      "name": "BD 25-44 Interests",
      "dailyBudgetMicros": null,
      "audience": { "ageMin": 25, "ageMax": 44, "genders": ["ALL"], "geo": ["BD"], "interests": ["Online shopping"] },
      "placements": ["facebook_feed", "instagram_reels"],
      "ads": [
        {
          "name": "Reel v1",
          "creative": {
            "type": "VIDEO",
            "primaryText": "Stay warm this winter.",
            "headline": "Winter Sale",
            "callToAction": "SHOP_NOW",
            "linkUrl": "https://example.com/winter",
            "mediaRef": "upload_abc123"
          }
        }
      ]
    }
  ]
}
```

**Standalone Ad Group / Ad Set payload (`kind: "AD_GROUP"`)**
```json
{
  "platform": "META",
  "campaignId": "uuid",
  "name": "Lookalike 1% Purchasers",
  "dailyBudgetMicros": "15000000",
  "currency": "USD",
  "audience": { "ageMin": 20, "ageMax": 50, "genders": ["ALL"], "geo": ["BD"], "customAudiences": ["lal_1pct_buyers"] },
  "placements": ["instagram_reels", "instagram_stories"]
}
```

**Standalone Ad payload (`kind: "AD"`)**
```json
{
  "platform": "META",
  "adGroupId": "uuid",
  "name": "Carousel - Best Sellers v2",
  "creativeId": "uuid"
}
```

Response:
```json
{
  "id": "uuid", "status": "DRAFT", "kind": "CAMPAIGN", "version": 1,
  "createdBy": "demo-user", "createdAt": "2026-11-30T08:15:00.000Z"
}
```

### 3.3 `GET /drafts` and `GET /drafts/:id`
`GET /drafts?status=&kind=&accountId=&limit=&cursor=` returns a paged list. `GET /drafts/:id` returns the full draft including `payload`, `validationResult`, `guardrailResult`, `externalRef`, `version`.

### 3.4 `PATCH /drafts/:id`
Edit a draft in `DRAFT`/`VALIDATED` state. Body: `{ "version": 2, "payload": { ... } }`. Editing a `VALIDATED` draft resets it to `DRAFT`. Stale `version` → `409 VERSION_CONFLICT`.

### 3.5 `POST /drafts/:id/validate` → `200`

Runs platform validate-only (no change on the platform) **and** guardrail checks.

```json
{
  "status": "VALIDATED",
  "version": 3,
  "valid": true,
  "errors": [],
  "warnings": [ { "path": "adGroups[0].ads[0].headlines", "code": "FEW_HEADLINES", "message": "Add more headlines for better RSA performance." } ],
  "guardrail": {
    "passed": true,
    "checks": [
      { "rule": "maxDailyBudget", "passed": true, "limitMicros": "50000000", "actualMicros": "20000000" },
      { "rule": "currencyMatch", "passed": true },
      { "rule": "requireApproval", "passed": true, "note": "Approval required before publish" }
    ]
  }
}
```
An invalid draft returns `422 PLATFORM_VALIDATION_FAILED`. The error includes the saved draft version in `details.version`, which clients can use for the next edit or rejection. A guardrail rejection returns `422 GUARDRAIL_BLOCKED`. Both outcomes leave the draft in `DRAFT` and record the attempt in the audit log.

### 3.6 `POST /drafts/:id/approve` and `POST /drafts/:id/reject` → `200`
- `POST /drafts/:id/approve`: Body `{ "version": 3, "note": "Looks good" }`. Moves `VALIDATED` (or `PENDING_APPROVAL`) → `APPROVED`.
- `POST /drafts/:id/reject`: Body `{ "version": 3, "reason": "Creative copy needs revision" }`. Moves `DRAFT | VALIDATED | PENDING_APPROVAL` → `REJECTED` (audited as `draft.reject`).

### 3.7 `POST /drafts/:id/publish` → `200`
Body: `{ "version": 4 }`. Atomically claims the draft in `PUBLISHING` state before calling the platform adapter to create entities **in PAUSED state** (or execute `BUDGET_CHANGE` / `STATUS_CHANGE`).
```json
{ "status": "PUBLISHED", "externalRef": "1234567890", "campaignId": "uuid", "platformStatus": "PAUSED" }
```
Failure → `502 PLATFORM_ERROR` and the draft becomes `FAILED` (with `errorMessage`; if Meta partially created a paused campaign before a child step failed, `externalRef` records the campaign ID). Repeating on an already published draft returns the same body.

### 3.8 Campaign Operations (`/campaigns/*`)

#### `GET /campaigns/:id`
Returns campaign metadata, current budget, bidding strategy, and its child `adGroups`, `ads`, and `negativeKeywords` summary.

#### `POST /campaigns/:id/activate` → `200`
Body: `{ "confirm": true, "reason": "Launch approved" }`. Required `confirm: true` when the policy has `requireActivateConfirm`. Sets the platform status to `ACTIVE` and any linked draft to `ACTIVATED`.

#### `PATCH /campaigns/:id/status` → `200`
Body: `{ "status": "PAUSED" | "ACTIVE", "confirm": true, "reason": "string" }`. Going to `ACTIVE` follows the same confirmation rules as `/activate`.

#### `PATCH /campaigns/:id/budget` → `200`
```json
{ "dailyBudgetMicros": "24000000", "currency": "USD", "reason": "Scale winner" }
```
Guardrails: cap and max percentage change. Blocked example:
```json
{
  "code": "GUARDRAIL_BLOCKED",
  "message": "Budget change of +60% exceeds the maximum +20% per change.",
  "details": { "rule": "maxChangePct", "limitPct": 20, "actualPct": 60 },
  "requestId": "..."
}
```

### 3.9 Ad Group / Meta Ad Set Operations (`/ad-groups/*`)

In Meta Ads, budgets, bids, audience targeting, and placements frequently live on the Ad Set (`AdGroup`), and in Google Ads, bids and statuses are managed per Ad Group. All mutations pass through `GuardrailsService` and `AuditService`.

- **`GET /ad-groups/:id`**: Full Ad Group / Ad Set details including `targeting` (audience, geo, age, gender, placements), `dailyBudgetMicros`, `bidAmountMicros`, `learningStatus`, and child `ads` / `keywords`.
- **`PATCH /ad-groups/:id/status`**: Body `{ "status": "PAUSED" | "ACTIVE", "confirm": true, "reason": "string" }`.
- **`PATCH /ad-groups/:id/budget`**: Body `{ "dailyBudgetMicros": "18000000", "bidAmountMicros": "450000", "currency": "USD", "reason": "Shift ad set budget" }`. Checked against `maxDailyBudgetMicros` and `maxChangePct`.
- **`PATCH /ad-groups/:id/targeting`**: Body `{ "targeting": { "ageMin": 25, "ageMax": 44, "geo": ["BD"], "placements": ["instagram_reels"] }, "reason": "Narrow to top placement" }`. Audited with before/after targeting JSON.

### 3.10 Ad & Creative Operations (`/ads/*` and `/creatives/*`)

Allows operators to pause fatigued ads, swap creatives, or register new creative assets.

- **`GET /ads/:id`**: Full Ad details, linked `Creative`, Meta quality/engagement/conversion rankings, and disapproval reason.
- **`PATCH /ads/:id/status`**: Body `{ "status": "PAUSED" | "ACTIVE", "confirm": true, "reason": "Pause fatigued creative Reel v2" }`.
- **`GET /creatives`**: Query `?accountId=&platform=&type=&limit=&cursor=`. Lists all creatives in the library.
- **`POST /creatives` → `201`**: Register a new creative asset in an account's creative library (for use in drafts or ad creation):
  ```json
  {
    "accountId": "uuid",
    "type": "VIDEO",
    "name": "Winter Hook v3",
    "headline": "Up to 40% Off Winter",
    "body": "Shop our warmest collection yet.",
    "callToAction": "SHOP_NOW",
    "landingUrl": "https://example.com/winter",
    "mediaUrl": "https://cdn.example.com/winter-v3.mp4",
    "thumbnailUrl": "https://cdn.example.com/winter-v3.jpg",
    "assets": null
  }
  ```

### 3.11 Google Keyword & Negative Keyword Operations

On Meta campaigns/ad sets, all keyword endpoints return `422 NOT_SUPPORTED`.

- **`GET /ad-groups/:id/keywords`**: List keywords with `matchType`, `status`, `avgCpcMicros`, `qualityScore`, `expectedCtr`, `adRelevance`, `landingPageExperience`.
- **`POST /ad-groups/:id/keywords` → `201`**: Add positive keywords to a Google Ad Group:
  ```json
  { "keywords": [ { "text": "buy winter jacket online", "matchType": "EXACT" } ], "reason": "High-intent search term" }
  ```
- **`PATCH /keywords/:id/status`**: Body `{ "status": "PAUSED" | "ACTIVE" | "REMOVED", "reason": "Low quality score" }`.
- **`GET /campaigns/:id/negative-keywords`**: List all negative keywords for a campaign (`id`, `text`, `matchType`, `source`, `createdAt`).
- **`POST /campaigns/:id/negative-keywords` → `201`**: Add campaign negative keywords (e.g., 1-click from the Search Term Waste report):
  ```json
  { "keywords": [ { "text": "free", "matchType": "PHRASE" } ], "source": "search_term_report" }
  ```
- **`DELETE /campaigns/:id/negative-keywords/:negId` → `200`**: Remove a negative keyword (audited as `negative_keyword.remove`).

---

## 4. Connections, Accounts and Health

### Connect real or test accounts

Generate the Prisma client and deploy migrations against the intended database before starting
the API. Use a separate database for the first real-data verification if your current database
contains demo ad accounts.

```sh
pnpm --filter @adpilot/api prisma:generate
pnpm --filter @adpilot/api prisma:migrate:deploy
pnpm build
```

In **Ops → Connections**, create Google Ads and Meta Ads connections using the intended
`SANDBOX` or `LIVE` mode, then use **Test**. Google Ads sandbox writes require a Google
test advertiser account. For Meta, use test assets for sandbox verification. The default
API versions are Google Ads `v26` and Meta Marketing API `v26.0`. An explicit
`META_GRAPH_API_VERSION` environment value overrides the new default.

In the same screen configure GA4 and Search Console separately. GA4 uses a property ID and
`analytics.readonly`. Search Console uses its exact property URL or `sc-domain:` identifier
and `webmasters.readonly`. Environment-only Search Console OAuth settings can use
`GSC_CLIENT_ID`, `GSC_CLIENT_SECRET`, `GSC_REFRESH_TOKEN`, and `GSC_SITE_URL`.
Set any stored demo integration to the intended mode before syncing a real property.

Start with a completed seven-day range. Sync ad accounts and structure before daily metrics,
then run the GA4 and Search Console imports. Reconcile spend, impressions, clicks, and the
configured conversion events against provider reports using the same date range and
attribution settings. Run an isolated paused publish before trying any activation.

Migration 0009 preserves older funnel and keyword rows without assigning them to a new property.
Resync any dates that should appear under the configured GA4 or Search Console property.
If a draft stays in `PUBLISHING` after a restart, or reports a partially created Meta campaign,
check the provider before creating a replacement draft.

### 4.1 `GET /connections` and `GET /accounts`
`GET /connections` lists all platform connections and their nested accounts:
```json
{
  "data": [
    {
      "id": "uuid", "platform": "GOOGLE", "label": "Main Google", "mode": "SANDBOX",
      "status": "HEALTHY", "accessLevel": "TEST",
      "grantedScopes": ["https://www.googleapis.com/auth/adwords"],
      "lastCheckedAt": "2026-11-30T08:00:00.000Z", "lastError": null,
      "accounts": [ { "id": "uuid", "externalId": "123-456-7890", "name": "Test Account", "currency": "USD", "timezone": "Asia/Dhaka", "status": "ACTIVE" } ]
    }
  ]
}
```
`GET /accounts?platform=` returns a flat list of `AdAccount` rows for account selector dropdowns. Credentials are **never** returned.

### 4.2 `POST /connections` → `201` and `PATCH /connections/:id`
Create or update a connection (credentials are encrypted at rest with AES-256-GCM).
```json
{
  "platform": "META", "label": "Main Meta", "mode": "SANDBOX",
  "credentials": { "appId": "...", "appSecret": "...", "systemUserToken": "...", "adAccountId": "act_123" }
}
```
Response omits `credentials`. Validation rejects unknown/missing credential fields per platform (`GoogleCredentialsInputSchema`: `clientId`, `clientSecret`, `refreshToken`, `customerId`, optional `developerToken` & `loginCustomerId`; `MetaCredentialsInputSchema`: `appId`, `appSecret`, `systemUserToken`, `adAccountId`, optional `conversionActionType`).

### 4.3 `POST /connections/:platform/test`
Optional body `{ "connectionId": "uuid" }` (required if several connections exist for the platform). Runs `adapter.checkConnection()` and returns the same report shape as §4.4 for that connection. Updates `status`, `lastCheckedAt`, `lastError`.

### 4.4 `GET /health/connections`
```json
{
  "overall": "DEGRADED",
  "connections": [
    {
      "connectionId": "uuid", "platform": "META", "mode": "LIVE", "status": "FAILED",
      "checks": [
        { "name": "token_valid", "ok": true },
        { "name": "required_scopes", "ok": false, "missing": ["ads_read"], "message": "Meta: ads_read permission is missing." },
        { "name": "ad_account_visible", "ok": false, "message": "Ad account act_123 is not accessible with this token." },
        { "name": "api_access_level", "ok": true, "value": "STANDARD" }
      ],
      "lastSync": { "job": "METRICS_DAILY", "status": "FAILED", "at": "2026-11-30T07:00:00.000Z" },
      "whatToFix": [
        "Grant ads_read to the System User.",
        "Assign the ad account to the System User in Business Settings."
      ]
    }
  ]
}
```

### 4.5 `GET /health` and `GET /health/auth-check`
- `GET /health` (`@Public()`): Liveness probe returning `{ "status": "ok", "mode": "demo", "version": "0.1.0", "time": "..." }` (no auth required).
- `GET /health/auth-check`: Authenticated bearer token verification returning `{ "authenticated": true }`.

---

## 5. Sync

### 5.1 `POST /sync/run` → `202`
```json
{ "connectionId": "uuid", "jobs": ["METRICS_DAILY", "BREAKDOWNS"], "from": "2026-10-01", "to": "2026-10-31" }
```
`jobs` defaults to all (`ACCOUNTS`, `STRUCTURE`, `METRICS_DAILY`, `BREAKDOWNS`, `SEARCH_TERMS`, `QUALITY`); omit dates for incremental (`lastSuccessfulDate - 7 days`, configurable via `SYNC_INCREMENTAL_LOOKBACK_DAYS`). Returns `{ "runIds": ["uuid", ...] }`. Only one run per `(connection, job)` at a time; otherwise `409 INVALID_STATE` ("sync already running").

### 5.2 `GET /sync/runs` and `GET /sync/cursors`
Query: `connectionId`, `job`, `status`, `limit`, `cursor`.
```json
{
  "data": [
    { "id": "uuid", "connectionId": "uuid", "platform": "GOOGLE", "job": "METRICS_DAILY",
      "status": "SUCCESS", "dateFrom": "2026-11-27", "dateTo": "2026-11-29",
      "rowsUpserted": 1840, "attempts": 1, "durationMs": 5230, "error": null,
      "startedAt": "2026-11-30T07:00:00.000Z", "finishedAt": "2026-11-30T07:00:05.230Z" }
  ],
  "nextCursor": null
}
```
`GET /sync/cursors?connectionId=` returns `{ "data": [ { "connectionId", "job", "lastSuccessfulDate", "updatedAt" } ] }`.

---

## 6. Alerts, Audit, Guardrails, Annotations

### 6.1 `GET /alerts`
Query: `status`, `severity`, `type`, `platform`, `limit`, `cursor`.
```json
{
  "data": [
    { "id": "uuid", "type": "CREATIVE_FATIGUE", "severity": "WARNING", "status": "OPEN",
      "platform": "META", "entityType": "AD", "entityId": "uuid",
      "title": "Creative fatigue: Reel - Summer Hook v2",
      "message": "Frequency 4.6 and CTR down 48% over 14 days.",
      "data": { "frequencyStart": 1.9, "frequencyEnd": 4.6, "ctrDropPct": 48 },
      "detectedAt": "2026-11-29T20:00:00.000Z" }
  ],
  "nextCursor": null
}
```
Types: `CREATIVE_FATIGUE`, `BUDGET_LIMITED`, `TRACKING_BROKEN`, `ANOMALY`, `SPEND_PACING`.

### 6.2 `POST /alerts/detect` → `200`
Optional query: `from`, `to` (`YYYY-MM-DD`). Runs anomaly, creative fatigue, and budget-limited alert detectors on stored metrics and upserts deduplicated alerts, returning `{ "detected": 4 }`.

### 6.3 `PATCH /alerts/:id`
Body: `{ "status": "ACKNOWLEDGED" | "RESOLVED" }`.

### 6.4 `GET /audit-log`
Query: `actor`, `action`, `entityType`, `entityId`, `outcome`, `from`, `to`, `limit`, `cursor` (newest first).
```json
{
  "data": [
    {
      "id": "uuid", "occurredAt": "2026-11-30T08:20:00.000Z", "requestId": "...",
      "actor": "demo-user", "action": "budget.update",
      "entityType": "CAMPAIGN", "entityId": "uuid", "platform": "META", "mode": "DEMO",
      "outcome": "BLOCKED", "reason": "maxChangePct: +60% > +20%",
      "before": { "dailyBudgetMicros": "20000000" },
      "after":  { "dailyBudgetMicros": "32000000" }
    }
  ],
  "nextCursor": null
}
```
Read-only. No create/update/delete endpoints exist for audit.

### 6.5 `GET /guardrails`, `POST /guardrails`, and `PUT /guardrails/:id`
```json
{
  "id": "uuid", "scope": "GLOBAL", "platform": null, "accountId": null, "currency": "USD",
  "maxDailyBudgetMicros": "50000000", "maxChangePct": 20,
  "requireApproval": true, "requireActivateConfirm": true, "enabled": true
}
```
`POST` creates a `PLATFORM` or `ACCOUNT` scoped policy override; `PUT` replaces an existing policy (audited as `guardrail.update`). Setting `enabled: false` is allowed only in `demo`/`sandbox` mode.

### 6.6 `GET /annotations`, `POST /annotations`, and `DELETE /annotations/:id`
`GET ?from=&to=&platform=` → `{ "data": [ { "id", "date", "text", "platform" } ] }`.
`POST` body `{ "date": "2026-11-12", "text": "Eid sale starts", "platform": null }` → `201`.

---

## 7. First-Party Attribution, Website Funnel, SEO & AI Agent (Broader Platform Endpoints)

These endpoints expose the first-party business tables (`customers`, `orders`, `touchpoints`), Phase 2 tables (`funnel_steps_daily`, `organic_keywords_daily`), and Phase 3 AI recommendations so the API contract scales seamlessly from Paid Ads MVP to the full Marketing Operating System.

### 7.1 `GET /analytics/attribution` (Multi-Touch Customer Journey)

Computes revenue and order credit across `TouchPoint` journeys using selectable attribution models (`FIRST_TOUCH` | `LAST_TOUCH` | `LINEAR` | `TIME_DECAY`).

```json
{
  "model": "LINEAR",
  "currency": "USD",
  "channels": [
    { "channel": "google_ads", "platform": "GOOGLE", "attributedOrders": 640.5, "attributedRevenueMicros": "26800000000", "roas": 3.77 },
    { "channel": "meta_ads",   "platform": "META",   "attributedOrders": 495.5, "attributedRevenueMicros": "19400000000", "roas": 3.59 },
    { "channel": "organic",    "platform": null,     "attributedOrders": 179.0, "attributedRevenueMicros": "4800000000",  "roas": null }
  ],
  "topPaths": [
    { "path": ["meta_ads (CLICK)", "google_ads (CLICK)"], "orders": 142, "revenueMicros": "6100000000" }
  ]
}
```

### 7.2 Website GA4 Funnel & Google Search Console SEO Overlap (Implemented)

- **`GET /analytics/funnel?from=&to=&source=&device=&landingPage=`** (reads `funnel_steps_daily`):
  Returns ordered conversion step counts (`VISIT → VIEW_PRODUCT → ADD_TO_CART → CHECKOUT → PURCHASE`), step-to-step conversion & drop-off rates, overall conversion rate, and per-source summary.
- **`POST /analytics/funnel/ingest` & `POST /analytics/funnel/sync`**: Idempotently ingest first-party funnel rows or pull live GA4 e-commerce funnel events from the official **Google Analytics 4 Data API v1beta** (`properties/{id}:runReport`; uses deterministic demo generator in `MODE=demo`).
- **`GET /analytics/seo/keywords?from=&to=&q=&page=&paidOverlapOnly=`** (reads `organic_keywords_daily`):
  Returns Google Search Console organic query performance (`query`, `page`, `clicks`, `impressions`, `ctr`, `avgPosition`), SQL-joined against active Google Ads `keywords` (`isPaidKeyword`, `paidCampaignNames`, `paidCostMicros`) with `opportunityTag` (`CANNIBALIZATION_RISK | ORGANIC_GAP | BALANCED | LOW_VOLUME`).
- **`POST /analytics/seo/ingest` & `POST /analytics/seo/sync`**: Idempotently ingest SEO rows or pull live data from the official **Google Search Console API v3** (`searchAnalytics/query`; uses deterministic demo generator in `MODE=demo`).

### 7.3 `GET /ai/recommendations` and `POST /ai/recommendations/:id/create-draft` (Implemented)

Deterministic optimization engine (`DETERMINISTIC_RULES_V1`) that synthesizes budget-limited high-ROAS campaigns (`BUDGET_REALLOCATION`), wasted Google search terms (`NEGATIVE_KEYWORD_WASTE`), fatigued Meta creatives (`CREATIVE_FATIGUE_PAUSE`), paid/organic SEO overlap (`SEO_CANNIBALIZATION`), and GA4 mobile checkout leakage (`FUNNEL_DROP_OFF`) into ranked proposals. Calling `POST /ai/recommendations/:id/create-draft` creates a standard guarded `Draft` in `DRAFT` state (never bypassing guardrails or auto-publishing).

```json
{
  "data": [
    {
      "id": "uuid",
      "category": "BUDGET_REALLOCATION",
      "platform": "GOOGLE",
      "targetEntityType": "CAMPAIGN",
      "targetEntityId": "uuid",
      "title": "Increase budget by 15% on Brand - Search",
      "rationale": "Losing 18% impression share due to budget with Marginal ROAS at 4.8x.",
      "suggestedDraftKind": "BUDGET_CHANGE",
      "suggestedPayload": { "campaignId": "uuid", "dailyBudgetMicros": "28750000", "currency": "USD" }
    }
  ]
}
```

---

## 7B. Full Platform Capabilities Expansion (M7.5: Media, Nested Publish, Audiences, CAPI, Discovery, Extensions, Catalogs & Experiments)

All M7.5 capabilities work identically across `MockAdapter`, `GoogleAdapter` (Google Ads REST `v26`, configurable via `GOOGLE_ADS_API_VERSION`), and `MetaAdapter` (Meta Marketing API `v26.0`, configurable via `META_GRAPH_API_VERSION`), enforcing PII SHA-256 hashing, Consent Mode v2, `PAUSED`-first creation, guardrails, and `audit_log` persistence.

### 7B.1 Single-Click Nested Campaign Tree, Lifetime Budgets & Dayparting Schedules
- **`POST /drafts/:id/publish`** (`kind: "CAMPAIGN"`): Calls `adapter.publishCampaignTree(...)` to create the entire Campaign + AdGroups/AdSets/AssetGroups + Creatives + Ads + Keywords + Negative Keywords + AdSchedules in one guarded operation, **all strictly `PAUSED`**, returning `createdChildren: { adGroups, creatives, ads, keywords, negativeKeywords }`.
  - **Google Ads `v26` compliance:** Sends explicit bidding objects (`maximizeConversions`, `maximizeConversionValue`, `manualCpc`, `targetSpend`), Search `networkSettings`, `containsEuPoliticalAdvertising`, `startDateTime`/`endDateTime`, and full Performance Max `assetGroupAssets` + `assetGroupSignals` + `brandGuidelinesEnabled`.
  - **Meta Marketing API `v26.0` compliance:** Enforces `bid_strategy` (`LOWEST_COST_WITHOUT_CAP` / `LOWEST_COST_WITH_BID_CAP`), isolates CBO vs. ABO budgets, validates `lifetime_budget` + `end_time` on dayparted Ad Sets, and supports EU DSA (`dsaBeneficiary` / `dsaPayor`), Advantage+ Shopping, and Dynamic Product Catalogs (`catalogId`).
- **`PATCH /campaigns/:id/budget` & `PATCH /ad-groups/:id/budget`**: Accept `dailyBudgetMicros` or `lifetimeBudgetMicros`, guarded by `maxDailyBudgetMicros` / `maxLifetimeBudgetMicros` and `maxChangePct`.
- **`PATCH /campaigns/:id/schedule` & `PATCH /ad-groups/:id/schedule`** update dayparting windows (`[{ dayOfWeek: "MON", startHour: 8, endHour: 20, bidModifier: 1.15 }]`). On Google, a campaign update replaces its schedule criteria and an empty `schedule` clears them. Structure sync reads the resulting schedule from Google.
- Google Shopping drafts use `merchantId` and an optional `feedLabel`. The adapter also accepts the two-letter `salesCountry` value from older drafts as a feed label.

### 7B.2 Media File Uploads & Live Creative Publishing
- **`GET /media?accountId=&kind=`**: Lists uploaded image/video assets (`sha256`, `sizeBytes`, `url`, `externalId`).
- **`POST /media/upload` → `201`**: Uploads images to Meta (`/adimages`) or Google (`assets:mutate`); uploads videos to Meta via `file_url` (`graph.facebook.com`) or RFC 7578 `multipart/form-data` binary upload (`graph-video.facebook.com`), and links YouTube video IDs on Google (`youtubeVideoAsset` — raw `.mp4` binaries are explicitly rejected on Google with a YouTube Data API v3 guidance error).
- **`POST /creatives/:id/publish` → `200`**: Publishes a Creative library entry live to Meta (`/{act_id}/adcreatives` supporting `IMAGE`, `VIDEO`, multi-card `CAROUSEL` `child_attachments`, and `DYNAMIC_CATALOG` `template_data` + `product_set_id`) or Google (`assets:mutate`) and links `externalId`.

### 7B.3 Audiences, Customer Match & Meta Lookalike Audiences
- **`GET /audiences?accountId=&sync=true`**: Lists (and optionally syncs) Custom, Website Remarketing, and Lookalike audiences.
- **`POST /audiences` → `201`** creates a Custom Audience or Google Customer Match / Remarketing user list. Google website remarketing requires `kind: "WEBSITE_REMARKETING"` and `rule: { "ruleType": "URL_CONTAINS", "urlSubstring": "example.com" }`.
- **`POST /audiences/:id/members` → `200`**: Normalizes and SHA-256 hashes raw emails/phones in memory (`normalizeAndHashEmail`, `normalizeAndHashPhone`) and attaches Google Consent Mode v2 (`consent: { adUserData, adPersonalization }`) before uploading to Meta `/{audience_id}/users` or Google `offlineUserDataJobs`; **zero raw PII is ever stored or written to `audit_log`**.
- **`POST /audiences/lookalike` → `201`**: Creates a Meta Lookalike Audience (`country`, `ratio` 1%–20%) from a seed audience.

### 7B.4 Pixels, Conversion Trackers & Deduplicated Server-Side CAPI / Offline Conversions
- **`GET /conversions/trackers?accountId=&sync=true`** & **`POST /conversions/trackers` → `201`**: Manage Meta Pixels (`/adspixels`), Custom Conversions (`/customconversions`), and Google Conversion Actions (`conversionActions:mutate`).
- **`POST /conversions/events`** sends server-side conversions to Meta CAPI or Google `:uploadClickConversions` and deduplicates on `(trackerId, eventId)`. A `200` response includes `sent` and `deduplicatedSkipped`, plus `failures` when Google rejects individual events. Each failure contains its zero-based index in the original request and a message. If every submitted Google event is rejected, AdPilot records the failures and returns `422 PLATFORM_VALIDATION_FAILED` with those fields in `details`.

### 7B.5 Discovery: Live Targeting Autocomplete, Promotable Pages & Google Keyword Planner
- **`GET /discovery/targeting?accountId=&q=&type=INTEREST|BEHAVIOR|GEO`**: Queries Meta `/search` (`adinterest`, `adbehavior`, `adgeolocation`) or Google `user_interest` / `geo_target_constant`.
- **`GET /discovery/pages?accountId=`**: Lists Meta promotable Facebook Pages (`/{act_id}/promote_pages`) for Ad Creative publishing (`NOT_SUPPORTED` on Google).
- **`POST /discovery/keyword-ideas` → `200`**: Calls Google `KeywordPlanIdeaService` (`:generateKeywordIdeas`), returning monthly search volume, competition, and `lowTopOfPageBidMicros` / `highTopOfPageBidMicros` strings.

### 7B.6 Extensions, Instant Lead Forms, Catalogs & A/B Split-Test Experiments
- **`GET /extensions`** & **`POST /extensions` → `201`**: Create Google `SITELINK`, `CALLOUT`, `GOOGLE_LEAD_FORM`, or Meta `META_INSTANT_FORM` (`/{page_id}/leadgen_forms`).
- **`POST /extensions/:id/sync-leads` → `200`** & **`GET /leads?extensionId=`**: Pulls captured leads from Meta `/{form_id}/leads` or Google `lead_form_submission_data`.
- **`GET /catalogs?accountId=&sync=true`**: Lists Meta Dynamic Product Catalogs (`product_catalogs` + `product_sets`) and Google Merchant Center links.
- **`GET /experiments`** & **`POST /experiments` → `201`**: Creates Google `experiments` + `experimentArms` or Meta `ad_studies` (`SPLIT_TEST`) in `PAUSED`/`SETUP` state.

### 7B.7 First-Party Order & Lead Webhooks, Bidding Updates & Display Banners (Phase A/B)
- **`POST /webhooks/orders` → `200`** & **`POST /webhooks/leads` → `200`**: Authenticated via `X-Webhook-Signature` (`sha256=<hex>` HMAC with `WEBHOOK_SECRET`) or Bearer `API_TOKEN`. Hashes PII (`email`, `phone`) via SHA-256 in memory, resolves/upserts `customers`, `orders`, auto-synthesized `touchpoints`, and `website_leads` idempotently (`ON CONFLICT`), and optionally auto-forwards deduplicated `Purchase` / `Lead` events to Meta CAPI & Google Enhanced Click Conversions.
- **`GET /webhooks/leads`**: Lists ingested first-party website leads (`from`, `to`, `platform`, `formName`) without exposing raw PII.
- **`PATCH /campaigns/:id/bidding` → `200`** & **`PATCH /ad-groups/:id/budget` (`bidAmountMicros`)**: Guarded (`maxBidCap`, `maxBidChangePct`, `targetRoasBounds`, `currencyMatch`) and audited live bidding strategy and CPC/CPM bid updates across `GoogleAdapter` and `MetaAdapter`.
- **Google `DISPLAY` Banners & YouTube `VIDEO` Metrics**: `publishCampaignTree` supports `channelType: "DISPLAY"` (`DISPLAY_STANDARD` + `responsiveDisplayAd` in `PAUSED` state), and `GoogleAdapter.fetchMetrics` syncs `video_views` and `video_quartile_p25..p100_rate` into `videoFunnel`.

### 7B.8 Admin Authentication, Sessions & User Management
- **`GET /auth/status`** (`@Public()`): Reports whether at least one Admin user is initialized, whether `AUTH_ALLOW_STATIC_API_TOKEN` is enabled, and supported roles (`['ADMIN']`).
- **`POST /auth/setup` → `201`** (`@Public()`, requires `Authorization: Bearer <API_TOKEN>`): Atomic advisory-locked one-time bootstrap creating the first `ADMIN` user when `users` is empty (`409 INVALID_STATE` once initialized). Can also be auto-provisioned on boot via `ADMIN_EMAIL` + `ADMIN_PASSWORD`.
- **`POST /auth/login` → `200`** & **`POST /auth/refresh` → `200`** (`@Public()`): Verify scrypt password hash (with 10-attempt sliding-window `429 RATE_LIMITED` brute-force protection), create/rotate DB-backed `auth_sessions` (revoking all sessions on stale refresh token reuse), and return HS256 JWT + opaque refresh token.
- **`POST /auth/logout`**, **`GET /auth/me`**, **`GET /auth/sessions`**, **`DELETE /auth/sessions/:sessionId`**, **`POST /auth/change-password`**: Authenticated session inspection, revocation, and self-service password rotation.
- **`GET /auth/users`**, **`POST /auth/users` → `201`**, **`PATCH /auth/users/:id`** (`@Roles('ADMIN')`): Manage admin accounts (`email`, `name`, `role`, `isActive`), blocking self-deactivation and last-admin deactivation while atomically revoking sessions upon deactivation.

### 7B.9 Unit Economics, Full GA4 Analytics, SKU COGS & FX Rates (Phase 3)
- **Full Stack `CPM` & Recognized Unit Economics**: `GET /analytics/overview`, `GET /analytics/timeseries`, `GET /analytics/campaigns`, `GET /analytics/breakdown`, `GET /analytics/search-terms`, and `GET /analytics/creatives` include `cpmMicros` (`costMicros * 1_000 / impressions`). `GET /analytics/overview` and `GET /analytics/cross-channel` expose `unitEconomics` (`aovMicros`, `grossProfitMicros`, `netProfitMicros`, `grossMarginPct`, `netMarginPct`, `poas`, `mer`, `ncacMicros`, and excluded `cancelledOrders` / `refundedOrders`), filtering recognized revenue strictly to `COMPLETED | PROCESSING` orders and normalizing multi-currency workspaces via `exchange_rates`. `GET /analytics/attribution` exposes channel `grossProfitMicros` and `poas`.
- **Order Lifecycle, SKU COGS & FX**:
  - **`PATCH /webhooks/orders/:externalId` → `200`** (HMAC or Bearer): Updates order `status` (`COMPLETED | PROCESSING | CANCELLED | REFUNDED | FAILED`) and recalculates `revenueMicros`, `refundedMicros`, and signed `grossProfitMicros` (`audit_log`).
  - **`GET /products`** & **`PUT /products/cogs` → `200`**: Manage SKU unit prices & unit COGS micros (`audit_log`); `POST /webhooks/orders` automatically resolves line-item COGS against `products` (falling back to `DEFAULT_COGS_PCT` when unknown) and skips CAPI/Enhanced Conversions forwarding for `CANCELLED | REFUNDED | FAILED` orders.
  - **`GET /settings/exchange-rates`** & **`PUT /settings/exchange-rates` → `200`**: Manage multi-currency conversion pairs scaled in micros (`rateMicros`).
- **Full GA4 Data API Integration & Marketing Connections**:
  - **`POST /analytics/ga4/sync` → `200`**, **`GET /analytics/ga4/overview` → `200`**, **`GET /analytics/ga4/landing-pages` → `200`**: Sync and query daily GA4 traffic acquisition (`sessionSource`, `sessionMedium`, `sessionCampaignName`, `defaultChannelGroup`, `deviceCategory`, engagement/bounce/duration/events) and paginated landing-page performance using encrypted DB vault OAuth tokens or deterministic DEMO generation.
  - **`GET /connections/marketing`**, **`PUT /connections/marketing/:provider`**, **`POST /connections/marketing/:provider/test`** (`ga4 | gsc`): Configure encrypted Google OAuth credentials (`clientId`, `clientSecret`, `refreshToken`), Property ID / Site URL, mode (`DEMO | LIVE`), and run live connectivity checks.
- **Draft Execution & AI Preview Notice**: `POST /drafts/:id/publish` executes `BUDGET_CHANGE` and `STATUS_CHANGE` drafts (campaign/ad-group/ad/keyword status, negative keywords, and daily budget changes) via `GuardedWriteExecutor`. `/ai/recommendations` remains an explicit non-AI deterministic rules preview (`DETERMINISTIC_RULES_V1`).

### 7B.10 True Performance, SKU Ad Profitability, Budget Plans/VAT & Cohort LTV (Phase 4 M4-3)
- **Campaign & Ad-Level True Performance (`GET /analytics/campaigns?level=campaign|ad`)**: Attaches `trueMetrics` (`validOrders`, `trueRevenueMicros`, `trueGrossProfitMicros`, `trueRoas`, `truePoas`, `trueCpaMicros`, `breakEvenRoas`, `breakEvenCpaMicros`, `platformOverClaimPct`, `sampleConfidence`) via last-touch attribution over `COMPLETED | PROCESSING` orders and supports `sort=trueRoas|truePoas`. `GET /analytics/attribution` includes channel `breakEvenRoas`.
- **SKU-Level Ad Profitability (`GET /analytics/products-profitability → 200`)**: Joins recognized `order_items` (`COMPLETED | PROCESSING`) with `ad_product_links` and `AD`-level `metrics_daily` spend to return `netRevenueMicros`, `cogsMicros`, `directAdSpendMicros`, `grossProfitMicros`, `netProfitAfterAdsMicros`, `stockQuantity`, and `activeAdsCount` per SKU.
- **Monthly Budget Plans, Billing VAT & Forecast**:
  - **`GET /settings/budgets` & `PUT /settings/budgets` (`@Roles('ADMIN')`, audited) → `200`**: Manage monthly `BudgetPlan` targets (`monthlyBudgetMicros`, `vatTaxPct`, `targetMarginPct`, `defaultShippingCostMicros`, `paymentGatewayFeePct`) scoped by workspace, platform, or account.
  - **`GET /analytics/budget-forecast → 200`**: Computes MTD pacing against the active `BudgetPlan` (or active campaign daily budgets × days in month), applies `vatTaxPct` (`spentWithVatToDateMicros`, `projectedMonthEndSpendWithVatMicros`), 3/7/14-day trailing moving averages (`avgDailySpendMicros`, `avgDailyRevenueMicros`, `avgTrueRoas`), and 7-day run-rate month-end projections.
- **Customer Cohort LTV & Retention (`GET /analytics/cohorts → 200`)**: Buckets customers by `firstOrderAt` month (`YYYY-MM` in reporting timezone) and aggregates recognized order revenue across `+0m`, `+1m`, `+2m`, `+3m`, `+6m` offsets alongside `newCustomerOrderSharePct`, `repeatCustomerRatePct`, `averageLtvGrossProfitMicros`, `blendedNcacMicros`, `ltvToCacRatio`, and `estimatedPaybackDays`.

---

## 8. Endpoint Index

| Method | Path | Section |
|---|---|---|
| GET | `/health` | 4.5 |
| GET | `/health/connections` | 4.4 |
| GET | `/health/auth-check` | 1.2 |
| GET | `/connections`, `/accounts` | 4.1 |
| POST, PATCH | `/connections`, `/connections/:id` | 4.2 |
| POST | `/connections/:platform/test` | 4.3 |
| POST | `/sync/run` | 5.1 |
| GET | `/sync/runs`, `/sync/cursors` | 5.2 |
| GET | `/analytics/overview` | 2.1 |
| GET | `/analytics/timeseries` | 2.2 |
| GET | `/analytics/campaigns` | 2.3 |
| GET | `/analytics/entities/:type/:id` | 2.2.1 |
| GET | `/analytics/breakdown` | 2.4 |
| GET | `/analytics/search-terms` | 2.5 |
| GET | `/analytics/quality-score` | 2.6 |
| GET | `/analytics/auction-insights` | 2.7 |
| GET | `/analytics/creatives` | 2.8 |
| GET | `/analytics/creative-fatigue` | 2.9 |
| GET | `/analytics/cross-channel` | 2.10 |
| POST | `/analytics/budget-simulator` | 2.11 |
| POST | `/drafts` | 3.2 |
| GET | `/drafts`, `/drafts/:id` | 3.3 |
| PATCH | `/drafts/:id` | 3.4 |
| POST | `/drafts/:id/validate` | 3.5 |
| POST | `/drafts/:id/approve`, `/drafts/:id/reject` | 3.6 |
| POST | `/drafts/:id/publish` | 3.7 |
| GET | `/campaigns/:id` | 3.8 |
| POST | `/campaigns/:id/activate` | 3.8 |
| PATCH | `/campaigns/:id/status`, `/campaigns/:id/budget` | 3.8 |
| PATCH | `/campaigns/:id/schedule`, `/ad-groups/:id/schedule` | 7B.1 |
| GET | `/ad-groups/:id` | 3.9 |
| PATCH | `/ad-groups/:id/status`, `/ad-groups/:id/budget`, `/ad-groups/:id/targeting` | 3.9 |
| GET, PATCH | `/ads/:id`, `/ads/:id/status` | 3.10 |
| GET, POST | `/creatives` | 3.10 |
| GET, POST, PATCH | `/ad-groups/:id/keywords`, `/keywords/:id/status` | 3.11 |
| GET, POST, DELETE | `/campaigns/:id/negative-keywords`, `/campaigns/:id/negative-keywords/:negId` | 3.11 |
| GET, POST, PATCH | `/alerts`, `/alerts/detect`, `/alerts/:id` | 6.1–6.3 |
| GET | `/audit-log` | 6.4 |
| GET, POST, PUT | `/guardrails`, `/guardrails/:id` | 6.5 |
| GET, POST, DELETE | `/annotations`, `/annotations/:id` | 6.6 |
| GET | `/analytics/attribution` | 7.1 |
| GET | `/analytics/funnel`, `/analytics/seo/keywords` | 7.2 |
| POST | `/analytics/funnel/ingest`, `/analytics/funnel/sync`, `/analytics/seo/ingest`, `/analytics/seo/sync` | 7.2 |
| GET, POST | `/ai/recommendations`, `/ai/recommendations/:id/create-draft` | 7.3 |
| GET, POST | `/media`, `/media/upload`, `/creatives/:id/publish` | 7B.2 |
| GET, POST | `/audiences`, `/audiences/:id/members`, `/audiences/lookalike` | 7B.3 |
| GET, POST | `/conversions/trackers`, `/conversions/events` | 7B.4 |
| GET, POST | `/discovery/targeting`, `/discovery/pages`, `/discovery/keyword-ideas` | 7B.5 |
| GET, POST | `/extensions`, `/extensions/:id/sync-leads`, `/leads`, `/catalogs`, `/experiments` | 7B.6 |
| POST | `/webhooks/orders`, `/webhooks/leads` | 7B.7 |
| GET | `/webhooks/leads` | 7B.7 |
| PATCH | `/campaigns/:id/bidding` | 7B.7 |
| GET, POST | `/auth/status`, `/auth/setup`, `/auth/login`, `/auth/refresh`, `/auth/logout` | 7B.8 |
| GET, POST, DELETE | `/auth/me`, `/auth/sessions`, `/auth/sessions/:sessionId`, `/auth/change-password` | 7B.8 |
| GET, POST, PATCH | `/auth/users`, `/auth/users/:id` | 7B.8 |
| PATCH | `/webhooks/orders/:externalId` | 7B.9 |
| GET, PUT | `/products`, `/products/cogs` | 7B.9 |
| GET, PUT | `/settings/exchange-rates` | 7B.9 |
| POST, GET | `/analytics/ga4/sync`, `/analytics/ga4/overview`, `/analytics/ga4/landing-pages` | 7B.9 |
| GET, PUT, POST | `/connections/marketing`, `/connections/marketing/:provider`, `/connections/marketing/:provider/test` | 7B.9 |
| GET, PUT | `/settings/budgets` | 7B.10 |
| GET | `/analytics/products-profitability`, `/analytics/budget-forecast`, `/analytics/cohorts` | 7B.10 |

---

## 9. Contract Testing Rules

1. Every endpoint has a supertest that asserts **status code, response shape (zod), and error codes**.
2. Money fields are asserted to be strings; never numbers.
3. Analytics endpoints are tested against the seeded demo dataset: each planted story (fatigue, budget-limited, wasted search terms, tracking break, double-claim) must be detectable through its endpoint.
4. A guardrail-blocked request must return `422 GUARDRAIL_BLOCKED` **and** create an `audit_log` row with `outcome = BLOCKED`.
5. The generated OpenAPI must be exported in CI and diffed against the previous version; a breaking change fails the build.
6. Zod schemas for request/response live in `packages/shared`, so `apps/api` and `apps/web` share one definition.
