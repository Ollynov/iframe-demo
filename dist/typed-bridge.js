// Compiled JS version of src/typed-bridge.ts (manual, no dependencies)
const createRequestId = () =>
  `rpc-${Math.random().toString(36).slice(2)}-${Date.now()}`;

/**
 * Creates a sender that lives in the iframe.
 */
export function createIframeMessenger(options) {
  const { targetWindow, targetOrigin, selfWindow = window } = options;
  const pending = new Map();

  const onMessage = (event) => {
    if (event.origin !== targetOrigin) return;
    const data = event.data;
    if (!data || data.kind !== "rpc:response") return;

    const entry = pending.get(data.requestId);
    if (!entry) return;
    pending.delete(data.requestId);

    if (data.success) {
      entry.resolve(data.payload);
    } else {
      entry.reject(new Error(data.error));
    }
  };

  selfWindow.addEventListener("message", onMessage);

  const send = (message) => {
    const requestId = createRequestId();
    const { event, ...payload } = message;
    const envelope = {
      kind: "rpc:request",
      event,
      requestId,
      payload,
    };

    const promise = new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
    });

    targetWindow.postMessage(envelope, targetOrigin);
    return promise;
  };

  const dispose = () => {
    selfWindow.removeEventListener("message", onMessage);
    pending.forEach(({ reject }) =>
      reject(new Error("Messenger disposed before response"))
    );
    pending.clear();
  };

  return { send, dispose };
}

/**
 * Creates an RPC server that lives in the parent window.
 */
export function createParentRpcServer(options) {
  const { allowedOrigin, handlers, selfWindow = window } = options;

  const onMessage = async (event) => {
    if (event.origin !== allowedOrigin) return;
    const data = event.data;
    if (!data || data.kind !== "rpc:request") return;

    const handler = handlers[data.event];
    if (!handler || typeof handler !== "function") {
      event.source?.postMessage(
        {
          kind: "rpc:response",
          event: data.event,
          requestId: data.requestId,
          success: false,
          error: `Unhandled event: ${data.event}`,
        },
        event.origin
      );
      return;
    }

    try {
      const result = await handler(data.payload, {
        source: event.source,
        rawEvent: event,
      });

      event.source?.postMessage(
        {
          kind: "rpc:response",
          event: data.event,
          requestId: data.requestId,
          success: true,
          payload: result,
        },
        event.origin
      );
    } catch (error) {
      event.source?.postMessage(
        {
          kind: "rpc:response",
          event: data.event,
          requestId: data.requestId,
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Parent handler threw an error",
        },
        event.origin
      );
    }
  };

  selfWindow.addEventListener("message", onMessage);
  return () => selfWindow.removeEventListener("message", onMessage);
}

// Example helpers to mirror the TS exports (optional)
// export const attachParentHandlers = () =>
//   createParentRpcServer({
//     allowedOrigin: "https://widget.example.com",
//     handlers: {
//       getUrl: () => window.location.href,
//       requestConfirmation: async ({ message }) => window.confirm(message),
//       setParentMessage: ({ text }) => console.log("From iframe:", text),
//     },
//   });

// export const getParentWindow = () =>
//   createIframeMessenger({
//     targetWindow: window.parent,
//     targetOrigin: "https://app.example.com",
//   });

// export const getChildWindow = (iframeEl) =>
//   createIframeMessenger({
//     targetWindow: iframeEl.contentWindow,
//     targetOrigin: "https://widget.example.com",
//   });
