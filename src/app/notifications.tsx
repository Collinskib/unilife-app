import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { Card } from '@/components/ui';
import { Colors } from '@/constants/theme';

export default function Notifications() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    api.get('/notifications').then(d => setItems(d.items ?? [])).catch(() => {});
    api.post('/notifications/read').catch(() => {});
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle}>Notifications</Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={n => String(n.id)}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        renderItem={({ item: n }) => (
          <Card style={[styles.card, !n.read && styles.unread]}>
            <Text style={styles.title}>{n.title ?? 'Notification'}</Text>
            {!!n.body && <Text style={styles.body}>{n.body}</Text>}
            <Text style={styles.time}>{n.time}</Text>
          </Card>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No notifications yet.</Text>}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '700', marginTop: -4 },
  headTitle: { color: Colors.cream, fontWeight: '800', fontSize: 16 },
  card: { gap: 4 },
  unread: { borderLeftWidth: 4, borderLeftColor: Colors.gold },
  title: { fontSize: 14.5, fontWeight: '800', color: Colors.ink },
  body: { fontSize: 13, color: 'rgba(26,46,44,0.7)' },
  time: { fontSize: 11, color: 'rgba(26,46,44,0.5)' },
  empty: { color: Colors.muted, textAlign: 'center', marginTop: 60 },
});
