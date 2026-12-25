import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CloudUpload, FileCode2, Menu, Terminal, X } from 'lucide-react';
import { ApiTesterView } from './components/ApiTesterView';
import { DeployGuideView } from './components/DeployGuideView';
import { EndpointsView } from './components/EndpointsView';
import { ProjectFilesView } from './components/ProjectFilesView';
import type { NavSection, PreviewStatus, ProjectFile } from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Terminal }> = [
  { id: 'tester', label: 'API Tester', icon: Terminal },
  { id: 'endpoints', label: 'Endpoints', icon: BookOpen },
  { id: 'files', label: 'Project Files', icon: FileCode2 },
  { id: 'deploy', label: 'Render Deploy', icon: CloudUpload },
];

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  tester: {
    title: 'API Tester',
    subtitle: 'Send live requests directly to the Express router in fayda-proxy-api/server.js.',
  },
  endpoints: {
    title: 'Endpoints Reference',
    subtitle: 'Request schemas, response formats, and cURL examples for all four routes.',
  },
  files: {
    title: 'Project Files',
    subtitle: 'Inspect, copy, and download the standalone Render-ready files from disk.',
  },
  deploy: {
    title: 'Render Deploy Guide',
    subtitle: 'Environment variables, health check setup, and UptimeRobot monitoring.',
  },
};

export default function App() {
  const [section, setSection] = useState<NavSection>('tester');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [previewStatus, setPreviewStatus] = useState<PreviewStatus | null>(null);
  const [bearerKey, setBearerKey] = useState('');

  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesError, setFilesError] = useState('');

  const loadPreviewStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/preview/status');
      if (res.ok) {
        const data = (await res.json()) as PreviewStatus;
        setPreviewStatus(data);
      }
    } catch {
      // Keep previous state
    }
  }, []);

  const loadProjectFiles = useCallback(async () => {
    setFilesLoading(true);
    setFilesError('');
    try {
      const res = await fetch('/api/project-files');
      if (!res.ok) {
        setFilesError('Could not load standalone project files from the server.');
        return;
      }
      const data = await res.json();
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      setFilesError('Network error while reading project files.');
    } finally {
      setFilesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreviewStatus();
    void loadProjectFiles();
  }, [loadPreviewStatus, loadProjectFiles]);

  const currentMeta = SECTION_META[section];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:flex-col w-60 shrink-0 bg-white border-r border-slate-200">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="font-mono text-sm font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            fayda-proxy-api
          </span>
        </div>

        <nav className="p-3 space-y-1 flex-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full px-3 py-2 rounded-md text-sm font-medium flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">Standalone project</div>
          <div className="font-mono">Node.js · Express 4</div>
          <div className="font-mono tabular-nums">Default port: 4000</div>
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 bg-white border-r border-slate-200 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-mono text-sm font-semibold text-slate-900">
                fayda-proxy-api
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-600 hover:text-slate-900 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-md text-sm font-medium flex items-center gap-2.5 whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 px-4 sm:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                fayda-proxy-api
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">{currentMeta.title}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSection(section === 'files' ? 'tester' : 'files')}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {section === 'files' ? 'Open Tester' : 'View Files'}
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-6xl w-full mx-auto">
          <div className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {currentMeta.title}
            </h1>
            <p className="text-sm text-slate-600 mt-1">{currentMeta.subtitle}</p>
          </div>

          {section === 'tester' && (
            <ApiTesterView
              previewStatus={previewStatus}
              onStatusChange={loadPreviewStatus}
              bearerKey={bearerKey}
              onBearerKeyChange={setBearerKey}
            />
          )}
          {section === 'endpoints' && <EndpointsView />}
          {section === 'files' && (
            <ProjectFilesView files={files} loading={filesLoading} error={filesError} />
          )}
          {section === 'deploy' && <DeployGuideView />}
        </main>
      </div>
    </div>
  );
}
