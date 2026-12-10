import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { createRoot } from 'react-dom/client';
import {
  activeRead, presentStart, presentFrame, presentLoading, presentReadEnded,
  presentOverview, presentPrivacy, presentActivity, presentEngagement, presentAccounts,
} from '../../src/ui';
import type { ActivityAccountView, PageId, PageLink, ReadModel, WorkspaceActions, WorkspaceState, WorkspaceStore } from '../../src/ui';
import { BrighterStart } from './BrighterStart';
import { Result, Section, Status, Table } from './dashboard-components';
import { LandingSite } from './LandingSite';
import { AccountGuide, ReportPath, pathTarget } from './AccountGuide';
import type { AccountPath } from './AccountGuide';
import './style.css';
import './demo-scenario.css';

// The composed app (live, or the test entry's). Set once by mount(), before the first render.
let actions!: WorkspaceActions;
let store!: WorkspaceStore;
let demoIds: string[] = [];

function Jump({ link }: { link: PageLink }) {
  return <button className="text-button" type="button" onClick={() => actions.selectPage(link.page)}>{link.label} →</button>;
}

function Timeline({ timeline }: { timeline: ActivityAccountView['timeline'] }) {
  const max = Math.max(1, ...timeline.points.map(p => p.value ?? 0));
  return <Section title={timeline.title} help={timeline.help}>
    {timeline.statusText && <Status text={timeline.statusText} />}
    {timeline.points.length ? <>
      <div className="plot" aria-hidden="true">
        {timeline.points.map(p => <div key={p.date} className="bar-slot" title={p.date + ': ' + p.valueText}>
          {p.value === null ? <span className="unknown-mark" /> : <span className="bar" style={{ height: (p.value / max * 100) + '%' }} />}
        </div>)}
      </div>
      <div className="axis" aria-hidden="true">{timeline.axisLabels.filter((_, i, all) => all.length <= 3 || i === 0 || i === all.length - 1).map(i => (
        <span key={i} style={{ left: (timeline.points.length === 1 ? 0 : i / (timeline.points.length - 1) * 100) + '%' }}>{timeline.points[i]?.date}</span>
      ))}</div>
      <details><summary>View chart data</summary><Table headers={[timeline.labelHeader, timeline.valueHeader]}
        rows={timeline.points.map(p => ({ id: p.date, cells: [p.date, p.valueText] }))} /></details>
    </> : <p>{timeline.emptyText}</p>}
    {timeline.notes.map(note => <p key={note} className="muted">{note}</p>)}
  </Section>;
}

function Page({ state, model, history }: { state: WorkspaceState; model: ReadModel; history: boolean }) {
  const reads = [model];
  if (state.page === 'overview') {
    const page = presentOverview(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      <div className="spread">
        <Section featured title="Public records" help={a.records.help}>
          <Result value={a.records.totalText} status={a.records.statusText} />
          {a.records.reasonText && <p className="result-context">{a.records.reasonText}</p>}
          <Jump link={a.records.link} />
          <dl>{a.records.top.map(r => <div key={r.id}><dt>{r.name}</dt><dd>{r.valueText} <small>{r.statusText}</small></dd></div>)}</dl>
        </Section>
        <Section title="Posting activity" help={a.posting.help}>
          <Result value={a.posting.headline} status={a.posting.statusText} compact />
          <p>{a.posting.breakdown}</p>{a.posting.reasonText && <p>{a.posting.reasonText}</p>}
        </Section>
      </div>
      <Section title="Highlights" help={a.highlights.help}>
        {a.highlights.items.map(item => <div key={item.id}><h4>{item.title}</h4><p>{item.text}</p></div>)}
        {a.highlights.emptyText && <p>{a.highlights.emptyText}</p>}<Jump link={a.highlights.link} />
      </Section>
      <div className="coverage"><span>{a.coverage.text}</span><Jump link={a.coverage.link} /></div>
    </article>)}</>;
  }
  if (state.page === 'privacy') {
    const page = presentPrivacy(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      {history && <Section title="Public identity" help={a.identity.help}><dl>{a.identity.facts.map(f => <div key={f.label}><dt>{f.label}</dt>
        <dd>{f.href ? <a href={f.href}>{f.value}</a> : f.value}{f.code && <code>{f.code}</code>}{f.note && <small>{f.note}</small>}</dd></div>)}</dl><p><Jump link={{ page: "accounts", label: "Check what was read" }} /></p></Section>}
      {a.blocks && <Section featured title={a.blocks.heading}><Result value={a.blocks.countText} compact /><p>{a.blocks.body}</p><p>{a.blocks.action}</p></Section>}
      <Section featured={!a.blocks} title="Public records" help={a.records.help}><p className={!a.blocks ? "key-result" : undefined}>{a.records.summary}</p>{a.records.groups.map(g => <div key={g.code}>
        <h4>{g.name}</h4>{g.note && <p>{g.note}</p>}
        <Table headers={['Record', 'Count', 'What is public']} rows={g.rows.map(r => ({ id: r.id, cells: [
          <>{r.name}<code>{r.code}</code></>, <>{r.valueText} <small>{r.statusText}</small>{r.reasonText && <p>{r.reasonText}</p>}</>, r.meaning,
        ] }))} />
      </div>)}</Section>

      {!history && <Section title="Public identity" help={a.identity.help}><dl>{a.identity.facts.map(f => <div key={f.label}><dt>{f.label}</dt>
        <dd>{f.href ? <a href={f.href}>{f.value}</a> : f.value}{f.code && <code>{f.code}</code>}{f.note && <small>{f.note}</small>}</dd></div>)}</dl></Section>}
    </article>)}</>;
  }
  if (state.page === 'activity') {
    const page = presentActivity(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      <Section featured title="Posting summary" help={a.summary.help}>
        {a.summary.reasonText && <p className="key-result">{a.summary.reasonText}</p>}
        {a.summary.rows.filter(r => r.id === 'activity.posts').map(r => <div className="featured-value" key={r.id}>
          <Result value={r.valueText} status={r.statusText} /><div>{r.label} <small>{r.note}</small></div>
        </div>)}
      </Section>
      <Timeline timeline={a.timeline} />
      {history && <p><Jump link={{ page: "privacy", label: "See account creation and past handles" }} /></p>}
      {a.summary.rows.some(r => r.id !== 'activity.posts') && <Section title="Posting breakdown">
        <dl>{a.summary.rows.filter(r => r.id !== 'activity.posts').map(r => <div key={r.id}>
          <dt>{r.label}</dt><dd>{r.valueText} <small>{r.statusText} {r.note}</small></dd>
        </div>)}</dl>
      </Section>}
    </article>)}</>;
  }
  if (state.page === 'engagement') {
    const page = presentEngagement(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      <Section featured title="Interactions received" help={a.received.help}><p>{a.received.reasonText}</p>
        <div className="spread">{a.received.metrics.map(m => <div className={m.id === "likes" ? "metric metric-primary" : "metric"} key={m.id}>
          <h4>{m.averageLabel}</h4><Result value={m.averageText} status={m.statusText} secondary={m.id !== "likes"} />
          <p className="sample-note">{m.coverageText ?? m.averageDetail}</p><p>{m.totalLabel} · {m.totalText}</p>{m.reasonText && <p>{m.reasonText}</p>}
        </div>)}</div><p>{a.received.notARateText}</p>
      </Section>
      <Section title="Metrics not shown" help={a.notShown.help}><Table headers={['Metric', 'Why', 'What it would require']}
        rows={a.notShown.rows.map(r => ({ id: r.label, cells: [r.label, r.reason, r.wouldRequire] }))} /></Section>
    </article>)}</>;
  }
  const page = presentAccounts(reads);
  return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
    <AccountHeading heading={a.heading} time={a.readAtText} />
    <Section featured title="Read coverage" help={a.collections.help}>
      <Result value={a.summaryText} compact />
      {a.problems.rows.length > 0 && <p className="read-note"><strong>{a.problems.rows[0]?.severityText}</strong> {a.problems.rows[0]?.text}</p>}
      <h4>Collection details</h4>{a.collections.emptyText ?? <Table
      headers={['Collection', 'Count', 'Status']} rows={a.collections.rows.map(r => ({ id: r.code, cells: [
        <>{r.name}<code>{r.code}</code></>, r.valueText, <>{r.statusText}{r.reasonText && <p>{r.reasonText}</p>}</>,
      ] }))} />}</Section>
    <Section title="Problems" help={a.problems.help}>{a.problems.emptyText ?? <ul>{a.problems.rows.map((r, i) =>
      <li key={i}><strong>{r.severityText}</strong> {r.text}{r.where && <code>{r.where}</code>}</li>)}</ul>}</Section>
    <Section title="Servers contacted" help={a.servers.help}>{a.servers.emptyText ?? <dl>{a.servers.rows.map(r =>
      <div key={r.code}><dt>{r.name}</dt><dd><code>{r.code}</code></dd></div>)}</dl>}</Section>
    <div className="actions"><button onClick={() => actions.readAgain(a.did)}>{a.actions.readAgain}</button>
      <button onClick={() => (state.mode === 'demo' ? actions.leaveDemo() : void actions.signOut(a.did))}>{a.actions.leave}</button>
      <p className="muted">{a.actions.leaveNote}</p></div>
  </article>)}</>;
}

function PageHeading({ page }: { page: { title: string; intro: string } }) {
  return <header className="page-heading"><h1>{page.title}</h1><p>{page.intro}</p></header>;
}

function AccountHeading({ heading, time }: { heading: string; time: string }) {
  return <div className="account-heading"><h2>{heading}</h2><span>{time}</span></div>;
}

function App() {
  const [guided, setGuided] = useState(true);
  const [path, setPath] = useState<AccountPath | null>(null);
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const content = useRef<HTMLElement>(null);
  const read = activeRead(state);
  const did = state.activeDid;
  const readStatus = read?.status;
  useEffect(() => { window.scrollTo(0, 0); }, [state.page, state.mode, state.activeDid, guided]);
  useEffect(() => { content.current?.focus({ preventScroll: true }); }, [state.page, state.mode, readStatus, guided]);

  const start = presentStart({
    session: { status: state.session.status, problems: state.session.problems },
    signInPending: state.signInPending, demoIds,
  });
  if (!did) return <main className="brighter-start" ref={content} tabIndex={-1}>
    <LandingSite product={<BrighterStart model={start} onDemo={id => { setGuided(true); setPath(null); actions.enterDemo(id); }} onSignIn={handle => void actions.signIn(handle)} />} />
  </main>;

  const frame = presentFrame({ mode: state.mode, accounts: state.accounts, activeDid: did });
  const accountLabel = frame.switcher.options.find(option => option.selected)?.label ?? did;
  const loading = !read || read.status === 'loading' ? presentLoading({ step: read?.step ?? null }) : null;
  const ended = read?.status === 'cancelled' || read?.status === 'failed' ? presentReadEnded(read) : null;
  const navigate = (page: PageId) => { setGuided(false); actions.selectPage(page); };
  function switchScenario(id: string) {
    if (state.demo === id || !demoIds.some(scenario => scenario === id)) return;
    actions.enterDemo(id);
    actions.selectPage(state.page);
  }
  return <div className="dashboard-scene" data-landscape={guided ? "overview" : state.page}><div className="wrap dashboard">
    <a href="#report" className="skip">{frame.skipLinkLabel}</a>
    <header className="masthead">{frame.appName}<div className="masthead-actions"><button onClick={() => (state.mode === 'demo' ? actions.leaveDemo() : void actions.signOut(did))}>{frame.leave.label}</button></div></header>
    <div className="banner"><strong>{frame.banner.badge}</strong><span>{frame.banner.text}</span></div>
    <div className="workbench">
      <div className="toolbar workbench-sidebar">
        <nav aria-label="Dashboard">
          <button className="explore-entry" aria-current={guided ? "page" : undefined}
            onClick={() => { setGuided(true); setPath(null); }}>Explore</button>
          <div className="report-index" role="group" aria-labelledby="report-index-title">
            <p id="report-index-title">Reports</p>
            <ul>{frame.nav.map(item => <li key={item.id}>
              <button aria-current={!guided && state.page === item.id ? 'page' : undefined}
                data-landscape={item.id} onClick={() => { setPath(null); navigate(item.id); }}>{item.title}</button>
            </li>)}</ul>
          </div>
        </nav>
      </div>
      <div className="workbench-content">
        <div className="workbench-account">
          {frame.switcher.options.length > 1 ? <div><label htmlFor="account-switcher">{frame.switcher.label}</label> <select id="account-switcher" value={did} onChange={e => actions.switchTo(e.target.value)}>
            {frame.switcher.options.map(o => <option key={o.did} value={o.did}>{o.label}</option>)}</select></div>
            : <div className="workspace-account-name"><span>{frame.switcher.label}</span><strong>{accountLabel}</strong></div>}
          {state.mode === 'demo' && <div className="workspace-scenario">
            <label htmlFor="demo-scenario">Demo scenario</label>
            <select id="demo-scenario" value={state.demo ?? ''} onChange={e => switchScenario(e.target.value)}>
              {start.demo.choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
            </select>
          </div>}
        </div>

    <main id="report" ref={content} tabIndex={-1}>
      {loading && <div className="state-panel"><h1>{loading.title}</h1><p role="status">{loading.stepText} {loading.progressText}</p>
        <p>{loading.note}</p><button onClick={() => actions.cancel(did)}>{loading.cancelLabel}</button></div>}
      {ended && <div className="state-panel"><h1>{ended.title}</h1><p role="status">{ended.text} {ended.problemText}</p>
        <button onClick={() => actions.readAgain(did)}>{ended.retryLabel}</button></div>}
      {read?.status === 'done' && (guided
        ? <AccountGuide model={read.model} choose={id => { setPath(id); navigate(pathTarget(id)); }} />
        : <div className="dashboard-page" key={state.page}>
          {path && <ReportPath id={path} page={state.page} navigate={navigate} />}
          <Page state={state} model={read.model} history={path === "history"} />
        </div>)}
    </main></div></div>
    <footer>{frame.footer.map(line => <span key={line}>{line}</span>)}</footer>
  </div></div>;
}

/** Render the app and start its session (which completes a pending sign-in and begins the first read). */
export function mount(app: { actions: WorkspaceActions; store: WorkspaceStore; demoIds: string[] }) {
  ({ actions, store, demoIds } = app);
  createRoot(document.getElementById('root')!).render(<App />);
  void actions.start();
}
