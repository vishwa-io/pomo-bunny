(() => {
  const STORAGE_KEY = "pomoBunnyFloatingOpen";
  const POS_KEY = "pomoBunnyFloatingPos";
  const TIMER_KEY = "pomoBunnyTimerText";
  const STATE_KEY = "pomoBunnyState";
  const MONO_KEY = "pomoBunnyMonoTheme";
  const DARK_KEY = "pomoBunnyDarkMode";
  const YAY_UNTIL_KEY = "pomoBunnyYayUntil";
  const REDUCED_MOTION_KEY = "pomoBunnyReducedMotion";

  const hasChromeRuntime =
    typeof chrome !== "undefined" &&
    chrome.runtime &&
    typeof chrome.runtime.getURL === "function";

  const hasChromeStorage =
    typeof chrome !== "undefined" &&
    chrome.storage &&
    chrome.storage.local;

  const fontUrl = hasChromeRuntime ? chrome.runtime.getURL("PaintedHand-Texture.ttf") : "PaintedHand-Texture.ttf";
  const fontFaceCss = `
  @font-face {
    font-family: "PaintedHandTexture";
    src: url("${fontUrl}") format("truetype");
    font-weight: normal;
    font-style: normal;
    font-display: swap;
  }
`;

  const getAssetUrl = (file) => (hasChromeRuntime ? chrome.runtime.getURL(file) : file);

  function ensureDocumentFontFace() {
    if (document.getElementById("pomo-bunny-font-style")) return;
    const target = document.head || document.documentElement;
    if (!target) return;
    const styleEl = document.createElement("style");
    styleEl.id = "pomo-bunny-font-style";
    styleEl.textContent = fontFaceCss;
    target.appendChild(styleEl);
  }

  let host = null;
  let shadow = null;
  let widget = null;
  let bgImgEl = null;
  let timerEl = null;
  let taskEl = null;
  let pauseBtn = null;
  let pauseBarsEl = null;
  let bunnyLayers = [];
  let activeBunnySlot = 0;
  let borderPathEl = null;
  let pauseCircleEl = null;
  let cachedPos = null;
  let cachedTimer = "25:00";
  let timerState = null;
  let cachedMono = false;
  let cachedDark = false;
  let cachedYayUntil = 0;
  let cachedReducedMotion = false;
  let widgetDisplayTicker = null;

  function formatTime(sec) {
    const safe = Math.max(0, Math.ceil(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderPauseButton() {
    if (!pauseBtn || !pauseBarsEl) return;
    const isRunning = Boolean(timerState && timerState.running);
    pauseBtn.setAttribute("aria-label", isRunning ? "Pause timer" : "Play timer");
    pauseBarsEl.innerHTML = isRunning
      ? `<rect x="4.2" y="3.8" width="2.1" height="8.4" rx="0.8" fill="currentColor" />
         <rect x="7.7" y="3.8" width="2.1" height="8.4" rx="0.8" fill="currentColor" />`
      : `<polygon points="4.8,3.6 11.4,8 4.8,12.4" fill="currentColor" />`;
  }

  function getWidgetThemeConfig() {
    if (cachedMono && cachedDark) {
      return {
        folder: "white-assets",
        idle: "white-bunny.gif",
        bg: null,
        stroke: "#f5f4f0",
        buttonFill: "#f5f4f0"
      };
    }
    if (cachedMono) {
      return {
        folder: "black-assets",
        idle: "black-bunny.gif",
        bg: null,
        stroke: "#404040",
        buttonFill: "#404040"
      };
    }
    if (cachedDark) {
      return {
        folder: "pink-assets",
        idle: "pink-bunny.gif",
        bg: "bluebg-2.png",
        stroke: "#f6cfe2",
        buttonFill: "#f6cfe2"
      };
    }
    return {
      folder: "blue-assets",
      idle: "bunny.gif",
      bg: "bg-2.png",
      stroke: "#1a2ab8",
      buttonFill: "#0d23c2"
    };
  }

  // Order: 1) cheer, 2) break phase while running, 3) running, 4) idle
  function getWidgetBunnyPath() {
    const { folder, idle } = getWidgetThemeConfig();

    if (cachedYayUntil && Date.now() < cachedYayUntil) {
      return `${folder}/Yay_bunny.gif`;
    }
    if (timerState && timerState.running && (timerState.phase === "short" || timerState.phase === "long")) {
      return `${folder}/Napping_Bunny.gif`;
    }
    if (timerState && timerState.running) {
      return `${folder}/WorkingBunny.gif`;
    }
    return idle;
  }

  function freezeFirstFrame(imgEl) {
    if (!cachedReducedMotion || !imgEl.complete || !imgEl.naturalWidth) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = imgEl.naturalWidth;
      canvas.height = imgEl.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(imgEl, 0, 0);
      imgEl.src = canvas.toDataURL("image/png");
    } catch {}
  }

  function updateWidgetBunny() {
    if (bunnyLayers.length === 0) return;
    const relativePath = getWidgetBunnyPath();
    const currentLayer = bunnyLayers[activeBunnySlot];
    if (currentLayer && currentLayer.dataset.currentGif === relativePath) return;

    const nextSlot = (activeBunnySlot + 1) % bunnyLayers.length;
    const nextLayer = bunnyLayers[nextSlot];
    nextLayer.dataset.currentGif = relativePath;
    nextLayer.style.transition = cachedReducedMotion ? "none" : "opacity 0.35s ease";

    nextLayer.onload = () => {
      freezeFirstFrame(nextLayer);
      nextLayer.style.opacity = "1";
      bunnyLayers.forEach((l, idx) => {
        if (idx !== nextSlot) l.style.opacity = "0";
      });
      activeBunnySlot = nextSlot;
    };

    nextLayer.onerror = () => {
      const { idle } = getWidgetThemeConfig();
      nextLayer.onerror = null;
      nextLayer.src = getAssetUrl(idle);
    };

    nextLayer.src = getAssetUrl(relativePath);
  }

  function getSelectedTaskName() {
    if (!timerState || !Array.isArray(timerState.tasks)) return "";
    const match = timerState.tasks.find((t) => t.id === timerState.selectedTaskId);
    return match && match.text ? match.text : "";
  }

  function applyThemeToWidget() {
    if (!widget) return;
    const cfg = getWidgetThemeConfig();
    widget.classList.toggle("mono-theme", Boolean(cachedMono));
    widget.classList.toggle("dark-mode", Boolean(cachedDark));
    if (bgImgEl) {
      if (cfg.bg) {
        bgImgEl.src = getAssetUrl(cfg.bg);
        bgImgEl.style.display = "";
      } else {
        bgImgEl.style.display = "none";
      }
    }
    if (borderPathEl) borderPathEl.setAttribute("stroke", cfg.stroke);
    if (pauseCircleEl) pauseCircleEl.setAttribute("fill", cfg.buttonFill);
    bunnyLayers.forEach((l) => {
      l.dataset.currentGif = "";
    });
    updateWidgetBunny();
  }

  function updateWidgetDisplay() {
    if (timerState && timerState.running && timerState.endTime) {
      const rem = Math.max(0, Math.ceil((timerState.endTime - Date.now()) / 1000));
      cachedTimer = formatTime(rem);
    } else if (timerState && typeof timerState.remainingSec === "number") {
      cachedTimer = formatTime(timerState.remainingSec);
    }
    if (timerEl) timerEl.textContent = cachedTimer;
    if (taskEl) {
      const selectedName = getSelectedTaskName();
      taskEl.textContent = selectedName;
      taskEl.hidden = !selectedName;
    }
    renderPauseButton();
    updateWidgetBunny();
  }

  function togglePlayPauseFromWidget() {
    if (hasChromeRuntime && typeof chrome.runtime.sendMessage === "function") {
      chrome.runtime.sendMessage({ type: "TOGGLE_RUN" }).catch(() => {});
    }
  }

  function clampPos(x, y) {
    const w = widget?.offsetWidth || 270;
    const h = widget?.offsetHeight || 92;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.max(8, Math.min(maxX, x)),
      y: Math.max(8, Math.min(maxY, y))
    };
  }

  function applyPos(pos) {
    if (!widget || !pos || typeof pos.x !== "number" || typeof pos.y !== "number") return;
    const clamped = clampPos(pos.x, pos.y);
    widget.style.left = `${clamped.x}px`;
    widget.style.top = `${clamped.y}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
  }

  function ensureWidget() {
    ensureDocumentFontFace();
    if (widget) return widget;

    host = document.createElement("div");
    host.id = "pomo-bunny-floating-host";
    host.style.position = "fixed";
    host.style.inset = "0";
    host.style.pointerEvents = "none";
    host.style.zIndex = "2147483647";

    shadow = host.attachShadow({ mode: "open" });

    const cfg = getWidgetThemeConfig();
    const bgUrl = getAssetUrl(cfg.bg || "bg-2.png");
    const bunnyUrl = getAssetUrl(getWidgetBunnyPath());

    shadow.innerHTML = `
      <style>
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        :host {
          --ink: #1a2ab8;
          --button-fill: #0d23c2;
          --button-text: #f5f2fa;
          --font-main: "PaintedHandTexture", "Patrick Hand", "Comic Sans MS", cursive, sans-serif;
        }
        .floating-widget.dark-mode {
          --ink: #f6cfe2;
          --button-fill: #f6cfe2;
          --button-text: #1b2264;
          background-color: #161b4f;
        }
        .floating-widget.mono-theme {
          --ink: #404040;
          --button-fill: #404040;
          --button-text: #ffffff;
          background-color: #ffffff;
        }
        .floating-widget.mono-theme.dark-mode {
          --ink: #f5f4f0;
          --button-fill: #f5f4f0;
          --button-text: #404040;
          background-color: #404040;
        }
        .floating-widget.mono-theme .floating-bg {
          display: none;
        }
        .floating-widget {
          position: fixed;
          top: 20px;
          right: 20px;
          width: 270px;
          height: 92px;
          pointer-events: auto;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 34px 8px 18px;
          border-radius: 34px;
          background-color: #eed6e5;
          overflow: hidden;
          color: var(--ink);
          font-family: var(--font-main);
          -webkit-font-smoothing: antialiased;
          cursor: grab;
          touch-action: none;
          user-select: none;
        }
        .floating-widget[hidden] { display: none; }
        .floating-widget.dragging { cursor: grabbing; }
        .floating-bg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          transform: scale(2.5, 2.7);
          transform-origin: center;
          pointer-events: none;
          z-index: 0;
        }
        .widget-border {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          z-index: 2;
        }
        .floating-bunny-box {
          position: relative;
          z-index: 1;
          width: 72px;
          height: 72px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          pointer-events: none;
        }
        .floating-bunny {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          display: block;
          pointer-events: none;
          transition: opacity 0.35s ease;
        }
        .floating-pause-btn {
          position: absolute;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -44%) scale(0.9);
          opacity: 0;
          pointer-events: none;
          width: 30px;
          height: 30px;
          border: none;
          background: transparent;
          color: var(--button-text);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 3;
          transition: opacity 0.14s ease, transform 0.14s ease;
        }
        .floating-widget:hover .floating-pause-btn {
          opacity: 1;
          transform: translate(-50%, -44%) scale(1);
          pointer-events: auto;
        }
        .floating-meta {
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 2px;
          flex: 1;
          min-width: 0;
          pointer-events: none;
          margin-right: 4px;
        }
        .floating-timer {
          font-size: 40px;
          line-height: 0.95;
          letter-spacing: 1px;
          color: var(--ink);
          font-variant-numeric: tabular-nums;
          text-align: center;
        }
        .floating-task {
          font-size: 14px;
          line-height: 1.05;
          color: var(--ink);
          opacity: 0.88;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .floating-close {
          position: absolute;
          top: 10px;
          right: 14px;
          z-index: 3;
          width: 18px;
          height: 18px;
          border: none;
          background: transparent;
          color: var(--ink);
          font-family: inherit;
          font-size: 14px;
          line-height: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
      </style>
      <aside class="floating-widget" aria-label="Floating Pomo Bunny widget" hidden>
        <img src="${bgUrl}" alt="" aria-hidden="true" class="floating-bg" />
        <svg class="widget-border" viewBox="0 0 270 92" aria-hidden="true">
          <path d="M 32 3.2 Q 95 2.1, 150 3.5 Q 210 2.3, 238 3.2 Q 266.8 3.2, 266.8 32 Q 267.4 46, 266.6 60 Q 266.6 88.8, 238 88.8 Q 175 89.6, 120 88.6 Q 65 89.4, 32 88.8 Q 3.2 88.8, 3.2 60 Q 2.6 46, 3.4 32 Q 3.4 3.2, 32 3.2 Z" fill="none" stroke="#1a2ab8" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />
        </svg>
        <button type="button" class="floating-close" aria-label="Close floating widget">×</button>
        <div class="floating-bunny-box">
          <img src="${bunnyUrl}" alt="Pomo Bunny" class="floating-bunny" style="opacity: 1" />
          <img alt="" aria-hidden="true" class="floating-bunny" style="opacity: 0" />
          <img alt="" aria-hidden="true" class="floating-bunny" style="opacity: 0" />
          <img alt="" aria-hidden="true" class="floating-bunny" style="opacity: 0" />
          <button type="button" class="floating-pause-btn" aria-label="Pause timer">
            <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
              <circle cx="15" cy="15" r="12.5" fill="#0d23c2" />
              <g transform="translate(7, 7)">
                <rect x="4.2" y="3.8" width="2.1" height="8.4" rx="0.8" fill="currentColor" />
                <rect x="7.7" y="3.8" width="2.1" height="8.4" rx="0.8" fill="currentColor" />
              </g>
            </svg>
          </button>
        </div>
        <div class="floating-meta">
          <span class="floating-timer">${cachedTimer}</span>
          <span class="floating-task" hidden></span>
        </div>
      </aside>
    `;

    (document.body || document.documentElement).appendChild(host);
    widget = shadow.querySelector(".floating-widget");
    bgImgEl = shadow.querySelector(".floating-bg");
    timerEl = shadow.querySelector(".floating-timer");
    taskEl = shadow.querySelector(".floating-task");
    pauseBtn = shadow.querySelector(".floating-pause-btn");
    pauseBarsEl = pauseBtn.querySelector("g");
    bunnyLayers = Array.from(shadow.querySelectorAll(".floating-bunny"));
    activeBunnySlot = 0;
    borderPathEl = shadow.querySelector(".widget-border path");
    pauseCircleEl = pauseBtn.querySelector("circle");
    const closeBtn = shadow.querySelector(".floating-close");

    renderPauseButton();
    applyThemeToWidget();

    pauseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      togglePlayPauseFromWidget();
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(false);
      if (hasChromeStorage) {
        chrome.storage.local.set({ [STORAGE_KEY]: false });
      }
    });

    let drag = null;
    widget.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".floating-close, .floating-pause-btn")) return;
      widget.classList.add("dragging");
      widget.setPointerCapture(e.pointerId);
      const rect = widget.getBoundingClientRect();
      drag = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
    });

    widget.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const next = clampPos(e.clientX - drag.offsetX, e.clientY - drag.offsetY);
      widget.style.left = `${next.x}px`;
      widget.style.top = `${next.y}px`;
      widget.style.right = "auto";
      widget.style.bottom = "auto";
    });

    widget.addEventListener("pointerup", () => {
      if (!drag) return;
      drag = null;
      widget.classList.remove("dragging");
      const rect = widget.getBoundingClientRect();
      cachedPos = { x: rect.left, y: rect.top };
      if (hasChromeStorage) {
        chrome.storage.local.set({ [POS_KEY]: cachedPos });
      }
    });

    window.addEventListener("resize", () => {
      if (!widget || widget.hidden) return;
      const rect = widget.getBoundingClientRect();
      applyPos({ x: rect.left, y: rect.top });
    });

    if (cachedPos) applyPos(cachedPos);

    return widget;
  }

  function setOpen(open) {
    if (open) {
      const el = ensureWidget();
      if (cachedPos) applyPos(cachedPos);
      updateWidgetDisplay();
      el.hidden = false;
      if (!widgetDisplayTicker) {
        widgetDisplayTicker = setInterval(updateWidgetDisplay, 250);
      }
    } else {
      if (widget) widget.hidden = true;
      if (widgetDisplayTicker) {
        clearInterval(widgetDisplayTicker);
        widgetDisplayTicker = null;
      }
    }
  }

  if (hasChromeStorage) {
    ensureDocumentFontFace();
    chrome.storage.local.get(
      [STORAGE_KEY, POS_KEY, TIMER_KEY, STATE_KEY, MONO_KEY, DARK_KEY, YAY_UNTIL_KEY, REDUCED_MOTION_KEY],
      (res) => {
        if (res[POS_KEY]) cachedPos = res[POS_KEY];
        if (res[TIMER_KEY]) cachedTimer = res[TIMER_KEY];
        if (res[STATE_KEY]) timerState = res[STATE_KEY];
        if (typeof res[MONO_KEY] === "boolean") cachedMono = res[MONO_KEY];
        if (typeof res[DARK_KEY] === "boolean") cachedDark = res[DARK_KEY];
        if (typeof res[YAY_UNTIL_KEY] === "number") cachedYayUntil = res[YAY_UNTIL_KEY];
        if (typeof res[REDUCED_MOTION_KEY] === "boolean") cachedReducedMotion = res[REDUCED_MOTION_KEY];
        if (res[STORAGE_KEY]) {
          setOpen(true);
        }
        applyThemeToWidget();
      }
    );

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[POS_KEY] && changes[POS_KEY].newValue) {
        cachedPos = changes[POS_KEY].newValue;
        applyPos(cachedPos);
      }
      if (changes[TIMER_KEY] && changes[TIMER_KEY].newValue) {
        cachedTimer = changes[TIMER_KEY].newValue;
        updateWidgetDisplay();
      }
      if (changes[STATE_KEY]) {
        timerState = changes[STATE_KEY].newValue;
        updateWidgetDisplay();
      }
      if (changes[YAY_UNTIL_KEY]) {
        cachedYayUntil = Number(changes[YAY_UNTIL_KEY].newValue) || 0;
        updateWidgetBunny();
      }
      if (changes[REDUCED_MOTION_KEY]) {
        cachedReducedMotion = Boolean(changes[REDUCED_MOTION_KEY].newValue);
        bunnyLayers.forEach((l) => {
          l.style.transition = cachedReducedMotion ? "none" : "opacity 0.35s ease";
          l.dataset.currentGif = "";
        });
        updateWidgetBunny();
      }
      if (changes[STORAGE_KEY]) {
        setOpen(Boolean(changes[STORAGE_KEY].newValue));
      }
      if (changes[MONO_KEY]) {
        cachedMono = Boolean(changes[MONO_KEY].newValue);
        applyThemeToWidget();
      }
      if (changes[DARK_KEY]) {
        cachedDark = Boolean(changes[DARK_KEY].newValue);
        applyThemeToWidget();
      }
    });
  }
})();