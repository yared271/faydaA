import { useEffect, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, KeyRound, Play, RotateCcw } from 'lucide-react';
import type { BalanceResponse, PreviewStatus, RequestLogEntry } from '../types';

interface ApiTesterViewProps {
  previewStatus: PreviewStatus | null;
  onStatusChange: () => Promise<void>;
  bearerKey: string;
  onBearerKeyChange: (value: string) => void;
}

interface PdfResult {
  blobUrl: string;
  filename: string;
  size: number;
  creditsRemaining: string | null;
}

export function ApiTesterView({
  previewStatus,
  onStatusChange,
  bearerKey,
  onBearerKeyChange,
}: ApiTesterViewProps) {
  const [showKey, setShowKey] = useState(false);

  // First-run preview key setup form (used only when FAYDA_API_KEY env var is unset)
  const [setupKey, setSetupKey] = useState('');
  const [setupPlan, setSetupPlan] = useState<'credits' | 'unlimited'>('credits');
  const [setupBalance, setSetupBalance] = useState('10');
  const [setupSubmitting, setSetupSubmitting] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Endpoint inputs
  const [fan, setFan] = useState('123456789012');
  const [sessionId, setSessionId] = useState('');
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [otp, setOtp] = useState('123456');

  // Results & history
  const [activeEndpoint, setActiveEndpoint] = useState<'health' | 'balance' | 'otp' | 'pdf'>('balance');
  const [balanceSnapshot, setBalanceSnapshot] = useState<BalanceResponse | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [lastEntry, setLastEntry] = useState<RequestLogEntry | null>(null);
  const [history, setHistory] = useState<RequestLogEntry[]>([]);
  const [pdfResult, setPdfResult] = useState<PdfResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Track OTP session countdown cleanly
  useEffect(() => {
    if (!sessionExpiresAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const remaining = Math.max(0, Math.ceil((sessionExpiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [sessionExpiresAt]);

  // Revoke object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (pdfResult?.blobUrl) {
        URL.revokeObjectURL(pdfResult.blobUrl);
      }
    };
  }, [pdfResult]);

  async function handleCopy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  function recordEntry(entry: RequestLogEntry) {
    setLastEntry(entry);
    setHistory((prev) => [entry, ...prev].slice(0, 12));
  }

  function makeId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function extractFilename(disposition: string | null): string {
    if (!disposition) return 'fayda-id.pdf';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return match ? match[1] : 'fayda-id.pdf';
  }

  async function handlePreviewSetup(e: React.FormEvent) {
    e.preventDefault();
    setSetupError('');
    const trimmed = setupKey.trim();
    if (trimmed.length < 8) {
      setSetupError('Enter an API key of at least 8 characters.');
      return;
    }

    setSetupSubmitting(true);
    try {
      const res = await fetch('/api/preview/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: trimmed,
          plan: setupPlan,
          balance: setupPlan === 'credits' ? Number.parseInt(setupBalance, 10) : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSetupError(data.error || 'Could not initialize preview API key.');
        return;
      }
      onBearerKeyChange(trimmed);
      setSetupKey('');
      setBalanceSnapshot({
        plan: data.plan,
        unlimited: data.unlimited,
        balance: data.balance,
      });
      await onStatusChange();
    } catch {
      setSetupError('Network error while initializing preview key.');
    } finally {
      setSetupSubmitting(false);
    }
  }

  async function sendHealth() {
    setRunning('health');
    const started = performance.now();
    try {
      const res = await fetch('/health');
      const text = await res.text();
      const durationMs = Math.round(performance.now() - started);
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Leave raw text
      }
      recordEntry({
        id: makeId(),
        method: 'GET',
        path: '/health',
        status: res.status,
        durationMs,
        timestamp: new Date().toLocaleTimeString(),
        contentType: res.headers.get('content-type') || 'application/json',
        bodyText: formatted,
      });
    } finally {
      setRunning(null);
    }
  }

  async function sendBalance() {
    setRunning('balance');
    const started = performance.now();
    try {
      const res = await fetch('/api/v1/balance', {
        headers: bearerKey ? { Authorization: `Bearer ${bearerKey}` } : {},
      });
      const text = await res.text();
      const durationMs = Math.round(performance.now() - started);
      let formatted = text;
      try {
        const parsed = JSON.parse(text);
        formatted = JSON.stringify(parsed, null, 2);
        if (res.ok) {
          setBalanceSnapshot(parsed as BalanceResponse);
        }
      } catch {
        // Leave raw text
      }
      recordEntry({
        id: makeId(),
        method: 'GET',
        path: '/api/v1/balance',
        status: res.status,
        durationMs,
        timestamp: new Date().toLocaleTimeString(),
        contentType: res.headers.get('content-type') || 'application/json',
        bodyText: formatted,
      });
    } finally {
      setRunning(null);
    }
  }

  async function sendOtp() {
    setRunning('otp');
    const started = performance.now();
    try {
      const res = await fetch('/api/v1/otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bearerKey ? { Authorization: `Bearer ${bearerKey}` } : {}),
        },
        body: JSON.stringify({ fan: fan.trim() }),
      });
      const text = await res.text();
      const durationMs = Math.round(performance.now() - started);
      let formatted = text;
      try {
        const parsed = JSON.parse(text);
        formatted = JSON.stringify(parsed, null, 2);
        if (res.ok && parsed.session_id) {
          setSessionId(parsed.session_id);
          setSessionExpiresAt(Date.now() + Number(parsed.expires_in || 300) * 1000);
        }
      } catch {
        // Leave raw text
      }
      recordEntry({
        id: makeId(),
        method: 'POST',
        path: '/api/v1/otp',
        status: res.status,
        durationMs,
        timestamp: new Date().toLocaleTimeString(),
        contentType: res.headers.get('content-type') || 'application/json',
        bodyText: formatted,
      });
    } finally {
      setRunning(null);
    }
  }

  async function sendPdf() {
    setRunning('pdf');
    const started = performance.now();
    try {
      const res = await fetch('/api/v1/pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bearerKey ? { Authorization: `Bearer ${bearerKey}` } : {}),
        },
        body: JSON.stringify({ session_id: sessionId.trim(), otp: otp.trim() }),
      });
      const durationMs = Math.round(performance.now() - started);
      const contentType = res.headers.get('content-type') || '';

      if (res.ok && contentType.includes('application/pdf')) {
        const blob = await res.blob();
        const filename = extractFilename(res.headers.get('content-disposition'));
        const creditsRemaining = res.headers.get('x-credits-remaining');
        const blobUrl = URL.createObjectURL(blob);

        setPdfResult((prev) => {
          if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
          return {
            blobUrl,
            filename,
            size: blob.size,
            creditsRemaining,
          };
        });

        setSessionId('');
        setSessionExpiresAt(null);

        if (creditsRemaining !== null) {
          const parsedBalance = Number.parseInt(creditsRemaining, 10);
          if (Number.isFinite(parsedBalance)) {
            setBalanceSnapshot({
              plan: 'credits',
              unlimited: false,
              balance: parsedBalance,
            });
          }
        }

        recordEntry({
          id: makeId(),
          method: 'POST',
          path: '/api/v1/pdf',
          status: res.status,
          durationMs,
          timestamp: new Date().toLocaleTimeString(),
          contentType,
          bodyText: `Binary PDF received (${blob.size.toLocaleString()} bytes) · File: ${filename}${
            creditsRemaining !== null ? ` · Credits remaining: ${creditsRemaining}` : ''
          }`,
          pdfFilename: filename,
          pdfSize: blob.size,
        });
      } else {
        const text = await res.text();
        let formatted = text;
        try {
          formatted = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          // Leave raw text
        }
        recordEntry({
          id: makeId(),
          method: 'POST',
          path: '/api/v1/pdf',
          status: res.status,
          durationMs,
          timestamp: new Date().toLocaleTimeString(),
          contentType: contentType || 'application/json',
          bodyText: formatted,
        });
      }
    } finally {
      setRunning(null);
    }
  }

  function statusLabel(code: number): { text: string; className: string } {
    if (code >= 200 && code < 300) return { text: `${code} OK`, className: 'text-emerald-700' };
    if (code >= 400 && code < 500) return { text: `${code} Client error`, className: 'text-amber-700' };
    return { text: `${code} Server error`, className: 'text-red-700' };
  }

  const needsSetup = previewStatus !== null && !previewStatus.configured;

  return (
    <div className="space-y-6">
      {needsSetup && (
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Initialize Preview API Key
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                <span className="font-mono text-xs text-slate-800">FAYDA_API_KEY</span> is not set
                in this workspace yet. Set a temporary in-memory key below to test authenticated
                endpoints live. On Render, define <span className="font-mono text-xs text-slate-800">FAYDA_API_KEY</span> in
                the Environment tab.
              </p>
            </div>
            <KeyRound className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          </div>

          <form onSubmit={handlePreviewSetup} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-5">
              <label htmlFor="setup-key" className="block text-xs font-medium text-slate-700 mb-1.5">
                Preview API key (min 8 characters)
              </label>
              <input
                id="setup-key"
                type="password"
                value={setupKey}
                onChange={(e) => setSetupKey(e.target.value)}
                placeholder="Enter a secret test key"
                autoComplete="new-password"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="setup-plan" className="block text-xs font-medium text-slate-700 mb-1.5">
                Plan mode
              </label>
              <select
                id="setup-plan"
                value={setupPlan}
                onChange={(e) => setSetupPlan(e.target.value as 'credits' | 'unlimited')}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <option value="credits">Credits (numeric balance)</option>
                <option value="unlimited">Unlimited</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="setup-balance" className="block text-xs font-medium text-slate-700 mb-1.5">
                Starting balance
              </label>
              <input
                id="setup-balance"
                type="number"
                min={0}
                max={100000}
                disabled={setupPlan === 'unlimited'}
                value={setupPlan === 'unlimited' ? '' : setupBalance}
                placeholder={setupPlan === 'unlimited' ? 'N/A' : '10'}
                onChange={(e) => setSetupBalance(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={setupSubmitting}
                className="w-full h-10 px-4 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {setupSubmitting ? 'Saving...' : 'Enable Key'}
              </button>
            </div>
          </form>

          {setupError && (
            <p className="text-xs text-red-700 mt-3" role="alert">
              {setupError}
            </p>
          )}
        </section>
      )}

      {/* Authorization bar & account summary row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between gap-4 mb-2">
            <label htmlFor="bearer-key" className="text-xs font-medium text-slate-700">
              Authorization Header · Bearer Token (held in memory only)
            </label>
            <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
              {previewStatus?.source === 'env'
                ? 'Source: FAYDA_API_KEY env'
                : previewStatus?.source === 'preview'
                ? 'Source: Preview key'
                : 'Not configured'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                id="bearer-key"
                type={showKey ? 'text' : 'password'}
                value={bearerKey}
                onChange={(e) => onBearerKeyChange(e.target.value)}
                placeholder="Paste your API key for Authorization: Bearer <API_KEY>"
                autoComplete="off"
                className="w-full h-10 pl-3 pr-10 text-sm font-mono bg-slate-50 border border-slate-300 rounded-md focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 rounded focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Account Balance</span>
            <button
              type="button"
              onClick={sendBalance}
              disabled={running !== null}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh
            </button>
          </div>
          {balanceSnapshot ? (
            <div className="mt-2">
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {balanceSnapshot.unlimited ? 'Unlimited' : balanceSnapshot.balance}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Plan: {balanceSnapshot.plan} ·{' '}
                {balanceSnapshot.unlimited ? 'No credits deducted' : '1 credit per PDF'}
              </div>
            </div>
          ) : (
            <div className="mt-2">
              <div className="text-lg font-medium text-slate-400">Not queried</div>
              <div className="text-xs text-slate-500 mt-1">Call GET /api/v1/balance to inspect</div>
            </div>
          )}
        </div>
      </section>

      {/* Main tester split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Request composer */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center gap-1 p-1.5 bg-slate-50 border-b border-slate-200 overflow-x-auto">
            {(
              [
                { id: 'health', label: 'GET /health' },
                { id: 'balance', label: 'GET /balance' },
                { id: 'otp', label: 'POST /otp' },
                { id: 'pdf', label: 'POST /pdf' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveEndpoint(tab.id)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeEndpoint === tab.id
                    ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-6 space-y-5">
            {activeEndpoint === 'health' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Health Check</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Public endpoint for Render health checks and UptimeRobot monitoring. No Bearer
                    token required.
                  </p>
                </div>
                <div className="font-mono text-xs bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 text-slate-700">
                  GET /health
                </div>
                <button
                  type="button"
                  onClick={sendHealth}
                  disabled={running !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  {running === 'health' ? 'Sending...' : 'Send Request'}
                </button>
              </div>
            )}

            {activeEndpoint === 'balance' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Check Balance</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Verifies your Bearer token and returns{' '}
                    <span className="font-mono text-slate-800">plan</span>,{' '}
                    <span className="font-mono text-slate-800">unlimited</span>, and numeric{' '}
                    <span className="font-mono text-slate-800">balance</span>.
                  </p>
                </div>
                <div className="font-mono text-xs bg-slate-50 border border-slate-200 rounded-md px-3 py-2.5 text-slate-700">
                  GET /api/v1/balance
                </div>
                <button
                  type="button"
                  onClick={sendBalance}
                  disabled={running !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  {running === 'balance' ? 'Sending...' : 'Send Request'}
                </button>
              </div>
            )}

            {activeEndpoint === 'otp' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Request OTP Session</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Validates a 12–16 digit <span className="font-mono text-slate-800">fan</span>,
                    checks credit availability, creates a 300-second temporary{' '}
                    <span className="font-mono text-slate-800">session_id</span>, and returns a
                    masked mobile number.
                  </p>
                </div>
                <div>
                  <label htmlFor="fan-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                    FAN (12–16 numeric digits)
                  </label>
                  <input
                    id="fan-input"
                    type="text"
                    inputMode="numeric"
                    value={fan}
                    onChange={(e) => setFan(e.target.value)}
                    placeholder="123456789012"
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  />
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Length: {fan.trim().length} digits
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={sendOtp}
                    disabled={running !== null}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    {running === 'otp' ? 'Sending...' : 'Request OTP'}
                  </button>
                  {sessionId && (
                    <button
                      type="button"
                      onClick={() => setActiveEndpoint('pdf')}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
                    >
                      Continue to POST /pdf
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeEndpoint === 'pdf' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Verify OTP & Fetch PDF</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Validates <span className="font-mono text-slate-800">session_id</span> and{' '}
                    <span className="font-mono text-slate-800">otp</span>, consumes the session,
                    deducts 1 credit only when not unlimited, and returns binary{' '}
                    <span className="font-mono text-slate-800">application/pdf</span>.
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="session-input" className="text-xs font-medium text-slate-700">
                      Session ID
                    </label>
                    {secondsLeft !== null && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {secondsLeft > 0 ? `Expires in ${secondsLeft}s` : 'Expired'}
                      </span>
                    )}
                  </div>
                  <input
                    id="session-input"
                    type="text"
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                    placeholder="fyd_..."
                    className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="otp-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                    OTP (4–8 digits; placeholder adapter accepts any valid digits)
                  </label>
                  <input
                    id="otp-input"
                    type="text"
                    inputMode="numeric"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="123456"
                    className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={sendPdf}
                  disabled={running !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  {running === 'pdf' ? 'Generating...' : 'Verify & Fetch PDF'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Response inspector */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
            <span className="text-xs font-semibold text-slate-800">Response</span>
            {lastEntry ? (
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                <span className={statusLabel(lastEntry.status).className + ' font-medium'}>
                  {statusLabel(lastEntry.status).text}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500">{lastEntry.durationMs} ms</span>
                <button
                  type="button"
                  onClick={() => handleCopy(lastEntry.bodyText, 'response')}
                  className="ml-2 p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Copy response"
                >
                  {copiedId === 'response' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500">Waiting for request</span>
            )}
          </div>

          <div className="p-5">
            {lastEntry ? (
              <div className="space-y-4">
                <div className="text-xs text-slate-500 font-mono">
                  {lastEntry.method} {lastEntry.path} · {lastEntry.contentType} ·{' '}
                  {lastEntry.timestamp}
                </div>
                <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs leading-relaxed overflow-x-auto max-h-72">
                  {lastEntry.bodyText}
                </pre>

                {pdfResult && lastEntry.path === '/api/v1/pdf' && lastEntry.status === 200 && (
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">
                        {pdfResult.filename}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {pdfResult.size.toLocaleString()} bytes · application/pdf
                      </div>
                    </div>
                    <a
                      href={pdfResult.blobUrl}
                      download={pdfResult.filename}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download PDF
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-600">No requests sent yet.</p>
                <p className="text-xs text-slate-500 mt-1">
                  Run <span className="font-mono">GET /health</span> or any authenticated endpoint
                  to inspect live responses from <span className="font-mono">server.js</span>.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Request log table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Requests</h3>
          <span className="text-xs text-slate-500 tabular-nums">{history.length} recorded</span>
        </div>
        {history.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            Session request logs will appear here as you test endpoints.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-5">Time</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">Endpoint</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                {history.map((item) => {
                  const status = statusLabel(item.status);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setLastEntry(item)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-5 text-slate-500">{item.timestamp}</td>
                      <td className="py-2.5 px-4 text-slate-900 font-medium">{item.method}</td>
                      <td className="py-2.5 px-4 text-slate-700">{item.path}</td>
                      <td className={`py-2.5 px-4 font-medium ${status.className}`}>{status.text}</td>
                      <td className="py-2.5 px-5 text-right text-slate-600">{item.durationMs} ms</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
