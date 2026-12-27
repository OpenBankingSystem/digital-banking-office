import React from 'react';
import { Language } from '../types';
import { SignatureProvider, SignatureProviderId } from './types';

interface SignatureProviderSelectProps {
  currentLanguage: Language;
  providers: SignatureProvider[];
  value: SignatureProviderId;
  onChange: (id: SignatureProviderId) => void;
  disabled?: boolean;
}

/**
 * Engine selector for the sign dialogs ("Підписати через: ІІТ / Cipher").
 * Visual style matches the existing form controls.
 */
export const SignatureProviderSelect: React.FC<SignatureProviderSelectProps> = ({
  currentLanguage,
  providers,
  value,
  onChange,
  disabled,
}) => {
  const uk = currentLanguage === 'uk';
  return (
    <div>
      <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
        {uk ? 'Провайдер підпису' : 'Signature provider'}
      </label>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as SignatureProviderId)}
        className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium disabled:opacity-50"
      >
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.displayName}
          </option>
        ))}
      </select>
    </div>
  );
};
