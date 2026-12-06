const API_URL = "http://127.0.0.1:8000/mask";

async function maskViaBackend(text) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text })
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status} from /mask${errBody ? `: ${errBody}` : ""}`);
  }

  const data = await response.json();
  const maskedText =
    typeof data.masked_text === "string"
      ? data.masked_text
      : typeof data.maskedText === "string"
      ? data.maskedText
      : typeof data.text === "string"
      ? data.text
      : text;

  return {
    ok: true,
    masked_text: maskedText,
    raw: data
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== "MASK_TEXT") {
    return false;
  }

  const inputText = typeof message.text === "string" ? message.text : "";

  maskViaBackend(inputText)
    .then((result) => {
      sendResponse(result);
    })
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : String(err)
      });
    });

  return true;
});