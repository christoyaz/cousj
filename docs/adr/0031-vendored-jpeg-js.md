# ADR 0031: jpeg-js 0.4.4, vendored into the Edge Functions (B58)

- **Status:** accepted, Thu 24 Dec 2026 (Claude, technical)
- **Step:** B58, profile photo (extra 1, behind `features.vehicles`). **Design:** 08 §6.9, review-log X1-8, X1-16

## Context

`media-upload` must decode a member's JPEG and encode it again, so that no EXIF, location or comment segment reaches
the bucket (X1-8, which names jpeg-js). The functions import nothing from the network (`supabase/functions/deno.json`)
and the deploy stages `supabase/functions` without `node_modules`, so an npm specifier would not resolve on the host.

## Decision

Copy `lib/decoder.js`, `lib/encoder.js` and `LICENSE` of jpeg-js 0.4.4 (npm integrity
`sha512-WZzeDOEtTOBK4Mdsar0IqEU5sMr3vSV2RqkAIzUEV2BHnUfKGyswWFPFwK5EeDo93K3FohSHbLAjj0s1Wzd+dg==`) to
`supabase/functions/_shared/vendor/jpeg-js/`. The one edit in each file replaces the CommonJS export with
`export default`. `tools/checks/jpeg-js-vendor.test.ts` pins the three files by SHA-256. Prettier and `deno lint`
skip `supabase/functions/_shared/vendor/`, which holds upstream text only; no rule changes for our own code.

No native module and no build step. 0.4.4 has no open advisory known on 24 Dec 2026; because the copy is outside the
lockfile, `osv-scanner` and Dependabot do not see it: the monthly advisory review (ADR 0005) checks it by hand.
The function bounds what reaches the decoder: 2 MB, baseline only, at most 1024 px a side, 64 MB of memory.

| Tool               | Version | Licence                       | Cost |
| ------------------ | ------- | ----------------------------- | ---- |
| jpeg-js (vendored) | 0.4.4   | BSD-3-Clause (and Apache-2.0) | $0   |

## Consequences

An update is a deliberate copy with new hashes. The licence file ships beside the code.
