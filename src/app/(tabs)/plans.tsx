import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Card, Empty, Header } from '@/components/ui';
import { Colors } from '@/constants/theme';

function EventRow({ e, onPress }: { e: any; onPress: () => void }) {
  return (
    <Pressable onPress={onPress}>
      <Card style={styles.rowCard}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>{e.title}</Text>
          <Text style={styles.meta}>{e.starts_label}{e.venue ? ` · ${e.venue}` : ''}</Text>
        </View>
        <Text style={{ fontSize: 18 }}>›</Text>
      </Card>
    </Pressable>
  );
}

export default function Plans() {
  const { user } = useAuth();
  const router = useRouter();
  const [d, setD] = useState<any>({ going: [], saved_events: [], my_events: [], study_groups: [], saved_listings: [] });
  const [refreshing, setRefreshing] = useState(false);
  const scrollY = useSharedValue(0);
  const load = async () => { try { setD(await api.get('/plans')); } catch {} };
  useEffect(() => { load(); }, []);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const Section = ({ title, children, show }: any) => show ? <View style={{ gap: 8 }}><Text style={styles.section}>{title}</Text>{children}</View> : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} colors={[Colors.gold]} progressBackgroundColor={Colors.tealDeep} />} onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)} scrollEventThrottle={16} contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Text style={styles.title}>My Plans</Text>

        <Section title="Going to" show={d.going.length}>
          {d.going.map((e: any) => <EventRow key={e.id} e={e} onPress={() => router.push(`/event/${e.id}`)} />)}
        </Section>
        <Section title="Saved events" show={d.saved_events.length}>
          {d.saved_events.map((e: any) => <EventRow key={e.id} e={e} onPress={() => router.push(`/event/${e.id}`)} />)}
        </Section>
        <Section title="My events" show={d.my_events.length}>
          {d.my_events.map((e: any) => <EventRow key={e.id} e={e} onPress={() => router.push(`/event/${e.id}`)} />)}
        </Section>
        <Section title="My study groups" show={d.study_groups.length}>
          {d.study_groups.map((g: any) => (
            <Card key={g.id} style={styles.rowCard}>
              <Text style={{ fontSize: 18 }}>📚</Text>
              <Text style={styles.cardTitle} numberOfLines={1}>{g.name}</Text>
              <Text style={styles.meta}>{g.members_count} members</Text>
            </Card>
          ))}
        </Section>
        <Section title="Saved listings" show={d.saved_listings.length}>
          {d.saved_listings.map((l: any) => (
            <Pressable key={l.id} onPress={() => router.push(`/listing/${l.id}`)}>
              <Card style={styles.rowCard}>
                <View style={{ flex: 1 }}><Text style={styles.cardTitle} numberOfLines={1}>{l.title}</Text><Text style={styles.meta}>{l.seller?.name}</Text></View>
                <View style={styles.pricePill}><Text style={styles.priceText}>KSh {Number(l.price).toLocaleString()}</Text></View>
              </Card>
            </Pressable>
          ))}
        </Section>
        {!d.going.length && !d.saved_events.length && !d.my_events.length && !d.study_groups.length && !d.saved_listings.length &&
          <Empty text="Nothing planned yet — join an event or save a listing." />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  title: { color: Colors.cream, fontSize: 24, fontWeight: '800' },
  section: { color: Colors.gold, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  pricePill: { backgroundColor: Colors.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  priceText: { color: Colors.tealDeep, fontWeight: '800', fontSize: 12.5 },
});
