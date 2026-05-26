import React, { useEffect, useState } from 'react';
import {
  View, Text, Switch, StyleSheet, ScrollView, ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getServices, registerDevice } from '../api';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';

const STORAGE_KEY = 'subscribed_services';

export default function SettingsScreen() {
  const [services, setServices] = useState<string[]>([]);
  const [subscribed, setSubscribed] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [svcs, saved] = await Promise.all([
        getServices(),
        AsyncStorage.getItem(STORAGE_KEY),
      ]);
      setServices(svcs);
      setSubscribed(saved ? JSON.parse(saved) : []);
      setLoading(false);
    }
    load();
  }, []);

  async function toggle(service: string, value: boolean) {
    const next = value
      ? [...subscribed, service]
      : subscribed.filter(s => s !== service);
    setSubscribed(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));

    if (Device.isDevice) {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ??
        Constants?.easConfig?.projectId;
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      await registerDevice(token, next);
    }
  }

  if (loading) return <ActivityIndicator style={styles.center} size="large" />;

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.note}>
        オフにすると全サービスの通知を受け取ります
      </Text>
      {services.map(svc => (
        <View key={svc} style={styles.row}>
          <Text style={styles.label}>{svc}</Text>
          <Switch
            value={subscribed.includes(svc)}
            onValueChange={v => toggle(svc, v)}
            trackColor={{ true: '#FF9900' }}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  note: { padding: 16, fontSize: 13, color: '#666' },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#eee',
  },
  label: { fontSize: 15, color: '#1a1a2e' },
});
