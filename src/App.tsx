import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import type { LedgerEntry } from './data/types';
import { listEntries, saveEntry, saveEntries } from './data/ledger';
import { isCloudConfigured, syncPending, type SyncState } from './data/sync';
import { parseUtterance, spokenFallback } from './voice/parser';
import { createSpeechRecognition, speakReply, type SpeechRecognitionLike } from './voice/speech';

const rupees = (value: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.max(0, value));
const rupeeBalance = (value: number) => `${value < 0 ? '−' : ''}₹${rupees(Math.abs(value))}`;
const getDayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `entry-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const haptic = (pattern: number | number[]) => { if ('vibrate' in navigator) navigator.vibrate(pattern); };

const dayLabel = new Intl.DateTimeFormat('hi-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

type VoiceStatus = 'idle' | 'listening' | 'processing';

function App() {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [syncState, setSyncState] = useState<SyncState>(navigator.onLine ? (isCloudConfigured() ? 'local' : 'local') : 'offline');
  const [reply, setReply] = useState('Boliye, aaj ka kaam likh doon.');
  const [latestPhrase, setLatestPhrase] = useState('');
  const [interim, setInterim] = useState('');
  const [fallbackVisible, setFallbackVisible] = useState(false);
  const [manualText, setManualText] = useState('');
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [contractorPhone, setContractorPhone] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | undefined>(undefined);
  const transcriptRef = useRef('');
  const startedRef = useRef(false);
  const handledRef = useRef(false);
  const entriesRef = useRef<LedgerEntry[]>([]);

  const setLedger = useCallback((next: LedgerEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await listEntries();
      setLedger(data);
    } catch (error) {
      setReply(error instanceof Error ? error.message : 'Ledger khul nahi paya.');
    } finally {
      setLoaded(true);
    }
  }, [setLedger]);

  useEffect(() => {
    void refresh();
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const online = () => { setSyncState(isCloudConfigured() ? 'local' : 'local'); };
    const offline = () => setSyncState('offline');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      recognitionRef.current?.abort();
    };
  }, [refresh]);

  const todayEntries = useMemo(() => entries.filter((entry) => entry.dayKey === getDayKey()), [entries]);
  const todayHours = todayEntries.reduce((sum, entry) => sum + (entry.hours ?? 0), 0);
  const todayBalance = todayEntries.reduce((sum, entry) => sum + (entry.earnedRupees ?? 0) - (entry.advanceRupees ?? 0), 0);
  const unsyncedCount = entries.filter((entry) => !entry.syncedAt).length;

  const maybeSync = useCallback(async (updated: LedgerEntry[]) => {
    if (!navigator.onLine) {
      setSyncState('offline');
      return;
    }
    if (!isCloudConfigured()) {
      setSyncState('local');
      return;
    }
    const pending = updated.filter((entry) => !entry.syncedAt);
    if (!pending.length) {
      setSyncState('synced');
      return;
    }
    setSyncState('syncing');
    try {
      const synced = await syncPending(pending);
      const syncedMap = new Map(synced.map((entry) => [entry.id, entry]));
      const merged = updated.map((entry) => syncedMap.get(entry.id) ?? entry);
      await saveEntries(merged);
      setLedger(merged);
      setSyncState('synced');
    } catch {
      setSyncState('error');
    }
  }, [setLedger]);

  useEffect(() => {
    const resumeSync = () => { void maybeSync(entriesRef.current); };
    window.addEventListener('online', resumeSync);
    if (loaded && navigator.onLine) resumeSync();
    return () => window.removeEventListener('online', resumeSync);
  }, [loaded, maybeSync]);

  const saveAndRefresh = useCallback(async (entry: LedgerEntry) => {
    const current = entriesRef.current;
    const withoutOld = current.filter((item) => item.id !== entry.id);
    const updated = [entry, ...withoutOld].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    await saveEntry(entry);
    setLedger(updated);
    void maybeSync(updated);
  }, [maybeSync, setLedger]);

  const recentContractor = entries.find((entry) => entry.contractor)?.contractor;
  const recentSite = entries.find((entry) => entry.site)?.site;

  const processUtterance = useCallback(async (raw: string) => {
    const spoken = raw.trim();
    setVoiceStatus('processing');
    setInterim('');
    haptic([12, 35, 12]);
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
    const parsed = parseUtterance(spoken);
    if (!parsed.understandable) setFallbackVisible(true);
    let nextReply = parsed.reply;
    setLatestPhrase(spoken);

    if (parsed.intent === 'settle') {
      setWeeklyOpen(true);
    } else if (parsed.intent === 'advance' && parsed.entities.amount !== undefined) {
      const entry: LedgerEntry = {
        id: makeId(), kind: 'advance', createdAt: new Date().toISOString(), dayKey: getDayKey(),
        advanceRupees: parsed.entities.amount, contractor: parsed.entities.contractor ?? recentContractor,
        site: parsed.entities.site ?? recentSite, phrase: spoken,
      };
      await saveAndRefresh(entry);
    } else if (parsed.intent === 'clock_in') {
      const entry: LedgerEntry = {
        id: makeId(), kind: 'work', createdAt: new Date().toISOString(), dayKey: getDayKey(),
        clockIn: parsed.entities.time, contractor: parsed.entities.contractor ?? recentContractor,
        site: parsed.entities.site ?? recentSite, phrase: spoken,
      };
      await saveAndRefresh(entry);
    } else if (parsed.intent === 'clock_out') {
      const openShift = entriesRef.current.find((entry) => entry.kind === 'work' && entry.dayKey === getDayKey() && entry.clockIn && !entry.clockOut);
      const startMinutes = openShift?.clockIn?.split(':').map(Number);
      const endMinutes = parsed.entities.time?.split(':').map(Number);
      const elapsedMinutes = startMinutes && endMinutes ? endMinutes[0]! * 60 + endMinutes[1]! - (startMinutes[0]! * 60 + startMinutes[1]!) : undefined;
      const adjustedElapsed = elapsedMinutes !== undefined && elapsedMinutes < 0 ? elapsedMinutes + 24 * 60 : elapsedMinutes;
      const elapsedHours = adjustedElapsed !== undefined ? Math.round((adjustedElapsed / 60) * 100) / 100 : undefined;
      const recordedHours = parsed.entities.hours ?? openShift?.hours ?? elapsedHours;
      if (recordedHours === undefined) {
        nextReply = 'Kaam khatam darj karne ke liye shuru ka samay ya ghante batayiye.';
        setFallbackVisible(true);
      } else {
        const entry: LedgerEntry = {
          id: openShift?.id ?? makeId(), kind: 'work', createdAt: openShift?.createdAt ?? new Date().toISOString(), dayKey: getDayKey(),
          clockIn: openShift?.clockIn, clockOut: parsed.entities.time,
          hours: recordedHours,
          earnedRupees: parsed.entities.amount ?? openShift?.earnedRupees,
          contractor: parsed.entities.contractor ?? openShift?.contractor ?? recentContractor,
          site: parsed.entities.site ?? openShift?.site ?? recentSite, phrase: spoken,
        };
        await saveAndRefresh(entry);
      }
    } else if (parsed.intent === 'correction' && parsed.entities.hours !== undefined) {
      const latestWork = entriesRef.current.find((entry) => entry.kind === 'work' && entry.dayKey === getDayKey());
      if (latestWork) {
        const corrected = { ...latestWork, hours: parsed.entities.hours, phrase: `${latestWork.phrase} · correction: ${spoken}`, syncedAt: undefined };
        await saveAndRefresh(corrected);
      } else {
        nextReply = 'Pehle aaj ka kaam boliye, phir main sudhaar doonga.';
      }
    } else if (parsed.intent === 'work') {
      const entry: LedgerEntry = {
        id: makeId(), kind: 'work', createdAt: new Date().toISOString(), dayKey: getDayKey(),
        hours: parsed.entities.hours, earnedRupees: parsed.entities.amount,
        contractor: parsed.entities.contractor ?? recentContractor,
        site: parsed.entities.site ?? recentSite, phrase: spoken,
      };
      await saveAndRefresh(entry);
    }

    setReply(nextReply);
    setVoiceStatus('idle');
    speakReply(nextReply);
  }, [recentContractor, recentSite, saveAndRefresh]);

  const startListening = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (voiceStatus !== 'idle') return;
    haptic(35);
    transcriptRef.current = '';
    handledRef.current = false;
    setInterim('');
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setFallbackVisible(true);
      setReply('Is browser mein awaaz nahi chal rahi. Neeche bolkar likhein.');
      return;
    }
    recognitionRef.current = recognition;
    startedRef.current = false;
    recognition.onstart = () => { startedRef.current = true; setVoiceStatus('listening'); };
    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result?.[0]) continue;
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      if (finalText) transcriptRef.current = `${transcriptRef.current} ${finalText}`.trim();
      setInterim(interimText);
    };
    recognition.onerror = (event) => {
      if (event.error !== 'aborted') setFallbackVisible(true);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setReply('Mic ki permission dein, phir dobara dabaiye.');
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setReply(spokenFallback);
      }
    };
    recognition.onend = () => {
      if (handledRef.current) return;
      handledRef.current = true;
      if (!startedRef.current && !transcriptRef.current) {
        setVoiceStatus('idle');
        setFallbackVisible(true);
        return;
      }
      void processUtterance(transcriptRef.current || '');
    };
    try {
      recognition.start();
      setVoiceStatus('listening');
    } catch {
      setVoiceStatus('idle');
      setReply('Mic abhi taiyaar nahi. Ek baar phir dabaiye.');
      setFallbackVisible(true);
    }
  };

  const stopListening = () => {
    if (voiceStatus !== 'listening') return;
    haptic(18);
    recognitionRef.current?.stop();
  };

  const submitManual = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manualText.trim()) return;
    setFallbackVisible(false);
    void processUtterance(manualText);
    setManualText('');
  };

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekEntries = entries.filter((entry) => new Date(entry.createdAt).getTime() >= sevenDaysAgo);
  const weekHours = weekEntries.reduce((sum, entry) => sum + (entry.hours ?? 0), 0);
  const weekEarned = weekEntries.reduce((sum, entry) => sum + (entry.earnedRupees ?? 0), 0);
  const weekAdvance = weekEntries.reduce((sum, entry) => sum + (entry.advanceRupees ?? 0), 0);
  const weekBalance = weekEarned - weekAdvance;
  const whatsappText = `Namaste${recentContractor ? ` ${recentContractor} ji` : ''}, pichhle 7 din ka kaam: ${weekHours} ghante. Kamai: ₹${rupees(weekEarned)}. Advance: ₹${rupees(weekAdvance)}. Baaki: ${rupeeBalance(weekBalance)}. — Shramik-Vani`;
  const whatsappHref = `https://wa.me/${contractorPhone.replace(/\D/g, '')}?text=${encodeURIComponent(whatsappText)}`;

  const syncLabel = !navigator.onLine || syncState === 'offline' ? 'OFFLINE · PHONE MEIN SAFE' : syncState === 'syncing' ? 'SYNC HO RAHA HAI' : syncState === 'synced' ? 'CLOUD PAR SAFE' : syncState === 'error' ? 'SYNC RUKA · PHONE MEIN SAFE' : 'PHONE MEIN SAFE';

  return (
    <main className="app-shell">
      <header className="topline">
        <div className="brand-mark" aria-hidden="true"><span className="brand-check">✓</span></div>
        <div className="brand-copy"><span className="brand-kicker">ROZ KA HISAAB</span><strong>Shramik-Vani</strong></div>
        <div className={`sync-pill ${syncState === 'error' ? 'sync-error' : ''}`} aria-live="polite"><span className="sync-dot" />{syncLabel}</div>
      </header>

      <section className="summary" aria-live="polite">
        <p className="date-line">{dayLabel} <span>·</span> आज</p>
        <p className="summary-intro">Aaj ka kaam:</p>
        <div className="hours-line"><span className="hours-number">{loaded ? todayHours : '…'}</span><span className="hours-unit">ghante</span></div>
        <div className="money-row"><span className="rupee-icon">₹</span><div><span className="money-label">Paisa</span><strong>{loaded ? rupeeBalance(todayBalance) : '₹…'}</strong></div></div>
        <div className="voice-response" aria-live="assertive">
          <span className="response-spark" aria-hidden="true">✳</span>
          <div><span className="response-label">SHRAMIK-VANI</span><p>{voiceStatus === 'processing' ? 'Processing...' : reply}</p>{latestPhrase && voiceStatus === 'idle' && <small>“{latestPhrase}”</small>}</div>
        </div>
        {fallbackVisible && <form className="manual-form" onSubmit={submitManual}><label htmlFor="manual-voice">Yahan bolkar likhein</label><div><input id="manual-voice" value={manualText} onChange={(event) => setManualText(event.target.value)} placeholder="Jaise: aaj 8 ghante kaam kiya" autoFocus /><button type="submit">Darj karein</button></div></form>}
        {syncState === 'error' && <p className="sync-note">Internet milte hi phir sync hoga. Aapka hisaab phone mein safe hai.</p>}
      </section>

      <div className="voice-prompt" aria-live="polite">
        {voiceStatus === 'listening' ? <><span className="live-dot" /> SUN RAHA HOON{interim && <span className="interim-text"> · {interim}</span>}</> : voiceStatus === 'processing' ? <><span className="processing-spinner" /> AAPKA HISAAB LIKH RAHA HOON</> : <><span className="tap-indicator">↓</span> BOLNE KE LIYE DABA KAR RAKHEIN</>}
      </div>
      <button
        className={`ptt-button ${voiceStatus === 'listening' ? 'is-listening' : ''} ${voiceStatus === 'processing' ? 'is-processing' : ''}`}
        type="button"
        aria-label={voiceStatus === 'listening' ? 'Bolna khatm, chhod dein' : 'Bolne ke liye dabakar rakhein'}
        aria-pressed={voiceStatus === 'listening'}
        disabled={voiceStatus === 'processing'}
        onPointerDown={startListening}
        onPointerUp={stopListening}
        onPointerCancel={stopListening}
        onContextMenu={(event) => event.preventDefault()}
      >
        <span className="ptt-ring"><span className="mic-icon" aria-hidden="true"><svg viewBox="0 0 40 40" role="presentation"><rect x="14" y="5" width="12" height="22" rx="6"/><path d="M9 19v1a11 11 0 0 0 22 0v-1M20 31v5M14 36h12"/></svg></span></span>
        <span className="ptt-label">{voiceStatus === 'listening' ? 'BAS, HO GAYA' : voiceStatus === 'processing' ? 'SOCH RAHA HOON…' : 'BOLIYE'}</span>
        <span className="ptt-subtitle">{voiceStatus === 'listening' ? 'Bolna band ho to chhod dein' : 'Kaam, advance ya hisaab'}</span>
        {voiceStatus === 'listening' && <span className="wave-bars" aria-hidden="true"><i/><i/><i/><i/><i/><i/><i/></span>}
      </button>
      <footer className="footer-line">
        <span><span className="shield-icon">✓</span> {unsyncedCount > 0 ? `${unsyncedCount} HISAB PHONE MEIN SAFE` : 'AAPKA HISAAB AAPKE PAAS'}</span>
        <button type="button" className="weekly-link" onClick={() => setWeeklyOpen(true)}>HAFTAY KA HISAAB <span>↗</span></button>
      </footer>

      {weeklyOpen && <div className="modal-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) setWeeklyOpen(false); }}><section className="weekly-sheet" role="dialog" aria-modal="true" aria-labelledby="weekly-heading">
        <button className="close-button" type="button" aria-label="Band karein" onClick={() => setWeeklyOpen(false)}>×</button>
        <p className="sheet-kicker">PICHHLE 7 DIN</p><h2 id="weekly-heading">Haftay ka hisaab</h2>
        <div className="week-stat"><span>Kaam</span><strong>{weekHours} ghante</strong></div>
        <div className="week-stat"><span>Kamai darj</span><strong>₹{rupees(weekEarned)}</strong></div>
        <div className="week-stat"><span>Advance</span><strong>− ₹{rupees(weekAdvance)}</strong></div>
        <div className="week-total"><span>Baaki paisa</span><strong>{rupeeBalance(weekBalance)}</strong></div>
        {!recentContractor && <p className="contractor-hint">WhatsApp khulne ke baad thekedar chunein. Chahein to number yahan likhein.</p>}
        <label className="phone-label" htmlFor="contractor-phone">THEKEDAR KA WHATSAPP NUMBER <span>(+91 ke saath)</span></label>
        <input className="phone-input" id="contractor-phone" type="tel" inputMode="tel" value={contractorPhone} onChange={(event) => setContractorPhone(event.target.value)} placeholder="98765 43210" />
        <a className="whatsapp-button" href={whatsappHref} target="_blank" rel="noreferrer" onClick={() => setWeeklyOpen(false)}><span className="whatsapp-mark">W</span> WhatsApp par bhejein <span>→</span></a>
        <p className="sheet-footnote">Aap message bhejne se pehle dekh sakte hain.</p>
      </section></div>}
      <span className="sr-only" aria-live="polite">{latestPhrase || (loaded ? `${todayHours} ghante, ${rupeeBalance(todayBalance)}` : '')}</span>
    </main>
  );
}

export default App;
