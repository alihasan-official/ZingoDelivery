declare module "web-push" {
  export type WebPushSubscription = {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  };

  export function setVapidDetails(
    subject: string,
    publicKey: string,
    privateKey: string,
  ): void;

  export function sendNotification(
    subscription: WebPushSubscription,
    payload?: string,
  ): Promise<{ statusCode: number }>;

  export function generateVAPIDKeys(): {
    publicKey: string;
    privateKey: string;
  };
}
