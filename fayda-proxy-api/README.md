# fayda-proxy-api

Modular Node.js (Express) backend proxy API for Fayda OTP and PDF workflows, ready to deploy on Render.

## Project Files

- `package.json` — Scripts (`start`, `dev`) and minimal runtime dependencies (`express`, `dotenv`).
- `server.js` — Express server with Bearer authentication, session TTL management, rate limiting, credit accounting, and modular upstream Fayda adapter functions.
- `.env.example` — Environment variable template for local development and Render deployment.
- `README.md` — Setup, API documentation, and deployment instructions.

## Quick Start (Local)

```bash
npm install
cp .env.example .env
# Set FAYDA_API_KEY in .env
npm start
```

The server listens on `process.env.PORT || 4000`.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port bound by Express. |
| `FAYDA_API_KEY` | *(required)* | Secret token expected in `Authorization: Bearer <API_KEY>`. |
| `FAYDA_PLAN` | `credits` | Set to `unlimited` for unlimited requests, or `credits` for metered balance. |
| `FAYDA_BALANCE` | `10` | Starting numeric balance when `FAYDA_PLAN` is not `unlimited`. |
| `SESSION_TTL_SECONDS` | `300` | Lifetime of temporary `session_id` entries before expiration. |
| `CORS_ALLOWED_ORIGINS` | *(empty)* | Optional comma-separated list of allowed browser origins. |
| `FAYDA_UPSTREAM_BASE_URL` | *(placeholder)* | Base URL for your authorized Fayda partner API. |
| `FAYDA_PARTNER_CLIENT_ID` | *(placeholder)* | Authorized partner client ID. |
| `FAYDA_PARTNER_CLIENT_SECRET` | *(placeholder)* | Authorized partner client secret. |
| `FAYDA_PARTNER_TIMEOUT_MS` | `15000` | Timeout in milliseconds for upstream calls. |

## Endpoints

### `GET /health`

Public health check for Render and UptimeRobot (no auth required).

```json
{
  "status": "ok",
  "service": "fayda-proxy-api",
  "uptime_seconds": 42,
  "active_sessions": 0,
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

### `GET /api/v1/balance`

Requires `Authorization: Bearer <FAYDA_API_KEY>`.

```bash
curl -s http://localhost:4000/api/v1/balance \
  -H "Authorization: Bearer $FAYDA_API_KEY"
```

Response (`200 OK`):

```json
{
  "plan": "credits",
  "unlimited": false,
  "balance": 25
}
```

When `FAYDA_PLAN=unlimited`:

```json
{
  "plan": "unlimited",
  "unlimited": true,
  "balance": null
}
```

### `POST /api/v1/otp`

Requires `Authorization: Bearer <FAYDA_API_KEY>`. Validates a 12–16 digit `fan`, checks balance or unlimited plan, and creates a temporary `session_id` with a 300-second TTL.

```bash
curl -s -X POST http://localhost:4000/api/v1/otp \
  -H "Authorization: Bearer $FAYDA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"fan":"123456789012"}'
```

Response (`200 OK`):

```json
{
  "session_id": "fyd_0123456789abcdef0123456789abcdef",
  "masked_mobile": "+251 9** *** *12",
  "expires_in": 300
}
```

### `POST /api/v1/pdf`

Requires `Authorization: Bearer <FAYDA_API_KEY>`. Validates `session_id` and `otp` (4–8 digits), calls `fetchUpstreamPdf`, deducts 1 credit **only** if not `unlimited`, deletes the consumed session, and returns binary `application/pdf`.

```bash
curl -s -X POST http://localhost:4000/api/v1/pdf \
  -H "Authorization: Bearer $FAYDA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"session_id":"fyd_...","otp":"123456"}' \
  --output fayda-id.pdf
```

Response headers include `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="..."`, and `X-Credits-Remaining` when using a metered plan.

## Connecting Authorized Fayda Credentials

All upstream calls are isolated inside two exported adapter functions in `server.js`:

1. `requestUpstreamOtp({ fan })` — Replace the placeholder return with your signed partner OTP API call and return `{ upstreamRef, maskedMobile }`.
2. `fetchUpstreamPdf({ upstreamRef, fan, otp, maskedMobile })` — Send the transaction reference and OTP to your partner PDF endpoint and return `{ ok: true, pdfBuffer, filename }` (or `{ ok: false, reason }` if verification fails).

Keep all credentials strictly in environment variables.

## Deploy on Render

1. Push the contents of `fayda-proxy-api/` to a Git repository.
2. In Render, select **New +** -> **Web Service** and connect the repository.
3. Configure service settings:
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Health Check Path**: `/health`
4. Add environment variables in the Render **Environment** tab:
   - `FAYDA_API_KEY` (generate a strong random secret)
   - `FAYDA_PLAN` (`unlimited` or `credits`)
   - `FAYDA_BALANCE` (e.g. `100` when using `credits`)
   - `SESSION_TTL_SECONDS` (`300`)
5. Deploy, then optionally point **UptimeRobot** at `https://<your-service>.onrender.com/health` every 5 minutes.

## Notes

- Sessions and numeric credit balances live in memory so zero external database setup is needed to start. For multi-instance scaling or restarts, move the `sessions` Map and credit counter into Redis or PostgreSQL.
