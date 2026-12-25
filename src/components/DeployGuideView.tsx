const ENV_VARS = [
  { name: 'PORT', defaultVal: '4000', desc: 'Bound port (Render injects this automatically).' },
  { name: 'FAYDA_API_KEY', defaultVal: 'Required', desc: 'Bearer token required on /api/v1/* routes.' },
  { name: 'FAYDA_PLAN', defaultVal: 'credits', desc: 'Set to unlimited or credits.' },
  { name: 'FAYDA_BALANCE', defaultVal: '10', desc: 'Initial numeric credit balance when not unlimited.' },
  { name: 'SESSION_TTL_SECONDS', defaultVal: '300', desc: 'TTL for temporary session_id entries.' },
  {
    name: 'CORS_ALLOWED_ORIGINS',
    defaultVal: 'Empty',
    desc: 'Optional comma-separated allowlist for browser clients.',
  },
  {
    name: 'FAYDA_UPSTREAM_BASE_URL',
    defaultVal: 'Placeholder',
    desc: 'Authorized Fayda partner API base URL.',
  },
  {
    name: 'FAYDA_PARTNER_CLIENT_ID',
    defaultVal: 'Placeholder',
    desc: 'Authorized partner client identifier.',
  },
  {
    name: 'FAYDA_PARTNER_CLIENT_SECRET',
    defaultVal: 'Placeholder',
    desc: 'Authorized partner client secret.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Download or push the standalone folder',
    body: 'Download package.json, server.js, .env.example, and README.md from Project Files (or copy the fayda-proxy-api/ folder) into a GitHub repository.',
  },
  {
    num: '02',
    title: 'Create a Render Web Service',
    body: 'Connect the repository in Render with Build Command "npm install", Start Command "node fayda-proxy-api/server.js" (or "node server.js" if Root Directory is set to fayda-proxy-api), and Health Check Path "/health".',
  },
  {
    num: '03',
    title: 'Set environment variables',
    body: 'Add FAYDA_API_KEY (a strong random secret), FAYDA_PLAN (unlimited or credits), and FAYDA_BALANCE in the Render Environment tab.',
  },
  {
    num: '04',
    title: 'Plug in authorized partner credentials',
    body: 'Update requestUpstreamOtp() and fetchUpstreamPdf() in server.js where marked TODO to forward signed requests to your authorized Fayda partner API.',
  },
  {
    num: '05',
    title: 'Configure UptimeRobot monitoring',
    body: 'Point an HTTP(S) monitor at https://<your-service>.onrender.com/health every 5 minutes so the free tier stays responsive.',
  },
];

export function DeployGuideView() {
  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {STEPS.map((step) => (
          <div key={step.num} className="p-5 flex gap-4 items-start">
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums mt-0.5">
              {step.num}.
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
              <p className="text-sm text-slate-600 mt-1">{step.body}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Environment Variables Reference</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5">Variable</th>
                <th className="py-2.5 px-4">Default</th>
                <th className="py-2.5 px-5">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {ENV_VARS.map((row) => (
                <tr key={row.name}>
                  <td className="py-2.5 px-5 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {row.name}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                    {row.defaultVal}
                  </td>
                  <td className="py-2.5 px-5 text-slate-600">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
