/**
 * Minimal typed RPC layer for iframe <-> parent communication using postMessage.
 * - No dependencies, just browser APIs.
 * - Awaitable responses with per-request correlation IDs.
 * - Compile-time safety via a shared protocol map.
 */

export type RpcMap = Record<
  string,
  {
    request: Record<string, unknown>;
    response: unknown;
  }
>;

type RequestEnvelope<E extends string, Payload> = {
  kind: "rpc:request";
  event: E;
  requestId: string;
  payload: Payload;
};

type ResponseEnvelope<E extends string, Payload> =
  | {
      kind: "rpc:response";
      event: E;
      requestId: string;
      success: true;
      payload: Payload;
    }
  | {
      kind: "rpc:response";
      event: E;
      requestId: string;
      success: false;
      error: string;
    };

const createRequestId = () =>
  `rpc-${Math.random().toString(36).slice(2)}-${Date.now()}`;

type MaybePromise<T> = T | Promise<T>;

/**
 * Creates a sender that lives in the iframe.
 * The returned `send` function is fully typed against the provided protocol.
 */
export function createIframeMessenger<Spec extends RpcMap>(options: {
  targetWindow: Window;
  targetOrigin: string;
  selfWindow?: Window;
}) {
  const { targetWindow, targetOrigin, selfWindow = window } = options;
  const pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (err: unknown) => void }
  >();

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== targetOrigin) return;
    const data = event.data as ResponseEnvelope<string, unknown> | undefined;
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

  const send = <E extends keyof Spec & string>(
    message: { event: E } & Spec[E]["request"]
  ): Promise<Spec[E]["response"]> => {
    const requestId = createRequestId();
    const { event, ...payload } = message;
    const envelope: RequestEnvelope<E, Spec[E]["request"]> = {
      kind: "rpc:request",
      event,
      requestId,
      payload: payload as Spec[E]["request"],
    };

    const promise = new Promise<Spec[E]["response"]>((resolve, reject) => {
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
 * Handlers are typed; only declared events can be registered.
 */
export function createParentRpcServer<Spec extends RpcMap>(options: {
  allowedOrigin: string;
  handlers: {
    [E in keyof Spec]: (
      payload: Spec[E]["request"],
      meta: { source: Window; rawEvent: MessageEvent }
    ) => MaybePromise<Spec[E]["response"]>;
  };
  selfWindow?: Window;
}) {
  const { allowedOrigin, handlers, selfWindow = window } = options;

  const onMessage = async (event: MessageEvent) => {
    if (event.origin !== allowedOrigin) return;
    const data = event.data as RequestEnvelope<string, unknown> | undefined;
    if (!data || data.kind !== "rpc:request") return;

    const handler = handlers[data.event as keyof Spec];
    if (!handler || typeof handler !== "function") {
      // Unknown event: reply with an error to fail fast.
      (event.source as Window | null)?.postMessage(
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
      const result = await handler(
        data.payload as Spec[keyof Spec]["request"],
        {
          source: event.source as Window,
          rawEvent: event,
        }
      );

      (event.source as Window | null)?.postMessage(
        {
          kind: "rpc:response",
          event: data.event,
          requestId: data.requestId,
          success: true,
          payload: result,
        } satisfies ResponseEnvelope<string, unknown>,
        event.origin
      );
    } catch (error) {
      (event.source as Window | null)?.postMessage(
        {
          kind: "rpc:response",
          event: data.event,
          requestId: data.requestId,
          success: false,
          error:
            error instanceof Error
              ? error.message
              : "Parent handler threw an error",
        } satisfies ResponseEnvelope<string, unknown>,
        event.origin
      );
    }
  };

  selfWindow.addEventListener("message", onMessage);
  return () => selfWindow.removeEventListener("message", onMessage);
}

/**
 * Example protocol definition shared between parent and iframe.
 * Missing events or wrong payload keys will be compile-time errors.
 */
export type ParentApi = {
  getUrl: { request: {}; response: string };
  requestConfirmation: { request: { message: string }; response: boolean };
  setParentMessage: { request: { text: string }; response: void };
};

export type IframeApi = {
  setMessage: { request: { text: string }; response: void };
};

export type AppProtocol = {
  parent: ParentApi;
  iframe: IframeApi;
};

/**
 * Example: parent registers handlers for iframe -> parent calls.
 */
// export const attachParentHandlers = () =>
//   createParentRpcServer<ParentApi>({
//     allowedOrigin: "https://widget.example.com", // expected iframe origin
//     handlers: {
//       getUrl: () => window.location.href,
//       requestConfirmation: async ({ message }) => {
//         return window.confirm(message);
//       },
//     },
//   });

// /**
//  * Example: iframe calls parent APIs with full typing and awaitable responses.
//  */
// export const getParentWindow = () =>
//   createIframeMessenger<ParentApi>({
//     targetWindow: window.parent,
//     targetOrigin: "https://app.example.com", // expected parent origin
//   });

// /**
//  * Example: parent calling back into iframe (if desired).
//  */
// export const getChildWindow = (iframeEl: HTMLIFrameElement) =>
//   createIframeMessenger<IframeApi>({
//     targetWindow: iframeEl.contentWindow as Window,
//     targetOrigin: "https://widget.example.com",
//   });
