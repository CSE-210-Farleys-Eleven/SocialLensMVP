import { useState } from 'react';
import { presentOverview, presentPrivacy, presentActivity, presentEngagement, presentAccounts } from '../../src/ui';
import type { ActivityAccountView, ReadModel, WorkspaceActions, WorkspaceState } from '../../src/ui';
import { Result, Section, Status, Table } from './dashboard-components';

const CHART_PAGE_SIZE = 14;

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
      <TimelineData timeline={timeline} />
    </> : <p>{timeline.emptyText}</p>}
    {timeline.notes.map(note => <p key={note} className="muted">{note}</p>)}
  </Section>;
}

function TimelineData({ timeline }: { timeline: ActivityAccountView['timeline'] }) {
  const [page, setPage] = useState(0);
  const total = timeline.points.length;
  const last = total - page * CHART_PAGE_SIZE;
  const first = Math.max(0, last - CHART_PAGE_SIZE);
  const points = timeline.points.slice(first, last);

  return <details className="chart-data">
    <summary>View chart data</summary>
    <Table headers={[timeline.labelHeader, timeline.valueHeader]}
      rows={points.map(p => ({ id: p.date, cells: [p.date, p.valueText] }))} />
    {total > CHART_PAGE_SIZE && <div className="chart-data-controls">
      <span role="status">Days {first + 1}–{last} of {total}</span>
      <button type="button" disabled={first === 0} onClick={() => setPage(page + 1)}>Older dates</button>
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer dates</button>
    </div>}
  </details>;
}

export function Page({ state, model, actions }: { state: WorkspaceState; model: ReadModel; actions: Pick<WorkspaceActions, 'readAgain' | 'leaveDemo' | 'signOut'> }) {
  const reads = [model];
  if (state.page === 'overview') {
    const page = presentOverview(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      <div className="spread">
        <Section featured title="Public records" help={a.records.help}>
          <Result value={a.records.totalText} status={a.records.statusText} />
          {a.records.reasonText && <p className="result-context">{a.records.reasonText}</p>}
          <dl>{a.records.top.map(r => <div key={r.id}><dt>{r.name}</dt><dd>{r.valueText} <small>{r.statusText}</small></dd></div>)}</dl>
        </Section>
        <Section title="Posting activity" help={a.posting.help}>
          <Result value={a.posting.headline} status={a.posting.statusText} compact />
          <p>{a.posting.breakdown}</p>{a.posting.reasonText && <p>{a.posting.reasonText}</p>}
        </Section>
      </div>
      <Section title="Highlights" help={a.highlights.help}>
        {a.highlights.items.map(item => <div key={item.id}><h4>{item.title}</h4><p>{item.text}</p></div>)}
        {a.highlights.emptyText && <p>{a.highlights.emptyText}</p>}
      </Section>
      <p className="coverage">{a.coverage.text}</p>
    </article>)}</>;
  }
  if (state.page === 'privacy') {
    const page = presentPrivacy(reads);
    return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
      <AccountHeading heading={a.heading} time={a.readAtText} />
      {a.blocks && <Section featured title={a.blocks.heading}><Result value={a.blocks.countText} compact /><p>{a.blocks.body}</p><p>{a.blocks.action}</p></Section>}
      <Section featured={!a.blocks} title="Public records" help={a.records.help}><p className={!a.blocks ? "key-result" : undefined}>{a.records.summary}</p>{a.records.groups.map(g => <div key={g.code}>
        <h4>{g.name}</h4>{g.note && <p>{g.note}</p>}
        <Table scrollLabel={g.name + ' public records'} headers={['Record', 'Count', 'What is public']} rows={g.rows.map(r => ({ id: r.id, cells: [
          <>{r.name}<code>{r.code}</code></>, <>{r.valueText} <small>{r.statusText}</small>{r.reasonText && <p>{r.reasonText}</p>}</>, r.meaning,
        ] }))} />
      </div>)}</Section>

      <Section title="Public identity" help={a.identity.help}><dl>{a.identity.facts.map(f => <div key={f.label}><dt>{f.label}</dt>
        <dd>{f.href ? <a href={f.href}>{f.value}</a> : f.value}{f.code && <code>{f.code}</code>}{f.note && <small>{f.note}</small>}</dd></div>)}</dl></Section>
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
    </article>)}</>;
  }
  const page = presentAccounts(reads);
  const metrics = presentEngagement(reads).accounts[0]?.notShown;
  return <><PageHeading page={page} />{page.accounts.map(a => <article key={a.did}>
    <div className="account-heading account-read-header">
      <div><h2>{a.heading}</h2><code>{a.did}</code><span>{a.readAtText}</span></div>
      <button type="button" onClick={() => actions.readAgain(a.did)}>{a.actions.readAgain}</button>
    </div>
    <Section featured title="Read coverage" help={a.collections.help}>
      <Result value={a.summaryText} compact />
      {a.problems.rows.length > 0 && <p className="read-note"><strong>{a.problems.rows[0]?.severityText}</strong> {a.problems.rows[0]?.text}</p>}
      <h4>Collection details</h4>{a.collections.emptyText ?? <Table
      scrollLabel="Collection details" headers={['Collection', 'Count', 'Status']} rows={a.collections.rows.map(r => ({ id: r.code, cells: [
        <>{r.name}<code>{r.code}</code></>, r.valueText, <>{r.statusText}{r.reasonText && <p>{r.reasonText}</p>}</>,
      ] }))} />}</Section>
    <Section title="Problems" help={a.problems.help}>{a.problems.emptyText ?? <ul>{a.problems.rows.map((r, i) =>
      <li key={i}><strong>{r.severityText}</strong> {r.text}{r.where && <code>{r.where}</code>}</li>)}</ul>}</Section>
    <Section title="Servers contacted" help={a.servers.help}>{a.servers.emptyText ?? <dl>{a.servers.rows.map(r =>
      <div key={r.code}><dt>{r.name}</dt><dd><code>{r.code}</code></dd></div>)}</dl>}</Section>
    {metrics && <Section title="Metrics not shown" help={metrics.help}>
      <details><summary>View excluded metrics</summary><Table headers={['Metric', 'Why', 'What it would require']}
        rows={metrics.rows.map(r => ({ id: r.label, cells: [r.label, r.reason, r.wouldRequire] }))} /></details>
    </Section>}
    <div className="actions">
      <button type="button" onClick={() => state.mode === 'demo' ? actions.leaveDemo() : void actions.signOut(a.did)}>{a.actions.leave}</button>
      <p className="muted">{a.actions.leaveNote}</p>
    </div>
  </article>)}</>;
}

function PageHeading({ page }: { page: { title: string; intro: string } }) {
  return <header className="page-heading"><h1 tabIndex={-1}>{page.title}</h1><p>{page.intro}</p></header>;
}

function AccountHeading({ heading, time }: { heading: string; time: string }) {
  return <div className="account-heading"><h2>{heading}</h2><span>{time}</span></div>;
}
