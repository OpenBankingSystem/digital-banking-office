import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FileCheck, Loader2, X, AlertCircle, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Language } from '../types';
import { signKeysApi, isAuthenticated } from '../api';
import type { KeyType, SignatureLevel, SignKeyResponse } from '../api/signKeys';
import { SignatureProviderSelect, useSignatureProvider } from '../signing';
import type { CertInfo } from '../signing';

interface SignaturesViewProps {
  currentLanguage: Language;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const STATUS_STYLE: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-100',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
  REJECTED: 'bg-red-50 text-red-600 border border-red-100',
  REVOKED: 'bg-slate-100 text-slate-400',
  BLOCKED: 'bg-red-50 text-red-600 border border-red-100',
};

export const SignaturesView: React.FC<SignaturesViewProps> = ({ currentLanguage, addNotification }) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();
  const { providers, providerId, setProviderId, readCertificate } = useSignatureProvider();

  const [keys, setKeys] = useState<SignKeyResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // add-key dialog
  const [adding, setAdding] = useState(false);
  const [keyType, setKeyType] = useState<KeyType>('FILE');
  const [level, setLevel] = useState<SignatureLevel>('QUALIFIED');
  const [alias, setAlias] = useState('');
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [cert, setCert] = useState<CertInfo | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Ключі доступні після входу в систему.' : 'Keys are available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setKeys(await signKeysApi.listMyKeys());
    } catch {
      setError(uk ? 'Не вдалося завантажити ключі.' : 'Could not load keys.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const resetDialog = () => {
    setKeyType('FILE'); setLevel('QUALIFIED'); setAlias('');
    setKeyFile(null); setPassword(''); setCert(null); setDialogError(null);
    setReading(false); setSaving(false);
  };

  const doRead = async () => {
    setReading(true);
    setDialogError(null);
    setCert(null);
    try {
      const info = await readCertificate({
        method: keyType === 'TOKEN' ? 'TOKEN' : 'FILE',
        keyFile: keyFile ?? undefined,
        password: password || undefined,
      });
      setCert(info);
      if (!alias) setAlias(info.subjectFullName || info.subjectCN || '');
    } catch (err) {
      setDialogError(uk
        ? 'Не вдалося зчитати сертифікат. Перевірте ключ/пароль або підключення провайдера.'
        : 'Could not read the certificate. Check the key/password or provider availability.');
    } finally {
      setReading(false);
    }
  };

  const doRegister = async () => {
    if (!cert || !alias) return;
    setSaving(true);
    try {
      const created = await signKeysApi.registerKey(
        signKeysApi.certToRegisterRequest(cert, {
          provider: providerId,
          signatureLevel: level,
          keyType,
          aliasName: alias,
        }),
      );
      setKeys((prev) => [created, ...prev]);
      addNotification(
        `Signature key "${alias}" added (${created.status}).`,
        `Ключ "${alias}" додано (${created.status}).`,
        'success',
      );
      setAdding(false);
      resetDialog();
    } catch {
      addNotification('Could not register the key.', 'Не вдалося зареєструвати ключ.', 'alert');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (k: SignKeyResponse) => {
    try {
      const updated = await signKeysApi.revokeKey(k.id);
      setKeys((prev) => prev.map((x) => (x.id === k.id ? updated : x)));
      addNotification('Key revoked.', 'Ключ відкликано.', 'info');
    } catch {
      addNotification('Could not revoke the key.', 'Не вдалося відкликати ключ.', 'alert');
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3 flex-wrap">
        <div className="flex items-center space-x-3">
          <FileCheck className="w-8 h-8 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
              {uk ? 'Мої ключі КЕП та УЕП' : 'My KEP & UEP Signatures'}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {uk ? 'Додавання та керування кваліфікованими/удосконаленими ключами' : 'Add and manage qualified / advanced signature keys'}
            </p>
          </div>
        </div>
        <button
          onClick={() => { resetDialog(); setAdding(true); }}
          disabled={!live}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition-all"
        >
          <Plus className="w-4 h-4" /> {uk ? 'Додати ключ' : 'Add key'}
        </button>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
          <Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}
        </div>
      )}
      {error && (
        <div className="p-4 border border-amber-100 bg-amber-50/40 text-amber-800 rounded-xl text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>{error}</span>
        </div>
      )}

      {!loading && !error && keys.length === 0 ? (
        <p className="text-xs text-slate-400 font-medium py-8 text-center">
          {uk ? 'Ключів ще не додано.' : 'No signature keys yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {keys.map((k) => (
            <div key={k.id} className="p-4 border border-slate-100 rounded-2xl bg-white">
              <div className="flex justify-between items-start mb-2 gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-800 truncate">{k.aliasName}</p>
                  <p className="text-[10px] text-slate-400 font-mono truncate">{k.subjFullName || k.subjCn || k.subjectDn}</p>
                </div>
                <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${STATUS_STYLE[k.status] || 'bg-slate-100 text-slate-600'}`}>
                  {k.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] text-slate-500">
                <div><span className="text-slate-400">{uk ? 'Тип' : 'Type'}: </span><span className="font-semibold text-slate-700">{k.signatureLevel === 'QUALIFIED' ? 'КЕП' : 'УЕП'} • {k.keyType}</span></div>
                <div><span className="text-slate-400">{uk ? 'Провайдер' : 'Provider'}: </span><span className="font-semibold text-slate-700">{k.provider}</span></div>
                {k.subjEdrpouCode && <div><span className="text-slate-400">ЄДРПОУ: </span><span className="font-semibold text-slate-700">{k.subjEdrpouCode}</span></div>}
                {k.validTo && <div><span className="text-slate-400">{uk ? 'Дійсний до' : 'Valid to'}: </span><span className="font-semibold text-slate-700">{(k.validTo || '').slice(0, 10)}</span></div>}
              </div>
              {(k.status === 'ACTIVE' || k.status === 'PENDING') && (
                <div className="flex justify-end mt-2">
                  <button onClick={() => revoke(k)} className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" /> {uk ? 'Відкликати' : 'Revoke'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {adding && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white border border-slate-100 p-6 md:p-7 max-w-md w-full rounded-2xl shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="text-sm font-black text-slate-900 uppercase flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" /> {uk ? 'Додати ключ КЕП/УЕП' : 'Add KEP/UEP key'}
                </h3>
                <button type="button" onClick={() => setAdding(false)} className="p-1 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-400 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <SignatureProviderSelect currentLanguage={currentLanguage} providers={providers} value={providerId} onChange={setProviderId} disabled={reading || saving} />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Рівень' : 'Level'}</label>
                  <select value={level} onChange={(e) => setLevel(e.target.value as SignatureLevel)} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                    <option value="QUALIFIED">{uk ? 'КЕП (кваліфікований)' : 'KEP (qualified)'}</option>
                    <option value="ADVANCED">{uk ? 'УЕП (удосконалений)' : 'UEP (advanced)'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Носій' : 'Medium'}</label>
                  <select value={keyType} onChange={(e) => { setKeyType(e.target.value as KeyType); setCert(null); }} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium">
                    <option value="FILE">{uk ? 'Файл' : 'File'}</option>
                    <option value="TOKEN">{uk ? 'Токен' : 'Token'}</option>
                  </select>
                </div>
              </div>

              {keyType === 'FILE' && (
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Файл ключа' : 'Key file'}</label>
                  <input type="file" onChange={(e) => { setKeyFile(e.target.files?.[0] ?? null); setCert(null); }}
                    className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-700 file:font-bold file:cursor-pointer border border-slate-200 rounded-xl bg-white p-1.5" />
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Пароль ключа' : 'Key password'}</label>
                <input type="password" value={password} onChange={(e) => { setPassword(e.target.value); setCert(null); }} placeholder="••••••••" className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
              </div>

              <button type="button" onClick={doRead} disabled={reading || (keyType === 'FILE' && !keyFile) || !password}
                className="w-full py-2.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                {reading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {uk ? 'Зчитати сертифікат' : 'Read certificate'}
              </button>

              {dialogError && (
                <div className="p-3 border border-red-100 bg-red-50/40 text-red-700 rounded-xl text-[11px] font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>{dialogError}</span>
                </div>
              )}

              {cert && (
                <div className="p-3 border border-emerald-100 bg-emerald-50/30 rounded-xl text-[11px] space-y-1">
                  <p className="font-bold text-emerald-900">{cert.subjectFullName || cert.subjectCN}</p>
                  {cert.subjectOrg && <p className="text-slate-600">{cert.subjectOrg}</p>}
                  <p className="text-slate-500 font-mono">{uk ? 'Видавець' : 'Issuer'}: {cert.issuerCN}</p>
                  {cert.subjectEDRPOU && <p className="text-slate-500 font-mono">ЄДРПОУ: {cert.subjectEDRPOU}</p>}
                  {cert.subjectDRFO && <p className="text-slate-500 font-mono">ДРФО/ІПН: {cert.subjectDRFO}</p>}
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Назва ключа' : 'Key alias'}</label>
                <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={uk ? 'Напр. КЕП директора' : 'e.g. Director KEP'} className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
              </div>

              <button type="button" onClick={doRegister} disabled={!cert || !alias || saving}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {uk ? 'Додати ключ' : 'Add key'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
