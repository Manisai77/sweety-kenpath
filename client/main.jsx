import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SLOTS, validateReading } from '../server/domain.js';
import './styles.css';

async function api(path, { method='GET', body, signal } = {}) {
  const options = { method, signal, credentials: 'same-origin' };
  if (method !== 'GET') {
    options.headers = { 'Content-Type':'application/json' };
    options.body = JSON.stringify(body ?? {});
  }
  const response = await fetch('/api' + path, options);
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || 'Request failed.'), { status:response.status });
  return data;
}
const dateLabel = (date, style='medium') => new Intl.DateTimeFormat('en-IN', {
  dateStyle:style, timeZone:'UTC'
}).format(new Date(date + 'T00:00:00Z'));
const displayDate = (range) => range[0] === range[1] ? dateLabel(range[0]) : range.map(date => dateLabel(date)).join(' – ');
const emptyForm = (date) => ({ id:null,date,slot:'1',glucose:'' });

function Mark() {
  return <div className="brand"><span className="mark" aria-hidden="true">
    <svg viewBox="0 0 32 32" width="22" height="22" fill="none">
      <path d="M16 4.5c-2.9 4.2-8 9.1-8 14.2a8 8 0 0 0 16 0c0-5.1-5.1-10-8-14.2Z" stroke="currentColor" strokeWidth="2"/>
      <path d="M11.5 19h3l1.6-3 1.5 5 1.2-2h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg></span><span>Sweety<small>GLUCOSE JOURNAL</small></span></div>;
}

function Auth({ signedIn }) {
  const [mode,setMode] = useState('login');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const registering = mode === 'register';
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      signedIn(await api('/auth/' + mode,{ method:'POST',body:values }));
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <main className="auth-layout shell">
    <section className="intro">
      <Mark />
      <div className="intro-copy">
        <p className="eyebrow">YOUR DAILY JOURNAL</p>
        <h1>Small check-ins.<br/>A clearer picture.</h1>
        <p>Log your blood glucose readings in four daily slots and review your history by day or month.</p>
        <ul className="intro-list"><li>Four time slots per day</li><li>Daily and monthly summaries</li><li>Readings private to your account</li></ul>
      </div>
      <small>For recordkeeping only. Not medical advice.</small>
    </section>
    <section className="surface auth-card" aria-labelledby="auth-heading">
      <p className="eyebrow">WELCOME TO SWEETY</p>
      <h2 id="auth-heading">{registering ? 'Create your account' : 'Sign in to your journal'}</h2>
      <p className="muted">{registering ? 'Start with a name, email and password.' : 'Pick up where you left off.'}</p>
      <form key={mode} onSubmit={submit}>
        {registering && <label>Name<input name="name" autoComplete="name" maxLength="100" required/></label>}
        <label>Email<input name="email" type="email" autoComplete="email" maxLength="254" required/></label>
        <label>Password<input name="password" type="password" minLength={registering ? 8 : undefined}
          autoComplete={registering ? 'new-password' : 'current-password'} required/></label>
        {registering && <small className="muted">Use at least 8 characters.</small>}
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}</button>
      </form>
      <button type="button" className="text-button" disabled={busy} onClick={() => { setMode(registering ? 'login' : 'register');setError(''); }}>
        {registering ? 'Already have an account? Sign in' : 'New to Sweety? Create an account'}
      </button>
    </section>
  </main>;
}

function Report({ title, report, active }) {
  return <article className={'surface report' + (active ? ' featured' : '')}>
    <div className="report-title"><h3>{title}</h3><span>{report.count} {report.count === 1 ? 'reading' : 'readings'}</span></div>
    <p className="range">{displayDate(report.range)}</p>
    {report.count ? <dl className="metrics">
      <div><dt>Low</dt><dd>{report.low} <small>mg/dL</small></dd></div>
      <div><dt>Average</dt><dd>{report.average.toFixed(1)} <small>mg/dL</small></dd></div>
      <div><dt>High</dt><dd>{report.high} <small>mg/dL</small></dd></div>
    </dl> : <p className="empty-report">No readings in this period yet.</p>}
  </article>;
}

function Journal({ session, signedOut }) {
  const [date,setDate] = useState(session.today);
  const [refresh,setRefresh] = useState(0);
  const [today,setToday] = useState(session.today);
  const [data,setData] = useState(null);
  const [loadError,setLoadError] = useState('');
  const [form,setForm] = useState(emptyForm(session.today));
  const [formError,setFormError] = useState('');
  const [actionError,setActionError] = useState('');
  const [notice,setNotice] = useState('');
  const [saving,setSaving] = useState(false);
  const [confirmDelete,setConfirmDelete] = useState(null);
  const [busyDelete,setBusyDelete] = useState(false);
  const [signingOut,setSigningOut] = useState(false);
  const current = data?.date === date ? data : null;
  const readings = current?.reports.daily.readings ?? [];
  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    api('/dashboard?date=' + encodeURIComponent(date),{ signal:controller.signal })
      .then(result => { setData(result);setToday(result.today); })
      .catch(err => {
        if (err.name === 'AbortError') return;
        if (err.status === 401) return signedOut();
        setLoadError(err.message);
      });
    return () => controller.abort();
  },[date,refresh,signedOut]);
  function chooseDate(value) {
    if (!value || value > today) return;
    setDate(value);setForm(emptyForm(value));setFormError('');setActionError('');setNotice('');setConfirmDelete(null);
  }
  function edit(reading) {
    setForm({ ...reading, slot:String(reading.slot),glucose:String(reading.glucose) });
    setFormError('');setNotice('');
    document.getElementById('entry-title')?.focus();
  }
  async function persist(event) {
    event.preventDefault(); setFormError('');setNotice('');
    const body = { date:form.date,slot:Number(form.slot),glucose: form.glucose === '' ? '' : Number(form.glucose) };
    const invalid = validateReading(body,today);
    if (invalid) { setFormError(invalid);return; }
    setSaving(true);
    try {
      await api(form.id ? '/readings/' + form.id : '/readings',{method:form.id ? 'PUT' : 'POST',body});
      setDate(body.date);setForm(emptyForm(body.date));setNotice(form.id ? 'Reading updated.' : 'Reading saved.');
      setRefresh(n=>n+1);
    } catch (err) {
      if (err.status === 401) signedOut();
      else setFormError(err.message);
    } finally { setSaving(false); }
  }
  async function remove(reading) {
    setBusyDelete(true);setActionError('');setNotice('');
    try {
      await api('/readings/' + reading.id,{ method:'DELETE' });
      if (form.id === reading.id) setForm(emptyForm(date));
      setConfirmDelete(null);setNotice('Reading deleted.');setRefresh(n=>n+1);
    } catch (err) {
      if (err.status === 401) signedOut();
      else setActionError(err.message);
    } finally { setBusyDelete(false); }
  }
  async function logout() {
    setSigningOut(true);setActionError('');
    try { await api('/auth/logout',{method:'POST'});signedOut(); }
    catch (err) { setActionError(err.message);setSigningOut(false); }
  }
  return <div className="shell">
    <header className="top"><Mark/><div className="account"><span>{session.user.name}</span>
      <button className="subtle" disabled={signingOut} onClick={logout}>{signingOut ? 'Signing out…' : 'Sign out'}</button></div></header>
    <main>
      <section className="hero">
        <div><p className="eyebrow">PERSONAL GLUCOSE JOURNAL</p><h1>Your readings</h1>
          <p className="muted">Record a reading, then see how your day and month add up.</p></div>
        <div className="date-controls"><label>Viewing date<input type="date" value={date} max={today}
          onChange={e=>chooseDate(e.target.value)} disabled={saving || busyDelete}/></label>
          <button type="button" className="subtle" onClick={()=>chooseDate(today)} disabled={date===today || saving || busyDelete}>Today</button></div>
      </section>
      <div className="dashboard">
        <section className="surface entry" aria-labelledby="entry-title">
          <p className="eyebrow">READING ENTRY</p><h2 id="entry-title" tabIndex="-1">{form.id ? 'Edit reading' : 'Log a reading'}</h2>
          <p className="muted">One reading per slot, up to four per day.</p>
          <form onSubmit={persist} noValidate>
            <fieldset disabled={saving || busyDelete}>
              <label>Reading date<input type="date" max={today} value={form.date} onChange={e=>setForm({...form,date:e.target.value})} required/></label>
              <label>Time slot<select value={form.slot} onChange={e=>setForm({...form,slot:e.target.value})}>
                {SLOTS.map((label,i)=><option key={label} value={i+1}>{label}</option>)}</select></label>
              <label>Glucose (mg/dL)<input type="number" min="40" max="600" step="1" inputMode="numeric" placeholder="e.g. 105"
                value={form.glucose} onChange={e=>setForm({...form,glucose:e.target.value})} required aria-describedby="glucose-help"/></label>
              <small className="muted" id="glucose-help">Enter a whole number from 40 to 600.</small>
              {formError && <p className="notice error" role="alert">{formError}</p>}
              <button className="primary">{saving ? 'Saving…' : form.id ? 'Save changes' : 'Save reading'}</button>
              {form.id && <button type="button" className="subtle" onClick={()=>{setForm(emptyForm(date));setFormError('');}}>Cancel edit</button>}
            </fieldset>
          </form>
        </section>
        <section className="surface timeline" aria-labelledby="daily-title">
          <p className="eyebrow">DAILY LOG</p><h2 id="daily-title">{dateLabel(date,'full')}</h2>
          {notice && <p className="notice success" role="status">{notice}</p>}
          {actionError && <p className="notice error" role="alert">{actionError}</p>}
          {loadError ? <><p className="notice error" role="alert">{loadError}</p><button type="button" className="subtle" onClick={()=>setRefresh(n=>n+1)}>Try again</button></> :
          !current ? <p role="status" className="muted">Loading your readings…</p> : <>
            <p className="muted">{readings.length ? readings.length + ' of 4 slots filled.' : 'Nothing logged yet. Add your first reading for this day.'}</p>
            <ul className="slots">
            {SLOTS.map((label,i)=>{
              const reading = readings.find(r=>r.slot===i+1);
              return <li key={label}><div><span className="slot-number">{String(i+1).padStart(2,'0')}</span><strong>{label}</strong>
                {reading ? <span className="value">{reading.glucose} <small>mg/dL</small></span> : <span className="unlogged">Not logged</span>}</div>
                {reading && (confirmDelete===reading.id ? <div className="row-actions"><span>Delete this reading?</span>
                  <button type="button" className="danger" disabled={busyDelete || saving} onClick={()=>remove(reading)}>Delete</button>
                  <button type="button" className="subtle" disabled={busyDelete} onClick={()=>setConfirmDelete(null)}>Keep</button>
                </div> : <div className="row-actions">
                  <button type="button" className="text-button" disabled={saving || busyDelete} onClick={()=>edit(reading)} aria-label={'Edit ' + label}>Edit</button>
                  <button type="button" className="text-button remove" disabled={saving || busyDelete} onClick={()=>setConfirmDelete(reading.id)} aria-label={'Delete ' + label}>Delete</button>
                </div>)}
              </li>;
            })}
            </ul>
          </>}
        </section>
      </div>
      <section className="reports" aria-labelledby="reports-title">
        <h2 id="reports-title">Glucose reports</h2>
        {current && !loadError && <div className="report-grid">
          <Report title="Daily" report={current.reports.daily} active/>
          <Report title="Month to date" report={current.reports.monthToDate}/>
          <Report title="Previous month" report={current.reports.monthly}/>
        </div>}
      </section>
      <footer className="foot">Dates use {session.timezone}. For recordkeeping only. Not medical advice.</footer>
    </main>
  </div>;
}

function App() {
  const [session,setSession] = useState(undefined);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const leave = React.useCallback(() => setSession(null),[]);
  useEffect(()=>{
    const controller = new AbortController();
    setError('');
    api('/auth/session',{ signal:controller.signal })
      .then(setSession)
      .catch(err=>{ if (err.name!=='AbortError') { if (err.status!==401) setError('Could not reach Sweety. Check that the server is running.');setSession(null); } });
    return ()=>controller.abort();
  },[attempt]);
  if (session===undefined) return <main className="shell loading" role="status">Loading Sweety…</main>;
  if (error) return <main className="shell loading"><p role="alert">{error}</p><button className="subtle" onClick={()=>{setSession(undefined);setAttempt(n=>n+1);}}>Try again</button></main>;
  return session ? <Journal session={session} signedOut={leave}/> : <Auth signedIn={setSession}/>;
}
createRoot(document.getElementById('root')).render(<App/>);
