# SocialLens design review

SocialLens helps Bluesky account owners understand their own public records. The signed-out product page explains the value and invites visitors into a fictional demo. Explore and the reports help people act on a question and check the evidence behind each number.

## Visual conventions

- Use solid navy (#142C50) for primary actions and selected states. Use light blue (#E9EFF8) and white for supporting surfaces and dark text for reading.
- Keep the real cloud photo on the product landing page. Offer pause and honor reduced motion.
- Keep Explore separate from the report index. Put the key result and its coverage or sample size together.
- Preserve the distinctions between complete, partial, unknown, and zero. Label fictional data in every demo report.

## Check a change

Run the opt-in [Impeccable detector](https://impeccable.style/docs/detector/) from the repository root:

```powershell
npx impeccable@4.13.1 detect web/src
```

To check rendered layout, start the local web preview and run:

```powershell
npx impeccable@4.13.1 detect --viewport 1440x900 "http://127.0.0.1:4173/#product"
npx impeccable@4.13.1 detect --viewport 390x844 "http://127.0.0.1:4173/#product"
```

Review findings in context. Use `node web/browser-check.mjs` for navigation, demo scenarios, account switching, and motion preferences. See [design acceptance](DESIGN-ACCEPTANCE.md) for the five report priorities.
