import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import type { ProjectFile } from '../types';

interface ProjectFilesViewProps {
  files: ProjectFile[];
  loading: boolean;
  error: string;
}

export function ProjectFilesView({ files, loading, error }: ProjectFilesViewProps) {
  const [selectedName, setSelectedName] = useState<string>('server.js');
  const [copiedName, setCopiedName] = useState<string | null>(null);

  const selectedFile = files.find((f) => f.name === selectedName) || files[0] || null;

  async function copyContent(file: ProjectFile) {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedName(file.name);
      window.setTimeout(() => setCopiedName(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  function downloadFile(file: ProjectFile) {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="h-4 w-48 bg-slate-200 rounded animate-pulse mb-4" />
        <div className="h-64 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-red-700" role="alert">
        {error}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">fayda-proxy-api/</span>
          <span className="text-xs text-slate-500 tabular-nums">{files.length} files</span>
        </div>
        <div className="divide-y divide-slate-100">
          {files.map((file) => {
            const active = selectedFile?.name === file.name;
            return (
              <button
                key={file.name}
                type="button"
                onClick={() => setSelectedName(file.name)}
                className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                  active ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="inline-flex items-center gap-2 font-mono text-xs font-medium truncate">
                  <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  {file.name}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                  {(file.size / 1024).toFixed(1)} KB
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
        {selectedFile ? (
          <>
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold text-slate-900 truncate">
                  {selectedFile.path}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {selectedFile.content.split('\n').length} lines ·{' '}
                  {selectedFile.size.toLocaleString()} bytes
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyContent(selectedFile)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  {copiedName === selectedFile.name ? (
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
                <button
                  type="button"
                  onClick={() => downloadFile(selectedFile)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download
                </button>
              </div>
            </div>
            <pre className="p-5 bg-slate-950 text-slate-100 text-xs leading-relaxed overflow-auto max-h-[580px]">
              {selectedFile.content}
            </pre>
          </>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500">Select a file to inspect.</div>
        )}
      </div>
    </div>
  );
}
