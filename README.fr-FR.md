# Spacola 1991

**[Jouer à Spacola dans le navigateur sur GitHub Pages](https://mamekudz.github.io/Spacola-Original-1991/?lang=fr-FR)**

Cette version pour navigateur est encore en développement. Certaines fonctionnalités manquent et certaines mécaniques de jeu diffèrent encore de celles de la version originale de 1991 sur Atari ST.

[English](README.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Русский](README.ru-RU.md) · [简体中文](README.zh-CN.md)

Transportez des marchandises à travers 64 systèmes stellaires dans cette reconstitution du jeu monochrome de 1991 sur Atari ST.

Appuyez sur F1 pour ouvrir la carte. Visez avec la souris, tirez avec le bouton gauche et accélérez avec le bouton droit. Sur téléphone et tablette, faites glisser le doigt pour viser et utilisez les boutons sous le cockpit.

Pour jouer en local, servez le dossier `docs/` avec un serveur HTTP statique. GitHub Pages utilise ce dossier sur la branche `main`. Les bruitages d’origine et le son du moteur sont inclus. Si le navigateur bloque la lecture automatique, cliquez sur l’écran titre pour lancer la musique.

**Pour retrouver le rythme de l’Atari, choisissez 70 Hz si votre écran le permet.** Sur le SM124 monochrome à 71,2 Hz, Spacola changeait normalement d’image tous les deux balayages, soit environ 35,6 images de jeu par seconde. Le navigateur mesure la cadence et choisit un nombre entier de rafraîchissements par image si sa durée reste à moins de 2 % de celle d’origine. À 70 Hz, chaque image dure deux rafraîchissements (35 images/s, environ 1,7 % plus lent). À 60 Hz, le jeu conserve ses 35,6 images/s. Certaines images durent un rafraîchissement, d’autres deux, ce qui peut rendre le mouvement légèrement irrégulier.

Sur un écran à 60 Hz, activez **30 images/s régulières** pour afficher chaque image pendant deux rafraîchissements. Le mouvement est régulier et le jeu ralentit d’environ 16 %. Cliquez à nouveau pour retrouver le rythme d’origine. L’option est désactivée par défaut et le navigateur mémorise votre choix. À 70 Hz, les deux modes affichent 35 images/s.

[Atlas stellaire (PDF)](https://mamekudz.github.io/Spacola-Original-1991/)
