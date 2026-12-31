# Synthèse · Démarrage rapide pour les membres

> Sources : 09 §9.2 (Guide utilisateur : sa « Synthèse » est le démarrage rapide des membres), §9.4 (le français sans attendre AT-4) ; `docs/concept/APP-CONCEPT.md` (§2) ; 05 (l'application mobile telle que dessinée). Rédigé à : B109 ; première version rédigée d'après les conceptions ; mise à jour le 23 décembre 2026 d'après le code de la branche principale, sans exécution sur un appareil.

CoUSJ est l'application de covoiturage de la communauté USJ : étudiants, enseignants et personnel PSG, tous âgés de 18 ans ou plus. Elle ressemble à une application de taxi mais fonctionne comme un covoiturage : un passager rejoint un trajet que le conducteur fait déjà. Les trajets relient votre quartier à un campus de l'USJ, à l'aller ou au retour, y compris chaque semaine. L'application est en anglais ; les boutons ci-dessous sont cités tels qu'ils s'affichent.

## 1. Se connecter (une seule fois)

1. Touchez **Sign in with your USJ account** : la page de connexion s'ouvre dans votre navigateur. Seuls les membres de l'USJ peuvent voir ou proposer des trajets.
2. À la première ouverture, cochez **I'm 18 or older** et **I accept the terms and conditions** (la charte de la communauté), puis indiquez votre faculté et votre campus (page **About you**, sautée si votre profil les contient déjà). La faculté n'est montrée que sur la fiche de la personne, aux membres avec qui vous voyagez.
3. Pour **conduire**, confirmez en plus (**Before you drive**) que vous avez un permis valide et que la voiture est assurée. Aucun document n'est demandé ; une fausse déclaration peut mener à une suspension.

## 2. Trouver un trajet (passager)

1. Sur **Home**, touchez **Where to?** et choisissez un campus.
2. Placez votre point de prise en charge sur la carte, de préférence un coin de rue ou un repère proche plutôt que votre porte.
3. Les conducteurs qui font déjà ce trajet s'affichent, classés par détour le plus court puis par heure la plus proche. Ouvrez un trajet pour voir l'itinéraire (si le serveur d'itinéraires manque ou ne répond pas, temps et détours sont des estimations à vol d'oiseau), l'heure promise (**Arrives by**) et votre prise en charge, donnée en plage de quatre minutes. Pour un trajet répété, la fiche du conducteur sur la page du trajet indique ses jours (« Drives this trip every Monday »).
4. Touchez **Request a seat**, avec une note facultative (200 caractères au plus). Vous pouvez en envoyer plusieurs : dès qu'une est acceptée, les autres sont retirées. Une demande expire après 12 heures ou 15 minutes avant le départ, au premier des deux termes.
5. Suivez la réponse dans **Requests**. À l'acceptation, une discussion s'ouvre avec le conducteur et le trajet apparaît dans **Trips**.
6. Si aucun trajet ne convient, **Post my request** signale votre besoin : un conducteur peut vous inviter, et vous répondez **Accept** ou **Decline**.

**Cancel my seat** annule votre place ; à moins de 2 heures du départ, l'annulation est dite tardive (sauf après une modification du conducteur que vous n'avez pas encore acceptée). Le conducteur en est informé. Après une modification, choisissez **Keep my seat** ou **Cancel for free**.

## 3. Proposer un trajet (conducteur)

1. Touchez **Offer a ride** sur **Home**. Choisissez le campus, le sens (vers le campus ou depuis le campus) et votre point de départ (un point **Home** enregistré dans **Edit profile**, visible de vous seul, le préremplit pour un trajet vers le campus).
2. Fixez l'heure de départ et, pour un trajet vers le campus, l'heure d'arrivée au plus tard : c'est votre promesse aux passagers. Choisissez de 1 à 4 places et, si le trajet se répète, le jour de la semaine concerné (« Every Monday », par exemple ; les jours fériés sont sautés ; pour arrêter la répétition, annulez le trajet et choisissez toutes les semaines à venir). Un trajet se publie au moins 30 minutes à l'avance et jusqu'à 7 jours à l'avance.
3. **Find passengers** montre les zones des passagers qui cherchent un trajet compatible ; vous pouvez les inviter.
4. Quand une demande arrive, vous voyez le détour et la nouvelle heure d'arrivée : **Accept** ou **Decline**. Si un arrêt risque de vous faire dépasser votre promesse, l'application vous avertit et vous décidez.
5. **Edit trip** change le nombre de places, la note, l'heure de départ et, vers un campus, l'heure d'arrivée promise (pas l'épingle) ; les passagers acceptés sont prévenus et peuvent annuler gratuitement. Le conducteur peut aussi retirer un passager confirmé (**Remove passenger**), qui est prévenu. Pour annuler, **Cancel trip** : les passagers sont prévenus, et une annulation à moins de 12 heures du départ compte comme tardive.

## 4. Le jour du trajet

- Un rappel vous arrive une heure puis quinze minutes avant le départ.
- Le conducteur touche **Start trip** : ses passagers confirmés voient alors sa position sur la carte jusqu'à la fin du trajet (2 heures au plus). Aucun historique de positions n'est conservé, et seul le conducteur partage la sienne. **Navigate** ouvre Waze, Google Maps ou une autre application.
- Le passager montre son code à quatre chiffres (**Your pickup code**) ; le conducteur le saisit (**Board by code**) ou choisit **Picked up without code**.
- Dans la discussion, des réponses rapides (« On my way », « I'm at the pickup », « 5 min late ») évitent de taper. Les numéros de téléphone ne sont jamais montrés.
- Si le passager ne vient pas, le conducteur touche **Absent** cinq minutes après l'heure de prise en charge. Si le conducteur ne vient pas, le passager peut le signaler.
- L'arrivée au campus est détectée grâce à la position du conducteur, ou signalée d'un toucher (**Arrived**, **I've arrived**) ; un retard de plus de 5 minutes sur la promesse laisse une marque de retard au conducteur, qu'il peut contester. Un passager marqué absent peut aussi contester (**Something's wrong?**).

## 5. Sécurité et vie privée

- Votre nom complet n'apparaît que dans le contexte d'un trajet (résultats, demandes, discussion) ; sur les cartes et les arrêts, il est abrégé (« Maya K. »). La marque **✓ Verified** apparaît après un premier trajet terminé, ou une conduite avec au moins un passager, à condition que le passager ait été pris en charge avec le code, et reste acquise.
- Pour **signaler** (**Report**) ou **bloquer** (**Block**) quelqu'un, ouvrez la fiche de la personne ; le menu ⋯ de la discussion permet aussi de signaler, et un appui long sur un message de l'autre membre signale ce message. Un modérateur examine chaque signalement ; la personne n'est pas informée de son auteur. Les membres bloqués sont dans **Profile**, **Blocked members** ; vos signalements et leur état (**Received**, **Under review**, **Closed**) sont dans **Profile**, **My reports**.
- Le **Privacy centre** (dans **Profile**) permet de gérer vos consentements et de télécharger vos données (**Download my data**, un fichier par jour, disponible 24 heures). **Delete my account** (même page) supprime le compte entre le 7e et le 10e jour, parfois plus tard si un trajet est en cours, si une place est contestée ou si une marque peut encore l'être ; c'est irréversible.
- En cas de danger, composez le 112 (police), le 140 (Croix-Rouge) ou le 125 (Défense civile) ; l'écran **Emergency** prévu n'est pas encore disponible.
- Le portefeuille de l'application, s'il est activé, reste en **MODE TEST** : aucune somme réelle n'y circule.

Questions fréquentes : l'aide de l'application (**Help & contact**) et le [guide utilisateur](README.md) (en anglais).

TODO(docs): signature finale de ce démarrage rapide, avec le guide terminé et l'application livrée (B109).
