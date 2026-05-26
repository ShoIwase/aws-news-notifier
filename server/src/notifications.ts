import { Expo, ExpoPushMessage } from 'expo-server-sdk';
import { pool } from './db';

const expo = new Expo();

export async function sendPushNotifications(
  items: { title: string; services: string[]; link: string }[]
) {
  const { rows: devices } = await pool.query('SELECT token, subscribed_services FROM device_tokens');

  const messages: ExpoPushMessage[] = [];

  for (const device of devices) {
    if (!Expo.isExpoPushToken(device.token)) continue;

    const subscribed: string[] = device.subscribed_services;
    const matchingItems = subscribed.length === 0
      ? items
      : items.filter(item =>
          item.services.length === 0 ||
          item.services.some(svc => subscribed.includes(svc))
        );

    for (const item of matchingItems) {
      messages.push({
        to: device.token,
        title: 'AWS 新機能',
        body: item.title,
        data: { link: item.link },
      });
    }
  }

  const chunks = expo.chunkPushNotifications(messages);
  for (const chunk of chunks) {
    await expo.sendPushNotificationsAsync(chunk);
  }
}
