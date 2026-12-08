import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, apiUploadFiles, ApiError, mediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, Input } from '@/components/ui';
import { CoverVideoValue, GalleryItem, MediaEditor } from '@/components/MediaEditor';
import { Colors, Radius } from '@/constants/theme';

const PRODUCT_CATS = ['Electronics', 'Books', 'Fashion', 'Accommodation', 'Furniture', 'Student services', 'Food', 'Other'];
const SERVICE_CATS = ['Tutoring & Lessons', 'Cleaning', 'Laundry', 'Hair & Beauty', 'Repairs & Maintenance', 'Design & Tech', 'Moving & Delivery', 'Other services'];
const HOUSING_CATS = ['Single room', 'Bed-sitter', 'One bedroom', 'Two bedroom', 'Shared room', 'Hostel bed space', 'Whole house / apartment'];
const SERVICE_UNITS = ['fixed', 'hour', 'session'];
const HOUSING_UNITS = ['month', 'week', 'semester', 'fixed'];
const UNIT_LABELS: Record<string, string> = { fixed: 'Fixed price', hour: 'Per hour', session: 'Per session', month: 'Per month', week: 'Per week', semester: 'Per semester' };

const TITLES: Record<string, { head: string; title: string; cta: string }> = {
  product: { head: 'Sell an item', title: 'What are you selling?', cta: 'Publish listing' },
  service: { head: 'Offer a service', title: 'What service do you offer?', cta: 'Publish service' },
  housing: { head: 'Post housing', title: 'Describe the place', cta: 'Post housing' },
};

export default function NewListing() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ type?: string; id?: string }>();
  const editing = !!params.id;
  const [type, setType] = useState(() => ['service', 'housing'].includes(params.type ?? '') ? params.type! : 'product');
  const isProduct = type === 'product';
  const categories = type === 'service' ? SERVICE_CATS : type === 'housing' ? HOUSING_CATS : PRODUCT_CATS;
  const units = type === 'service' ? SERVICE_UNITS : type === 'housing' ? HOUSING_UNITS : [];
  const t = TITLES[type];

  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [priceUnit, setPriceUnit] = useState(units[0]);
  const [category, setCategory] = useState(categories[0]);
  const [condition, setCondition] = useState<'new' | 'used'>('used');
  const [negotiable, setNegotiable] = useState(false);
  const [pickup, setPickup] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<GalleryItem[]>([]);
  const [coverVideo, setCoverVideo] = useState<CoverVideoValue>(null);
  const [originalVideo, setOriginalVideo] = useState<string | null>(null);
  const [unis, setUnis] = useState<any[]>([]);
  const [uniId, setUniId] = useState<number | null>(() => (user as any)?.university_id ?? user?.university?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Universities for the picker + prefill everything when editing.
  React.useEffect(() => {
    api.get('/meta').then((m: any) => setUnis(m.universities ?? [])).catch(() => {});
  }, []);
  React.useEffect(() => {
    if (!editing) return;
    api.get(`/listings/${params.id}`).then((l: any) => {
      const loadedType = ['service', 'housing', 'product'].includes(l.type) ? l.type : 'product';
      const loadedUnits = loadedType === 'service' ? SERVICE_UNITS : loadedType === 'housing' ? HOUSING_UNITS : [];
      const loadedCategories = loadedType === 'service' ? SERVICE_CATS : loadedType === 'housing' ? HOUSING_CATS : PRODUCT_CATS;
      setType(loadedType);
      setTitle(l.title ?? '');
      setPrice(l.price != null ? String(l.price) : '');
      if (l.price_unit && loadedUnits.includes(l.price_unit)) setPriceUnit(l.price_unit);
      if (loadedCategories.includes(l.category)) setCategory(l.category);
      if (l.condition === 'new' || l.condition === 'used') setCondition(l.condition);
      setNegotiable(!!l.negotiable);
      setPickup(l.pickup_location ?? '');
      setDescription(l.description ?? '');
      if (l.university_id) setUniId(l.university_id);
      const paths = Array.isArray(l.image_paths) ? l.image_paths : [];
      const urls = Array.isArray(l.images) ? l.images : [];
      setPhotos(paths.map((path: string, index: number) => ({
        key: `existing:${index}`, kind: 'existing' as const,
        uri: mediaUrl(urls[index] ?? l.photo) ?? '', path, cover: index === 0,
      })).filter((x: GalleryItem) => x.uri));
      setOriginalVideo(l.cover_video ?? null);
      setCoverVideo(l.cover_video ? { uri: mediaUrl(l.cover_video) ?? l.cover_video, removed: false } : null);
    }).catch(() => setError('Could not load listing.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  const submit = async () => {
    if (!title.trim() || !price.trim()) { setError('Title and price are required.'); return; }
    if (!uniId) { setError('Pick the university.'); return; }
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
      price: price.trim(), negotiable: negotiable ? '1' : '0',
      category, condition: isProduct ? condition : undefined,
      price_unit: isProduct ? undefined : priceUnit,
      pickup_location: pickup.trim() || undefined,
      university_id: String(uniId),
      kept_images: photos.filter(x => x.kind === 'existing' && x.path).map(x => x.path),
      cover_key: coverKey,
      gallery_touched: '1',
    };
    if (!editing) fields.type = type;
    if (coverVideo?.file) fields.cover_video_duration = String(coverVideo.duration ?? 0);
    if (editing && originalVideo && !coverVideo) fields.remove_cover_video = '1';

    const files = newPhotos.map(x => ({ field: 'images[]', file: x.file! }));
    if (coverVideo?.file) files.push({ field: 'cover_video', file: coverVideo.file });

    try {
      const path = editing ? `/listings/${params.id}` : '/listings';
      let r;
      if (files.length) {
        if (editing) fields._method = 'PATCH';
        r = await apiUploadFiles(path, files, fields);
      } else {
        r = editing ? await api.patch(path, { ...fields, negotiable }) : await api.post(path, { ...fields, negotiable });
      }
      router.replace(`/listing/${r.listing.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.firstError() : `Could not ${editing ? 'save' : 'publish'} — try again.`);
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle}>{editing ? 'Edit listing' : t.head}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 12 }}>
          <MediaEditor items={photos} onItems={setPhotos} video={coverVideo} onVideo={setCoverVideo} />
          <Input placeholder={t.title} value={title} onChangeText={setTitle} maxLength={160} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Input placeholder={type === 'housing' ? 'Rent / price (KSh)' : 'Price (KSh)'} value={price} onChangeText={setPrice} keyboardType="numeric" style={{ flex: 1 }} />
            <View style={{ justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Switch value={negotiable} onValueChange={setNegotiable} trackColor={{ true: Colors.gold }} thumbColor={Colors.tealDeep} />
              <Text style={styles.switchLabel}>Negotiable</Text>
            </View>
          </View>
          {!isProduct && (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Priced</Text>
              <View style={styles.chips}>
                {units.map(u => (
                  <Pressable key={u} onPress={() => setPriceUnit(u)} style={[styles.chip, priceUnit === u && styles.chipOn]}>
                    <Text style={[styles.chipText, priceUnit === u && styles.chipTextOn]}>{UNIT_LABELS[u]}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.chips}>
              {categories.map(c => (
                <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, category === c && styles.chipOn]}>
                  <Text style={[styles.chipText, category === c && styles.chipTextOn]}>{c}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {isProduct && (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Condition</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {(['new', 'used'] as const).map(c => (
                  <Pressable key={c} onPress={() => setCondition(c)} style={[styles.chip, condition === c && styles.chipOn, { paddingHorizontal: 18 }]}>
                    <Text style={[styles.chipText, condition === c && styles.chipTextOn]}>{c === 'new' ? 'New' : 'Used'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>University</Text>
            <View style={styles.chips}>
              {unis.map((u) => (
                <Pressable key={u.id} onPress={() => setUniId(u.id)} style={[styles.chip, uniId === u.id && styles.chipOn]}>
                  <Text style={[styles.chipText, uniId === u.id && styles.chipTextOn]}>{u.short_name ?? u.name}</Text>
                </Pressable>
              ))}
              {unis.length === 0 && <Text style={styles.chipText}>Loading…</Text>}
            </View>
          </View>
          <Input placeholder={type === 'housing' ? 'Area / location (e.g. Kahawa West)' : 'Pickup / contact location'} value={pickup} onChangeText={setPickup} maxLength={160} />
          <Input placeholder={type === 'housing' ? 'Description — size, amenities, house rules (optional)' : 'Description (optional)'} value={description} onChangeText={setDescription} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} maxLength={4000} />
        </Card>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title={busy ? (editing ? 'Saving…' : 'Publishing…') : (editing ? 'Save changes' : t.cta)} onPress={submit} loading={busy} />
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: Colors.cream, borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'rgba(26,46,44,0.15)' },
  chipOn: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  chipText: { color: Colors.ink, fontSize: 12.5, fontWeight: '700' },
  chipTextOn: { color: Colors.cream },
  switchLabel: { color: Colors.ink, fontSize: 13, fontWeight: '700' },
  error: { color: '#ffd7d4', fontWeight: '700', textAlign: 'center' },
});
