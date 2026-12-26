# CoUSJ · Guide de lecture / Reading guide

> Sources: 09 §9.1 (deliverables map), §9.2 (the documentation index), §9.4 (French without waiting for AT-4); `docs/concept/00-brief-verbatim.md`; `docs/concept/00-brief-addendum-2026-10-07.md`. Written at: B01b (skeleton), B52 (draft), B114 (final).

**Statut / Status:** squelette (B01b) / skeleton (B01b). TODO(docs): the draft at B52, with every topic row filled for the core; the final at B114, where every row points to a chapter of a built PDF with its version and SHA.

## Français

Ce document est le premier à ouvrir et la couverture de la remise. CoUSJ est une application de covoiturage fermée pour la communauté de l'USJ, réalisée pour le concours étudiant de l'USJ. La documentation complète est en anglais ; le français est ajouté là où les lecteurs commencent : cet index, une « Synthèse » de 1 à 2 pages en tête de chaque PDF, le démarrage rapide des membres et le glossaire FR/EN ([Glossaire](td/appendix.md), annexe de la TD).

### Les sept sujets exigés par l'addendum du 7 octobre 2026

L'addendum demande une _documentation technique et fonctionnelle complète permettant la reprise, le déploiement et l'exploitation de la solution_. Chaque sujet, dans ses propres mots, renvoie aux chapitres qui le traitent :

| Sujet (addendum)                 | Ligne rcm      | Où il est traité                                                                                                                                                                                                                                                                    |
| -------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _Architecture_                   | ADD-DOC-ARCH   | [TD 02](td/02-architecture.md) (et [03](td/03-environments-and-configuration.md), [14](td/14-scalability-operations-backups.md)) ; [DG 01](dg/01-target-architecture.md) ; [SD 1](sd/01-scope-and-architecture.md)                                                                  |
| _Installation_                   | ADD-DOC-INST   | [IG 01–10](ig/README.md) ; [DG 02](dg/02-server-preparation.md) (préparation du serveur)                                                                                                                                                                                            |
| _Configuration_                  | ADD-DOC-CONF   | [TD 03](td/03-environments-and-configuration.md) ; la référence de configuration (CR, `generated/config-reference.md`) ; [DG 03](dg/03-secrets-and-configuration.md), [05](dg/05-identity.md) ; [AG 07](ag/07-rules-settings-flags.md)                                              |
| _Administration_                 | ADD-DOC-ADMIN  | [AG](ag/README.md) (tous les chapitres ; [AG 09](ag/09-system-administration.md) est l'administration système) ; [DG 05](dg/05-identity.md) (qui peut se connecter)                                                                                                                 |
| _Maintenance_                    | ADD-DOC-MAINT  | [DG 09](dg/09-backups-and-restore.md)–[11](dg/11-upgrades-patching-rotation.md) et [15](dg/15-operations-and-maintenance.md) (le calendrier de maintenance et les runbooks) ; [TD 16](td/16-maintainability.md)                                                                     |
| _Procédures de déploiement_      | ADD-DOC-DEPLOY | [DG 06a](dg/06a-first-deployment.md), [06b](dg/06b-routine-release.md), [06c](dg/06c-rollback.md) ; [DG 07](dg/07-console-and-static-pages.md), [08](dg/08-mobile-builds-and-stores.md), [12](dg/12-go-live-checklist.md), [14](dg/waf-integration.md) ; `docs/runbooks/release.md` |
| _L'ensemble des fonctionnalités_ | ADD-DOC-FEAT   | [FS](fs/README.md) (une fiche par fonctionnalité) ; [UG](ug/README.md) (les membres) ; [AG](ag/README.md) (le personnel)                                                                                                                                                            |

### Les livrables du concours

| Le concours demande                                                                                                    | Notre livrable                                                                                                                                                  | Où                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| _le code source complet_                                                                                               | le dépôt avec tout son historique (une invitation GitHub, une archive zip et un `git bundle`, en liens)                                                         | le dépôt                                                                                                        |
| _la documentation technique_                                                                                           | Technical documentation (TD)                                                                                                                                    | [td/](td/README.md)                                                                                             |
| _un guide d'installation et de déploiement_                                                                            | deux documents, car les lecteurs diffèrent : Installation guide (IG) pour un développeur ou un évaluateur ; Deployment and operations guide (DG) pour le STI    | [ig/](ig/README.md), [dg/](dg/README.md)                                                                        |
| _un guide utilisateur_                                                                                                 | User guide (UG) ; la FAQ est aussi dans l'application                                                                                                           | [ug/](ug/README.md)                                                                                             |
| _une présentation et une démonstration_                                                                                | la présentation, le script de démonstration, la vidéo de secours, les clips SEC et DEP, le kit d'accès du jury                                                  | [presentation/](presentation/README.md)                                                                         |
| _description des mesures de sécurité mises en œuvre_                                                                   | Security & Privacy Dossier (SD), avec le dossier des rapports                                                                                                   | [sd/](sd/README.md), `security/reports/`                                                                        |
| _transfert de compétences_                                                                                             | le plan de passation et une visite guidée enregistrée                                                                                                           | [handover/](handover/README.md)                                                                                 |
| _documentation technique et fonctionnelle complète permettant la reprise, le déploiement et l'exploitation_ (addendum) | cet index ; la Spécification fonctionnelle (FS) ; le Guide d'administration et de modération (AG) ; le DG étendu et la CR ; `CONTRIBUTING.md` pour la _reprise_ | cet index, [fs/](fs/README.md), [ag/](ag/README.md), [dg/](dg/README.md), [CONTRIBUTING.md](../CONTRIBUTING.md) |

### Parcours de lecture par rôle

- **Le jury** (environ 30 min) : cet index → la « Synthèse » de la [TD](td/synthese.fr.md), de la FS et du [SD](sd/synthese.fr.md) → la [présentation](presentation/README.md) → la vidéo de secours.
- **Les développeurs du STI** (_reprise_) : [TD 01](td/01-overview.md), [02](td/02-architecture.md) et [16](td/16-maintainability.md) → [CONTRIBUTING.md](../CONTRIBUTING.md) → [IG](ig/README.md) → [FS](fs/README.md) → la CR.
- **L'exploitation du STI** (_exploitation_) : [DG 01–15](dg/README.md) → la CR → l'[index des runbooks](runbooks/README.md).
- **La sécurité du STI, le RSSI et le DPO** : le [SD](sd/README.md) (sa « Synthèse », les chapitres [0](sd/00-summary.md), [6](sd/06-personal-data-protection.md) et [7](sd/07-communications-storage-and-secrets.md)) → [DG 14](dg/waf-integration.md) → [TD 07](td/07-identity-and-access.md).
- **Les modérateurs et les administrateurs de l'USJ** : l'[AG](ag/README.md).
- **Les membres** : le [démarrage rapide](ug/synthese.fr.md) en français → l'[UG](ug/README.md) → la FAQ dans l'application (M67).

### Note sur `docs/design/`

Les fichiers de [`docs/design/`](design/README.md) sont l'archive de conception (septembre–octobre 2026), avec leurs journaux de modifications, leurs passes critiques et les réponses de l'étudiant. La vérité telle que construite est la TD, la FS, le DG et les références générées dans `docs/generated/`. Là où ils diffèrent, les documents tels que construits l'emportent.

## English

This is the first document to open and the cover of the submission. CoUSJ is a closed carpool app for the USJ community, built for the USJ student competition. The full documentation is in English; French is added where readers start: this index, a 1–2 page « Synthèse » at the front of every PDF, the member quick-start and the FR/EN glossary ([« Glossaire »](td/appendix.md), in the TD appendix).

### The seven topics the addendum of 7 Oct 2026 requires

The addendum asks for complete technical and functional documentation that lets the solution be taken over, deployed and operated. Each topic, in the addendum's own words, points to the chapters that cover it:

| Topic (addendum)                 | rcm row        | Where it is covered                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _Architecture_                   | ADD-DOC-ARCH   | [TD 02](td/02-architecture.md) (and [03](td/03-environments-and-configuration.md), [14](td/14-scalability-operations-backups.md)); [DG 01](dg/01-target-architecture.md); [SD 1](sd/01-scope-and-architecture.md)                                                                 |
| _Installation_                   | ADD-DOC-INST   | [IG 01–10](ig/README.md); [DG 02](dg/02-server-preparation.md) (server preparation)                                                                                                                                                                                               |
| _Configuration_                  | ADD-DOC-CONF   | [TD 03](td/03-environments-and-configuration.md); the configuration reference (CR, `generated/config-reference.md`); [DG 03](dg/03-secrets-and-configuration.md), [05](dg/05-identity.md); [AG 07](ag/07-rules-settings-flags.md)                                                 |
| _Administration_                 | ADD-DOC-ADMIN  | [AG](ag/README.md) (every chapter; [AG 09](ag/09-system-administration.md) is system administration); [DG 05](dg/05-identity.md) (who may sign in)                                                                                                                                |
| _Maintenance_                    | ADD-DOC-MAINT  | [DG 09](dg/09-backups-and-restore.md)–[11](dg/11-upgrades-patching-rotation.md) and [15](dg/15-operations-and-maintenance.md) (the maintenance calendar and the runbooks); [TD 16](td/16-maintainability.md)                                                                      |
| _Procédures de déploiement_      | ADD-DOC-DEPLOY | [DG 06a](dg/06a-first-deployment.md), [06b](dg/06b-routine-release.md), [06c](dg/06c-rollback.md); [DG 07](dg/07-console-and-static-pages.md), [08](dg/08-mobile-builds-and-stores.md), [12](dg/12-go-live-checklist.md), [14](dg/waf-integration.md); `docs/runbooks/release.md` |
| _L'ensemble des fonctionnalités_ | ADD-DOC-FEAT   | [FS](fs/README.md) (one card per feature); [UG](ug/README.md) (members); [AG](ag/README.md) (staff)                                                                                                                                                                               |

### The competition's deliverables

| The brief asks for                                                                                                         | Our deliverable                                                                                                                                           | Where                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| _le code source complet_ (the complete source code)                                                                        | the repository with its full history (a GitHub invitation, a zip and a `git bundle`, as links)                                                            | the repository                                                                                                   |
| _la documentation technique_ (the technical documentation)                                                                 | Technical documentation (TD)                                                                                                                              | [td/](td/README.md)                                                                                              |
| _un guide d'installation et de déploiement_ (an installation and deployment guide)                                         | two documents, because the readers differ: the Installation guide (IG) for a developer or evaluator; the Deployment and operations guide (DG) for STI     | [ig/](ig/README.md), [dg/](dg/README.md)                                                                         |
| _un guide utilisateur_ (a user guide)                                                                                      | User guide (UG); the FAQ also appears in the app                                                                                                          | [ug/](ug/README.md)                                                                                              |
| _une présentation et une démonstration_ (a presentation and a demonstration)                                               | the deck, the demo script, the backup video, the SEC and DEP clips, the jury access kit                                                                   | [presentation/](presentation/README.md)                                                                          |
| _description des mesures de sécurité mises en œuvre_ (a description of the security measures)                              | Security & Privacy Dossier (SD), with the reports pack                                                                                                    | [sd/](sd/README.md), `security/reports/`                                                                         |
| _transfert de compétences_ (the handover)                                                                                  | the handover plan and a recorded walkthrough                                                                                                              | [handover/](handover/README.md)                                                                                  |
| _documentation technique et fonctionnelle complète permettant la reprise, le déploiement et l'exploitation_ (the addendum) | this index; the Functional specification (FS); the Administration & moderation guide (AG); the extended DG and the CR; `CONTRIBUTING.md` for the takeover | this index, [fs/](fs/README.md), [ag/](ag/README.md), [dg/](dg/README.md), [CONTRIBUTING.md](../CONTRIBUTING.md) |

### Reading paths by role

- **The jury** (about 30 min): this index → the « Synthèse » of the [TD](td/synthese.fr.md), the FS and the [SD](sd/synthese.fr.md) → the [deck](presentation/README.md) → the backup video.
- **STI's developers** (_reprise_, the takeover): [TD 01](td/01-overview.md), [02](td/02-architecture.md) and [16](td/16-maintainability.md) → [CONTRIBUTING.md](../CONTRIBUTING.md) → the [IG](ig/README.md) → the [FS](fs/README.md) → the CR.
- **STI operations** (_exploitation_): [DG 01–15](dg/README.md) → the CR → the [runbook index](runbooks/README.md).
- **STI security, the RSSI and the DPO**: the [SD](sd/README.md) (its « Synthèse », chapters [0](sd/00-summary.md), [6](sd/06-personal-data-protection.md) and [7](sd/07-communications-storage-and-secrets.md)) → [DG 14](dg/waf-integration.md) → [TD 07](td/07-identity-and-access.md).
- **USJ's moderators and administrators**: the [AG](ag/README.md).
- **Members**: the French [quick-start](ug/synthese.fr.md) → the [UG](ug/README.md) → the in-app FAQ (M67).

### A note on `docs/design/`

The files in [`docs/design/`](design/README.md) are the design-time record (Sep–Oct 2026), with their change logs, critic passes and the student's answers. The as-built truth is the TD, the FS, the DG and the generated references in `docs/generated/`. Where they differ, the as-built documents win.

## Versions des PDF / PDF versions

| Document                                     | PDF                                                         | Version, date, commit SHA |
| -------------------------------------------- | ----------------------------------------------------------- | ------------------------- |
| Guide de lecture / Documentation index       | `CoUSJ-Documentation-Index-Guide-de-lecture-v<version>.pdf` | TODO(docs): B114          |
| Technical documentation (TD)                 | `CoUSJ-Technical-Documentation-v<version>.pdf`              | TODO(docs): B114          |
| Functional specification (FS)                | `CoUSJ-Functional-Specification-v<version>.pdf`             | TODO(docs): B114          |
| Installation guide (IG)                      | `CoUSJ-Installation-Guide-v<version>.pdf`                   | TODO(docs): B114          |
| Deployment and operations guide (DG)         | `CoUSJ-Deployment-and-Operations-Guide-v<version>.pdf`      | TODO(docs): B114          |
| User guide (UG), with the French quick-start | `CoUSJ-User-Guide-v<version>.pdf`                           | TODO(docs): B114          |
| Administration & moderation guide (AG)       | `CoUSJ-Administration-and-Moderation-Guide-v<version>.pdf`  | TODO(docs): B114          |
| Security & Privacy Dossier (SD)              | `CoUSJ-Security-and-Privacy-Dossier-v<version>.pdf`         | TODO(docs): B114          |
| Requirements coverage matrix (RCM)           | TODO(docs): file name                                       | TODO(docs): B114          |
| Handover plan                                | `CoUSJ-Handover-Plan-v<version>.pdf`                        | TODO(docs): B114          |

TODO(docs): `Reviewed by <student> on <date> for v<version>`, filled in at B114 (09 §9.4).
