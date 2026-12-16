import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useCachedResource } from '@/lib/cache';
import { Button, Card } from '@/components/ui';
import { MediaGallery } from '@/components/MediaSlideshow';
import { Colors, Radius } from '@/constants/theme';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const res = useCachedResource<any>(`/events/${id}`);
  const e = res.data;
  const setE = res.setData;

  const [invQ, setInvQ] = React.useState('');
  const [invResults, setInvResults] = React.useState<any[]>([]);
  const [invBusy, setInvBusy] = React.useState<number | null>(null);
  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const searchPeople = (q: string) => {
    setInvQ(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (q.trim().length < 2) { setInvResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      try {
        const r = await api.get(`/people?q=${encodeURIComponent(q.trim())}`);
        setInvResults(Array.isArray(r) ? r.slice(0, 5) : (r.people ?? []).slice(0, 5));
      } catch { setInvResults([]); }
    }, 300);
  };
  const invite = async (person: any) => {
    if (invBusy !== null) return;
    setInvBusy(person.id);
    try {
      const r = await api.post(`/events/${id}/invites`, { user_id: person.id });
      setE((p: any) => (p ? { ...p, invitees: [...(p.invitees ?? []), r.invitee] } : p));
      setInvQ(''); setInvResults([]);
    } catch (err: any) {
      Alert.alert('Could not invite', err?.message ?? 'Try again.');
    } finally { setInvBusy(null); }
  };
  const revokeInvite = (person: any) => {
    Alert.alert('Revoke invite?', `${person.name} will be removed from the event.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Revoke', style: 'destructive', onPress: async () => {
          try {
            await api.del(`/events/${id}/invites/${person.id}`);
            setE((p: any) => (p ? { ...p, invitees: (p.invitees ?? []).filter((x: any) => x.id !== person.id) } : p));
          } catch {
            Alert.alert('Could not revoke', 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  const rsvp = async (type: string) => {
    const r = await api.post(`/events/${id}/rsvp`, { type });
    setE((p: any) => (p ? { ...p, status: r.status, attendees_count: r.attendees } : p));
  };
  const save = async () => {
    const r = await api.post(`/events/${id}/save`);
    setE((p: any) => (p ? { ...p, status: r.status } : p));
  };
  const destroy = () => {
    Alert.alert('Delete event?', 'This permanently deletes the event and its media. Attendees will be notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await api.del(`/events/${id}`);
            router.replace('/(tabs)/home');
          } catch {
            Alert.alert('Could not delete', 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  if (!e) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
          <Text style={styles.headTitle}>Event</Text>
        </View>
        <Text style={styles.loading}>{res.gone ? 'This event is no longer available.' : 'Loading event…'}</Text>
        {res.gone && <Button title="Go back" kind="cream" onPress={() => router.back()} />}
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle} numberOfLines={1}>Event</Text>
        <Pressable onPress={save} hitSlop={8}><Text style={{ fontSize: 20 }}>{e.status === 'saved' ? '🔖' : '🏷️'}</Text></Pressable>
      </View>
      {res.deletedRemote && (
        <View style={{ backgroundColor: '#b45309', paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' }}>This event may have been removed — showing a saved copy.</Text>
        </View>
      )}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {(e.cover_video || e.cover || (e.images ?? []).length)
            ? <MediaGallery images={e.images ?? [e.cover]} video={e.cover_video} height={230} />
            : <View style={{ height: 160, backgroundColor: Colors.tealLight, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 44 }}>📅</Text></View>}
          <View style={{ padding: 16, gap: 8 }}>
            <View style={styles.catPill}><Text style={styles.catPillText}>{e.category}</Text></View>
            <Text style={styles.title}>{e.title}</Text>
            <Text style={styles.meta}>🗓 {e.starts_label}</Text>
            <Text style={styles.meta}>📍 {e.venue}</Text>
            <Text style={styles.meta}>👥 {e.attendees_count} going · hosted by {e.organizer}</Text>
            {!e.is_free && <Text style={[styles.meta, { color: Colors.teal, fontWeight: '800' }]}>🎟 KSh {e.price}</Text>}
            {e.visibility === 'invite' && <Text style={[styles.meta, { color: Colors.gold, fontWeight: '700' }]}>🔒 Invite only — share the link to invite people</Text>}
            {!!e.description && <Text style={styles.desc}>{e.description}</Text>}
          </View>
        </Card>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={e.status === 'going' ? 'Joined ✓' : 'Join'} onPress={() => rsvp('going')} />
          <Button title={e.status === 'interested' ? 'Interested ✓' : 'Interested'} kind="cream" onPress={() => rsvp('interested')} />
        </View>
        {e.is_mine && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="✏️ Edit event" kind="cream" onPress={() => router.push(`/event/new?id=${e.id}`)} /></View>
            <View style={{ flex: 1 }}><Button title="🗑 Delete" kind="cream" onPress={destroy} /></View>
          </View>
        )}
        {e.is_mine && e.visibility === 'invite' && (
          <Card>
            <Text style={styles.invTitle}>Invited people</Text>
            <Text style={styles.invSub}>Only invited people can open this event.</Text>
            <TextInput
              style={styles.invInput}
              value={invQ}
              onChangeText={searchPeople}
              placeholder="Search people to invite…"
              placeholderTextColor='rgba(26,46,44,0.4)'
            />
            {invResults
              .filter((p) => !(e.invitees ?? []).some((x: any) => x.id === p.id))
              .map((p) => (
                <Pressable key={p.id} onPress={() => invite(p)} style={styles.invRow}>
                  {p.avatar ? <Image source={{ uri: p.avatar }} style={styles.invAvatar} /> : <View style={[styles.invAvatar, styles.invAvatarPh]}><Text style={styles.invAvatarTx}>{(p.name ?? '?')[0]}</Text></View>}
                  <Text style={styles.invName}>{p.name}</Text>
                  <Text style={styles.invAdd}>{invBusy === p.id ? '…' : '+ Invite'}</Text>
                </Pressable>
              ))}
            {(e.invitees ?? []).map((p: any) => (
              <View key={p.id} style={styles.invRow}>
                {p.avatar ? <Image source={{ uri: p.avatar }} style={styles.invAvatar} /> : <View style={[styles.invAvatar, styles.invAvatarPh]}><Text style={styles.invAvatarTx}>{(p.name ?? '?')[0]}</Text></View>}
                <Text style={styles.invName}>{p.name}</Text>
                <Pressable onPress={() => revokeInvite(p)} hitSlop={8}><Text style={styles.invRevoke}>Revoke</Text></Pressable>
              </View>
            ))}
            {!(e.invitees ?? []).length && !invResults.length && (
              <Text style={styles.invSub}>Nobody invited yet — search above to add people.</Text>
            )}
          </Card>
        )}
        <Button title="💬 Event group chat" kind="cream" onPress={() => router.push(`/event-chat/${e.id}`)} />
        <Button
          title="🔗 Share invite link"
          kind="cream"
          onPress={() => {
            Share.share({
              message: `${e.title} on UniLife — https://unilife.co.ke/events/${e.id}`,
              url: `https://unilife.co.ke/events/${e.id}`,
            }).catch(() => {});
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  invTitle: { color: Colors.ink, fontSize: 15, fontWeight: '800' },
  invSub: { color: 'rgba(26,46,44,0.55)', fontSize: 12, marginTop: 2, marginBottom: 8 },
  invInput: { backgroundColor: 'rgba(26,46,44,0.06)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, color: Colors.ink, fontSize: 14, marginBottom: 6 },
  invRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  invAvatar: { width: 30, height: 30, borderRadius: 15 },
  invAvatarPh: { backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' },
  invAvatarTx: { color: Colors.gold, fontSize: 13, fontWeight: '800' },
  invName: { flex: 1, color: Colors.ink, fontSize: 14, fontWeight: '600' },
  invAdd: { color: Colors.gold, fontSize: 13, fontWeight: '800' },
  invRevoke: { color: Colors.danger, fontSize: 13, fontWeight: '700' },
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '700', marginTop: -4 },
  headTitle: { color: Colors.cream, fontWeight: '800', fontSize: 16, flex: 1 },
  catPill: { alignSelf: 'flex-start', backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  catPillText: { color: Colors.tealDeep, fontSize: 11, fontWeight: '800' },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 13, color: 'rgba(26,46,44,0.65)', fontWeight: '600' },
  desc: { fontSize: 14, color: 'rgba(26,46,44,0.8)', lineHeight: 20, marginTop: 4 },
  loading: { color: 'rgba(247,244,232,0.7)', fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 40 },
});
