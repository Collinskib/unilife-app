import React, { useEffect, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Avatar, Button, Card, Header, Input, VerifyBanner } from '@/components/ui';
import ImageEditor from '@/components/ImageEditor';
import SocialSection from '@/components/SocialSection';
import { Colors, Radius } from '@/constants/theme';

function MiniPicker({ label, value, placeholder, options, onPick }: any) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.picker} onPress={() => setOpen(true)}>
        <Text style={{ color: value ? Colors.ink : 'rgba(26,46,44,0.4)' }}>{value || placeholder}</Text>
        <Text style={{ color: Colors.teal, fontWeight: '800' }}>▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }} onPress={() => setOpen(false)}>
          <View style={{ backgroundColor: Colors.cream, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '65%', paddingVertical: 10 }}>
            <FlatList data={options} keyExtractor={(o: any) => String(o.id)}
              renderItem={({ item }: any) => (
                <Pressable style={{ paddingVertical: 14, paddingHorizontal: 20 }} onPress={() => { onPick(item); setOpen(false); }}>
                  <Text style={{ fontSize: 15, color: Colors.ink, fontWeight: '600' }}>{item.name}</Text>
                </Pressable>
              )} />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function Profile() {
  const { user, refresh, logout } = useAuth();
  const [meta, setMeta] = useState<{ universities: any[]; counties: any[] }>({ universities: [], counties: [] });
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [photo, setPhoto] = useState<{ uri: string; b64?: string } | null>(null);
  const [cover, setCover] = useState<{ uri: string; b64?: string } | null>(null);
  const [editingPhoto, setEditingPhoto] = useState<string | null>(null);
  const [editingCover, setEditingCover] = useState<string | null>(null);
  const [person, setPerson] = useState<any>(null);
  const scrollY = useSharedValue(0);

  useEffect(() => { api.get('/meta').then(setMeta).catch(() => {}); }, []);
  useEffect(() => {
    if (user?.id) api.get(`/people/${user.id}`).then(setPerson).catch(() => {});
  }, [user?.id]);
  useEffect(() => {
    if (user) setF({
      name: user.name ?? '', username: user.username ?? '', course: user.course ?? '',
      year_of_study: user.year_of_study ? String(user.year_of_study) : '',
      bio: user.bio ?? '', university_id: user.university?.id ?? 0, county_id: user.county?.id ?? 0,
      story_privacy: user.story_privacy ?? 'everyone',
    });
  }, [user]);

  const uni = meta.universities.find(u => u.id === f.university_id);
  const county = meta.counties.find(c => c.id === f.county_id);
  const needsUni = !user?.university?.id;

  // Photo flow (ported from nipange): pick → crop/edit → 640px JPEG → base64.
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = !r.canceled && r.assets?.[0];
    if (a) setEditingPhoto(a.uri);
  };
  const onPhotoEdited = async (uri: string) => {
    try {
      const r = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 640 } }],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      setPhoto({ uri: r.uri, b64: r.base64 ?? undefined });
    } catch {
      const r = await ImageManipulator.manipulateAsync(uri, [], { base64: true });
      setPhoto({ uri, b64: r.base64 ?? undefined });
    }
    setEditingPhoto(null);
    setEditing(true);
  };
  const pickCover = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    const a = !r.canceled && r.assets?.[0];
    if (a) setEditingCover(a.uri);
  };
  const onCoverEdited = async (uri: string) => {
    try {
      const r = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1200 } }],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      setCover({ uri: r.uri, b64: r.base64 ?? undefined });
    } catch {
      const r = await ImageManipulator.manipulateAsync(uri, [], { base64: true });
      setCover({ uri, b64: r.base64 ?? undefined });
    }
    setEditingCover(null);
    setEditing(true);
  };

  const save = async () => {
    if (busy) return; setBusy(true); setMsg('');
    try {
      const body: Record<string, any> = { ...f, year_of_study: f.year_of_study ? +f.year_of_study : undefined, university_id: f.university_id || undefined, county_id: f.county_id || undefined };
      if (photo?.b64) body.avatar_b64 = photo.b64;
      if (cover?.b64) body.cover_photo_b64 = cover.b64;
      await api.patch('/me', body);
      await refresh(); setEditing(false); setPhoto(null); setCover(null); setMsg('Profile saved ✓');
    } catch (e) { setMsg(e instanceof ApiError ? e.firstError() : 'Could not save.'); }
    finally { setBusy(false); }
  };

  const onRefresh = async () => { setRefreshing(true); await refresh(); setRefreshing(false); };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} />
      {user && user.email_verified === false && <VerifyBanner email={user.email} />}
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />} onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)} scrollEventThrottle={16} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
        <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22, padding: 0, overflow: 'hidden' }}>
          {(cover || (user as any)?.cover_photo) && (
            <Image source={{ uri: cover?.uri ?? (user as any)?.cover_photo }} style={{ width: '100%', height: 110 }} resizeMode="cover" />
          )}
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 14 }}>
          <View>
            <Avatar uri={photo?.uri ?? user?.avatar} name={user?.name} size={76} />
            <Pressable onPress={pickPhoto} hitSlop={8} style={styles.pencilBadge}>
              <Text style={styles.pencilText}>✎</Text>
            </Pressable>
          </View>
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.meta}>@{user?.username} · {user?.email}</Text>
          {(user?.course || user?.university) &&
            <Text style={styles.meta}>{[user?.course, user?.university?.short_name ?? user?.university?.name].filter(Boolean).join(' · ')}</Text>}
          {!!user?.bio && <Text style={styles.bio}>{user.bio}</Text>}
          </View>
        </Card>

        {needsUni && !editing && (
          <Card style={{ backgroundColor: Colors.gold }}>
            <Text style={{ color: Colors.tealDeep, fontWeight: '700', fontSize: 13 }}>
              Finish your profile — pick your university so we can show you the right events and people.
            </Text>
          </Card>
        )}
        {!!msg && <Card><Text style={{ color: Colors.teal, fontWeight: '700' }}>{msg}</Text></Card>}

        {editing ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.name}>Edit profile</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {photo
                ? <Image source={{ uri: photo.uri }} style={styles.photoPrev} />
                : <Avatar uri={user?.avatar} name={user?.name} size={64} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Profile photo</Text>
                <Button title={photo ? 'Change photo' : 'Pick a photo'} kind="cream" small onPress={pickPhoto} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {cover
                ? <Image source={{ uri: cover.uri }} style={styles.coverPrev} />
                : (user as any)?.cover_photo
                  ? <Image source={{ uri: (user as any).cover_photo }} style={styles.coverPrev} />
                  : <View style={[styles.coverPrev, { backgroundColor: Colors.line }]} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Cover photo</Text>
                <Button title={cover ? 'Change cover' : 'Pick a cover'} kind="cream" small onPress={pickCover} />
              </View>
            </View>
            <View><Text style={styles.label}>Name</Text><Input value={f.name} onChangeText={v => setF(p => ({ ...p, name: v }))} /></View>
            <View><Text style={styles.label}>Username</Text><Input value={f.username} onChangeText={v => setF(p => ({ ...p, username: v }))} autoCapitalize="none" /></View>
            <MiniPicker label="University" value={uni?.name} placeholder="Pick your university" options={meta.universities} onPick={(o: any) => setF(p => ({ ...p, university_id: o.id }))} />
            <MiniPicker label="Home county" value={county?.name} placeholder="Pick your county" options={meta.counties} onPick={(o: any) => setF(p => ({ ...p, county_id: o.id }))} />
            <View><Text style={styles.label}>Course</Text><Input value={f.course} onChangeText={v => setF(p => ({ ...p, course: v }))} /></View>
            <View><Text style={styles.label}>Year of study</Text><Input value={f.year_of_study} onChangeText={v => setF(p => ({ ...p, year_of_study: v }))} keyboardType="number-pad" /></View>
            <View><Text style={styles.label}>Bio</Text><Input value={f.bio} onChangeText={v => setF(p => ({ ...p, bio: v }))} multiline /></View>
            <MiniPicker label="Story privacy" value={f.story_privacy === 'followers' ? 'Followers only' : 'Everyone'} placeholder="Who can view your stories"
              options={[{ id: 'everyone', name: 'Everyone' }, { id: 'followers', name: 'Followers only' }]}
              onPick={(o: any) => setF(p => ({ ...p, story_privacy: o.id }))} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Save" onPress={save} loading={busy} />
              <Button title="Cancel" kind="ghost" onPress={() => setEditing(false)} />
            </View>
          </Card>
        ) : (
          <Button title="Edit profile" onPress={() => setEditing(true)} />
        )}

        {!!person && <SocialSection person={person} me={user} />}

        <Button title="Log out" kind="ghost" onPress={logout} />
      </ScrollView>

      {!!editingPhoto && (
        <ImageEditor uri={editingPhoto} visible
          onDone={onPhotoEdited} onCancel={() => setEditingPhoto(null)} />
      )}
      {!!editingCover && (
        <ImageEditor uri={editingCover} visible
          onDone={onCoverEdited} onCancel={() => setEditingCover(null)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  name: { fontSize: 19, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 12.5, color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  bio: { fontSize: 13, color: 'rgba(26,46,44,0.75)', textAlign: 'center' },
  label: { fontSize: 12, fontWeight: '700', color: Colors.ink, marginBottom: 4 },
  picker: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.white, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: Colors.line },
  photoPrev: { width: 64, height: 64, borderRadius: Radius.md, backgroundColor: Colors.line },
  coverPrev: { width: 96, height: 48, borderRadius: Radius.md, backgroundColor: Colors.line },
  pencilBadge: {
    position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13,
    backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: Colors.cream,
  },
  pencilText: { fontSize: 12, color: Colors.tealDeep },
});
