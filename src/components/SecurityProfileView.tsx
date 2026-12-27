import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { User, Loader2, AlertCircle, ShieldCheck, Monitor, Smartphone, LogOut, KeyRound } from 'lucide-react';
import { Language } from '../types';
import { profileApi, authApi, isAuthenticated, ApiError } from '../api';
import type { SessionView, DeviceResponse } from '../api/profile';

interface SecurityProfileViewProps {
  currentLanguage: Language;
  addNotification: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
  onLogout: () => void;
}

function fmt(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').slice(0, 16);
}

export const SecurityProfileView: React.FC<SecurityProfileViewProps> = ({
  currentLanguage,
  addNotification,
  onLogout,
}) => {
  const uk = currentLanguage === 'uk';
  const live = isAuthenticated();

  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [devices, setDevices] = useState<DeviceResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // change password
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changing, setChanging] = useState(false);

  const reload = async () => {
    if (!live) {
      setError(uk ? 'Профіль безпеки доступний після входу.' : 'Security profile is available after signing in.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [s, d] = await Promise.all([
        profileApi.listSessions(),
        profileApi.listDevices().catch(() => [] as DeviceResponse[]),
      ]);
      setSessions(s);
      setDevices(d);
    } catch {
      setError(uk ? 'Не вдалося завантажити дані профілю.' : 'Could not load profile data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const revoke = async (s: SessionView) => {
    try {
      await profileApi.revokeSession(s.sessionId);
      setSessions((prev) => prev.filter((x) => x.sessionId !== s.sessionId));
      addNotification('Session revoked.', 'Сесію завершено.', 'info');
    } catch {
      addNotification('Could not revoke session.', 'Не вдалося завершити сесію.', 'alert');
    }
  };

  const revokeAll = async () => {
    try {
      await profileApi.revokeAllSessions();
      addNotification('All sessions revoked. Please sign in again.', 'Усі сесії завершено. Увійдіть знову.', 'info');
      onLogout();
    } catch {
      addNotification('Could not revoke sessions.', 'Не вдалося завершити сесії.', 'alert');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      addNotification('Passwords do not match.', 'Паролі не співпадають.', 'alert');
      return;
    }
    setChanging(true);
    try {
      await authApi.changePassword(oldPassword, newPassword);
      addNotification(
        'Password changed. All sessions were revoked — please sign in again.',
        'Пароль змінено. Усі сесії завершено — увійдіть знову.',
        'success',
      );
      onLogout();
    } catch (err) {
      const msg = err instanceof ApiError && err.status === 400
        ? (uk ? 'Перевірте старий пароль і вимоги до нового.' : 'Check the old password and the new-password policy.')
        : (uk ? 'Не вдалося змінити пароль.' : 'Could not change the password.');
      addNotification(msg, msg, 'alert');
    } finally {
      setChanging(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-7">
      <div className="flex items-center space-x-3 border-b border-slate-100 pb-4">
        <User className="w-8 h-8 text-blue-600" />
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 uppercase">
            {uk ? 'Безпека та профіль' : 'Security Profile'}
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            {uk ? 'Пароль, активні сесії та довірені пристрої' : 'Password, active sessions and trusted devices'}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 border border-amber-100 bg-amber-50/40 text-amber-800 rounded-xl text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Change password */}
      <div className="space-y-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <KeyRound className="w-3.5 h-3.5" /> {uk ? 'Зміна пароля' : 'Change password'}
        </h3>
        <form onSubmit={changePassword} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Старий пароль' : 'Old password'}</label>
            <input type="password" required value={oldPassword} onChange={(e) => setOldPassword(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Новий пароль' : 'New password'}</label>
            <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <div>
            <label className="block text-[10.5px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">{uk ? 'Підтвердження' : 'Confirm'}</label>
            <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full text-xs p-3 border border-slate-200 rounded-xl bg-white font-medium" />
          </div>
          <button type="submit" disabled={changing || !live}
            className="md:col-span-3 md:w-auto md:justify-self-start py-2.5 px-5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer">
            {changing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            {uk ? 'Змінити пароль' : 'Update password'}
          </button>
        </form>
      </div>

      {/* Sessions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{uk ? 'Активні сесії' : 'Active sessions'}</h3>
          {sessions.length > 0 && (
            <button onClick={revokeAll} className="text-[11px] font-bold text-red-500 hover:text-red-600 cursor-pointer flex items-center gap-1">
              <LogOut className="w-3 h-3" /> {uk ? 'Завершити всі' : 'Revoke all'}
            </button>
          )}
        </div>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 font-medium"><Loader2 className="w-4 h-4 animate-spin" /> {uk ? 'Завантаження…' : 'Loading…'}</div>
        ) : sessions.length === 0 ? (
          <p className="text-xs text-slate-400 font-medium">{uk ? 'Немає активних сесій.' : 'No active sessions.'}</p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div key={s.sessionId} className="flex justify-between items-center p-3 border border-slate-100 rounded-xl bg-white">
                <div className="flex items-center gap-3">
                  <Monitor className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-700 flex items-center gap-2">
                      {s.deviceType || 'WEB'}
                      {s.current && <span className="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700">{uk ? 'Поточна' : 'Current'}</span>}
                    </p>
                    <p className="text-[10px] text-slate-400 font-mono">{s.ip || '—'} • {fmt(s.lastSeenAt || s.createdAt)}</p>
                  </div>
                </div>
                {!s.current && (
                  <button onClick={() => revoke(s)} className="text-[11px] font-bold text-red-500 hover:text-red-600 cursor-pointer">
                    {uk ? 'Завершити' : 'Revoke'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Devices */}
      {devices.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{uk ? 'Довірені пристрої' : 'Trusted devices'}</h3>
          <div className="space-y-2">
            {devices.map((d) => (
              <div key={d.id} className="flex justify-between items-center p-3 border border-slate-100 rounded-xl bg-white">
                <div className="flex items-center gap-3">
                  <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-700">{d.displayName || d.model || d.platform}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{d.platform} • {fmt(d.lastSeenAt)}</p>
                  </div>
                </div>
                <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{d.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};
