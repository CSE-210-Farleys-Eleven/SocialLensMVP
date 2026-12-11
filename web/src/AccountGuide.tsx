import { presentOverview, presentActivity } from '../../src/ui';
import type { PageId, ReadModel } from '../../src/ui';

const paths = {
  privacy: { name: 'What’s public', target: 'privacy',
    description: 'See which account details, follows, likes and blocks are visible to others.',
  },
  history: { name: 'Activity', target: 'activity',
  },
  engagement: { name: 'Engagement', target: 'engagement',
    description: 'See likes, replies, reposts and quotes alongside the number of posts measured.',
  },
  coverage: { name: 'Accounts', target: 'accounts',
    description: 'Check which collections were read completely and where the read was limited.',
  },
  overview: { name: 'Overview', target: 'overview',
    description: 'Start with a summary of your public records and posting activity.',
  },
} as const satisfies Record<string, { name: string; target: PageId; description?: string }>;

const reports = ['overview', 'privacy', 'engagement', 'coverage'] as const;

type AccountPath = keyof typeof paths;

export function AccountGuide({ model, choose }: { model: ReadModel; choose: (page: PageId) => void }) {
  const overview = presentOverview([model]).accounts[0];
  const timeline = presentActivity([model]).accounts[0]?.timeline;
  const points = timeline?.points.slice(-28) ?? [];
  const hasUnknownDays = points.some(point => point.value === null);
  const peak = Math.max(1, ...points.map(point => point.value ?? 0));
  return <section className="account-guide" aria-labelledby="guide-title">
    <header className="page-heading">
      <h1 id="guide-title" tabIndex={-1}>Explore your account</h1>
      <h2 className="guide-account">{overview?.heading ?? model.did}</h2>
      <div className="guide-read"><span>{overview?.readAtText}</span></div>
    </header>
    <div className="guide-brief">
      <section className="guide-history" aria-labelledby="guide-history-title">
        <h2 id="guide-history-title">Account history</h2>
        {overview?.posting.available && <p className="guide-history-result">{overview.posting.headline}</p>}
        {overview?.posting.statusText && <p>{overview.posting.statusText}</p>}
        {points.length > 0 ? <>
          <div className="guide-sparkline" aria-hidden="true">
            {points.map(point => <span key={point.date} data-unknown={point.value === null}>
              {point.value !== null && <i style={{ height: (point.value / peak * 100) + '%' }} />}
            </span>)}
          </div>
          <p className="guide-chart-range">{points[0]?.date} to {points.at(-1)?.date} · UTC{hasUnknownDays && ' · Dotted marks indicate unknown days'}</p>
        </> : <p>{timeline?.emptyText}</p>}
        <button className="guide-primary-action" onClick={() => choose(paths.history.target)}>{paths.history.name} <span aria-hidden="true">→</span></button>
      </section>
    </div>
    <h2 id="guide-reports-title" className="guide-next-heading">Reports</h2>
    <ul className="guide-branches" aria-labelledby="guide-reports-title">
      {reports.map(id => {
        const path = paths[id];
        return <li className="guide-branch" key={id}>
          <button className="guide-report-button" aria-labelledby={`guide-report-${id}`}
            aria-describedby={`guide-report-${id}-description`} onClick={() => choose(path.target)}>
            <span id={`guide-report-${id}`} className="guide-report-name">{path.name}</span>
            <span id={`guide-report-${id}-description`} className="guide-report-description">{path.description}</span>
            <span className="guide-report-arrow" aria-hidden="true">→</span>
          </button>
        </li>;
      })}
    </ul>
  </section>;
}
