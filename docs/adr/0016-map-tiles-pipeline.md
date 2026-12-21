# ADR 0016: the map tiles pipeline, `pnpm tiles:build` (B14a)

- **Status:** accepted, Tue 15 Dec 2026 (the student approved Planetiler and go-pmtiles on Mon 14 Dec 2026, each
  with an ADR, a licence line and a $0 cost row; any other free open-source tool is Claude's call on the same terms)
- **Step:** B14a (map tiles and style pipeline), part 2
- **Design:** 01 §9.3 (tiles), §5.4.2 (the host's `data/tiles/`); 07 §6.1 (the sprite's licences), §6.2 (the
  style build), §6.5 (hosting and switching), §6.6 (`gl-style-validate`)
- **Number:** 0014 and 0015 are taken on open branches, so this record takes 0016; the landing renumbers if needed.

## Context

The app bundles `cousj-light` with placeholders for its tile, glyph and sprite hosts (B14a part 1), and each
deployed environment serves its own files under `tiles.<domain>/` (01 §9.3, AR-6: no third party sees a
member's viewport). Nothing built those files yet, and 07 §6.2's style check (`gl-style-validate`) waited on
its dependency.

## Decision

| Input or tool                                   | Version or pin                                                 | Checked by                        | Licence                                         | Cost |
| ----------------------------------------------- | -------------------------------------------------------------- | --------------------------------- | ----------------------------------------------- | ---- |
| Planetiler (Docker image, OpenMapTiles profile) | 0.11.2 (8 Dec 2026), `ghcr.io/onthegomap/planetiler` by digest | the image digest                  | Apache-2.0                                      | $0   |
| Geofabrik's Lebanon extract                     | `asia/lebanon-latest.osm.pbf` (daily)                          | Geofabrik's `.md5` file beside it | ODbL-1.0                                        | $0   |
| Noto Sans glyphs (Regular, Italic, Bold)        | `openmaptiles/fonts` release v2.0, `noto-sans.zip`             | SHA-256                           | OFL-1.1                                         | $0   |
| OpenFreeMap's sprite `ofm_f384`                 | the four `ofm*.json` / `ofm*.png` files                        | SHA-256 each                      | CC0-1.0, BSD-3-Clause, CC-BY-4.0, MIT (07 §6.1) | $0   |
| `@maplibre/maplibre-gl-style-spec` (tools, dev) | 26.11.0 (26 Nov 2026)                                          | the lockfile                      | ISC                                             | $0   |

1. **One Node 24 tool, `tools/tiles/build.ts`** (`pnpm tiles:build`), not 01 §9.3's `scripts/tiles-build.sh`:
   tools are TypeScript run by plain node so they work on the Windows PC and Linux alike (09 §2.2). It writes
   the folder a host serves (`.tiles/` by default, ignored by git): `lebanon-<date>.pmtiles`,
   `fonts/<fontstack>/<range>.pbf` and `sprites/ofm_f384/`, plus Planetiler's download cache in `sources/`.
   `--settings https://tiles.<domain> --date <yyyymmdd>` prints the four `map.*` values for that host.
2. **Every input the tool fetches is checked before it is used** (`tools/tiles/sources.json`): the glyphs and the sprite by a
   SHA-256 recomputed on Tue 15 Dec 2026, the extract by Geofabrik's MD5 (it changes daily, so it is not pinned; the MD5 comes from the same host, so it
   catches a corrupt download, not a forged host),
   Planetiler by digest. Docker runs it with one bind mount and a fixed argument list (no shell). The archive is
   named after the extract's date (Geofabrik's `Last-Modified`) and refused unless it is PMTiles v3 and its
   bounds hold every campus of `docs/design/campuses.json` (a build check only; the app reads the table).
3. **Planetiler downloads its own reference data** (water polygons and lake centre lines from
   `planetiler.onthegomap.com`, Natural Earth from `naciscdn.org`) on its first run; these change upstream, so
   they are not pinned.
4. **The glyphs come from `openmaptiles/fonts` v2.0**, the set OpenFreeMap serves: on Tue 15 Dec 2026 the zip's
   `Noto Sans Regular/0-255.pbf` was byte-identical to `tiles.openfreemap.org/fonts/Noto Sans Regular/0-255.pbf`.
   The zip holds exactly the three fonts the style uses (a test keeps the two lists equal).
5. **`gl-style-validate` runs as a tools test** (`validateStyleMin` on the built and the committed style), with a
   test that a broken layer type fails it. 26.11.0 is the newest 26.x past the 7-day release age (07 named
   26.4.4; 27.x is a major version newer than the design).
6. **go-pmtiles is not added here.** It is the fallback server if `pmtiles://` does not pass through the React
   Native wrapper (OQ-SP-7, spike S-MAP-1 in B14b); it arrives with that answer.

## Consequences

- The first real run needs a network that reaches Geofabrik and `planetiler.onthegomap.com`: the PC, the
  staging host (B16) or CI. The cloud lane of Tue 15 Dec 2026 could reach neither, so the Lebanon archive's size
  and the end-to-end run are UNVERIFIED until that run; the glyph and sprite steps ran for real.
- About 1.3 GB of Planetiler sources are cached on the first run; the archive itself is expected near 40 MB
  (01 §9.3).
- Refreshing the glyphs or the sprite means a new pin in `sources.json`, in a PR.

## Amendment, Thu 17 Dec 2026 (B15, RD): how the files reach a host

The build runs in Actions (or on the PC), never on the host (01 §9.1, §5.6.3). The files reach the host as one tar sent
over the deploy SSH key to `deploy.sh mapdata tiles <yyyymmdd> <sha256>` (runbook step 16), not through a registry.
Options weighed: (a) a ghcr.io image by digest (`cousj-data`): a public package needs the student's click in the package
settings, `docker pull` needs a registry-capable host, and the digest would be a new pin PR every month; (b) a GitHub
Release asset: only the student makes releases; (c) the SSH stream: no new account step, no credential or download
tool on the host, and the host's own reader checks the stream against an exact list of names. The cost: the host
keeps no copy of its provenance beyond `mapdata.log`, and a rebuilt host waits for the next run of the workflow. The
sender is the workflow run from main in the `staging` environment, the same principal that deploys; the digest in the
request catches a cut or corrupted stream, not a forged sender. $0, no new dependency.

*As built, Fri 18 Dec 2026 (B15, RD part 2): the sender is `.github/workflows/map-data.yml`, monthly and on demand, two
jobs. `build` runs `tools/tiles/build.ts` with no environment, no secret and a read-only token, and leaves the tar in a
three-day artifact with its date and SHA-256 as job outputs. `send` holds the `staging` environment, runs no repository
code and no third-party action, fetches that artifact with the run's own token, refuses it unless it is exactly
`tiles.tar` with the reported digest, and sends it (three tries, 90 seconds apart, for a deploy holding the lock). The
repository code that runs next to no secret is thus never next to the key. Setting `map.tiles_url` stays a console
change.
