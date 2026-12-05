import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Avatar, Button, Card } from '@/components/ui';
import SocialSection from '@/components/SocialSection';
import { Colors } from '@/constants/theme';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user: me } = useAuth();
  const router = useRouter();
  const [p, setP] = useState<any>(null);

  useEffect(() => { api.get(`/people/${id}`).then(setP).catch(() => {}); }, [id]);
  const follow = async () => {
    const r = await api.post(`/people/${p.id}/follow`);
    setP((x: any) => ({ ...x, following: r.following }));
  };
  const dm = async () => {
    const r = await api.post(`/people/${p.id}/dm`);
    router.push(`/chat/${r.id}`);
  };

  if (!p) return <SafeAreaView style={styles.safe} edges={['top', 'bottom']} />;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle} numberOfLines={1}>Profile</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22, padding: 0, overflow: 'hidden' }}>
          {p.cover_photo
            ? <Image source={{ uri: p.cover_photo }} style={{ width: '100%', height: 120 }} resizeMode="cover" />
            : <View style={{ width: '100%', height: 90, backgroundColor: Colors.tealLight }} />}
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 14 }}>
          <Avatar uri={p.avatar} name={p.name} size={80} />
          <Text style={styles.name}>{p.name}{p.is_verified ? ' ✓' : ''}</Text>
          {!!p.username && <Text style={styles.meta}>@{p.username}</Text>}
          <Text style={styles.meta}>{[p.course, p.year_of_study && `Year ${p.year_of_study}`, p.university].filter(Boolean).join(' · ')}</Text>
          {!!p.bio && <Text style={styles.bio}>{p.bio}</Text>}
          {!!p.fun_fact && <Text style={styles.funFact}>✨ Fun fact: {p.fun_fact}</Text>}
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 4 }}>
            <Text style={styles.stat}><Text style={styles.statN}>{p.followers_count ?? 0}</Text> followers</Text>
            <Text style={styles.stat}><Text style={styles.statN}>{p.following_count ?? 0}</Text> following</Text>
            {p.mutual > 0 && <Text style={styles.stat}><Text style={styles.statN}>{p.mutual}</Text> mutual</Text>}
          </View>
          </View>
        </Card>
        {!p.is_me && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={p.following ? 'Following ✓' : 'Follow'} onPress={follow} kind={p.following ? 'cream' : 'gold'} />
            <Button title="Message" kind="cream" onPress={dm} />
          </View>
        )}
        {p.events?.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={styles.section}>Their events</Text>
            {p.events.map((e: any) => (
              <Pressable key={e.id} onPress={() => router.push(`/event/${e.id}`)}>
                <Card style={{ gap: 3 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{e.title}</Text>
                  <Text style={styles.meta}>{e.starts_label}</Text>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
        {p.listings?.length > 0 && (
          <View style={{ gap: 8 }}>
            <Text style={styles.section}>Their listings</Text>
            {p.listings.map((l: any) => (
              <Pressable key={l.id} onPress={() => router.push(`/listing/${l.id}`)}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}><Text style={styles.cardTitle} numberOfLines={1}>{l.title}</Text></View>
                  <Text style={styles.price}>KSh {Number(l.price).toLocaleString()}</Text>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
        <SocialSection person={p} me={me} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '700', marginTop: -4 },
  headTitle: { color: Colors.cream, fontWeight: '800', fontSize: 16 },
  name: { fontSize: 20, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12.5, color: 'rgba(26,46,44,0.6)', fontWeight: '600', textAlign: 'center' },
  bio: { fontSize: 13, color: 'rgba(26,46,44,0.75)', textAlign: 'center' },
  funFact: { fontSize: 12.5, fontStyle: 'italic', color: 'rgba(26,46,44,0.6)', textAlign: 'center' },
  stat: { fontSize: 13, color: 'rgba(26,46,44,0.65)' },
  statN: { fontWeight: '800', color: Colors.ink },
  section: { color: Colors.gold, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.ink },
  price: { color: Colors.teal, fontWeight: '800', fontSize: 13 },
});
