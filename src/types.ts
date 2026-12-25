export type NavSection = 'tester' | 'endpoints' | 'files' | 'deploy';

export interface PreviewStatus {
  configured: boolean;
  source: 'env' | 'preview' | 'none';
}

export interface ProjectFile {
  name: string;
  path: string;
  size: number;
  content: string;
}

export interface BalanceResponse {
  plan: 'unlimited' | 'credits';
  unlimited: boolean;
  balance: number | null;
}

export interface RequestLogEntry {
  id: string;
  method: 'GET' | 'POST';
  path: string;
  status: number;
  durationMs: number;
  timestamp: string;
  contentType: string;
  bodyText: string;
  pdfFilename?: string;
  pdfSize?: number;
}
