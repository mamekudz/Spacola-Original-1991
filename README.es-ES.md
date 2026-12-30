# Spacola 1991

**[Jugar a Spacola en el navegador con GitHub Pages](https://mamekudz.github.io/Spacola-Original-1991/?lang=es-ES)**

Esta versión para navegador sigue en desarrollo. Faltan algunas funciones y algunas mecánicas aún difieren de las del original de 1991 para Atari ST.

[English](README.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Русский](README.ru-RU.md) · [简体中文](README.zh-CN.md)

Transporta mercancías por 64 sistemas estelares en esta reconstrucción del juego monocromo de Atari ST de 1991.

Pulsa F1 para abrir el mapa. Apunta con el ratón, dispara con el botón izquierdo y acelera con el derecho. En móviles y tabletas, arrastra el dedo para apuntar y usa los botones bajo la cabina.

Para jugar en local, sirve la carpeta `docs/` con un servidor HTTP estático. GitHub Pages usa esa carpeta de la rama `main`. Se incluyen los efectos originales y el sonido del motor. Si el navegador bloquea la reproducción automática, pulsa la pantalla de título para iniciar la música.

**Para una presentación fiel al Atari, selecciona 70 Hz si tu monitor lo permite.** En el SM124 monocromo de 71,2 Hz, Spacola cambiaba de imagen cada dos refrescos: unos 35,6 fotogramas de juego por segundo. El navegador mide la cadencia y usa un número entero de refrescos por fotograma si la duración resultante se desvía como máximo un 2 % de la original. A 70 Hz cada fotograma dura dos refrescos (35 fps, un 1,7 % más lento). A 60 Hz el juego conserva los 35,6 fps y cada imagen dura uno o dos refrescos, lo que puede hacer que el movimiento parezca algo irregular.

En una pantalla de 60 Hz, activa **30 fps estables** para mostrar cada fotograma durante dos refrescos. El movimiento es uniforme y el juego va aproximadamente un 16 % más despacio. Pulsa otra vez para recuperar el ritmo original. La opción está desactivada al principio y el navegador recuerda tu elección. A 70 Hz ambos modos usan 35 fps.

[Atlas estelar (PDF)](https://mamekudz.github.io/Spacola-Original-1991/)
