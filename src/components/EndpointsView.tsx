import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface EndpointSpec {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  auth: string;
  summary: string;
  requestBody?: string;
  responseExample: string;
  curl: string;
}

const ENDPOINTS: EndpointSpec[] = [
  {
    id: 'health',
    method: 'GET',
    path: '/health',
    auth: 'Public',
    summary: 'Liveness probe for Render health checks and UptimeRobot pings.',
    responseExample: `{
  "status": "ok",
  "service": "fayda-proxy-api",
  "uptime_seconds": 42,
  "active_sessions": 0,
  "timestamp": "2026-12-24T21:52:00.000Z"
}`,
    curl: `curl -s https://<your-service>.onrender.com/health`,
  },
  {
    id: 'balance',
    method: 'GET',
    path: '/api/v1/balance',
    auth: 'Bearer token',
    summary: 'Returns current plan type, unlimited flag, and numeric balance (null when unlimited).',
    responseExample: `{
  "plan": "credits",
  "unlimited": false,
  "balance": 25
}`,
    curl: `curl -s https://<your-service>.onrender.com/api/v1/balance \\
  -H "Authorization: Bearer $FAYDA_API_KEY"`,
  },
  {
    id: 'otp',
    method: 'POST',
    path: '/api/v1/otp',
    auth: 'Bearer token',
    summary:
      'Validates a 12–16 digit FAN, checks credit availability, stores a temporary session_id (300s TTL), and invokes requestUpstreamOtp().',
    requestBody: `{
  "fan": "123456789012"
}`,
    responseExample: `{
  "session_id": "fyd_0123456789abcdef0123456789abcdef",
  "masked_mobile": "+251 9** *** *12",
  "expires_in": 300
}`,
    curl: `curl -s -X POST https://<your-service>.onrender.com/api/v1/otp \\
  -H "Authorization: Bearer $FAYDA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"fan":"123456789012"}'`,
  },
  {
    id: 'pdf',
    method: 'POST',
    path: '/api/v1/pdf',
    auth: 'Bearer token',
    summary:
      'Validates session_id and OTP, invokes fetchUpstreamPdf(), deducts 1 credit only if not unlimited, deletes the session, and returns binary application/pdf.',
    requestBody: `{
  "session_id": "fyd_0123456789abcdef0123456789abcdef",
  "otp": "123456"
}`,
    responseExample: `Content-Type: application/pdf
Content-Disposition: attachment; filename="fayda-id-REF.pdf"
X-Credits-Remaining: 24

<binary PDF stream>`,
    curl: `curl -s -X POST https://<your-service>.onrender.com/api/v1/pdf \\
  -H "Authorization: Bearer $FAYDA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"session_id":"fyd_...","otp":"123456"}' \\
  --output fayda-id.pdf`,
  },
];

export function EndpointsView() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyText(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-4">
      {ENDPOINTS.map((ep) => (
        <section key={ep.id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold text-slate-900">{ep.method}</span>
              <h3 className="font-mono text-sm font-semibold text-slate-900">{ep.path}</h3>
            </div>
            <span className="text-xs text-slate-500">Auth: {ep.auth}</span>
          </div>

          <p className="text-sm text-slate-600">{ep.summary}</p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">cURL example</span>
                <button
                  type="button"
                  onClick={() => copyText(ep.curl, `${ep.id}-curl`)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"
                >
                  {copiedId === `${ep.id}-curl` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3.5 bg-slate-950 text-slate-100 rounded-md text-xs leading-relaxed overflow-x-auto">
                {ep.curl}
              </pre>
              {ep.requestBody && (
                <>
                  <div className="text-xs font-medium text-slate-700 pt-2">Request JSON</div>
                  <pre className="p-3.5 bg-slate-50 border border-slate-200 text-slate-800 rounded-md text-xs leading-relaxed overflow-x-auto">
                    {ep.requestBody}
                  </pre>
                </>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-700 block">Response</span>
              <pre className="p-3.5 bg-slate-50 border border-slate-200 text-slate-800 rounded-md text-xs leading-relaxed overflow-x-auto">
                {ep.responseExample}
              </pre>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
