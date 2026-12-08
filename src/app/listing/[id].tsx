import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useCachedResource } from '@/lib/cache';
import { Avatar, Button, Card, useToast } from '@/components/ui';
import { MediaGallery } from '@/components/MediaSlideshow';
import { Colors, Radius } from '@/constants/theme';

export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const res = useCachedResource<any>(`/listings/${id}`);
  const l = res.data;
  const setL = res.setData;
  const { show: toast, node: toastNode } = useToast();

  const save = async () => {
    const r = await api.post(`/listings/${id}/save`);
    setL((p: any) => (p ? { ...p, saved: r.saved } : p));
    toast(r.saved ? 'Saved — find it in Plans' : 'Removed from saved');
  };
  const dm = async () => {
    const r = await api.post(`/people/${l.seller.id}/dm`);
    // Open the thread with an inquiry about this listing already sent.
    await api.post(`/chat/${r.id}`, { body: `Hi! Is "${l.title}" still available?` }).catch(() => {});
    router.push(`/chat/${r.id}`);
  };
  const destroy = () => {
    Alert.alert('Delete listing?', 'This permanently deletes the listing and its media.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await api.del(`/listings/${id}`);
            router.replace('/(tabs)/home');
          } catch {
            Alert.alert('Could not delete', 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  if (!l) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
          <Text style={styles.headTitle}>Listing</Text>
        </View>
        <Text style={styles.loading}>{res.gone ? 'This listing is no longer available.' : 'Loading…'}</Text>
        {res.gone && <Button title="Go back" kind="cream" onPress={() => router.back()} />}
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle} numberOfLines={1}>Listing</Text>
        <Pressable onPress={save} hitSlop={8} accessibilityLabel={l.saved ? 'Remove from saved' : 'Save for later'}><Text style={{ fontSize: 20 }}>{l.saved ? '❤️' : '🤍'}</Text></Pressable>
      </View>
      {res.deletedRemote && (
        <View style={{ backgroundColor: '#b45309', paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' }}>This listing may have been removed — showing a saved copy.</Text>
        </View>
      )}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {(l.cover_video || l.photo || (l.images ?? []).length)
            ? <MediaGallery images={l.images ?? [l.photo]} video={l.cover_video} height={250} />
            : <View style={{ height: 180, backgroundColor: Colors.tealLight, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 44 }}>🛍</Text></View>}
          <View style={{ padding: 16, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.price}>KSh {Number(l.price).toLocaleString()}{l.price_suffix ?? ''}</Text>
              {!!l.negotiable && <View style={styles.pill}><Text style={styles.pillText}>Negotiable</Text></View>}
              {!!l.is_sold && <View style={[styles.pill, { backgroundColor: '#b3261e' }]}><Text style={[styles.pillText, { color: '#fff' }]}>Sold</Text></View>}
            </View>
            <Text style={styles.title}>{l.title}</Text>
            <Text style={styles.meta}>{[l.category, l.type === 'product' ? l.condition : null, l.type === 'service' ? 'Service' : l.type === 'housing' ? 'Housing' : null].filter(Boolean).join(' · ')}</Text>
            {!!l.description && <Text style={styles.desc}>{l.description}</Text>}
          </View>
        </Card>
        {!!l.seller && (
          <Pressable onPress={() => router.push(`/person/${l.seller.id}`)}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar uri={l.seller.avatar} name={l.seller.name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sellerName}>{l.seller.name}</Text>
                <Text style={styles.meta}>Seller · {l.seller.university ?? ''}</Text>
              </View>
              <Text style={{ color: Colors.teal, fontWeight: '700' }}>›</Text>
            </Card>
          </Pressable>
        )}
        {!l.is_mine && !l.is_sold && <Button title="Message seller" onPress={dm} />}
        {!!l.is_mine && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="✏️ Edit listing" kind="cream" onPress={() => router.push(`/sell/new?id=${l.id}`)} /></View>
            <View style={{ flex: 1 }}><Button title="🗑 Delete" kind="cream" onPress={destroy} /></View>
          </View>
        )}
      </ScrollView>
      {toastNode}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '700', marginTop: -4 },
  headTitle: { color: Colors.cream, fontWeight: '800', fontSize: 16, flex: 1 },
  loading: { color: 'rgba(247,244,232,0.7)', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 40 },
  price: { fontSize: 20, fontWeight: '800', color: Colors.teal },
  pill: { backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  pillText: { color: Colors.tealDeep, fontSize: 11, fontWeight: '800' },
  title: { fontSize: 19, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12.5, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  desc: { fontSize: 14, color: 'rgba(26,46,44,0.8)', lineHeight: 20, marginTop: 4 },
  sellerName: { fontSize: 15, fontWeight: '800', color: Colors.ink },
});
