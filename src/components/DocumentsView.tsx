import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { FolderOpen, Loader2, Upload, Download, Trash2, AlertCircle, FileText } from 'lucide-react';
import { Language } from '../types';
import { documentsApi, isAuthenticated } from '../api';
import type { DocumentKind, DocumentResponse } from '../api/documents';

interface DocumentsViewProps {
  currentLanguage: Language;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const KINDS: DocumentKind[] = [
  'OTHER', 'CONTRACT', 'INVOICE_ATTACHMENT', 'PAYMENT_RECEIPT', 'ACCOUNT_STATEMENT',
  'KYC_DOCUMENT', 'KYB_DOCUMENT', 'PAYROLL_STATEMENT', 'BUSINESS_LOGO', 'AVATAR',
];

function humanSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({ currentLanguage, addNotification }) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [docs, setDocs] = useState<DocumentResponse[]>([]);
  const [filterKind, setFilterKind] = useState<DocumentKind | ''>('');
  const [uploadKind, setUploadKind] = useState<DocumentKind>('OTHER');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Документи доступні після входу в систему.' : 'Documents are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setDocs(await documentsApi.listDocuments(filterKind || undefined));
    } catch {
      setError(uk ? 'Не вдалося завантажити документи.' : 'Could not load documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, filterKind]);

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await documentsApi.uploadDocument(file, { kind: uploadKind });
      addNotification(`Document "${file.name}" uploaded.`, `Документ "${file.name}" завантажено.`, 'success');
      await reload();
    } catch {
      addNotification('Upload failed.', 'Не вдалося завантажити документ.', 'alert');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onDownload = async (d: DocumentResponse) => {
    try {
      await documentsApi.downloadDocument(d.id, d.filename || 'document');
    } catch {
      addNotification('Download failed.', 'Не вдалося завантажити файл.', 'alert');
    }
  };

  const onDelete = async (d: DocumentResponse) => {
    try {
      await documentsApi.deleteDocument(d.id);
      setDocs((prev) => prev.filter((x) => x.id !== d.id));
      addNotification('Document deleted.', 'Документ видалено.', 'info');
    } catch {
      addNotification('Could not delete document.', 'Не вдалося видалити документ.', 'alert');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3 flex-wrap">
        <div className="flex items-center space-x-3">
          <FolderOpen className="w-8 h-8 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
              {uk ? 'Документи' : 'Documents'}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {uk ? 'Файлове сховище: завантаження, скачування, видалення' : 'File storage: upload, download, delete'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={uploadKind}
            onChange={(e) => setUploadKind(e.target.value as DocumentKind)}
            className="text-xs p-2.5 border border-slate-200 rounded-xl bg-white font-medium"
          >
            {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <input ref={fileRef} type="file" onChange={onPickFile} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            disabled={!live || uploading}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uk ? 'Завантажити' : 'Upload'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider">{uk ? 'Тип' : 'Kind'}</span>
        <select
          value={filterKind}
          onChange={(e) => setFilterKind(e.target.value as DocumentKind | '')}
          className="text-xs p-2 border border-slate-200 rounded-xl bg-white font-medium"
        >
          <option value="">{uk ? 'Усі' : 'All'}</option>
          {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
          <Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}
        </div>
      )}

      {error && (
        <div className="p-4 border border-amber-100 bg-amber-50/40 text-amber-800 rounded-xl text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && docs.length === 0 ? (
        <p className="text-xs text-slate-400 font-medium py-8 text-center">
          {uk ? 'Документів ще немає.' : 'No documents yet.'}
        </p>
      ) : (
        <div className="border border-slate-100 rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr className="text-left">
                <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Файл' : 'File'}</th>
                <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Тип' : 'Kind'}</th>
                <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Розмір' : 'Size'}</th>
                <th className="p-3 font-bold uppercase tracking-wider text-[10px]">{uk ? 'Завантажено' : 'Uploaded'}</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                  <td className="p-3 font-semibold text-slate-700">
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      {d.filename || '—'}
                    </span>
                  </td>
                  <td className="p-3 text-slate-500">{d.kind}</td>
                  <td className="p-3 text-slate-500 font-mono">{humanSize(d.sizeBytes)}</td>
                  <td className="p-3 text-slate-500 font-mono">{(d.uploadedAt || '').replace('T', ' ').slice(0, 16)}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <button
                      onClick={() => onDownload(d)}
                      disabled={!d.downloadable}
                      className="p-1.5 text-slate-300 hover:text-blue-600 disabled:opacity-40 cursor-pointer"
                      title={uk ? 'Завантажити' : 'Download'}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDelete(d)}
                      className="p-1.5 text-slate-300 hover:text-red-500 cursor-pointer"
                      title={uk ? 'Видалити' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </motion.div>
  );
};
