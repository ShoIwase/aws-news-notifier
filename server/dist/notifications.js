"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendPushNotifications = sendPushNotifications;
const expo_server_sdk_1 = require("expo-server-sdk");
const db_1 = require("./db");
const expo = new expo_server_sdk_1.Expo();
async function sendPushNotifications(items) {
    const { rows: devices } = await db_1.pool.query('SELECT token, subscribed_services FROM device_tokens');
    const messages = [];
    for (const device of devices) {
        if (!expo_server_sdk_1.Expo.isExpoPushToken(device.token))
            continue;
        const subscribed = device.subscribed_services;
        const matchingItems = subscribed.length === 0
            ? items
            : items.filter(item => item.services.length === 0 ||
                item.services.some(svc => subscribed.includes(svc)));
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
