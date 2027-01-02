# Synthèse · Plan de passation

> Sources : 09 §9.4 (une « Synthèse » de 1 à 2 pages après la page de titre de chaque PDF, dont le plan de passation) ; `BUILD-STEPS.md` B113. Rédigé à : B113.

**Projet, non approuvé.** Résumé de [handover-plan.md](handover-plan.md), rédigé en anglais. Les dates, les contacts et le délai de réponse restent à remplir ; rien n'est un engagement avant qu'ils soient remplis et convenus.

## Objet

Le règlement du concours prévoit un transfert de compétences d'environ 4 à 6 semaines après l'annonce des résultats : _une séance de passation, la documentation complète et la disponibilité pour répondre aux questions techniques_. Le destinataire est le service informatique de l'USJ (STI).

| Élément                         | Valeur                     |
| ------------------------------- | -------------------------- |
| Début et durée                  | [à remplir par la STI]     |
| Contact STI et suppléant        | [à remplir par la STI]     |
| Contact du projet et canal      | [à remplir par l'étudiant] |
| Délai de réponse, disponibilité | [à remplir par l'étudiant] |

## Ce qui est remis

Le code avec ses tests et sa chaîne d'intégration ; les documents d'installation, de déploiement et d'exploitation, technique, d'administration et de sécurité ; la liste de la [première semaine](first-week-for-sti.md) et l'[inventaire des comptes](accounts-inventory.md). Ces documents sont des projets ; les guides d'installation et de déploiement n'ont pas encore été éprouvés sur une machine neuve. **Aucun secret ni aucune donnée de membre n'est transmis** : la STI génère ses propres valeurs.

## Séances proposées

1. Semaine 1 : séance de passation (produit, architecture, limites connues, comptes), avec une présentation enregistrée de 15 minutes (script rédigé, **pas encore enregistrée**).
2. Semaines 1 à 2 : installation locale et façon de modifier et de vérifier le code.
3. Semaines 2 à 3 : déploiement sur un serveur de test de la STI, sauvegarde et restauration.
4. Semaines 3 à 4 : enregistrement de CoUSJ dans l'annuaire Microsoft de l'USJ, fait par la STI.
5. Semaines 4 à 6 : exploitation, revue de sécurité et liste de mise en service.

Dates des séances : [à remplir par la STI].

## Comptes

La proposition : la STI ne reprend pas les comptes de l'étudiant. Elle crée les siens au nom de l'USJ et génère de nouveaux secrets ; les anciens comptes sont ensuite fermés. Seul le dépôt de code pourrait être transféré tel quel.

## Ce qui n'est pas encore construit

Parmi les principaux points : un premier essai des procédures de rotation des clés, d'incident et de mise à jour (écrites, pour la plupart jamais exécutées) ; une première version publiée (le processus est écrit mais n'a jamais été exécuté) ; l'analyse planifiée des images de conteneurs (le script se lance à la main) ; un script de restauration de la sauvegarde prise avant un déploiement. Pour la suppression de compte, l'écran de l'application et le traitement côté serveur existent ; la page web publique est rédigée mais non publiée, le personnel n'a pas d'outil dans la console, et après une restauration les suppressions sont rejouées à la main. Il n'existe aucun serveur de production, et la connexion avec le vrai annuaire de l'USJ n'a jamais été essayée.

## Décisions attendues de la STI et du service juridique

Le responsable du traitement et le régime de la loi 81/2018, les durées de conservation, les modérateurs et leurs délais, l'hébergement de production, les comptes des magasins d'applications, l'intégration derrière le pare-feu applicatif et l'enregistrement Microsoft. La liste complète, avec la valeur par défaut retenue pour chaque question, est dans le plan.
