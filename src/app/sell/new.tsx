import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { api, apiUploadField, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Card, Input } from '@/components/ui';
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
  const params = useLocalSearchParams<{ type?: string }>();
  const type = ['service', 'housing'].includes(params.type ?? '') ? params.type! : 'product';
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
  const [photo, setPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    setPhoto({ uri: a.uri, name: a.fileName ?? 'photo.jpg', type: a.mimeType ?? 'image/jpeg' });
  };

  const submit = async () => {
    if (!title.trim() || !price.trim()) { setError('Title and price are required.'); return; }
    const uniId = (user as any)?.university_id ?? user?.university?.id;
    if (!uniId) { setError('Your account has no university set.'); return; }
    setBusy(true); setError('');
    const fields = {
      type, title: title.trim(), description: description.trim() || undefined,
      price: price.trim(), negotiable: negotiable ? '1' : '0',
      category, condition: isProduct ? condition : undefined,
      price_unit: isProduct ? undefined : priceUnit,
      pickup_location: pickup.trim() || undefined,
      university_id: String(uniId),
    };
    try {
      const r = photo
        ? await apiUploadField('/listings', photo, 'images[]', fields)
        : await api.post('/listings', { ...fields, negotiable });
      router.replace(`/listing/${r.listing.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.firstError() : 'Could not publish — try again.');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle}>{t.head}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={pickPhoto}>
          {photo
            ? <Image source={{ uri: photo.uri }} style={styles.photo} />
            : <View style={[styles.photo, styles.photoPh]}><Text style={{ fontSize: 40 }}>📷</Text><Text style={styles.photoHint}>Add a photo</Text></View>}
        </Pressable>
        <Card style={{ gap: 12 }}>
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
          <Input placeholder={type === 'housing' ? 'Area / location (e.g. Kahawa West)' : 'Pickup / contact location'} value={pickup} onChangeText={setPickup} maxLength={160} />
          <Input placeholder={type === 'housing' ? 'Description — size, amenities, house rules (optional)' : 'Description (optional)'} value={description} onChangeText={setDescription} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} maxLength={4000} />
        </Card>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title={busy ? 'Publishing…' : t.cta} onPress={submit} loading={busy} />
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
