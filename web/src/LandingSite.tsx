import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { milestoneWeeks } from './milestones';

const repo = 'https://github.com/CSE-210-Farleys-Eleven/SocialLensMVP';
const sections = [
  ['product', 'Product'], ['research', 'Research'], ['weekly', 'Weekly Blog'], ['team', 'Team'],
] as const;

const team = [
  ['DanielGalicia94', 'Daniel Galicia Ortiz', 'Accounts and app registry', 21],
  ['ekushwaha03', 'Ekansh Kushwaha', 'Data adapters and browser verification', 17],
  ['enochzhouyz', 'Yinuo Zhou', 'UI contracts and presenters', 22],
  ['ex188', 'Anthony Chu', 'React renderer and demo experience', 27],
  ['noyfisher-SD', 'Noy Fisher', 'Post normalization', 19],
  ['poorvabedmutha31', 'Poorva Bedmutha', 'Activity and engagement analytics', 20],
  ['sritha-kondragunta', 'Sritha Kondragunta', 'OAuth and account sessions', 23],
] as const;

function source(number: number, label: string) {
  return <a href={repo + '/pull/' + number}>{label}</a>;
}

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function Research() {
  return <>
    <h1>Research</h1>
    <p className="site-intro">What can a person learn from their own public Bluesky records, and where do those records leave gaps?</p><div className="research-layout"><div><article>
      <h2>What public records show</h2>
      <p>Posts and replies can show publishing activity. Public interaction counters can describe the engagement on posts where those counters are available.</p>

    </article>
    <article>
      <h2>How we verified the data path</h2>
      <p>The adapters were exercised with browser fixtures and an optional live cross-origin read. The UI demo adds complete, partial, and empty cases so reviewers can see how those results are presented.</p>

    </article>
    <article>
      <h2>What remains unknown</h2>
      <p>A partial read can miss records. A missing interaction counter stays unknown, and an average applies only to the posts with a measured count. The browser demo uses fictional data.</p>

    </article>
    </div>
    <aside className="research-sources" aria-label="Research evidence">
      <h2>Evidence and sources</h2>
      <ul>
        <li>{source(19, 'Post normalization')}</li>
        <li>{source(20, 'Engagement calculations')}</li>
        <li>{source(17, 'Adapter browser checks')}</li>
        <li>{source(27, 'Dashboard demo walkthrough')}</li>
        <li><a href={repo + '/blob/170d5086e33820ddcc2789b067e7a259e6706c89/transition/ui/SPEC.md'}>UI specification</a></li>
      </ul>
    </aside></div>
  </>;
}

function Weekly() {
  return <>
    <h1>Weekly Blog</h1>
    <p className="site-intro">Major product changes, what we verified, and what is still in review.</p>
    {milestoneWeeks.map((week, index) => <section className={index === 0 ? 'weekly-lead' : 'weekly-archive'} key={week.date}>
      <time dateTime={week.date}>{week.label}</time>
      <h2>{week.title}</h2>
      {week.entries.map(entry => <article className="milestone" key={entry.pr}>
        <div className="milestone-meta"><span>{entry.status}</span>{source(entry.pr, 'PR #' + entry.pr)}</div>
        <h3>{entry.title}</h3>
        <p>{entry.change}</p>
        <p><strong>Evidence and next steps</strong> · {entry.evidence}</p>
      </article>)}
    </section>)}
  </>;
}

function Team() {
  return <>
    <h1>Team</h1>
    <p className="site-intro">People who contributed commits or authored pull requests in SocialLensMVP, including work still in review.</p>
    <ul className="site-team">{team.map(([handle, name, area, pr]) => <li key={handle}>
      <h2><a href={'https://github.com/' + handle}>{name}</a></h2>
      <p>{area}</p>
      {source(pr, 'View contribution')}
    </li>)}</ul>
    <a href={repo + '/graphs/contributors'}>GitHub contributor graph</a>
  </>;
}

export function LandingSite({ product }: { product: ReactNode }) {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
  const active = sections.find(([id]) => id === hash)?.[0] ?? 'product';
  return <>
    <nav className="site-nav" aria-label="SocialLens website">
<a href="#product" className="site-brand">SocialLens</a><div className="site-links">
      {sections.map(([id, title]) => <a key={id} href={'#' + id} aria-current={active === id ? 'page' : undefined}>{title}</a>)}</div>
    </nav>
    {active === 'product' ? product : <div className="site-editorial" key={active}>
      {active === 'research' ? <Research /> : active === 'weekly' ? <Weekly /> : <Team />}
    </div>}
  </>;
}
