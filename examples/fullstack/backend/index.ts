import express, { Request, Response } from 'express';
import cors from 'cors';
import { Limrun } from '@limrun/api';
import { AndroidInstanceCreateParams, IosInstanceCreateParams } from '@limrun/api/resources';

const apiKey = process.env['LIM_API_KEY'];

if (!apiKey) {
  console.error('Error: Missing required environment variables (LIM_API_KEY).');
  process.exit(1);
}

// The API key stays on this server. The browser gets the instance's own token and a short-lived
// access token that can only delete that instance, and makes every other call itself.
const limrun = new Limrun({ apiKey });

const app = express();
const port = 3000;
app.use(express.json());
app.use(cors());

app.post(
  '/create-instance',
  async (
    req: Request<
      {},
      {},
      {
        webSessionId: string;
        platform: 'android' | 'ios';
        iosModel?: IosInstanceCreateParams.Spec['model'];
        withExpoGo54?: boolean;
      }
    >,
    res: Response,
  ) => {
    try {
      const { webSessionId, platform = 'android', iosModel = 'iphone', withExpoGo54 = true } = req.body;
      const forwardedIp =
        req.headers['x-forwarded-for'] instanceof Array ?
          req.headers['x-forwarded-for'].join(',')
        : req.headers['x-forwarded-for'];
      const clientIp = forwardedIp ? forwardedIp.split(',')[0] : req.socket.remoteAddress;
      // Scheduling close to the user keeps the stream fast.
      const clues =
        clientIp && clientIp !== '::1' && clientIp !== '127.0.0.1' ?
          [{ kind: 'ClientIP' as const, clientIp }]
        : undefined;

      let instance: { id: string; apiUrl?: string; webrtcUrl?: string; token?: string };
      if (platform === 'ios') {
        const spec: IosInstanceCreateParams.Spec = { model: iosModel };
        if (withExpoGo54) {
          spec.initialAssets = [
            { kind: 'App', source: 'AssetName', assetName: 'appstore/Expo-Go-54.0.6.tar.gz' },
          ];
        }
        if (clues) spec.clues = clues;
        const result = await limrun.iosInstances.create({
          reuseIfExists: true,
          spec,
          metadata: { labels: { webSessionId } },
        });
        instance = {
          id: result.metadata.id,
          apiUrl: result.status.apiUrl,
          webrtcUrl: result.status.endpointWebSocketUrl,
          token: result.status.token,
        };
      } else {
        const spec: AndroidInstanceCreateParams.Spec = {};
        if (withExpoGo54) {
          spec.initialAssets = [
            { kind: 'App', source: 'AssetName', assetName: 'appstore/Expo-Go-54.0.6.apk' },
          ];
        }
        if (clues) spec.clues = clues;
        const result = await limrun.androidInstances.create({
          spec,
          metadata: { labels: { webSessionId } },
        });
        instance = {
          id: result.metadata.id,
          apiUrl: result.status.apiUrl,
          webrtcUrl: result.status.endpointWebSocketUrl,
          token: result.status.token,
        };
      }

      // Lets the page stop this instance with @limrun/api, and nothing else.
      const accessToken = await limrun.accessTokens.create({
        permissions: [`${platform}:${instance.id}:delete`],
        ttlSeconds: 4 * 60 * 60,
      });

      return res.status(200).json({ ...instance, accessToken: accessToken.token });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'An unknown error occurred';
      return res.status(500).json({
        status: 'error',
        message: 'Internal server error: ' + message,
      });
    }
  },
);

app.listen(port, () => {
  console.log(`Express server listening at http://localhost:${port}`);
});
