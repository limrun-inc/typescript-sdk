# Fullstack Limrun Integration

This example shows how you can integrate Limrun instances in your application.

It has two components:

- `backend/`: The calls that need your Limrun API key. It creates the instance and mints a
  short-lived access token that can only delete that instance.
- `frontend/`: A web page that streams the instance with the `RemoteControl` React component and
  calls `@limrun/api` directly from the browser. It launches Expo Go through the instance client,
  shows Expo Go's logs if it exits, and stops the instance with the access token.

Your API key never reaches the browser. The page gets the instance's own token and the access
token, both scoped to the one instance.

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
