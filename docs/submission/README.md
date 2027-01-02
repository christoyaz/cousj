# Submission runbook

> Sources: `BUILD-STEPS.md` B114; 09 §9.5 and the submission section; the brief's _Livrables_ and _Modalités_. Written at: B114 (Fri 1 Jan 2027).

**Draft.** The student runs every step that sends, publishes, signs or tags. No `v1.0.0` tag or release exists. The archive and check commands were tried on Fri 1 Jan 2027 on a Linux cloud machine, at commit `7249a4fa4`, with a local branch in place of the tag: both checksums passed, the bundle verified, and the zip held `LICENSE` and `NOTICE`. The `HEAD` argument of the bundle command was added after that run. The install step and the link check were not tried.

**Deadline:** Monday 18 January 2027, 13:00 Beirut, by e-mail to the competition contact named in [the brief](../concept/00-brief-verbatim.md). Target: Thursday 14 January, with Friday 15 as the buffer.

## Before the archive

1. Every pull request meant for the submission is merged, and `ci-ok` is green on `main`.
2. The version is `1.0.0` and the student has created the tag `v1.0.0` ([release runbook](../runbooks/release.md)).
3. The draft release holds the signed APK, the PDFs, the licence report, the software bill of materials and the security report. The student checks and publishes it.

## Build the source archive

Run in Git Bash (Windows) or a Linux shell, in an empty folder. `REF` is the tag being submitted.

```bash
set -euo pipefail
REF=v1.0.0
git clone https://github.com/christoyaz/cousj.git cousj-source
cd cousj-source
git bundle create ../cousj-$REF.bundle HEAD main "$REF"
git archive --format=zip --prefix=cousj-$REF/ -o ../cousj-$REF.zip "$REF"
cd ..
sha256sum cousj-$REF.bundle cousj-$REF.zip > SHA256SUMS.txt
```

The zip is the source of that one version. The bundle is the Git history of `main` and the tag.

## Check the archive on a clean copy

```bash
set -euo pipefail
REF=v1.0.0
sha256sum --check SHA256SUMS.txt
git clone cousj-$REF.bundle check-bundle
git -C check-bundle bundle verify ../cousj-$REF.bundle
git -C check-bundle checkout --detach "$REF"
git -C check-bundle rev-parse HEAD
unzip -q cousj-$REF.zip -d check-zip
test -f check-zip/cousj-$REF/LICENSE && test -f check-zip/cousj-$REF/NOTICE
```

The commit printed must be the tagged one shown on GitHub. Then follow [installation guide](../ig/README.md) chapters 02 to 05 from `check-bundle` on a machine that has the tools, and note the result below.

## Complete the jury access kit

Fill the public blanks of the [jury access kit](../presentation/jury-access-kit.md) by pull request and confirm the test server's settings. Send the contact and any staff access privately.

## Check every link while signed out

Open each one in a private window, with no GitHub, Expo or Microsoft account signed in.

| Link                                        | Value                                                         | Opens signed out? |
| ------------------------------------------- | ------------------------------------------------------------- | ----------------- |
| Repository                                  | <https://github.com/christoyaz/cousj>                         |                   |
| Release `v1.0.0` (APK, PDFs)                | `[LINK]`                                                      |                   |
| Archive folder (zip, bundle, checksums)     | `[LINK]`                                                      |                   |
| Demo video, security clip, deployment clip  | `[LINKS]`                                                     |                   |
| Handover walkthrough video                  | `[LINK]`                                                      |                   |
| Console and public pages on the test server | see the [jury access kit](../presentation/jury-access-kit.md) |                   |

The archive folder is on the student's USJ OneDrive (B114). A shared link restricted to USJ accounts will not open signed out: note which kind was chosen.

## Checklist

| Deliverable (brief)                         | Where                                                                 | Done |
| ------------------------------------------- | --------------------------------------------------------------------- | ---- |
| Full source code                            | repository, zip, bundle                                               | ☐    |
| Documentation index (Guide de lecture)      | PDF in the release                                                    | ☐    |
| Functional specification                    | PDF in the release                                                    | ☐    |
| French quick-start (Démarrage rapide)       | PDF in the release                                                    | ☐    |
| Requirements coverage matrix                | PDF in the release, once its build exists                             | ☐    |
| Technical documentation                     | PDF in the release                                                    | ☐    |
| Installation and deployment guide           | PDFs in the release                                                   | ☐    |
| User guide (and administrator guide)        | PDFs in the release                                                   | ☐    |
| Security measures                           | security dossier PDF                                                  | ☐    |
| Presentation                                | slides (PDF and PPTX)                                                 | ☐    |
| Demonstration                               | video links, [jury access kit](../presentation/jury-access-kit.md)    | ☐    |
| Licence                                     | `LICENSE`, `NOTICE`, signed [licence letter](licence-letter-draft.md) | ☐    |
| Use of AI                                   | [`docs/AI-USAGE.md`](../AI-USAGE.md)                                  | ☐    |
| Handover plan                               | PDF in the release                                                    | ☐    |
| GitHub invitation, if USJ asks for one      | repository settings                                                   | ☐    |
| APK SHA-256 in `evidence/index.md`          | pull request                                                          | ☐    |
| Cover e-mail sent, acknowledgement received | [draft](cover-email-draft.md)                                         | ☐    |

After sending, keep the test server up until at least Sunday 28 February 2027 (the Google Cloud trial ends that day, so check its exact end time or move the host first, ADR 0017), and keep a copy of the sent e-mail and of the acknowledgement outside this repository.
