import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Download, Loader2, MessageSquare, Paperclip, Plus, RefreshCw, Search, Send, X } from 'lucide-react';
import * as ticketsApi from '../api/messaging';
import type { TicketDetailsView, TicketPriority, TicketStatus, TicketTopicView, TicketType, TicketTypeView, TicketView } from '../api/messaging';
import { ApiError } from '../api/client';
import { someoneIsHere } from '../idle';

interface SecureMessagingProps {
  currentLanguage: 'en' | 'uk';
  userRole?: 'legal' | 'individual';
  username?: string;
  addNotification?: (titleEn: string, titleUk: string, type: 'alert' | 'info' | 'success') => void;
}

const statuses: TicketStatus[] = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'REJECTED'];
const statusText = {
  uk: { NEW: 'Нове', ASSIGNED: 'Призначено', IN_PROGRESS: 'В роботі', RESOLVED: 'Вирішено', CLOSED: 'Закрито', REJECTED: 'Відхилено' },
  en: { NEW: 'New', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', CLOSED: 'Closed', REJECTED: 'Rejected' },
};
const priorityText = {
  uk: { LOW: 'Низький', NORMAL: 'Звичайний', HIGH: 'Високий', URGENT: 'Терміновий' },
  en: { LOW: 'Low', NORMAL: 'Normal', HIGH: 'High', URGENT: 'Urgent' },
};
const statusStyle: Record<TicketStatus, string> = {
  NEW: 'bg-blue-50 text-blue-700', ASSIGNED: 'bg-indigo-50 text-indigo-700', IN_PROGRESS: 'bg-amber-50 text-amber-700',
  RESOLVED: 'bg-emerald-50 text-emerald-700', CLOSED: 'bg-slate-100 text-slate-600', REJECTED: 'bg-red-50 text-red-700',
};
const fieldClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50';
const aborted = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';
const sizeLabel = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const REFRESH_MS = 20_000;
interface PendingUpload { ticketId: string; messageId: string | null; files: File[] }

export const SecureMessaging: React.FC<SecureMessagingProps> = ({ currentLanguage, username, addNotification }) => {
  const en = currentLanguage === 'en';
  const text = (uk: string, english: string) => en ? english : uk;
  const [tickets, setTickets] = useState<TicketView[]>([]);
  const [types, setTypes] = useState<TicketTypeView[]>([]);
  const [topics, setTopics] = useState<TicketTopicView[]>([]);
  const [creationTopics, setCreationTopics] = useState<TicketTopicView[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [detailError, setDetailError] = useState<unknown>(null);
  const [dictionaryError, setDictionaryError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<TicketDetailsView | null>(null);
  const [reload, setReload] = useState(0);
  const [detailReload, setDetailReload] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TicketStatus | 'ALL'>('ALL');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<TicketType>('QUESTION');
  const [topic, setTopic] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('NORMAL');
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [reply, setReply] = useState('');
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [rating, setRating] = useState('');
  const [feedback, setFeedback] = useState('');
  const lifecycle = useRef(new AbortController());
  useEffect(() => {
    lifecycle.current = new AbortController();
    return () => lifecycle.current.abort();
  }, []);

  const errorLabel = (error: unknown) => {
    if (error instanceof ApiError) {
      if (error.status === 403) return text('Немає доступу до звернень. Перевірте права доступу.', 'You do not have access to tickets. Check your permissions.');
      if (error.status === 404) return text('Звернення або сервіс недоступні.', 'The ticket or service is unavailable.');
      if (error.status === 409) return text('Статус звернення змінився. Оновіть його та повторіть дію.', 'The ticket status changed. Refresh it and retry.');
      if (error.status === 400 || error.status === 413) return text('Перевірте поля та розмір файлів: до 10 МБ на файл.', 'Check the fields and file sizes: up to 10 MB per file.');
    }
    return text('Не вдалося виконати запит. Спробуйте ще раз.', 'The request failed. Please try again.');
  };
  const notify = (uk: string, english: string) => {
    setNotice(text(uk, english));
    addNotification?.(english, uk, 'success');
  };
  const formattedDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(en ? 'en-GB' : 'uk-UA', {
      timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(date);
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError(null);
    ticketsApi.listTickets(controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setTickets(items);
      setSelectedId(previous => previous && items.some(t => t.id === previous) ? previous : items[0]?.id ?? null);
    }).catch(error => { if (!controller.signal.aborted && !aborted(error)) setLoadError(error); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    setDictionaryError(null);
    Promise.all([ticketsApi.listTicketTypes(controller.signal), ticketsApi.listTicketTopics(undefined, controller.signal)])
      .then(([availableTypes, availableTopics]) => {
        if (controller.signal.aborted) return;
        setTypes(availableTypes); setTopics(availableTopics);
        setType(previous => availableTypes.some(item => item.code === previous) ? previous : availableTypes[0]?.code ?? 'QUESTION');
      }).catch(error => { if (!controller.signal.aborted && !aborted(error)) setDictionaryError(error); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (!creating) return;
    const controller = new AbortController();
    setTopicsLoading(true); setCreationTopics([]); setDictionaryError(null);
    ticketsApi.listTicketTopics(type, controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setCreationTopics(items);
      setTopic(previous => items.some(item => item.code === previous) ? previous : items[0]?.code ?? '');
    }).catch(error => { if (!controller.signal.aborted && !aborted(error)) setDictionaryError(error); })
      .finally(() => { if (!controller.signal.aborted) setTopicsLoading(false); });
    return () => controller.abort();
  }, [type, creating, reload]);

  useEffect(() => {
    setDetails(null); setDetailError(null);
    if (!selectedId || creating) return;
    const controller = new AbortController();
    setDetailLoading(true);
    ticketsApi.getTicketDetails(selectedId, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setDetails(value);
      setTickets(previous => previous.map(item => item.id === value.ticket.id ? value.ticket : item));
    }).catch(error => { if (!controller.signal.aborted && !aborted(error)) setDetailError(error); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, creating, detailReload]);

  // The bank's answer appears without a manual refresh. A failed attempt waits for the next one.
  const open = useRef({ busy, details, selectedId, creating });
  open.current = { busy, details, selectedId, creating };
  useEffect(() => {
    let controller = new AbortController();
    const refresh = async () => {
      if (document.visibilityState !== 'visible' || !someoneIsHere() || open.current.busy || open.current.creating) return;
      controller.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const items = await ticketsApi.listTickets(signal);
        if (signal.aborted || open.current.busy) return;
        setTickets(items);
        const { details: shown } = open.current;
        const fresh = items.find(item => item.id === shown?.ticket.id);
        if (!shown || !fresh || fresh.version === shown.ticket.version) return;
        const value = await ticketsApi.getTicketDetails(fresh.id, signal);
        if (!signal.aborted && !open.current.busy && open.current.selectedId === fresh.id) setDetails(value);
      } catch { /* The buttons on the screen report errors. */ }
    };
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => { clearInterval(timer); controller.abort(); };
  }, []);

  const visibleTickets = useMemo(() => tickets.filter(item =>
    (statusFilter === 'ALL' || item.status === statusFilter) &&
    `${item.title} ${item.id} ${item.topic}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())), [tickets, query, statusFilter]);
  const activeCount = tickets.filter(item => ticketsApi.isActiveTicket(item.status)).length;
  const topicName = (code: string) => {
    const item = topics.find(value => value.code === code);
    return item ? (en ? item.nameEn : item.nameUk) : code;
  };
  const updateTicket = useCallback((value: TicketView) => {
    setTickets(previous => previous.some(item => item.id === value.id)
      ? previous.map(item => item.id === value.id ? value : item) : [value, ...previous]);
  }, []);
  const selectTicket = (id: string) => {
    if (busy) return;
    setSelectedId(id); setCreating(false); setClosing(false); setReply(''); setReplyFiles([]); setActionError(null); setNotice('');
  };

  const selectFiles = (event: React.ChangeEvent<HTMLInputElement>, target: 'new' | 'reply') => {
    const selected = [...(event.target.files ?? [])];
    event.target.value = '';
    const existing = target === 'new' ? newFiles : replyFiles;
    if (existing.length + selected.length > 10 || selected.some(file => !file.size || file.size > 10 * 1024 * 1024)) {
      setActionError(new ApiError(400, 'INVALID_ATTACHMENT_SIZE')); return;
    }
    (target === 'new' ? setNewFiles : setReplyFiles)(previous => [...previous, ...selected]);
  };
  const uploadFiles = async (ticketId: string, messageId: string, files: File[]) => {
    for (let index = 0; index < files.length; index++) {
      try { await ticketsApi.uploadAttachment(ticketId, messageId, files[index], lifecycle.current.signal); }
      catch (error) {
        if (!aborted(error)) setPendingUpload({ ticketId, messageId, files: files.slice(index) });
        throw error;
      }
    }
    setPendingUpload(null);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !title.trim() || !content.trim() || !topic) return;
    setBusy(true); setActionError(null); setNotice('');
    let created: TicketView | null = null;
    try {
      created = await ticketsApi.createTicket({ title: title.trim(), content: content.trim(), type, topic, priority }, lifecycle.current.signal);
      updateTicket(created); setSelectedId(created.id); setCreating(false);
      setTitle(''); setContent(''); setNewFiles([]);
      notify('Звернення створено.', 'Ticket created.');
      if (newFiles.length) {
        setPendingUpload({ ticketId: created.id, messageId: null, files: newFiles });
        const messages = await ticketsApi.getThread(created.id, lifecycle.current.signal);
        const first = messages.find(item => item.authorType === 'USER');
        if (!first) throw new ApiError(502, 'INITIAL_TICKET_MESSAGE_MISSING');
        await uploadFiles(created.id, first.id, newFiles);
      }
    } catch (error) {
      if (!aborted(error)) setActionError(error);
    } finally {
      if (!lifecycle.current.signal.aborted) {
        setBusy(false);
        if (created) setDetailReload(previous => previous + 1);
      }
    }
  };
  const handleReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !details || !reply.trim() || !ticketsApi.isActiveTicket(details.ticket.status) || pendingUpload) return;
    setBusy(true); setActionError(null); setNotice('');
    let sent = false;
    try {
      const message = await ticketsApi.replyToTicket(details.ticket.id, reply.trim(), lifecycle.current.signal);
      sent = true; setReply(''); setReplyFiles([]);
      notify('Повідомлення надіслано.', 'Message sent.');
      await uploadFiles(details.ticket.id, message.id, replyFiles);
    } catch (error) { if (!aborted(error)) setActionError(error); }
    finally {
      if (!lifecycle.current.signal.aborted) {
        setBusy(false); if (sent) setDetailReload(previous => previous + 1);
      }
    }
  };
  const handleClose = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !details || pendingUpload) return;
    setBusy(true); setActionError(null); setNotice('');
    try {
      const closed = await ticketsApi.closeTicket(details.ticket.id, rating ? Number(rating) : undefined, feedback.trim() || undefined, lifecycle.current.signal);
      updateTicket(closed); setDetails(previous => previous ? { ...previous, ticket: closed } : previous);
      setClosing(false); setRating(''); setFeedback(''); notify('Звернення закрито.', 'Ticket closed.');
    } catch (error) { if (!aborted(error)) setActionError(error); }
    finally { if (!lifecycle.current.signal.aborted) setBusy(false); }
  };
  const retryUpload = async () => {
    if (!pendingUpload || busy) return;
    setBusy(true); setActionError(null);
    try {
      let messageId = pendingUpload.messageId;
      if (!messageId) {
        const messages = await ticketsApi.getThread(pendingUpload.ticketId, lifecycle.current.signal);
        messageId = messages.find(item => item.authorType === 'USER')?.id;
        if (!messageId) throw new ApiError(502, 'INITIAL_TICKET_MESSAGE_MISSING');
      }
      await uploadFiles(pendingUpload.ticketId, messageId, pendingUpload.files);
      notify('Файли додано до повідомлення.', 'Files attached to the message.');
      setDetailReload(previous => previous + 1);
    } catch (error) { if (!aborted(error)) setActionError(error); }
    finally { if (!lifecycle.current.signal.aborted) setBusy(false); }
  };
  const download = async (ticketId: string, attachmentId: string, name: string) => {
    try {
      const blob = await ticketsApi.downloadAttachment(ticketId, attachmentId, lifecycle.current.signal);
      if (lifecycle.current.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { if (!aborted(error)) setActionError(error); }
  };
  const attachmentInput = (files: File[], target: 'new' | 'reply') => (
    <div className="space-y-2">
      <label className={`inline-flex items-center gap-2 text-xs font-semibold text-blue-700 ${busy ? 'opacity-50' : 'cursor-pointer'}`}>
        <Paperclip className="h-4 w-4" />{text('Додати файли', 'Attach files')}
        <input aria-label={text('Додати файли', 'Attach files')} type="file" multiple disabled={busy || !!pendingUpload} className="sr-only" onChange={event => selectFiles(event, target)} />
      </label>
      <span className="ml-3 text-[11px] text-slate-400">{text('До 10 файлів, до 10 МБ кожен', 'Up to 10 files, 10 MB each')}</span>
      {!!files.length && <div className="flex flex-wrap gap-2">{files.map((file, index) => (
        <span key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600">
          {file.name} · {sizeLabel(file.size)}
          <button type="button" disabled={busy} aria-label={`${text('Видалити', 'Remove')} ${file.name}`} onClick={() => (target === 'new' ? setNewFiles : setReplyFiles)(previous => previous.filter((_, i) => i !== index))}><X className="h-3 w-3" /></button>
        </span>
      ))}</div>}
    </div>
  );
  const badge = (status: TicketStatus) => <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${statusStyle[status]}`}>{statusText[currentLanguage][status]}</span>;

  return (
    <section id="dbo-messaging-panel" className="space-y-5" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900"><MessageSquare className="h-5 w-5 text-blue-600" />{text('Звернення до банку', 'Support tickets')}</h2>
          <p className="mt-1 text-xs text-slate-500">{text('Історія звернень, відповіді банку та документи', 'Your requests, bank replies and documents')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={loading || busy} onClick={() => { setReload(value => value + 1); setDetailReload(value => value + 1); }} className="rounded-xl border border-slate-200 p-2.5 text-slate-500 disabled:opacity-50" aria-label={text('Оновити звернення', 'Refresh tickets')}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
          <button type="button" disabled={loading || busy || !!pendingUpload} onClick={() => { setCreating(true); setClosing(false); setActionError(null); setNotice(''); }} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"><Plus className="h-4 w-4" />{text('Нове звернення', 'New ticket')}</button>
        </div>
      </div>
      <div className="flex gap-4 text-xs text-slate-500"><span>{text('Усього', 'Total')}: <b className="text-slate-900">{loading ? '—' : tickets.length}</b></span><span>{text('Активні', 'Active')}: <b className="text-blue-700">{loading ? '—' : activeCount}</b></span><span>{text('Вирішені', 'Resolved')}: <b className="text-emerald-700">{loading ? '—' : tickets.filter(t => t.status === 'RESOLVED').length}</b></span></div>
      {notice && <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" />{notice}</p>}
      {(loadError || actionError) && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-700"><AlertCircle className="h-4 w-4 shrink-0" />{errorLabel(actionError || loadError)}{loadError && <button type="button" onClick={() => setReload(value => value + 1)} className="ml-auto font-bold underline">{text('Повторити', 'Retry')}</button>}</div>}
      {pendingUpload && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
        <p>{text('Повідомлення збережено, але деякі файли не завантажено:', 'The message was saved, but some files were not uploaded:')} {pendingUpload.files.map(file => file.name).join(', ')}</p>
        <div className="mt-2 flex gap-3"><button type="button" disabled={busy} onClick={retryUpload} className="font-bold underline">{text('Повторити завантаження', 'Retry upload')}</button><button type="button" disabled={busy} onClick={() => setPendingUpload(null)} className="underline">{text('Продовжити без цих файлів', 'Continue without these files')}</button></div>
      </div>}
      <div className="grid h-[clamp(34rem,calc(100dvh-12rem),46rem)] min-w-0 gap-4 lg:h-[clamp(26rem,calc(100dvh-22rem),52rem)] lg:grid-cols-[minmax(0,min(calc(40%_-_0.4rem),20rem))_minmax(0,1fr)]">
        <aside className={`${selectedId || creating ? 'hidden lg:flex' : 'flex'} min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-4`}>
          <p className="mb-3 shrink-0 text-[11px] leading-relaxed text-slate-500">{text('Звернення бачать усі користувачі компанії, які мають доступ до повідомлень.', 'Everyone in the company with access to messages sees these tickets.')}</p>
          <div className="relative shrink-0"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input aria-label={text('Пошук звернень', 'Search tickets')} value={query} onChange={event => setQuery(event.target.value)} placeholder={text('Пошук за темою або номером', 'Search title or reference')} className={`${fieldClass} pl-9`} /></div>
          <select aria-label={text('Статус звернення', 'Ticket status')} value={statusFilter} onChange={event => setStatusFilter(event.target.value as TicketStatus | 'ALL')} className={`${fieldClass} my-3 shrink-0 text-xs`}><option value="ALL">{text('Усі статуси', 'All statuses')}</option>{statuses.map(status => <option key={status} value={status}>{statusText[currentLanguage][status]}</option>)}</select>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {loading ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{text('Завантаження звернень…', 'Loading tickets…')}</p> : loadError ? null : !visibleTickets.length ? <p className="py-12 text-center text-xs text-slate-400">{tickets.length ? text('Звернень за цими умовами немає.', 'No tickets match your filters.') : text('У вас ще немає звернень. Створіть перше.', 'You have no tickets yet. Create your first one.')}</p> : visibleTickets.map(item => (
              <button type="button" key={item.id} disabled={busy} onClick={() => selectTicket(item.id)} className={`w-full rounded-xl border p-3 text-left transition ${selectedId === item.id && !creating ? 'border-blue-200 bg-blue-50/60' : 'border-slate-100 hover:bg-slate-50'}`}>
                <div className="mb-2 flex items-center justify-between gap-2">{badge(item.status)}<span className="text-[10px] font-mono text-slate-400">#{item.id.slice(0, 8)}</span></div>
                <h3 className="line-clamp-2 text-xs font-bold text-slate-800">{item.title}</h3>
                <p className="mt-1 truncate text-[10px] text-slate-500">{topicName(item.topic)}</p>
                <p className="mt-2 text-[10px] text-slate-400">{formattedDate(item.updatedAt)}</p>
              </button>
            ))}
          </div>
        </aside>
        <div className={`${!selectedId && !creating ? 'hidden lg:flex' : 'flex'} min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white`}>
          {!creating && selectedId && (detailLoading || detailError) && <button type="button" onClick={() => setSelectedId(null)} className="m-5 flex shrink-0 items-center gap-1 text-xs text-slate-500 lg:hidden"><ArrowLeft className="h-4 w-4" />{text('Усі звернення', 'All tickets')}</button>}
          {creating ? <form onSubmit={handleCreate} className="min-h-0 space-y-4 overflow-y-auto p-5 md:p-6">
            <div className="flex items-center gap-3"><button type="button" disabled={busy} aria-label={text('Повернутися', 'Go back')} onClick={() => setCreating(false)}><ArrowLeft className="h-4 w-4 text-slate-500" /></button><h3 className="text-sm font-bold text-slate-900">{text('Нове звернення', 'New ticket')}</h3></div>
            {dictionaryError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{errorLabel(dictionaryError)} <button type="button" onClick={() => setReload(value => value + 1)} className="font-bold underline">{text('Повторити', 'Retry')}</button></p>}
            <label className="block space-y-1.5 text-xs font-semibold text-slate-600"><span>{text('Назва звернення', 'Title')}</span><input required maxLength={255} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} className={fieldClass} placeholder={text('Коротко опишіть питання', 'Briefly describe your request')} /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label className="block space-y-1.5 text-xs font-semibold text-slate-600"><span>{text('Тип звернення', 'Request type')}</span><select required value={type} disabled={busy || !types.length} onChange={event => setType(event.target.value as TicketType)} className={fieldClass}>{types.map(item => <option value={item.code} key={item.code}>{en ? item.nameEn : item.nameUk}</option>)}</select></label><label className="block space-y-1.5 text-xs font-semibold text-slate-600"><span>{text('Тема', 'Topic')}</span><select required value={topic} disabled={busy || topicsLoading || !creationTopics.length} onChange={event => setTopic(event.target.value)} className={fieldClass}><option value="">{topicsLoading ? text('Завантаження…', 'Loading…') : text('Оберіть тему', 'Choose a topic')}</option>{creationTopics.map(item => <option value={item.code} key={item.code}>{en ? item.nameEn : item.nameUk}</option>)}</select></label></div>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-600"><span>{text('Пріоритет', 'Priority')}</span><select value={priority} disabled={busy} onChange={event => setPriority(event.target.value as TicketPriority)} className={fieldClass}>{(['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const).map(value => <option value={value} key={value}>{priorityText[currentLanguage][value]}</option>)}</select></label>
            <label className="block space-y-1.5 text-xs font-semibold text-slate-600"><span>{text('Повідомлення', 'Message')}</span><textarea required maxLength={5000} rows={6} value={content} disabled={busy} onChange={event => setContent(event.target.value)} className={fieldClass} placeholder={text('Додайте деталі, необхідні для розгляду звернення', 'Include the details needed to process your request')} /></label>
            {attachmentInput(newFiles, 'new')}
            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4"><button type="button" disabled={busy} onClick={() => setCreating(false)} className="px-3 py-2 text-xs font-semibold text-slate-500">{text('Скасувати', 'Cancel')}</button><button type="submit" disabled={busy || !title.trim() || !content.trim() || !types.length || !topic || topicsLoading || !!dictionaryError} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{text('Надіслати звернення', 'Send ticket')}</button></div>
          </form> : detailLoading ? <div role="status" className="flex min-h-0 flex-1 items-center justify-center gap-2 text-xs text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{text('Завантаження листування…', 'Loading conversation…')}</div> : detailError ? <div role="alert" className="p-6 text-sm text-red-700">{errorLabel(detailError)} <button type="button" onClick={() => setDetailReload(value => value + 1)} className="font-bold underline">{text('Повторити', 'Retry')}</button></div> : details ? <div className="flex min-h-0 flex-1 flex-col">
            <header className="shrink-0 border-b border-slate-100 p-4 md:p-5">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><button type="button" onClick={() => setSelectedId(null)} className="mb-2 flex items-center gap-1 text-xs text-slate-500 lg:hidden"><ArrowLeft className="h-4 w-4" />{text('Усі звернення', 'All tickets')}</button><p className="mb-1 break-all text-[10px] font-mono text-slate-400">#{details.ticket.id}</p><h3 className="break-words text-sm font-bold text-slate-900">{details.ticket.title}</h3></div>{badge(details.ticket.status)}</div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>{topicName(details.ticket.topic)}</span><span>{text('Пріоритет', 'Priority')}: {priorityText[currentLanguage][details.ticket.priority]}</span><span>{text('Створено', 'Created')}: {formattedDate(details.ticket.createdAt)}</span></div>
            </header>
            <div role="log" aria-label={text('Листування зі службою підтримки', 'Support conversation')} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-slate-50/40 p-4 md:p-5">
              {!details.messages.length && <p className="text-xs text-slate-400">{text('Повідомлень ще немає.', 'No messages yet.')}</p>}
              {details.messages.map(message => <article key={message.id} className={`flex flex-col ${message.authorType === 'USER' ? 'items-end' : 'items-start'}`}><div className="mb-1 flex flex-wrap gap-x-2 text-[10px] text-slate-500"><b>{message.authorType === 'USER' ? username || text('Ви', 'You') : text('Підтримка банку', 'Bank support')}</b><span>{formattedDate(message.createdAt)}</span></div><div className={`max-w-[90%] rounded-2xl p-3.5 text-xs leading-relaxed ${message.authorType === 'USER' ? 'rounded-tr-none bg-slate-900 text-white' : 'rounded-tl-none border border-slate-200 bg-white text-slate-700'}`}><p className="whitespace-pre-wrap break-words">{message.content}</p>{(details.attachments[message.id] ?? []).map(file => <button type="button" key={file.id} disabled={(file.status ?? 'AVAILABLE') !== 'AVAILABLE'} onClick={() => download(details.ticket.id, file.id, file.fileName)} className="mt-3 flex max-w-full items-center gap-2 rounded-lg bg-blue-500/10 p-2 text-left text-[11px] disabled:cursor-not-allowed"><Download className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{file.fileName}</span><span className="shrink-0 opacity-60">{sizeLabel(file.sizeBytes)}</span>{file.status === 'CHECKING' && <span className="shrink-0">{text('Перевіряється на віруси', 'Being checked for viruses')}</span>}{file.status === 'BLOCKED' && <span className="shrink-0 font-semibold">{text('Заблоковано: знайдено вірус', 'Blocked: a virus was found')}</span>}</button>)}</div></article>)}
            </div>
            <div className="max-h-[48%] shrink-0 space-y-3 overflow-y-auto border-t border-slate-100 bg-white p-4 md:p-5 lg:max-h-[40%]">
              {ticketsApi.isActiveTicket(details.ticket.status) ? <form onSubmit={handleReply} className="space-y-3"><label className="block"><span className="sr-only">{text('Відповідь банку', 'Reply to the bank')}</span><textarea rows={2} required maxLength={5000} disabled={busy || !!pendingUpload} value={reply} onChange={event => setReply(event.target.value)} placeholder={text('Напишіть відповідь…', 'Write a reply…')} className={`${fieldClass} min-h-20 resize-y`} /></label><div className="flex flex-wrap items-center justify-between gap-3">{attachmentInput(replyFiles, 'reply')}<button type="submit" disabled={busy || !reply.trim() || !!pendingUpload} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{text('Надіслати', 'Send')}</button></div></form> : <p className="text-xs text-slate-500">{details.ticket.status === 'RESOLVED' ? text('Банк вирішив звернення. Ви можете оцінити відповідь і закрити його.', 'The bank resolved this ticket. You can rate the reply and close it.') : text('Листування завершено. Для нового питання створіть звернення.', 'This conversation has ended. Create a ticket for a new request.')}</p>}
              {details.ticket.status !== 'CLOSED' && !closing && <button type="button" disabled={busy || !!pendingUpload} onClick={() => setClosing(true)} className="text-xs font-semibold text-slate-500 underline disabled:opacity-50">{text('Закрити звернення', 'Close ticket')}</button>}
              {closing && <form onSubmit={handleClose} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><h4 className="text-xs font-bold text-slate-800">{text('Закриття звернення', 'Close this ticket')}</h4><label className="block space-y-1 text-xs text-slate-600"><span>{text('Оцінка відповіді (необов’язково)', 'Rate the reply (optional)')}</span><select value={rating} disabled={busy} onChange={event => setRating(event.target.value)} className={fieldClass}><option value="">{text('Без оцінки', 'No rating')}</option>{[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} / 5</option>)}</select></label><label className="block space-y-1 text-xs text-slate-600"><span>{text('Відгук (необов’язково)', 'Feedback (optional)')}</span><textarea maxLength={2000} rows={2} value={feedback} disabled={busy} onChange={event => setFeedback(event.target.value)} className={fieldClass} /></label><div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setClosing(false)} className="text-xs text-slate-500">{text('Скасувати', 'Cancel')}</button><button type="submit" disabled={busy || !!pendingUpload} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{text('Закрити звернення', 'Close ticket')}</button></div></form>}
              {details.ticket.satisfactionRating && <p className="text-xs text-slate-500">{text('Ваша оцінка', 'Your rating')}: {details.ticket.satisfactionRating} / 5</p>}
              {details.ticket.userFeedback && <p className="whitespace-pre-wrap text-xs text-slate-500">{details.ticket.userFeedback}</p>}
            </div>
          </div> : <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-slate-400"><MessageSquare className="h-10 w-10 text-slate-200" /><p className="text-xs">{text('Оберіть звернення або створіть нове.', 'Select a ticket or create a new one.')}</p></div>}
        </div>
      </div>
    </section>
  );
};
