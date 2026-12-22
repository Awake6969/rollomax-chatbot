(function() {
  'use strict';

  /* ── Capture script ref before DOM changes ─────────────────────────── */
  const _currentScript = document.currentScript;
  /* Avatar relativ zur Skriptadresse (chat.rollomax.at), nicht zur einbettenden Seite */
  const _avatarUrl = (function () { try { return new URL('avatar.jpg', (_currentScript && _currentScript.src) || location.href).href; } catch (e) { return '/widget/avatar.jpg'; } })();

  /* ── Instance registry for external API ────────────────────────────── */
  var _instances = { inline: null, bubble: null };
  // Schwebender Chat-Knopf und Teaser bieten denselben Chat ein zweites Mal an,
  // solange das Inline-Panel sichtbar ist; dann ausblenden (außer der Bubble-Chat ist offen).
  var _inlineVisible = false;
  function _syncBubbleVisibility() {
    var b = _instances.bubble;
    if (!b) return;
    b.style.display = (_inlineVisible && !b.isOpen) ? 'none' : '';
  }

  /* ── CSS (all styles live inside Shadow DOM) ───────────────────────── */
  const FONT_FACE_CSS = `
    @font-face {
      font-family: 'Playfair Display';
      font-weight: 700;
      font-style: normal;
      font-display: swap;
      src: url('/widget/fonts/PlayfairDisplay-Bold.woff2') format('woff2');
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    }
    @font-face {
      font-family: 'Playfair Display';
      font-weight: 700;
      font-style: normal;
      font-display: swap;
      src: url('/widget/fonts/PlayfairDisplay-Bold-LatinExt.woff2') format('woff2');
      unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
    }
    @font-face {
      font-family: 'DM Sans';
      /* design-auge-r4 Fund 3, 22.12.2026: die geladene Datei ist die statische
         Regular-Schnitt-Datei (400), nicht die Variable-Font-Datei. Mit "100 900"
         deklariert haelt WebKit (iPhone Safari) die Schnitte 500/700 fuer bereits
         abgedeckt und synthetisiert kein Fett mehr -> Titel/Label/Weiter blieben
         duenn. Bereich auf den tatsaechlichen Schnitt verengen, dann greift die
         Fettschnitt-Synthese (kein font-synthesis:none im Widget) wieder. */
      font-weight: 400;
      font-style: normal;
      font-display: swap;
      src: url('/widget/fonts/DMSans-Regular.woff2') format('woff2');
    }
  `;

  const STYLES = `
    :host {
      --primary: #1F1F1F;
      --accent: #C9A96E;
      --accent-hover: #B8944F;
      --chat-bg: #FFFFFF;
      --user-bubble: #1F1F1F;
      --user-text: #FFFFFF;
      --bot-bubble: #F5F5F5;
      --bot-text: #1F1F1F;
      --online: #4CAF50;
      --font-heading: 'Playfair Display', Georgia, serif;
      --font-body: 'DM Sans', system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      --font: var(--font-body);
      --radius: 16px;

      font-family: var(--font);
      font-size: 16px;
      line-height: 1.5;
      box-sizing: border-box;
    }

    :host([data-theme="service-light"]) {
      --primary: #1F1F1F;
      --accent: #e41915;
      --accent-hover: #c2110d;
      --chat-bg: #FFFFFF;
      --user-bubble: #e41915;
      --user-text: #ffffff;
      --bot-bubble: #FFFFFF;
      --bot-text: #1F1F1F;
    }

    /* Booking CTA (inline only). Schmale Leiste statt Karte: die vorherige
       dreizeilige Karte (Titel+Subtext+volle Breite Knopf, ~187px hoch) nahm im
       680px-Hoehenbudget des Inline-Chats so viel Platz, dass messages-area auf
       Handy (390px) auf rund 100px schrumpfte und die letzte Antwort nur noch am
       unteren Rand sichtbar war (Sammel-SICHT 08.12.2026, Befund rote Karte). ── */
    .booking-cta { display: none; }
    :host([data-mode="inline"]) .booking-cta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
      color: #fff;
    }
    :host([data-mode="inline"]) .booking-cta.hidden { display: none; }
    .booking-cta-title {
      font-family: var(--font-heading);
      font-size: 14px;
      font-weight: 700;
      line-height: 1.25;
      min-width: 0;
      flex: 1;
    }
    .booking-cta-btn {
      flex-shrink: 0;
      padding: 9px 14px;
      border: none;
      border-radius: 11px;
      background: #fff;
      color: var(--accent);
      font-family: var(--font-body);
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0,0,0,0.18);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      white-space: nowrap;
      transition: transform 150ms ease, box-shadow 150ms ease;
    }
    .booking-cta-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 16px rgba(0,0,0,0.22);
    }
    .booking-cta-btn svg { width: 16px; height: 16px; }

    *, *::before, *::after { box-sizing: border-box; }

    /* ── Form-Reset: WebKit vererbt Buttons/Inputs/Textareas/Links die Schrift
       des Shadow-Roots nicht automatisch (Times-Fallback fett statt DM Sans,
       iPhone-WebKit-E2E 29.10.2026); appearance:none nimmt die native
       Steuerelement-Chrome weg, die sonst Breite und Gewicht verzerrt. Klassen
       mit eigenem font-weight (z. B. .contact-btn) ueberschreiben die Basis. ── */
    button, input, textarea, select, a {
      font-family: inherit;
      font-size: inherit;
      font-weight: 400;
    }
    button, input, textarea, select {
      -webkit-appearance: none;
      appearance: none;
    }

    /* ── Quick Chat Bar (Premium Launcher) ────────────────────────── */
    .quick-chat-bar {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 9999;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 20px 8px 8px;
      background: var(--primary);
      border: 1px solid rgba(201,169,110,0.3);
      border-radius: 28px;
      cursor: pointer;
      box-shadow:
        0 4px 24px rgba(0,0,0,0.25),
        0 0 0 1px rgba(201,169,110,0.1),
        inset 0 1px 0 rgba(255,255,255,0.05);
      transition: all 250ms cubic-bezier(0.4, 0, 0.2, 1);
      min-height: 56px;
      max-width: 320px;
    }
    .quick-chat-bar:hover {
      transform: translateY(-2px);
      box-shadow:
        0 8px 32px rgba(0,0,0,0.3),
        0 0 0 1px rgba(201,169,110,0.2),
        0 0 20px rgba(201,169,110,0.15),
        inset 0 1px 0 rgba(255,255,255,0.05);
      border-color: rgba(201,169,110,0.5);
    }
    .quick-chat-bar:active {
      transform: translateY(0);
    }
    .quick-chat-bar.is-open {
      opacity: 0;
      pointer-events: none;
      transform: translateY(10px);
    }

    .quick-chat-avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--accent) 0%, #B8944F 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      box-shadow: 0 2px 8px rgba(201,169,110,0.3);
      position: relative;
    }
    @keyframes onlinePulse {
      0%, 100% { box-shadow: 0 0 0 0 rgba(76,175,80,0.4); }
      50% { box-shadow: 0 0 0 4px rgba(76,175,80,0); }
    }
    .quick-chat-avatar::after {
      content: '';
      position: absolute;
      bottom: 2px;
      right: 2px;
      width: 10px;
      height: 10px;
      background: var(--online);
      border-radius: 50%;
      border: 2px solid var(--primary);
      animation: onlinePulse 2s ease-in-out infinite;
    }
    .quick-chat-avatar img {
      width: 100%;
      height: 100%;
      border-radius: 50%;
      object-fit: cover;
    }
    .quick-chat-avatar-fallback {
      font-family: var(--font-heading);
      font-size: 18px;
      font-weight: 700;
      color: var(--primary);
    }

    .quick-chat-content {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .quick-chat-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--accent);
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-family: var(--font-body);
    }
    .quick-chat-placeholder {
      font-size: 15px;
      color: rgba(255,255,255,0.7);
      font-family: var(--font-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .quick-chat-icon {
      width: 20px;
      height: 20px;
      color: var(--accent);
      flex-shrink: 0;
      margin-left: 4px;
      opacity: 0.8;
      transition: opacity 200ms ease-out, transform 200ms ease-out;
    }
    .quick-chat-bar:hover .quick-chat-icon {
      opacity: 1;
      transform: translateX(2px);
    }
    .quick-chat-icon svg {
      width: 100%;
      height: 100%;
      fill: currentColor;
    }

    /* Mobile responsive */
    @media (max-width: 400px) {
      .quick-chat-bar {
        right: 16px;
        bottom: 16px;
        max-width: calc(100vw - 32px);
        padding: 6px 16px 6px 6px;
      }
      .quick-chat-avatar {
        width: 36px;
        height: 36px;
      }
      .quick-chat-placeholder {
        font-size: 14px;
      }
    }

    /* Handy und Tablet hochkant (unter 768px): im Ruhezustand nur runder Knopf mit Foto und
       Online-Punkt, damit die breite Pille keine Handlungsknöpfe der Seite verdeckt
       (Raphael 13.11.2026). Antippen öffnet wie bisher, Desktop bleibt unverändert. */
    @media (max-width: 767px) {
      .quick-chat-bar {
        width: 56px;
        height: 56px;
        min-height: 56px;
        max-width: none;
        padding: 0;
        gap: 0;
        justify-content: center;
        border-radius: 50%;
      }
      .quick-chat-avatar {
        width: 48px;
        height: 48px;
      }
      .quick-chat-content,
      .quick-chat-icon {
        display: none;
      }
    }

    /* Legacy bubble-btn class for compatibility */
    .bubble-btn { display: none; }
    .bubble-tooltip { display: none; }

    /* ── Chat window (bubble mode) ─────────────────────────────────── */
    .chat-window {
      position: fixed;
      bottom: 96px;
      right: 24px;
      z-index: 9999;
      width: 400px;
      max-width: calc(100vw - 32px);
      /* MGOS-20261120-03: bei 600px blieben mit zwei Themen-Knöpfen rund 270px für die Antwort,
         Schlussfrage und Rückruf-Knöpfe lagen fast immer außerhalb des Blickfelds.
         design-auge-r2 Fund 1, 21.12.2026: 680px fix reichte am Desktop oft nicht fuer
         Zwischenzahl+PLZ-Feld; min(760px, 90vh) gibt mehr Platz, ohne bei kleinen
         Fenstern ueber den Bildschirm hinauszuwachsen (die eigentliche Scroll-/Anker-
         Sichtbarkeit bleibt Sache des Seitenkontext-Branches). */
      height: min(760px, 90vh);
      max-height: calc(100vh - 120px);
      border-radius: var(--radius);
      background: var(--chat-bg);
      box-shadow: 0 8px 32px rgba(0,0,0,0.15);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transform: translateY(20px);
      opacity: 0;
      pointer-events: none;
      transition: transform 300ms ease-out, opacity 300ms ease-out;
    }
    .chat-window.is-open {
      transform: translateY(0);
      opacity: 1;
      pointer-events: auto;
    }

    /* ── Inline mode overrides ─────────────────────────────────────── */
    :host([data-mode="inline"]) .quick-chat-bar { display: none; }
    :host([data-mode="inline"]) .chat-window {
      position: relative;
      bottom: auto;
      right: auto;
      width: 100%;
      height: auto;
      min-height: 520px;
      max-height: 680px;
      max-width: none;
      border-radius: var(--radius);
      box-shadow: 0 2px 12px rgba(0,0,0,0.08);
      transform: none;
      opacity: 1;
      pointer-events: auto;
    }

    /* ── Handy-Vollbild (bis 640px, Bubble-Modus): ganzes Blatt, Safe-Area ─ */
    @media (max-width: 640px) {
      :host(:not([data-mode="inline"])) .chat-window {
        bottom: 0;
        right: 0;
        left: 0;
        top: 0;
        width: 100%;
        max-width: none;
        height: 100vh;
        height: 100dvh;
        max-height: none;
        border-radius: 0;
        padding-top: env(safe-area-inset-top);
        padding-bottom: env(safe-area-inset-bottom);
      }
      :host(:not([data-mode="inline"])) .chat-header {
        flex-shrink: 0;
      }
    }

    /* ── Header ────────────────────────────────────────────────────── */
    .chat-header {
      display: flex;
      align-items: center;
      padding: 14px 16px;
      background: var(--primary);
      color: #fff;
      flex-shrink: 0;
      gap: 8px;
      min-height: 56px;
    }
    .chat-header-title {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      font-family: var(--font-body);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    /* design-auge-r2 Fund 2, 21.12.2026: Ellipsis auf dem Flex-Container selbst griff
       nicht (text-overflow wirkt nicht auf Flex-Kinder bzw. anonyme Text-Boxen), dadurch
       schob der lange Name das KI-Kennzeichen aus dem sichtbaren Bereich. Eigener Span
       um den Namen traegt jetzt Ellipsis und darf schrumpfen (min-width 0), das
       Kennzeichen bleibt mit flex-shrink 0 vollstaendig sichtbar. */
    .chat-header-name {
      min-width: 0;
      font-size: 15px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Punkt zog aufs Foto um (.chat-avatar::after), dieses Element bleibt nur noch
       fuer alten Markup-Bezug stehen und wird ausgeblendet. */
    .online-dot {
      display: none;
    }
    .ki-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 700;
      padding: 2px 8px;
      /* design-auge-r1 Fund 7, 21.12.2026: Rot war Dauerrauschen im Kopf; das
         Kennzeichen ist keine Aktion, braucht also keine Markenfarbe. */
      border: 1.5px solid rgba(255,255,255,0.6);
      border-radius: 12px;
      color: #fff;
      line-height: 1.2;
      flex-shrink: 0;
    }
    .header-actions { display: flex; gap: 4px; align-items: center; position: relative; }
    .header-btn {
      /* design-auge-r4 Fund 5 (M1), 22.12.2026: 44px -> 40px, seit r3 offen. Die drei
         Symbolknoepfe (Sound, Einstellungen, Schliessen) nahmen am Handy zu viel Breite,
         "RolloMax Berater" blieb bei "RolloMax Berat…" abgeschnitten. */
      width: 40px;
      height: 40px;
      min-width: 40px;
      min-height: 40px;
      border: none;
      background: transparent;
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      padding: 0;
      transition: background 150ms ease-out;
    }
    .header-btn:hover { background: rgba(255,255,255,0.1); }
    .header-btn svg { width: 20px; height: 20px; fill: currentColor; pointer-events: none; }

    /* ── Settings dropdown ─────────────────────────────────────────── */
    .settings-menu {
      position: absolute;
      top: 48px;
      right: 0;
      background: #fff;
      border-radius: 12px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.15);
      min-width: 220px;
      overflow: hidden;
      opacity: 0;
      transform: translateY(-8px);
      pointer-events: none;
      transition: opacity 200ms ease-out, transform 200ms ease-out;
      z-index: 10;
    }
    .settings-menu.is-open {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
    }
    .settings-item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 14px 16px;
      border: none;
      background: none;
      color: var(--bot-text);
      font-size: 16px;
      font-family: var(--font);
      cursor: pointer;
      text-align: left;
      min-height: 44px;
      transition: background 150ms ease-out;
    }
    .settings-item:hover { background: var(--bot-bubble); }
    .settings-item svg { width: 18px; height: 18px; flex-shrink: 0; fill: currentColor; }
    .settings-divider { height: 1px; background: #E5E5E5; margin: 0; }

    /* ── Hinweiszeile (ersetzt die frühere Einwilligungs-Sperre) ─────── */
    .hint-line {
      flex-shrink: 0;
      padding: 10px 16px;
      font-size: 12.5px;
      line-height: 1.5;
      color: #6b6b6b;
      background: #FAFAFA;
      border-top: 1px solid #ECECEC;
    }
    /* design-auge-r1 Fund 7, 21.12.2026: Rot war Dauerrauschen auf dem
       Datenschutz-Link, obwohl er keine Hauptaktion ist. */
    .hint-link {
      color: #3a3a3a;
      text-decoration: underline;
      font-weight: 600;
    }
    .hint-link:hover { color: #1f1f1f; }

    /* ── Startknöpfe als Chips ─────────────────────────────────────── */
    .start-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 0 16px 14px;
    }

    /* ── Eine Chip-Klasse fuer alle Auswahlen (design-auge-r1 Fund 3, 21.12.2026):
       Start-, Aufnahme- und Skip-Knopf sahen vorher wie drei verschiedene Bausteine
       aus (rote Pille, graues Rechteck, Textlink). Jetzt dieselbe ruhige Flaeche;
       Rot bleibt der je Ansicht einen Hauptaktion vorbehalten (Senden-Kreis,
       Weiter-Knopf mit Eingabe) - keiner dieser drei zaehlt dazu. ─────────────── */
    .start-chip,
    .intake-option-btn,
    .intake-skip-btn {
      border: 1.5px solid #d9d9d9;
      background: #fff;
      color: #1f1f1f;
      border-radius: 12px;
      padding: 0 18px;
      font-size: 16px;
      font-weight: 500;
      font-family: var(--font-body);
      cursor: pointer;
      min-height: 48px;
      transition: border-color 150ms ease-out, background 150ms ease-out;
    }
    .intake-option-btn { text-align: left; }
    /* Hover nur mit echter Maus: auf dem iPhone blieb :hover nach dem Tipp an der Stelle
       hängen und der nächste Schritt wirkte vorgewählt (WebKit-E2E 29.10.2026).
       design-auge-r2 Fund 9, 21.12.2026: Hover neutral grau statt Rot-Tint (las sich
       als "rosa"); .selected bleibt bewusst markenfarbig (Auswahl-Bestätigung). */
    @media (hover: hover) {
      .start-chip:hover,
      .intake-option-btn:hover,
      .intake-skip-btn:hover {
        border-color: #1f1f1f;
        background: #fafafa;
      }
    }
    /* Nach der Auswahl: Reihe sperren statt weiter anklickbar zu lassen
       (iPhone-E2E 29.10.2026 zeigte stehengebliebene aktive Chips). */
    .start-chip:disabled,
    .intake-option-btn:disabled,
    .intake-skip-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .intake-option-btn.selected {
      border-color: var(--accent);
      background: #FFF8F0;
      font-weight: 600;
    }
    /* design-auge-r4 Fund 4, 22.12.2026: .intake-skip-btn steht standalone (createIntakeCard/
       createFormularCard haengen ihn direkt an die Karte, keine umschliessende Options-Zeile
       wie bei .start-chip/.intake-option-btn mit ihrem eigenen 16px-Innenabstand). Ohne eigenen
       Aussenabstand klebte er links an der Kartenkante und unten ohne Luft am Kartenende
       ("Desktop ohne Luft zur Trennlinie"). Gleicher 16px-Rand wie Label/Feld/Grund/Weiter. */
    .intake-skip-btn {
      display: block;
      margin: 0 16px 16px;
    }

    /* ── Aufnahme-Karte (Fortschritt, Frage, Auswahlknöpfe) ──────────── */
    .intake-progress {
      /* design-auge-r1 Fund 6, 21.12.2026: Schrittanzeige war 11px fett signalrot
         mit eigener linker Kante; jetzt ruhiger Fliesstext wie Zeit und Hinweiszeile. */
      font-size: 13px;
      font-weight: 500;
      color: #6b6b6b;
      letter-spacing: 0.02em;
      margin: 0 0 6px;
      /* Fund 5: Zaehler klebte an der Kopfkante der Karte. */
      padding-top: 16px;
      /* design-auge-r4 Fund 5 (N5), 22.12.2026: r2 Fund 6 hatte den Zaehler nur an die
         damals ebenfalls falsche Uhrzeit-Spalte (4px) angeglichen, beide standen bei
         20px statt an der 16px-Nachrichtenspalte von Text, Chips und Formular. Jetzt
         dieselben 16px wie ueberall sonst (.message-meta gleich mit angepasst). */
      padding-left: 16px;
    }
    .intake-options {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 4px 16px 14px;
    }
    .intake-freitext {
      /* Fund 5 (Runde 1), design-auge-r2 Fund 4 wollte PLZ-Feld und Weiter-Knopf als
         Grid-Zeile nebeneinander; Text-Go 21.12.2026 (Empfohlene Reihenfolge am Handy)
         holt "Weiter" seither als eigenen Block aus dieser Zeile heraus
         (.intake-freitext-btn-block), hier bleibt nur noch das Eingabefeld. */
      display: flex;
      align-items: center;
      padding: 4px 16px 8px;
    }
    .intake-freitext input {
      /* design-auge-r2 Fund: seit .intake-freitext-btn-block den Weiter-Knopf aus dieser
         Zeile herausgeholt hat (siehe Kommentar oben), bleibt das Eingabefeld allein in
         der Flex-Zeile zurueck und schrumpft ohne eigene Breitenangabe auf die Browser-
         Vorgabe (~170px) statt die Kartenbreite zu fuellen; am Handy riss das den
         Beispieltext ab. flex:1 plus box-sizing haelt es bei voller Zeilenbreite. */
      flex: 1 1 auto;
      width: 100%;
      box-sizing: border-box;
      min-width: 0;
      min-height: 52px;
      border: 1.5px solid #DDD;
      border-radius: 12px;
      padding: 0 14px;
      font-size: 16px;
      font-family: var(--font-body);
    }
    .intake-freitext input:focus { outline: none; border-color: var(--accent); }
    .intake-freitext input:disabled { opacity: 0.6; }
    .intake-freitext-btn {
      /* Weiter-Knopf bleibt die eine rote Hauptaktion dieser Ansicht (design-auge-r1
         Fund 2/3, 21.12.2026: "Rot nur fuer eine Hauptaktion je Ansicht"). */
      min-height: 52px;
      min-width: 72px;
      white-space: nowrap;
      border: none;
      border-radius: 12px;
      background: var(--accent);
      color: #fff;
      font-size: 14.5px;
      font-weight: 600;
      padding: 0 16px;
      cursor: pointer;
    }
    .intake-freitext-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    /* Reihenfolge am Handy (Text-Go 21.12.2026): "Weiter" steht als eigene Zeile unter
       Eingabefeld und Grund, nicht mehr neben dem Feld. .intake-skip-btn selbst ist jetzt
       Teil der einen Chip-Klasse weiter oben (design-auge-r1 Fund 3) und braucht hier
       keine eigene Definition mehr. */
    .intake-freitext-btn-block {
      display: block;
      width: calc(100% - 32px);
      /* design-auge-r4 Fund 4, 22.12.2026: 8px statt 10px, Formular im masse-Schritt
         (mit Fotohinweis und Fotoknopf darunter) etwas dichter. */
      margin: 0 16px 8px;
      text-align: center;
    }
    /* Feld-Beschriftung über dem Freitext-Feld (Raphael 21.12.2026): mindestens 15px,
       eigener Block über dem Eingabefeld, Grundzeile optional kleiner darunter. */
    .intake-feld-label {
      display: block;
      font-size: 15px;
      font-weight: 600;
      color: var(--primary);
      padding: 4px 16px 2px;
    }
    .intake-feld-grund {
      font-size: 13px;
      color: #777;
      line-height: 1.45;
      padding: 0 16px 6px;
      margin: 0;
    }
    .foto-statt-masse-hinweis {
      font-size: 13.5px;
      color: #555;
      line-height: 1.5;
      padding: 0 16px 4px;
      margin: 0;
    }
    .foto-statt-masse-knopf {
      border: 1.5px solid #DDD;
      background: #fff;
      color: var(--primary);
      border-radius: 12px;
      padding: 10px 14px;
      font-size: 14.5px;
      font-family: var(--font-body);
      cursor: pointer;
      min-height: 44px;
      /* design-auge-r4 Fund 4, 22.12.2026: 8px statt 10px, siehe .intake-freitext-btn-block. */
      margin: 0 16px 8px;
    }
    @media (hover: hover) {
      .foto-statt-masse-knopf:hover { border-color: var(--accent); background: #FFF8F0; }
    }
    .messhilfe-details {
      padding: 0 16px 10px;
    }
    .messhilfe-details summary {
      font-size: 13.5px;
      color: var(--accent);
      cursor: pointer;
      font-weight: 600;
      min-height: 44px;
      display: flex;
      align-items: center;
      list-style: none;
    }
    .messhilfe-details summary::-webkit-details-marker { display: none; }
    .messhilfe-details[open] summary { color: var(--accent-hover); }
    .messhilfe-text {
      font-size: 13.5px;
      color: #555;
      line-height: 1.55;
      padding: 2px 0 6px;
    }
    .intake-zwischenzahl {
      font-family: var(--font-heading);
      font-weight: 700;
      font-size: 17px;
      color: var(--primary);
    }

    /* ── Rückruf-Leiste (fest unten, ein Knopf statt Kontakt-Reihe, Plan
       rollomax-chat-turbo-2026-11-07) ────────────────────────────────── */
    .callback-bar {
      padding: 10px 16px;
      border-top: 1px solid #E5E5E5;
      flex-shrink: 0;
      background: #fff;
    }
    .callback-bar-btn {
      width: 100%;
      min-height: 48px;
      border: none;
      border-radius: 12px;
      background: var(--accent);
      color: #fff;
      font-size: 15px;
      font-weight: 700;
      font-family: var(--font-body);
      cursor: pointer;
    }
    @media (hover: hover) {
      .callback-bar-btn:hover { background: var(--accent-hover); }
    }
    /* design-auge-r2 Fund 5, 21.12.2026: waehrend eine Aufnahme-Freitextzeile offen
       ist (PLZ/Masse), zeigte die Einzelknopf-Leiste "Rueckruf anfordern" zusaetzlich
       zum roten "Weiter" einen zweiten vollflaechig roten Knopf. Nur in diesem Moment
       (aktives, nicht gesperrtes .intake-freitext input) wird der Rueckruf-Knopf zur
       ruhigen Sekundaer-Flaeche; nach der Aufnahme bzw. im freien Chat bleibt er die
       eine rote Hauptaktion seiner Ansicht. */
    .chat-window:has(#messages-area .intake-freitext input:not([disabled])) #callback-bar > .callback-bar-btn {
      background: #fff;
      border: 1.5px solid #d9d9d9;
      color: #1f1f1f;
      font-weight: 600;
    }
    @media (hover: hover) {
      .chat-window:has(#messages-area .intake-freitext input:not([disabled])) #callback-bar > .callback-bar-btn:hover {
        background: #fafafa;
        border-color: #1f1f1f;
      }
    }
    .callback-bar-links {
      display: flex;
      justify-content: center;
      gap: 16px;
      margin-top: 8px;
    }
    .callback-bar-link {
      border: none;
      background: none;
      color: #666;
      font-size: 13px;
      text-decoration: underline;
      cursor: pointer;
      padding: 6px 2px;
      min-height: 32px;
      font-family: var(--font-body);
    }
    .callback-bar-link:hover { color: var(--primary); }
    .callback-bar-phone {
      font-size: 13px;
      color: #666;
      text-align: center;
      margin-top: 8px;
    }
    .callback-bar-phone a { color: var(--primary); font-weight: 600; text-decoration: none; }
    .callback-bar .contact-form { margin-top: 0; }
    .contact-form {
      margin-top: 10px;
      padding: 14px;
      background: var(--bot-bubble);
      border-radius: 14px;
    }
    .contact-form p { margin: 0 0 10px; font-size: 13.5px; color: #444; line-height: 1.5; }
    .contact-form input {
      width: 100%;
      min-height: 44px;
      border: 1.5px solid #DDD;
      border-radius: 10px;
      padding: 0 12px;
      font-size: 15px;
      font-family: var(--font-body);
      margin-bottom: 8px;
      box-sizing: border-box;
    }
    .contact-form input:focus { outline: none; border-color: var(--accent); }
    .contact-form-submit {
      width: 100%;
      min-height: 44px;
      border: none;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      font-weight: 700;
      font-size: 15px;
      cursor: pointer;
    }
    .contact-form-submit:disabled { opacity: 0.5; cursor: not-allowed; }

    /* ── Drei-Knöpfe-Leiste nach der Aufnahme (RV1-Text 5, CCC-Lauf 20.12.2026,
       Register P261221-872d, design-auge-r1 Fund 2, 21.12.2026): drei gleich
       gewichtete ruhige Sekundär-Knöpfe statt drei vollflächig roten Balken,
       keiner zählt als die eine Hauptaktion dieser Ansicht. Die Einzelknopf-
       Leiste (.callback-bar-btn ohne .callback-bar-choice, z. B. "Rückruf
       anfordern") bleibt unverändert die rote Hauptaktion ihrer Ansicht. ───── */
    .callback-bar-choice {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .callback-bar-choice .callback-bar-btn {
      background: #fff;
      border: 1.5px solid #d9d9d9;
      color: #1f1f1f;
      font-weight: 600;
      min-height: 52px;
    }
    /* design-auge-r2 Fund 9, 21.12.2026: warmer Rot-Tint (#FFF8F0) beim Hover las sich
       als "rosa"; neutrales Grau statt Markenfarbe. */
    @media (hover: hover) {
      .callback-bar-choice .callback-bar-btn:hover {
        background: #fafafa;
        border-color: #1f1f1f;
      }
    }

    /* ── Foto-Vorschau mit Entfernen (Groesse: bestehende .image-preview oben) ─ */
    .image-preview-remove {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 28px;
      height: 28px;
      min-width: 28px;
      min-height: 28px;
      border: none;
      border-radius: 50%;
      background: rgba(0,0,0,0.6);
      color: #fff;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
    }

    /* ── Messages area ─────────────────────────────────────────────── */
    .messages-area {
      flex: 1;
      /* MGOS-20261120-03: ohne min-height 0 schrumpft der Bereich im Flex-Fenster nicht, Themen-
         Knöpfe verdeckten am Desktop das Ende der letzten Antwort samt Schlussfrage. */
      min-height: 0;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scroll-behavior: smooth;
    }

    /* ROLLOMAX-SCROLL-SPACER-1209: ChatGPT-Muster (Hauptagent 09.12.2026, Restbefund 2).
       Haelt eine neue Bot-Antwort oben buendig im Sichtbereich erreichbar statt den Rest
       der vorherigen Nachricht anzuschneiden. display:none in Ruhe, damit das 12px-Gap
       der .messages-area nicht ungefragt Leerraum addiert. */
    .scroll-spacer {
      display: none;
      flex-shrink: 0;
      width: 100%;
    }
    .scroll-spacer.is-active {
      display: block;
    }

    /* ── Message bubble ─────────────────────────────────────────────── */
    .message {
      display: flex;
      flex-direction: column;
      max-width: 85%;
      opacity: 0;
      animation: msgAppear 200ms ease-out forwards;
    }
    @keyframes msgAppear {
      from { opacity: 0; }
      to   { opacity: 1; }
    }
    .message.bot { align-self: flex-start; }
    .message.user { align-self: flex-end; }

    .message-content {
      padding: 12px 16px;
      border-radius: 16px;
      font-size: 16px;
      line-height: 1.5;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .message.bot .message-content {
      background: var(--bot-bubble);
      color: var(--bot-text);
      border-bottom-left-radius: 4px;
    }
    .message.user .message-content {
      background: var(--user-bubble);
      color: var(--user-text);
      border-bottom-right-radius: 4px;
    }

    /* Markdown formatting in messages */
    .message-content strong {
      font-weight: 700;
    }
    .message-content p {
      margin: 0 0 8px 0;
    }
    .message-content p:last-child {
      margin-bottom: 0;
    }
    .message-content ul, .message-content ol {
      margin: 8px 0;
      padding-left: 20px;
    }
    .message-content li {
      margin: 4px 0;
    }

    .message-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
      /* design-auge-r4 Fund 5 (N5), 22.12.2026: 4px -> 16px, siehe .intake-progress;
         Uhrzeit stand bisher 12px zu weit links gegenueber Nachrichtentext/Formular. */
      padding: 0 16px;
    }
    .message.bot .message-meta { flex-direction: row; }
    .message.user .message-meta { flex-direction: row-reverse; }

    .message-time {
      font-size: 16px;
      color: #999;
    }

    /* ── Typing indicator ──────────────────────────────────────────── */
    .typing-indicator {
      align-self: flex-start;
      display: flex;
      gap: 5px;
      padding: 14px 18px;
      background: var(--bot-bubble);
      border-radius: 16px;
      border-bottom-left-radius: 4px;
    }
    .typing-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #999;
      animation: typingPulse 1.2s ease-in-out infinite;
    }
    .typing-dot:nth-child(2) { animation-delay: 0.15s; }
    .typing-dot:nth-child(3) { animation-delay: 0.3s; }
    @keyframes typingPulse {
      0%, 60%, 100% { opacity: 0.3; transform: scale(0.85); }
      30% { opacity: 1; transform: scale(1); }
    }

    /* ── Lead form ─────────────────────────────────────────────────── */
    .lead-form {
      align-self: flex-start;
      max-width: 90%;
      background: var(--bot-bubble);
      border-radius: 16px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      opacity: 0;
      animation: msgAppear 200ms ease-out forwards;
    }
    .lead-form-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--primary);
      margin: 0;
    }
    .lead-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .lead-field label {
      font-size: 16px;
      color: #666;
    }
    .lead-field input {
      padding: 10px 12px;
      border: 1.5px solid #DDD;
      border-radius: 10px;
      font-size: 16px;
      font-family: var(--font);
      outline: none;
      transition: border-color 200ms ease-out;
      min-height: 44px;
    }
    .lead-field input:focus { border-color: var(--accent); }
    .lead-submit {
      padding: 12px;
      border: none;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      font-size: 16px;
      font-weight: 600;
      font-family: var(--font);
      cursor: pointer;
      min-height: 44px;
      transition: opacity 200ms ease-out;
      margin-top: 4px;
    }
    .lead-submit:disabled { opacity: 0.45; cursor: not-allowed; }
    .lead-submit:not(:disabled):hover { opacity: 0.9; }
    .lead-success {
      font-size: 16px;
      color: #2e7d32;
      text-align: center;
      padding: 12px;
    }
    /* Anfragenummer nie mitten im Code umbrechen (Handy-E2E 29.10.2026) */
    .lead-code { white-space: nowrap; }

    /* ── Input area ────────────────────────────────────────────────── */
    .input-area {
      display: flex;
      align-items: flex-end;
      /* 14px/6px statt 16px/8px: bei 310px schmalem Inline-Chat (Handy 390) blieben der
         Kamera- und Senden-Knopf bei 44px Daumenflaeche sonst zu wenig Breite fuer das Feld,
         der Placeholder "Nachricht eingeben..." (~154-156px bei 16px DM Sans, Chromium und
         WebKit) brach um und wurde abgeschnitten (Sammel-SICHT 08.12.2026). */
      padding: 12px 14px;
      gap: 6px;
      border-top: 1px solid #E5E5E5;
      flex-shrink: 0;
      background: #fff;
    }
    .input-area textarea {
      flex: 1;
      resize: none;
      border: 1.5px solid #DDD;
      border-radius: 12px;
      padding: 10px 6px;
      font-size: 16px;
      font-family: var(--font);
      line-height: 1.5;
      outline: none;
      max-height: 72px;
      min-height: 44px;
      overflow-y: auto;
      transition: border-color 200ms ease-out;
    }
    /* design-auge-r1 Fund 4, 21.12.2026: roter Fokusrahmen las sich beim Autofokus
       der Startansicht wie ein Fehler; ruhiger dunkler Rahmen statt Markenrot. */
    .input-area textarea:focus { border-color: #1f1f1f; }
    .send-btn {
      width: 44px;
      height: 44px;
      min-width: 44px;
      min-height: 44px;
      border: none;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--accent), var(--accent-hover));
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: opacity 200ms ease-out, background 200ms ease-out, color 200ms ease-out;
      flex-shrink: 0;
    }
    /* design-auge-r1 Fund 7, 21.12.2026: die abgeblendete rote Flaeche (opacity .4)
       wirkte rosa statt neutral leer; jetzt flaches Grau ohne Transparenz-Ton. */
    .send-btn:disabled { opacity: 1; background: #e6e6e6; color: #9a9a9a; cursor: not-allowed; }
    .send-btn:not(:disabled):hover { opacity: 0.85; }
    .send-btn svg { width: 20px; height: 20px; fill: currentColor; pointer-events: none; }

    /* ── Suggested actions ──────────────────────────────────────────── */
    .suggested-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      /* design-auge-r4 Fund 2, 22.12.2026: 12px liess am iPhone kaum Luft zur
         Antwortblase darueber; 16px. */
      padding: 8px 16px 16px;
      flex-shrink: 0;
      animation: fadeIn 300ms ease-out;
    }
    /* MGOS-20261120-03: Antwort-Knöpfe (nicht die Startknöpfe, die bleiben umbrechend) in einer wischbaren Zeile, spart
       am Handy und Desktop eine ganze Knopfzeile Höhe für die Antwort. */
    /* Nur bis 640px: am Desktop ist die Scrollleiste ausgeblendet und mit der Maus nicht wischbar,
       dort reicht das höhere Fenster und die Knöpfe brechen wie bisher um. */
    @media (max-width: 640px) {
      .suggested-actions:has(> .suggested-btn) {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
      }
      .suggested-actions:has(> .suggested-btn)::-webkit-scrollbar { display: none; }
      .suggested-actions:has(> .suggested-btn) .suggested-btn { flex-shrink: 0; white-space: nowrap; }
      /* ROLLOMAX-KNOPFREIHE-20261123: wischbare Zeile läuft rechts weich aus statt hart abgeschnitten. */
      .suggested-actions.mehr-rechts:has(> .suggested-btn) {
        -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
        mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
      }
    }
    /* ROLLOMAX-KNOPFREIHE-20261123: Ausblend-Streifen der .messages-area setzt updateScrollFade() inline
       (nur ein unten angeschnittener Knopf in Ruhelage, siehe knopfStreifenUnten). */
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .suggested-btn {
      padding: 8px 16px;
      border: 1.5px solid var(--accent);
      border-radius: 20px;
      background: transparent;
      color: var(--accent);
      font-size: 14px;
      font-family: var(--font-body);
      cursor: pointer;
      min-height: 44px;
      transition: background 200ms ease-out, color 200ms ease-out;
    }
    @media (hover: hover) {
      .suggested-btn:hover {
        background: var(--accent);
        color: var(--primary);
      }
    }


    /* ── Avatar ────────────────────────────────────────────────────── */
    .chat-avatar {
      /* design-auge-r1 Fund 9, 21.12.2026: 32px->40px, Online-Punkt zieht als
         Abzeichen aufs Foto (::after), statt als eigenes Element im Kopf zu
         schweben (.online-dot ist jetzt display:none). */
      width: 40px;
      height: 40px;
      min-width: 40px;
      border-radius: 50%;
      background: var(--accent);
      color: var(--primary);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 14px;
      overflow: visible;
      position: relative;
    }
    .chat-avatar::after {
      content: '';
      position: absolute;
      bottom: -1px;
      right: -1px;
      width: 10px;
      height: 10px;
      background: var(--online);
      border-radius: 50%;
      border: 2px solid var(--primary);
    }
    .chat-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
    }

    /* ── Sound toggle ──────────────────────────────────────────────── */
    .sound-btn {
      /* design-auge-r4 Fund 5 (M1), 22.12.2026: 44px -> 40px, gleicher Grund wie .header-btn. */
      width: 40px;
      height: 40px;
      min-width: 40px;
      min-height: 40px;
      border: none;
      background: transparent;
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      padding: 0;
      transition: background 150ms ease-out;
    }
    .sound-btn:hover { background: rgba(255,255,255,0.1); }
    .sound-btn svg { width: 20px; height: 20px; fill: currentColor; pointer-events: none; }
    .sound-btn.is-muted { opacity: 0.5; }

    /* ── Message feedback (thumbs) ─────────────────────────────────── */
    .message-feedback {
      display: flex;
      gap: 8px;
      margin-top: 4px;
      padding: 0 4px;
    }
    .feedback-btn {
      /* MGOS-20261120-03: Tippfläche 44px (Widget-Regel), Symbol bleibt klein, negativer Rand
         hält die Zeile so kompakt wie vorher. */
      width: 44px;
      height: 44px;
      min-width: 44px;
      margin: -8px 0;
      border: none;
      background: transparent;
      color: #999;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      padding: 0;
      transition: color 150ms ease-out, background 150ms ease-out;
    }
    .feedback-btn:hover { color: var(--primary); background: rgba(0,0,0,0.05); }
    .feedback-btn.selected { color: var(--accent); }
    .feedback-btn svg { width: 16px; height: 16px; fill: currentColor; pointer-events: none; }

    /* ── Typing indicator with text ────────────────────────────────── */
    .typing-text {
      font-size: 14px;
      color: #666;
      margin-right: 8px;
    }

    /* ── Product card ──────────────────────────────────────────────── */
    .product-card {
      width: 280px;
      max-width: 100%;
      background: #fff;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      margin: 8px 0;
    }
    .product-card-image {
      width: 100%;
      height: 140px;
      object-fit: cover;
      background: var(--bot-bubble);
    }
    .product-card-content { padding: 12px; }
    .product-card-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--primary);
      margin: 0 0 4px;
    }
    .product-card-desc {
      font-size: 14px;
      color: #666;
      margin: 0 0 12px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .product-card-btn {
      display: inline-block;
      padding: 8px 16px;
      background: var(--accent);
      color: #fff;
      text-decoration: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      transition: opacity 150ms ease-out;
    }
    .product-card-btn:hover { opacity: 0.9; }

    /* ── Image upload ──────────────────────────────────────────────── */
    .upload-btn {
      width: 44px;
      height: 44px;
      min-width: 44px;
      min-height: 44px;
      /* design-auge-r2 Fund 7, 21.12.2026: die rot getoente Flaeche wirkte "rosa";
         Kachel jetzt weiss mit ruhigem Rahmen, nur das Symbol bleibt Markenfarbe
         (bestehender Pruefpunkt "Foto-Knopf in Markenfarbe" prueft color, nicht
         background - color-mix-Zeilen unten bleiben unveraendert). */
      border: 1.5px solid #d9d9d9;
      background: #fff;
      color: var(--accent);
      /* Symbol abgedunkelt: Gold-Default haette gegen Weiss nur 2,24:1 (QA 20.12.2026), so ca. 3,9:1. */
      color: color-mix(in srgb, var(--accent) 75%, #000);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 12px;
      padding: 0;
      transition: background-color 150ms ease-out, color 150ms ease-out;
      flex-shrink: 0;
    }
    .upload-btn:hover { color: var(--accent-hover, var(--accent)); color: color-mix(in srgb, var(--accent-hover, var(--accent)) 75%, #000); background: color-mix(in srgb, var(--accent) 18%, transparent); }
    .upload-btn svg { width: 22px; height: 22px; fill: currentColor; pointer-events: none; }
    .upload-input { display: none; }

    .image-preview {
      align-self: flex-end;
      max-width: 200px;
      margin: 8px 0;
      border-radius: 12px;
      overflow: hidden;
      position: relative;
    }
    .image-preview img { width: 100%; height: auto; display: block; }

    /* ── Action buttons ────────────────────────────────────────────── */
    .action-buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }
    .action-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 16px;
      border: none;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 500;
      font-family: var(--font);
      cursor: pointer;
      min-height: 44px;
      transition: opacity 150ms ease-out;
    }
    .action-btn svg { width: 18px; height: 18px; fill: currentColor; }
    .action-btn.primary { background: var(--accent); color: #fff; }
    .action-btn.secondary {
      background: transparent;
      border: 1.5px solid var(--accent);
      color: var(--accent);
    }
    .action-btn.whatsapp { background: #25D366; color: #fff; }
    .action-btn:hover { opacity: 0.9; }

    /* ── Session feedback overlay ──────────────────────────────────── */
    .feedback-overlay {
      position: absolute;
      inset: 0;
      background: rgba(255,255,255,0.95);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      z-index: 100;
      opacity: 0;
      pointer-events: none;
      transition: opacity 300ms ease-out;
    }
    .feedback-overlay.is-visible { opacity: 1; pointer-events: auto; }
    .feedback-title {
      font-size: 18px;
      font-weight: 600;
      color: var(--primary);
      margin: 0 0 16px;
      text-align: center;
    }
    .feedback-stars { display: flex; gap: 8px; margin-bottom: 16px; }
    .feedback-star {
      width: 40px;
      height: 40px;
      border: none;
      background: transparent;
      color: #DDD;
      cursor: pointer;
      padding: 0;
      transition: color 150ms ease-out, transform 150ms ease-out;
    }
    .feedback-star:hover { transform: scale(1.1); }
    .feedback-star.active { color: #FFB800; }
    .feedback-star svg { width: 100%; height: 100%; fill: currentColor; }
    .feedback-comment {
      width: 100%;
      max-width: 300px;
      padding: 12px;
      border: 1.5px solid #DDD;
      border-radius: 10px;
      font-size: 16px;
      font-family: var(--font);
      resize: none;
      margin-bottom: 16px;
    }
    .feedback-comment:focus { border-color: var(--accent); outline: none; }
    .feedback-submit {
      padding: 12px 32px;
      background: var(--accent);
      color: #fff;
      border: none;
      border-radius: 10px;
      font-size: 16px;
      font-weight: 600;
      font-family: var(--font);
      cursor: pointer;
      min-height: 48px;
      transition: opacity 150ms ease-out;
    }
    .feedback-submit:hover { opacity: 0.9; }
    .feedback-skip {
      margin-top: 12px;
      background: none;
      border: none;
      color: #999;
      font-size: 14px;
      cursor: pointer;
      min-height: 44px;
      padding: 12px 16px;
    }
    .feedback-skip:hover { color: var(--primary); }

    /* ── Modal overlay ─────────────────────────────────────────────── */
    .modal-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 200;
      opacity: 0;
      pointer-events: none;
      transition: opacity 300ms ease-out;
    }
    .modal-overlay.is-visible { opacity: 1; pointer-events: auto; }
    .modal-content {
      width: 90%;
      max-width: 400px;
      max-height: 80%;
      background: #fff;
      border-radius: 16px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px;
      border-bottom: 1px solid #E5E5E5;
    }
    .modal-title { font-size: 18px; font-weight: 600; color: var(--primary); margin: 0; }
    .modal-close {
      width: 44px;
      height: 44px;
      border: none;
      background: transparent;
      color: #666;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
    }
    .modal-close:hover { background: #F5F5F5; }
    .modal-close svg { width: 20px; height: 20px; fill: currentColor; }
    .modal-body { flex: 1; overflow-y: auto; padding: 16px; }
    .modal-body iframe { width: 100%; height: 400px; border: none; }

    /* ── Configurator ──────────────────────────────────────────────── */
    .config-progress { display: flex; gap: 4px; margin-bottom: 20px; }
    .config-progress-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #DDD;
    }
    .config-progress-dot.active { background: var(--accent); }
    .config-progress-dot.completed { background: var(--online); }
    .config-label { font-size: 16px; font-weight: 500; color: var(--primary); margin-bottom: 12px; }
    .config-options { display: flex; flex-direction: column; gap: 8px; }
    .config-option {
      padding: 14px 16px;
      border: 1.5px solid #DDD;
      border-radius: 10px;
      background: #fff;
      font-size: 16px;
      font-family: var(--font);
      text-align: left;
      cursor: pointer;
      transition: border-color 150ms ease-out;
    }
    .config-option:hover { border-color: var(--accent); }
    .config-option.selected { border-color: var(--accent); background: rgba(201,169,110,0.1); }
    .config-input {
      width: 100%;
      padding: 14px 16px;
      border: 1.5px solid #DDD;
      border-radius: 10px;
      font-size: 16px;
      font-family: var(--font);
      margin-bottom: 12px;
    }
    .config-input:focus { border-color: var(--accent); outline: none; }
    .config-nav { display: flex; gap: 8px; margin-top: 20px; }
    .config-nav button {
      flex: 1;
      padding: 14px;
      border-radius: 10px;
      font-size: 16px;
      font-weight: 600;
      font-family: var(--font);
      cursor: pointer;
      min-height: 48px;
    }
    .config-back { background: #F5F5F5; border: none; color: var(--primary); }
    .config-next { background: var(--accent); border: none; color: #fff; }

    /* ── Handy-Tippflächen (≤480px, Register P261220-7d8d, Design-Bau optik-1221,
       design-auge-r1 Fund 9, 21.12.2026): Weiter-Knopf, PLZ-Feld und Kontaktformular
       sind seit der Chip-Vereinheitlichung oben schon global 48 bis 52px hoch; hier
       bleibt nur noch das Kontaktformular (Folgeschritt nach einem Kontaktfrage-
       Knopf) sowie das Zwei-Spalten-Raster für Start- und Produkt-Chips am Handy.
       Foto-Knopf (.upload-btn) und Senden-Knopf (.send-btn) bleiben runde 44px-
       Icon-Knöpfe, das sind bestehende Prüfpunkte. ─────────────────────────────── */
    @media (max-width: 480px) {
      .contact-form-submit {
        min-height: 48px;
      }
      .contact-form input {
        min-height: 48px;
        font-size: 16px;
      }
      /* design-auge-r2 Fund 3, 21.12.2026: die 85%-Bubble-Breite (.message) liess dem
         Zwei-Spalten-Raster nur rund 333px, Spalten liefen ungleich und "Etwas anderes"
         brach um. Die Aufnahme-Karte bekommt am Handy die volle Nachrichtenbreite,
         andere Bot-Bubbles (freier Chat-Text) bleiben bei 85%. */
      .message.bot:has(.intake-card) {
        max-width: 100%;
      }
      .start-chips,
      .intake-options {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        width: 100%;
        gap: 10px;
        margin-top: 16px;
      }
      .start-chip,
      .intake-option-btn {
        min-height: 52px;
        text-align: center;
      }
    }

    /* ── Bubble-Fenster bleibt immer schmal (design-auge-r2 HOCH 1, 21.12.2026,
       Register P261220-7d8d/P261221-c3ea): .chat-window ist im Bubble-Modus (nicht
       inline) auf 400px begrenzt, egal wie breit der Desktop-Viewport ist - die
       Zwei-Spalten-Regel oben greift nur unter max-width:480px (Viewport), also nie am
       Desktop. Dieselbe Regel gilt hier unconditional fuer den Bubble, damit PLZ-Feld
       und sechster Chip auch am Desktop ohne Scrollen sichtbar bleiben (Fund: "Desktop
       PLZ-Feld/Weiter/Weiss ich nicht nicht im Bild; Produktauswahl Desktop sechster
       Chip fehlt"). Inline-Einbettungen (volle Seitenbreite) bleiben unveraendert. */
    :host(:not([data-mode="inline"])) .message.bot:has(.intake-card) {
      max-width: 100%;
    }
    :host(:not([data-mode="inline"])) .start-chips,
    :host(:not([data-mode="inline"])) .intake-options {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      width: 100%;
      gap: 10px;
      margin-top: 16px;
    }
    :host(:not([data-mode="inline"])) .start-chip,
    :host(:not([data-mode="inline"])) .intake-option-btn {
      min-height: 52px;
      text-align: center;
    }

    /* ── Utility ────────────────────────────────────────────────────── */
    .hidden { display: none !important; }
  `;

  /* ── SVG icons ─────────────────────────────────────────────────────── */
  const ICON_CHAT = '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.2L4 17.2V4h16v12z"/></svg>';
  const ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
  const ICON_DOTS = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>';
  const ICON_DELETE = '<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
  const ICON_THUMB_UP = '<svg viewBox="0 0 24 24"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>';
  const ICON_THUMB_DOWN = '<svg viewBox="0 0 24 24"><path d="M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z"/></svg>';
  const ICON_SOUND_ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';
  const ICON_SOUND_OFF = '<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>';
  const ICON_CAMERA = '<svg viewBox="0 0 24 24"><path d="M12 15.2c1.77 0 3.2-1.43 3.2-3.2s-1.43-3.2-3.2-3.2-3.2 1.43-3.2 3.2 1.43 3.2 3.2 3.2zM9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/></svg>';
  const ICON_WHATSAPP = '<svg viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>';
  const ICON_CALENDAR = '<svg viewBox="0 0 24 24"><path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM9 10H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm-8 4H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2z"/></svg>';
  const ICON_STAR = '<svg viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
  const ICON_STAR_OUTLINE = '<svg viewBox="0 0 24 24"><path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/></svg>';

  /* ── Notification Sound (base64 encoded short pling) ───────────────── */
  const NOTIFICATION_SOUND = 'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAABhgC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7//////////////////////////////////////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAAYYNBrP+AAAAAAAAAAAAAAAAAAAAAP/7kGQAAANUMEoFPeACNQV40KEABIEBN3mEOYACMQV3cIQgAOBAEAwSAAABhGDEOC8XB4EAQBMEAQBAMI//FocBAEAYOf/+nO//4QQBP/+Xm///hBAEAwTB8Hz//5cHwfggCAIAgOAgP+D4Pg+D4IAgD/+UdxAGCYJg+D4P/9hIDAMEwTBMFB6Hw/B//lHcQBgmCYPg+D//Y//tgxAADwAABpAAAACAAADSAAAAEP/7YMQeA8AAAaQAAAAgAAA0gAAABEAAAGkAAAAIAAANIAAAARBu+eFtaJT/+2DEJgPAAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABA=';

/* TEXTE_V2_BEGIN */
  /* Automatisch erzeugt aus data/rollomax/chat_texte_v2.json durch
     tools/rollomax_widget_texte_sync.py. Nicht händisch bearbeiten,
     sonst weicht `check` ab. */
  const TEXTE_V2 = {
  "status": "freigegeben",
  "hinweis": "CCC-Lauf 29.10.2026 (output/rollomax-chat-plan2-2026-10-29/ccc-texte-chatfenster.md); Freigabe durch Raphael mit der SICHT. Schlüssel und Optionswerte (wert) sind fest. RV1 20.12.2026 (output/rollomax-chat-hochleistung-2026-12-19/ccc-1220-antwort.md, Register P261221-872d, Raphael 21.12.2026 'Alles übernehmen'): aufnahme_start, aufnahme_masse_ueberdachung, aufnahme_kontaktfrage neu, kontaktfrage_mail_knopf/kontaktfrage_rueckruf_knopf neu (Knopftexte aus TEXTE_V2 statt Literal). termin_knopf und Produkt-Knöpfe aus RV1 16.11.2026 jetzt ebenfalls freigegeben. Feldtexte-Text-Go 21.12.2026 (output/rollomax-chat-hochleistung-2026-12-19/text-go-1221-feldtexte.md, Wortlaut aus ccc-1221-feldtexte-antwort.md, Raphael 'Alles inkl. Knöpfe'): feld_masse_label/feld_masse_ueberdachung_label/feld_plz_label, feld_masse_grund/feld_plz_grund, feld_masse_beispiel/feld_masse_ueberdachung_beispiel/feld_plz_beispiel, feld_ueberspringen_masse/feld_ueberspringen_plz (ersetzt das einzelne feld_ueberspringen), foto_statt_masse_hinweis/foto_statt_masse_knopf (Fenster) und foto_statt_masse_hinweis_ueberdachung/foto_statt_masse_knopf_ueberdachung (Überdachung/Markise) jetzt mit freigegebenem Wortlaut. aufnahme_zwischenzahl erster Absatz neu ('Ein erster Richtwert für {produkt}: {richtwert}.', Absatz 2 laut 'Vollständiger Wortlaut' im Text-Go jetzt EIN zusammengezogener Satz statt zwei getrennter Absätze - das Objekt bleibt dieselbe Bot-Nachricht, _plzBereitsGefragt bleibt unverändert, weil es nicht nach Absätzen splittet). aufnahme_masse_ueberdachung nur noch der erste Absatz, die Befestigungsfrage ist jetzt der eigene Schritt aufnahme_befestigung mit optionen.befestigung (hauswand/freistehend).",
  "begruessung": "Ihren Richtpreis erfahren Sie hier ohne Anmeldung oder Kontaktdaten. RolloMax ist ein Wiener Familienbetrieb mit eigenen Monteuren und Schauraum.",
  "hinweiszeile": "Antworten kommen automatisch per KI. Preise sind Richtwerte. Das RolloMax-Team prüft jede Anfrage. Datenschutz",
  "start_knoepfe": [
    "Preis für meine Fenster",
    "Förderung",
    "Reparatur",
    "Markise"
  ],
  "rueckruf_knopf": "Rückruf anfordern",
  "rueckruf_frage": "Das RolloMax-Team meldet sich innerhalb von 1 bis 2 Werktagen bei Ihnen. Dafür brauchen wir nur Ihren Namen und Ihre Telefonnummer.",
  "rueckruf_danke": "Danke, {vorname}! Ihre Anfrage mit der Nummer {lead_code} ist eingegangen. Das RolloMax-Team ruft Sie innerhalb von 1 bis 2 Werktagen zurück.",
  "mail_knopf": "Preisrahmen per Mail",
  "mail_frage": "Das RolloMax-Team schickt Ihnen einen kostenlosen Preisrahmen und, wo möglich, den Förderbetrag per Mail. Dafür brauchen wir nur Ihren Namen und Ihre E-Mail-Adresse.",
  "mail_danke": "Danke, {vorname}! Ihre Anfragenummer lautet {lead_code}. Das RolloMax-Team schickt Ihnen innerhalb von 1 bis 2 Werktagen den Preisrahmen und gegebenenfalls Informationen zur Förderung.",
  "termin_knopf": "Termin im Schauraum",
  "aufnahme_start": "Hier erfahren Sie, was Ihr Vorhaben ungefähr kostet. Dafür reichen schon grobe Schätzungen.",
  "aufnahme_produkt": "Worum geht es bei Ihrem Vorhaben?",
  "aufnahme_masse": "Wie viele Fenster sind es und wie groß sind sie ungefähr (Breite × Höhe)? Eine Schätzung reicht völlig.",
  "aufnahme_masse_ueberdachung": "Wie breit und wie tief soll die Überdachung ungefähr sein? Eine Schätzung reicht völlig.",
  "aufnahme_befestigung": "Soll sie an der Hauswand befestigt werden oder frei stehen?",
  "messhilfe": "Messen Sie die Breite und Höhe der Fensteröffnung in Zentimetern. Ungefähr reicht völlig, zum Beispiel 120 cm breit und 140 cm hoch. Vor dem Auftrag werden die Maße genau geprüft.",
  "feld_masse_label": "Anzahl und Größe der Fenster",
  "feld_masse_ueberdachung_label": "Breite und Tiefe",
  "feld_masse_grund": "Für den ersten Richtwert reicht eine Schätzung.",
  "feld_masse_beispiel": "z. B. 3 Fenster, je 120 × 140 cm",
  "feld_masse_ueberdachung_beispiel": "z. B. 6 × 3,5 m",
  "feld_plz_label": "Postleitzahl des Montageorts",
  "feld_plz_grund": "So kann das Team den Preis genauer einschätzen.",
  "feld_plz_beispiel": "z. B. 1190",
  "feld_ueberspringen_masse": "Maße weiß ich nicht",
  "feld_ueberspringen_plz": "Ohne Postleitzahl weiter",
  "aufnahme_einbauart": "Gibt es einen Rollladenkasten und wo sitzt er? Das beeinflusst den Preis besonders stark.",
  "aufnahme_stockwerk": "In welchem Stockwerk liegen die Fenster? Das ist für die Montage wichtig.",
  "aufnahme_antrieb": "Lieber Gurt, Kurbel oder bequem per Motor bedienen?",
  "aufnahme_fassade": "Wie sieht Ihre Hausfassade aus? Das ist für die Montage wichtig.",
  "aufnahme_plz": "Welche Postleitzahl hat das Gebäude? Damit prüfen wir Montagegebiet und mögliche Förderung.",
  "aufnahme_eigentum": "Eigentum oder Miete? Das hilft bei der Förderfrage.",
  "aufnahme_zeitwunsch": "Wann möchten Sie den Sonnenschutz ungefähr haben?",
  "aufnahme_fotos": "Zwei Fotos helfen, Rückfragen zu sparen: eines vom Fenster innen und eines von der Fassade außen. Die Fotos sind freiwillig.",
  "aufnahme_danke": "Danke für Ihre Angaben! Möchten Sie lieber einen Rückruf oder einen kostenlosen Preisrahmen per Mail? Sie entscheiden.",
  "aufnahme_kontaktfrage": "Wie möchten Sie die genauere Preiseinschätzung für Ihr Vorhaben erhalten?",
  "kontaktfrage_mail_knopf": "Per Mail",
  "kontaktfrage_rueckruf_knopf": "Per Rückruf",
  "aufnahme_zusammenfassung": "Ihre Anfrage ist bei RolloMax angekommen. Diese Angaben liegen dem Team vor:\n\nProdukt: {produkt}\nAnzahl und Maße: {masse}\nFotos: {foto}\nPostleitzahl: {plz}\nGewünschter Kontakt: {kontaktweg}\n\nDas Team meldet sich persönlich bei Ihnen und hat alle Ihre Angaben bereits vorliegen.",
  "foto_danke": "Danke für das Foto! Das RolloMax-Team sieht es sich gemeinsam mit Ihrer Anfrage an.",
  "foto_fehler": "Das Foto konnte nicht hochgeladen werden. Bitte versuchen Sie es mit JPG oder PNG unter 8 MB.",
  "foto_aus": "Fotos können gerade nicht hochgeladen werden. Beschreiben Sie die Situation kurz im Chat oder rufen Sie uns an: +43 1 212 2446.",
  "foto_statt_masse_hinweis": "Ein Foto vom Fenster reicht auch. Das Team schätzt daraus die Maße.",
  "foto_statt_masse_knopf": "Foto vom Fenster hochladen",
  "foto_statt_masse_hinweis_ueberdachung": "Ein Terrassenfoto reicht auch. Das Team schätzt daraus die Maße.",
  "foto_statt_masse_knopf_ueberdachung": "Foto der Terrasse hochladen",
  "datenschutz_satz": "Für automatische Antworten verarbeitet Anthropic Ireland, Limited, Dublin, Irland, als Auftragsverarbeiter Gesprächstexte ohne Namen, Telefonnummern, E-Mail-Adressen und Postleitzahl, auch in den USA auf Grundlage von EU-Standardvertragsklauseln. Anthropic speichert sie höchstens 30 Tage und nutzt sie nicht zum Training. Fotos, Postleitzahl, Eigentum oder Miete und Kontaktdaten erhält Anthropic nie. Fotos, Projektangaben und Gespräche liegen beim Chat-Dienstleister und werden nach 90 Tagen gelöscht.",
  "teaser_handy": "Was kostet Sonnenschutz für Ihre Fenster?",
  "optionen": {
    "produkt": [
      {
        "wert": "ueberdachung",
        "text": "Überdachung"
      },
      {
        "wert": "markise",
        "text": "Markise"
      },
      {
        "wert": "rollladen",
        "text": "Rollläden"
      },
      {
        "wert": "raffstore",
        "text": "Raffstoren"
      },
      {
        "wert": "innen",
        "text": "Innenbeschattung"
      },
      {
        "wert": "anderes",
        "text": "Etwas anderes"
      }
    ],
    "einbauart": [
      {
        "wert": "vorbau",
        "text": "Kasten außen sichtbar"
      },
      {
        "wert": "unterputz",
        "text": "Kasten verdeckt im Mauerwerk"
      },
      {
        "wert": "neu",
        "text": "Noch kein Kasten"
      },
      {
        "wert": "unbekannt",
        "text": "Weiß ich nicht"
      }
    ],
    "stockwerk": [
      {
        "wert": "eg",
        "text": "Erdgeschoß"
      },
      {
        "wert": "og1",
        "text": "1. Stock"
      },
      {
        "wert": "og2_3",
        "text": "2. bis 3. Stock"
      },
      {
        "wert": "og4plus",
        "text": "4. Stock oder höher"
      }
    ],
    "antrieb": [
      {
        "wert": "gurt",
        "text": "Gurt"
      },
      {
        "wert": "kurbel",
        "text": "Kurbel"
      },
      {
        "wert": "motor",
        "text": "Motor mit Schalter"
      },
      {
        "wert": "smart",
        "text": "Funk oder Handy"
      },
      {
        "wert": "unbekannt",
        "text": "Weiß ich noch nicht"
      }
    ],
    "fassade": [
      {
        "wert": "putz",
        "text": "Verputzt"
      },
      {
        "wert": "wdvs",
        "text": "Wärmedämmung"
      },
      {
        "wert": "ziegel",
        "text": "Sichtziegel"
      },
      {
        "wert": "altbau",
        "text": "Altbau mit Stuck"
      },
      {
        "wert": "unbekannt",
        "text": "Weiß ich nicht"
      }
    ],
    "eigentum": [
      {
        "wert": "eigentum",
        "text": "Eigentum"
      },
      {
        "wert": "miete",
        "text": "Miete"
      },
      {
        "wert": "keine_angabe",
        "text": "Keine Angabe"
      }
    ],
    "zeitwunsch": [
      {
        "wert": "sofort",
        "text": "So bald wie möglich"
      },
      {
        "wert": "monate_1_3",
        "text": "In 1 bis 3 Monaten"
      },
      {
        "wert": "spaeter",
        "text": "Später"
      }
    ],
    "befestigung": [
      {
        "wert": "hauswand",
        "text": "An der Hauswand"
      },
      {
        "wert": "freistehend",
        "text": "Freistehend"
      }
    ]
  },
  "aufnahme_zwischenzahl": "Ein erster Richtwert für {produkt}: {richtwert}.\n\nDamit das RolloMax-Team den Preis für Ihr Vorhaben genauer einschätzen kann, fehlt noch die Postleitzahl. In welchem Postleitzahlgebiet soll die Montage stattfinden?",
  "richtwerte": {
    "rollladen": "ab ca. 400 EUR pro Fenster",
    "raffstore": "ab ca. 600 EUR pro Fenster",
    "markise": "1.500 bis 5.000 EUR je nach Größe",
    "insektenschutz": null,
    "anderes": null,
    "ueberdachung": null,
    "innen": null
  }
};
  /* TEXTE_V2_END */

/* FORMULAR_CHAT_BEGIN */
  /* Automatisch erzeugt aus data/rollomax/formular_chat.json durch
     tools/rollomax_widget_texte_sync.py. Nicht händisch bearbeiten,
     sonst weicht `check` ab. */
  const FORMULAR_CHAT = {
  "status": "ccc",
  "hinweis": "Eine Quelle für Fragebaum, Platzhalter-Texte und Zählregel (Task 1, Plan docs/superpowers/plans/2026-11-24-rollomax-fast-answer.md, Vorlage docs/superpowers/plans/2026-10-29-rollomax-formular-chat.md). Alle Werte unter \"texte\" und jedes Options-\"text\" sind Platzhalter: CCC formuliert den Besucher-Wortlaut erst vor dem Livegang (Gesetz Externe Kommunikation). Ausnahme ist \"texte.sofort_angekommen\": Raphaels wörtlich festgelegter Sofort-Satz (24.11.2026), siehe \"texte_quelle\". Ruling R4 (SDD-Ledger 29.10.2026): formularfeld für den Schritt anzahl bleibt der ASCII-Payload-Schlüssel der Website (siehe tools/rollomax_formular_chat.py, Website QuickInquiryCard.tsx:27, :140), nicht die Tabellen-Schreibweise mit Umlaut. Kaufberater-Zweige (kaufberater_fenster, kaufberater_outdoor) und kaufberater_linien stehen schon hier (D2 ENTSCHIEDEN), liegen aber hinter dem Prototyp-Schnitt und werden erst in Welle 2 gelesen.",
  "seiten": {
    "glasdach": "ueberdachung",
    "carport-modena": "ueberdachung",
    "lamellendach": "pergola_lamellendach",
    "faltpergola-milano": "pergola_lamellendach",
    "faltpergola-portofino": "pergola_lamellendach",
    "faltpergola-palermo": "pergola_lamellendach",
    "faltpergola-verona": "pergola_lamellendach",
    "pergolamarkisen": "pergola_lamellendach",
    "pergolamarkise-perea-p20": "pergola_lamellendach",
    "pergolamarkise-perea-p40": "pergola_lamellendach",
    "pergolamarkise-perea-p60": "pergola_lamellendach"
  },
  "schaetzung": [
    "carport-modena"
  ],
  "zweige": {
    "ueberdachung": [
      "anzahl",
      "tiefe",
      "farbe",
      "montage",
      "untergrund",
      "extras",
      "fotos",
      "aufmass_wunsch",
      "zeitfenster",
      "adresse",
      "zugang",
      "erreichbarkeit"
    ],
    "pergola_lamellendach": [
      "anzahl",
      "tiefe",
      "bedienung",
      "strom",
      "farbe",
      "montage",
      "extras",
      "fotos",
      "aufmass_wunsch",
      "zeitfenster",
      "adresse",
      "zugang",
      "erreichbarkeit"
    ],
    "kaufberater_fenster": [
      "aufmass_wunsch",
      "zeitfenster",
      "fotos"
    ],
    "kaufberater_outdoor": [
      "aufmass_wunsch",
      "zeitfenster",
      "fotos"
    ]
  },
  "kaufberater_linien": {
    "odl": "kaufberater_outdoor",
    "wsys": "kaufberater_fenster",
    "wsysPlus": "kaufberater_fenster"
  },
  "sofort_prioritaet": [
    "aufmass_wunsch",
    "zeitfenster",
    "tiefe",
    "anzahl",
    "bedienung",
    "fotos"
  ],
  "schritte": {
    "anzahl": {
      "typ": "zahl",
      "feld": "anzahl",
      "intake_spalte": "anzahl",
      "formularfeld": "stueckzahl",
      "nur_wenn": null,
      "optionen": null,
      "max_len": null
    },
    "tiefe": {
      "typ": "zahl_cm",
      "feld": "tiefe_cm",
      "intake_spalte": "masse_text",
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": null,
      "max_len": null
    },
    "bedienung": {
      "typ": "auswahl",
      "feld": "bedienung",
      "intake_spalte": "bedienung",
      "formularfeld": "antrieb",
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "motor",
          "text": "Mit Motor"
        },
        {
          "wert": "manuell",
          "text": "Von Hand"
        },
        {
          "wert": "unbekannt",
          "text": "Weiß ich noch nicht"
        }
      ],
      "max_len": null
    },
    "strom": {
      "typ": "auswahl",
      "feld": "strom",
      "intake_spalte": "strom",
      "formularfeld": null,
      "nur_wenn": {
        "feld": "bedienung",
        "wert": "motor"
      },
      "optionen": [
        {
          "wert": "ja",
          "text": "Ja"
        },
        {
          "wert": "nein",
          "text": "Nein"
        },
        {
          "wert": "unbekannt",
          "text": "Weiß ich nicht"
        }
      ],
      "max_len": null
    },
    "farbe": {
      "typ": "auswahl",
      "feld": "farbe",
      "intake_spalte": "farbe",
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "anthrazit",
          "text": "Anthrazit"
        },
        {
          "wert": "weiß",
          "text": "Weiß"
        },
        {
          "wert": "ral",
          "text": "Andere Wunschfarbe (RAL)"
        },
        {
          "wert": "unbekannt",
          "text": "Noch nicht entschieden"
        }
      ],
      "max_len": null
    },
    "montage": {
      "typ": "auswahl",
      "feld": "montage",
      "intake_spalte": "einbauart",
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "wand",
          "text": "An der Hauswand"
        },
        {
          "wert": "freistehend",
          "text": "Freistehend"
        },
        {
          "wert": "unbekannt",
          "text": "Weiß ich noch nicht"
        }
      ],
      "max_len": null
    },
    "untergrund": {
      "typ": "auswahl",
      "feld": "untergrund",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "fliesen",
          "text": "Fliesen oder Platten"
        },
        {
          "wert": "beton",
          "text": "Beton"
        },
        {
          "wert": "wiese",
          "text": "Wiese oder Erde"
        },
        {
          "wert": "unbekannt",
          "text": "Weiß ich nicht"
        }
      ],
      "max_len": null
    },
    "extras": {
      "typ": "mehrfach",
      "feld": "extras",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "seitenwand",
          "text": "Seitenwand"
        },
        {
          "wert": "beschattung",
          "text": "Beschattung",
          "nur_zweige": [
            "ueberdachung"
          ]
        },
        {
          "wert": "led",
          "text": "LED-Beleuchtung"
        },
        {
          "wert": "heizstrahler",
          "text": "Heizstrahler"
        },
        {
          "wert": "nichts",
          "text": "Keine Extras"
        }
      ],
      "max_len": null
    },
    "fotos": {
      "typ": "foto",
      "feld": "foto_tokens",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": null,
      "max_len": null
    },
    "aufmass_wunsch": {
      "typ": "auswahl",
      "feld": "aufmass_wunsch",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "eigene_masse",
          "text": "Ich messe selbst"
        },
        {
          "wert": "vor_ort",
          "text": "Termin bei mir vor Ort"
        },
        {
          "wert": "schauraum",
          "text": "Termin im Schauraum",
          "nur_zweige": [
            "kaufberater_fenster",
            "kaufberater_outdoor"
          ]
        },
        {
          "wert": "unbekannt",
          "text": "Noch nicht entschieden"
        }
      ],
      "max_len": null
    },
    "zeitfenster": {
      "typ": "mehrfach",
      "feld": "zeitfenster",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": {
        "feld": "aufmass_wunsch",
        "wert": [
          "vor_ort",
          "schauraum"
        ]
      },
      "optionen": [
        {
          "wert": "mo",
          "text": "Montag"
        },
        {
          "wert": "di",
          "text": "Dienstag"
        },
        {
          "wert": "mi",
          "text": "Mittwoch"
        },
        {
          "wert": "do",
          "text": "Donnerstag"
        },
        {
          "wert": "fr",
          "text": "Freitag"
        },
        {
          "wert": "sa",
          "text": "Samstag"
        },
        {
          "wert": "vormittags",
          "text": "Vormittags"
        },
        {
          "wert": "nachmittags",
          "text": "Nachmittags"
        },
        {
          "wert": "egal",
          "text": "Ich bin flexibel"
        }
      ],
      "max_len": null
    },
    "adresse": {
      "typ": "freitext",
      "feld": "adresse_montage",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": {
        "feld": "aufmass_wunsch",
        "wert": "vor_ort"
      },
      "optionen": null,
      "max_len": 120
    },
    "zugang": {
      "typ": "auswahl",
      "feld": "zugang",
      "intake_spalte": "stockwerk",
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": [
        {
          "wert": "eg",
          "text": "Erdgeschoss"
        },
        {
          "wert": "og1_3",
          "text": "1. bis 3. Stock"
        },
        {
          "wert": "og4",
          "text": "Ab 4. Stock"
        },
        {
          "wert": "dg",
          "text": "Dachgeschoss"
        },
        {
          "wert": "unbekannt",
          "text": "Weiß ich nicht"
        }
      ],
      "max_len": null
    },
    "erreichbarkeit": {
      "typ": "freitext",
      "feld": "erreichbarkeit",
      "intake_spalte": null,
      "formularfeld": null,
      "nur_wenn": null,
      "optionen": null,
      "max_len": 80
    }
  },
  "texte": {
    "sofort_angekommen": "Ihre Anfrage ist bei uns angekommen, für eine schnellere Einschätzung gleich hier weiter.",
    "formular_angekommen": "Danke, Ihre Anfrage ist bei uns angekommen.",
    "formular_zusammenfassung": "Sie haben {produkt} mit {breite_cm} cm Breite und {hoehe_cm} cm Höhe angefragt. Stückzahl: {stueckzahl}.",
    "formular_angebot_schneller": "Mit ein paar kurzen Antworten können wir Ihre Anfrage schneller einschätzen. Möchten Sie gleich weitermachen?",
    "formular_ja": "Ja, gerne",
    "formular_nein": "Nein, danke",
    "formular_nein_danke": "Alles klar, vielen Dank für Ihre Anfrage!",
    "frage_anzahl": "Wie viele Stück benötigen Sie?",
    "frage_tiefe": "Wie weit soll die Überdachung von der Hauswand nach vorne reichen? Bitte in Zentimetern angeben.",
    "frage_bedienung": "Möchten Sie die Bedienung per Motor oder von Hand?",
    "frage_strom": "Gibt es an der vorgesehenen Stelle bereits einen Stromanschluss?",
    "frage_farbe": "Welche Farbe hätten Sie gerne?",
    "frage_montage": "Soll die Konstruktion an der Hauswand befestigt werden oder frei stehen?",
    "frage_untergrund": "Wie sieht der Boden an der vorgesehenen Stelle aus?",
    "frage_extras": "Was hätten Sie gerne zusätzlich dabei? Sie können mehrere Optionen auswählen.",
    "frage_fotos": "Haben Sie Fotos von der Stelle, an der die Montage geplant ist? Diese können Sie gerne hier hochladen. Das ist freiwillig.",
    "frage_aufmass_wunsch": "Möchten Sie selbst messen oder lieber einen Termin bei Ihnen vor Ort oder in unserem Schauraum vereinbaren?",
    "frage_zeitfenster": "Welche Tage oder Tageszeiten passen Ihnen für einen Termin? Sie können mehrere auswählen.",
    "frage_adresse": "An welcher Adresse soll der Termin vor Ort stattfinden?",
    "frage_zugang": "In welchem Stockwerk befindet sich die Stelle, an der montiert werden soll?",
    "frage_erreichbarkeit": "Wann sind Sie telefonisch am besten erreichbar?",
    "weiss_nicht": "Weiß ich nicht",
    "weiter": "Weiter",
    "masse_rueckfrage": "Kann es sein, dass sich bei diesem Maß ein Tippfehler eingeschlichen hat? Bitte prüfen Sie die Angabe in Zentimetern.",
    "formular_danke_ende": "Vielen Dank für Ihre Angaben! Damit helfen Sie uns, Ihre Anfrage besser einzuschätzen.",
    "formular_zu_spaet": "Dieser Chat ist bereits abgeschlossen. Weitere Angaben können Sie gerne direkt mit unserem Büro besprechen.",
    "formular_antwort_ersatz": "Das hat leider nicht geklappt. Bitte geben Sie Ihre Antwort noch einmal ein."
  },
  "texte_quelle": {
    "sofort_angekommen": "raphael_24.11.2026"
  },
  "buero": {
    "betreff_praefix": "Chat-Anfrage",
    "block_titel": "Chat-Angaben",
    "kennung_label": "Anfrage-Nummer",
    "labels": {
      "anzahl": "Anzahl",
      "tiefe": "Tiefe (cm)",
      "bedienung": "Bedienung",
      "strom": "Strom",
      "farbe": "Farbe",
      "montage": "Montage",
      "untergrund": "Untergrund",
      "extras": "Extras",
      "fotos": "Fotos",
      "aufmass_wunsch": "Aufmaß-Wunsch",
      "zeitfenster": "Zeitfenster",
      "adresse": "Adresse",
      "zugang": "Zugang",
      "erreichbarkeit": "Erreichbarkeit"
    },
    "merkmal_terminwunsch": "Terminwunsch: Ja | {zeitfenster}",
    "zeitfenster_labels": {
      "mo": "Mo",
      "di": "Di",
      "mi": "Mi",
      "do": "Do",
      "fr": "Fr",
      "sa": "Sa",
      "vormittags": "Vormittags",
      "nachmittags": "Nachmittags",
      "egal": "Flexibel"
    }
  }
};
  /* FORMULAR_CHAT_END */

  /* ── Formular-Chat (Fast-Answer Welle 2, Task 9): reine Funktionen ──────
     Plan docs/superpowers/plans/2026-11-24-rollomax-fast-answer.md Task 9. Nur
     formularStart und die Sofort-Fragen (Prototyp-Schnitt); kaufberaterStart liegt
     hinter dem Schnitt und wird hier nicht gebaut. ──────────────────────────── */

  // Submission-ID der Website (Global Constraints Plan 2026-11-24 Zeile 42,
  // Website `makeId("rm")`, `src/lib/submitLead.ts:76-82`). Namens- und wertgleich
  // mit tools/rollomax_formular_chat.py FORMULAR_ID_RE.
  var FORMULAR_ID_RE = /^rm-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  // Formular-Chat endet spätestens 10 Minuten nach dem Öffnen (formularAktiv), gleich
  // dem Deckel des Formular-Chat-Halts (Plan 2026-11-24, Global Constraints; die Vorlage
  // 2026-10-29 nannte 15 Minuten).
  var FORMULAR_DECKEL_MS = 10 * 60 * 1000;

  function formularKontextGueltig(ctx) {
    if (!ctx || typeof ctx !== 'object') return false;
    if (typeof ctx.submission_id !== 'string' || !FORMULAR_ID_RE.test(ctx.submission_id)) return false;
    if (typeof ctx.produkt_slug !== 'string' || !ctx.produkt_slug) return false;
    if (typeof ctx.produkt !== 'string' || !ctx.produkt) return false;
    if (typeof ctx.breite_cm !== 'number' || !isFinite(ctx.breite_cm) || ctx.breite_cm <= 0) return false;
    if (typeof ctx.hoehe_cm !== 'number' || !isFinite(ctx.hoehe_cm) || ctx.hoehe_cm <= 0) return false;
    return true;
  }

  // Website-Slug (Hero-Formular, `seiten`) -> Zweig. Kaufberater-Linien (`kaufberater_linien`)
  // bleiben hinter dem Prototyp-Schnitt (kaufberaterStart baut Task 9 nicht).
  function zweigFuerFormular(produktSlug) {
    return (FORMULAR_CHAT.seiten && FORMULAR_CHAT.seiten[produktSlug]) || null;
  }

  // "3,5 m" -> 350, "350" -> 350; plausibel 20 bis 1500 cm, sonst einmal masse_rueckfrage.
  // JS-Spiegel von tools/rollomax_formular_chat.py (Vorlage-Verhalten, Task 1 Docstring).
  function parseCm(text) {
    var raw = String(text || '').trim().toLowerCase();
    var istMeter = /m\s*$/.test(raw);
    var normalisiert = raw.replace(/[^0-9.,]/g, '').replace(',', '.');
    var num = parseFloat(normalisiert);
    if (!isFinite(num)) return { cm: null, plausibel: false };
    var cm = Math.round(istMeter ? num * 100 : num);
    return { cm: cm, plausibel: cm >= 20 && cm <= 1500 };
  }

  function masseText(ctx, antworten) {
    var teile = [];
    if (ctx && ctx.breite_cm) teile.push('Breite ' + ctx.breite_cm + ' cm');
    if (ctx && ctx.hoehe_cm) teile.push('Höhe ' + ctx.hoehe_cm + ' cm');
    var tiefe = antworten && antworten.tiefe_cm;
    if (tiefe) teile.push('Tiefe ' + tiefe + ' cm');
    return teile.join(', ');
  }

  // Ruling R4 (Task 1, tools/rollomax_formular_chat.py): "anzahl" prüft gegen den
  // ASCII-Payload-Schlüssel "stueckzahl", "bedienung" gegen "antrieb" der Website.
  function formularFelderAusCtx(ctx) {
    return { stueckzahl: ctx && ctx.stueckzahl, antrieb: ctx && ctx.antrieb };
  }

  function nurWennErfuellt(nurWenn, antworten) {
    if (!nurWenn || !antworten) return true;
    var erlaubt = nurWenn.wert;
    var erlaubtListe = Array.isArray(erlaubt) ? erlaubt : [erlaubt];
    return erlaubtListe.indexOf(antworten[nurWenn.feld]) !== -1;
  }

  // Options-Liste eines Schritts, gefiltert nach nur_zweige (z. B. "schauraum" nur in
  // den Kaufberater-Zweigen, Task 1 Plan Zeile 175) - eine Formular-Frage zeigt nie
  // eine Option, die nur für einen anderen Zweig gilt.
  function optionenFuerFormular(schrittId, zweig) {
    var meta = (FORMULAR_CHAT.schritte && FORMULAR_CHAT.schritte[schrittId]) || {};
    var optionen = meta.optionen || [];
    return optionen.filter(function(opt) {
      return !opt.nur_zweige || opt.nur_zweige.indexOf(zweig) !== -1;
    });
  }

  // JS-Spiegel von tools/rollomax_formular_chat.py sofort_fragen (Task 1): höchstens
  // aufmass_wunsch, zeitfenster, dann genau eine offene Sachfrage aus sofort_prioritaet.
  // `antworten` wirkt nur auf die nur_wenn-Bedingung von zeitfenster (zählt zeitfenster
  // nach der jeweils aktuellen aufmass_wunsch-Antwort neu, Review Focus).
  function sofortFragen(zweig, ctx, antworten) {
    var formularFelder = formularFelderAusCtx(ctx || {});
    var zweigSchritte = (FORMULAR_CHAT.zweige && FORMULAR_CHAT.zweige[zweig]) || [];
    var schritte = FORMULAR_CHAT.schritte || {};
    var prioritaet = FORMULAR_CHAT.sofort_prioritaet || [];

    function offen(schrittId) {
      var formularfeld = (schritte[schrittId] || {}).formularfeld;
      return !(formularfeld && formularFelder[formularfeld]);
    }

    var fragen = [];
    if (zweigSchritte.indexOf('aufmass_wunsch') !== -1 && offen('aufmass_wunsch')) {
      fragen.push('aufmass_wunsch');
    }
    if (zweigSchritte.indexOf('zeitfenster') !== -1 && offen('zeitfenster')) {
      var nurWenn = (schritte.zeitfenster || {}).nur_wenn;
      if (nurWennErfuellt(nurWenn, antworten)) fragen.push('zeitfenster');
    }
    for (var i = 0; i < prioritaet.length; i++) {
      var sid = prioritaet[i];
      if (sid === 'aufmass_wunsch' || sid === 'zeitfenster') continue;
      if (zweigSchritte.indexOf(sid) !== -1 && offen(sid)) {
        fragen.push(sid);
        break; // genau eine offene Sachfrage, nie mehrere
      }
    }
    return fragen.slice(0, 3);
  }

  // "Rest des Fragebaums" nach den Sofort-Fragen (Knopf "weitere Angaben"): alle
  // Zweig-Schritte, die noch nicht beantwortet sind, deren Formularfeld nicht schon
  // aus dem Hero-Formular kommt und deren nur_wenn-Bedingung erfüllt ist.
  function buildFormularSchritte(zweig, ctx, antworten) {
    var formularFelder = formularFelderAusCtx(ctx || {});
    var zweigSchritte = (FORMULAR_CHAT.zweige && FORMULAR_CHAT.zweige[zweig]) || [];
    var schritte = FORMULAR_CHAT.schritte || {};
    var beantwortet = antworten || {};
    var rest = [];
    for (var i = 0; i < zweigSchritte.length; i++) {
      var schrittId = zweigSchritte[i];
      if (Object.prototype.hasOwnProperty.call(beantwortet, schrittId)) continue;
      var meta = schritte[schrittId] || {};
      if (meta.formularfeld && formularFelder[meta.formularfeld]) continue;
      if (!nurWennErfuellt(meta.nur_wenn, beantwortet)) continue;
      rest.push(schrittId);
    }
    return rest;
  }

  // Nicht beendet und höchstens 10 Minuten seit Start (Deckel).
  function formularAktiv(state, nowMs) {
    if (!state || state.beendet) return false;
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    return (now - state.startMs) <= FORMULAR_DECKEL_MS;
  }

  // 'oeffnen' nur, wenn /webhook/intake den Formular-Chat als aktiv meldet.
  function formularStartEntscheidung(antwort) {
    return (antwort && antwort.formular === 'aktiv') ? 'oeffnen' : 'nichts';
  }

  // null im Formular-Modus (keine Begrüßung, Task 9 Interfaces); sonst wie heute.
  function begruessungFuer(modus, pathname) {
    if (modus === 'formular') return null;
    return isUdPage(pathname) ? UD_WELCOME_MSG : WELCOME_MSG;
  }

    /* ── Welcome message (Wortlaut aus TEXTE_V2, Task 1) ────────────────── */
  const WELCOME_MSG = TEXTE_V2.begruessung;

  /* ── Überdachungs-Begrüßung B1 (freigegeben, Wortlaut nicht ändern) ──── */
  const UD_WELCOME_MSG = 'Was kostet Ihre neue Überdachung? Finden Sie Ihren ungefähren Preis in nur 30 Sekunden heraus. Drei kurze Fragen, und Sie wissen mehr.';

  /* ── Channel aus der Skript-URL (Staging liefert /staging/widget.js) ─── */
  function channelFromScriptUrl(url) {
    return String(url || '').indexOf('/staging/') !== -1 ? 'staging' : null;
  }
  var _widgetChannel = channelFromScriptUrl(_currentScript && _currentScript.src);

  /* ── Abfrage-Variante je Sitzung, je ein Drittel ─────────────────────── */
  /* RV1 16.11.2026: Variante 'voll' (10 Fragen vor dem Kontakt) entfällt, höchstens 4 Fragen
     bis zum Kontakt (output/rollomax-cro-2026-11-16/BERICHT.md, Entwurf 4.1). 'keine' (Gespräch
     ohne Abfrage) und 'kurz' je zur Hälfte; ein altes 'voll' in sessionStorage wird neu gezogen. */
  var INTAKE_VARIANTS = ['keine', 'kurz'];
  function pickVariant(randomFn) {
    var rnd = typeof randomFn === 'function' ? randomFn() : Math.random();
    var idx = Math.floor(rnd * INTAKE_VARIANTS.length);
    if (idx < 0) idx = 0;
    if (idx > INTAKE_VARIANTS.length - 1) idx = INTAKE_VARIANTS.length - 1;
    return INTAKE_VARIANTS[idx];
  }

  /* ── Foto vor dem Upload verkleinern (Max-Kante 1600px, JPEG 0.82) ──── */
  var FOTO_MAX_EDGE = 1600;
  var FOTO_JPEG_QUALITY = 0.82;
  function resizeImageForUpload(file, callback) {
    var reader = new FileReader();
    reader.onload = function(e) {
      var img = new Image();
      img.onload = function() {
        var scale = Math.min(1, FOTO_MAX_EDGE / Math.max(img.width, img.height));
        var targetW = Math.max(1, Math.round(img.width * scale));
        var targetH = Math.max(1, Math.round(img.height * scale));
        var canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, targetW, targetH);
        callback(canvas.toDataURL('image/jpeg', FOTO_JPEG_QUALITY), 'image/jpeg');
      };
      img.onerror = function() { callback(e.target.result, file.type); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* ── Reihenfolge der Aufnahme-Fragen je Variante (Bass-Antwort Block 4) ─
     skipProdukt (F3a): Produkt ist aus dem Startknopf schon klar, Frage entfällt.
     knownProduktWert (Raphael 21.12.2026, Text-Go ccc-1221-feldtexte-antwort.md): nur
     bekannt, wenn skipProdukt true ist (Startknopf/Seitenkontext/startAufnahme). Bei
     Flächenprodukten hängt sie den eigenen Befestigungs-Schritt direkt nach "masse" an;
     ist das Produkt erst aus der Produkt-Frage bekannt, übernimmt answerIntakeStep()
     dieselbe Ergänzung nachträglich (siehe dort). */
  function buildIntakeSteps(variant, skipProdukt, knownProduktWert) {
    // RV1 16.11.2026 (Entwurf 4.1 A): 1 Worum geht es, 2 Wie groß, 3 Wo; die Kontaktfrage
    // (aufnahme_danke mit Mail, Rückruf, Schauraum-Termin) ist Frage 4. Einbauart, Stockwerk,
    // Fassade, Antrieb, Fotos, Eigentum und Zeitwunsch fragt das Team beim Preisrahmen nach.
    var steps = ['produkt', 'masse', 'plz'];
    if (skipProdukt) {
      steps = steps.filter(function(s) { return s !== 'produkt'; });
      // Gleiche Bedingung wie istFlaechenProdukt(), hier bewusst inline: der Test
      // tests/test_rollomax_widget_v2.py zieht buildIntakeSteps isoliert per Node aus der
      // Widget-Datei (reine Funktion ohne externe Abhängigkeit), ein Aufruf von
      // istFlaechenProdukt() würde dort mit ReferenceError scheitern.
      if (knownProduktWert === 'ueberdachung' || knownProduktWert === 'markise') {
        steps.splice(steps.indexOf('masse') + 1, 0, 'befestigung');
      }
    }
    return steps;
  }

  /* RV1: Produkte mit Fläche statt Fensteranzahl (Frage 2 fragt Breite × Tiefe). */
  function istFlaechenProdukt(wert) {
    return wert === 'ueberdachung' || wert === 'markise';
  }

  /* ── Startknopf -> Produkt (F3a): matcht den Knopftext gegen optionen.produkt,
     damit die Produkt-Frage entfaellt, wenn der Knopf das Produkt schon nennt
     (z. B. "Markise"). Ohne Treffer bleibt die Frage Teil der Aufnahme. ─── */
  function produktFromStartKnopf(text) {
    var options = (TEXTE_V2.optionen && TEXTE_V2.optionen.produkt) || [];
    for (var i = 0; i < options.length; i++) {
      if (options[i].text === text) return options[i];
    }
    return null;
  }

  /* ── Überdachungsseiten-Pfade (identisch zu isUdPage in tools/rollomax_ud/ud_core.js, dort nicht ändern) ─ */
  const UD_PATH_PREFIXES = [
    '/produkte/ueberdachungen',
    '/produkt/lamellendach',
    '/produkt/glasdach',
    '/produkt/faltdach',
    '/produkt/faltpergola',
    '/produkt/pergolamarkisen',
    '/produkt/pergolamarkise-perea',
    '/lamellendach-pergola-wien',
    '/ratgeber/pergola-lamellendach-oder-pergolamarkise',
  ];

  function isUdPage(pathname) {
    var path = String(pathname || '');
    if (!path) return false;
    for (var i = 0; i < UD_PATH_PREFIXES.length; i++) {
      if (path.indexOf(UD_PATH_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  /* ── Seitenkontext (Raphael 21.12.2026): Produkt aus dem Seitenpfad ableiten,
     damit die Aufnahme den Schritt "Worum geht es?" überspringt, wenn die Seite
     das Produkt schon eindeutig zeigt. Tabelle aus App.tsx-Routen und
     public/sitemap.xml (wt-rollomax-chat-einstieg-1219, Stand 21.12.2026); volle
     Begründung je Seite in
     output/rollomax-chat-hochleistung-2026-12-19/seitenkontext-1221/zuordnung.md.
     Seiten mit uneindeutigem Produkt (Sichtschutz, Textilrollos, Fenster, Türen,
     Rolltore, Carport, aussenbeschattung-Kategorie u.a.) bleiben bewusst ohne
     Eintrag, dort fragt die Aufnahme wie bisher. Überdachung/Pergola läuft NICHT
     über diese Tabelle, sondern über das schon vorhandene isUdPage() oben (eine
     Quelle statt zwei Listen). ── */
  var SEITENKONTEXT_PRODUKT_PFADE = {
    // Innenbeschattung (Rollo, Plissee, Duette, Jalousie, Holz- und Vertikaljalousie)
    '/produkte/innenbeschattung': 'innen',
    '/produkt/rollo': 'innen',
    '/produkt/plissee': 'innen',
    '/produkt/duette': 'innen',
    '/produkt/jalousie': 'innen',
    '/produkt/holzjalousie': 'innen',
    '/produkt/vertikaljalousie': 'innen',
    // Rollläden
    '/produkt/rolllaeden': 'rollladen',
    '/produkt/solar-rolllaeden': 'rollladen',
    '/rolllaeden-wien': 'rollladen',
    // Raffstoren / Außenjalousien
    '/produkt/aussenjalousien': 'raffstore',
    '/aussenjalousien-raffstore-wien': 'raffstore',
    // Markisen (inkl. Wintergarten-/Aufglas-/Unterglasmarkisen, Produktname nennt
    // "Markise" schon selbst)
    '/produkte/markisen': 'markise',
    '/produkte/markisen/kollektion': 'markise',
    '/produkte/markisen/wintergarten': 'markise',
    '/produkt/gelenkarmmarkisen': 'markise',
    '/produkt/gelenkarm-markise-g60': 'markise',
    '/produkt/huelsen-markise-h60': 'markise',
    '/produkt/kassetten-markise-terrea-k580': 'markise',
    '/produkt/kassetten-markise-terrea-k50': 'markise',
    '/produkt/kassetten-markise-terrea-k60': 'markise',
    '/produkt/kassetten-markise-terrea-k70': 'markise',
    '/produkt/kassettenmarkisen': 'markise',
    '/produkt/markise-palladio': 'markise',
    '/produkt/wintergartenmarkisen': 'markise',
    '/produkt/aufglasmarkise-w20': 'markise',
    '/produkt/aufglasmarkise-warema-climara-w19': 'markise',
    '/produkt/unterglasmarkise-warema-climara-w10': 'markise',
    '/produkt/unterglasmarkise-warema-climara-w9': 'markise',
    '/markisen-wien': 'markise',
    '/ratgeber/markise-kaufen-wien': 'markise'
  };

  /* Kategorie-Slugs der dynamischen Route /produkte/:category (categoryConfig.ts) -
     nur die eindeutigen; aussenbeschattung (Rollladen oder Raffstore?), insektenschutz
     (kein Options-Wert in optionen.produkt) und rund-ums-haus (Fenster/Türen/Rolltore/
     Carport gemischt) bleiben ohne Produkt. */
  var SEITENKONTEXT_KATEGORIE_PRODUKT = {
    'innenbeschattung': 'innen',
    'markisen': 'markise',
    'ueberdachungen': 'ueberdachung'
  };

  function produktAusPfad(pathname) {
    var path = String(pathname || '').replace(/\/+$/, '') || '/';
    if (isUdPage(path)) return 'ueberdachung';
    if (SEITENKONTEXT_PRODUKT_PFADE[path]) return SEITENKONTEXT_PRODUKT_PFADE[path];
    var kategorieMatch = path.match(/^\/produkte\/([a-z-]+)$/);
    if (kategorieMatch && SEITENKONTEXT_KATEGORIE_PRODUKT[kategorieMatch[1]]) {
      return SEITENKONTEXT_KATEGORIE_PRODUKT[kategorieMatch[1]];
    }
    return null;
  }

  /* ── Anzeigen-Suchbegriff (utm_term/rm_kw, Raphael 21.12.2026): zweiter, schwächerer
     Produkt-Hinweis, nur wenn die Seite selbst keins liefert (Startseite, Kategorie-
     Mix, Produktübersicht). Einfache Schlüsselwort-Tabelle, keine Anzeige im Chat. ── */
  var SUCHBEGRIFF_PRODUKT_MUSTER = [
    { muster: /rollladen|rolladen|rollo\b/i, wert: 'rollladen' },
    { muster: /raffstore|außenjalousie|aussenjalousie/i, wert: 'raffstore' },
    { muster: /markise/i, wert: 'markise' },
    { muster: /pergola|lamellendach|terrassendach|carport|überdachung|ueberdachung/i, wert: 'ueberdachung' },
    { muster: /plissee|duette|innenjalousie|lamellenvorhang/i, wert: 'innen' }
  ];

  function produktAusSuchbegriff(begriff) {
    var text = String(begriff || '');
    if (!text) return null;
    for (var i = 0; i < SUCHBEGRIFF_PRODUKT_MUSTER.length; i++) {
      if (SUCHBEGRIFF_PRODUKT_MUSTER[i].muster.test(text)) return SUCHBEGRIFF_PRODUKT_MUSTER[i].wert;
    }
    return null;
  }

  /* Seite gewinnt immer vor dem Suchbegriff (schwächeres Signal, Anzeigen-Keyword
     kann mehrdeutig sein, z. B. "Sonnenschutz"). */
  function ermittleSeitenkontextProdukt(pathname, suchbegriff) {
    return produktAusPfad(pathname) || produktAusSuchbegriff(suchbegriff);
  }

  /* utm_term/rm_kw einmal je Sitzung sichern: sessionStorage statt Re-Parse bei jedem
     Aufruf, geclippt auf 80 Zeichen (gleiche Grenze wie chat_intake-Felder,
     tools/rollomax_chat_intake_workflow.py MAX_FIELD_LEN). Idempotent: ein zweiter
     Aufruf in derselben Sitzung überschreibt nichts mehr. */
  var SUCHBEGRIFF_SESSION_KEY = 'rollomax_suchbegriff';
  function erfasseSuchbegriffAusUrl() {
    if (sessionStorage.getItem(SUCHBEGRIFF_SESSION_KEY) !== null) return;
    var params = new URLSearchParams(window.location.search || '');
    var begriff = params.get('utm_term') || params.get('rm_kw') || '';
    sessionStorage.setItem(SUCHBEGRIFF_SESSION_KEY, String(begriff).slice(0, 80));
  }
  function getSuchbegriff() {
    return sessionStorage.getItem(SUCHBEGRIFF_SESSION_KEY) || '';
  }

  /* Options-Objekt {wert, text} aus TEXTE_V2.optionen.produkt zu einem bekannten
     Produkt-Wert (Gegenstück zu produktFromStartKnopf, das den Knopftext matcht). */
  function produktOptionByWert(wert) {
    var options = (TEXTE_V2.optionen && TEXTE_V2.optionen.produkt) || [];
    for (var i = 0; i < options.length; i++) {
      if (options[i].wert === wert) return options[i];
    }
    return null;
  }

  const ERROR_MSG = 'Verbindungsfehler. Bitte versuchen Sie es später erneut oder kontaktieren Sie uns unter +43 (0) 1 21 22 446.';

  /* ── Custom Element ────────────────────────────────────────────────── */
  class RollomaxChat extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this.isOpen = false;
      this.messages = [];
      this.isLoading = false;
      this.sessionId = null;
      this.variant = null;
      this._intake = null;
      this.token = null;
      this.mode = 'bubble';
      this.apiUrl = 'https://chat.rollomax.at';
      this._settingsOpen = false;
      this._abortController = null;
      this._soundEnabled = localStorage.getItem('rollomax_sound') === 'true';
      this._audio = null;
      this._feedbackShown = false;
      this._proactiveShown = false;
      this._inChatProactiveShown = false;
      this._lastActivityTime = Date.now();
      this._abVariant = null;
      // Formular-Chat (Fast-Answer Task 9): {submissionId, ctx, zweig, antworten,
      // startMs, beendet, phase} solange apiFormularStart() geöffnet hat, sonst null.
      this._formular = null;
      this._formularStartPromise = null;
      this._formularStartSubmissionId = null;
    }

    /* ── Formular-Chat: öffentliche Schnittstelle (window.RolloMaxChat.formularStart) ── */
    apiFormularStart(ctx) {
      var self = this;
      if (!formularKontextGueltig(ctx)) return Promise.resolve('kontext_ungueltig');
      if (sessionStorage.getItem('rollomax_formular_gestartet') === ctx.submission_id) {
        return Promise.resolve('schon_gestartet');
      }
      // Ein laufender Start je submission_id wird wiederverwendet statt doppelt zu öffnen.
      if (this._formularStartPromise && this._formularStartSubmissionId === ctx.submission_id) {
        return this._formularStartPromise;
      }
      this._formularStartSubmissionId = ctx.submission_id;
      this._formularStartPromise = this._apiFormularStartIntern(ctx).then(function(ergebnis) {
        self._formularStartPromise = null;
        return ergebnis;
      }, function() {
        self._formularStartPromise = null;
        return 'nichts';
      });
      return this._formularStartPromise;
    }

    async _apiFormularStartIntern(ctx) {
      var zweig = zweigFuerFormular(ctx.produkt_slug);
      if (!zweig) return 'kein_zweig';
      sessionStorage.setItem('rollomax_formular_gestartet', ctx.submission_id);

      var antwort = null;
      try {
        var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = controller ? setTimeout(function() { controller.abort(); }, 4000) : null;
        var resp = await fetch(this.apiUrl + '/webhook/intake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Widget-Token': this.token },
          body: JSON.stringify({
            session_id: this.sessionId,
            variant: 'formular',
            formular_submission_id: ctx.submission_id,
            schritt: 'geoeffnet',
            werte: {}
          }),
          signal: controller ? controller.signal : undefined
        });
        if (timer) clearTimeout(timer);
        antwort = await resp.json().catch(function() { return null; });
      } catch (e) {
        antwort = null;
      }

      if (formularStartEntscheidung(antwort) !== 'oeffnen') return 'nichts';

      this._formular = {
        submissionId: ctx.submission_id,
        ctx: ctx,
        zweig: zweig,
        antworten: {},
        startMs: Date.now(),
        beendet: false,
        phase: 'sofort'
      };

      if (!this.isOpen) {
        this.showChat();
      } else {
        this.showChatUI();
      }
      this.trackEvent('formular_chat_opened', { value: 'formular' });
      this.trackEvent('step_reached', { step: 'f_angekommen', value: 'formular' });
      this.addMessage(FORMULAR_CHAT.texte.sofort_angekommen, 'bot');
      this.renderFormularFrage();
      return 'oeffnen';
    }

    /* ── Formular-Chat: Sofort-Fragen, danach Rest des Fragebaums ───────── */
    renderFormularFrage() {
      var formular = this._formular;
      if (!formular || formular.beendet) return;

      if (formular.phase === 'sofort') {
        var naechste = this.naechsteSofortFrage(formular);
        if (naechste) {
          this.stelleFormularFrage(naechste);
          return;
        }
        formular.phase = 'angebot_weitere';
        this.addMessage(FORMULAR_CHAT.texte.formular_angebot_schneller, 'bot', { formularWeitere: true });
        return;
      }

      if (formular.phase === 'rest') {
        var rest = buildFormularSchritte(formular.zweig, formular.ctx, formular.antworten);
        if (rest.length) {
          this.stelleFormularFrage(rest[0]);
          return;
        }
        this.beendeFormular(true);
      }
    }

    naechsteSofortFrage(formular) {
      var liste = sofortFragen(formular.zweig, formular.ctx, formular.antworten);
      for (var i = 0; i < liste.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(formular.antworten, liste[i])) return liste[i];
      }
      return null;
    }

    stelleFormularFrage(schrittId) {
      var text = (FORMULAR_CHAT.texte && FORMULAR_CHAT.texte['frage_' + schrittId]) || '';
      this.trackEvent('step_reached', { step: 'f_' + schrittId, value: 'formular' });
      this.addMessage(text, 'bot', { formularStep: schrittId });
    }

    answerFormularStep(schrittId, value, label) {
      var formular = this._formular;
      if (!formular || formular.beendet) return;
      // Deckel abgelaufen: Die Anfrage ist schon weitergegeben, der Server kennt keine
      // Ergänzung mehr. Wie bei zu_spaet beenden, statt die Antwort ohne Formular-ID
      // als normalen Intake-Schritt zu senden.
      if (!formularAktiv(formular)) {
        this.formularZuSpaet(formular);
        return;
      }
      this._lastActivityTime = Date.now();
      this.addMessage(label, 'user');
      formular.antworten[schrittId] = value;

      var meta = (FORMULAR_CHAT.schritte && FORMULAR_CHAT.schritte[schrittId]) || {};
      var feld = meta.intake_spalte || schrittId;
      var werte = {};
      werte[feld] = value;
      this.sendIntakeStep(schrittId, werte);

      this.renderFormularFrage();
    }

    createFormularWeitereCard() {
      var self = this;
      var wrap = document.createElement('div');
      wrap.className = 'intake-options';
      var jaBtn = document.createElement('button');
      jaBtn.className = 'intake-option-btn';
      jaBtn.type = 'button';
      jaBtn.textContent = FORMULAR_CHAT.texte.formular_ja || '';
      var neinBtn = document.createElement('button');
      neinBtn.className = 'intake-option-btn';
      neinBtn.type = 'button';
      neinBtn.textContent = FORMULAR_CHAT.texte.formular_nein || '';
      var sperren = function() {
        wrap.classList.add('is-answered');
        jaBtn.disabled = true;
        neinBtn.disabled = true;
      };
      jaBtn.addEventListener('click', function() {
        if (wrap.classList.contains('is-answered')) return;
        if (!self._formular || self._formular.beendet) return;
        sperren();
        jaBtn.classList.add('selected');
        self.addMessage(jaBtn.textContent, 'user');
        self.trackEvent('step_reached', { step: 'f_weitere_ja', value: 'formular' });
        self._formular.phase = 'rest';
        self.renderFormularFrage();
      });
      neinBtn.addEventListener('click', function() {
        if (wrap.classList.contains('is-answered')) return;
        if (!self._formular || self._formular.beendet) return;
        sperren();
        neinBtn.classList.add('selected');
        self.addMessage(neinBtn.textContent, 'user');
        self.trackEvent('step_reached', { step: 'f_weitere_nein', value: 'formular' });
        self.beendeFormular(false);
      });
      wrap.appendChild(jaBtn);
      wrap.appendChild(neinBtn);
      return wrap;
    }

    createFormularCard(schrittId) {
      var self = this;
      var formular = this._formular;
      var zweig = formular ? formular.zweig : null;
      var meta = (FORMULAR_CHAT.schritte && FORMULAR_CHAT.schritte[schrittId]) || {};
      var wrap = document.createElement('div');
      wrap.className = 'intake-card formular-card';

      if (meta.typ === 'auswahl' || meta.typ === 'mehrfach') {
        var optionen = optionenFuerFormular(schrittId, zweig);
        var optWrap = document.createElement('div');
        optWrap.className = 'intake-options';
        var mehrfach = meta.typ === 'mehrfach';
        var ausgewaehlt = [];
        var weiterBtn = null;
        optionen.forEach(function(opt) {
          var btn = document.createElement('button');
          btn.className = 'intake-option-btn';
          btn.type = 'button';
          btn.textContent = opt.text;
          btn.addEventListener('click', function() {
            if (optWrap.classList.contains('is-answered')) return;
            if (!mehrfach) {
              optWrap.classList.add('is-answered');
              Array.prototype.forEach.call(optWrap.querySelectorAll('.intake-option-btn'), function(b) { b.disabled = true; });
              btn.classList.add('selected');
              self.answerFormularStep(schrittId, opt.wert, opt.text);
              return;
            }
            var idx = ausgewaehlt.indexOf(opt.wert);
            if (idx === -1) { ausgewaehlt.push(opt.wert); btn.classList.add('selected'); }
            else { ausgewaehlt.splice(idx, 1); btn.classList.remove('selected'); }
            if (weiterBtn) weiterBtn.disabled = ausgewaehlt.length === 0;
          });
          optWrap.appendChild(btn);
        });
        wrap.appendChild(optWrap);
        if (mehrfach) {
          weiterBtn = document.createElement('button');
          weiterBtn.className = 'intake-freitext-btn';
          weiterBtn.type = 'button';
          weiterBtn.textContent = FORMULAR_CHAT.texte.weiter || '';
          weiterBtn.disabled = true;
          weiterBtn.addEventListener('click', function() {
            if (optWrap.classList.contains('is-answered')) return;
            optWrap.classList.add('is-answered');
            Array.prototype.forEach.call(optWrap.querySelectorAll('.intake-option-btn'), function(b) { b.disabled = true; });
            weiterBtn.disabled = true;
            var texte = optionen.filter(function(o) { return ausgewaehlt.indexOf(o.wert) !== -1; }).map(function(o) { return o.text; });
            self.answerFormularStep(schrittId, ausgewaehlt.slice(), texte.join(', '));
          });
          wrap.appendChild(weiterBtn);
        }
        return wrap;
      }

      if (meta.typ === 'foto') {
        // Prototyp-Schnitt (Task 9): kein Foto-Upload im Formular-Chat, nur ein
        // Weiter-Knopf. Echter Upload bleibt offen (siehe Rückmeldung an Main).
        var fotoWrap = document.createElement('div');
        fotoWrap.className = 'intake-options';
        var weiterFoto = document.createElement('button');
        weiterFoto.className = 'intake-option-btn';
        weiterFoto.type = 'button';
        weiterFoto.textContent = FORMULAR_CHAT.texte.weiter || '';
        weiterFoto.addEventListener('click', function() {
          if (fotoWrap.classList.contains('is-answered')) return;
          fotoWrap.classList.add('is-answered');
          weiterFoto.disabled = true;
          self.answerFormularStep(schrittId, 'weiter', weiterFoto.textContent);
        });
        fotoWrap.appendChild(weiterFoto);
        wrap.appendChild(fotoWrap);
        return wrap;
      }

      // zahl, zahl_cm, freitext: Eingabefeld mit "Weiß ich nicht"-Ausweg.
      var freiWrap = document.createElement('div');
      freiWrap.className = 'intake-freitext';
      var input = document.createElement('input');
      input.type = 'text';
      var sendBtn = document.createElement('button');
      sendBtn.className = 'intake-freitext-btn';
      sendBtn.type = 'button';
      sendBtn.textContent = FORMULAR_CHAT.texte.weiter || '';
      var beantwortet = false;
      var sperrenFreitext = function() {
        beantwortet = true;
        input.disabled = true;
        sendBtn.disabled = true;
        skipBtn.disabled = true;
      };
      var submit = function() {
        if (beantwortet) return;
        var val = input.value.trim();
        if (!val) return;
        if (meta.typ === 'zahl_cm') {
          var parsed = parseCm(val);
          if (!parsed.plausibel) {
            self.addMessage(FORMULAR_CHAT.texte.masse_rueckfrage || '', 'bot');
            return;
          }
          sperrenFreitext();
          self.answerFormularStep(schrittId, parsed.cm, val);
          return;
        }
        sperrenFreitext();
        self.answerFormularStep(schrittId, val, val);
      };
      sendBtn.addEventListener('click', submit);
      input.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
      freiWrap.appendChild(input);
      freiWrap.appendChild(sendBtn);
      wrap.appendChild(freiWrap);

      var skipBtn = document.createElement('button');
      skipBtn.className = 'intake-skip-btn';
      skipBtn.type = 'button';
      skipBtn.textContent = FORMULAR_CHAT.texte.weiss_nicht || '';
      skipBtn.addEventListener('click', function() {
        if (beantwortet) return;
        sperrenFreitext();
        self.answerFormularStep(schrittId, 'unbekannt', skipBtn.textContent);
      });
      wrap.appendChild(skipBtn);

      return wrap;
    }

    beendeFormular(mitDank) {
      var formular = this._formular;
      if (!formular || formular.beendet) return;
      if (!formularAktiv(formular)) {
        this.formularZuSpaet(formular);
        return;
      }
      this.trackEvent(mitDank ? 'formular_chat_done' : 'formular_chat_declined', { value: 'formular' });
      this.trackEvent('step_reached', { step: mitDank ? 'f_done' : 'f_declined', value: 'formular' });
      var text = mitDank ? FORMULAR_CHAT.texte.formular_danke_ende : FORMULAR_CHAT.texte.formular_nein_danke;
      if (text) this.addMessage(text, 'bot');
      // Senden, solange der Formular-Chat noch aktiv ist: sendIntakeStep hängt die
      // submission_id nur dann an. Nein heißt 'abgelehnt' (nur Ablehnung festhalten,
      // kein Vorziehen), Ende des Fragebaums heißt 'fertig' (Abschluss zieht vor).
      this.sendIntakeStep(mitDank ? 'fertig' : 'abgelehnt', {});
      formular.beendet = true;
    }

    // Antwort von /webhook/intake auf einen Formular-Schritt: 'zu_spaet' heißt, die
    // Anfrage ist schon weitergegeben (Versand begonnen). Nur der Formular-Chat, zu dem
    // der Schritt gesendet wurde, wird beendet, und nur, solange er noch läuft.
    formularIntakeAntwort(formular, antwort) {
      if (!formular || formular !== this._formular || formular.beendet) return;
      if (antwort && antwort.formular === 'zu_spaet') this.formularZuSpaet(formular);
    }

    formularZuSpaet(formular) {
      if (!formular || formular.beendet) return;
      formular.beendet = true;
      this.trackEvent('formular_chat_too_late', { value: 'formular' });
      var text = FORMULAR_CHAT.texte.formular_zu_spaet;
      if (text) this.addMessage(text, 'bot');
    }

    apiOpen() {
      if (this.mode === 'bubble' && !this.isOpen) {
        this.showChat();
      }
    }

    apiPrefill(text) {
      if (!text) return;
      this.apiOpen();
      // Die gleich gesendete Frage-Blase merken; die Antwort direkt darauf zeigt sie mit an.
      this._frageAnkerNaechste = true;
      this.handleSend(text, 'service_problem_button');
      this._frageAnkerNaechste = false;
    }

    connectedCallback() {
      this.token = this.getAttribute('data-token') || '';
      this.mode = this.getAttribute('data-mode') || 'bubble';

      if (this.mode === 'inline') {
        _instances.inline = this;
      } else {
        _instances.bubble = this;
      }

      // Inject @font-face into host document (required for Shadow DOM font loading)
      if (!document.getElementById('rollomax-fonts')) {
        var fontStyle = document.createElement('style');
        fontStyle.id = 'rollomax-fonts';
        fontStyle.textContent = FONT_FACE_CSS;
        document.head.appendChild(fontStyle);
      }

      this.render();
      this.cacheElements();
      this.bindEvents();
      this.ensureSession();
      this.bindViewportKeyboardFix();
      // Anzeigen-Suchbegriff (utm_term/rm_kw) einmal je Sitzung sichern (Raphael 21.12.2026),
      // Fallback für die Produktzuordnung, falls die Seite selbst keine liefert.
      erfasseSuchbegriffAusUrl();

      if (this.mode === 'inline') {
        this.showChat();
        this.bindInlineVisibility();
      } else {
        _syncBubbleVisibility();
      }

      this.initProactiveMessages();
    }

    /* ── Helpers ────────────────────────────────────────────────────── */
    generateSessionId() {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
      }
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      });
    }

    formatTime(date) {
      return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }

    /* ── Sitzung und Abfrage-Variante (ersetzt die frühere Einwilligung) ── */
    ensureSession() {
      this.sessionId = sessionStorage.getItem('rollomax_chat_session_id') || this.generateSessionId();
      sessionStorage.setItem('rollomax_chat_session_id', this.sessionId);

      var variant = sessionStorage.getItem('rollomax_chat_variant');
      if (INTAKE_VARIANTS.indexOf(variant) === -1) {
        variant = pickVariant();
        sessionStorage.setItem('rollomax_chat_variant', variant);
      }
      this.variant = variant;
    }

    bindInlineVisibility() {
      if (typeof IntersectionObserver === 'undefined') return;
      var self = this;
      var io = new IntersectionObserver(function(entries) {
        _inlineVisible = entries.some(function(e) { return e.isIntersecting; });
        _syncBubbleVisibility();
      }, { threshold: 0.15 });
      io.observe(self);
      self._inlineIo = io;
    }

    /* ── Eingabefeld über der Tastatur sichtbar halten (iPhone, Review Focus) ── */
    bindViewportKeyboardFix() {
      var self = this;
      if (this.mode !== 'bubble' || typeof window === 'undefined' || !window.visualViewport) return;
      window.visualViewport.addEventListener('resize', function() {
        if (!self.isOpen || window.innerWidth > 640) {
          self.$chatWindow.style.height = '';
          return;
        }
        self.$chatWindow.style.height = window.visualViewport.height + 'px';
        if (self._activeContactForm || self.$messagesArea.querySelector('.messhilfe-details[open]')) {
          self.scrollToBottom();
        }
      });
    }

    /* ── Render ─────────────────────────────────────────────────────── */
    render() {
      var isBubble = this.mode === 'bubble';
      this.shadowRoot.innerHTML = '<style>' + FONT_FACE_CSS + STYLES + '</style>' +
        (isBubble ? this.bubbleButtonHTML() : '') +
        this.chatWindowHTML();
    }

    bubbleButtonHTML() {
      return '<div class="quick-chat-bar" role="button" tabindex="0" aria-label="Chat öffnen">' +
        '<div class="quick-chat-avatar">' +
          '<img src="' + _avatarUrl + '" alt="" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">' +
          '<span class="quick-chat-avatar-fallback" style="display:none">R</span>' +
        '</div>' +
        '<div class="quick-chat-content">' +
          '<span class="quick-chat-label">RolloMax Berater</span>' +
          '<span class="quick-chat-placeholder">Fragen Sie mich etwas...</span>' +
        '</div>' +
        '<div class="quick-chat-icon">' +
          '<svg viewBox="0 0 24 24"><path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/></svg>' +
        '</div>' +
      '</div>';
    }

    chatWindowHTML() {
      var openClass = this.mode === 'inline' ? ' is-open' : '';
      return '<div class="chat-window' + openClass + '">' +
        this.headerHTML() +
        this.chatBodyHTML() +
        '</div>';
    }

    headerHTML() {
      var closeBtnHTML = this.mode === 'bubble'
        ? '<button class="header-btn close-btn" aria-label="Chat schließen">' + ICON_CLOSE + '</button>'
        : '';
      var soundIcon = this._soundEnabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
      return '<div class="chat-header">' +
        '<div class="chat-avatar" id="chat-avatar"><img src="' + _avatarUrl + '" alt="RolloMax" onerror="this.style.display=\'none\';this.parentElement.textContent=\'R\'"></div>' +
        '<div class="chat-header-title"><span class="online-dot"></span><span class="chat-header-name">RolloMax Berater</span><span class="ki-badge">KI</span></div>' +
        '<div class="header-actions">' +
          '<button class="sound-btn' + (this._soundEnabled ? '' : ' is-muted') + '" aria-label="Sound umschalten">' + soundIcon + '</button>' +
          '<button class="header-btn settings-btn" aria-label="Einstellungen">' + ICON_DOTS + '</button>' +
          closeBtnHTML +
          '<div class="settings-menu">' +
            '<button class="settings-item delete-chat-btn">' + ICON_DELETE + ' Chat-Verlauf löschen</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    /* ── Hinweiszeile ersetzt die frühere Einwilligungs-Sperre vollständig ── */
    hintLineHTML() {
      var text = (TEXTE_V2.hinweiszeile || '').trim();
      var linked = text.replace(/Datenschutz$/, '<a class="hint-link" href="https://rollomax.at/datenschutz/" target="_blank" rel="noopener">Datenschutz</a>');
      return '<div class="hint-line" id="hint-line">' + linked + '</div>';
    }

    chatBodyHTML() {
      return '<div class="booking-cta hidden" id="booking-cta">' +
          '<span class="booking-cta-title">Direkt Termin sichern</span>' +
          '<button class="booking-cta-btn" id="booking-cta-btn" type="button">' + ICON_CALENDAR + ' Termin buchen</button>' +
        '</div>' +
        '<div class="messages-area hidden" id="messages-area"></div>' +
        '<div class="suggested-actions hidden" id="suggested-actions"></div>' +
        '<div class="callback-bar hidden" id="callback-bar"></div>' +
        '<div class="input-area hidden" id="input-area">' +
          '<button class="upload-btn" id="upload-btn" aria-label="Bild hochladen">' + ICON_CAMERA + '</button>' +
          '<input type="file" class="upload-input" id="upload-input" accept="image/jpeg,image/png,image/webp">' +
          '<textarea id="msg-input" rows="1" placeholder="Nachricht eingeben..." aria-label="Nachricht"></textarea>' +
          '<button class="send-btn" id="send-btn" aria-label="Senden" disabled>' + ICON_SEND + '</button>' +
        '</div>' +
        this.hintLineHTML() +
        '<div class="feedback-overlay" id="feedback-overlay"></div>' +
        '<div class="modal-overlay" id="modal-overlay"></div>';
    }

    /* ── Cache DOM refs ─────────────────────────────────────────────── */
    cacheElements() {
      var s = this.shadowRoot;
      this.$quickChatBar = s.querySelector('.quick-chat-bar');
      this.$chatWindow = s.querySelector('.chat-window');
      this.$hintLine = s.querySelector('#hint-line');
      this.$messagesArea = s.querySelector('#messages-area');
      this.$bookingCta = s.querySelector('#booking-cta');
      this.$bookingCtaBtn = s.querySelector('#booking-cta-btn');
      this.$suggestedActions = s.querySelector('#suggested-actions');
      this.$callbackBar = s.querySelector('#callback-bar');
      this.$inputArea = s.querySelector('#input-area');
      this.$msgInput = s.querySelector('#msg-input');
      this.$sendBtn = s.querySelector('#send-btn');
      this.$settingsBtn = s.querySelector('.settings-btn');
      this.$settingsMenu = s.querySelector('.settings-menu');
      this.$closeBtn = s.querySelector('.close-btn');
      this.$deleteChatBtn = s.querySelector('.delete-chat-btn');
      this.$uploadBtn = s.querySelector('#upload-btn');
      this.$uploadInput = s.querySelector('#upload-input');
      this.$feedbackOverlay = s.querySelector('#feedback-overlay');
      this.$modalOverlay = s.querySelector('#modal-overlay');
    }

    /* ── Events ─────────────────────────────────────────────────────── */
    bindEvents() {
      var self = this;

      // Quick Chat Bar (click and keyboard)
      if (this.$quickChatBar) {
        this.$quickChatBar.addEventListener('click', function() { self.showChat(); });
        this.$quickChatBar.addEventListener('keydown', function(e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            self.showChat();
          }
        });
      }

      // Close button
      if (this.$closeBtn) {
        this.$closeBtn.addEventListener('click', function() { self.closeChat(); });
      }

      // Send button
      this.$sendBtn.addEventListener('click', function() { self.handleSend(); });

      // Booking CTA (inline service-light)
      if (this.$bookingCtaBtn) {
        this.$bookingCtaBtn.addEventListener('click', function() {
          self.trackEvent('booking_cta_click');
          self.openBookingModal();
        });
      }

      // Textarea input and keyboard
      this.$msgInput.addEventListener('input', function() {
        self.autoGrowTextarea();
        self.$sendBtn.disabled = !self.$msgInput.value.trim();
      });
      this.$msgInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          self.handleSend();
        }
      });

      // Escape to close (bubble mode)
      if (this.mode === 'bubble') {
        document.addEventListener('keydown', function(e) {
          if (e.key === 'Escape' && self.isOpen) {
            self.closeChat();
          }
        });
      }

      // Settings menu
      this.$settingsBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        self.toggleSettings();
      });

      // Close settings when clicking elsewhere
      this.shadowRoot.addEventListener('click', function(e) {
        if (self._settingsOpen && !e.target.closest('.settings-menu') && !e.target.closest('.settings-btn')) {
          self.closeSettings();
        }
      });

      // Settings actions
      this.$deleteChatBtn.addEventListener('click', function() {
        self.closeSettings();
        self.deleteSession();
      });

      // ROLLOMAX-KNOPFREIHE-20261123: Ausblend-Streifen endet, sobald der Nutzer selbst scrollt.
      ['wheel', 'touchmove', 'keydown'].forEach(function(ev) {
        self.$messagesArea.addEventListener(ev, function() {
          if (self._ruheUnten) { self._ruheUnten = 0; self.updateScrollFade(); }
        }, { passive: true });
      });
      // Jede andere Bewegung (Scrollbalken ziehen, Programm-Scroll) beendet ihn ebenfalls.
      this.$messagesArea.addEventListener('scroll', function() {
        if (self._ruheUnten && Math.abs(self.$messagesArea.scrollTop - (self._ruhePos || 0)) > 3) {
          self._ruheUnten = 0;
          self.updateScrollFade();
        }
      }, { passive: true });
      // Tipp in den ausgeblendeten Streifen löst keinen unsichtbaren Knopf aus, sondern zeigt ihn.
      this.$messagesArea.addEventListener('click', function(e) {
        if (!self._ruheUnten) return;
        var r = self.$messagesArea.getBoundingClientRect();
        if (e.clientY >= r.bottom - self._ruheUnten) {
          e.preventDefault();
          e.stopPropagation();
          self.scrollToBottom();
        }
      }, true);
      this.$suggestedActions.addEventListener('scroll', function() { self.updateScrollFade(); }, { passive: true });

      // Feedback buttons (delegated)
      this.$messagesArea.addEventListener('click', function(e) {
        var btn = e.target.closest('.feedback-btn');
        if (!btn) return;
        var feedbackDiv = btn.closest('.message-feedback');
        var messageId = feedbackDiv.getAttribute('data-message-id');
        var rating = btn.getAttribute('data-rating');
        feedbackDiv.querySelectorAll('.feedback-btn').forEach(function(b) { b.classList.remove('selected'); });
        btn.classList.add('selected');
        self.sendFeedback('message', { message_id: messageId, rating: rating });
      });

      // Sound toggle
      var soundBtn = this.shadowRoot.querySelector('.sound-btn');
      if (soundBtn) {
        soundBtn.addEventListener('click', function() {
          self._soundEnabled = !self._soundEnabled;
          localStorage.setItem('rollomax_sound', self._soundEnabled ? 'true' : 'false');
          soundBtn.innerHTML = self._soundEnabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
          soundBtn.classList.toggle('is-muted', !self._soundEnabled);
          if (self._soundEnabled) { self.playNotificationSound(); }
        });
      }

      // Image upload
      if (this.$uploadBtn && this.$uploadInput) {
        this.$uploadBtn.addEventListener('click', function() {
          self.$uploadInput.click();
        });

        this.$uploadInput.addEventListener('change', function(e) {
          var file = e.target.files[0];
          if (!file) return;

          if (file.size > 5 * 1024 * 1024) {
            alert('Bild zu gross. Maximal 5MB erlaubt.');
            return;
          }
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            alert('Nur JPG, PNG oder WebP erlaubt.');
            return;
          }

          self.uploadImage(file);
          e.target.value = '';
        });
      }

      // Session feedback timer (check every 30 seconds)
      this._feedbackCheckInterval = setInterval(function() {
        if (self.isOpen && self.sessionId && !self._feedbackShown) {
          var inactiveTime = Date.now() - self._lastActivityTime;
          if (inactiveTime > 120000) {
            self.showSessionFeedback();
          }
        }
      }, 30000);

      // Modal backdrop click (delegated, once)
      this.$modalOverlay.addEventListener('click', function(e) {
        if (e.target === self.$modalOverlay) {
          self.closeModal();
        }
      });
    }

    /* ── Textarea auto-grow ─────────────────────────────────────────── */
    autoGrowTextarea() {
      var el = this.$msgInput;
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 72) + 'px';
    }

    /* ── Toggle / Open / Close chat ─────────────────────────────────── */
    closeChat() {
      this.isOpen = false;
      if (this.mode !== 'inline') _syncBubbleVisibility();
      this.$chatWindow.classList.remove('is-open');
      if (this.$quickChatBar) this.$quickChatBar.classList.remove('is-open');
      this.closeSettings();
    }

    showChat() {
      if (this._proactiveShown) {
        this.trackEvent('proactive_clicked', { variant: this._abVariant });
        this._proactiveShown = false;
      }

      this.isOpen = true;
      if (this.mode !== 'inline') _syncBubbleVisibility();
      this.$chatWindow.classList.add('is-open');
      if (this.$quickChatBar) this.$quickChatBar.classList.add('is-open');

      this.trackEvent('chat_opened');

      this.showChatUI();
      this.focusInput();
    }

    focusInput() {
      var self = this;
      setTimeout(function() {
        if (self.$msgInput) {
          self.$msgInput.focus();
        }
      }, 350);
    }

    showChatUI() {
      this.$messagesArea.classList.remove('hidden');
      this.$inputArea.classList.remove('hidden');
      // Direkt-Termin-Leiste NICHT mehr sofort beim Öffnen zeigen (Raphael 09.12.2026:
      // drängt zu früh zum Termin, bevor der Besucher überhaupt eine Frage gestellt hat,
      // schneidet zusätzlich die erste Begrüßungszeile an, Sammel-SICHT-Restbefund
      // 08.12.2026). Erscheint stattdessen gemeinsam mit der Rückruf-Leiste, siehe
      // showCallbackBar().

      // Send welcome message if no messages yet. Im aktiven Formular-Chat (Task 9)
      // liefert begruessungFuer() null: keine Begrüßung, keine Start-Chips - der
      // Sofort-Satz kommt stattdessen aus apiFormularStart().
      if (this.messages.length === 0) {
        var formularModus = (this._formular && formularAktiv(this._formular)) ? 'formular' : null;
        var greeting = begruessungFuer(formularModus, location.pathname);
        if (greeting === UD_WELCOME_MSG) {
          // design-auge-r2 Fund 8: Begruessung ist keine bewertbare KI-Antwort.
          this.addMessage(greeting, 'bot', { keineBewertung: true });
          this.renderSuggestedActions([
            'Lamellendach',
            'Glasdach',
            'Pergolamarkise'
          ], 'quick_reply');
        } else if (greeting) {
          this.addMessage(greeting, 'bot', { keineBewertung: true });
          this.renderStartChips();
        }
      }

      // Verzögert fokussieren statt sofort: der direkte .focus() hier lief dem
      // Öffnen-Übergang voraus und ließ WebKit die Seite vorzeitig scrollen,
      // sodass die erste Begrüßungszeile unter der Kopfzeile lag (iPhone-E2E
      // 29.10.2026). focusInput() (Eingabefeld über der Tastatur, Review Focus)
      // deckt den Fall mit demselben 350-ms-Timeout ab.
      this.focusInput();
    }

    /* ── Settings ───────────────────────────────────────────────────── */
    toggleSettings() {
      if (this._settingsOpen) {
        this.closeSettings();
      } else {
        this._settingsOpen = true;
        this.$settingsMenu.classList.add('is-open');
      }
    }

    closeSettings() {
      this._settingsOpen = false;
      this.$settingsMenu.classList.remove('is-open');
    }

    /* ── Messages ───────────────────────────────────────────────────── */
    escapeHtml(text) {
      if (!text) return '';
      var div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    formatMarkdown(text) {
      if (!text) return '';
      var self = this;
      // First escape HTML to prevent XSS
      var escaped = this.escapeHtml(text);

      // Split into paragraphs (double newline or single newline)
      var paragraphs = escaped.split(/\n\n+/);
      var result = [];

      for (var i = 0; i < paragraphs.length; i++) {
        var para = paragraphs[i].trim();
        if (!para) continue;

        // Check if this paragraph is a list
        var lines = para.split(/\n/);
        var isList = lines.length > 0 && /^[-*]\s/.test(lines[0].trim());

        if (isList) {
          // Render as unordered list
          var listItems = [];
          for (var j = 0; j < lines.length; j++) {
            var line = lines[j].trim();
            if (/^[-*]\s/.test(line)) {
              var itemText = line.replace(/^[-*]\s+/, '');
              // Apply bold formatting within list item
              itemText = itemText.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
              listItems.push('<li>' + itemText + '</li>');
            }
          }
          result.push('<ul>' + listItems.join('') + '</ul>');
        } else {
          // Regular paragraph - convert single newlines to <br>
          var formatted = para.replace(/\n/g, '<br>');
          // Apply bold formatting
          formatted = formatted.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
          result.push('<p>' + formatted + '</p>');
        }
      }

      return result.join('');
    }

    generateMessageId() {
      return 'msg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    renderMessage(msg) {
      var self = this;
      var div = document.createElement('div');
      div.className = 'message ' + msg.role;
      div.setAttribute('data-message-id', msg.id);

      // Leerer Fragetext (Doppel-PLZ-Schutz, _plzBereitsGefragt): keine eigene Bot-Blase
      // rendern, nur die angehängte Karte (z. B. der plz-Schritt) unter der vorigen
      // Nachricht zeigen (QA-FAIL widget-ccc-texte-1221b, .message-content hat sonst
      // immer Innenabstand und Bot-Hintergrund, auch ganz ohne Inhalt). ─────────────
      var hatText = !!(msg.text && String(msg.text).trim());
      var contentHTML = '';
      var metaHTML = '';
      var feedbackHTML = '';
      if (hatText) {
        // Use formatMarkdown for bot messages, escapeHtml for user messages
        var formattedText = msg.role === 'bot' ? this.formatMarkdown(msg.text) : this.escapeHtml(msg.text);
        contentHTML = '<div class="message-content">' + formattedText + '</div>';
        // KI-Hinweis steht einmal im Kopf (ki-badge) und dauerhaft in der Hinweiszeile; keine Marke je
        // Antwort mehr (Raphael 31.10.2026, Art. 50 Abs. 1 AI Act verlangt Hinweis beim ersten Kontakt).
        // design-auge-r2 Fund 8, 21.12.2026: Bot-Anker-Paare (Text 1 + Produktfrage,
        // Zwischenzahl + PLZ-Schritt) haengen synchron zwei Bot-Nachrichten hinterein-
        // ander an; beide zeigten bisher eine eigene Uhrzeit. extras.keineZeit laesst
        // nur die jeweils zweite (letzte der Gruppe) die Uhrzeit zeigen - reine
        // Darstellung, die Feedback-Sendelogik unten bleibt unveraendert.
        if (!(msg.extras && msg.extras.keineZeit)) {
          metaHTML = '<div class="message-meta">';
          metaHTML +='<span class="message-time">' + this.formatTime(msg.time) + '</span>';
          metaHTML += '</div>';
        }

        // Daumen nur unter freien KI-Antworten, nicht unter Aufnahme-Formularfragen
        // (iPhone-E2E 29.10.2026: Bewertung einer Pflichtfrage ergibt keinen Sinn).
        // Formular-Fragen und der "weitere Angaben"-Knopf (Task 9) ebenso wenig.
        // design-auge-r2 Fund 8: extras.keineBewertung blendet zusaetzlich Begruessung,
        // Aufnahme-Start- und -Zwischentexte aus (keine freie KI-Antwort, Bewertung
        // ergibt dort ebenso wenig Sinn); gleiche reine Darstellungs-Gate wie oben.
        if (msg.role === 'bot' && !(msg.extras && (msg.extras.intakeStep || msg.extras.formularStep || msg.extras.formularWeitere || msg.extras.keineBewertung))) {
          feedbackHTML = '<div class="message-feedback" data-message-id="' + msg.id + '">' +
            '<button class="feedback-btn" data-rating="up" aria-label="Hilfreich">' + ICON_THUMB_UP + '</button>' +
            '<button class="feedback-btn" data-rating="down" aria-label="Nicht hilfreich">' + ICON_THUMB_DOWN + '</button>' +
            '</div>';
        }
      }

      div.innerHTML = contentHTML + metaHTML + feedbackHTML;

      if (msg.extras && msg.extras.product_card) {
        div.appendChild(this.createProductCard(msg.extras.product_card));
      }
      if (msg.extras && msg.extras.actions && msg.extras.actions.length > 0) {
        div.appendChild(this.createActionButtons(msg.extras.actions));
      }
      if (msg.extras && msg.extras.intakeStep) {
        div.appendChild(this.createIntakeCard(msg.extras.intakeStep));
      }
      if (msg.extras && msg.extras.formularStep) {
        div.appendChild(this.createFormularCard(msg.extras.formularStep));
      }
      if (msg.extras && msg.extras.formularWeitere) {
        div.appendChild(this.createFormularWeitereCard());
      }
      if (msg.extras && msg.extras.showContact) {
        this.showCallbackBar(!!msg.extras.showTermin);
      }

      this.appendMessageElement(div);
      return div;
    }

    sendFeedback(type, data) {
      fetch(this.apiUrl + '/webhook/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Widget-Token': this.token },
        body: JSON.stringify({ session_id: this.sessionId, feedback_type: type, data: data })
      }).catch(function(err) { console.warn('Feedback send failed:', err); });
    }

    addMessage(text, role, extras) {
      var msg = {
        id: this.generateMessageId(),
        text: text,
        role: role,
        time: new Date(),
        extras: extras || {}
      };
      this.messages.push(msg);
      var el = this.renderMessage(msg);
      if (role === 'user' && this._frageAnkerNaechste) {
        this._frageAnkerEl = el;
        this._frageAnkerNaechste = false;
      }
      // Bot-Anker (Fund QA-Browserlauf 21.12.2026, Zwischenzahl/Text-1 werden von der
      // synchron folgenden Bot-Nachricht weggescrollt): dieselbe Mechanik wie der
      // Frage-Anker, nur für role 'bot' und ohne dessen Höhen-Schwelle (siehe
      // scrollToMessageStart, der Anfang der verankerten Nachricht hat immer Vorrang).
      if (role === 'bot' && this._botAnkerNaechste) {
        this._botAnkerEl = el;
        this._botAnkerNaechste = false;
      }
      if (role === 'bot' && el) {
        this.scrollToMessageStart(el);
      } else {
        this.scrollToBottom();
      }
      if (role === 'bot' && this._soundEnabled) {
        this.playNotificationSound();
      }
      return msg;
    }

    appendMessageElement(el) {
      // Neue Inhalte vor Formular UND Scroll-Abstandshalter einfügen, damit Eingabefokus
      // und Reihenfolge erhalten bleiben (der Abstandshalter steht per Konstruktion immer
      // vor einem aktiven Formular, siehe growScrollSpacer).
      var area = this.$messagesArea;
      var form = this._activeContactForm;
      var spacer = this.$scrollSpacer;
      var ref = null;
      if (spacer && spacer.parentNode === area) ref = spacer;
      else if (form && form.parentNode === area) ref = form;
      area.insertBefore(el, ref);
    }

    /* ROLLOMAX-SCROLL-SPACER-1209: Abstandshalter stumm auf 0 setzen (Hauptagent 09.12.2026).
       Vor jeder Neuberechnung aufrufen, damit "start"/"scrollHeight" gegen den echten
       Inhalt gemessen werden, nicht gegen einen Rest vom letzten Mal. */
    collapseScrollSpacer() {
      var sp = this.$scrollSpacer;
      if (!sp) return;
      sp.classList.remove('is-active');
      sp.style.height = '0px';
    }

    /* Abstandshalter auf die fehlende Höhe setzen und ans Ende einhängen, nur vor ein aktives
       Formular (gleiche Regel wie appendMessageElement). "afterEl" bleibt als Signatur für die
       Aufrufer erhalten, wird seit dem Race-Fix 20.12.2026 aber nicht mehr gelesen. */
    growScrollSpacer(afterEl, hoehe) {
      var sp = this.$scrollSpacer;
      if (!sp || sp.parentNode !== this.$messagesArea) {
        sp = document.createElement('div');
        sp.className = 'scroll-spacer';
        sp.setAttribute('aria-hidden', 'true');
        this.$scrollSpacer = sp;
      }
      // Immer ans Ende (nur vor ein aktives Formular), nie direkt hinter "afterEl": Kommt im
      // selben Frame schon die naechste Nachricht (Website-Startknopf, Produktkarte direkt nach
      // der Begruessung), landete der Abstandshalter sonst zwischen beiden, und jede weitere
      // Antwort rutschte ueber die Besucherfrage (E2E Handy 20.12.2026).
      var area = this.$messagesArea;
      var form = this._activeContactForm;
      area.insertBefore(sp, form && form.parentNode === area ? form : null);
      sp.classList.add('is-active');
      sp.style.height = Math.ceil(hoehe) + 'px';
    }

    scrollToBottom() {
      var self = this;
      var area = this.$messagesArea;
      requestAnimationFrame(function() {
        // Erst im Frame entscheiden: inzwischen können weitere Nachrichten angekommen sein.
        var form = self._activeContactForm;
        if (form && area.contains(form) && area.lastElementChild !== form) {
          var focused = self.shadowRoot.activeElement;
          area.appendChild(form);
          if (focused && form.contains(focused)) focused.focus({ preventScroll: true });
        }
        // Echter Boden gefragt: kein stehengebliebener Abstandshalter einer vorigen
        // Bot-Antwort soll vor dem tatsächlichen Ende noch Leerraum zeigen.
        self.collapseScrollSpacer();
        // CSS smooth kann am iPhone mehrere Frames hinter neuen Inhalten zurückbleiben.
        if (form && area.contains(form)) {
          area.scrollTo({ top: area.scrollHeight, behavior: 'instant' });
        } else {
          area.scrollTop = area.scrollHeight;
        }
        self._ruheUnten = 0;
        if (self.updateScrollFade) self.updateScrollFade();
      });
    }

    /* Bot-Nachricht: nach unten scrollen, aber nie über ihren Anfang hinaus. Sonst rutscht der
       Anfang langer Antworten (Begrüßung am iPhone) unter die Kopfzeile (WebKit-E2E 29.10.2026).
       Nach prefill (Produktkarte, Service-Knopf) bleibt die kurze Frage-Blase darüber sichtbar,
       weil der Besucher sonst nicht sieht, was in seinem Namen gefragt wurde (design-auge
       19.12.2026); getippte Fragen bleiben unverändert. */
    scrollToMessageStart(el) {
      var self = this;
      var area = this.$messagesArea;
      requestAnimationFrame(function() {
        if (self._activeContactForm && area.contains(self._activeContactForm)) {
          self.collapseScrollSpacer();
          self.scrollToBottom();
          return;
        }
        // Abstandshalter zuerst stumm auf 0, sonst zaehlt sein Rest vom letzten Mal in
        // "scrollHeight" mit und verfaelscht die folgende Messung.
        self.collapseScrollSpacer();
        // Kein Mini-Polster mehr vor der neuen Nachricht (war -12): Reißt die Leiste
        // "Direkt Termin sichern" gerade erst wieder auf (Raphael 09.12.2026, ab der
        // zweiten freien Antwort), zeigte das Polster sonst noch das Ende der
        // vorherigen Nachricht direkt unter der Leiste an - wirkte abgeschnitten.
        // Frage-Anker (19.12.2026): nach prefill bleibt die kurze Frage-Blase über der Antwort sichtbar.
        var anker = el, vorher = el.previousElementSibling;
        if (vorher && vorher === self._frageAnkerEl) {
          self._frageAnkerEl = null;
          if (vorher.getBoundingClientRect().height <= area.clientHeight * 0.5) anker = vorher;
        } else if (vorher && vorher === self._botAnkerEl) {
          // Anfang der vorigen Bot-Nachricht hat immer Vorrang (aufnahme_start -> Produktfrage,
          // aufnahme_zwischenzahl -> plz-Feld): anders als beim Frage-Anker keine Höhen-Schwelle,
          // sonst würde die (oft dreiabsätzige) Zwischenzahl-Nachricht die Bedingung reißen und
          // genau der Fall zurückkommen, den dieser Anker beheben soll.
          self._botAnkerEl = null;
          anker = vorher;
          // Befund 2 (Aufnahme-Zustand seitenkontext-1221, 22.12.2026): Eine Aufnahme-
          // Freitextkarte (Label/Feld/Grund/Weiter) muss immer ganz ohne Scrollen zu sehen
          // sein, sonst kommt der Besucher nicht weiter. Passt die vorige Bot-Nachricht UND
          // die komplette Karte bis zum Ende des Weiter-Knopfs nicht gemeinsam in eine
          // Sichthöhe, gewinnt die Karte: der Anker bleibt bei ihrem eigenen Anfang (el),
          // die vorige Nachricht darf dafür nach oben aus dem Bild wandern. Options- und
          // Foto-Schritte haben keinen .intake-freitext-btn und bleiben unverändert.
          var weiterBtn = el.querySelector && el.querySelector('.intake-freitext-btn');
          if (weiterBtn) {
            var vorherHoehe = vorher.getBoundingClientRect().height;
            var kartenHoeheBisWeiter = weiterBtn.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
            if (vorherHoehe + kartenHoeheBisWeiter > area.clientHeight) anker = el;
          }
        }
        var start = anker.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
        // 12px Luft über der verankerten Frage, sonst klebt sie an der Kopfzeile (design-auge 20.12.).
        if (anker !== el) start = Math.max(0, start - 12);
        // ROLLOMAX-SCROLL-SPACER-1209 (ChatGPT-Muster, Hauptagent 09.12.2026, Restbefund 2):
        // Reicht der Inhalt nicht bis "start" plus eine volle Sichthöhe, fehlte bisher am
        // Scroll-Maximum ("bottom") genau dieser Rest - der Anfang der neuen Antwort war
        // nicht erreichbar, stattdessen blieb der Rest der VORHERIGEN Nachricht oben
        // angeschnitten stehen. Statt zu klemmen: Abstandshalter einfügen, damit "start"
        // immer erreichbar ist. Die neue Antwort steht dann oben bündig, darunter Leerraum
        // (wie ChatGPT), nie mehr ein abgeschnittener Rest.
        var fehlend = (start + area.clientHeight) - area.scrollHeight;
        // Ist der Verlauf kuerzer als die Flaeche, meldet scrollHeight die Flaechenhoehe statt der
        // Inhaltshoehe; die Rechnung oben fehlt dann genau um diese Differenz (Handy 20.12.2026:
        // 66 px, Frage stand 78 statt 12 px unter dem Kopf). Dann das Inhaltsende direkt am
        // Abstandshalter messen (Hoehe 0, am Ende des Verlaufs), unabhaengig von der Klemmung.
        if (area.scrollHeight <= area.clientHeight) {
          self.growScrollSpacer(el, 0);
          var sp = self.$scrollSpacer;
          if (sp && sp.parentNode === area && sp.getBoundingClientRect) {
            var inhaltsEnde = sp.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
            fehlend = (start + area.clientHeight) - inhaltsEnde;
          }
          if (fehlend <= 0) self.collapseScrollSpacer();
        }
        if (fehlend > 0) {
          self.growScrollSpacer(el, fehlend);
        }
        var bottom = area.scrollHeight - area.clientHeight;
        var ziel = Math.max(0, Math.min(bottom, start));
        // Methoden optional aufrufen: der Node-Test-Harness lädt nur ausgewählte Methoden.
        if (self.knopfStreifenUnten) {
          // Ruhelage ohne Smooth-Animation setzen: der Scroll-Wächter unten vergleicht mit ihr.
          var altVerhalten = area.style.scrollBehavior;
          area.style.scrollBehavior = 'auto';
          area.scrollTop = ziel;
          self._ruhePos = area.scrollTop;
          area.style.scrollBehavior = altVerhalten;
          self._ruheUnten = self.knopfStreifenUnten(self._ruhePos);
        } else {
          area.scrollTop = ziel;
        }
        if (self.updateScrollFade) self.updateScrollFade();
      });
    }

    /* ROLLOMAX-KNOPFREIHE-20261123: Steht eine lange Antwort am Anfang (Regel 29.10.), schnitt der
       untere Rand am Handy die Rückruf-Knöpfe an: nur die oberen 12-17px sichtbar, leere rote
       Umrisse ohne Text. Die Ruhelage bleibt am Antwortanfang; ist ein Knopf unten angeschnitten,
       wird genau dieser Streifen ausgeblendet (weiß, kein Verlauf über Text), bis der Nutzer
       scrollt. Rückgabe: Höhe des Streifens in px, 0 wenn nichts angeschnitten ist. */
    knopfStreifenUnten(pos) {
      var area = this.$messagesArea;
      var ar = area.getBoundingClientRect();
      var h = area.clientHeight;
      var basis = area.scrollTop;
      var unten = pos + h;
      var streifen = 0;
      Array.prototype.forEach.call(area.querySelectorAll('button, a'), function(b) {
        var r = b.getBoundingClientRect();
        if (r.height <= 0 || r.width <= 0) return;
        var top = r.top - ar.top + basis, bot = r.bottom - ar.top + basis;
        if (top < unten - 0.5 && bot > unten + 0.5) streifen = Math.max(streifen, unten - top + 2);
      });
      return streifen > 0 && streifen < h / 3 ? Math.ceil(streifen) : 0;
    }

    /* Ausblend-Streifen unten (nur in Ruhelage) und weicher Auslauf der wischbaren Knopfzeile. */
    updateScrollFade() {
      var area = this.$messagesArea;
      if (!area) return;
      var self = this;
      requestAnimationFrame(function() {
        var unten = self._ruheUnten > 0 ? self._ruheUnten : 0;
        var maske = unten ? 'linear-gradient(to bottom, #000 calc(100% - ' + unten + 'px), transparent calc(100% - ' + unten + 'px))' : '';
        area.style.webkitMaskImage = maske;
        area.style.maskImage = maske;
        area.setAttribute('data-ruhe-unten', String(unten));
        var sa = self.$suggestedActions;
        if (sa) {
          var rechts = sa.scrollWidth - sa.clientWidth - sa.scrollLeft > 2;
          sa.classList.toggle('mehr-rechts', rechts);
        }
      });
    }

    playNotificationSound() {
      if (!this._soundEnabled) return;
      try {
        if (!this._audio) {
          this._audio = new Audio(NOTIFICATION_SOUND);
          this._audio.volume = 0.3;
        }
        this._audio.currentTime = 0;
        this._audio.play().catch(function() {});
      } catch(e) {}
    }

    /* ── Typing indicator ───────────────────────────────────────────── */
    showTypingIndicator() {
      if (this._typingEl) return;
      var el = document.createElement('div');
      el.className = 'typing-indicator';
      el.innerHTML = '<span class="typing-text">RolloMax tippt</span><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
      this._typingEl = el;
      this.appendMessageElement(el);
      this.scrollToBottom();
    }

    hideTypingIndicator() {
      if (this._typingEl) {
        this._typingEl.remove();
        this._typingEl = null;
      }
    }

    /* ── Kontaktabsicht erkennen (nur fürs Filtern von Bot-Knöpfen, nicht für
       Produkt-/Themen-Chips wie "Lamellendach" oder "Förderung") ────────── */
    isContactIntentAction(text) {
      return /aufma(ß|ss)|beratungstermin|termin\s*(buchen|sichern|vereinbaren)|r(ü|u)ckruf|anrufen|kontaktdaten|per\s*mail|e-?mail\s*schreiben/i.test(text || '');
    }

    /* ── Suggested actions ──────────────────────────────────────────── */
    renderSuggestedActions(actions, sourceType) {
      var self = this;
      var sType = sourceType || 'suggested_action';
      this.$suggestedActions.innerHTML = '';
      // design-auge-r4 Fund 1, 22.12.2026: renderStartChips() setzt oben die Klasse
      // 'start-chips' (Zwei-Spalten-Raster), renderSuggestedActions hat sie nie wieder
      // entfernt. Jede spaetere Antwort-Knopfzeile erbte so das feste Raster und die
      // .suggested-btn-Pille lief ohne Umbruch in die Nachbarspalte ("Kostenlose
      // Beratung anfragen" in "Förderung prüfen"). Klasse hier wieder abraeumen, damit
      // .suggested-actions auf die eigene flex-Zeile zurueckfaellt.
      this.$suggestedActions.classList.remove('start-chips');
      // Vom Bot gelieferte Knöpfe mit Kontaktabsicht ("Kostenloses Aufmass
      // anfragen", "Beratungstermin vereinbaren" u.ä.) konkurrieren mit der
      // Rückruf-Leiste unten und fallen weg, Plan rollomax-chat-turbo-2026-11-07.
      var filtered = (actions || []).filter(function(a) { return !self.isContactIntentAction(a); });
      if (filtered.length === 0) {
        this.$suggestedActions.classList.add('hidden');
        return;
      }
      filtered.forEach(function(action) {
        var btn = document.createElement('button');
        btn.className = 'suggested-btn';
        btn.textContent = action;
        btn.addEventListener('click', function() {
          self.$suggestedActions.classList.add('hidden');
          self.handleSend(action, sType);
        });
        self.$suggestedActions.appendChild(btn);
      });
      this.$suggestedActions.classList.remove('hidden');
      this.$suggestedActions.scrollLeft = 0;
      this.updateScrollFade();
      // design-auge-r4 Fund 2, 22.12.2026: die Knopfzeile liegt ausserhalb von
      // #messages-area und nimmt beim Einblenden eigene Hoehe weg; scrollToBottom()
      // aus addMessage() lief vorher, bevor diese Zeile stand, darum halbierte sich
      // die letzte Antwortzeile hinter den Knoepfen. Nach dem Einblenden erneut ans
      // Ende scrollen.
      this.scrollToBottom();
    }

    /* ── Startknöpfe (Chips, Texte aus TEXTE_V2) ─────────────────────── */
    renderStartChips() {
      var self = this;
      var texts = TEXTE_V2.start_knoepfe || [];
      this.$suggestedActions.innerHTML = '';
      this.$suggestedActions.classList.add('start-chips');
      texts.forEach(function(text) {
        var btn = document.createElement('button');
        btn.className = 'start-chip';
        btn.type = 'button';
        btn.textContent = text;
        btn.addEventListener('click', function() {
          self.startKnopfAuslösen(text, '');
        });
        self.$suggestedActions.appendChild(btn);
      });
      this.$suggestedActions.classList.remove('hidden');
    }

    /* Startknopf auslösen, aus dem Chat (quelle '') oder vor dem Öffnen von der Website
       (quelle 'vorab', Paket D 20.12.2026). value trägt die Quelle als Präfix, damit die
       Nachmessung Vorab-Knöpfe von Knöpfen im offenen Chat trennt. */
    startKnopfAuslösen(text, quelle) {
      var texts = TEXTE_V2.start_knoepfe || [];
      if (!text || texts.indexOf(text) === -1) return false;
      this.$suggestedActions.classList.add('hidden');
      this.trackEvent('quick_reply', { value: (quelle ? quelle + ':' : '') + text });
      var knownProdukt = produktFromStartKnopf(text);
      // Hauptstartknopf (texts[0], "Preis für meine Fenster"): ohne explizites Produkt
      // aus dem Knopftext selbst übernimmt der Seitenkontext (Raphael 21.12.2026,
      // Ausnahme: eine Produktkarte mit explizitem Produkt gewinnt immer, siehe oben).
      // Andere Startknöpfe (z. B. "Förderung") bleiben unberührt und laufen weiter über
      // handleSend, auch wenn die Seite zufällig ein Produkt zeigt.
      var istHauptStartKnopf = (text === texts[0]);
      if (!knownProdukt && istHauptStartKnopf) {
        var seitenWert = ermittleSeitenkontextProdukt(window.location.pathname, getSuchbegriff());
        if (seitenWert) {
          knownProdukt = produktOptionByWert(seitenWert);
          if (knownProdukt) this.trackEvent('seitenkontext_start', { step: 'seitenkontext_start', value: seitenWert });
        }
      }
      if (istHauptStartKnopf || knownProdukt) {
        this.startIntake(knownProdukt, text);
      } else {
        this.handleSend(text, 'quick_reply');
      }
      return true;
    }

    apiStartKnopf(text) {
      var texts = TEXTE_V2.start_knoepfe || [];
      if (!text || texts.indexOf(text) === -1) return false;
      this.apiOpen();
      // Wie apiPrefill: greift der handleSend-Pfad, bleibt die Besucherfrage ueber der Antwort sichtbar.
      // Im Aufnahme-Pfad entsteht keine Besucherblase, daher den Merker danach immer zuruecksetzen.
      this._frageAnkerNaechste = true;
      var ok = this.startKnopfAuslösen(text, 'vorab');
      this._frageAnkerNaechste = false;
      return ok;
    }

    /* ── window.RolloMaxChat.startAufnahme(produktKey) (Raphael 21.12.2026): öffnet
       den Chat und startet die Aufnahme direkt, unabhängig von den Startknöpfen. Reihen-
       folge: explizit übergebener produktKey > Seitenkontext/Suchbegriff > normale
       Produkt-Frage. ── */
    apiStartAufnahme(produktKey) {
      this.apiOpen();
      this._frageAnkerNaechste = true;
      var knownProdukt = produktKey ? produktOptionByWert(String(produktKey)) : null;
      if (!knownProdukt) {
        var seitenWert = ermittleSeitenkontextProdukt(window.location.pathname, getSuchbegriff());
        if (seitenWert) knownProdukt = produktOptionByWert(seitenWert);
      }
      if (knownProdukt) this.trackEvent('seitenkontext_start', { step: 'seitenkontext_start', value: knownProdukt.wert });
      this.startIntake(knownProdukt);
      this._frageAnkerNaechste = false;
      return true;
    }

    /* ── Aufnahme (Plan 2 Task 5, Reihenfolge aus Bass-Antwort Block 4) ──
       F3a: knownProdukt ({wert, text}) kommt vom Startknopf (z. B. "Markise")
       und ueberspringt die Produkt-Frage, die sonst immer gestellt wurde.
       getippterText (Zusatzbefund 3, 22.12.2026): der tatsaechlich angetippte Knopftext
       (z. B. "Preis für meine Fenster"), falls startIntake ueber einen Klick kam. Nur in
       Variante 'keine' relevant: knownProdukt kann vom Seitenkontext stammen, nicht vom
       Knopf selbst, dann darf die Besuchernachricht nicht den Produktnamen zeigen, den
       niemand angetippt hat. startAufnahme() ohne Klick uebergibt nichts und behaelt den
       bisherigen Produktnamen-Fallback. ── */
    startIntake(knownProdukt, getippterText) {
      if (this.variant === 'keine') {
        this.handleSend(getippterText || (knownProdukt ? knownProdukt.text : TEXTE_V2.start_knoepfe[0]), 'quick_reply');
        return;
      }
      // Befund 2 (Aufnahme-Zustand seitenkontext-1221, 22.12.2026): startKnopfAuslösen()
      // blendete die Start-Chips schon vor dem Aufruf hier aus, apiStartAufnahme() (der
      // Pfad von window.RolloMaxChat.startAufnahme(), z. B. ein Seiten-Button) tat das nie -
      // die alten Chips blieben waehrend der ganzen Aufnahme sichtbar und nahmen dem
      // Nachrichtenbereich genau die Hoehe weg, die Label/Feld/Grund/Weiter am Handy ohne
      // Scrollen brauchen. Hier an der gemeinsamen Stelle beider Aufrufer ausblenden.
      this.$suggestedActions.classList.add('hidden');
      this._intake = { steps: buildIntakeSteps(this.variant, !!knownProdukt, knownProdukt && knownProdukt.wert), index: 0, data: {}, produktLabel: '' };
      // Reset für den Doppel-PLZ-Schutz (QA-FAIL ae14930, Fund 3): je Aufnahme neu,
      // sonst würde eine zweite Aufnahme in derselben Sitzung den plz-Schritt fälschlich
      // stumm schalten.
      this._plzBereitsGefragt = false;
      if (knownProdukt) {
        this._intake.data.produkt = knownProdukt.wert;
        this._intake.produktLabel = knownProdukt.text;
      }
      // Bot-Anker (QA-Browserlauf 21.12.2026): renderIntakeStep() haengt die Produkt-Frage
      // synchron direkt danach an; ohne Anker scrollt der Start-Text (Text 1) weg.
      this._botAnkerNaechste = true;
      // design-auge-r2 Fund 8: Start-Text haengt synchron mit der Produkt-Frage direkt
      // darunter zusammen (eine Gruppe) - keine eigene Uhrzeit, keine Bewertung.
      this.addMessage(TEXTE_V2.aufnahme_start, 'bot', { keineZeit: true, keineBewertung: true });
      this._botAnkerNaechste = false;
      this.renderIntakeStep();
    }

    renderIntakeStep() {
      var intake = this._intake;
      if (!intake) return;
      if (intake.index >= intake.steps.length) {
        this.finishIntake();
        return;
      }
      var step = intake.steps[intake.index];
      this.trackEvent('step_reached', { step: step, value: this.variant });
      var questionText = TEXTE_V2['aufnahme_' + step] || '';
      if (step === 'masse' && istFlaechenProdukt(intake.data.produkt) && TEXTE_V2.aufnahme_masse_ueberdachung) {
        questionText = TEXTE_V2.aufnahme_masse_ueberdachung;
      }
      // Doppel-PLZ-Schutz (QA-FAIL ae14930, Fund 3): aufnahme_zwischenzahl hat die PLZ
      // gerade erst erfragt (dritter Absatz, Text-Go ccc-1220-antwort.md) - hier nur noch
      // das Eingabefeld zeigen, nicht den Fragetext ein zweites Mal.
      if (step === 'plz' && this._plzBereitsGefragt) {
        questionText = '';
      }
      this.addMessage(questionText, 'bot', { intakeStep: step });
    }

    createIntakeCard(step) {
      var self = this;
      var intake = this._intake;
      var wrap = document.createElement('div');
      wrap.className = 'intake-card';

      if (intake) {
        var progress = document.createElement('p');
        progress.className = 'intake-progress';
        progress.textContent = (intake.index + 1) + ' von ' + intake.steps.length;
        wrap.appendChild(progress);
      }

      if (step === 'masse') {
        var details = document.createElement('details');
        details.className = 'messhilfe-details';
        var summary = document.createElement('summary');
        summary.textContent = 'Wie messe ich?';
        var text = document.createElement('p');
        text.className = 'messhilfe-text';
        text.textContent = TEXTE_V2.messhilfe || '';
        details.appendChild(summary);
        details.appendChild(text);
        details.addEventListener('toggle', function() {
          if (details.open) self.scrollToBottom();
        });
        wrap.appendChild(details);
      }

      var options = TEXTE_V2.optionen && TEXTE_V2.optionen[step];
      if (options && options.length) {
        var optWrap = document.createElement('div');
        optWrap.className = 'intake-options';
        options.forEach(function(opt) {
          var btn = document.createElement('button');
          btn.className = 'intake-option-btn';
          btn.type = 'button';
          btn.textContent = opt.text;
          btn.addEventListener('click', function() {
            // Reihe sofort sperren: WebKit hielt gewählte Chips sonst aktiv,
            // ein zweiter Antippversuch löste einen zweiten Schritt aus (iPhone-E2E 29.10.2026).
            if (optWrap.classList.contains('is-answered')) return;
            optWrap.classList.add('is-answered');
            Array.prototype.forEach.call(optWrap.querySelectorAll('.intake-option-btn'), function(b) {
              b.disabled = true;
            });
            btn.classList.add('selected');
            self.answerIntakeStep(step, opt.wert, opt.text);
          });
          optWrap.appendChild(btn);
        });
        wrap.appendChild(optWrap);
        return wrap;
      }

      if (step === 'fotos') {
        var fotoWrap = document.createElement('div');
        fotoWrap.className = 'intake-options';
        var uploadBtn = document.createElement('button');
        uploadBtn.className = 'intake-option-btn';
        uploadBtn.type = 'button';
        uploadBtn.textContent = 'Foto hochladen';
        uploadBtn.addEventListener('click', function() {
          if (self.$uploadInput) self.$uploadInput.click();
        });
        var weiterBtn = document.createElement('button');
        weiterBtn.className = 'intake-option-btn';
        weiterBtn.type = 'button';
        weiterBtn.textContent = 'Weiter';
        weiterBtn.addEventListener('click', function() {
          if (fotoWrap.classList.contains('is-answered')) return;
          fotoWrap.classList.add('is-answered');
          uploadBtn.disabled = true;
          weiterBtn.disabled = true;
          weiterBtn.classList.add('selected');
          self.answerIntakeStep(step, 'weiter', 'Weiter');
        });
        fotoWrap.appendChild(uploadBtn);
        fotoWrap.appendChild(weiterBtn);
        wrap.appendChild(fotoWrap);
        return wrap;
      }

      // Freitext-Schritte (anzahl+masse zusammen, plz) mit "Weiß ich nicht"-Ausweg
      var istFlaechenEingabe = !!(intake && intake.data && (intake.data.produkt === 'ueberdachung' || intake.data.produkt === 'markise'));

      // Feld-Beschriftung (Raphael 21.12.2026): eigenes <label for> über dem Feld, darunter
      // optional eine Grundzeile; Platzhalter und Überspringen-Link mit Rückfall auf den
      // bisherigen Literal-Text, solange CCC noch keinen Wortlaut freigegeben hat.
      this._intakeFeldSeq = (this._intakeFeldSeq || 0) + 1;
      var feldId = 'rm-intake-feld-' + this._intakeFeldSeq;
      var labelSchluessel = step === 'plz' ? 'feld_plz_label'
        : istFlaechenEingabe ? 'feld_masse_ueberdachung_label' : 'feld_masse_label';
      var labelText = TEXTE_V2[labelSchluessel] || '';
      if (labelText) {
        var labelEl = document.createElement('label');
        labelEl.className = 'intake-feld-label';
        // htmlFor statt setAttribute('for', ...): gleiche reflektierte for-Eigenschaft,
        // tests/test_rollomax_widget_v2.py zieht createIntakeCard isoliert mit einem
        // Mini-DOM ohne setAttribute (siehe _scroll_harness, nicht aenderbar).
        labelEl.htmlFor = feldId;
        labelEl.textContent = labelText;
        wrap.appendChild(labelEl);
      }
      var grundSchluessel = step === 'plz' ? 'feld_plz_grund' : 'feld_masse_grund';
      var grundText = TEXTE_V2[grundSchluessel] || '';
      var grundId = feldId + '-grund';

      // Reihenfolge am Handy (Text-Go 21.12.2026, Empfehlung ccc-1221-feldtexte-antwort.md):
      // Beschriftung, Eingabefeld mit Beispiel, Grund, Weiter, [nur masse] Fotohinweis,
      // Foto hochladen, Überspringen. Die Beschriftung ist schon oben angehängt, Grund
      // folgt erst nach dem Eingabefeld (Reihenfolge 2 vor 3).
      var freiWrap = document.createElement('div');
      freiWrap.className = 'intake-freitext';
      var input = document.createElement('input');
      input.type = 'text';
      input.id = feldId;
      // ariaLabel/ariaDescribedBy statt setAttribute(...): gleiche reflektierte ARIA-
      // Eigenschaften (gleicher Grund wie bei htmlFor oben).
      if (labelText) input.ariaLabel = labelText;
      if (grundText) input.ariaDescribedBy = grundId;
      var placeholderSchluessel = step === 'plz' ? 'feld_plz_beispiel'
        : istFlaechenEingabe ? 'feld_masse_ueberdachung_beispiel' : 'feld_masse_beispiel';
      var placeholderFallback = step === 'plz' ? 'z. B. 1190'
        : istFlaechenEingabe ? 'z. B. 6 × 3,5 m'
        : 'z. B. 3 Stück, ca. 120 x 140 cm';
      input.placeholder = TEXTE_V2[placeholderSchluessel] || placeholderFallback;
      freiWrap.appendChild(input);
      wrap.appendChild(freiWrap);

      if (grundText) {
        var grundEl = document.createElement('p');
        grundEl.className = 'intake-feld-grund';
        grundEl.id = grundId;
        grundEl.textContent = grundText;
        wrap.appendChild(grundEl);
      }

      var sendBtn = document.createElement('button');
      sendBtn.className = 'intake-freitext-btn intake-freitext-btn-block';
      sendBtn.type = 'button';
      sendBtn.textContent = 'Weiter';
      wrap.appendChild(sendBtn);

      var answered = false;
      var lockFreitextRow = function() {
        answered = true;
        input.disabled = true;
        sendBtn.disabled = true;
        skipBtn.disabled = true;
      };
      var submit = function() {
        if (answered) return;
        var val = input.value.trim();
        if (!val) return;
        lockFreitextRow();
        self.answerIntakeStep(step, val, val);
      };
      sendBtn.addEventListener('click', submit);
      input.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });

      // Foto statt Maße (nur im masse-Schritt, Raphael 21.12.2026): ersetzt die Texteingabe
      // durch den bestehenden Foto-Upload ($uploadInput); uploadImage() markiert den
      // Schritt bei Erfolg als beantwortet. Eigener Wortlaut für Fenster vs. Überdachung/
      // Markise (Text-Go ccc-1221-feldtexte-antwort.md); ohne Wortlaut rendert nichts.
      if (step === 'masse') {
        var fotoHinweisSchluessel = istFlaechenEingabe ? 'foto_statt_masse_hinweis_ueberdachung' : 'foto_statt_masse_hinweis';
        var fotoHinweisText = TEXTE_V2[fotoHinweisSchluessel] || '';
        if (fotoHinweisText) {
          var fotoHinweis = document.createElement('p');
          fotoHinweis.className = 'foto-statt-masse-hinweis';
          fotoHinweis.textContent = fotoHinweisText;
          wrap.appendChild(fotoHinweis);
        }
        var fotoKnopfSchluessel = istFlaechenEingabe ? 'foto_statt_masse_knopf_ueberdachung' : 'foto_statt_masse_knopf';
        var fotoKnopfText = TEXTE_V2[fotoKnopfSchluessel] || '';
        if (fotoKnopfText) {
          var fotoKnopf = document.createElement('button');
          fotoKnopf.className = 'foto-statt-masse-knopf';
          fotoKnopf.type = 'button';
          fotoKnopf.textContent = fotoKnopfText;
          fotoKnopf.addEventListener('click', function() {
            self._intakeFotoErsatzWarten = true;
            if (self.$uploadInput) self.$uploadInput.click();
          });
          wrap.appendChild(fotoKnopf);
        }
      }

      var skipBtn = document.createElement('button');
      skipBtn.className = 'intake-skip-btn';
      skipBtn.type = 'button';
      var skipSchluessel = step === 'plz' ? 'feld_ueberspringen_plz' : 'feld_ueberspringen_masse';
      skipBtn.textContent = TEXTE_V2[skipSchluessel] || 'Weiß ich nicht';
      skipBtn.addEventListener('click', function() {
        if (answered) return;
        lockFreitextRow();
        self.answerIntakeStep(step, 'unbekannt', 'Weiß ich nicht');
      });
      wrap.appendChild(skipBtn);

      return wrap;
    }

    answerIntakeStep(step, value, label) {
      if (!this._intake) return;
      this._intake.data[step] = value;
      if (step === 'produkt') {
        this._intake.produktLabel = label;
        // Befestigung (Raphael 21.12.2026, Text-Go ccc-1221-feldtexte-antwort.md): bei
        // Flächenprodukten erst jetzt bekannt, wenn die Produkt-Frage selbst lief;
        // buildIntakeSteps() hat den Schritt sonst (Startknopf/Seitenkontext) schon beim
        // Start eingeplant.
        if (istFlaechenProdukt(value) && this._intake.steps.indexOf('befestigung') === -1) {
          this._intake.steps.splice(this._intake.steps.indexOf('masse') + 1, 0, 'befestigung');
        }
      }
      this._lastActivityTime = Date.now();
      this.addMessage(label, 'user');
      this._intake.index += 1;

      // chat_intake-Spalte heißt masse_text, der UI-Schritt masse (tools/rollomax_chat_intake_workflow.py
      // ALLOWED_INTAKE_FIELDS); alle übrigen Schritte heißen wie die Spalte.
      var feld = step === 'masse' ? 'masse_text' : step;
      var werte = {};
      werte[feld] = value;
      this.sendIntakeStep(step, werte);

      if (step === 'befestigung') {
        // Zusammenfassung/Lead zeigen die Befestigung an Anzahl und Maße angehängt
        // (Text-Go 21.12.2026, z. B. "6 × 3,5 m, an der Hauswand"); masse_text ist in
        // ALLOWED_INTAKE_FIELDS schon erlaubt, braucht also keine Backend-Änderung.
        this._intake.data.masse = this._intake.data.masse ? (this._intake.data.masse + ', ' + label) : label;
        this.sendIntakeStep('masse', { masse_text: this._intake.data.masse });
      }

      if (step === 'masse' || step === 'befestigung') {
        this.weiterNachMasseSchritt();
        return;
      }
      this.renderIntakeStep();
    }

    /* Nach "masse" oder (Flächenprodukte) "befestigung" weiter: die Zwischenzahl
       (Richtwert + PLZ-Frage statt des sonst folgenden eigenen plz-Fragetexts) erscheint
       erst, wenn der nächste Schritt wirklich "plz" ist - sonst normal weiter (z. B. zur
       Befestigungsfrage nach den Maßen). */
    weiterNachMasseSchritt() {
      if (this._intake && this._intake.steps[this._intake.index] === 'plz') {
        this.maybeShowZwischenzahl();
      } else {
        this.renderIntakeStep();
      }
    }

    /* ── Aufnahme-Schritt an den Server melden (Befund P261029-e19e): fire-and-
       forget wie trackEvent/submitFeedback, ein Fehler darf den Chat nie blockieren.
       Body-Form und Feldnamen aus tools/rollomax_chat_intake_workflow.py (Allowlist
       der Spalten, validate_intake_code). ───────────────────────────────────── */
    sendIntakeStep(schritt, werte) {
      if (!this.sessionId) return;
      // Solange ein Formular-Chat aktiv ist (formularAktiv: nicht beendet, Deckel nicht
      // überschritten, Task 9), trägt jede Intake-Anfrage seine submission_id und
      // variant 'formular'; sonst bleibt der Body unverändert wie heute.
      var formular = (this._formular && formularAktiv(this._formular)) ? this._formular : null;
      var body = {
        session_id: this.sessionId,
        variant: formular ? 'formular' : (this.variant || null),
        schritt: schritt,
        werte: werte || {}
      };
      if (formular) {
        body.formular_submission_id = formular.submissionId;
      }
      var anfrage = fetch(this.apiUrl + '/webhook/intake', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Widget-Token': this.token
        },
        body: JSON.stringify(body)
      });
      if (formular) {
        var self = this;
        anfrage = anfrage.then(function(resp) {
          return resp.json().catch(function() { return null; });
        }).then(function(antwort) {
          self.formularIntakeAntwort(formular, antwort);
        });
      }
      anfrage.catch(function(err) { console.warn('Intake send failed:', err); });
    }

    maybeShowZwischenzahl() {
      var produktWert = this._intake.data.produkt;
      var richtwert = TEXTE_V2.richtwerte && TEXTE_V2.richtwerte[produktWert];
      if (richtwert) {
        var produktLabel = this._intake.produktLabel || produktWert || '';
        var text = (TEXTE_V2.aufnahme_zwischenzahl || '')
          .replace('{produkt}', produktLabel)
          .replace('{richtwert}', richtwert);
        // Bot-Anker (QA-Browserlauf 21.12.2026): renderIntakeStep() haengt den plz-Schritt
        // synchron direkt danach an; ohne Anker scrollt die Zwischenzahl-Nachricht weg.
        this._botAnkerNaechste = true;
        // design-auge-r2 Fund 8: Zwischenzahl ist eine Aufnahme-Zwischenantwort, keine
        // freie KI-Antwort - keine Bewertung (eigene Uhrzeit bleibt, die folgende PLZ-
        // Karte hat hier keinen eigenen Text/Zeit-Block, kein Duplikat).
        this.addMessage(text, 'bot', { showContact: true, keineBewertung: true });
        this._botAnkerNaechste = false;
        this._plzBereitsGefragt = true;
      }
      this.renderIntakeStep();
    }

    finishIntake() {
      // Schnappschuss vor dem Null-Setzen (CCC-Lauf 20.12.2026, Register P261221-872d):
      // die Zusammenfassung nach Lead-/Mail-/Rückruf-Abschluss braucht Produkt, Maße und
      // PLZ noch, obwohl diese Methode this._intake direkt danach leert.
      this._intakeSummary = {
        produkt: this._intake.produktLabel || this._intake.data.produkt || '',
        masse: this._intake.data.masse || '',
        plz: this._intake.data.plz || ''
      };
      // design-auge-r2 Fund 8: Kontaktfrage-Text ist Teil der gefuehrten Aufnahme, keine
      // freie KI-Antwort - keine Bewertung.
      this.addMessage(TEXTE_V2.aufnahme_kontaktfrage || TEXTE_V2.aufnahme_danke, 'bot', { keineBewertung: true });
      this.showKontaktfrageKnoepfe();
      this._intake = null;
    }

    /* ── Drei-Knöpfe-Leiste nach der Aufnahme (RV1-Text 5, CCC-Lauf 20.12.2026,
       Register P261221-872d): ersetzt an genau dieser Stelle die sonst übliche
       showCallbackBar()-Einzelleiste ("Rückruf anfordern") durch Mail/Rückruf/Termin
       nebeneinander, unabhängig vom bisherigen Leisten-Zustand (die Zwischenzahl-
       Nachricht kann die Leiste schon als Einzelknopf gezeigt haben). ────────── */
    showKontaktfrageKnoepfe() {
      var self = this;
      if (this.$bookingCta) this.$bookingCta.classList.remove('hidden');
      if (!this.$callbackBar) return;
      this._callbackBarState = 'button';
      this._callbackBarWithTermin = true;
      this.$callbackBar.innerHTML = '';
      this.$callbackBar.classList.remove('hidden');

      var row = document.createElement('div');
      row.className = 'callback-bar-choice';

      var mailBtn = document.createElement('button');
      mailBtn.type = 'button';
      mailBtn.className = 'callback-bar-btn';
      mailBtn.textContent = TEXTE_V2.kontaktfrage_mail_knopf || 'Per Mail';
      mailBtn.addEventListener('click', function() {
        self.trackEvent('mail_offer_click');
        self.renderCallbackBarForm('mail_angebot');
      });
      row.appendChild(mailBtn);

      var rueckrufBtn = document.createElement('button');
      rueckrufBtn.type = 'button';
      rueckrufBtn.className = 'callback-bar-btn';
      rueckrufBtn.textContent = TEXTE_V2.kontaktfrage_rueckruf_knopf || 'Per Rückruf';
      rueckrufBtn.addEventListener('click', function() {
        self.trackEvent('callback_click');
        self.renderCallbackBarForm('rueckruf');
      });
      row.appendChild(rueckrufBtn);

      var terminBtn = document.createElement('button');
      terminBtn.type = 'button';
      terminBtn.className = 'callback-bar-btn';
      terminBtn.textContent = TEXTE_V2.termin_knopf || 'Termin im Schauraum';
      terminBtn.addEventListener('click', function() {
        self.trackEvent('booking_click', { source: 'aufnahme' });
        self.openBookingModal();
      });
      row.appendChild(terminBtn);

      this.$callbackBar.appendChild(row);
    }

    /* ── Aktueller Aufnahmestand (QA-FAIL ae14930, Fund 1, Register P261221-872d):
       liest live aus this._intake.data, solange die Aufnahme noch läuft (z. B. Kontakt
       über die Einzelknopf-Leiste vor der PLZ-Frage schon mit Produkt+Maße), fällt nach
       finishIntake() auf den dort gesicherten Schnappschuss _intakeSummary zurück.
       Sentinel 'unbekannt' (Weiß-ich-nicht-Knopf) zählt wie leer (Fund 2). ────────── */
    aktuelleAufnahmeWerte() {
      var roh = this._intake
        ? {
            produkt: this._intake.produktLabel || this._intake.data.produkt || '',
            masse: this._intake.data.masse || '',
            plz: this._intake.data.plz || ''
          }
        : (this._intakeSummary || {});
      var ohneSentinel = function(wert) { return wert === 'unbekannt' ? '' : wert; };
      return {
        produkt: ohneSentinel(roh.produkt || ''),
        masse: ohneSentinel(roh.masse || ''),
        plz: ohneSentinel(roh.plz || '')
      };
    }

    /* ── Zusammenfassung nach erfolgreich abgeschickter Anfrage (Lead-, Mail- und
       Rückruf-Weg, CCC-Lauf 20.12.2026, Register P261221-872d): baut aus dem
       dreiteiligen TEXTE_V2.aufnahme_zusammenfassung-Block (Einleitung, Zeilen je
       Platzhalter, Schluss) nur die Zeilen mit tatsächlich bekanntem Wert; kontaktweg
       kommt vom Aufrufer (Rückruf-/Mail-Formular nennt ihn, der freie Lead-Pfad ohne
       geführte Aufnahme meist nicht). Liefert '' wenn keine einzige Zeile Inhalt hat. ─ */
    buildAnfrageZusammenfassung(kontaktweg) {
      var vorlage = TEXTE_V2.aufnahme_zusammenfassung || '';
      var bloecke = vorlage.split('\n\n');
      if (bloecke.length < 3) return '';
      var zusammenfassung = this.aktuelleAufnahmeWerte();
      var fotoAnzahl = this._uploadedFotoCount || 0;
      var fotoWert = fotoAnzahl === 1 ? '1 Foto' : (fotoAnzahl > 1 ? fotoAnzahl + ' Fotos' : '');
      var werte = {
        produkt: zusammenfassung.produkt || '',
        masse: zusammenfassung.masse || '',
        foto: fotoWert,
        plz: zusammenfassung.plz || '',
        kontaktweg: kontaktweg || ''
      };
      var gefuellteZeilen = [];
      bloecke[1].split('\n').forEach(function(zeile) {
        var treffer = zeile.match(/\{(\w+)\}/);
        if (!treffer) { gefuellteZeilen.push(zeile); return; }
        var wert = werte[treffer[1]];
        if (!wert) return;
        gefuellteZeilen.push(zeile.replace('{' + treffer[1] + '}', wert));
      });
      if (!gefuellteZeilen.length) return '';
      return bloecke[0] + '\n\n' + gefuellteZeilen.join('\n') + '\n\n' + bloecke[2];
    }

    /* ── Rückruf-Leiste (fest unten, EIN Knopf statt Kontakt-Reihe/5 Knöpfen,
       Plan rollomax-chat-turbo-2026-11-07, OPTIK.md Vorschlag 1). Ersetzt die
       frühere Kontakt-Reihe je Antwort; "Anfrage stellen" und "Preisrahmen
       per Mail" bleiben als Textlinks im geöffneten Formular erhalten. Der
       Telefonlink bleibt erhalten (Raphael 08.12.2026 Sammel-Release), zieht
       aus der entfernten Kontakt-Reihe mit in den Knopf-Zustand um. RV1
       16.11.2026 (Entwurf 4.1 A, Frage 4): Schauraum-Termin bleibt nach der
       Aufnahme erreichbar, zieht als Textlink mit in das Formular um statt
       als eigener Knopf in der Kontakt-Reihe (Sammel-Release 08.12.2026). ─ */
    showCallbackBar(withTermin) {
      // Flag auch setzen, wenn die Leiste schon sichtbar ist (z. B. frühere Antwort mit
      // showContact, danach finishIntake mit showTermin): sonst verliert der spätere,
      // termin-berechtigte Aufruf die Information am Return unten (Fund 08.12.2026).
      if (withTermin) this._callbackBarWithTermin = true;
      // Direkt-Termin-Leiste erst zusammen mit der Rückruf-Leiste zeigen (Raphael
      // 09.12.2026), nicht mehr beim bloßen Öffnen des Chats.
      if (this.$bookingCta) this.$bookingCta.classList.remove('hidden');
      if (!this.$callbackBar || this._callbackBarState) return;
      this._callbackBarState = 'button';
      this.renderCallbackBarButton();
      this.$callbackBar.classList.remove('hidden');
    }

    renderCallbackBarButton() {
      var self = this;
      this.$callbackBar.innerHTML = '';
      var btn = document.createElement('button');
      btn.className = 'callback-bar-btn';
      btn.type = 'button';
      btn.textContent = TEXTE_V2.rueckruf_knopf;
      btn.addEventListener('click', function() {
        self.trackEvent('callback_click');
        self.renderCallbackBarForm('rueckruf');
      });
      this.$callbackBar.appendChild(btn);

      // "Jetzt gleich anrufen"-Telefonlink entfernt (Raphael 09.12.2026: drängt zu
      // sofortigem Anruf statt sanft im Chat zu bleiben). Rückruf-Knopf bleibt die
      // einzige CTA in dieser Leiste; die Nummer steht weiterhin im Footer/Kontakt
      // der Website. call_click wird dadurch nicht mehr gemessen (siehe Rückmeldung).
    }

    renderCallbackBarForm(art) {
      var self = this;
      this._callbackBarState = 'form';
      var isRueckruf = art === 'rueckruf';
      this.$callbackBar.innerHTML = '';

      var form = document.createElement('div');
      form.className = 'contact-form';
      form.innerHTML =
        '<p>' + this.escapeHtml(isRueckruf ? TEXTE_V2.rueckruf_frage : TEXTE_V2.mail_frage) + '</p>' +
        '<input type="text" class="contact-name" placeholder="Ihr Name" autocomplete="name">' +
        (isRueckruf
          ? '<input type="tel" class="contact-value" placeholder="Telefonnummer" autocomplete="tel">'
          : '<input type="email" class="contact-value" placeholder="E-Mail-Adresse" autocomplete="email">') +
        '<button type="button" class="contact-form-submit">Absenden</button>';
      this.$callbackBar.appendChild(form);
      this.trackEvent('contact_given');

      // Textlinks nur im primären Rückruf-Formular: "Anfrage stellen" (Fragebogen)
      // und "Preisrahmen per Mail" (schaltet dasselbe Formular auf E-Mail um).
      if (isRueckruf) {
        var links = document.createElement('div');
        links.className = 'callback-bar-links';

        var configLink = document.createElement('button');
        configLink.type = 'button';
        configLink.className = 'callback-bar-link';
        configLink.textContent = 'Anfrage stellen';
        configLink.addEventListener('click', function() { self.openConfiguratorModal(); });
        links.appendChild(configLink);

        var mailLink = document.createElement('button');
        mailLink.type = 'button';
        mailLink.className = 'callback-bar-link';
        mailLink.textContent = TEXTE_V2.mail_knopf;
        mailLink.addEventListener('click', function() {
          self.trackEvent('mail_offer_click');
          self.renderCallbackBarForm('mail_angebot');
        });
        links.appendChild(mailLink);

        // RV1 16.11.2026 (Entwurf 4.1 A, Frage 4): Schauraum-Termin bleibt nach der
        // Aufnahme erreichbar, nur im primären Rückruf-Formular, nicht bei Mail-Angebot.
        if (this._callbackBarWithTermin && TEXTE_V2.termin_knopf) {
          var terminLink = document.createElement('button');
          terminLink.type = 'button';
          terminLink.className = 'callback-bar-link';
          terminLink.textContent = TEXTE_V2.termin_knopf;
          terminLink.addEventListener('click', function() {
            self.trackEvent('booking_click', { source: 'aufnahme' });
            self.openBookingModal();
          });
          links.appendChild(terminLink);
        }

        this.$callbackBar.appendChild(links);
      }

      var submitBtn = form.querySelector('.contact-form-submit');
      submitBtn.addEventListener('click', function() {
        var name = form.querySelector('.contact-name').value.trim();
        var value = form.querySelector('.contact-value').value.trim();
        if (!name || !value) return;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Wird gesendet...';

        var email = isRueckruf ? '' : value;
        var phone = isRueckruf ? value : '';
        self.submitLeadForm(name, email, phone, art).then(function(data) {
          self.announceLead(data);
          var leadCode = (data && data.lead_code) || '';
          var danke = (isRueckruf ? TEXTE_V2.rueckruf_danke : TEXTE_V2.mail_danke)
            .replace('{vorname}', name.split(' ')[0])
            .replace('{lead_code}', leadCode);
          var dankeHtml = self.escapeHtml(danke);
          // Anfragenummer nie mitten im Code umbrechen (Handy-E2E 29.10.2026).
          if (leadCode) {
            dankeHtml = dankeHtml.split(self.escapeHtml(leadCode)).join('<span class="lead-code">' + self.escapeHtml(leadCode) + '</span>');
          }
          self._callbackBarState = 'done';
          self.$callbackBar.innerHTML = '<div class="lead-success">' + dankeHtml + '</div>';
          self.trackEvent('lead_captured', { source: art });
          // Zusammenfassung (CCC-Lauf 20.12.2026, Register P261221-872d): eigene
          // Bot-Nachricht im Verlauf, kontaktweg exakt wie der Knopftext in Frage 5.
          var kontaktwegLabel = isRueckruf ? (TEXTE_V2.kontaktfrage_rueckruf_knopf || 'Per Rückruf') : (TEXTE_V2.kontaktfrage_mail_knopf || 'Per Mail');
          var zusammenfassungText = self.buildAnfrageZusammenfassung(kontaktwegLabel);
          if (zusammenfassungText) self.addMessage(zusammenfassungText, 'bot');
        }).catch(function() {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Absenden';
          self.addMessage(ERROR_MSG, 'bot');
        });
      });
    }

    /* ── Lead form ──────────────────────────────────────────────────── */
    renderLeadForm() {
      var self = this;
      var form = document.createElement('div');
      form.className = 'lead-form';
      form.innerHTML =
        '<p class="lead-form-title">Kontaktdaten hinterlassen</p>' +
        '<div class="lead-field"><label for="lead-name">Name *</label><input id="lead-name" type="text" required></div>' +
        '<div class="lead-field"><label for="lead-email">E-Mail *</label><input id="lead-email" type="email" required></div>' +
        '<div class="lead-field"><label for="lead-phone">Telefon</label><input id="lead-phone" type="tel"></div>' +
        '<button class="lead-submit" id="lead-submit-btn">Absenden</button>';

      this.appendMessageElement(form);
      // Nicht mehr hart nach unten scrollen (Raphael 09.12.2026): Das überschrieb die
      // gerade erst gesetzte Scroll-Position der echten Bot-Antwort (scrollToMessageStart
      // in addMessage) und zeigte sofort nur die Formularfelder, nicht mehr die Antwort
      // selbst. Position bleibt am Antwortanfang, das Formular ist direkt darunter
      // erreichbar. _activeContactForm bewusst NICHT gesetzt: scrollToMessageStart
      // springt sonst bei JEDER folgenden Bot-Antwort wieder hart ans Formular (eigene
      // Prüfung dort), solange der Besucher weiterschreibt statt das Formular
      // auszufüllen - genau das soll dieser Fix vermeiden.

      var submitBtn = form.querySelector('#lead-submit-btn');
      submitBtn.addEventListener('click', function() {
        var name = form.querySelector('#lead-name').value.trim();
        var email = form.querySelector('#lead-email').value.trim();
        var phone = form.querySelector('#lead-phone').value.trim();

        if (!name || !email) return;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Wird gesendet...';

        self.submitLeadForm(name, email, phone).then(function(data) {
          self.announceLead(data);
          form.innerHTML = '<div class="lead-success">Vielen Dank! Ihre Daten wurden erfolgreich übermittelt. Wir melden uns in Kürze bei Ihnen.</div>';
          self.trackEvent('lead_captured', { source: 'chat' });
          if (self._activeContactForm === form) self._activeContactForm = null;
          // Zusammenfassung (CCC-Lauf 20.12.2026, Register P261221-872d): Lead-Weg ohne
          // geführte Aufnahme, kontaktweg bleibt offen, leere Zeilen fallen weg.
          var zusammenfassungText = self.buildAnfrageZusammenfassung('');
          if (zusammenfassungText) self.addMessage(zusammenfassungText, 'bot');
        }).catch(function() {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Absenden';
          self.addMessage(ERROR_MSG, 'bot');
        });
      });
    }

    async submitLeadForm(name, email, phone, art) {
      var body = {
        session_id: this.sessionId,
        message: '__lead_form_submit__',
        consent: true,
        page_url: window.location.href,
        lead: { name: name, email: email, phone: phone, art: art || 'kontakt' }
      };
      // Anzeigen-Suchbegriff (Raphael 21.12.2026), geclippt auf 80 Zeichen; Backend-
      // Übernahme (Lead-Spalte/Allowlist) ist ein eigener Schritt, hier nur der Versand.
      var suchbegriff = getSuchbegriff();
      if (suchbegriff) body.lead.suchbegriff = suchbegriff.slice(0, 80);
      if (_widgetChannel) body.channel = _widgetChannel;
      // Kontakt-Abschluss der Aufnahme melden (Befund P261029-e19e): fire-and-forget,
      // Name/E-Mail/Telefon bleiben außen vor (nicht in ALLOWED_INTAKE_FIELDS, DSGVO).
      this.sendIntakeStep('kontakt', {});
      var response = await fetch(this.apiUrl + '/webhook/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Widget-Token': this.token,
          'X-Session-ID': this.sessionId
        },
        body: JSON.stringify(body)
      });
      if (!response.ok) throw new Error('Lead submit failed');
      return response.json();
    }

    /* ── Send message ───────────────────────────────────────────────── */
    handleSend(overrideText, sourceType) {
      var text = overrideText || this.$msgInput.value.trim();
      if (!text || this.isLoading) return;

      this._lastActivityTime = Date.now();
      this.resetInChatProactive();
      this.addMessage(text, 'user');
      if (!this._firstMessageTracked) {
        this._firstMessageTracked = true;
        this.trackEvent('first_message');
        // Markierung für die Website (Provisionspfad): ensureSession() legt die
        // Sitzungs-ID schon beim reinen Seitenaufruf an, ohne dass je geschrieben
        // wurde. Erst dieser Schlüssel, mit der Sitzungs-ID als Wert statt einem
        // blossen Flag, belegt eine echte Besucher-Nachricht in GENAU dieser
        // Sitzung; ein alter Wert kann so nie eine neue Sitzung mitbestätigen.
        sessionStorage.setItem('rollomax_chat_message_sent', this.sessionId);
      }
      if (!overrideText) {
        this.$msgInput.value = '';
        this.$msgInput.style.height = 'auto';
        this.$sendBtn.disabled = true;
      }
      this.$suggestedActions.classList.add('hidden');
      this.sendMessage(text, sourceType || 'typed');
    }

    async sendMessage(text, sourceType) {
      this.isLoading = true;
      this.$sendBtn.disabled = true;
      this.$msgInput.disabled = true;
      this.showTypingIndicator();

      // Abort controller for timeout
      this._abortController = new AbortController();
      var timeoutId = setTimeout(function() {
        if (this._abortController) this._abortController.abort();
      }.bind(this), 45000);

      try {
        var reqBody = {
          session_id: this.sessionId,
          message: text,
          consent: true,
          page_url: window.location.href,
          source_type: sourceType || 'typed'
        };
        if (_widgetChannel) reqBody.channel = _widgetChannel;
        var response = await fetch(this.apiUrl + '/webhook/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Widget-Token': this.token,
            'X-Session-ID': this.sessionId
          },
          body: JSON.stringify(reqBody),
          signal: this._abortController.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) throw new Error('HTTP ' + response.status);

        var data = await response.json();

        this.hideTypingIndicator();

        if (data.reply) {
          // Rückruf-/Termin-Leiste nicht schon bei der allerersten freien KI-Antwort
          // zeigen (Raphael 09.12.2026: Besucher erst sanft Infos erfragen, Kontaktdaten
          // erst am Ende). Ab der zweiten Antwort im freien Chat gilt die bisherige
          // Regel unverändert weiter; die geführte Aufnahme (finishIntake) zeigt die
          // Leiste ohnehin erst nach allen Fragen, unabhängig von diesem Zähler.
          this._freeChatReplyCount = (this._freeChatReplyCount || 0) + 1;
          this.addMessage(data.reply, 'bot', { showContact: this._freeChatReplyCount > 1 });
        }

        if (data.suggested_actions && data.suggested_actions.length > 0) {
          this.renderSuggestedActions(data.suggested_actions);
        }

        if (data.lead_form && data.lead_form.show === true) {
          this.renderLeadForm();
        }

        if (data.lead_code) {
          this.announceLead(data);
        }

        var productCard = data.product_card || data.show_product_card;
        if (productCard) {
          var lastMsg = this.messages[this.messages.length - 1];
          if (lastMsg) {
            lastMsg.extras = lastMsg.extras || {};
            lastMsg.extras.product_card = productCard;
            var msgEl = this.$messagesArea.querySelector('[data-message-id="' + lastMsg.id + '"]');
            if (msgEl) {
              msgEl.appendChild(this.createProductCard(productCard));
            }
          }
        }

        var actions = data.actions || data.show_actions;
        if (actions && actions.length > 0) {
          var lastMsg2 = this.messages[this.messages.length - 1];
          if (lastMsg2) {
            var msgEl2 = this.$messagesArea.querySelector('[data-message-id="' + lastMsg2.id + '"]');
            if (msgEl2) {
              msgEl2.appendChild(this.createActionButtons(actions));
            }
          }
        }

      } catch (err) {
        clearTimeout(timeoutId);
        this.hideTypingIndicator();
        this.addMessage(ERROR_MSG, 'bot');
      } finally {
        this.isLoading = false;
        this.$msgInput.disabled = false;
        this.$sendBtn.disabled = !this.$msgInput.value.trim();
        this.$msgInput.focus();
        this._abortController = null;
      }
    }

    /* ── Delete session ─────────────────────────────────────────────── */
    async deleteSession() {
      try {
        await fetch(this.apiUrl + '/webhook/delete-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Widget-Token': this.token
          },
          body: JSON.stringify({ session_id: this.sessionId })
        });
      } catch (_) {
        // Proceed with local cleanup even if API fails
      }

      // Clear messages from UI
      this.messages = [];
      this.$messagesArea.innerHTML = '';
      this.$suggestedActions.innerHTML = '';
      this.$suggestedActions.classList.add('hidden');
      this._intake = null;

      // Neue Sitzung und neue Abfrage-Variante, Chat startet sofort wieder
      this.sessionId = this.generateSessionId();
      sessionStorage.setItem('rollomax_chat_session_id', this.sessionId);
      this.variant = pickVariant();
      sessionStorage.setItem('rollomax_chat_variant', this.variant);
      // Die alte Nachricht-Markierung gehört zur gelöschten Sitzung und darf die
      // neue Sitzung nie mitbestätigen; erst die nächste echte Nachricht setzt sie neu.
      this._firstMessageTracked = false;
      sessionStorage.removeItem('rollomax_chat_message_sent');
      this.showChatUI();
    }

    disconnectedCallback() {
      if (this._inlineIo) {
        this._inlineIo.disconnect();
        this._inlineIo = null;
        if (_instances.inline === this) {
          _inlineVisible = false;
          _syncBubbleVisibility();
        }
      }
      if (this._feedbackCheckInterval) {
        clearInterval(this._feedbackCheckInterval);
        this._feedbackCheckInterval = null;
      }
      if (this._proactiveTimer) {
        clearTimeout(this._proactiveTimer);
        this._proactiveTimer = null;
      }
      if (this._inChatProactiveTimer) {
        clearTimeout(this._inChatProactiveTimer);
        this._inChatProactiveTimer = null;
      }
    }

    /* ── Image upload (vorher verkleinert, siehe resizeImageForUpload) ──── */
    uploadImage(file) {
      var self = this;
      resizeImageForUpload(file, function(base64, mimeType) {
        // Vorschau mit Entfernen-Knopf im Chat
        var previewEl = self.addImagePreview(base64);

        self.showTypingIndicator();

        var body = { session_id: self.sessionId, image: base64, mime_type: mimeType };
        if (_widgetChannel) body.channel = _widgetChannel;

        fetch(self.apiUrl + '/webhook/upload-image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'X-Widget-Token': self.token
          },
          body: JSON.stringify(body)
        })
        .then(function(res) { return res.json(); })
        .then(function(data) {
          self.hideTypingIndicator();
          if (data.analysis) {
            self.addMessage(data.analysis, 'bot', { showContact: true });
          }
          self.trackEvent('image_uploaded');
          // Zähler für die Zusammenfassung (CCC-Lauf 20.12.2026, Register P261221-872d):
          // nur erfolgreiche Uploads zählen, fehlgeschlagene landen im catch-Zweig unten.
          self._uploadedFotoCount = (self._uploadedFotoCount || 0) + 1;
          // Foto statt Maße (Raphael 21.12.2026): der masse-Schritt gilt mit dem
          // erfolgreichen Foto als beantwortet (masse leer, Foto zählt oben schon für
          // die Zusammenfassungs-Zeile "Fotos"); die Aufnahme läuft normal weiter (bei
          // Flächenprodukten zur Befestigungsfrage, sonst zur Zwischenzahl/PLZ - Richtwert
          // kommt allein aus intake.data.produkt, weiterNachMasseSchritt() entscheidet).
          if (self._intakeFotoErsatzWarten && self._intake && self._intake.steps[self._intake.index] === 'masse') {
            self._intakeFotoErsatzWarten = false;
            self.trackEvent('foto_statt_masse', { step: 'masse_foto_ersatz' });
            self._intake.data.masse = '';
            self._intake.index += 1;
            self.sendIntakeStep('masse', { masse_text: '' });
            self.weiterNachMasseSchritt();
          }
        })
        .catch(function(err) {
          self.hideTypingIndicator();
          self.addMessage(TEXTE_V2.foto_fehler, 'bot');
          if (previewEl) previewEl.remove();
          // Fehlgeschlagener Ersatz-Upload: Schritt bleibt offen, Besucher kann erneut
          // versuchen oder stattdessen die Maße eintippen.
          self._intakeFotoErsatzWarten = false;
        });
      });
    }

    addImagePreview(base64) {
      var div = document.createElement('div');
      div.className = 'image-preview';
      var img = document.createElement('img');
      img.alt = 'Hochgeladenes Bild';
      img.src = base64;
      var removeBtn = document.createElement('button');
      removeBtn.className = 'image-preview-remove';
      removeBtn.type = 'button';
      removeBtn.setAttribute('aria-label', 'Foto entfernen');
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', function() { div.remove(); });
      div.appendChild(img);
      div.appendChild(removeBtn);
      this.appendMessageElement(div);
      this.scrollToBottom();
      return div;
    }

    /* ── Product card ───────────────────────────────────────────────── */
    createProductCard(card) {
      var div = document.createElement('div');
      div.className = 'product-card';
      div.innerHTML =
        '<img class="product-card-image" loading="lazy" src="' + this.escapeHtml(card.image || '') + '" alt="' + this.escapeHtml(card.title || '') + '" onerror="this.style.display=\'none\'">' +
        '<div class="product-card-content">' +
          '<h4 class="product-card-title">' + this.escapeHtml(card.title || '') + '</h4>' +
          '<p class="product-card-desc">' + this.escapeHtml(card.description || '') + '</p>' +
          '<a class="product-card-btn" href="' + this.escapeHtml(card.url || '#') + '" target="_blank" rel="noopener">Mehr erfahren</a>' +
        '</div>';

      var self = this;
      div.querySelector('.product-card-btn').addEventListener('click', function() {
        self.trackEvent('product_card_clicked', { product: card.type });
      });

      return div;
    }

    /* ── Action buttons ─────────────────────────────────────────────── */
    createActionButtons(actions) {
      var self = this;
      var div = document.createElement('div');
      div.className = 'action-buttons';

      actions.forEach(function(action) {
        var btn = document.createElement('button');

        switch(action) {
          case 'booking':
            btn.className = 'action-btn primary';
            btn.innerHTML = ICON_CALENDAR + ' Termin buchen';
            btn.addEventListener('click', function() {
              self.openBookingModal();
            });
            break;

          case 'whatsapp':
            btn.className = 'action-btn whatsapp';
            btn.innerHTML = ICON_WHATSAPP + ' WhatsApp Chat';
            btn.addEventListener('click', function() {
              self.openWhatsApp();
            });
            break;

          case 'configurator':
            btn.className = 'action-btn secondary';
            btn.innerHTML = 'Anfrage stellen';
            btn.addEventListener('click', function() {
              self.openConfiguratorModal();
            });
            break;

          case 'configurator_odl':
          case 'configurator_wsys':
          case 'configurator_wsysplus': {
            var lineMap = { configurator_odl: 'odl', configurator_wsys: 'wsys', configurator_wsysplus: 'wsysplus' };
            var labelMap = { configurator_odl: 'Markisen & Pergolen konfigurieren', configurator_wsys: 'Raffstoren & Rollläden konfigurieren', configurator_wsysplus: 'Fenster + Sonnenschutz konfigurieren' };
            var line = lineMap[action];
            btn.className = 'action-btn secondary';
            btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px;margin-right:5px"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>' + labelMap[action];
            btn.addEventListener('click', (function(l) {
              return function() { self.openKaufberater(l); };
            })(line));
            break;
          }
        }

        div.appendChild(btn);
      });

      return div;
    }

    openKaufberater(line) {
      var url = 'https://rollomax.at/kaufberater/?line=' + line;
      fetch(this.apiUrl + '/webhook/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Widget-Token': this.token,
          'X-Session-ID': this.sessionId
        },
        body: JSON.stringify({
          session_id: this.sessionId,
          message: '__configurator_open__',
          configurator_line: line,
          consent: true,
          page_url: window.location.href
        })
      }).catch(function() {});
      window.open(url, '_blank', 'noopener,noreferrer');
      this.trackEvent('kaufberater_opened', { line: line });
    }

    openWhatsApp() {
      var lastTopic = this.getLastTopic();
      var text = encodeURIComponent('Hallo, ich komme vom Website-Chat und haette eine Frage' + (lastTopic ? ' zu ' + lastTopic : '') + '.');
      var url = 'https://wa.me/436509907599?text=' + text;
      window.open(url, '_blank');
      this.trackEvent('whatsapp_handover');
    }

    getLastTopic() {
      var topics = ['Rollladen', 'Raffstore', 'Markise', 'Jalousie', 'Plissee', 'Insektenschutz'];
      for (var i = this.messages.length - 1; i >= 0; i--) {
        var msg = this.messages[i];
        for (var j = 0; j < topics.length; j++) {
          if (msg.text && msg.text.toLowerCase().indexOf(topics[j].toLowerCase()) !== -1) {
            return topics[j];
          }
        }
      }
      return '';
    }

    /* ── Booking: E-Mail-Anfrage ────────────────────────────────────── */
    openBookingModal() {
      window.open('mailto:team@rollomax.at?subject=Reparatur-Anfrage&body=Hallo%20RolloMax-Team%2C%0A%0Aich%20habe%20ein%20Problem%20mit%20meinem%20Rollladen%20und%20moechte%20gerne%20einen%20Reparaturtermin%20vereinbaren.%0A%0AMein%20Problem%3A%20', '_self');
      this.trackEvent('booking_started');
    }

    closeModal() {
      this.$modalOverlay.classList.remove('is-visible');
      this.$modalOverlay.innerHTML = '';
    }

    /* ── Configurator modal ─────────────────────────────────────────── */
    openConfiguratorModal() {
      var self = this;
      this._configStep = 0;
      this._configData = {};

      this._configSteps = [
        { label: 'Was suchen Sie?', options: ['Rollladen', 'Raffstore', 'Markise', 'Jalousie', 'Plissee', 'Insektenschutz', 'Anderes'] },
        { label: 'Neubau oder Nachrüstung?', options: ['Neubau', 'Nachrüstung', 'Reparatur'] },
        { label: 'Wie viele Fenster/Türen?', input: 'number', placeholder: 'z.B. 5' },
        { label: 'Ihre Postleitzahl?', input: 'text', placeholder: 'z.B. 1020' },
        { label: 'Wie erreichen wir Sie?', fields: ['name', 'email', 'phone'] }
      ];

      this.renderConfiguratorStep();
    }

    renderConfiguratorStep() {
      var self = this;
      var step = this._configSteps[this._configStep];
      var totalSteps = this._configSteps.length;

      var progressHTML = '<div class="config-progress">';
      for (var i = 0; i < totalSteps; i++) {
        var cls = i < this._configStep ? 'completed' : (i === this._configStep ? 'active' : '');
        progressHTML += '<div class="config-progress-dot ' + cls + '"></div>';
      }
      progressHTML += '</div>';

      var contentHTML = '<div class="config-label">' + this.escapeHtml(step.label) + '</div>';

      if (step.options) {
        contentHTML += '<div class="config-options">';
        step.options.forEach(function(opt) {
          contentHTML += '<button class="config-option" data-value="' + self.escapeHtml(opt) + '">' + self.escapeHtml(opt) + '</button>';
        });
        contentHTML += '</div>';
      } else if (step.input) {
        contentHTML += '<input type="' + step.input + '" class="config-input" placeholder="' + this.escapeHtml(step.placeholder || '') + '">';
      } else if (step.fields) {
        contentHTML += '<input type="text" class="config-input" placeholder="Ihr Name" data-field="name">';
        contentHTML += '<input type="email" class="config-input" placeholder="E-Mail Adresse" data-field="email">';
        contentHTML += '<input type="tel" class="config-input" placeholder="Telefonnummer" data-field="phone">';
      }

      var navHTML = '<div class="config-nav">';
      if (this._configStep > 0) {
        navHTML += '<button class="config-back">Zurueck</button>';
      }
      if (this._configStep < totalSteps - 1) {
        navHTML += '<button class="config-next">Weiter</button>';
      } else {
        navHTML += '<button class="config-next">Absenden</button>';
      }
      navHTML += '</div>';

      this.$modalOverlay.innerHTML =
        '<div class="modal-content">' +
          '<div class="modal-header">' +
            '<h3 class="modal-title">Anfrage stellen</h3>' +
            '<button class="modal-close">' + ICON_CLOSE + '</button>' +
          '</div>' +
          '<div class="modal-body">' +
            progressHTML +
            contentHTML +
            navHTML +
          '</div>' +
        '</div>';

      this.$modalOverlay.classList.add('is-visible');

      this.$modalOverlay.querySelector('.modal-close').addEventListener('click', function() {
        self.closeModal();
      });

      var backBtn = this.$modalOverlay.querySelector('.config-back');
      if (backBtn) {
        backBtn.addEventListener('click', function() {
          self._configStep--;
          self.renderConfiguratorStep();
        });
      }

      var nextBtn = this.$modalOverlay.querySelector('.config-next');
      if (nextBtn) {
        nextBtn.addEventListener('click', function() {
          self.saveConfiguratorStep();
        });
      }

      this.$modalOverlay.querySelectorAll('.config-option').forEach(function(opt) {
        opt.addEventListener('click', function() {
          self.$modalOverlay.querySelectorAll('.config-option').forEach(function(o) {
            o.classList.remove('selected');
          });
          opt.classList.add('selected');
        });
      });
    }

    saveConfiguratorStep() {
      var step = this._configSteps[this._configStep];

      if (step.options) {
        var selected = this.$modalOverlay.querySelector('.config-option.selected');
        if (!selected) {
          alert('Bitte wählen Sie eine Option.');
          return;
        }
        this._configData['step' + this._configStep] = selected.getAttribute('data-value');
      } else if (step.input) {
        var input = this.$modalOverlay.querySelector('.config-input');
        if (!input.value.trim()) {
          alert('Bitte fuellen Sie das Feld aus.');
          return;
        }
        this._configData['step' + this._configStep] = input.value.trim();
      } else if (step.fields) {
        var name = this.$modalOverlay.querySelector('[data-field="name"]').value.trim();
        var email = this.$modalOverlay.querySelector('[data-field="email"]').value.trim();
        var phone = this.$modalOverlay.querySelector('[data-field="phone"]').value.trim();

        if (!name || (!email && !phone)) {
          alert('Bitte geben Sie Ihren Namen und mindestens E-Mail oder Telefon an.');
          return;
        }
        this._configData.name = name;
        this._configData.email = email;
        this._configData.phone = phone;
      }

      if (this._configStep < this._configSteps.length - 1) {
        this._configStep++;
        this.renderConfiguratorStep();
      } else {
        this.submitConfigurator();
      }
    }

    submitConfigurator() {
      var self = this;

      fetch(this.apiUrl + '/webhook/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Widget-Token': this.token,
          'X-Session-ID': this.sessionId
        },
        body: JSON.stringify({
          session_id: this.sessionId,
          message: 'Neue Anfrage via Konfigurator: ' + (this._configData.step0 || '') + ', ' + (this._configData.step1 || ''),
          consent: true,
          lead: {
            name: this._configData.name || '',
            email: this._configData.email || '',
            phone: this._configData.phone || '',
            interest: this._configData.step0 || '',
            project_type: this._configData.step1 || '',
            quantity: this._configData.step2 || '',
            plz: this._configData.step3 || ''
          }
        })
      }).catch(function() {});

      this.closeModal();
      this.addMessage('Vielen Dank für Ihre Anfrage! Wir melden uns in Kürze bei Ihnen.', 'bot');
      this.trackEvent('configurator_completed', { product: this._configData.step0 });
    }

    /* ── Session feedback ───────────────────────────────────────────── */
    showSessionFeedback() {
      if (this._feedbackShown) return;
      if (this.messages.filter(function(m) { return m.role === 'bot'; }).length < 3) return;

      this._feedbackShown = true;
      this._selectedStars = 0;

      var starsHTML = '';
      for (var i = 1; i <= 5; i++) {
        starsHTML += '<button class="feedback-star" data-star="' + i + '">' + ICON_STAR_OUTLINE + '</button>';
      }

      this.$feedbackOverlay.innerHTML =
        '<h3 class="feedback-title">Wie war Ihre Erfahrung?</h3>' +
        '<div class="feedback-stars">' + starsHTML + '</div>' +
        '<textarea class="feedback-comment" rows="3" placeholder="Was können wir verbessern? (optional)"></textarea>' +
        '<button class="feedback-submit">Absenden</button>' +
        '<button class="feedback-skip">Überspringen</button>';

      this.$feedbackOverlay.classList.add('is-visible');

      var self = this;

      this.$feedbackOverlay.querySelectorAll('.feedback-star').forEach(function(star) {
        star.addEventListener('click', function() {
          self._selectedStars = parseInt(star.getAttribute('data-star'));
          self.updateFeedbackStars();
        });
      });

      this.$feedbackOverlay.querySelector('.feedback-submit').addEventListener('click', function() {
        if (self._selectedStars === 0) {
          alert('Bitte wählen Sie eine Bewertung.');
          return;
        }
        var comment = self.$feedbackOverlay.querySelector('.feedback-comment').value.trim();
        self.sendFeedback('session', { stars: self._selectedStars, comment: comment });
        self.trackEvent('feedback_submitted', { stars: self._selectedStars });
        self.closeFeedbackOverlay();
      });

      this.$feedbackOverlay.querySelector('.feedback-skip').addEventListener('click', function() {
        self.closeFeedbackOverlay();
      });
    }

    updateFeedbackStars() {
      var self = this;
      this.$feedbackOverlay.querySelectorAll('.feedback-star').forEach(function(star, i) {
        var starNum = i + 1;
        star.innerHTML = starNum <= self._selectedStars ? ICON_STAR : ICON_STAR_OUTLINE;
        star.classList.toggle('active', starNum <= self._selectedStars);
      });
    }

    closeFeedbackOverlay() {
      this.$feedbackOverlay.classList.remove('is-visible');
      this.$feedbackOverlay.innerHTML = '';
    }

    /* ── Proactive messages ─────────────────────────────────────────── */
    initProactiveMessages() {
      var self = this;

      var variants = {
        'A': 'Kann ich Ihnen bei etwas helfen?',
        'B': 'Sind Sie sich unsicher, was bei Ihnen passt?',
        'C': 'Soll ich Ihnen einen Vorschlag machen?',
        'D': 'Haben Sie Fragen zum Sonnenschutz?'
      };

      this._abVariant = sessionStorage.getItem('rollomax_ab_variant');
      if (!this._abVariant) {
        var keys = Object.keys(variants);
        this._abVariant = keys[Math.floor(Math.random() * keys.length)];
        sessionStorage.setItem('rollomax_ab_variant', this._abVariant);
      }

      if (this.mode === 'bubble' && !sessionStorage.getItem('rollomax_proactive_shown')) {
        var delay = 45000 + Math.random() * 15000;

        this._proactiveTimer = setTimeout(function() {
          if (!self.isOpen && !self._proactiveShown && self.$quickChatBar) {
            var placeholder = self.$quickChatBar.querySelector('.quick-chat-placeholder');
            if (placeholder) {
              placeholder.textContent = variants[self._abVariant];
              placeholder.style.color = 'rgba(255,255,255,0.9)';
            }
            self._proactiveShown = true;
            sessionStorage.setItem('rollomax_proactive_shown', 'true');
            self.trackEvent('proactive_shown', { variant: self._abVariant });
          }
        }, delay);
      }
    }

    resetInChatProactive() {
      var self = this;
      if (this._inChatProactiveTimer) {
        clearTimeout(this._inChatProactiveTimer);
      }

      this._inChatProactiveTimer = setTimeout(function() {
        if (self.isOpen && self.sessionId && !self._inChatProactiveShown) {
          self._inChatProactiveShown = true;
          self.addMessage('Kann ich Ihnen noch bei etwas helfen?', 'bot');
        }
      }, 90000);
    }

    /* ── Analytics tracking ─────────────────────────────────────────── */
    trackEvent(eventType, eventData) {
      if (!this.sessionId) return;

      // Widget-Namen auf die Allowlist des Track-Endpunkts abbilden; alles andere
      // bleibt lokal. Keine Personendaten, Klick-ID nur als ja/nein.
      var EVENT_MAP = {
        proactive_shown: 'teaser_shown',
        chat_opened: 'chat_opened',
        first_message: 'first_message',
        quick_reply: 'quick_reply',
        configurator_completed: 'step_reached',
        step_reached: 'step_reached',
        image_uploaded: 'photo_uploaded',
        contact_given: 'contact_given',
        lead_captured: 'lead_captured',
        booking_cta_click: 'callback_click',
        booking_started: 'callback_click',
        callback_click: 'callback_click',
        mail_offer_click: 'mail_offer_click',
        form_link_click: 'form_link_click',
        kaufberater_opened: 'kaufberater_click',
        call_click: 'call_click',
        // Seitenkontext (Raphael 21.12.2026): eigene EVENT_MAP-Schlüssel, beide auf
        // bereits erlaubte Track-Werte gemappt (step_reached/photo_uploaded), damit
        // tools/rollomax_chat_track_workflow.py ALLOWED_EVENTS unverändert bleibt.
        seitenkontext_start: 'step_reached',
        foto_statt_masse: 'photo_uploaded',
        // Formular-Chat (Task 9, Namen aus Plan 2026-11-24 Task 6, Track-Allowlist)
        formular_chat_opened: 'formular_chat_opened',
        formular_chat_declined: 'formular_chat_declined',
        formular_chat_done: 'formular_chat_done',
        formular_chat_too_late: 'formular_chat_too_late'
      };
      var event = EVENT_MAP[eventType];
      if (!event) return;

      var data = eventData || {};
      var params = new URLSearchParams(window.location.search || '');
      var clip = function(v) {
        return v === undefined || v === null || v === '' ? null : String(v).slice(0, 200);
      };
      // Anzeigen-Suchbegriff (Raphael 21.12.2026) geclippt auf 80 statt 200 Zeichen
      // (gleiche Grenze wie chat_intake-Felder). Hinweis: tools/rollomax_chat_track_workflow.py
      // Validate-Track-Node gibt bislang nur die feste Feldliste weiter; ein neues Feld
      // braucht dort zusätzlich Allowlist+Spalte, bevor es ankommt (Befund an Main).
      var clip80 = function(v) {
        return v === undefined || v === null || v === '' ? null : String(v).slice(0, 80);
      };
      var rawValue = data.value || data.product || data.line || data.variant || data.source || null;
      var payload = {
        session_id: this.sessionId,
        event: event,
        step: clip(data.step || (event === 'step_reached' ? eventType : null)),
        value: clip(rawValue),
        hero_variant: clip(document.documentElement.dataset.heroVariant),
        page_path: clip(window.location.pathname),
        utm_source: clip(params.get('utm_source')),
        utm_medium: clip(params.get('utm_medium')),
        utm_campaign: clip(params.get('utm_campaign')),
        gclid_present: !!(params.get('gclid') || params.get('gbraid') || params.get('wbraid')),
        suchbegriff: clip80(getSuchbegriff())
      };

      fetch(this.apiUrl + '/webhook/track', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Widget-Token': this.token
        },
        body: JSON.stringify(payload)
      }).catch(function() {});
    }

    /* ── Lead-Kennung an die Website melden (Ads-Conversion) ────────── */
    announceLead(data) {
      var code = data && data.lead_code;
      if (typeof code !== 'string' || !code) return;
      this._announcedLeads = this._announcedLeads || {};
      if (this._announcedLeads[code]) return;
      this._announcedLeads[code] = true;
      try {
        window.dispatchEvent(new CustomEvent('rollomax:chat-lead', { detail: { leadCode: code } }));
      } catch (e) {}
    }

  }

  /* ── Register custom element ───────────────────────────────────────── */
  if (!customElements.get('rollomax-chat')) {
    customElements.define('rollomax-chat', RollomaxChat);
  }

  /* ── Auto-init from <script> tag ───────────────────────────────────── */
  var script = _currentScript;
  if (script) {
    var token = script.getAttribute('data-token') || '';
    var mode = script.getAttribute('data-mode') || 'bubble';
    var container = script.getAttribute('data-container') || '';
    var theme = script.getAttribute('data-theme') || '';

    function initWidget() {
      var widget = document.createElement('rollomax-chat');
      widget.setAttribute('data-token', token);
      widget.setAttribute('data-mode', mode);
      if (theme) widget.setAttribute('data-theme', theme);
      if (container) widget.setAttribute('data-container', container);

      if (mode === 'inline' && container) {
        var target = document.querySelector(container);
        if (target) {
          target.appendChild(widget);
        } else {
          console.warn('[RolloMax] Container not found: ' + container);
        }
      } else {
        document.body.appendChild(widget);
      }
    }

    if (!window.RolloMaxChat) {
      window.RolloMaxChat = {
        open: function() {
          var inst = _instances.inline || _instances.bubble;
          if (inst) inst.apiOpen();
        },
        startKnopf: function(text) {
          var inst = _instances.inline || _instances.bubble;
          return inst ? inst.apiStartKnopf(text) : false;
        },
        startKnoepfe: function() {
          return (TEXTE_V2.start_knoepfe || []).slice();
        },
        // Seitenkontext (Raphael 21.12.2026): öffnet den Chat und startet die Aufnahme
        // direkt, mit Produkt (produktKey), sonst Seitenkontext, sonst Produktfrage.
        startAufnahme: function(produktKey) {
          var inst = _instances.inline || _instances.bubble;
          return inst ? inst.apiStartAufnahme(produktKey) : false;
        },
        prefill: function(text) {
          var inst = _instances.inline || _instances.bubble;
          if (inst) inst.apiPrefill(text);
        }
      };
    }

    // Formular-Chat (Fast-Answer Task 9): immer setzen, auch wenn window.RolloMaxChat
    // schon existiert (z. B. aus einem früheren Script-Load). kaufberaterStart liegt
    // hinter dem Prototyp-Schnitt und wird hier bewusst nicht ergänzt.
    window.RolloMaxChat.formularStart = function(ctx) {
      var inst = _instances.bubble || _instances.inline;
      if (!inst) return Promise.resolve('kein_widget');
      return inst.apiFormularStart(ctx);
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initWidget);
    } else {
      initWidget();
    }
  }
})();
