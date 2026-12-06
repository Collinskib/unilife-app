import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, useSharedValue } from 'react-native-reanimated';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { cachePrune, cacheRead, cacheWrite } from '@/lib/cache';
import { useCampus } from '@/lib/campus';
import { Avatar, Button, Card, Empty, FeedSkeleton, Header, Input, SaveHeart, useToast, VerifyBanner } from '@/components/ui';
import { haptic, PressableScale } from '@/components/motion';
import { StoryViewerModal } from '@/components/StoryViewer';
import { Colors, Radius, Shadows } from '@/constants/theme';

const EVENT_CATS = ['Sports & Games', 'Parties & Entertainment', 'Academic Events', 'Career & Networking', 'Religious Activities', 'Clubs & Societies', 'Trips & Adventures', 'Business & Innovation', 'Volunteer Activities', 'Cultural Festivals'];
const SELL_TYPES = [
  { key: 'product', label: 'Marketplace' },
  { key: 'service', label: 'Services' },
  { key: 'housing', label: 'Housing' },
] as const;
const PRODUCT_CATS = ['Electronics', 'Books', 'Fashion', 'Accommodation', 'Furniture', 'Student services', 'Food', 'Other'];
const SERVICE_CATS = ['Tutoring & Lessons', 'Cleaning', 'Laundry', 'Hair & Beauty', 'Repairs & Maintenance', 'Design & Tech', 'Moving & Delivery', 'Other services'];
const HOUSING_CATS = ['Single room', 'Bed-sitter', 'One bedroom', 'Two bedroom', 'Shared room', 'Hostel bed space', 'Whole house / apartment'];
const catsFor = (t: string) => (t === 'service' ? SERVICE_CATS : t === 'housing' ? HOUSING_CATS : PRODUCT_CATS);
const sellLabels = { product: 'Marketplace', service: 'Services', housing: 'Housing' } as const;

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const { show: toast, node: toastNode } = useToast();
  const [tab, setTab] = useState('Events');
  const [sellType, setSellType] = useState<string>('product');
  const [cat, setCat] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [events, setEvents] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]);
  const [suggested, setSuggested] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [stories, setStories] = useState<any[]>([]);
  const [storyIdx, setStoryIdx] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [booted, setBooted] = useState(false);
  const [msgBusy, setMsgBusy] = useState<number | null>(null);
  const [inqBusy, setInqBusy] = useState<number | null>(null);
  const scrollY = useSharedValue(0);
  const campus = useCampus();
  const params = useLocalSearchParams<{ seg?: string; sell?: string; cat?: string }>();

  // Deep links from the side menu: ?seg=People, ?seg=Sell&sell=housing, ?cat=…
  React.useEffect(() => {
    if (params.seg === 'Events' || params.seg === 'People' || params.seg === 'Sell') {
      setTab(params.seg);
      setCat(null); setMonth(null);
      if (params.sell) setSellType(params.sell);
      if (params.cat) setCat(params.cat);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.seg, params.sell, params.cat]);

  const load = useCallback(async (search = q) => {
    try {
      const base = new URLSearchParams();
      if (search) base.set('q', search);
      const withScope = () => {
        const p = new URLSearchParams(base);
        p.set('scope', 'all');
        if (campus.id !== null) p.set('university_id', String(campus.id));
        return `?${p.toString()}`;
      };
      const peopleQs = new URLSearchParams(base);
      if (campus.id !== null) peopleQs.set('university_id', String(campus.id));
      const peQs = peopleQs.toString() ? `?${peopleQs.toString()}` : '';
      const listQs = new URLSearchParams(base);
      listQs.set('type', sellType);
      if (campus.id !== null) listQs.set('university_id', String(campus.id));
      const liQs = `?${listQs.toString()}`;
      const evPath = `/events${withScope()}`;
      const liPath = `/listings${liQs}`;
      // Stale-while-revalidate: paint cached lists instantly, then refresh.
      const [evC, liC] = await Promise.all([cacheRead<any[]>(evPath), cacheRead<any[]>(liPath)]);
      if (evC) setEvents(evC.data ?? []);
      if (liC) setListings(liC.data ?? []);
      const [ev, pe, li, fr, st, sg] = await Promise.all([
        api.get(evPath), api.get(`/people${peQs}`), api.get(liPath), api.get('/me/following'), api.get('/stories'), api.get('/people?suggest=1'),
      ]);
      cacheWrite(evPath, ev); cacheWrite(liPath, li);
      setEvents(ev); setPeople(pe); setListings(li); setFriends(fr); setStories(st ?? []); setSuggested(sg ?? []);
    } catch {}
    finally { setBooted(true); }
  }, [q, campus.id, sellType]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  React.useEffect(() => { cachePrune(); }, []);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const rsvp = async (ev: any, type: string) => {
    haptic.light();
    try {
      const r = await api.post(`/events/${ev.id}/rsvp`, { type });
      setEvents(es => es.map(e => e.id === ev.id ? { ...e, status: r.status, attendees_count: r.attendees } : e));
    } catch {}
  };
  const saveEvent = async (ev: any) => {
    const r = await api.post(`/events/${ev.id}/save`);
    setEvents(es => es.map(e => e.id === ev.id ? { ...e, status: r.status } : e));
  };
  const follow = async (p: any) => {
    haptic.light();
    const r = await api.post(`/people/${p.id}/follow`);
    if (r.following) {
      // Moves from discovery into the friends row straight away.
      setPeople(ps => ps.filter(x => x.id !== p.id));
      setSuggested(ss => ss.filter(x => x.id !== p.id));
      setFriends(fs => [{ ...p, following: true }, ...fs.filter(x => x.id !== p.id)]);
    } else {
      setFriends(fs => fs.filter(x => x.id !== p.id));
    }
  };
  const message = async (p: any) => {
    if (msgBusy !== null) return;
    setMsgBusy(p.id);
    try {
      const r = await api.post(`/people/${p.id}/dm`);
      router.push(`/chat/${r.id}`);
    } catch {} finally { setMsgBusy(null); }
  };
  const inquire = async (l: any) => {
    const sellerId = l.seller?.id;
    if (!sellerId || sellerId === user?.id || inqBusy !== null) return;
    setInqBusy(l.id);
    try {
      const r = await api.post(`/people/${sellerId}/dm`);
      await api.post(`/chat/${r.id}`, { body: `Hi! Is "${l.title}" still available?` }).catch(() => {});
      router.push(`/chat/${r.id}`);
    } catch {} finally { setInqBusy(null); }
  };
  const saveListing = async (l: any) => {
    const r = await api.post(`/listings/${l.id}/save`);
    setListings(ls => ls.map(x => x.id === l.id ? { ...x, saved: r.saved } : x));
    toast(r.saved ? 'Saved — find it in Plans' : 'Removed from saved');
  };

  const refreshCtl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} />;
  const searchBar = (
    <View style={styles.searchRow}>
      <Input style={{ flex: 1 }} placeholder={`Search ${tab.toLowerCase()}…`} value={q} onChangeText={setQ} onSubmitEditing={() => load(q)} returnKeyType="search" />
      <Button title="Go" small onPress={() => load(q)} />
    </View>
  );

  const eventCard = ({ item: e }: { item: any }) => (
    <Card style={styles.evCard}>
      <Pressable onPress={() => router.push(`/event/${e.id}`)} style={styles.evMedia}>
        {e.cover
          ? <Image source={{ uri: e.cover }} style={styles.evCover} />
          : <View style={[styles.evCover, styles.evCoverPh]}><Text style={{ fontSize: 44 }}>🎉</Text></View>}
        <View style={styles.catPill}><Text style={styles.catPillText}>{e.category}</Text></View>
        <SaveHeart saved={e.status === 'saved'} onPress={() => saveEvent(e)} style={styles.heartOverlay} />
      </Pressable>
      <View style={styles.evBody}>
        <Pressable onPress={() => router.push(`/event/${e.id}`)}><Text style={styles.evTitle} numberOfLines={2}>{e.title}</Text></Pressable>
        <Text style={styles.evMeta}>🗓 {e.starts_label} · {e.venue}</Text>
        <Text style={styles.evMeta}>🏫 {e.university}</Text>
        <View style={styles.evFooter}>
          <Text style={styles.goingCount}>👥 {e.attendees_count} going</Text>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Pressable onPress={() => rsvp(e, 'interested')} hitSlop={6} style={styles.interestedBtn}>
              <Text style={styles.interestedTxt}>{e.status === 'interested' ? '★ Interested' : 'Interested'}</Text>
            </Pressable>
            <Pressable onPress={() => rsvp(e, 'going')} style={[styles.joinPill, e.status === 'going' && { backgroundColor: Colors.teal }]}>
              <Text style={[styles.joinPillTxt, e.status === 'going' && { color: Colors.gold }]}>{e.status === 'going' ? 'Joined ✓' : 'Join ›'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Card>
  );

  const personCard = ({ item: p }: { item: any }) => {
    const cover = p.cover_photo || p.avatar;
    return (
      <PressableScale onPress={() => router.push(`/person/${p.id}`)}>
        <Card style={styles.splitCard}>
          <View style={styles.splitMedia}>
            {cover
              ? <Image source={{ uri: cover }} style={styles.splitImg} />
              : <View style={[styles.splitImg, styles.splitPh]}><Text style={{ fontSize: 40, color: Colors.gold, fontWeight: '800' }}>{(p.name ?? '?')[0]}</Text></View>}
          </View>
          <View style={styles.splitInfo}>
            <Text style={styles.splitName} numberOfLines={1}>{p.name}{p.is_verified ? ' ✓' : ''}</Text>
            <Text style={styles.splitDetail} numberOfLines={2}>{[p.course, p.year_of_study && `Year ${p.year_of_study}`].filter(Boolean).join(' · ')}</Text>
            {!!p.fun_fact && <Text style={styles.splitFact} numberOfLines={2}>✧ {p.fun_fact}</Text>}
            <Text style={styles.splitUni} numberOfLines={1}>{p.university}</Text>
            <Pressable onPress={() => follow(p)} style={[styles.followBtn, p.following && { backgroundColor: Colors.teal }]}>
              <Text style={[styles.followTxt, p.following && { color: Colors.gold }]}>{p.following ? 'Following' : 'Follow'}</Text>
              <Text style={[styles.followTxt, p.following && { color: Colors.gold }]}>›</Text>
            </Pressable>
          </View>
        </Card>
      </PressableScale>
    );
  };

  const listingCard = ({ item: l }: { item: any }) => (
    <PressableScale onPress={() => router.push(`/listing/${l.id}`)}>
      <Card style={styles.splitCard}>
        <View style={styles.splitMedia}>
          {l.photo
            ? <Image source={{ uri: l.photo }} style={styles.splitImg} />
            : <View style={[styles.splitImg, styles.listCoverPh]}><Text style={{ fontSize: 40 }}>🛍️</Text></View>}
          <SaveHeart saved={!!l.saved} onPress={() => saveListing(l)} style={styles.heartOverlay} size={17} />
        </View>
        <View style={styles.splitInfo}>
          <Text style={styles.splitTag}>◇ {l.category}</Text>
          <Text style={styles.splitName} numberOfLines={2}>{l.title}</Text>
          {!!l.seller?.name && <Text style={styles.splitUni} numberOfLines={1}>by {l.seller.name}</Text>}
          <View style={styles.priceRow}>
            <View style={styles.pricePill}><Text style={styles.priceText}>KSh {Number(l.price).toLocaleString()}{l.price_suffix ?? ''}</Text></View>
            <View style={{ flex: 1 }} />
            {!!l.seller?.id && l.seller.id !== user?.id && (
              <Pressable onPress={() => inquire(l)} hitSlop={8} style={styles.miniBtn}><Text style={{ fontSize: 16 }}>{inqBusy === l.id ? '…' : '💬'}</Text></Pressable>
            )}
            <View style={styles.arrowBtn}><Text style={styles.arrowTxt}>›</Text></View>
          </View>
        </View>
      </Card>
    </PressableScale>
  );

  const monthKey = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const monthLabel = (key: string) => {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
  };
  const eventMonths = [...new Set(events.map(e => monthKey(e.starts_at)).filter(Boolean) as string[])].sort();

  const data = (tab === 'Events' ? events : tab === 'People' ? people : listings)
    .filter(x => !cat || x.category === cat)
    .filter(x => tab !== 'Events' || !month || monthKey(x.starts_at) === month);
  const renderItem = tab === 'Events' ? eventCard : tab === 'People' ? personCard : listingCard;
  const titles = { Events: 'Campus Events', People: 'Discover Students', Sell: sellLabels[sellType as keyof typeof sellLabels] ?? 'Marketplace' } as const;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <Header user={user} scrollY={scrollY} seg={{ options: ['Events', 'People', 'Sell'], value: tab, onChange: (v) => { setTab(v); setCat(null); setMonth(null); } }} onBell={() => router.push('/notifications')} />
      {user && user.email_verified === false && <VerifyBanner email={user.email} />}
      <Animated.View style={{ flex: 1 }} entering={FadeInDown.duration(320)}>
      <FlatList
        data={data}
        keyExtractor={x => String(x.id)}
        renderItem={renderItem}
        refreshControl={refreshCtl}
        onScroll={(e) => scrollY.set(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 30 }}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Text style={styles.pageTitle}>{titles[tab as keyof typeof titles]}</Text>
            {tab !== 'Sell' && stories.length > 0 && (
              <View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4, paddingHorizontal: 20 }}>
                  {stories.map((s, i) => (
                    <Pressable key={s.id} onPress={() => setStoryIdx(i)} style={styles.storyCell}>
                      <View style={styles.storyRing}>
                        {s.media_type === 'image'
                          ? <Image source={{ uri: s.media }} style={styles.storyThumb} />
                          : <><Avatar uri={s.user?.avatar} name={s.user?.name ?? '?'} size={52} /><Text style={styles.storyPlay}>▶</Text></>}
                      </View>
                      <Text style={styles.storyName} numberOfLines={1}>{s.is_mine ? 'You' : (s.user?.name ?? '').split(' ')[0]}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <LinearGradient colors={[Colors.teal, 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} pointerEvents="none" style={styles.railFadeLeft} />
                <LinearGradient colors={['transparent', Colors.teal]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} pointerEvents="none" style={styles.railFadeRight} />
              </View>
            )}
            {searchBar}
            {tab === 'Sell' && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
                {SELL_TYPES.map(t => (
                  <Pressable key={t.key} onPress={() => { haptic.selection(); setSellType(t.key); setCat(null); }} style={[styles.fchip, sellType === t.key && styles.fchipOn]}>
                    <Text style={[styles.fchipText, sellType === t.key && styles.fchipTextOn]}>{t.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {(tab === 'Events' || tab === 'Sell') && (
              <View style={{ gap: 10 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
                  <Pressable onPress={() => { haptic.selection(); setCat(null); }} style={[styles.fchip, !cat && styles.fchipOn]}>
                    <Text style={[styles.fchipText, !cat && styles.fchipTextOn]}>All</Text>
                  </Pressable>
                  {(tab === 'Events' ? EVENT_CATS : catsFor(sellType)).map(c => (
                    <Pressable key={c} onPress={() => { haptic.selection(); setCat(cat === c ? null : c); }} style={[styles.fchip, cat === c && styles.fchipOn]}>
                      <Text style={[styles.fchipText, cat === c && styles.fchipTextOn]}>{c}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
                {tab === 'Events' && eventMonths.length > 1 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
                    <Pressable onPress={() => { haptic.selection(); setMonth(null); }} style={[styles.fchip, !month && styles.fchipOn]}>
                      <Text style={[styles.fchipText, !month && styles.fchipTextOn]}>All months</Text>
                    </Pressable>
                    {eventMonths.map(m => (
                      <Pressable key={m} onPress={() => { haptic.selection(); setMonth(month === m ? null : m); }} style={[styles.fchip, month === m && styles.fchipOn]}>
                        <Text style={[styles.fchipText, month === m && styles.fchipTextOn]}>{monthLabel(m)}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                <Button
                  title={tab === 'Events' ? '＋ Create event' : sellType === 'service' ? '＋ Offer a service' : sellType === 'housing' ? '＋ Post housing' : '＋ Sell an item'}
                  small kind="gold"
                  onPress={() => router.push(tab === 'Events' ? '/event/new' : `/sell/new?type=${sellType}`)}
                />
              </View>
            )}
            {tab === 'People' && suggested.length > 0 && (
              <View style={{ gap: 8, marginTop: 4 }}>
                <Text style={styles.friendsLabel}>People you may know</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 20 }}>
                  {suggested.map((p) => (
                    <Pressable key={p.id} onPress={() => router.push(`/person/${p.id}`)} style={styles.sugCard}>
                      <View style={styles.sugTop}>
                        <Avatar uri={p.avatar} name={p.name} size={46} />
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={styles.sugName}>{p.name}{p.is_verified ? ' ✓' : ''}</Text>
                          <Text numberOfLines={1} style={styles.sugCtx}>
                            {p.shared_events ? `⚡ ${p.shared_events} event${p.shared_events === 1 ? '' : 's'} in common` : p.same_campus ? '🎓 Same campus' : (p.course ?? '')}
                          </Text>
                        </View>
                      </View>
                      <Pressable onPress={() => follow(p)} style={[styles.sugFollow, p.following && { backgroundColor: Colors.teal }]}>
                        <Text style={[styles.sugFollowTxt, p.following && { color: Colors.gold }]}>{p.following ? 'Following' : 'Follow ›'}</Text>
                      </Pressable>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            {tab === 'People' && friends.length > 0 && (
              <View style={{ gap: 8, marginTop: 4 }}>
                <Text style={styles.friendsLabel}>Your people</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 20 }}>
                  {friends.map((f) => (
                    <Pressable key={f.id} onPress={() => router.push(`/person/${f.id}`)} style={styles.friendChip}>
                      <View>
                        <Avatar uri={f.avatar} name={f.name} size={58} />
                        <Pressable onPress={() => message(f)} hitSlop={6} style={styles.msgBadge}>
                          <Text style={{ fontSize: 13 }}>{msgBusy === f.id ? '…' : '💬'}</Text>
                        </Pressable>
                      </View>
                      <Text numberOfLines={1} style={styles.friendName}>{f.name.split(' ')[0]}</Text>
                      {!!f.fun_fact && (
                        <Text numberOfLines={2} style={styles.friendFact}>“{f.fun_fact}”</Text>
                      )}
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={booted
          ? <Empty text={`No ${tab.toLowerCase()} here yet${tab === 'Events' ? ' — create the first one!' : '.'}`}
              cta={tab === 'Events' ? { label: '＋ Create the first event', onPress: () => router.push('/event/new') } : undefined} />
          : <FeedSkeleton />}
      />
      </Animated.View>
      {storyIdx !== null && (
        <StoryViewerModal
          stories={stories} index={storyIdx}
          onClose={() => setStoryIdx(null)} onNav={setStoryIdx}
          onDeleted={(id) => setStories(ss => ss.filter(x => x.id !== id))}
          onViewed={(id, n) => setStories(ss => ss.map(x => x.id === id ? { ...x, views_count: n, viewed: true } : x))}
        />
      )}
      {toastNode}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  pageTitle: { color: Colors.cream, fontSize: 24, fontWeight: '800', marginTop: 4 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  fchip: { backgroundColor: 'rgba(247,244,232,0.14)', borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'rgba(247,244,232,0.25)' },
  fchipOn: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  fchipText: { color: Colors.cream, fontSize: 12.5, fontWeight: '700' },
  fchipTextOn: { color: Colors.tealDeep },
  evCard: { padding: 0, overflow: 'hidden', ...Shadows.card, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(26,46,44,0.06)' },
  evMedia: { position: 'relative' },
  evCover: { width: '100%', height: 190, backgroundColor: Colors.tealLight },
  listCoverPh: { backgroundColor: '#7a5c00', alignItems: 'center', justifyContent: 'center' },
  heartOverlay: { position: 'absolute', right: 10, top: 10, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  evBody: { padding: 10, paddingHorizontal: 14, paddingBottom: 14, gap: 4 },
  evTitle: { fontSize: 20, fontWeight: '800', color: Colors.ink },
  evMeta: { fontSize: 14, color: '#1c2926', fontWeight: '600' },
  evFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  goingCount: { fontSize: 14, fontWeight: '700', color: '#1c2926' },
  interestedBtn: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: Radius.pill, borderWidth: 1, borderColor: 'rgba(26,46,44,0.2)' },
  interestedTxt: { fontSize: 12, fontWeight: '800', color: 'rgba(26,46,44,0.7)' },
  joinPill: { backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingVertical: 9, paddingHorizontal: 20, minWidth: 96, alignItems: 'center', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)' },
  joinPillTxt: { color: Colors.tealDeep, fontWeight: '800', fontSize: 15 },
  splitCard: { padding: 10, flexDirection: 'row', gap: 10, minHeight: 200, maxHeight: 240, ...Shadows.card, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(26,46,44,0.06)' },
  splitMedia: { width: '46%', height: 180, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.tealLight },
  splitImg: { width: '100%', height: '100%' },
  splitPh: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.teal },
  splitInfo: { flex: 1, paddingVertical: 4, paddingRight: 4, gap: 4 },
  splitTag: { fontSize: 15, fontWeight: '700', color: 'rgba(26,46,44,0.55)' },
  splitName: { fontSize: 19, fontWeight: '800', color: Colors.ink, lineHeight: 22 },
  splitDetail: { fontSize: 13.5, fontWeight: '600', color: '#1c2926', lineHeight: 17 },
  splitFact: { fontSize: 12, fontStyle: 'italic', color: 'rgba(26,46,44,0.6)', fontWeight: '600' },
  splitUni: { fontSize: 12, fontWeight: '600', color: 'rgba(26,46,44,0.5)' },
  followBtn: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingVertical: 9, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)' },
  followTxt: { color: Colors.tealDeep, fontWeight: '800', fontSize: 15 },
  priceRow: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrowBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#ffe18a', alignItems: 'center', justifyContent: 'center' },
  arrowTxt: { fontSize: 20, fontWeight: '800', color: '#8a6d00' },
  miniBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(11,61,58,0.07)', alignItems: 'center', justifyContent: 'center' },
  evCoverPh: { alignItems: 'center', justifyContent: 'center' },
  catPill: { position: 'absolute', top: 10, left: 10, backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  catPillText: { color: Colors.tealDeep, fontSize: 11, fontWeight: '800' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontSize: 15.5, fontWeight: '800', color: Colors.ink },
  rowSub: { fontSize: 12.5, color: 'rgba(26,46,44,0.65)', fontWeight: '600' },
  rowSubDim: { fontSize: 12, color: 'rgba(26,46,44,0.45)', fontWeight: '600' },
  thumb: { width: 56, height: 56, borderRadius: Radius.md, backgroundColor: Colors.tealLight },
  pricePill: { backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4, ...Shadows.glowGold },
  priceText: { color: Colors.tealDeep, fontWeight: '800', fontSize: 12.5, fontVariant: ['tabular-nums'] },
  storyCell: { alignItems: 'center', gap: 4, width: 64 },
  storyRing: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, borderColor: Colors.gold, padding: 3, backgroundColor: Colors.cream, overflow: 'hidden' },
  storyThumb: { width: '100%', height: '100%', borderRadius: 27 },
  storyPlay: { position: 'absolute', color: '#fff', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  storyName: { fontSize: 11, fontWeight: '700', color: Colors.cream },
  friendsLabel: { color: 'rgba(247,244,232,0.55)', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.2 },
  railFadeLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 28 },
  railFadeRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 28 },
  friendChip: { alignItems: 'center', gap: 4, width: 104 },
  friendName: { fontSize: 12, fontWeight: '700', color: Colors.cream, textAlign: 'center' },
  friendFact: { fontSize: 10, fontStyle: 'italic', color: 'rgba(247,244,232,0.6)', textAlign: 'center' },
  rowFunFact: { fontSize: 11.5, fontStyle: 'italic', color: 'rgba(26,46,44,0.55)', fontWeight: '600' },
  msgBadge: {
    position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12,
    backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: Colors.teal,
  },
  sugCard: {
    width: 216, backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 10,
    gap: 8, shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  sugTop: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  sugName: { fontSize: 13.5, fontWeight: '800', color: Colors.ink },
  sugCtx: { fontSize: 11, fontWeight: '600', color: 'rgba(26,46,44,0.6)', marginTop: 1 },
  sugFollow: {
    alignSelf: 'flex-start', backgroundColor: Colors.gold, borderRadius: Radius.pill,
    paddingHorizontal: 14, paddingVertical: 6,
  },
  sugFollowTxt: { fontSize: 12, fontWeight: '800', color: Colors.tealDeep },
});
