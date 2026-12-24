# Synthèse

> Documentation technique (TD) de CoUSJ, rédigée en anglais. Cette synthèse sera finalisée à l'étape B105 et vérifiée par rapport au document terminé lors de la validation (design 09 §9.4). Première rédaction le jeudi 17 décembre 2026 d'après les documents de conception ; mise à jour le mercredi 23 décembre 2026 d'après les chapitres du TD et `main` (c746a93), puis le jeudi 24 décembre 2026 d'après `main` (7610453). Elle décrit ce qui est conçu, et dit pour chaque point si c'est déjà construit ou encore prévu.

## À quoi sert CoUSJ

CoUSJ est un réseau de covoiturage fermé pour toute la communauté de l'USJ : étudiants, enseignants et personnel des services généraux (PSG). Il répond au concours « Création d'une application de covoiturage pour la communauté de l'USJ » (texte du concours : `docs/concept/00-brief-verbatim.md`). Il ressemble à une application de taxi, mais fonctionne comme un covoiturage : un passager ne rejoint que des trajets que des conducteurs font déjà, et aucun conducteur n'est « dépêché ».

Seuls les membres connectés avec leur compte USJ voient ou proposent des trajets ; chaque membre confirme avoir 18 ans ou plus, et pour conduire, atteste détenir un permis et une assurance (aucun document n'est conservé).

## Ce que couvre la version 1

- **Trajets :** entre la zone du membre (une épingle sur la carte) et un campus de l'USJ, vers le campus ou depuis lui, y compris les trajets qui se répètent (trajets domicile-campus). Pas de trajet de campus à campus, pas de destination libre.
- **Campus :** la liste vient de la table `campuses` : ouvrir ou fermer un campus est une affaire de configuration, pas de code.
- **Boucle principale :** connexion avec le compte USJ → le conducteur publie un trajet (départ, campus, sens, places, heure promise) → le passager pose son épingle de prise en charge et cherche → demande ou invitation, acceptée ou refusée → messagerie 1 à 1 et rappels (T−60 et T−15 minutes) → jour du trajet avec la carte en direct → arrivée → annulations et modifications, avec notifications à chaque étape.
- **Langue :** l'application et le code sont en anglais ; chaque texte visible est une clé de traduction, de sorte que le français et l'arabe pourront être ajoutés ensuite.

## Architecture en bref

| Brique                   | Choix (design 01 et APP-CONCEPT §4)                                                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Application mobile       | Expo / React Native en TypeScript : Android et iOS depuis un seul code                                                                                                                                                                                                                       |
| Serveur                  | Supabase, libre et auto-hébergeable : PostgreSQL + PostGIS, sécurité au niveau des lignes (RLS) sur chaque table, un appel de procédure (RPC) pour chaque changement d'état, Realtime, Auth, Storage, tâches `pg_cron`                                                                       |
| Identité                 | Compte Microsoft (Entra ID) de l'USJ en production ; un Keycloak de test avec des utilisateurs fictifs le remplace pour le développement et la démonstration (aucun annuaire Entra de test). Le passage de l'un à l'autre est une configuration (`AUTH_PROVIDER`), pas un changement de code |
| Cartes et itinéraires    | MapLibre avec OpenStreetMap, serveur OSRM auto-hébergé                                                                                                                                                                                                                                       |
| Notifications            | Expo Push par une file d'envoi (outbox), plus une boîte de réception dans l'application qui fait foi                                                                                                                                                                                         |
| Console d'administration | Application web pour la modération, les campus (un administrateur crée, modifie, ouvre et ferme un campus ; les entrées et l'aperçu sur carte ne sont pas construits), les réglages et les statistiques ; elle n'écrit jamais dans une table directement (appels `admin_*` seulement)        |
| Déploiement              | La même pile Docker Compose en préproduction et en production ; Caddy termine le TLS ; l'USJ (STI) choisit l'hébergement final                                                                                                                                                               |

## Sécurité et protection des données

Le design 08 (§2) relie chaque ligne de la section « Exigences de Sécurité et de Protection des Données » du concours à un contrôle, à l'endroit où il vit, au test qui le prouve et à la preuve. En résumé :

- **Connexion unique par le compte USJ (SSO)** ; l'accès est refusé à tout compte hors de l'USJ, et chaque jeton est revérifié à l'émission. Aucune autorisation ne repose sur l'e-mail ou le domaine.
- **Droits par rôle :** tous les membres ont les mêmes droits ; seuls les modérateurs et les administrateurs ont des pouvoirs en plus. Le serveur décide de tout : RLS sur chaque table, aucun accès pour les visiteurs non connectés, hors la configuration publique, aucune écriture directe du client.
- **TLS** pour toutes les communications ; l'application refuse le trafic non chiffré en préproduction et en production.
- **Collecte minimale :** chaque colonne de la base figure dans un inventaire de données (finalité, visibilité, durée de conservation), vérifié automatiquement. Ni numéro de téléphone (la messagerie reste dans l'application), ni date de naissance, ni pièce d'identité.
- **Géolocalisation :** seulement avec le consentement explicite du membre et au premier plan ; les positions en direct ne sont jamais enregistrées (seuls le départ, l'arrêt et l'arrivée le sont).
- **Données fictives uniquement** pour le développement, les tests et les démonstrations.
- **Traçabilité et modération :** chaque acte privilégié écrit une ligne dans un journal d'audit ; avertir, suspendre, puis bannir est toujours la décision motivée d'un modérateur.
- **Pratiques sécurisées :** requêtes SQL non construites par concaténation, tests automatiques des règles d'accès pour chaque table, analyses de sécurité en intégration continue, contrôle des dépendances et de leurs licences.

## Les options (extras X1 à X7)

Chaque option est derrière un interrupteur (`features.*`), désactivé tant que son contrôle de validation n'est pas passé : photo et véhicule (X1), temps de trajet avec trafic (X2, fournisseur « aucun » par défaut), prix équitable et impact USJ (X3), notes et fiabilité (X4), écran « Urgence » (X5), portefeuille en mode test (X6) et conforts (X7). Le portefeuille n'utilise que de l'argent fictif (un « MockWallet » marqué « MODE TEST ») : l'USJ ne détient jamais d'argent.

## Coûts, licences, qualité

- **Licence :** Apache-2.0, dépôt public. Les technologies sont libres ou gratuites, conformément au concours ; tout service payant devrait être justifié (ADR, ligne de licence et ligne de coût).
- **Qualité :** les tests sont écrits avant le code ; la chaîne d'intégration continue fait tourner les tests de base de données, des fonctions et d'intégration à chaque modification, dont des tests d'attaque sur la pile locale (aucun rapport de test d'intrusion à ce jour).

## Où en est le projet

Au jeudi 24 décembre 2026, les chapitres 01 à 17 du TD sont rédigés en première version et rapprochés de `main` (7610453) ; ils seront revérifiés à B105. Selon `docs/steps.md`, qui retarde sur le code, 32 lignes sont terminées, 39 en cours et 85 prévues.

| Domaine           | État sur `main`                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Boucle principale | Construit en grande partie (base de données, fonctions, application) ; non constaté de bout en bout sur un téléphone                                                                                                                                                                                                                                                                            |
| Connexion         | Application : écrans construits, Keycloak remplaçant le compte USJ. Console : pages de connexion, de retour, de refus d'accès et de second facteur construites (tests de composants et tests navigateur avec des réponses simulées) ; protection des pages, déconnexion et expiration des sessions construites ; aucune connexion depuis un navigateur sur une pile en marche n'est enregistrée |
| Itinéraires       | L'outil de construction du graphe, le service OSRM et l'installation du graphe sur l'hôte sont prêts, mais aucun envoi de graphe n'est enregistré : sans graphe, les trajets sont estimés à vol d'oiseau                                                                                                                                                                                        |
| Trajets répétés   | La page du trajet indique les jours de la semaine ; la suspension, la reprise et la fin d'une série existent dans la base, sans écran ; les réservations hebdomadaires ne sont pas construites                                                                                                                                                                                                  |
| Recherche         | La fonction `search-trips` est en place ; le classement par détour calculé sur la route n'est pas encore servi : l'ordre reste celui de l'estimation                                                                                                                                                                                                                                            |
| Vie privée        | Consentements et export construits ; suppression des conversations à 30 jours et retrait des identifiants des trajets à 12 mois construits ; la suppression du compte ne l'est qu'en partie (la demande existe dans la base, pas son achèvement ni l'écran) et les autres purges ne le sont pas                                                                                                 |
| Options X1 à X7   | Non activées                                                                                                                                                                                                                                                                                                                                                                                    |
| Hébergement       | Préproduction sur une machine d'essai ; première sauvegarde programmée réussie le 24 décembre 2026 à 00 h 30 UTC (signalée par le porteur du projet, sans trace dans le dépôt) ; la production n'est pas déployée                                                                                                                                                                               |

**Décidé le 23 décembre (seule la demande est construite) :** à la suppression d'un compte, les places et trajets sont annulés et le membre déconnecté aussitôt ; un conducteur en plein trajet peut le terminer ; un message d'au revoir s'affiche, sans e-mail ; la suppression est achevée au plus tard au dixième jour ; un litige ouvert est conservé sans le nom ; un solde du portefeuille de test ne bloque pas. Les traces des exports échoués seront conservées 30 jours.

Cette synthèse ne revendique aucun comportement sur un appareil réel ni sur iOS (aucun Mac n'est disponible). Le brief précise que l'USJ valide la sécurité de la solution avant toute mise en production. Pour le détail, voir les chapitres du TD.
