(() => {
  const STORAGE_KEY = "pomoBunnyFloatingOpen";
  const STATE_KEY = "pomoBunnyState";
  const TIMER_KEY = "pomoBunnyTimerText";
  const MONO_KEY = "pomoBunnyMonoTheme";
  const DARK_KEY = "pomoBunnyDarkMode";
  const YAY_UNTIL_KEY = "pomoBunnyYayUntil";
  const VOLUME_KEY = "pomoBunnyNoiseVolume";
  const REDUCED_MOTION_KEY = "pomoBunnyReducedMotion";
  const HOLD_CANCEL_MS = 1200;

  const hasChromeStorage =
    typeof chrome !== "undefined" &&
    chrome.storage &&
    chrome.storage.local;

  const hasChromeRuntime =
    typeof chrome !== "undefined" &&
    chrome.runtime &&
    typeof chrome.runtime.sendMessage === "function";

  const svg = document.querySelector(".card-border");
  const card = document.querySelector(".card");
  const mainView = document.getElementById("main-view");
  const settingsView = document.getElementById("settings-view");

  const bunnyImg = document.getElementById("bunny-img");
  const mainTimerDisplay = document.getElementById("main-timer-display");
  const phaseLabel = document.getElementById("phase-label");
  const cycleDots = document.getElementById("cycle-dots");
  const taskListEl = document.getElementById("task-list");
  const addTaskBtn = document.getElementById("add-task-btn");

  const startBtn = document.getElementById("start-focus-btn");
  const startIcon = document.getElementById("start-icon");
  const startText = document.getElementById("start-text");
  const skipBtn = document.getElementById("skip-btn");
  const cancelBtn = document.getElementById("cancel-btn");

  const soundBtn = document.getElementById("sound-toggle-btn");
  const soundIconSvg = document.getElementById("sound-icon-svg");
  const floatBtn = document.getElementById("float-toggle-btn");
  const sunBtn = document.getElementById("sun-btn");
  const darkModeBtn = document.getElementById("dark-mode-btn");
  const settingsOpenBtn = document.getElementById("settings-open-btn");
  const settingsBackBtn = document.getElementById("settings-back-btn");

  const focusMinInput = document.getElementById("focus-min-input");
  const shortBreakInput = document.getElementById("short-break-input");
  const longBreakInput = document.getElementById("long-break-input");
  const sessionsBeforeLongInput = document.getElementById("sessions-before-long-input");
  const noiseVolumeInput = document.getElementById("noise-volume-input");
  const autoBreakCheck = document.getElementById("auto-break-check");
  const autoStartFocusCheck = document.getElementById("auto-start-focus-check");
  const monoThemeCheck = document.getElementById("mono-theme-check");
  const darkModeCheck = document.getElementById("dark-mode-check");
  const reducedMotionCheck = document.getElementById("reduced-motion-check");

  const focusMinVal = document.getElementById("focus-min-val");
  const shortBreakVal = document.getElementById("short-break-val");
  const longBreakVal = document.getElementById("long-break-val");
  const sessionsBeforeLongVal = document.getElementById("sessions-before-long-val");
  const noiseVolumeVal = document.getElementById("noise-volume-val");

  let state = {
    phase: "focus",
    running: false,
    endTime: null,
    remainingSec: 25 * 60,
    completedSessions: 0,
    cycleSessionsDone: 0,
    sessionsBeforeLongBreak: 4,
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    autoBreak: false,
    autoStartFocus: false,
    tasks: [],
    selectedTaskId: null,
    addingTask: false
  };

  let monoTheme = false;
  let darkMode = false;
  let yayUntil = 0;
  let noiseVolume = 0.5;
  let reducedMotion = false;
  let displayInterval = null;
  let cancelHoldTimer = null;

  const bunnyLayers = [];
  let activeSlotIndex = 0;

  function syncSliderLabels() {
    if (focusMinVal) focusMinVal.textContent = `${state.focusMin}m`;
    if (shortBreakVal) shortBreakVal.textContent = `${state.shortBreakMin}m`;
    if (longBreakVal) longBreakVal.textContent = `${state.longBreakMin}m`;
    if (sessionsBeforeLongVal) sessionsBeforeLongVal.textContent = `${state.sessionsBeforeLongBreak}`;
    if (noiseVolumeVal) noiseVolumeVal.textContent = `${Math.round(noiseVolume * 100)}%`;
  }

  function initBunnyStack() {
    if (!bunnyImg || bunnyLayers.length > 0) return;
    const parent = bunnyImg.parentElement;
    if (!parent) return;

    bunnyImg.style.opacity = "0";
    bunnyImg.style.pointerEvents = "none";

    for (let i = 0; i < 4; i++) {
      const layer = document.createElement("img");
      layer.alt = i === 0 ? "Pomo Bunny" : "";
      layer.setAttribute("aria-hidden", i === 0 ? "false" : "true");
      layer.className = bunnyImg.className;
      layer.style.position = "absolute";
      layer.style.transition = reducedMotion ? "none" : "opacity 0.35s ease";
      layer.style.opacity = i === 0 ? "1" : "0";
      parent.appendChild(layer);
      bunnyLayers.push(layer);
    }
  }

  function freezeFirstFrameIfReducedMotion(imgEl) {
    if (!reducedMotion || !imgEl.complete || !imgEl.naturalWidth) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = imgEl.naturalWidth;
      canvas.height = imgEl.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(imgEl, 0, 0);
      imgEl.src = canvas.toDataURL("image/png");
    } catch {}
  }

  // Deterministic organic pen wobble helper
  function jitter(seed, index, amp = 0.75) {
    const val = Math.sin(seed * 13.37 + index * 7.91) * 43758.5453;
    const frac = val - Math.floor(val);
    return (frac * 2 - 1) * amp;
  }

  // Builds a visibly hand-drawn pill path (not a stiff rectangle)
  function buildHandPillPath(w, h, pad, seed) {
    const r = Math.min((h - pad * 2) * 0.46, 13);
    const x0 = pad + jitter(seed, 1, 0.5);
    const y0 = pad + jitter(seed, 2, 0.45);
    const x1 = w - pad + jitter(seed, 3, 0.5);
    const y1 = h - pad + jitter(seed, 4, 0.45);

    const xm1 = w * 0.33;
    const ymTop1 = y0 + jitter(seed, 5, 0.65);
    const xm2 = w * 0.68;
    const ymTop2 = y0 + jitter(seed, 6, 0.65);

    const ymBot1 = y1 + jitter(seed, 7, 0.65);
    const ymBot2 = y1 + jitter(seed, 8, 0.65);

    const xLeftMid = x0 + jitter(seed, 9, 0.55);
    const xRightMid = x1 + jitter(seed, 10, 0.55);

    return [
      `M ${(x0 + r).toFixed(1)} ${y0.toFixed(1)}`,
      `Q ${xm1.toFixed(1)} ${ymTop1.toFixed(1)}, ${(w * 0.5).toFixed(1)} ${(y0 + jitter(seed, 11, 0.4)).toFixed(1)}`,
      `Q ${xm2.toFixed(1)} ${ymTop2.toFixed(1)}, ${(x1 - r).toFixed(1)} ${(y0 + jitter(seed, 12, 0.4)).toFixed(1)}`,
      `C ${(x1 - r * 0.25).toFixed(1)} ${y0.toFixed(1)}, ${xRightMid.toFixed(1)} ${(y0 + r * 0.35).toFixed(1)}, ${xRightMid.toFixed(1)} ${(h * 0.5).toFixed(1)}`,
      `C ${xRightMid.toFixed(1)} ${(y1 - r * 0.35).toFixed(1)}, ${(x1 - r * 0.25).toFixed(1)} ${y1.toFixed(1)}, ${(x1 - r).toFixed(1)} ${y1.toFixed(1)}`,
      `Q ${xm2.toFixed(1)} ${ymBot2.toFixed(1)}, ${(w * 0.5).toFixed(1)} ${(y1 + jitter(seed, 13, 0.4)).toFixed(1)}`,
      `Q ${xm1.toFixed(1)} ${ymBot1.toFixed(1)}, ${(x0 + r).toFixed(1)} ${(y1 + jitter(seed, 14, 0.4)).toFixed(1)}`,
      `C ${(x0 + r * 0.25).toFixed(1)} ${y1.toFixed(1)}, ${xLeftMid.toFixed(1)} ${(y1 - r * 0.35).toFixed(1)}, ${xLeftMid.toFixed(1)} ${(h * 0.5).toFixed(1)}`,
      `C ${xLeftMid.toFixed(1)} ${(y0 + r * 0.35).toFixed(1)}, ${(x0 + r * 0.25).toFixed(1)} ${y0.toFixed(1)}, ${(x0 + r).toFixed(1)} ${y0.toFixed(1)}`,
      `Z`
    ].join(" ");
  }

  // Builds a visibly hand-drawn wobbly circle
  function buildHandCirclePath(size, pad, seed) {
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - pad;
    const pts = [];
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const rr = r + jitter(seed, i + 20, 0.55);
      pts.push({
        x: cx + Math.cos(a) * rr,
        y: cy + Math.sin(a) * rr
      });
    }
    let d = "";
    for (let i = 0; i < steps; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % steps];
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      if (i === 0) {
        const prev = pts[steps - 1];
        d += `M ${((prev.x + p0.x) / 2).toFixed(2)} ${((prev.y + p0.y) / 2).toFixed(2)} `;
      }
      d += `Q ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${midY.toFixed(2)} `;
    }
    return d + "Z";
  }

  function renderPillSvg(targetEl, { fill = "none", stroke = "var(--ink)", strokeWidth = "1.2", seed = 1, doublePass = false } = {}) {
    if (!targetEl) return;
    let svgEl = targetEl.querySelector(":scope > .hand-svg");
    if (!svgEl) {
      svgEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svgEl.setAttribute("class", "hand-svg");
      svgEl.setAttribute("aria-hidden", "true");
      targetEl.prepend(svgEl);
    }
    const w = targetEl.offsetWidth || 268;
    const h = targetEl.offsetHeight || 31;
    const d1 = buildHandPillPath(w, h, 1.4, seed);
    let paths = `<path d="${d1}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
    if (doublePass) {
      const d2 = buildHandPillPath(w, h, 2.3, seed + 5.3);
      paths += `<path d="${d2}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round" />`;
    }
    svgEl.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svgEl.innerHTML = paths;
  }

  function renderCircleSvg(targetEl, { fill = "none", stroke = "var(--ink)", strokeWidth = "1.2", seed = 1 } = {}) {
    if (!targetEl) return;
    let svgEl = targetEl.querySelector(":scope > .hand-svg");
    if (!svgEl) {
      svgEl = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svgEl.setAttribute("class", "hand-svg");
      svgEl.setAttribute("aria-hidden", "true");
      targetEl.prepend(svgEl);
    }
    const size = targetEl.offsetWidth || 34;
    const d = buildHandCirclePath(size, 1.5, seed);
    svgEl.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svgEl.innerHTML = `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`;
  }

  function drawHandBorder() {
    if (!svg || !card) return;
    const w = card.clientWidth || 308;
    const h = card.clientHeight || 468;
    const r = 13;
    const pad = 2.5;

    const d = [
      `M ${r} ${pad}`,
      `Q ${w * 0.28} ${pad - 0.8}, ${w * 0.54} ${pad + 0.5}`,
      `Q ${w * 0.8} ${pad - 0.5}, ${w - r} ${pad + 0.4}`,
      `Q ${w - pad} ${pad + 0.4}, ${w - pad} ${r}`,
      `Q ${w - pad + 0.7} ${h * 0.35}, ${w - pad - 0.5} ${h * 0.65}`,
      `Q ${w - pad + 0.4} ${h * 0.85}, ${w - pad - 0.3} ${h - r}`,
      `Q ${w - pad - 0.3} ${h - pad}, ${w - r} ${h - pad}`,
      `Q ${w * 0.65} ${h - pad + 0.7}, ${w * 0.38} ${h - pad - 0.4}`,
      `Q ${w * 0.18} ${h - pad + 0.5}, ${r} ${h - pad - 0.3}`,
      `Q ${pad} ${h - pad - 0.3}, ${pad} ${h - r}`,
      `Q ${pad - 0.7} ${h * 0.62}, ${pad + 0.5} ${h * 0.32}`,
      `Q ${pad - 0.4} ${h * 0.15}, ${pad + 0.3} ${r}`,
      `Q ${pad + 0.3} ${pad}, ${r} ${pad}`,
      `Z`
    ].join(" ");

    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.innerHTML = `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />`;
  }

  function drawControlSketches() {
    renderPillSvg(startBtn, {
      fill: "var(--button-fill)",
      stroke: "var(--button-fill)",
      strokeWidth: "1.3",
      seed: 42,
      doublePass: true
    });
    renderCircleSvg(skipBtn, {
      fill: "var(--row-fill)",
      stroke: "var(--ink)",
      strokeWidth: "1.25",
      seed: 77
    });
    renderCircleSvg(cancelBtn, {
      fill: "var(--row-fill)",
      stroke: "var(--ink)",
      strokeWidth: "1.2",
      seed: 91
    });
  }

  function getActiveAssetConfig() {
    if (monoTheme && darkMode) {
      return { folder: "white-assets", idle: "white-bunny.gif" };
    }
    if (monoTheme) {
      return { folder: "black-assets", idle: "black-bunny.gif" };
    }
    if (darkMode) {
      return { folder: "pink-assets", idle: "pink-bunny.gif" };
    }
    return { folder: "blue-assets", idle: "bunny.gif" };
  }

  // Order: 1) cheer, 2) break phase while running, 3) running, 4) idle
  function getBunnyGifPath() {
    const { folder, idle } = getActiveAssetConfig();

    if (yayUntil && Date.now() < yayUntil) {
      return `${folder}/Yay_bunny.gif`;
    }
    if (state.running && (state.phase === "short" || state.phase === "long")) {
      return `${folder}/Napping_Bunny.gif`;
    }
    if (state.running) {
      return `${folder}/WorkingBunny.gif`;
    }
    return idle;
  }

  function updateBunnyImage() {
    initBunnyStack();
    if (bunnyLayers.length === 0) return;

    const targetSrc = getBunnyGifPath();
    const currentLayer = bunnyLayers[activeSlotIndex];
    if (currentLayer && currentLayer.dataset.currentGif === targetSrc) return;

    const nextSlot = (activeSlotIndex + 1) % bunnyLayers.length;
    const nextLayer = bunnyLayers[nextSlot];
    nextLayer.dataset.currentGif = targetSrc;
    nextLayer.style.transition = reducedMotion ? "none" : "opacity 0.35s ease";

    nextLayer.onload = () => {
      freezeFirstFrameIfReducedMotion(nextLayer);
      nextLayer.style.opacity = "1";
      bunnyLayers.forEach((l, idx) => {
        if (idx !== nextSlot) l.style.opacity = "0";
      });
      activeSlotIndex = nextSlot;
    };

    nextLayer.onerror = () => {
      const { idle } = getActiveAssetConfig();
      nextLayer.onerror = null;
      nextLayer.src = idle;
    };

    nextLayer.src = targetSrc;
  }

  function refreshThemeVisuals() {
    bunnyLayers.forEach((l) => {
      l.dataset.currentGif = "";
    });
    updateBunnyImage();
    drawHandBorder();
    drawControlSketches();
    renderTasks();
  }

  function applyMonoTheme(enabled, syncStorage = true) {
    monoTheme = Boolean(enabled);
    document.body.classList.toggle("mono-theme", monoTheme);
    if (sunBtn) sunBtn.setAttribute("aria-pressed", String(monoTheme));
    if (monoThemeCheck) monoThemeCheck.checked = monoTheme;
    refreshThemeVisuals();
    if (syncStorage && hasChromeStorage) {
      chrome.storage.local.set({ [MONO_KEY]: monoTheme });
    }
  }

  function applyDarkMode(enabled, syncStorage = true) {
    darkMode = Boolean(enabled);
    document.body.classList.toggle("dark-mode", darkMode);
    if (darkModeBtn) darkModeBtn.setAttribute("aria-pressed", String(darkMode));
    if (darkModeCheck) darkModeCheck.checked = darkMode;
    refreshThemeVisuals();
    if (syncStorage && hasChromeStorage) {
      chrome.storage.local.set({ [DARK_KEY]: darkMode });
    }
  }

  function applyReducedMotion(enabled, syncStorage = true) {
    reducedMotion = Boolean(enabled);
    document.body.classList.toggle("reduced-motion", reducedMotion);
    if (reducedMotionCheck) reducedMotionCheck.checked = reducedMotion;
    bunnyLayers.forEach((l) => {
      l.style.transition = reducedMotion ? "none" : "opacity 0.35s ease";
      l.dataset.currentGif = "";
    });
    updateBunnyImage();
    if (syncStorage && hasChromeStorage) {
      chrome.storage.local.set({ [REDUCED_MOTION_KEY]: reducedMotion });
    }
  }

  function formatTime(sec) {
    const safe = Math.max(0, Math.ceil(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function getPhaseDurationSec(phase) {
    if (phase === "short") return state.shortBreakMin * 60;
    if (phase === "long") return state.longBreakMin * 60;
    return state.focusMin * 60;
  }

  function getCurrentRemaining() {
    if (state.running && state.endTime) {
      return Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));
    }
    return state.remainingSec;
  }

  function syncTimerDisplay() {
    const formatted = formatTime(getCurrentRemaining());
    if (mainTimerDisplay) {
      mainTimerDisplay.textContent = formatted;
      mainTimerDisplay.setAttribute("aria-label", formatted);
    }
    updateBunnyImage();
  }

  function saveStatePatch(patch = {}) {
    state = { ...state, ...patch };
    if (hasChromeRuntime) {
      chrome.runtime.sendMessage({ type: "UPDATE_STATE", patch }).catch(() => {});
    } else if (hasChromeStorage) {
      chrome.storage.local.set({
        [STATE_KEY]: state,
        [TIMER_KEY]: formatTime(getCurrentRemaining())
      });
    }
  }

  function renderDots() {
    if (!cycleDots) return;
    const target = Math.max(1, Number(state.sessionsBeforeLongBreak) || 4);
    const filledCount = Math.min(target, state.cycleSessionsDone || 0);
    const dots = cycleDots.querySelectorAll(".dot");
    dots.forEach((dot, idx) => {
      dot.classList.toggle("filled", idx < filledCount);
    });
  }

  function renderControls() {
    if (phaseLabel) {
      if (state.phase === "short") phaseLabel.textContent = "Short Break";
      else if (state.phase === "long") phaseLabel.textContent = "Long Break";
      else phaseLabel.textContent = "Focus";
    }

    if (startIcon && startText) {
      if (state.running) {
        startIcon.textContent = "❚❚";
        startText.textContent = "Pause";
      } else {
        startIcon.textContent = "▶";
        startText.textContent = state.phase === "focus" ? "Start Focus" : "Start Break";
      }
    }

    const fullSec = getPhaseDurationSec(state.phase);
    const isModified = state.running || getCurrentRemaining() < fullSec;
    if (cancelBtn) {
      cancelBtn.disabled = !isModified;
      cancelBtn.classList.toggle("disabled-btn", !isModified);
    }
  }

  function renderTasks() {
    if (!taskListEl) return;
    taskListEl.innerHTML = "";

    state.tasks.forEach((task, idx) => {
      const li = document.createElement("li");
      li.className = "task-row";
      const isSelected = task.id === state.selectedTaskId;
      if (isSelected) li.classList.add("selected");
      if (task.done) li.classList.add("done");

      const circle = document.createElement("button");
      circle.type = "button";
      circle.className = "task-circle";
      circle.setAttribute("aria-label", task.done ? "Mark incomplete" : "Mark complete");
      circle.addEventListener("click", (e) => {
        e.stopPropagation();
        task.done = !task.done;
        saveStatePatch({ tasks: state.tasks });
        renderTasks();
      });

      const span = document.createElement("span");
      span.className = "task-text";
      span.textContent = task.text;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "task-trailing";
      delBtn.textContent = "×";
      delBtn.setAttribute("aria-label", "Delete task");
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const nextTasks = state.tasks.filter((t) => t.id !== task.id);
        const nextSelected =
          state.selectedTaskId === task.id ? (nextTasks[0]?.id ?? null) : state.selectedTaskId;
        saveStatePatch({ tasks: nextTasks, selectedTaskId: nextSelected });
        renderTasks();
      });

      li.addEventListener("click", () => {
        saveStatePatch({ selectedTaskId: task.id });
        renderTasks();
      });

      li.append(circle, span, delBtn);
      taskListEl.appendChild(li);

      renderPillSvg(li, {
        fill: isSelected ? "var(--selected-fill)" : "var(--row-fill)",
        stroke: "var(--ink)",
        strokeWidth: "1.15",
        seed: idx * 3 + 11
      });
      renderCircleSvg(circle, {
        fill: task.done ? "var(--ink)" : "none",
        stroke: "var(--ink)",
        strokeWidth: "1.15",
        seed: idx * 5 + 3
      });
    });

    if (state.addingTask) {
      const li = document.createElement("li");
      li.className = "task-row input-row";

      const input = document.createElement("input");
      input.type = "text";
      input.className = "task-input";
      input.placeholder = "New task...";
      input.setAttribute("aria-label", "Task input");

      // Enter keeps input open; empty Enter closes it
      const commitTask = () => {
        const val = input.value.trim();
        if (!val) {
          state.addingTask = false;
          renderTasks();
          return;
        }
        const newTask = { id: crypto.randomUUID(), text: val, done: false };
        const nextTasks = [...state.tasks, newTask];
        saveStatePatch({ tasks: nextTasks, selectedTaskId: newTask.id });
        input.value = "";
        renderTasks();
      };

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitTask();
        } else if (e.key === "Escape") {
          state.addingTask = false;
          renderTasks();
        }
      });

      const enterBtn = document.createElement("button");
      enterBtn.type = "button";
      enterBtn.className = "task-trailing";
      enterBtn.textContent = "↵";
      enterBtn.setAttribute("aria-label", "Save task");
      enterBtn.addEventListener("click", commitTask);

      li.append(input, enterBtn);
      taskListEl.appendChild(li);

      renderPillSvg(li, {
        fill: "var(--row-fill)",
        stroke: "var(--ink)",
        strokeWidth: "1.2",
        seed: 109
      });
      setTimeout(() => input.focus(), 0);
    }

    drawHandBorder();
    drawControlSketches();
  }

  function ensureDisplayTicker() {
    if (displayInterval) clearInterval(displayInterval);
    displayInterval = setInterval(syncTimerDisplay, 250);
  }

  function renderAll() {
    syncTimerDisplay();
    renderDots();
    renderControls();
    updateBunnyImage();
    renderTasks();
    if (focusMinInput) focusMinInput.value = state.focusMin;
    if (shortBreakInput) shortBreakInput.value = state.shortBreakMin;
    if (longBreakInput) longBreakInput.value = state.longBreakMin;
    if (sessionsBeforeLongInput) sessionsBeforeLongInput.value = state.sessionsBeforeLongBreak;
    if (noiseVolumeInput) noiseVolumeInput.value = String(noiseVolume);
    if (autoBreakCheck) autoBreakCheck.checked = state.autoBreak;
    if (autoStartFocusCheck) autoStartFocusCheck.checked = state.autoStartFocus;
    if (monoThemeCheck) monoThemeCheck.checked = monoTheme;
    if (darkModeCheck) darkModeCheck.checked = darkMode;
    if (reducedMotionCheck) reducedMotionCheck.checked = reducedMotion;
    syncSliderLabels();
  }

  startBtn?.addEventListener("click", () => {
    if (hasChromeRuntime) {
      chrome.runtime.sendMessage({ type: "TOGGLE_RUN" }).catch(() => {});
    }
  });

  skipBtn?.addEventListener("click", () => {
    if (hasChromeRuntime) {
      chrome.runtime.sendMessage({ type: "SKIP_PHASE" }).catch(() => {});
    }
  });

  function clearCancelHold() {
    if (cancelHoldTimer) {
      clearTimeout(cancelHoldTimer);
      cancelHoldTimer = null;
    }
    cancelBtn?.classList.remove("holding");
  }

  cancelBtn?.addEventListener("pointerdown", () => {
    if (cancelBtn.disabled) return;
    clearCancelHold();
    cancelBtn.classList.add("holding");
    cancelHoldTimer = setTimeout(() => {
      cancelHoldTimer = null;
      cancelBtn.classList.remove("holding");
      if (hasChromeRuntime) {
        chrome.runtime.sendMessage({ type: "CANCEL_PHASE" }).catch(() => {});
      }
    }, HOLD_CANCEL_MS);
  });

  ["pointerup", "pointerleave", "pointercancel"].forEach((evtName) => {
    cancelBtn?.addEventListener(evtName, clearCancelHold);
  });

  addTaskBtn?.addEventListener("click", () => {
    state.addingTask = true;
    renderTasks();
  });

  // Brown noise toggle via offscreen document
  let voiceOn = false;

  function renderSoundIcon() {
    if (!soundIconSvg) return;
    soundIconSvg.innerHTML = voiceOn
      ? `<path d="M3.5 8H6.5L10.5 4.5V15.5L6.5 12H3.5V8Z" />
         <path d="M13.8 7.6a3.5 3.5 0 0 1 0 4.8" />
         <path d="M16.2 5.6a6.4 6.4 0 0 1 0 8.8" />`
      : `<path d="M3.5 8H6.5L10.5 4.5V15.5L6.5 12H3.5V8Z" />
         <path d="M13.5 7.5L17.5 12.5M17.5 7.5L13.5 12.5" />`;
  }

  soundBtn?.addEventListener("click", () => {
    voiceOn = !voiceOn;
    soundBtn.setAttribute("aria-pressed", String(voiceOn));
    renderSoundIcon();
    if (hasChromeRuntime) {
      chrome.runtime.sendMessage({
        type: voiceOn ? "START_BROWN_NOISE" : "STOP_BROWN_NOISE",
        volume: noiseVolume
      }).catch(() => {});
    }
  });

  noiseVolumeInput?.addEventListener("input", () => {
    const val = Math.max(0, Math.min(1, Number(noiseVolumeInput.value)));
    noiseVolume = Number.isNaN(val) ? 0.5 : val;
    syncSliderLabels();
    if (hasChromeStorage) {
      chrome.storage.local.set({ [VOLUME_KEY]: noiseVolume });
    }
    if (hasChromeRuntime && voiceOn) {
      chrome.runtime.sendMessage({ type: "SET_BROWN_NOISE_VOLUME", volume: noiseVolume }).catch(() => {});
    }
  });

  // Floating widget toggle
  let floatOpen = false;

  function setFloatingOpen(open, syncStorage = true) {
    floatOpen = Boolean(open);
    if (floatBtn) floatBtn.setAttribute("aria-pressed", String(floatOpen));
    if (syncStorage && hasChromeStorage) {
      chrome.storage.local.set({ [STORAGE_KEY]: floatOpen });
    }
  }

  floatBtn?.addEventListener("click", () => {
    setFloatingOpen(!floatOpen);
  });

  sunBtn?.addEventListener("click", () => {
    applyMonoTheme(!monoTheme, true);
  });

  darkModeBtn?.addEventListener("click", () => {
    applyDarkMode(!darkMode, true);
  });

  // Settings
  settingsOpenBtn?.addEventListener("click", () => {
    if (!mainView || !settingsView) return;
    mainView.hidden = true;
    settingsView.hidden = false;
    drawHandBorder();
  });

  settingsBackBtn?.addEventListener("click", () => {
    if (!mainView || !settingsView) return;
    settingsView.hidden = true;
    mainView.hidden = false;
    drawHandBorder();
    drawControlSketches();
  });

  focusMinInput?.addEventListener("input", () => {
    const focusMin = Math.max(1, Math.min(120, Number(focusMinInput.value) || 25));
    const patch = { focusMin };
    if (state.phase === "focus" && !state.running) {
      patch.remainingSec = focusMin * 60;
    }
    saveStatePatch(patch);
    syncSliderLabels();
    renderAll();
  });

  shortBreakInput?.addEventListener("input", () => {
    const shortBreakMin = Math.max(1, Math.min(30, Number(shortBreakInput.value) || 5));
    const patch = { shortBreakMin };
    if (state.phase === "short" && !state.running) {
      patch.remainingSec = shortBreakMin * 60;
    }
    saveStatePatch(patch);
    syncSliderLabels();
    renderAll();
  });

  longBreakInput?.addEventListener("input", () => {
    const longBreakMin = Math.max(1, Math.min(60, Number(longBreakInput.value) || 15));
    const patch = { longBreakMin };
    if (state.phase === "long" && !state.running) {
      patch.remainingSec = longBreakMin * 60;
    }
    saveStatePatch(patch);
    syncSliderLabels();
    renderAll();
  });

  sessionsBeforeLongInput?.addEventListener("input", () => {
    const sessionsBeforeLongBreak = Math.max(1, Math.min(8, Number(sessionsBeforeLongInput.value) || 4));
    saveStatePatch({ sessionsBeforeLongBreak });
    syncSliderLabels();
    renderDots();
  });

  autoBreakCheck?.addEventListener("change", () => {
    saveStatePatch({ autoBreak: autoBreakCheck.checked });
  });

  autoStartFocusCheck?.addEventListener("change", () => {
    saveStatePatch({ autoStartFocus: autoStartFocusCheck.checked });
  });

  monoThemeCheck?.addEventListener("change", () => {
    applyMonoTheme(monoThemeCheck.checked, true);
  });

  darkModeCheck?.addEventListener("change", () => {
    applyDarkMode(darkModeCheck.checked, true);
  });

  reducedMotionCheck?.addEventListener("change", () => {
    applyReducedMotion(reducedMotionCheck.checked, true);
  });

  window.addEventListener("resize", () => {
    drawHandBorder();
    drawControlSketches();
  });

  if (hasChromeStorage) {
    chrome.storage.local.get(
      [STORAGE_KEY, STATE_KEY, MONO_KEY, DARK_KEY, YAY_UNTIL_KEY, VOLUME_KEY, REDUCED_MOTION_KEY],
      (res) => {
        if (typeof res[STORAGE_KEY] === "boolean") {
          setFloatingOpen(res[STORAGE_KEY], false);
        }
        if (typeof res[MONO_KEY] === "boolean") {
          applyMonoTheme(res[MONO_KEY], false);
        }
        if (typeof res[DARK_KEY] === "boolean") {
          applyDarkMode(res[DARK_KEY], false);
        }
        if (typeof res[REDUCED_MOTION_KEY] === "boolean") {
          applyReducedMotion(res[REDUCED_MOTION_KEY], false);
        }
        if (typeof res[VOLUME_KEY] === "number") {
          noiseVolume = res[VOLUME_KEY];
        }
        if (typeof res[YAY_UNTIL_KEY] === "number") {
          yayUntil = res[YAY_UNTIL_KEY];
        }
        if (res[STATE_KEY]) {
          state = { ...state, ...res[STATE_KEY], addingTask: false };
        }
        renderSoundIcon();
        renderAll();
        ensureDisplayTicker();
      }
    );

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[STORAGE_KEY]) {
        setFloatingOpen(Boolean(changes[STORAGE_KEY].newValue), false);
      }
      if (changes[MONO_KEY]) {
        applyMonoTheme(Boolean(changes[MONO_KEY].newValue), false);
      }
      if (changes[DARK_KEY]) {
        applyDarkMode(Boolean(changes[DARK_KEY].newValue), false);
      }
      if (changes[REDUCED_MOTION_KEY]) {
        applyReducedMotion(Boolean(changes[REDUCED_MOTION_KEY].newValue), false);
      }
      if (changes[VOLUME_KEY] && typeof changes[VOLUME_KEY].newValue === "number") {
        noiseVolume = changes[VOLUME_KEY].newValue;
        if (noiseVolumeInput) noiseVolumeInput.value = String(noiseVolume);
        syncSliderLabels();
      }
      if (changes[YAY_UNTIL_KEY]) {
        yayUntil = Number(changes[YAY_UNTIL_KEY].newValue) || 0;
        updateBunnyImage();
      }
      if (changes[STATE_KEY] && changes[STATE_KEY].newValue) {
        state = { ...state, ...changes[STATE_KEY].newValue, addingTask: false };
        renderAll();
      }
    });
  } else {
    renderSoundIcon();
    renderAll();
    ensureDisplayTicker();
  }
})();