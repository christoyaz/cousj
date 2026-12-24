# Synthèse

> Guide d'installation (IG) de CoUSJ, rédigé en anglais. Cette synthèse a été rédigée pour la première fois le vendredi 18 décembre 2026, d'après les chapitres 01 à 10, les scripts du dépôt (`package.json`, `tools/`, `infra/compose/`) et la configuration locale (`supabase/config.toml`). Elle sera finalisée à l'étape B107, quand le guide aura été suivi de bout en bout sur une machine vierge, et vérifiée par rapport à lui lors de la validation (design 09 §9.4). Elle dit pour chaque point ce qui est construit, ce qui reste à construire (« NON CONSTRUIT ») et ce qu'aucune exécution n'a encore confirmé (« NON VÉRIFIÉ »).

## À qui s'adresse ce guide

À une personne qui veut **installer CoUSJ sur son propre ordinateur** et le faire tourner : un développeur, un évaluateur, le jury. Il va de `git clone` jusqu'à l'application remplie de données de démonstration, sur un émulateur Android. Il ne parle ni de la mise en service sur un serveur de l'USJ (c'est le guide de déploiement et d'exploitation) ni de l'usage de l'application par ses membres (c'est le guide utilisateur). Avec le guide de déploiement, il répond à la demande du concours : un guide d'installation et de déploiement.

## Ce que l'on installe en local

Tout tourne sur **une seule machine** : la pile Supabase lancée par son outil en ligne de commande (base PostgreSQL, service de connexion, API, temps réel, stockage, fonctions), plus un service Keycloak qui **remplace la connexion Microsoft de l'USJ** pendant les essais. Les comptes de démonstration sont tous fictifs (adresses en `.test`, aucun numéro de téléphone). L'application mobile se construit en Expo, en « development build » (jamais Expo Go) ; la console d'administration est un site web React.

| Chapitre | Contenu                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 01       | Prérequis : Git, Node 24, pnpm, Docker, outil Supabase ; Windows 11 (référence), Linux, macOS (jamais essayé) ; mémoire nécessaire           |
| 02       | Récupérer le code et lancer `pnpm install`                                                                                                   |
| 03       | Configurer : les fichiers `.env` de l'application, de la console et des fonctions ; aucune valeur secrète n'est à écrire pour un essai local |
| 04       | Démarrer le serveur local (`pnpm dev:up`), vérifier (`pnpm dev:doctor`), arrêter, remettre à zéro                                            |
| 05       | Charger les données de démonstration (`pnpm demo:reset --target local`) : 40 membres fictifs, des trajets, des réservations, des demandes    |
| 06       | Lancer l'application sur un émulateur Android                                                                                                |
| 07       | Lancer la console d'administration                                                                                                           |
| 08       | Lancer les tests                                                                                                                             |
| 09       | Dépannage : mémoire, ports, nom de connexion qui ne se résout pas, Keycloak lent                                                             |
| 10       | Nettoyer : arrêter, effacer les données, supprimer les images et les fichiers créés                                                          |

## Les points à retenir

- **Une seule adresse de connexion.** Le navigateur, le service de connexion et Keycloak doivent voir exactement la même adresse (`idp.127.0.0.1.sslip.io`, un service public de noms qui renvoie l'adresse écrite dans le nom). Un routeur qui bloque ce genre de réponse empêche la connexion ; le chapitre 09 donne les contournements, **NON VÉRIFIÉS**.
- **Les données de démonstration vieillissent.** Toutes les dates sont calculées à partir de l'instant de la remise à zéro : le trajet « d'aujourd'hui » part quelques minutes après. Il faut donc recharger les données juste avant de montrer l'application.
- **L'application sur émulateur.** Le chapitre 06 décrit la construction, l'installation et la connexion d'un compte fictif (mot de passe commun de démonstration, valable en local seulement). La première construction est longue (environ une heure sur le PC de l'auteur). Rien ne prouve encore, dans le dépôt, qu'un compte fictif s'est connecté depuis un émulateur : **NON VÉRIFIÉ**.
- **Un téléphone physique.** Par câble USB, c'est le même chemin que l'émulateur. Par le Wi-Fi, la variable `COUSJ_LAN_IP` et la commande `pnpm dev:lan` règlent l'adresse de connexion (chapitre 06, section 6.8) : éprouvé sur une pile locale, **NON VÉRIFIÉ** sur un téléphone. Sans câble ni Wi-Fi commun, il faut l'application de test (« staging ») que le projet construit lui-même (guide de déploiement) ; aucune n'a encore été construite sur le service de construction du projet (EAS).
- **Ce qui manque en local.** Pas de fond de carte (aucun serveur de tuiles n'est lancé : l'écran d'accueil affiche « Map unavailable »), pas de calcul d'itinéraire par défaut (les prix sont des estimations en ligne droite, sauf si l'on construit le graphe et démarre OSRM : `pnpm osrm:build`, `pnpm dev:routing`, chapitre 04), pas de notifications. Aucun comportement sur iOS n'est affirmé.
- **La console.** On peut s'y connecter en local avec un compte fictif d'encadrement, double authentification comprise, mais seulement après deux changements de `supabase/config.toml` faits sur sa machine et **non enregistrés dans le dépôt** (adresse de retour et codes d'authentification, chapitre 07, section 7.5). Essayé le jeudi 24 décembre 2026 avec le compte modérateur.
- **Les outils du guide ne sont pas tous vérifiés.** `pnpm dev:doctor` a été écrit pour Windows ; sous Linux, deux de ses lignes échouent toujours. Il ne contrôle ni le kit Android, ni les ports, ni Maestro. Le chapitre 01 le dit ligne par ligne.

## Ce qui a été vérifié, et ce qui ne l'a pas été

Le guide est écrit **d'après le code et les scripts du dépôt**. Il a été rédigé sans lancer la pile ; un passage ultérieur (ci-dessous) en a confirmé une partie. Ni l'émulateur ni la connexion d'un compte de démonstration dans l'application n'ont été lancés. Une phrase marquée « NON VÉRIFIÉ » dans le texte anglais (UNVERIFIED) n'a aucune exécution derrière elle. L'épreuve de l'étape B107 consiste à faire suivre le guide par une personne qui ne connaît pas le projet, sur une machine vierge ; les durées mesurées remplaceront alors les estimations. Le mercredi 23 décembre 2026, les chapitres ont été suivis sur un clone neuf, sur une **machine Linux dans le nuage** ([transcription](transcript-linux-cloud-2026-12-23.md), en anglais) : la pile locale, les données de démonstration, la console et les tests ont tourné ; ni émulateur, ni téléphone, ni serveur, et `pnpm verify` n’a pas abouti (JDK 17, le SDK Android et dépôt Maven de Google absents). Une installation suivie pas à pas sur un PC reste **à faire**.

## Pour commencer

Lire les chapitres 01 à 05 dans l'ordre, puis le chapitre 06 pour l'application ou le chapitre 07 pour la console. En cas de blocage : le chapitre 09, puis le chapitre 10 pour repartir de zéro.
