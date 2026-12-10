/**
 * ui core: the only entry point web/ imports (spec §5.1, §9). Contract: transition/ui/README.md.
 * Everything here is framework-free. Explicit lists, so the public surface is a deliberate choice.
 */

// Ports: what the UI shows (ReadModel) and what it asks for (session, loader, clock).
export type {
  AppInfo,
  CollectionFacts,
  Count,
  EngagementFacts,
  EngagementMetricFacts,
  EngagementMetricId,
  ObservationFacts,
  PostingFacts,
  Problem,
  ReadModel,
  ReasonCode,
  ServerRole,
  Status,
  SubjectFacts,
} from './ports/read-model';
export type { Clock, LoaderPort, LoadOutcome, LoadStep, SessionPort, SessionSnapshot } from './ports/commands';

// State: the workspace store and the actions pages call.
export { activeRead, createWorkspaceStore, initialWorkspace, workspaceReducer } from './state/workspace';
export type { PageId, ReadState, Scope, SessionView, WorkspaceEvent, WorkspaceState, WorkspaceStore } from './state/workspace';
export { createWorkspaceActions } from './state/actions';
export type { WorkspaceActions, WorkspaceDeps } from './state/actions';

// Presenters: one typed view model per page and screen; every word is final.
export { presentOverview } from './present/overview';
export type { OverviewAccountView, OverviewViewModel } from './present/overview';
export { presentPrivacy } from './present/privacy';
export type { PrivacyAccountView, PrivacyViewModel } from './present/privacy';
export { presentActivity, TIMELINE_MAX_DAYS } from './present/activity';
export type { ActivityAccountView, ActivityViewModel, TimelinePoint } from './present/activity';
export { presentEngagement } from './present/engagement';
export type { EngagementAccountView, EngagementMetricView, EngagementViewModel } from './present/engagement';
export { presentAccounts } from './present/accounts';
export type { AccountsAccountView, AccountsViewModel } from './present/accounts';
export { presentFrame, presentLoading, presentReadEnded, presentStart } from './present/screens';
export type { FrameViewModel, LoadingViewModel, ReadEndedViewModel, StartInput, StartViewModel } from './present/screens';
export type { CountView, FactView, PageLink, PageLinkTarget, SectionHelp } from './present/view';
export { lookupMetric, METRIC_DEFINITIONS, UNAVAILABLE_METRICS } from './present/glossary';
export type { MetricDefinition, UnavailableMetric } from './present/glossary';

// Translators: used only by web/src/shell/ (the composition root) to fill the ports.
export { fromAdapterResult } from './sources/adapters';
export type { AdapterFacts, AdapterTranslation, AdapterTranslationOptions } from './sources/adapters';
export { createSessionPort, snapshotFromAuth } from './sources/auth';
export type { AuthIssueInput, AuthServiceInput, AuthStateInput } from './sources/auth';
export { appsFromRegistry } from './sources/registry';
export type { RegistryInput } from './sources/registry';
export { fromAnalytics } from './sources/analytics';
export type { AnalyticsInput } from './sources/analytics';
export { assembleRead, createLoaderPort } from './sources/pipeline';
export type { LoaderPortDeps } from './sources/pipeline';

// Demo data.
export { SAMPLE_READS } from './samples';
export type { SampleReadId, SampleReads } from './samples';
