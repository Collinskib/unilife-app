import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useRef, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, FadeInRight, FadeOut, FadeOutLeft, useAnimatedScrollHandler, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { cachePrune, cacheRead, cacheWrite } from '@/lib/cache';
import { useCampus } from '@/lib/campus';
import { Avatar, Button, Card, Empty, FeedSkeleton, Header, SaveHeart, useToast, VerifyBanner } from '@/components/ui';
import { haptic, PressableScale, EASE_OUT, SPRING_SNAP } from '@/components/motion';
import { MediaSlideshow } from '@/components/MediaSlideshow';
import { EdgeFadeScroll, FilterFab, GlassSearchBar, InterestTags, PeopleFilterSheet, PeopleModeTabs, PresenceDot, WaveButton, type PeopleTabKey } from '@/components/PeopleDiscovery';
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
const HEADER_INSETS_KEY = 'unilife.header-insets.v5';

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const { show: toast, node: toastNode } = useToast();
  const params = useLocalSearchParams<{ seg?: string; sell?: string; cat?: string }>();
  const initialSeg = Array.isArray(params.seg) ? params.seg[0] : params.seg;
  const normalizedInitialSeg = initialSeg?.toLowerCase();
  const [tab, setTab] = useState(normalizedInitialSeg === 'people' ? 'People' : normalizedInitialSeg === 'sell' ? 'Sell' : 'Events');
  const [peopleTab, setPeopleTab] = useState<PeopleTabKey>('discover');
  const [sellType, setSellType] = useState<string>('product');
  const [cat, setCat] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [events, setEvents] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]);
  const [suggested, setSuggested] = useState<any[]>([]);
  const [friends, setFriends] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [booted, setBooted] = useState(false);
  const [msgBusy, setMsgBusy] = useState<number | null>(null);
  const [inqBusy, setInqBusy] = useState<number | null>(null);
  const [waveBusy, setWaveBusy] = useState<number | null>(null);
  const [wavedIds, setWavedIds] = useState<number[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [headerInsets, setHeaderInsets] = useState<Record<string, number>>({});
  const [headerInsetsLoaded, setHeaderInsetsLoaded] = useState(false);
  const [courseFilter, setCourseFilter] = useState('');
  const [yearFilter, setYearFilter] = useState<string | null>(null);
  const scrollY = useSharedValue(0);
  const listRef = useRef<FlatList<any>>(null);
  const reducedMotion = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const fabProgress = useSharedValue(1);
  const previousScrollY = useSharedValue(0);
  const campus = useCampus();
  const headerInset = headerInsets[tab] ?? (tab === 'People' ? 300 : 150);
  const lastDeepLinkKey = useRef<string | null>(null);

  React.useEffect(() => {
    let active = true;
    AsyncStorage.getItem(HEADER_INSETS_KEY).then(raw => {
      if (!active) return;
      if (raw) {
        try {
          const saved = JSON.parse(raw);
          if (saved && typeof saved === 'object') setHeaderInsets(prev => ({ ...saved, ...prev }));
        } catch {}
      }
      setHeaderInsetsLoaded(true);
    }).catch(() => setHeaderInsetsLoaded(true));
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    if (headerInsetsLoaded) {
      AsyncStorage.setItem(HEADER_INSETS_KEY, JSON.stringify(headerInsets)).catch(() => {});
    }
  }, [headerInsets, headerInsetsLoaded]);

  const resetScrollChrome = useCallback(() => {
    scrollY.set(0);
    previousScrollY.set(0);
    fabProgress.set(1);
  }, [scrollY, previousScrollY, fabProgress]);

  // Deep links from the side menu: ?seg=People, ?seg=Sell&sell=housing, ?cat=…
  useFocusEffect(useCallback(() => {
    const rawSeg = Array.isArray(params.seg) ? params.seg[0] : params.seg;
    const normalized = rawSeg?.toLowerCase();
    const nextTab = normalized === 'events' ? 'Events' : normalized === 'people' ? 'People' : normalized === 'sell' ? 'Sell' : null;
    const deepLinkKey = JSON.stringify([params.seg ?? null, params.sell ?? null, params.cat ?? null]);
    if (nextTab && deepLinkKey !== lastDeepLinkKey.current) {
      lastDeepLinkKey.current = deepLinkKey;
      setTab(nextTab);
      if (nextTab === 'People') setPeopleTab('discover');
      setCat(null); setMonth(null);
      resetScrollChrome();
      if (params.sell) setSellType(params.sell);
      if (params.cat) setCat(params.cat);
    }
  }, [params.seg, params.sell, params.cat, resetScrollChrome]));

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
      if (courseFilter) peopleQs.set('course', courseFilter);
      if (yearFilter) peopleQs.set('year', yearFilter);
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
      const [ev, pe, li, fr, sg] = await Promise.all([
        api.get(evPath), api.get(`/people${peQs}`), api.get(liPath), api.get('/me/following'), api.get('/people?suggest=1'),
      ]);
      cacheWrite(evPath, ev); cacheWrite(liPath, li);
      setEvents(ev); setPeople(pe); setListings(li); setFriends(fr); setSuggested(sg ?? []);
    } catch {}
    finally { setBooted(true); }
  }, [q, campus.id, sellType, courseFilter, yearFilter]);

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
  const wave = async (p: any) => {
    if (waveBusy !== null || wavedIds.includes(p.id)) return;
    haptic.light();
    setWaveBusy(p.id);
    try {
      const r = await api.post(`/people/${p.id}/dm`);
      await api.post(`/chat/${r.id}`, { body: '👋' });
      setWavedIds(ids => [...new Set([...ids, p.id])]);
      toast(`Wave sent to ${String(p.name ?? 'them').split(' ')[0]}`);
    } catch {
      toast('Could not send the wave — try again.');
    } finally { setWaveBusy(null); }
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

  const refreshCtl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.gold} colors={[Colors.gold]} progressBackgroundColor={Colors.tealDeep} />;
  const clearSearch = () => { setQ(''); load(''); };
  const searchBar = (
    <GlassSearchBar
      placeholder={`Search ${tab.toLowerCase()}…`}
      value={q}
      onChange={setQ}
      onSubmit={() => load(q)}
      onClear={clearSearch}
    />
  );
  const peopleModeTabs = () => (
    <PeopleModeTabs
      value={peopleTab}
      onChange={(value) => { setPeopleTab(value); resetScrollChrome(); }}
      onReselect={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
    />
  );
  const peopleCollapsibleChrome = (
    <View style={{ gap: 10 }}>
      <Text style={styles.pageTitle}>People</Text>
      {searchBar}
    </View>
  );
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      scrollY.set(y);
      if (y > previousScrollY.get() + 6 && y > 56) {
        fabProgress.set(withTiming(0, { duration: 180, easing: EASE_OUT }));
      } else if (y < previousScrollY.get() - 6 || y < 56) {
        fabProgress.set(withSpring(1, SPRING_SNAP));
      }
      previousScrollY.set(y);
    },
  });
  const eventCard = ({ item: e }: { item: any }) => (
    <Card style={styles.evCard}>
      <Pressable onPress={() => router.push(`/event/${e.id}`)} style={styles.evMedia}>
        {(e.cover_video || e.cover || (e.images ?? []).length)
          ? <MediaSlideshow images={e.images ?? [e.cover]} video={e.cover_video} style={styles.evCover} />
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

  const personCard = ({ item: p, index }: { item: any; index: number }) => (
    <Animated.View entering={FadeInDown.delay(reducedMotion ? 0 : 120 + Math.min(index, 7) * 45).duration(reducedMotion ? 0 : 300)}>
      <PressableScale onPress={() => router.push(`/person/${p.id}`)}>
        <Card style={styles.personCard}>
          <View style={styles.discoverAvatarWrap}>
            <Avatar uri={p.avatar} name={p.name} size={80} ring />
            {!!p.online && <PresenceDot style={styles.discoverPresence} />}
          </View>
          <View style={styles.discoverBody}>
            <View style={styles.discoverCopy}>
              <Text style={styles.discoverName} numberOfLines={2}>{p.name}{p.is_verified ? ' ✓' : ''}</Text>
              <Text style={styles.discoverDetail} numberOfLines={2}>
                🎓 {[p.course, p.year_of_study && `Year ${p.year_of_study}`].filter(Boolean).join(' · ') || 'Student'}
              </Text>
              {!!p.university && <Text style={styles.discoverUni} numberOfLines={1}>🏛️ {p.university}</Text>}
              <InterestTags value={p.interests} compact limit={3} />
              {(!!p.shared_events || !!p.same_campus) && (
                <Text style={styles.discoverContext} numberOfLines={1}>
                  {p.shared_events ? `⚡ ${p.shared_events} event${p.shared_events === 1 ? '' : 's'} in common` : '🎓 Same campus'}
                </Text>
              )}
            </View>
            <View style={styles.discoverActions}>
              <Pressable onPress={() => follow(p)} style={[styles.connectPill, p.following && styles.connectPillOn]} hitSlop={6}>
                <Text style={[styles.connectPillText, p.following && styles.connectPillTextOn]}>{p.following ? 'Connected' : 'Connect'}</Text>
              </Pressable>
            </View>
          </View>
        </Card>
      </PressableScale>
    </Animated.View>
  );


  const listingCard = ({ item: l }: { item: any }) => (
    <PressableScale onPress={() => router.push(`/listing/${l.id}`)}>
      <Card style={styles.splitCard}>
        <View style={styles.splitMedia}>
          {(l.cover_video || l.photo || (l.images ?? []).length)
            ? <MediaSlideshow images={l.images ?? [l.photo]} video={l.cover_video} style={styles.splitImg} />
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

  const horizontalPadding = 16;
  const networkColumns = screenWidth >= 640 ? 4 : 3;
  const networkGap = 12;
  const networkItemWidth = Math.floor((screenWidth - horizontalPadding * 2 - networkGap * (networkColumns - 1)) / networkColumns);
  const suggestionWidth = Math.min(280, screenWidth * 0.75);

  const suggestionCard = (p: any, index: number) => {
    const cover = p.cover_photo || p.avatar;
    return (
      <Animated.View key={p.id} entering={FadeInDown.delay(reducedMotion ? 0 : 90 + Math.min(index, 5) * 55).duration(reducedMotion ? 0 : 280)} style={[styles.sugCard, { width: suggestionWidth }]}>
        <PressableScale onPress={() => router.push(`/person/${p.id}`)} style={styles.sugPressable}>
          <View style={styles.sugHero}>
            {cover
              ? <Image source={{ uri: cover }} style={styles.sugHeroImg} resizeMode="cover" />
              : (
                <LinearGradient colors={[Colors.tealLight, Colors.teal, Colors.tealDeep]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={[styles.sugHeroImg, styles.sugHeroPh]}>
                  <View style={styles.sugInitialOrb}><Text style={styles.sugHeroInitial}>{(p.name ?? '?')[0]}</Text></View>
                </LinearGradient>
              )}
            {!!p.online && <PresenceDot style={styles.sugPresence} />}
          </View>
          <View style={styles.sugBody}>
            <Text numberOfLines={1} style={styles.sugName}>{p.name}{p.is_verified ? ' ✓' : ''}</Text>
            <Text numberOfLines={1} style={styles.sugCtx}>
              {p.shared_events ? `⚡ ${p.shared_events} event${p.shared_events === 1 ? '' : 's'} in common` : p.same_campus ? '🎓 Same campus' : (p.course ?? 'New on UniLife')}
            </Text>
            {(!!p.course || !!p.university) && (
              <Text numberOfLines={1} style={styles.sugSub}>{[p.course, p.university].filter(Boolean).join(' · ')}</Text>
            )}
            {!!p.fun_fact && <Text numberOfLines={2} style={styles.sugFact}>“{p.fun_fact}”</Text>}
            <View style={{ minHeight: 22 }}><InterestTags value={p.interests} compact limit={2} /></View>
            <View style={styles.sugActions}>
              <Pressable onPress={() => follow(p)} style={[styles.sugFollow, p.following && styles.sugFollowOn]} hitSlop={6}>
                <Text style={[styles.sugFollowTxt, p.following && styles.sugFollowTxtOn]}>{p.following ? 'Following' : 'Follow ›'}</Text>
              </Pressable>
              <WaveButton compact sent={wavedIds.includes(p.id)} busy={waveBusy === p.id} onPress={() => wave(p)} />
            </View>
          </View>
        </PressableScale>
      </Animated.View>
    );
  };

  const suggestionsShelf = (
    <Animated.View entering={FadeInDown.delay(reducedMotion ? 0 : 80).duration(reducedMotion ? 0 : 280)} style={styles.suggestionShelf}>
      <EdgeFadeScroll showLeftFade={false} contentContainerStyle={{ gap: 14, paddingRight: 44, alignItems: 'flex-start' }}>
        {suggested.map((p, index) => suggestionCard(p, index))}
      </EdgeFadeScroll>
    </Animated.View>
  );

  const networkCard = ({ item: f, index }: { item: any; index: number }) => (
    <Animated.View entering={FadeInDown.delay(reducedMotion ? 0 : 70 + Math.min(index, 8) * 35).duration(reducedMotion ? 0 : 260)} style={[styles.networkCard, { width: networkItemWidth }]}>
      <PressableScale onPress={() => router.push(`/person/${f.id}`)} style={styles.networkPressable}>
        <View style={styles.networkAvatarWrap}>
          <Avatar uri={f.avatar} name={f.name} size={Math.min(76, Math.max(62, networkItemWidth * 0.62))} ring />
          {!!f.online && <PresenceDot style={styles.networkPresence} />}
          <Pressable onPress={() => message(f)} hitSlop={8} style={styles.networkMsgBadge} accessibilityLabel={`Message ${f.name}`}>
            <Text style={styles.networkMsgText}>{msgBusy === f.id ? '…' : '💬'}</Text>
          </Pressable>
        </View>
        <Text numberOfLines={1} style={styles.networkName}>{f.name}</Text>
      </PressableScale>
    </Animated.View>
  );

  const topLevelData = tab === 'Events' ? events : tab === 'People' ? people : listings;
  const peopleData = peopleTab === 'discover'
    ? people
    : peopleTab === 'suggestions'
      ? (suggested.length ? [{ id: 'suggestions-shelf' }] : [])
      : friends;
  const data = (tab === 'People' ? peopleData : topLevelData)
    .filter(x => !cat || x.category === cat)
    .filter(x => tab !== 'Events' || !month || monthKey(x.starts_at) === month);
  const renderItem = (info: { item: any; index: number }) => {
    if (tab === 'Events') return eventCard(info);
    if (tab === 'Sell') return listingCard(info);
    if (peopleTab === 'suggestions') return suggestionsShelf;
    if (peopleTab === 'network') return networkCard(info);
    return personCard(info);
  };
  const titles = { Events: 'Campus Events', People: 'People', Sell: sellLabels[sellType as keyof typeof sellLabels] ?? 'Marketplace' } as const;
  const isNetworkGrid = tab === 'People' && peopleTab === 'network';
  const contentKey = `${tab}-${tab === 'People' ? peopleTab : 'feed'}-${isNetworkGrid ? networkColumns : 1}`;
  const contentEnter = reducedMotion || tab !== 'People' ? FadeIn.duration(reducedMotion ? 0 : 160) : FadeInRight.duration(300);
  const contentExit = reducedMotion || tab !== 'People' ? FadeOut.duration(reducedMotion ? 0 : 120) : FadeOutLeft.duration(200);
  const emptyText = tab === 'People'
    ? peopleTab === 'discover'
      ? 'No students match discovery yet.'
      : peopleTab === 'suggestions'
        ? 'No suggestions right now — join an event and check back.'
        : 'Your network is empty — connect with someone to start it.'
    : `No ${tab.toLowerCase()} here yet${tab === 'Events' ? ' — create the first one!' : '.'}`;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {user && user.email_verified === false && <VerifyBanner email={user.email} />}
      <Animated.View style={{ flex: 1 }} entering={FadeInDown.duration(320)}>
      <View style={{ flex: 1 }}>
      {headerInsetsLoaded && headerInsets[tab] !== undefined && (
      <Animated.View key={contentKey} style={StyleSheet.absoluteFill} entering={contentEnter} exiting={contentExit}>
      <Animated.FlatList
        ref={listRef as any}
        style={{ flex: 1 }}
        data={data}
        keyExtractor={x => String(x.id)}
        renderItem={renderItem}
        refreshControl={refreshCtl}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        numColumns={isNetworkGrid ? networkColumns : 1}
        columnWrapperStyle={isNetworkGrid ? { gap: networkGap, justifyContent: 'flex-start' } : undefined}
        contentContainerStyle={{ paddingHorizontal: horizontalPadding, paddingTop: headerInset + (tab === 'People' ? 12 : 0), gap: 12, paddingBottom: tab === 'People' ? 112 : 30 }}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            {tab !== 'People' && (
              <>
                <Animated.View entering={FadeInDown.duration(reducedMotion ? 0 : 260)}>
                  <Text style={styles.pageTitle}>{titles[tab as keyof typeof titles]}</Text>
                </Animated.View>
                <Animated.View entering={FadeInDown.delay(reducedMotion ? 0 : 50).duration(reducedMotion ? 0 : 260)}>
                  {searchBar}
                </Animated.View>
              </>
            )}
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
          </View>
        }
        ListEmptyComponent={booted
          ? <Empty text={emptyText}
              cta={tab === 'Events' ? { label: '＋ Create the first event', onPress: () => router.push('/event/new') } : undefined} />
          : <FeedSkeleton />}
      />
      </Animated.View>
      )}
      </View>
      <View
        pointerEvents="box-none"
        style={styles.headerOverlay}
        onLayout={(e) => {
          const height = e.nativeEvent.layout.height;
          if (height > 100 && scrollY.get() < 1) {
            setHeaderInsets(prev => {
              const existing = prev[tab];
              return existing !== undefined && Math.abs(existing - height) < 1
                ? prev
                : { ...prev, [tab]: height };
            });
          }
        }}
      >
        <Header
          user={user}
          scrollY={scrollY}
          collapsible={tab === 'People' ? peopleCollapsibleChrome : undefined}
          floating={tab === 'People' ? peopleModeTabs() : undefined}
          seg={{
            options: ['Events', 'People', 'Sell'],
            value: tab,
            onChange: (v) => {
              setTab(v);
              if (v === 'People') setPeopleTab('discover');
              setCat(null); setMonth(null);
              resetScrollChrome();
            },
          }}
          onBell={() => router.push('/notifications')}
        />
      </View>
      </Animated.View>
      {tab === 'People' && <FilterFab onPress={() => { haptic.light(); setFilterOpen(true); }} progress={fabProgress} />}
      <PeopleFilterSheet
        key={String(filterOpen)}
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        course={courseFilter}
        setCourse={setCourseFilter}
        year={yearFilter}
        setYear={setYearFilter}
        onApply={() => setFilterOpen(false)}
        onReset={() => setFilterOpen(false)}
      />
      {toastNode}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  headerOverlay: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10 },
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
  heartOverlay: { position: 'absolute', right: 10, top: 10, padding: 6 },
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
  personCard: {
    width: '100%', padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12,
    ...Shadows.card, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(26,46,44,0.06)',
  },
  discoverAvatarWrap: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  discoverPresence: { position: 'absolute', right: 1, bottom: 5 },
  discoverBody: { flex: 1, flexShrink: 1, minWidth: 0, gap: 8 },
  discoverCopy: { flexShrink: 1, gap: 4 },
  discoverName: { fontSize: 17, fontWeight: '900', color: Colors.ink, lineHeight: 20, flexShrink: 1 },
  discoverDetail: { fontSize: 12.5, fontWeight: '700', color: '#1c2926', lineHeight: 16, flexShrink: 1 },
  discoverUni: { fontSize: 11.5, fontWeight: '600', color: 'rgba(26,46,44,0.56)' },
  discoverContext: { fontSize: 10.5, fontWeight: '800', color: 'rgba(11,61,58,0.68)', marginTop: 1 },
  discoverActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  connectPill: {
    minWidth: 92, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold,
    borderRadius: Radius.pill, paddingVertical: 8, paddingHorizontal: 15,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)', ...Shadows.glowGold,
  },
  connectPillOn: { backgroundColor: Colors.teal },
  connectPillText: { color: Colors.tealDeep, fontWeight: '900', fontSize: 12.5 },
  connectPillTextOn: { color: Colors.gold },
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
  suggestionShelf: { minHeight: 338, justifyContent: 'flex-start' },
  sugCard: {
    backgroundColor: Colors.cream, borderRadius: 24, overflow: 'hidden', minHeight: 320,
    shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 7 }, elevation: 5,
  },
  sugPressable: { flex: 1 },
  sugHero: { height: 148, backgroundColor: Colors.teal, overflow: 'hidden' },
  sugHeroImg: { width: '100%', height: '100%' },
  sugHeroPh: { alignItems: 'center', justifyContent: 'center' },
  sugInitialOrb: {
    width: 86, height: 86, borderRadius: 43, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(245,184,0,0.12)', borderWidth: 1.5, borderColor: 'rgba(245,184,0,0.55)',
    shadowColor: Colors.gold, shadowOpacity: 0.24, shadowRadius: 18, shadowOffset: { width: 0, height: 0 },
  },
  sugHeroInitial: { fontSize: 40, color: Colors.gold, fontWeight: '900' },
  sugPresence: { position: 'absolute', right: 12, bottom: 12 },
  sugBody: { flex: 1, padding: 12, gap: 7 },
  sugActions: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 'auto' },
  sugName: { fontSize: 15.5, fontWeight: '900', color: Colors.ink },
  sugCtx: { fontSize: 11.5, fontWeight: '700', color: 'rgba(26,46,44,0.62)', marginTop: -3 },
  sugSub: { fontSize: 10.5, fontWeight: '700', color: 'rgba(26,46,44,0.48)' },
  sugFact: { fontSize: 11, lineHeight: 15, fontStyle: 'italic', fontWeight: '600', color: 'rgba(26,46,44,0.58)' },
  sugFollow: {
    flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold, borderRadius: Radius.pill,
    paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)',
  },
  sugFollowOn: { backgroundColor: Colors.teal },
  sugFollowTxt: { fontSize: 12, fontWeight: '900', color: Colors.tealDeep },
  sugFollowTxtOn: { color: Colors.gold },
  networkCard: { alignItems: 'center', marginBottom: 2 },
  networkPressable: { alignItems: 'center', width: '100%', gap: 7, paddingVertical: 5 },
  networkAvatarWrap: { width: 82, height: 82, alignItems: 'center', justifyContent: 'center' },
  networkPresence: { position: 'absolute', left: 3, top: 7 },
  networkName: { width: '100%', fontSize: 12, fontWeight: '800', color: Colors.cream, textAlign: 'center' },
  networkMsgBadge: {
    position: 'absolute', right: -1, bottom: 1, width: 27, height: 27, borderRadius: 14,
    backgroundColor: Colors.cream, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: Colors.gold, shadowColor: '#000', shadowOpacity: 0.16,
    shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  networkMsgText: { fontSize: 12, color: Colors.tealDeep },
});
