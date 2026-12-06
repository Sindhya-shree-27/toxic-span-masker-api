// Overrides the native fetch API directly in YouTube's main window context
const originalFetch = window.fetch;

window.fetch = async function(...args) {
  const [url, config] = args;

  // Intercept YouTube's official comment creation API payload
  if (typeof url === 'string' && url.includes('/youtubei/v1/comment/create_comment')) {
    try {
      if (config && config.body) {
        let bodyObj = JSON.parse(config.body);
        
        // Extract comment text from YouTube's API payload structure
        let originalText = bodyObj?.commentText || bodyObj?.createCommentParams;
        
        // If nested inside commentText object
        if (bodyObj.commentText) {
          originalText = bodyObj.commentText;
        }

        if (typeof originalText === 'string' && originalText.trim() !== '') {
          console.log("Network Interceptor: Caught outgoing YouTube payload:", originalText);

          // Synchronously request masking from content script via window message
          const maskedText = await new Promise((resolve) => {
            const eventHandler = (event) => {
              if (event.data && event.data.type === "MASK_RESPONSE") {
                window.removeEventListener("message", eventHandler);
                resolve(event.data.maskedText);
              }
            };
            window.addEventListener("message", eventHandler);

            window.postMessage({ type: "REQUEST_MASK", text: originalText }, "*");
          });

          console.log("Network Interceptor: Payload replaced with masked text:", maskedText);
          bodyObj.commentText = maskedText;
          config.body = JSON.stringify(bodyObj);
        }
      }
    } catch (err) {
      console.error("Error intercepting YouTube comment payload:", err);
    }
  }

  return originalFetch.apply(this, args);
};
console.log("%c=== YOUTUBE NETWORK INTERCEPTOR ACTIVE ===", "color: cyan; font-weight: bold;");