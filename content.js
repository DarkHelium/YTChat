(function () {
  "use strict";

  const CHAT_ID = "ytchat-container";
  let currentAssistantBubble = null;

  function getVideoId() {
    return new URLSearchParams(window.location.search).get("v");
  }

  function injectChat() {
    if (document.getElementById(CHAT_ID)) return;

    const html = `
      <div id="${CHAT_ID}">
        <div id="ytchat-header">
          <span id="ytchat-header-title">YTChat</span>
          <span id="ytchat-header-toggle">\u25BC</span>
        </div>
        <div id="ytchat-body">
          <div id="ytchat-messages"></div>
          <div id="ytchat-input-bar">
            <input id="ytchat-input" type="text" placeholder="Pause the video to ask a question" disabled />
            <button id="ytchat-send" disabled>send</button>
          </div>
        </div>
      </div>`;

    document.body.insertAdjacentHTML("beforeend", html);

    document.getElementById("ytchat-header").addEventListener("click", toggleCollapse);
    document.getElementById("ytchat-send").addEventListener("click", onSend);
    document.getElementById("ytchat-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        onSend();
      }
    });

    addMessage("system", "Pause the video and ask a question about what you see.");
    hookVideo();
  }

  function toggleCollapse() {
    const container = document.getElementById(CHAT_ID);
    if (container) container.classList.toggle("collapsed");
  }

  // --- Messages ---

  function addMessage(role, text) {
    const messages = document.getElementById("ytchat-messages");
    if (!messages) return null;

    const bubble = document.createElement("div");
    bubble.className = `ytchat-msg ${role}`;
    bubble.textContent = text;
    messages.appendChild(bubble);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function addThinkingBubble() {
    const messages = document.getElementById("ytchat-messages");
    if (!messages) return null;

    const bubble = document.createElement("div");
    bubble.className = "ytchat-msg assistant";
    bubble.innerHTML = '<div class="ytchat-thinking"><span></span><span></span><span></span></div>';
    messages.appendChild(bubble);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  function scrollToBottom() {
    const messages = document.getElementById("ytchat-messages");
    if (messages) messages.scrollTop = messages.scrollHeight;
  }

  // --- Pause Gate ---

  let videoBound = false;

  function hookVideo() {
    const video = document.querySelector("video");
    if (!video) {
      setTimeout(hookVideo, 500);
      return;
    }

    if (videoBound) return;
    videoBound = true;

    video.addEventListener("pause", () => setPauseState(true));
    video.addEventListener("play", () => setPauseState(false));
    setPauseState(video.paused);
  }

  function setPauseState(paused) {
    const input = document.getElementById("ytchat-input");
    const send = document.getElementById("ytchat-send");
    if (!input || !send) return;

    input.disabled = !paused;
    send.disabled = !paused;
    input.placeholder = paused
      ? "Ask about this moment..."
      : "Pause the video to ask a question";

    if (paused) input.focus();
  }

  // --- Frame Capture ---

  function captureFrame() {
    const video = document.querySelector("video");
    if (!video) return null;

    const canvas = document.createElement("canvas");
    const maxWidth = 1024;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
    return dataUrl.split(",")[1];
  }

  // --- Send ---

  function onSend() {
    const input = document.getElementById("ytchat-input");
    const question = input.value.trim();
    if (!question) return;

    const video = document.querySelector("video");
    if (!video || !video.paused) return;

    addMessage("user", question);
    input.value = "";

    currentAssistantBubble = addThinkingBubble();

    const frame = captureFrame();
    const videoId = getVideoId();
    const currentTime = video.currentTime;

    chrome.runtime.sendMessage({
      type: "ASK",
      videoId,
      question,
      frame,
      currentTime,
    });

    input.disabled = true;
    document.getElementById("ytchat-send").disabled = true;
  }

  // --- Stream handling ---

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "STREAM_CHUNK") {
      if (currentAssistantBubble) {
        const thinking = currentAssistantBubble.querySelector(".ytchat-thinking");
        if (thinking) {
          currentAssistantBubble.textContent = "";
        }
        currentAssistantBubble.textContent += msg.text;
        scrollToBottom();
      }
    } else if (msg.type === "STREAM_DONE") {
      currentAssistantBubble = null;
      const video = document.querySelector("video");
      if (video && video.paused) {
        setPauseState(true);
      }
    } else if (msg.type === "STREAM_ERROR") {
      if (currentAssistantBubble) {
        currentAssistantBubble.remove();
        currentAssistantBubble = null;
      }
      addMessage("error", msg.error || "Something went wrong. Is the backend running?");
      const video = document.querySelector("video");
      if (video && video.paused) {
        setPauseState(true);
      }
    }
  });

  // --- YouTube SPA navigation ---

  function onNavigate() {
    if (!window.location.pathname.startsWith("/watch")) {
      const existing = document.getElementById(CHAT_ID);
      if (existing) existing.remove();
      videoBound = false;
      currentAssistantBubble = null;
      return;
    }

    videoBound = false;
    currentAssistantBubble = null;

    const existing = document.getElementById(CHAT_ID);
    if (existing) {
      const messages = document.getElementById("ytchat-messages");
      if (messages) messages.innerHTML = "";
      addMessage("system", "Pause the video and ask a question about what you see.");
      hookVideo();
    } else {
      injectChat();
    }
  }

  document.addEventListener("yt-navigate-finish", onNavigate);

  // Initial injection
  if (window.location.pathname.startsWith("/watch")) {
    injectChat();
  }
})();
