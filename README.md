Typed iframe RPC
================

This project shows how to build a typed, awaitable bridge between an iframe and its parent window using only `postMessage`. A shared protocol map drives TypeScript so that only allowed events and payloads compile.

How it works
------------
- A shared protocol map lists each event, its request payload, and response type (see `src/typed-bridge.ts`).
- The iframe uses `createIframeMessenger` to `send` typed requests to the parent and await results.
- The parent uses `createParentRpcServer` to register handlers for those events and reply.
- Both directions can be supported by defining separate maps for parent and iframe events.

Protocol definition
-------------------
```ts
// shared/types.ts (or reuse the export from src/typed-bridge.ts)
export type ParentApi = {
  getUrl: { request: {}; response: string };
  requestConfirmation: { request: { message: string }; response: boolean };
};

export type IframeApi = {
  resizeFrame: { request: { height: number }; response: void };
};
```

Parent side (server)
--------------------
```ts
import { createParentRpcServer, ParentApi } from "./src/typed-bridge";

const detach = createParentRpcServer<ParentApi>({
  allowedOrigin: "https://widget.example.com", // expected iframe origin
  handlers: {
    getUrl: () => window.location.href,
    requestConfirmation: async ({ message }) => window.confirm(message),
  },
});

// Later, call detach() to remove the listener.
```

Iframe side (client)
--------------------
```ts
import { createIframeMessenger, ParentApi } from "./src/typed-bridge";

const parent = createIframeMessenger<ParentApi>({
  targetWindow: window.parent,
  targetOrigin: "https://app.example.com", // expected parent origin
});

const parentUrl = await parent.send({ event: "getUrl" });
const isConfirmed = await parent.send({
  event: "requestConfirmation",
  message: "Allow access?",
});
```

Optional: parent calling iframe
-------------------------------
```ts
import { createIframeMessenger, IframeApi } from "./src/typed-bridge";

const child = createIframeMessenger<IframeApi>({
  targetWindow: iframeElement.contentWindow as Window,
  targetOrigin: "https://widget.example.com",
});

await child.send({ event: "setMessage", text: "Hello from parent" });
```

Type safety examples
--------------------
- `await parent.send({ event: "requestDownload" });` // TS error: event not in protocol.
- `await parent.send({ event: "requestConfirmation", msg: "..." });` // TS error: `msg` is not the required `message` field.
- Response types are inferred: `parentUrl` is `string`, `isConfirmed` is `boolean`.

Security notes
--------------
- Always set `allowedOrigin`/`targetOrigin` to the exact origin you expect; ignore other origins in the listeners.
- Only expose handler functions for events you want to allow; unknown events auto-fail with an error response.
