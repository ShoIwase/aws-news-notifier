import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  RefreshControl, Linking, ActivityIndicator,
} from 'react-native';
import { Announcement, getAnnouncements } from '../api';

export default function FeedScreen() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const data = await getAnnouncements();
    setItems(data);
    setLoading(false);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <ActivityIndicator style={styles.center} size="large" />;

  return (
    <FlatList
      data={items}
      keyExtractor={item => item.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      renderItem={({ item }) => (
        <TouchableOpacity style={styles.card} onPress={() => Linking.openURL(item.link)}>
          <Text style={styles.title}>{item.title}</Text>
          {item.services.length > 0 && (
            <View style={styles.tags}>
              {item.services.map(svc => (
                <View key={svc} style={styles.tag}>
                  <Text style={styles.tagText}>{svc}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.summary} numberOfLines={2}>{item.summary}</Text>
          <Text style={styles.date}>{new Date(item.published_at).toLocaleDateString('ja-JP')}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    backgroundColor: '#fff',
    margin: 8,
    padding: 16,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  title: { fontSize: 15, fontWeight: '600', color: '#1a1a2e', marginBottom: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6, gap: 4 },
  tag: { backgroundColor: '#FF9900', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  summary: { fontSize: 13, color: '#555', marginBottom: 6 },
  date: { fontSize: 12, color: '#999' },
});
