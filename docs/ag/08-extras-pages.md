# 08 · The extras' pages

> Sources: 09 §9.2 (AG, chapter 08); 06 §9.12–§9.17; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/router.tsx`, `components/Shell.tsx`.

**Draft status.** Of the pages for extras, the Pricing, Vehicle review and Stats pages are built, and the Wallet page's off switch (**Wallet** in the menu, admins: it shows whether paid rides are on and turns them off, giving every held share back):

| Extra page (design 06 §9.12–§9.17)       | State            |
| ---------------------------------------- | ---------------- |
| Cost sharing (pricing)                   | Built, admins    |
| Vehicle review                           | Built, off       |
| Stats and Impact USJ                     | Stats built, off |
| Wallet: overview, limits and kill switch | Off switch built |
| Wallet: disputes and blocked releases    | Not built yet    |
| Wallet: ledger explorer                  | Not built yet    |

The extras' flags show on **App settings** (chapter 07) and are off. While the wallet is a test wallet, the design asks for a "MODE TEST" banner on every console page; the console does not show it yet.
