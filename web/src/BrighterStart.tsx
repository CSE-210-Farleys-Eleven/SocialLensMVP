import { useState } from 'react';
import type { StartViewModel } from '../../src/ui';

export function BrighterStart({ model, onDemo, onSignIn }: {
  model: StartViewModel;
  onDemo: (id: string) => void;
  onSignIn: (handle: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  return <div className="brighter" data-sky-paused={paused}>
    <header className="brighter-brand">{model.title}<button className="sky-toggle" type="button" onClick={() => setPaused(!paused)}>{paused ? "Resume sky motion" : "Pause sky motion"}</button></header>
    <section className="brighter-hero" aria-labelledby="start-title">
      <h1 id="start-title">Your Bluesky in focus.<br />Little details, revealed.</h1>
      <p>Meet your public Bluesky activity from a whole new angle.<br />Find the patterns, explore the context, and keep the story yours.</p>
      <form aria-describedby="signin-note" onSubmit={event => {
        event.preventDefault();
        const handle = new FormData(event.currentTarget).get('handle');
        if (!model.signIn.disabled && typeof handle === 'string' && handle.trim()) onSignIn(handle.trim());
      }}>
        <label htmlFor="brighter-handle">{model.signIn.fieldLabel}</label>
        <div className="brighter-form">
          <input id="brighter-handle" name="handle" placeholder="you.bsky.social" autoComplete="username"
            autoCapitalize="none" spellCheck={false} required disabled={model.signIn.disabled} />
          <button disabled={model.signIn.disabled}>Continue with Bluesky <span aria-hidden="true">→</span></button>
        </div>
        <p id="signin-note">{model.signIn.unavailableText ?? model.signIn.disclosure}</p>
        {model.signIn.problemText && <p role="status">{model.signIn.problemText}</p>}
      </form>
      <details className="brighter-demo">
        <summary>Just browsing? Try a fictional demo →</summary>
        <div>{model.demo.choices.map(choice =>
          <button key={choice.id} onClick={() => onDemo(choice.id)}>{choice.label}</button>
        )}</div>
      </details>
    </section>
    <div className="brighter-previews">
      <section className="brighter-preview brighter-rhythm">
        <h2>A rhythm of your own</h2><p>Sample posting activity</p>
        <div className="brighter-bars" aria-hidden="true">{[21, 35, 59, 44, 69, 84, 62, 77, 64, 92, 71].map((height, i) =>
          <span key={i} style={{ height: height + '%' }} />
        )}</div>
      </section>
      <section className="brighter-preview brighter-conversation">
        <h2>More than a post count</h2><p>Sample conversation mix</p>
        <div className="brighter-mix"><span>Replies</span><span>Posts</span></div>
        <p>See the context behind the numbers.</p>
      </section>
      <section className="brighter-preview brighter-privacy">
        <h2>Curiosity, not a trade-off.</h2>
        <p>Only your own signed-in account.<br />Read-only access. No posting or editing.<br />Reports stay in this browser session.</p>
      </section>
    </div>
  </div>;
}
