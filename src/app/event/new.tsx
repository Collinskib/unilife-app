import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, apiUploadFiles, ApiError, mediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, Input } from '@/components/ui';
import { DateTimeField, parseApiDateTime, toApiDateTime } from '@/components/DateTimeField';
import { CoverVideoValue, GalleryItem, MediaEditor } from '@/components/MediaEditor';
import { Colors, Radius } from '@/constants/theme';

const CATEGORIES = ['Sports & Games', 'Parties & Entertainment', 'Academic Events', 'Career & Networking', 'Religious Activities', 'Clubs & Societies', 'Trips & Adventures', 'Business & Innovation', 'Volunteer Activities', 'Cultural Festivals'];

// ISO → "YYYY-MM-DD HH:mm" in local time for the text inputs.
function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <Text style={styles.label}>
      {children}{required ? <Text style={styles.req}> (required)</Text> : null}
    </Text>
  );
}

export default function EventForm() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const { user } = useAuth();
  const [loading, setLoading] = useState(editing);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [venue, setVenue] = useState('');
  const [location, setLocation] = useState('');
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const [description, setDescription] = useState('');
  const [maxParticipants, setMaxParticipants] = useState('');
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [eligibility, setEligibility] = useState<'own_university' | 'all'>('own_university');
  const [visibility, setVisibility] = useState<'public' | 'invite'>('public');
  const [unis, setUnis] = useState<any[]>([]);
  const [uniId, setUniId] = useState<number | null>(() => (user as any)?.university_id ?? user?.university?.id ?? null);
  const [photos, setPhotos] = useState<GalleryItem[]>([]);
  const [coverVideo, setCoverVideo] = useState<CoverVideoValue>(null);
  const [originalVideo, setOriginalVideo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/meta').then((m: any) => setUnis(m.universities ?? [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    api.get(`/events/${id}`).then((e: any) => {
      if (e.university_id) setUniId(e.university_id);
      setTitle(e.title ?? '');
      if (CATEGORIES.includes(e.category)) setCategory(e.category);
      setVenue(e.venue ?? ''); setLocation(e.location ?? '');
      setStartsAt(parseApiDateTime(e.starts_at)); setEndsAt(parseApiDateTime(e.ends_at));
      setDescription(e.description ?? '');
      setMaxParticipants(e.max_participants ? String(e.max_participants) : '');
      setIsPaid(!!e.is_paid); setPrice(e.price != null ? String(e.price) : '');
      setEligibility(e.eligibility === 'all' ? 'all' : 'own_university');
      setVisibility(e.visibility === 'invite' ? 'invite' : 'public');
      const paths = Array.isArray(e.image_paths) ? e.image_paths : [];
      const urls = Array.isArray(e.images) ? e.images : [];
      setPhotos(paths.map((path: string, index: number) => ({
        key: `existing:${index}`, kind: 'existing' as const,
        uri: mediaUrl(urls[index] ?? e.cover) ?? '', path, cover: index === 0,
      })).filter((x: GalleryItem) => x.uri));
      setOriginalVideo(e.cover_video ?? null);
      setCoverVideo(e.cover_video ? { uri: mediaUrl(e.cover_video) ?? e.cover_video, removed: false } : null);
    }).catch(() => setError('Could not load event.')).finally(() => setLoading(false));
  }, [id]);

  const submit = async () => {
    if (!title.trim() || !venue.trim() || !startsAt) { setError('Title, venue and start time are required.'); return; }
    if (!uniId) { setError('Pick the hosting university.'); return; }
    setBusy(true); setError('');

    const newPhotos = photos.filter(x => x.kind === 'new' && x.file);
    const coverItem = photos.find(x => x.cover) ?? photos[0];
    const coverKey = coverItem
      ? coverItem.kind === 'existing'
        ? coverItem.key
        : `new:${newPhotos.indexOf(coverItem)}`
      : '';
    const fields: Record<string, any> = {
      title: title.trim(), description: description.trim() || undefined,
      category, venue: venue.trim(), location: location.trim() || undefined,
      starts_at: toApiDateTime(startsAt), ends_at: endsAt ? toApiDateTime(endsAt) : undefined,
      max_participants: maxParticipants.trim() || undefined,
      is_paid: isPaid ? '1' : '0', price: isPaid ? price.trim() : undefined,
      eligibility,
      visibility,
      university_id: String(uniId),
      kept_images: photos.filter(x => x.kind === 'existing' && x.path).map(x => x.path),
      cover_key: coverKey,
      gallery_touched: '1',
    };
    if (coverVideo?.file) fields.cover_video_duration = String(coverVideo.duration ?? 0);
    if (editing && originalVideo && !coverVideo) fields.remove_cover_video = '1';

    const files = newPhotos.map(x => ({ field: 'gallery_images[]', file: x.file! }));
    if (coverVideo?.file) files.push({ field: 'cover_video', file: coverVideo.file });

    try {
      const path = editing ? `/events/${id}` : '/events';
      let r;
      if (files.length) {
        if (editing) fields._method = 'PATCH';
        r = await apiUploadFiles(path, files, fields);
      } else {
        r = editing ? await api.patch(path, fields) : await api.post('/events', fields);
      }
      router.replace(`/event/${r.event.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.firstError() : `Could not ${editing ? 'save' : 'create'} — try again.`);
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle}>{editing ? 'Edit event' : 'Create event'}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 12 }}>
          <MediaEditor items={photos} onItems={setPhotos} video={coverVideo} onVideo={setCoverVideo} />
          <View style={{ gap: 6 }}>
            <Label required>Event title</Label>
            <Input placeholder="e.g. Campus Open Mic" value={title} onChangeText={setTitle} maxLength={160} />
          </View>
          <View style={{ gap: 6 }}>
            <Label required>Category</Label>
            <View style={styles.chips}>
              {CATEGORIES.map(c => (
                <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, category === c && styles.chipOn]}>
                  <Text style={[styles.chipText, category === c && styles.chipTextOn]}>{c}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Label required>Hosting university</Label>
            <View style={styles.chips}>
              {unis.map((u) => (
                <Pressable key={u.id} onPress={() => setUniId(u.id)} style={[styles.chip, uniId === u.id && styles.chipOn]}>
                  <Text style={[styles.chipText, uniId === u.id && styles.chipTextOn]}>{u.short_name ?? u.name}</Text>
                </Pressable>
              ))}
              {unis.length === 0 && <Text style={styles.chipText}>Loading…</Text>}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Label required>Venue</Label>
            <Input placeholder="e.g. Main auditorium" value={venue} onChangeText={setVenue} maxLength={160} />
          </View>
          <Input placeholder="Location / hall (optional)" value={location} onChangeText={setLocation} maxLength={160} />
          <View style={{ gap: 6 }}>
            <Label required>Starts</Label>
            <DateTimeField value={startsAt} onChange={setStartsAt} placeholder="Pick start date & time" />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Ends (optional)</Text>
            <DateTimeField value={endsAt} onChange={setEndsAt} placeholder="Pick end date & time" minDate={startsAt ?? undefined} />
          </View>
          <Input placeholder="Max participants (optional)" value={maxParticipants} onChangeText={setMaxParticipants} keyboardType="numeric" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Switch value={isPaid} onValueChange={setIsPaid} trackColor={{ true: Colors.gold }} thumbColor={Colors.tealDeep} />
            <Text style={styles.switchLabel}>Paid event</Text>
          </View>
          {isPaid && <Input placeholder="Price (KSh)" value={price} onChangeText={setPrice} keyboardType="numeric" />}
          <View style={{ gap: 6 }}>
            <Label required>Who can join</Label>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {([['own_university', 'My campus'], ['all', 'Everyone']] as const).map(([v, l]) => (
                <Pressable key={v} onPress={() => setEligibility(v)} style={[styles.chip, eligibility === v && styles.chipOn, { paddingHorizontal: 18 }]}>
                  <Text style={[styles.chipText, eligibility === v && styles.chipTextOn]}>{l}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Label required>Visibility</Label>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {([['public', 'Public'], ['invite', 'Invite only']] as const).map(([v, l]) => (
                <Pressable key={v} onPress={() => setVisibility(v)} style={[styles.chip, visibility === v && styles.chipOn, { paddingHorizontal: 18 }]}>
                  <Text style={[styles.chipText, visibility === v && styles.chipTextOn]}>{l}</Text>
                </Pressable>
              ))}
            </View>
            {visibility === 'invite' && (
              <Text style={{ color: Colors.muted, fontSize: 12 }}>Hidden from the events feed — only people with the link can join.</Text>
            )}
          </View>
          <Input placeholder="Description (optional)" value={description} onChangeText={setDescription} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} maxLength={4000} />
        </Card>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title={busy ? (editing ? 'Saving…' : 'Creating…') : (editing ? 'Save changes' : 'Create event')} onPress={submit} loading={busy} disabled={loading} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  back: { color: Colors.cream, fontSize: 30, lineHeight: 30, width: 24 },
  headTitle: { color: Colors.cream, fontSize: 18, fontWeight: '800', flex: 1 },
  photo: { width: '100%', height: 200, borderRadius: Radius.lg, backgroundColor: Colors.tealLight },
  photoPh: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoHint: { color: 'rgba(247,244,232,0.7)', fontWeight: '700' },
  label: { color: Colors.ink, fontSize: 13, fontWeight: '800' },
  req: { color: 'rgba(26,46,44,0.5)', fontWeight: '600', fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: Colors.cream, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'rgba(26,46,44,0.15)' },
  chipOn: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  chipText: { color: Colors.ink, fontSize: 12.5, fontWeight: '700' },
  chipTextOn: { color: Colors.cream },
  switchLabel: { color: Colors.ink, fontSize: 13, fontWeight: '700' },
  removeCover: { color: '#ffd7d4', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  error: { color: '#ffd7d4', fontWeight: '700', textAlign: 'center' },
});
