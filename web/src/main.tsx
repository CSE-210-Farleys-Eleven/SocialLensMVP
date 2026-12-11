import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { createRoot } from 'react-dom/client';
import {
  activeRead, presentStart, presentFrame, presentLoading, presentReadEnded,
} from '../../src/ui';
import type { PageId, WorkspaceActions, WorkspaceStore } from '../../src/ui';
import { BrighterStart } from './BrighterStart';
import { Page } from './DashboardReports';
import { LandingSite } from './LandingSite';
import { AccountGuide } from './AccountGuide';
import './style.css';
import './demo-scenario.css';
import './report-designs.css';
import explorePhoto from './report-photos/explore.jpg';
import overviewPhoto from './report-photos/overview.jpg';
import privacyPhoto from './report-photos/privacy.jpg';
import activityPhoto from './report-photos/activity.jpg';
import engagementPhoto from './report-photos/engagement.jpg';
import accountsPhoto from './report-photos/accounts.jpg';

// The composed app (live, or the test entry's). Set once by mount(), before the first render.
let actions!: WorkspaceActions;
let store!: WorkspaceStore;
let demoIds: string[] = [];

const reportPhotos = {
  explore: explorePhoto, overview: overviewPhoto, privacy: privacyPhoto,
  activity: activityPhoto, engagement: engagementPhoto, accounts: accountsPhoto,
} satisfies Record<PageId | 'explore', string>;


function App() {
  const [guided, setGuided] = useState(true);
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const content = useRef<HTMLElement>(null);
  const read = activeRead(state);
  const readStatus = read?.status;
  const did = state.activeDid;
  useEffect(() => { window.scrollTo(0, 0); }, [state.page, state.mode, state.activeDid, guided]);
  useEffect(() => { content.current?.focus({ preventScroll: true }); }, [state.page, state.mode, guided]);
  useEffect(() => {
    // A read can remove the focused button. Keep focus on any control that survived.
    const focused = document.activeElement;
    if (readStatus && (focused === document.body || focused === content.current)) {
      content.current?.querySelector('h1')?.focus({ preventScroll: true });
    }
  }, [readStatus]);

  const start = presentStart({
    session: { status: state.session.status, problems: state.session.problems },
    signInPending: state.signInPending, demoIds,
  });
  if (!did) return <main className="brighter-start" ref={content} tabIndex={-1}>
    <LandingSite product={<BrighterStart model={start} signInPending={state.signInPending || state.session.status === 'starting'} onDemo={id => { setGuided(true); actions.enterDemo(id); }} onSignIn={handle => void actions.signIn(handle)} />} />
  </main>;

  const frame = presentFrame({ mode: state.mode, accounts: state.accounts, activeDid: did });
  const accountLabel = frame.switcher.options.find(option => option.selected)?.label ?? did;
  const loading = !read || read.status === 'loading' ? presentLoading({ step: read?.step ?? null }) : null;
  const ended = read?.status === 'cancelled' || read?.status === 'failed' ? presentReadEnded(read) : null;
  const navigate = (page: PageId) => { setGuided(false); actions.selectPage(page); };
  const openExplore = () => { setGuided(true); };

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
          <ul className="gallery-menu">
            {[{ id: 'explore' as const, title: 'Explore' }, ...frame.nav].map(item => {
              const active = item.id === 'explore' ? guided : !guided && state.page === item.id;
              return <li key={item.id}>
                <button type="button" data-landscape={item.id} aria-current={active ? 'page' : undefined}
                  onClick={() => item.id === 'explore' ? openExplore() : navigate(item.id)}>
                  <img src={reportPhotos[item.id]} alt="" width={400} height={400} />
                  <span>{item.title}</span>
                </button>
              </li>;
            })}
          </ul>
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
      {loading && <div className="state-panel"><h1 tabIndex={-1}>{loading.title}</h1><p role="status">{loading.stepText} {loading.progressText}</p>
        <p>{loading.note}</p><button onClick={() => actions.cancel(did)}>{loading.cancelLabel}</button></div>}
      {ended && <div className="state-panel"><h1 tabIndex={-1}>{ended.title}</h1><p role="status">{ended.text} {ended.problemText}</p>
        <button onClick={() => actions.readAgain(did)}>{ended.retryLabel}</button></div>}
      {read?.status === 'done' && (guided
        ? <AccountGuide model={read.model} choose={navigate} />
        : <div className="dashboard-page" key={state.page}>
          <Page state={state} model={read.model} actions={actions} />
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
