This project shows how to build a typed, awaitable bridge between an iframe and its parent window using only `postMessage`. A shared protocol map drives TypeScript so that only allowed events and payloads compile.

## Get started

- `npm install`
- From root of project run `python3 -m http.server 3000` and `python3 -m http.server 3001`
- Open `http://localhost:3000/parent.html`

## To Check out

- parent.html includes an iframe with id "child" which points to iframe.html
- We have `createParentRpcServer` which handles the iframe to parent logic
- We have `createIframeMessenger` which handles the parent to iframe logic
- `typed-bridge.ts` is compiled to `typed-bridge.js` so the code can run natively in our browser

## Security notes

- Always set `allowedOrigin`/`targetOrigin` to the exact origin you expect; ignore other origins in the listeners.
- Only expose handler functions for events you want to allow; unknown events auto-fail with an error response.

<img width="545" height="384" alt="Screenshot 2025-11-29 at 12 40 03 AM" src="https://github.com/user-attachments/assets/b27e17e2-6de9-47a3-987c-5ea531073f80" />
