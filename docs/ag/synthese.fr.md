# Synthèse · Guide d'administration et de modération

> Sources : 09 §9.2 (Guide d'administration et de modération), §9.4 (une « Synthèse » de 1 à 2 pages après la page de titre de chaque PDF). Rédigé à : B109. Première version le mercredi 23 décembre 2026, d'après les chapitres 01 à 10 ; pages des options, menu et interrupteurs revus le vendredi 1er janvier 2027 ; à revérifier au moment de la validation.

## À qui s'adresse ce guide

Aux modérateurs et aux administrateurs de CoUSJ, et au STI. Il décrit seulement ce que le code fait aujourd'hui. Ce qui manque est marqué « NON CONSTRUIT ». Les chapitres 03, 04, 05 et 09 contiennent des captures d'écran faites sur une pile locale avec les données de démonstration, jamais sur un serveur.

**Point essentiel : la connexion à la console n'a jamais été essayée sur un serveur.** La page de connexion, la page de retour, la page « accès refusé » et la page de second facteur (MFA) existent, ainsi que la déconnexion. La connexion avec un compte du personnel de démonstration est testée en local seulement. La session se ferme après 15 minutes d’inactivité ou 8 heures.

**En cas de danger pour une personne**, la console n'est pas l'outil : elle n'envoie aucune alerte. Appelez les secours et suivez la procédure de l'USJ, dont le circuit reste à définir.

## Les rôles

Deux rôles : **modérateur** et **administrateur** (qui peut tout ce que peut un modérateur). Le modérateur traite les signalements et les contestations, consulte les membres, avertit et suspend (7 ou 30 jours). L'administrateur, en plus, bannit et lève un bannissement, traite les signalements escaladés ou visant le personnel, rouvre un signalement, donne et retire les rôles et modifie les réglages. Personne n'agit sur soi-même ni sur un dossier où il est partie. Toute décision exige un motif écrit de 10 à 500 caractères et est inscrite au journal d'audit.

## Ce qui existe dans la console

- **Vue d'ensemble** : ce qui attend une action et les campus de la semaine. Une page séparée, `/campuses`, liste les campus ; un administrateur peut en créer, modifier, ouvrir ou fermer un, et gérer ses portes.
- **Signalements** : file, preuves figées au moment du signalement, prise en charge, classement, escalade, réouverture, avertissement, suspension et bannissement (avec une catégorie de motif montrée au membre pour les deux derniers). Après un motif, lecture de toute la conversation signalée et retrait d’un message (aussi parmi les messages joints au signalement).
- **Contestations** : file et décision. Une décision est définitive.
- **Membres** : recherche par nom ou par e-mail complet, fiche, sanctions. L'e-mail n'est visible que des administrateurs.
- **Journal d'audit** (`/audit`) : les actions inscrites, pour les administrateurs.
- **Personnel et rôles** : attribution et retrait ; le dernier administrateur actif ne peut pas être retiré.
- **Règles** et **Réglages** : modification avec motif ; un administrateur y gère aussi la liste des facultés et publie les nouvelles versions des textes juridiques. Les options supplémentaires sont désactivées. Un administrateur peut les activer après validation, sauf la conversation de groupe, la réservation immédiate, les photos de profil et le portefeuille, en lecture seule.
- **Pages des options** : « Car review » (véhicules à examiner) et « Stats » (totaux seulement), visibles quand leur interrupteur est activé ; « Fuel and rates » (carburant, électricité, taux de change, règles de partage des frais) et « Wallet » (mode test : il permet seulement de couper les trajets payants), pour les administrateurs.
- **Recherches inhabituelles** (« Unusual searching ») : les membres au-dessus du seuil de recherches par jour, en nombres seulement ; chaque consultation est inscrite au journal.
- **Depuis un signalement** : annulation d'un trajet par sécurité, et décision sur un membre qui a supprimé son compte.

Le menu a un lien pour chaque page : vue d'ensemble, signalements, contestations, membres, sanctions, recherches inhabituelles, campus, calendrier, règles ; examen des véhicules et statistiques quand ils sont activés ; et, pour les administrateurs seulement, personnel, carburant et taux, portefeuille, journal d'audit et réglages de l'application.

## Ce qui est NON CONSTRUIT

Les pages des lieux autres que les portes de campus (les fonctions serveur des lieux existent) ; l'export du journal d'audit ; les litiges, versements bloqués et registre du portefeuille ; la page web de suppression de compte et la suppression d'un compte par le personnel (le membre le fait dans l'application). Les procédures de réinitialisation du second facteur et des demandes de suppression sont écrites, mais jamais exécutées sur le serveur de test.

## Administration du système

- **Premier administrateur** : la personne se connecte une fois dans l'application, puis le propriétaire de la base exécute `bootstrap-admin.sh` avec l'identifiant du locataire et l'identifiant d'objet, jamais l'e-mail.
- **Journal d'audit** : à relire chaque mois et après un incident, sur la page « journal d'audit » (administrateurs) ou avec `psql` ; `private.verify_audit_chain()` vérifie son intégrité.
- **Export des données** : le membre le fait lui-même dans l'application.
- **Délais de modération** (par défaut, tant que le STI n'a pas nommé les modérateurs) : première action sous 48 heures, contestations sous 5 jours ouvrables. La console les marque en retard après 48 et 120 heures.
- **Qui peut se connecter** : réglage du STI dans le locataire Entra de l'USJ (tout membre du locataire ; le serveur refuse les invités et les autres domaines ; un membre banni peut encore se connecter, mais les fonctions de trajet le refusent (il peut encore télécharger ses données)). Les rôles de modérateur et d'administrateur se donnent dans CoUSJ. Aucune connexion Entra réelle n'a encore été testée.
