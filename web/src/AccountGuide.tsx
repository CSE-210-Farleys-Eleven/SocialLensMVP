import { presentOverview, presentAccounts, presentEngagement, presentActivity } from '../../src/ui';
import type { PageId, ReadModel } from '../../src/ui';

const paths = {
  privacy: { title: 'Is my account exposed?', action: 'Explore what’s public', target: 'privacy',
    description: 'See which account details, follows, likes and blocks are visible to others.',
    limit: 'This checks public visibility. It cannot check passwords, login activity, or account compromise.',
    related: ['overview', 'accounts'] },
  history: { title: 'What is my account’s history?', action: 'Explore my account history', target: 'activity',
    description: 'See when you posted, then look up your account creation date and past handles when available.',
    limit: 'The timeline covers the public records that were read. Missing dates can remain unknown.',
    related: ['privacy', 'accounts'] },
  engagement: { title: 'How do people respond to my posts?', action: 'Explore my engagement', target: 'engagement',
    description: 'See likes, replies, reposts and quotes alongside the number of posts measured.',
    limit: 'Averages use only posts with a known count. Missing counters are excluded.',
    related: ['activity', 'accounts'] },
  coverage: { title: 'How much of my account was read?', action: 'Explore data coverage', target: 'accounts',
    description: 'Check which collections were read completely and where the read was limited.',
    limit: 'These results describe this read, and can change after another read.',
    related: ['overview', 'privacy'] },
  overview: { title: 'Can I get the big picture?', action: 'Explore my overview', target: 'overview',
    description: 'Start with a summary of your public records and posting activity.',
    limit: 'Coverage notes explain which numbers are incomplete.',
    related: ['activity', 'engagement', 'privacy', 'accounts'] },
} as const satisfies Record<string, { title: string; action: string; target: PageId; description: string; limit: string; related: readonly PageId[] }>;

export type AccountPath = keyof typeof paths;

export function AccountGuide({ model, choose }: { model: ReadModel; choose: (path: AccountPath) => void }) {
  const overview = presentOverview([model]).accounts[0];
  const engagement = presentEngagement([model]).accounts[0];
  const coverage = presentAccounts([model]).accounts[0];
  const previews: Record<AccountPath, string | undefined> = {
    overview: overview?.records.totalText,
    privacy: model.subject.handle ?? undefined,
    history: overview?.posting.headline,
    engagement: engagement?.received.metrics.find(metric => metric.id === 'likes')?.coverageText ?? undefined,
    coverage: coverage?.summaryText,
  };
  const primary = ['privacy', 'engagement'] as const;
  const timeline = presentActivity([model]).accounts[0]?.timeline;
  const points = timeline?.points.slice(-28) ?? [];
  const peak = Math.max(1, ...points.map(point => point.value ?? 0));
  return <section className="account-guide" aria-labelledby="guide-title">
    <header className="page-heading">
      <h1 id="guide-title">Explore your account</h1>
      <h2 className="guide-account">{overview?.heading ?? model.did}</h2>
      <div className="guide-read"><span>{overview?.readAtText}</span></div>
    </header>
    <div className="guide-brief">
      <section className="guide-history" aria-labelledby="guide-history-title">
        <h3 id="guide-history-title">{paths.history.title}</h3>
        {previews.history && <p className="guide-history-result">{previews.history}</p>}
        {overview?.posting.statusText && <p>{overview.posting.statusText}</p>}
        {points.length > 0 ? <>
          <div className="guide-sparkline" aria-hidden="true">
            {points.map(point => <span key={point.date} data-unknown={point.value === null}>
              {point.value !== null && <i style={{ height: (point.value / peak * 100) + '%' }} />}
            </span>)}
          </div>
          <p className="guide-chart-range">{points[0]?.date} to {points.at(-1)?.date} · UTC</p>
        </> : <p>{timeline?.emptyText}</p>}
        <button className="guide-primary-action" onClick={() => choose('history')}>{paths.history.action} →</button>
      </section>
      <aside className="guide-context" aria-label="Snapshot of this read">
        <h3>Snapshot of this read</h3>
        <dl>
          <div><dt>Public records</dt><dd>{previews.overview}</dd></div>
          <div><dt>Coverage</dt><dd>{previews.coverage}</dd></div>
        </dl>
        <button className="text-button" onClick={() => choose('coverage')}>{paths.coverage.action} →</button>
      </aside>
    </div>
    <h2 className="guide-next-heading">Explore another question</h2>
    <ul className="guide-branches">
      {primary.map(id => { const path = paths[id]; return <li className="guide-branch" key={id} data-landscape={path.target}>
        <h3>{path.title}</h3>
        <p>{path.description}</p>
        {previews[id] && <p className="guide-preview">{previews[id]}</p>}
        <button className="text-button" onClick={() => choose(id)}>{path.action} →</button>
      </li>; })}
    </ul>
    <div className="guide-shortcuts"><button onClick={() => choose('overview')}>{paths.overview.action} →</button></div>
  </section>;
}

const labels: Record<PageId, string> = {
  overview: 'Overview', privacy: 'Public identity and records', activity: 'Posting history',
  engagement: 'Engagement', accounts: 'Read coverage',
};

const historyContext: Partial<Record<PageId, string>> = {
  activity: 'See when you posted. Open Public identity and records for account creation and past handles.',
  privacy: 'Look for account creation and past handles when available. Open Posting history for the activity timeline.',
  accounts: 'Check what SocialLens read before interpreting gaps in your account history.',
};

export function ReportPath({ id, page, navigate }: { id: AccountPath; page: PageId; navigate: (page: PageId) => void }) {
  const path = paths[id];
  if (id === 'history' || id === 'privacy' || id === 'engagement') return <aside className="guide-trail" aria-label="Related reports">
    <strong>{id === 'history' ? 'Account history' : path.title}</strong>
    {id === 'history' && historyContext[page] && <p>{historyContext[page]}</p>}
    <p>{path.limit}</p>
    <ol className="history-steps">
      {([path.target, ...path.related] as readonly PageId[]).map(target =>
        <li key={target}><button aria-current={page === target ? 'step' : undefined}
          onClick={() => navigate(target)}>{labels[target]} →</button></li>)}
    </ol>
  </aside>;
  const next = [...new Set<PageId>([path.target, ...path.related])].filter(target => target !== page);
  return <aside className="guide-trail" aria-label="Related reports">
    <strong>{path.title}</strong>
    {page === path.target && <p>{path.limit}</p>}
    <div>{next.map(target => <button key={target} onClick={() => navigate(target)}>{labels[target]} →</button>)}</div>
  </aside>;
}

export function pathTarget(path: AccountPath): PageId {
  return paths[path].target;
}
