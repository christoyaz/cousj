# Synthèse

> Spécification fonctionnelle (FS) de CoUSJ, rédigée en anglais. Cette synthèse a été écrite le samedi 26 décembre 2026 ; elle sera vérifiée par rapport au document terminé lors de la validation (étape B105, design 09 §9.4).

## Ce que décrit ce document

CoUSJ est une application de covoiturage réservée à la communauté de l'USJ (étudiants, enseignants et personnel). Un passager rejoint un trajet qu'un conducteur fait déjà, entre son quartier et un campus de l'USJ, dans un sens ou dans l'autre ; aucun conducteur n'est « appelé ».

La spécification décrit l'application fonction par fonction, pour le responsable fonctionnel de la STI, le jury et les personnes qui encadrent les modérateurs. Chaque fonction a une fiche (`FS-nn`) avec ses utilisateurs, ses écrans, ses réglages, ses notifications, ses tests et son état.

| Fiches        | Contenu                                                                                                                                                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FS-01 à FS-17 | Membres : connexion, première utilisation, profil, publication et recherche de trajets, demandes, réponses, notifications, messages, modifications et annulations, réservations hebdomadaires, jour du trajet, signalement et blocage, centre de confidentialité, aide |
| FS-18 à FS-25 | Console : connexion à deux facteurs, journal d'audit, modération, utilisateurs et rôles, contestations, campus et calendrier, règles et réglages, vue d'ensemble                                                                                                       |
| FS-26 à FS-32 | Extensions : profil et voiture, trafic, prix équitable et impact, évaluations, urgence, portefeuille en mode test, confort                                                                                                                                             |

## Comment lire l'état d'une fiche

Chaque fiche dit ce qui est construit et ce qui ne l'est pas. Les extensions sont désactivées tant qu'elles ne sont pas validées, même lorsque leur code existe. Un test automatisé n'est pas un essai sur un téléphone : une fiche ne dit « vu sur un appareil » que si cet essai a eu lieu.
