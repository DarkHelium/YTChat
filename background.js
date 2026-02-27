const API_URL = "http://localhost:8000/api/chat";

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type !== "ASK" || !sender.tab) return;

  const tabId = sender.tab.id;

  handleAsk(tabId, msg).catch((err) => {
    chrome.tabs.sendMessage(tabId, {
      type: "STREAM_ERROR",
      error: err.message || "Backend request failed",
    });
  });

  return true;
});

async function handleAsk(tabId, msg) {
  const body = JSON.stringify({
    video_id: msg.videoId,
    question: msg.question,
    frame_base64: msg.frame,
    current_time: msg.currentTime,
  });

  let response;
  try {
    response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  } catch (err) {
    chrome.tabs.sendMessage(tabId, {
      type: "STREAM_ERROR",
      error: "Cannot reach backend. Is the server running on localhost:8000?",
    });
    return;
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "Unknown error");
    chrome.tabs.sendMessage(tabId, {
      type: "STREAM_ERROR",
      error: `Backend error ${response.status}: ${text}`,
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;

      const payload = trimmed.slice(6);

      if (payload === "[DONE]") {
        chrome.tabs.sendMessage(tabId, { type: "STREAM_DONE" });
        return;
      }

      try {
        const parsed = JSON.parse(payload);
        if (parsed.error) {
          chrome.tabs.sendMessage(tabId, {
            type: "STREAM_ERROR",
            error: parsed.error,
          });
          return;
        }
        if (parsed.text) {
          chrome.tabs.sendMessage(tabId, {
            type: "STREAM_CHUNK",
            text: parsed.text,
          });
        }
      } catch {
        // skip malformed JSON lines
      }
    }
  }

  chrome.tabs.sendMessage(tabId, { type: "STREAM_DONE" });
}
