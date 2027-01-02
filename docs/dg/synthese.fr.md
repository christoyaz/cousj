# Synthèse

> Guide de déploiement et d'exploitation (DG) de CoUSJ, rédigé en anglais. Cette synthèse a été rédigée pour la première fois le vendredi 18 décembre 2026, d'après les chapitres 01 à 13 et 15, l'annexe, les scripts de `infra/scripts/` et les fichiers de `infra/compose/`. Elle sera finalisée à l'étape B108, quand le guide sera terminé, et vérifiée par rapport à lui lors de la validation (design 09 §9.4). Mise à jour le vendredi 1er janvier 2027. Le chapitre 14 (derrière le pare-feu applicatif de l'USJ) reflète la conception. Un pare-feu d'essai (Coraza et OWASP CRS) est construit et n'a tourné qu'en local et en intégration continue : ses propres cas passent (24 décembre), et les suites d'intégration et de connexion passent en mode détection (28 décembre) ; en mode blocage, la connexion passe mais 34 tests d'intégration échouent et tous n'ont pas été examinés. Rien n'a été essayé sur le serveur de recette ni contre le pare-feu de l'USJ, et aucune compatibilité avec celui-ci n'est affirmée. Elle dit pour chaque point ce qui est construit, ce qui reste à construire (« NON CONSTRUIT ») et ce qu'aucune exécution n'a encore confirmé (« NON VÉRIFIÉ »).

## À qui s'adresse ce guide

Au service informatique de l'USJ (STI) : il explique comment installer, configurer, mettre à jour, surveiller et sauvegarder CoUSJ sur un serveur de l'USJ. L'équipe du projet fournit le code, les fichiers Docker Compose, les scripts et ce guide ; **STI choisit** l'hyperviseur, le système d'exploitation, le réseau, les certificats, la supervision et la cible des sauvegardes (design 01 §5.5), puis tient le calendrier d'entretien (chapitre 15). Avec le guide d'installation, il répond à la demande du concours : un guide d'installation et de déploiement, étendu à l'exploitation.

## Ce que le guide décrit

CoUSJ s'exécute sur **un seul serveur** : un reverse proxy (Caddy) qui termine TLS, une passerelle (Envoy), les services Supabase auto-hébergés (authentification, API REST, Realtime, stockage, fonctions Edge), **une seule base PostgreSQL 17** où vit tout ce que le service enregistre, et, **en test seulement**, un Keycloak qui remplace la connexion Microsoft de l'USJ (chapitre 01). Chaque image de conteneur est fixée par son empreinte (digest) ; rien ne se met à jour tout seul.

| Chapitre | Contenu                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------- |
| 01       | Architecture cible, dimensionnement, limites de Realtime, évolution vers deux machines (décrite, non construite)        |
| 02       | Préparation du serveur : deux comptes, SSH durci, `host-audit.sh` qui vérifie le durcissement                           |
| 03       | Secrets et configuration : un seul fichier `/opt/cousj/.env` (root, mode 0600), jamais affiché par les scripts          |
| 04       | TLS : Let's Encrypt sur le nom de test ; en production, ACME ou certificats de STI                                      |
| 05       | Identité : enregistrement de CoUSJ dans l'annuaire Microsoft de l'USJ, passage de Keycloak à Entra sans changer le code |
| 06a–06c  | Premier déploiement, version courante, retour arrière                                                                   |
| 07       | Console d'administration et pages publiques                                                                             |
| 08       | Constructions mobiles et publication dans les magasins (sous les comptes de l'USJ)                                      |
| 09       | Sauvegardes chiffrées (restic) et restauration                                                                          |
| 10       | Supervision et alertes                                                                                                  |
| 11       | Mises à jour, correctifs et rotation des clés                                                                           |
| 12       | Liste de mise en service (ce qui exige un « oui » de STI, du DPO ou du service juridique)                               |
| 13       | Réponse aux incidents                                                                                                   |
| 14       | Derrière le pare-feu applicatif et le reverse proxy de l'USJ : fiche d'intégration pour STI                             |
| 15       | Exploitation courante : ce qui tourne seul, calendrier d'entretien, dates à inscrire                                    |

## Les principes d'exploitation

- **Un déploiement = un script.** `deploy.sh <commit>` prend un instantané de la base avant tout changement, applique les migrations, démarre la pile, lance un test de fumée (`smoke.sh`) et, si ce test échoue après que la base a été touchée, remet la version précédente. Les migrations ne vont que vers l'avant : une erreur se corrige par une nouvelle migration, ou par une restauration de l'instantané.
- **Les secrets ne quittent pas le serveur.** Aucun script du projet n'affiche une valeur du fichier du serveur ; aucune n'est dans le dépôt, qui est public. En production, STI génère toutes les valeurs à nouveau : rien n'est repris du test.
- **Sauvegardes.** Chaque nuit, un dump chiffré est envoyé hors du serveur ; un test de restauration mensuel prouve qu'il se relit. Objectifs de conception : perte de données au plus 24 h et reprise en 2 h en test ; au plus 5 minutes et 4 h en production (cible de conception, non mesurée).
- **Surveillance.** Une fonction de santé (`ops-health`), le test de fumée après chaque déploiement et une sonde externe toutes les deux heures, qui contrôle aussi la date de fin de chaque certificat. Il n'y a pas de serveur de suivi des erreurs : un plantage de l'application n'est vu que si quelqu'un le signale.
- **Pas de mise à jour à distance de l'application.** Un changement de l'application n'atteint les membres que par une nouvelle version dans les magasins ; `app.min_version` permet d'exiger une mise à jour.

## Ce qui n'est pas encore construit

Le guide dit clairement ce qui manque ; STI doit le reprendre dans sa liste de mise en service (chapitre 12). Parmi les points principaux :

1. **Rotation des clés.** Les procédures (chapitre 11, RB-03 et suivantes) sont écrites mais n'ont jamais été exécutées. Il n'existe aucune procédure pour renouveler les clés de signature Supabase ni les mots de passe des rôles de la base ; le « re-hachage » des bannissements lors d'un changement de clé prévu par la conception n'existe pas. Le secret client Entra se renouvelle sans changer l'enregistrement (chapitre 05) ; les autres secrets sont décrits un par un, avec leur état.
2. **Analyse des images.** L'analyse hebdomadaire des vulnérabilités des conteneurs (Trivy) et l'outil qui cherche les nouvelles empreintes ne sont pas construits ; la revue mensuelle se fait à la main.
3. **Retour arrière de la base.** Il n'y a pas de script pour restaurer l'instantané d'avant déploiement (chapitre 06c : une recette manuelle, non vérifiée) ni pour passer à une version majeure de PostgreSQL.
4. **Console.** Les pages de réglages, d'équipe, de sanctions et des campus (un administrateur peut les modifier) existent, ainsi que les pages de connexion, de retour, de second facteur et « accès refusé ». La déconnexion de la barre supérieure existe, mais aucune connexion à la console n'a été essayée sur un serveur : l'usage de ces pages, et donc le réglage de `app.min_version` ou `app.maintenance`, reste NON VÉRIFIÉ. La page du calendrier existe (`/calendar`).
5. **Certificats de STI.** Le mode `files` (certificats fournis par STI) est écrit et contrôlé par `preflight.sh`, mais **NON VÉRIFIÉ** sur un serveur.
6. **Données personnelles.** L'export des données d'un membre et une purge nocturne (fiches d'export, conversations échues, identifiants des membres sur les trajets terminés depuis 12 mois, lieux exacts après 30 jours, compteurs) sont construits. La suppression de compte est construite (écran de l'application et base de données), sans page web (étape B43) ; la restauration d'une sauvegarde ne rejoue pas encore les suppressions.
7. **Itinéraires.** Le service OSRM (profil `routing`) tourne sur l'hôte de recette depuis le 26 décembre 2026. Le graphe routier se construit hors de l'hôte (workflow `route-data`), qui ne l'envoie que si la variable `ROUTE_DATA_SEND` vaut `on`. Sur un hôte sans graphe, chaque prix est une estimation en ligne droite (chapitre 01).
8. **Autres écarts relevés** : le choix de la ligne du locataire Realtime pour tout le campus, le chemin public des pages (`www.` plutôt que le nom nu), et la destination des e-mails d'échec de la sonde (chapitres 01, 04 et 10).

## Ce qui a été vérifié, et ce qui ne l'a pas été

Le guide est écrit **d'après les scripts, les fichiers de configuration et la conception**. Seul un serveur de test a servi au projet ; **aucun serveur de production, aucun pare-feu applicatif de l'USJ ni aucune connexion avec le vrai annuaire de l'USJ n'a été essayé**. Une phrase marquée « NON VÉRIFIÉ » dans le texte anglais (UNVERIFIED) n'a aucune exécution derrière elle. Les chapitres seront revus lors d'une répétition complète (reconstruire un serveur à partir du guide, puis restaurer), prévue à l'étape B108 ; les durées mesurées remplaceront alors les cibles. Aucun comportement sur appareil ou sur iOS n'est affirmé ici.

## Pour commencer

Le premier lot de STI est la liste de la première semaine (`docs/handover/first-week-for-sti.md`) puis les chapitres 02, 03, 05, 06a et 12, dans cet ordre. L'inventaire des comptes (`docs/handover/accounts-inventory.md`) dit qui possède chaque compte.
