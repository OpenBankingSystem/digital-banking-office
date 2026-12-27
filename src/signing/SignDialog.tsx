import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Loader2, PenLine, ShieldCheck, AlertCircle } from 'lucide-react';
import { Language } from '../types';
import { SignatureProviderSelect } from './SignatureProviderSelect';
import { useSignatureProvider } from './useSignatureProvider';
import { SignatureUnavailableError, SignResult } from './types';

interface SignDialogProps {
  currentLanguage: Language;
  open: boolean;
  title?: string;
  /** UTF-8 text to be signed (e.g. the contract body or a canonical payment string). */
  payload: string;
  onClose: () => void;
  onSigned: (result: SignResult) => void | Promise<void>;
}

/**
 * Provider-agnostic signing dialog. Picks the engine (ІІТ / Cipher) via the
 * abstraction and produces a `SignResult` that the caller submits to the backend.
 * Works with any registered provider; until a real engine is wired the providers
 * report unavailable and a clear notice is shown.
 */
export const SignDialog: React.FC<SignDialogProps> = ({
  currentLanguage,
  open,
  title,
  payload,
  onClose,
  onSigned,
}) => {
  const uk = currentLanguage === 'uk';
  const { providers, providerId, setProviderId, available, sign } = useSignatureProvider();

  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setKeyFile(null);
    setPassword('');
    setError(null);
    setBusy(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await sign(payload, {
        method: 'FILE',
        keyFile: keyFile ?? undefined,
        password: password || undefined,
      });
      await onSigned(result);
      close();
    } catch (err) {
      if (err instanceof SignatureUnavailableError) {
        setError(uk
          ? 'Обраний провайдер підпису ще не підключено в цій збірці.'
          : 'The selected signature provider is not wired in this build yet.');
      } else {
        setError(uk ? 'Не вдалося підписати. Перевірте ключ і пароль.' : 'Signing failed. Check the key and password.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md">
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            className="bg-white border border-slate-100 p-6 md:p-7 max-w-md w-full rounded-2xl shadow-2xl space-y-4"
          >
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm font-black text-slate-900 uppercase flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                {title || (uk ? 'Підписання КЕП/УЕП' : 'KEP/UEP signing')}
              </h3>
              <button type="button" onClick={close} className="p-1 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <SignatureProviderSelect
              currentLanguage={currentLanguage}
              providers={providers}
              value={providerId}
              onChange={setProviderId}
              disabled={busy}
            />

            {!available && (
              <div className="p-3 border border-amber-100 bg-amber-50/40 text-amber-800 rounded-xl text-[11px] font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {uk
                    ? 'Цей провайдер ще не активний. Підключіть бібліотеку (ІІТ) або сервіс (Cipher), щоб підписувати.'
                    : 'This provider is not active yet. Wire its library (ІІТ) or service (Cipher) to sign.'}
                </span>
              </div>
            )}

            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                {uk ? 'Файл ключа (.dat / .pfx / .jks)' : 'Key file (.dat / .pfx / .jks)'}
              </label>
              <input
                type="file"
                onChange={(e) => setKeyFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-700 file:font-bold file:cursor-pointer border border-slate-200 rounded-xl bg-white p-1.5"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                {uk ? 'Пароль захисту ключа' : 'Key password'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium"
              />
            </div>

            {error && (
              <div className="p-3 border border-red-100 bg-red-50/40 text-red-700 rounded-xl text-[11px] font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-4 h-4" />}
              {uk ? 'Підписати' : 'Sign'}
            </button>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};
