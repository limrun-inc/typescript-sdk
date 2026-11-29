# Fullstack Limrun Integration

This example shows how you can integrate Limrun instances in your application.

It has two components:

- `backend/`: The calls you need to make in your server with your Limrun API key: creating and
  stopping instances.
- `frontend/`: How to mount the Limrun `RemoteControl` React component to stream the instance, and
  how to send the device messages from the page with `@limrun/api`'s instance clients. With Expo
  Go selected, the page launches it and shows its logs if it exits.

Your API key never reaches the browser. The page only gets the instance's own token.

## Quick Start

Clone this repo:

```bash
git clone https://github.com/limrun-inc/typescript-sdk.git
cd typescript-sdk
```

1. Get an API Key from `Limrun Console` > `Settings` page [here](https://console.limrun.com/settings).
1. Make it available as environment variable.
   ```bash
   export LIM_API_KEY="you api key"
   ```
1. Build the SDK from this checkout. The frontend uses it from `dist/`.
   ```bash
   yarn install --ignore-scripts && yarn build
   ```
1. Start the backend.
   ```bash
   yarn --cwd examples/fullstack/backend install
   yarn --cwd examples/fullstack/backend run start
   ```
1. In another terminal session, start the frontend.
   ```bash
   yarn --cwd examples/fullstack/frontend install
   yarn --cwd examples/fullstack/frontend run dev
   ```
1. Go to `localhost:5173` and create your first instance through your backend!
