const statusEl = document.getElementById("voiceStatus");
const chatEl = document.getElementById("chat");
const waveEl = document.getElementById("wave");
const authBoxEl = document.getElementById("authBox");
const passcodeInputEl = document.getElementById("passcodeInput");
const systemConnEl = document.getElementById("systemConn");
const brainStateEl = document.getElementById("brainState");
const networkStateEl = document.getElementById("networkState");
const micLoopStateEl = document.getElementById("micLoopState");
const speakerStateEl = document.getElementById("speakerState");
const alwaysOnMicBtnEl = document.getElementById("alwaysOnMicBtn");
const speakerToggleBtnEl = document.getElementById("speakerToggleBtn");
const hudSpeakerBtnEl = document.getElementById("hudSpeakerBtn");
const languageSelectEl = document.getElementById("language");

let recognition = null;
let voiceActive = false;
let alwaysOnMic = true;
let alwaysOnSpeaker = true;
let isSpeaking = false;
let restartTimer = null;
let sessionToken = null;
let activeAudio = null;

function setWaveActive(active) {
  if (!waveEl) return;
  if (active) {
    waveEl.classList.add("active");
  } else {
    waveEl.classList.remove("active");
  }
}

function syncAlwaysOnHudUi() {
  if (micLoopStateEl) {
    micLoopStateEl.textContent = alwaysOnMic ? (isSpeaking ? "ECHO LOCK" : "ON") : "PAUSED";
  }
  if (speakerStateEl) {
    speakerStateEl.textContent = alwaysOnSpeaker ? "ON" : "MUTED";
  }
  if (alwaysOnMicBtnEl) {
    alwaysOnMicBtnEl.textContent = alwaysOnMic ? "Always-On Mic: ON" : "Always-On Mic: PAUSED";
  }
  if (speakerToggleBtnEl) {
    speakerToggleBtnEl.textContent = alwaysOnSpeaker ? "Speaker: ON" : "Speaker: MUTED";
  }
  if (hudSpeakerBtnEl) {
    hudSpeakerBtnEl.textContent = alwaysOnSpeaker ? "🔊 SPEAKER: ON" : "🔇 SPEAKER: OFF";
  }
}

function clearRestartTimer() {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
}

function scheduleAutoResume(delayMs = 280) {
  clearRestartTimer();
  if (!alwaysOnMic || isSpeaking) return;
  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (alwaysOnMic && !isSpeaking && !voiceActive) {
      startVoice(false);
    }
  }, delayMs);
}

function pauseRecognitionForSpeech() {
  clearRestartTimer();
  if (recognition && voiceActive) {
    try {
      recognition.abort();
    } catch {
      // ignore abort error
    }
    voiceActive = false;
  }
}

async function speakNeha(text = "হ্যালো Boss! আমি নেহা এআই। বলুন কীভাবে সাহায্য করতে পারি?", langOverride) {
  if (!alwaysOnSpeaker || !text) {
    if (alwaysOnMic) scheduleAutoResume(200);
    return;
  }

  const lang = langOverride || languageSelectEl?.value || "bn-IN";
  stopPlaybackOnly();
  isSpeaking = true;
  pauseRecognitionForSpeech();
  syncAlwaysOnHudUi();

  const finishSpeaking = () => {
    isSpeaking = false;
    setWaveActive(false);
    syncAlwaysOnHudUi();
    statusEl.textContent = alwaysOnMic ? "LISTENING (ALWAYS-ON)..." : "NEHA AI READY";
    if (alwaysOnMic) {
      scheduleAutoResume(250);
    }
  };

  if (sessionToken) {
    try {
      statusEl.textContent = "SYNTHESIZING FEMALE VOICE...";
      const res = await fetch("/api/voice/speak", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ text: text.slice(0, 1500), preset: "neha-kore", locale: lang }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.audioBase64) {
          await new Promise((resolve) => {
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            activeAudio = audio;
            setWaveActive(true);
            statusEl.textContent = "NEHA AI SPEAKING (MIC PAUSED)";
            audio.onended = () => {
              if (activeAudio === audio) activeAudio = null;
              finishSpeaking();
              resolve();
            };
            audio.onerror = () => {
              if (activeAudio === audio) activeAudio = null;
              finishSpeaking();
              resolve();
            };
            const playPromise = audio.play();
            if (playPromise) {
              playPromise.catch(() => {
                if (activeAudio === audio) activeAudio = null;
                finishSpeaking();
                resolve();
              });
            }
          });
          return;
        }
      }
    } catch {
      // Fallback to browser SpeechSynthesis below
    }
  }

  if (!("speechSynthesis" in window)) {
    statusEl.textContent = "Speech synthesis unavailable";
    finishSpeaking();
    return;
  }

  await new Promise((resolve) => {
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = /[\u0980-\u09FF]/.test(text) ? "bn-IN" : lang;
    speech.rate = 0.96;
    speech.pitch = 1.06;
    speech.volume = 1;

    const voices = speechSynthesis.getVoices();
    const female = voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith(speech.lang.substring(0, 2).toLowerCase()) &&
        /female|zira|heera|kalpana|samantha|google/i.test(v.name),
    );
    if (female) speech.voice = female;

    speech.onstart = () => {
      statusEl.textContent = "NEHA AI SPEAKING (MIC PAUSED)";
      setWaveActive(true);
    };
    speech.onend = () => {
      finishSpeaking();
      resolve();
    };
    speech.onerror = () => {
      finishSpeaking();
      resolve();
    };

    speechSynthesis.speak(speech);
  });
}

function stopPlaybackOnly() {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if ("speechSynthesis" in window) {
    speechSynthesis.cancel();
  }
  isSpeaking = false;
  setWaveActive(false);
}

function stopVoice() {
  alwaysOnMic = false;
  clearRestartTimer();
  stopPlaybackOnly();
  if (recognition) {
    try {
      recognition.abort();
    } catch {
      // ignore
    }
  }
  voiceActive = false;
  syncAlwaysOnHudUi();
  statusEl.textContent = "ALWAYS-ON MIC PAUSED";
  persistHudVoiceSettings({ alwaysOnMic: false });
}

async function startVoice(userInitiated = false) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    statusEl.textContent = "Speech recognition unavailable";
    return;
  }

  if (userInitiated) {
    alwaysOnMic = true;
    syncAlwaysOnHudUi();
    persistHudVoiceSettings({ alwaysOnMic: true });
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        alwaysOnMic = false;
        syncAlwaysOnHudUi();
        statusEl.textContent = "MIC PERMISSION NEEDED (ALLOW IN BROWSER)";
        return;
      }
    }
  }
  if (isSpeaking || voiceActive) return;

  const rec = new SpeechRecognition();
  recognition = rec;
  rec.lang = languageSelectEl?.value || "bn-IN";
  rec.continuous = false;
  rec.interimResults = true;

  let lastTranscript = "";
  let sentForTurn = false;

  rec.onstart = () => {
    voiceActive = true;
    setWaveActive(true);
    syncAlwaysOnHudUi();
    statusEl.textContent = "LISTENING (ALWAYS-ON)...";
  };

  rec.onresult = (event) => {
    const finals = [];
    const interims = [];
    for (let i = 0; i < (event.results?.length || 0); i++) {
      const res = event.results[i];
      const part = res?.[0]?.transcript?.trim();
      if (!part) continue;
      if (res.isFinal === false) {
        interims.push(part);
      } else {
        finals.push(part);
      }
    }
    const preview = [...finals, ...interims].join(" ").trim();
    const msgInput = document.getElementById("message");
    if (preview && msgInput) {
      lastTranscript = preview;
      msgInput.value = preview;
      statusEl.textContent = `HEARD: ${preview}`;
    }
    const finalJoined = finals.join(" ").trim();
    if (finalJoined && !sentForTurn) {
      sentForTurn = true;
      msgInput.value = finalJoined;
      if (finalJoined.includes("বন্ধ") || /\b(exit|quit|stop)\b/i.test(finalJoined)) {
        stopVoice();
        void speakNeha("বিদায় Boss, মাইক্রোফোন বিরতি দিচ্ছি।", "bn-IN");
        return;
      }
      void sendMessage();
    }
  };

  rec.onerror = (event) => {
    voiceActive = false;
    setWaveActive(false);
    if (event?.error === "not-allowed" || event?.error === "service-not-allowed") {
      alwaysOnMic = false;
      syncAlwaysOnHudUi();
      statusEl.textContent = "MIC PERMISSION NEEDED (CLICK ALWAYS-ON MIC)";
      return;
    }
    if (event?.error === "audio-capture") {
      alwaysOnMic = false;
      syncAlwaysOnHudUi();
      statusEl.textContent = "NO MICROPHONE AUDIO CAPTURED";
      return;
    }
    if (alwaysOnMic && !isSpeaking) {
      scheduleAutoResume(600);
    }
  };

  rec.onend = () => {
    voiceActive = false;
    if (!sentForTurn && lastTranscript) {
      const msgInput = document.getElementById("message");
      if (msgInput) msgInput.value = lastTranscript;
      if (lastTranscript.includes("বন্ধ") || /\b(exit|quit|stop)\b/i.test(lastTranscript)) {
        stopVoice();
        void speakNeha("বিদায় Boss, মাইক্রোফোন বিরতি দিচ্ছি।", "bn-IN");
        return;
      }
      void sendMessage();
      return;
    }
    if (!isSpeaking) setWaveActive(false);
    if (alwaysOnMic && !isSpeaking) {
      scheduleAutoResume(300);
    }
  };

  try {
    rec.start();
  } catch {
    voiceActive = false;
    if (alwaysOnMic && !isSpeaking) {
      scheduleAutoResume(500);
    }
  }
}

function persistHudVoiceSettings(updates) {
  if (!sessionToken) return;
  void fetch("/api/neha/custom", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sessionToken}`,
    },
    body: JSON.stringify(updates),
  }).catch(() => {});
}

async function unlockSession() {
  const passcode = passcodeInputEl?.value?.trim();
  if (!passcode) return;
  statusEl.textContent = "AUTHENTICATING...";
  try {
    const statusRes = await fetch("/api/auth/status");
    const statusData = await statusRes.json();
    const endpoint = statusData.configured ? "/api/auth/login" : "/api/auth/setup";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok || !data.token) {
      statusEl.textContent = data.detail || "AUTH FAILED";
      return;
    }
    sessionToken = data.token;
    if (passcodeInputEl) passcodeInputEl.value = "";
    authBoxEl?.classList.add("hidden");

    try {
      const cfgRes = await fetch("/api/neha/custom", {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        alwaysOnMic = cfg.alwaysOnMic !== false;
        alwaysOnSpeaker = cfg.alwaysOnSpeaker !== false;
      }
    } catch {
      // Keep default always-on true
    }

    syncAlwaysOnHudUi();
    statusEl.textContent = "NEHA AI BRAIN CONNECTED";
    addMessage(
      "সেশন আনলক হয়েছে। নেহা এআই বাংলা অলওয়েজ-অন ভয়েস ও স্পিকার মোড এখন অ্যাক্টিভ, Boss!",
      "bot-message",
    );

    if (alwaysOnSpeaker) {
      await speakNeha("হ্যালো Boss! আমি আপনার নেহা এআই। পুরো বাংলা ভয়েস এখন অ্যাক্টিভ আছে। বলুন Boss!", "bn-IN");
    } else if (alwaysOnMic) {
      startVoice(false);
    }
  } catch {
    statusEl.textContent = "CONNECTION ERROR";
  }
}

async function triggerHudAppLaunch(appName, confirmed) {
  if (!sessionToken) {
    addMessage("Unlock your operator passcode above to launch device apps.", "bot-message");
    return;
  }
  try {
    const res = await fetch("/pc/launch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ name: appName, confirmed: Boolean(confirmed) }),
    });
    const data = await res.json();
    if (res.status === 409) {
      const label = data.label || appName;
      addActionMessage(
        `Confirmation required to launch ${label} (${data.executable || appName}).`,
        [
          {
            kind: "button",
            label: `Confirm & Launch ${label}`,
            onClick: () => void triggerHudAppLaunch(data.app || appName, true),
          },
        ],
      );
      await speakNeha(`Confirmation required to launch ${label}.`);
      return;
    }
    if (res.status === 403) {
      addMessage(`"${appName}" is outside the server allowlist.`, "bot-message");
      await speakNeha(`${appName} is not in the allowlist.`);
      return;
    }
    if (res.ok) {
      const reply = `Dispatched ${data.label || appName} (${data.executable || appName}).`;
      addMessage(reply, "bot-message");
      await speakNeha(reply);
      return;
    }
    addMessage(data.detail || "Unable to launch app.", "bot-message");
  } catch {
    addMessage("Network error dispatching app launch.", "bot-message");
  }
}

function parseHudOpenCommand(text) {
  const lower = text.toLowerCase();
  const hasOpenVerb =
    /\b(open|launch|start|run)\b/i.test(lower) ||
    /(ওপেন|খোল|খোলো|চালু|চালাও)/.test(text);
  if (!hasOpenVerb) return null;

  if (lower.includes("youtube") || text.includes("ইউটিউব")) {
    return { kind: "web", label: "Open YouTube", url: "https://www.youtube.com" };
  }
  if (lower.includes("google") || text.includes("গুগল")) {
    return { kind: "web", label: "Open Google", url: "https://www.google.com" };
  }
  if (lower.includes("whatsapp") || text.includes("হোয়াটসঅ্যাপ")) {
    return { kind: "web", label: "Open WhatsApp Web", url: "https://web.whatsapp.com" };
  }
  if (lower.includes("calculator") || lower.includes("calc") || text.includes("ক্যালকুলেটর")) {
    return { kind: "device", app: "calculator", label: "Calculator" };
  }
  if (lower.includes("vscode") || lower.includes("vs code") || lower.includes("code") || text.includes("কোড")) {
    return { kind: "device", app: "vscode", label: "Visual Studio Code" };
  }
  if (lower.includes("notepad") || text.includes("নোটপ্যাড")) {
    return { kind: "device", app: "notepad", label: "Notepad" };
  }
  if (lower.includes("terminal") || text.includes("টার্মিনাল")) {
    return { kind: "device", app: "terminal", label: "Windows Terminal" };
  }
  if (lower.includes("browser") || text.includes("ব্রাউজার")) {
    return { kind: "device", app: "browser", label: "Default Browser" };
  }
  if (lower.includes("explorer") || text.includes("ফাইল")) {
    return { kind: "device", app: "explorer", label: "File Explorer" };
  }
  if (lower.includes("camera") || text.includes("ক্যামেরা")) {
    return { kind: "device", app: "phone.camera", label: "Camera Capture" };
  }
  if (lower.includes("dialer") || lower.includes("phone") || text.includes("ডায়ালার")) {
    return { kind: "device", app: "phone.dialer", label: "Phone Dialer" };
  }
  if (lower.includes("calendar") || text.includes("ক্যালেন্ডার")) {
    return { kind: "device", app: "phone.calendar", label: "Calendar Agenda" };
  }
  return null;
}

const HUD_PURE_WAKE_RE =
  /^(?:(?:hey|hi|hello|ok|okay|yo|i\s+am|ami|আমি|এই|ওই|ও|হ্যালো|হাই)\s+)?(?:neha(?:\s+ai)?|niha(?:\s+ai)?|niya(?:\s+ai)?|নেহা(?:\s+এআই)?|নিহা(?:\s+এআই)?|নিয়া(?:\s+এআই)?)(?:\s+(?:boss|boos|বস|বলে|বল|বলো|কই|ডাকলে|শুনছো?|শুনছ|আছো?|suncho|shuncho|bolo|acho|are\s+you\s+there|listen))*[\s,।:!?~-]*$/i;

const HUD_PREFIX_WAKE_RE =
  /^(?:(?:hey|hi|hello|ok|okay|yo|i\s+am|ami|আমি|এই|ওই|ও|হ্যালো|হাই)\s+)?(?:neha(?:\s+ai)?|niha(?:\s+ai)?|niya(?:\s+ai)?|নেহা(?:\s+এআই)?|নিহা(?:\s+এআই)?|নিয়া(?:\s+এআই)?)(?:\s+(?:boss|boos|বস|বলে))?[\s,।:!?-]+(.+)$/i;

function openUrlDirectly(url) {
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function sendMessage() {
  const input = document.getElementById("message");
  const rawText = input.value.trim();
  if (!rawText) return;

  addMessage(rawText, "user-message");
  input.value = "";

  if (HUD_PURE_WAKE_RE.test(rawText)) {
    const wakeReply = "হ্যাঁ Boss, আমি আপনার নেহা! আমার বাংলা ভয়েস অ্যাক্টিভ আছে — বলুন Boss, কী করতে হবে?";
    addMessage(wakeReply, "bot-message");
    await speakNeha(wakeReply, "bn-IN");
    return;
  }

  const prefixMatch = rawText.match(HUD_PREFIX_WAKE_RE);
  const text = prefixMatch?.[1]?.trim() || rawText;

  const openTarget = parseHudOpenCommand(text);
  if (openTarget && openTarget.kind === "web") {
    openUrlDirectly(openTarget.url);
    const labelName = openTarget.label.replace(/^Open\s+/i, "");
    const reply = `Boss, সরাসরি ${labelName} ওপেন করছি।`;
    addMessage(reply, "bot-message");
    await speakNeha(reply, "bn-IN");
    return;
  }
  if (openTarget && openTarget.kind === "device" && sessionToken) {
    pauseRecognitionForSpeech();
    await triggerHudAppLaunch(openTarget.app, true);
    return;
  }

  if (!sessionToken) {
    const lower = text.toLowerCase();
    if (lower.includes("time")) {
      const reply = `Boss, the current time is ${new Date().toLocaleTimeString()}.`;
      addMessage(reply, "bot-message");
      await speakNeha(reply);
      return;
    }
    const hint = "Unlock your operator passcode above to query the NEHA AI GPT Mode Brain or launch apps.";
    addMessage(hint, "bot-message");
    await speakNeha(hint);
    return;
  }

  pauseRecognitionForSpeech();
  statusEl.textContent = "THINKING...";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ message: text, history: [], targetLanguage: "auto" }),
    });
    if (res.status === 401) {
      sessionToken = null;
      authBoxEl?.classList.remove("hidden");
      statusEl.textContent = "SESSION EXPIRED";
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      addMessage(data.detail || "Unable to reach AI Brain.", "bot-message");
      statusEl.textContent = "AI ERROR";
      if (alwaysOnMic) scheduleAutoResume(500);
      return;
    }
    const reply = data.reply || "No reply received.";
    const formatted = data.translation
      ? `${reply}\n\n[${data.translationLanguage || "Translation"}]: ${data.translation}`
      : reply;
    if (data.suggestedCommand && data.suggestedCommand.type === "launch" && data.suggestedCommand.payload?.name) {
      const appName = data.suggestedCommand.payload.name;
      addActionMessage(formatted, [
        {
          kind: "button",
          label: data.suggestedCommand.label || `Launch ${appName}`,
          onClick: () => void triggerHudAppLaunch(appName, false),
        },
      ]);
    } else {
      addMessage(formatted, "bot-message");
    }
    await speakNeha(reply, data.detectedLocale);
  } catch {
    addMessage("Network error contacting NEHA AI Brain.", "bot-message");
    statusEl.textContent = "OFFLINE";
    if (alwaysOnMic) scheduleAutoResume(800);
  }
}

function addMessage(text, className) {
  const message = document.createElement("div");
  message.className = className;
  message.textContent = text;
  chatEl.appendChild(message);
  chatEl.scrollTop = chatEl.scrollHeight;
}

function addActionMessage(text, actions = []) {
  const wrapper = document.createElement("div");
  wrapper.className = "bot-message";

  const body = document.createElement("div");
  body.textContent = text;
  wrapper.appendChild(body);

  if (actions.length > 0) {
    const bar = document.createElement("div");
    bar.style.cssText = "margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;";
    for (const action of actions) {
      if (action.kind === "link") {
        const a = document.createElement("a");
        a.href = action.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = action.label;
        a.style.cssText =
          "display:inline-block;padding:5px 10px;border-radius:6px;background:#0284c7;color:#fff;font-size:12px;text-decoration:none;";
        bar.appendChild(a);
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = action.label;
        btn.style.cssText =
          "padding:5px 10px;border-radius:6px;border:none;background:#0284c7;color:#fff;font-size:12px;cursor:pointer;";
        btn.addEventListener("click", action.onClick);
        bar.appendChild(btn);
      }
    }
    wrapper.appendChild(bar);
  }

  chatEl.appendChild(wrapper);
  chatEl.scrollTop = chatEl.scrollHeight;
}

const HUD_THEMES = [
  { name: "Holographic", className: "" },
  { name: "Iron Man", className: "theme-ironman" },
  { name: "Cyberpunk", className: "theme-cyberpunk" },
  { name: "Aurora", className: "theme-aurora" },
  { name: "Dark", className: "theme-dark" },
  { name: "Light", className: "light" },
];
let hudThemeIndex = 0;

function toggleTheme() {
  hudThemeIndex = (hudThemeIndex + 1) % HUD_THEMES.length;
  const active = HUD_THEMES[hudThemeIndex];
  document.body.classList.remove("theme-ironman", "theme-cyberpunk", "theme-aurora", "theme-dark", "light");
  if (active.className) {
    document.body.classList.add(active.className);
  }
  const btn = document.getElementById("themeBtn");
  if (btn) {
    btn.textContent = `THEME: ${active.name.toUpperCase()} ◈`;
  }
  statusEl.textContent = `THEME: ${active.name.toUpperCase()}`;
  persistHudVoiceSettings({ theme: active.name });
}

function toggleVoice() {
  if (alwaysOnMic && voiceActive) {
    stopVoice();
  } else {
    startVoice(true);
  }
}

function toggleSpeaker() {
  alwaysOnSpeaker = !alwaysOnSpeaker;
  if (!alwaysOnSpeaker) {
    stopPlaybackOnly();
    statusEl.textContent = alwaysOnMic ? "SPEAKER MUTED · MIC LISTENING" : "SPEAKER MUTED";
  } else {
    statusEl.textContent = "SPEAKER ENABLED";
  }
  syncAlwaysOnHudUi();
  persistHudVoiceSettings({ alwaysOnSpeaker });
}

function setCharacter() {
  const character = document.getElementById("character");
  character.classList.toggle("alternate");
  statusEl.textContent = character.classList.contains("alternate")
    ? "HOLOGRAM PORTRAIT ACTIVE"
    : "DEFAULT CHARACTER ACTIVE";
}

document.getElementById("message").addEventListener("keydown", (event) => {
  if (event.key === "Enter") void sendMessage();
});

languageSelectEl?.addEventListener("change", () => {
  if (alwaysOnMic && !isSpeaking) {
    pauseRecognitionForSpeech();
    scheduleAutoResume(150);
  }
});

passcodeInputEl?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") void unlockSession();
});

function updateClock() {
  document.getElementById("clock").textContent = new Date().toLocaleTimeString();
}

async function checkSystemHealth() {
  try {
    const res = await fetch("/health");
    if (!res.ok) throw new Error("offline");
    systemConnEl.textContent = "SYSTEM ONLINE";
    brainStateEl.textContent = "ONLINE";
    networkStateEl.textContent = "CONNECTED";
  } catch {
    systemConnEl.textContent = "SYSTEM OFFLINE";
    brainStateEl.textContent = "OFFLINE";
    networkStateEl.textContent = "DISCONNECTED";
  }
}

syncAlwaysOnHudUi();
setInterval(updateClock, 1000);
updateClock();
void checkSystemHealth();
