(function () {
  "use strict";

  const CHAT_ID = "ytchat-container";
  const TS_REGEX = /(\d{1,2}:\d{2}(?::\d{2})?)/g;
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
            <div id="ytchat-input" contenteditable="false" role="textbox" data-placeholder="Pause the video to ask a question"></div>
            <button id="ytchat-send" disabled>send</button>
          </div>
        </div>
      </div>`;

    document.body.insertAdjacentHTML("beforeend", html);

    document.getElementById("ytchat-header").addEventListener("click", toggleCollapse);
    document.getElementById("ytchat-send").addEventListener("click", () => onSend());
    const inputEl = document.getElementById("ytchat-input");
    const stopYT = (e) => e.stopPropagation();
    inputEl.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        onSend();
      }
    });
    inputEl.addEventListener("keyup", stopYT);
    inputEl.addEventListener("keypress", stopYT);
    inputEl.addEventListener("input", onInputChange);

    addMessage("system", "Pause the video and ask a question about what you see.");
    initTimestampClicks();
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
    if ((role === "user" || role === "assistant") && TS_REGEX.test(text)) {
      TS_REGEX.lastIndex = 0;
      const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      bubble.innerHTML = escaped.replace(
        TS_REGEX,
        '<span class="ytchat-timestamp clickable" data-ts="$1">$1</span>'
      );
    } else {
      bubble.textContent = text;
    }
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

  // --- Timestamp highlighting ---

  function onInputChange() {
    const input = document.getElementById("ytchat-input");
    if (!input) return;

    const plainText = input.textContent || "";
    if (!TS_REGEX.test(plainText)) return;
    TS_REGEX.lastIndex = 0;

    const alreadyHighlighted = input.querySelector(".ytchat-timestamp");
    const currentHighlighted = alreadyHighlighted
      ? Array.from(input.querySelectorAll(".ytchat-timestamp")).map((s) => s.textContent)
      : [];

    const matches = [...plainText.matchAll(TS_REGEX)].map((m) => m[1]);
    const newMatches = matches.filter((m) => !currentHighlighted.includes(m));
    if (newMatches.length === 0 && matches.length === currentHighlighted.length) return;

    const offset = saveCaretOffset(input);

    const escaped = plainText.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const highlighted = escaped.replace(
      TS_REGEX,
      '<span class="ytchat-timestamp">$1</span>'
    );
    input.innerHTML = highlighted;

    restoreCaretOffset(input, offset);
  }

  function saveCaretOffset(el) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return 0;
    const range = sel.getRangeAt(0);
    const preRange = range.cloneRange();
    preRange.selectNodeContents(el);
    preRange.setEnd(range.endContainer, range.endOffset);
    return preRange.toString().length;
  }

  function restoreCaretOffset(el, offset) {
    const sel = window.getSelection();
    const range = document.createRange();

    let current = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    let node;

    while ((node = walker.nextNode())) {
      const len = node.textContent.length;
      if (current + len >= offset) {
        range.setStart(node, offset - current);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      current += len;
    }

    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // --- Timestamp click-to-seek ---

  function parseTimestampToSeconds(ts) {
    const parts = ts.split(":").map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return parts[0] * 60 + parts[1];
  }

  function initTimestampClicks() {
    const messages = document.getElementById("ytchat-messages");
    if (!messages) return;
    messages.addEventListener("click", (e) => {
      const span = e.target.closest(".ytchat-timestamp.clickable");
      if (!span) return;
      const ts = span.dataset.ts;
      if (!ts) return;
      const seconds = parseTimestampToSeconds(ts);
      const video = document.querySelector("video");
      if (!video) return;
      video.currentTime = seconds;
      video.play();
    });
  }

  // --- Timestamp extraction ---

  function extractTimestamp(text) {
    const matches = [...text.matchAll(/(\d{1,2}):(\d{2})(?::(\d{2}))?/g)];
    if (matches.length === 0) return null;

    const last = matches[matches.length - 1];
    const parts = [last[1], last[2], last[3]].filter(Boolean).map(Number);

    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return parts[0] * 60 + parts[1];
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

    input.setAttribute("contenteditable", paused ? "true" : "false");
    input.classList.toggle("disabled", !paused);
    send.disabled = !paused;
    input.dataset.placeholder = paused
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

  async function onSend() {
    const input = document.getElementById("ytchat-input");
    const question = (input.textContent || "").trim();
    if (!question) return;

    const video = document.querySelector("video");
    if (!video || !video.paused) return;

    addMessage("user", question);
    input.innerHTML = "";

    currentAssistantBubble = addThinkingBubble();

    const mentionedTime = extractTimestamp(question);
    let frame, currentTime;

    if (mentionedTime !== null) {
      const originalTime = video.currentTime;
      video.currentTime = mentionedTime;
      await new Promise((r) => video.addEventListener("seeked", r, { once: true }));
      frame = captureFrame();
      currentTime = mentionedTime;
      video.currentTime = originalTime;
    } else {
      frame = captureFrame();
      currentTime = video.currentTime;
    }

    const videoId = getVideoId();

    chrome.runtime.sendMessage({
      type: "ASK",
      videoId,
      question,
      frame,
      currentTime,
    });

    input.setAttribute("contenteditable", "false");
    input.classList.add("disabled");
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
      if (currentAssistantBubble) {
        const text = currentAssistantBubble.textContent || "";
        if (TS_REGEX.test(text)) {
          TS_REGEX.lastIndex = 0;
          const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          currentAssistantBubble.innerHTML = escaped.replace(
            TS_REGEX,
            '<span class="ytchat-timestamp clickable" data-ts="$1">$1</span>'
          );
        }
      }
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
