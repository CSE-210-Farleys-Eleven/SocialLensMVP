# Dashboard design acceptance

Use the complete fictional account at 1440 × 1100 in Chrome. Capture each screen at the top of the page with screenshot animations disabled.

| Page | What the user should understand at first glance | Reference | Current |
| --- | --- | --- | --- |
| Overview | I can see how many public records SocialLens read and whether that number is incomplete. | [Before](artifacts/before/brighter-overview.png) | [After](artifacts/after/brighter-overview.png) |
| What’s public | I can see which parts of my activity are public, with a block-record warning first when applicable. | [Before](artifacts/before/brighter-privacy.png) | [After](artifacts/after/brighter-privacy.png) |
| Activity | I can see how many posts and replies were observed and where to look for the UTC posting trend. | [Before](artifacts/before/brighter-activity.png) | [After](artifacts/after/brighter-activity.png) |
| Engagement | I can see the average likes per measured post and how many observed posts had like data. | [Before](artifacts/before/brighter-engagement.png) | [After](artifacts/after/brighter-engagement.png) |
| Accounts | I can see how many record types were read completely and the most serious read problem, if any. | [Before](artifacts/before/brighter-accounts.png) | [After](artifacts/after/brighter-accounts.png) |

Review shared navigation, text contrast against the landscape, and the spacing around each first result. Confirm that a missing value never reads as zero and that partial results retain their qualifier.

From the repository root, run `npm --prefix web run build`. Start `npm --prefix web run preview -- --host 127.0.0.1 --port 4173 --strictPort` in a separate terminal, then run `node web/browser-check.mjs after`. Use a new run name to retain each capture. The baseline was captured on the previous renderer before extracting the components. The screenshots are local artifacts.
