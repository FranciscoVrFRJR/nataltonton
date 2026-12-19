# Patch de Clique Direito com 1 Toque (js-dos)

1. Coloque `jsdos-right-click-tap.js` na pasta do seu portal/jogo.
2. Inclua no HTML **depois** do script que carrega o `js-dos`:
   ```html
   <script src="jsdos-right-click-tap.js"></script>
   ```
3. O que ele faz:
   - Ignora botões, HUD, joystick e barras do portal (`isHudOrControl`).
   - Em toque rápido sem arrastar no `<canvas>` do jogo, dispara `pointerdown`/`pointerup` e `mousedown`/`mouseup`/`contextmenu` com `button: 2` (botão direito).
   - Evita disparo duplicado entre eventos de toque.
