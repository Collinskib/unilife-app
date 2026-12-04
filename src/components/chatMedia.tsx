import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEventListener } from 'expo';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api, fetchViewOnce } from '../lib/api';
import { showAlert } from '../lib/alert';
import { Colors } from '../constants/theme';

// Shared message media surface for 1:1 (chat/[id]) and event group chats
// (event-chat/[id]): audio/video/file bubbles, the staging trimmer and view-once.

export type MediaMsg = {
  id: number; mine?: boolean;
  attachment?: string | null; attachment_name?: string | null; attachment_kind?: string | null;
  view_once?: boolean; consumed_at?: string | null;
  trim_start?: number | null; trim_end?: number | null;
};

export type Staged = {
  uri: string; name: string; mime: string;
  kind: 'image' | 'audio' | 'video' | 'file';
  trimStart?: number; trimEnd?: number;
};

const VO_LABEL: Record<string, string> = { audio: 'voice note', video: 'video', image: 'photo' };

export const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Deterministic fake-waveform heights per message.
function wave(seed: number): number[] {
  const out: number[] = [];
  let x = seed || 1;
  for (let i = 0; i < 26; i++) { x = (x * 1103515245 + 12345) % 2147483648; out.push(0.25 + (x % 1000) / 1400); }
  return out;
}

export function AudioBubble({ uri, mine, seed }: { uri: string; mine: boolean; seed: number }) {
  const player = useAudioPlayer(uri);
  const st = useAudioPlayerStatus(player);
  const bars = useMemo(() => wave(seed), [seed]);
  const dur = st.duration || 0;
  const pos = st.playing || st.currentTime > 0 ? st.currentTime : 0;
  const toggle = () => {
    if (st.playing) player.pause();
    else { if (pos >= dur - 0.2) player.seekTo(0); player.play(); }
  };
  const fg = mine ? '#fff' : Colors.teal;
  const dim = mine ? 'rgba(255,255,255,.35)' : 'rgba(26,46,44,.22)';
  return (
    <Pressable onPress={toggle} style={b.audio}>
      <View style={[b.audioBtn, mine ? b.audioBtnMine : b.audioBtnTheirs]}>
        <Text style={{ color: '#fff', fontSize: 13, marginLeft: st.playing ? 0 : 2 }}>{st.playing ? '⏸' : '▶'}</Text>
      </View>
      <View style={b.bars}>
        {bars.map((h, i) => {
          const played = dur > 0 && i / bars.length <= pos / dur;
          return <View key={i} style={[b.bar, { height: 4 + h * 18, backgroundColor: played ? fg : dim }]} />;
        })}
      </View>
      <Text style={[b.dur, mine ? { color: 'rgba(255,255,255,.75)' } : { color: Colors.muted }]}>
        {fmtSecs(st.playing || pos > 0 ? pos : dur)}
      </Text>
    </Pressable>
  );
}

export function VideoBubble({ uri, trimStart, trimEnd }: { uri: string; trimStart?: number | null; trimEnd?: number | null }) {
  const player = useVideoPlayer(uri, (p) => {
    p.timeUpdateEventInterval = 0.25;
    if (trimStart) p.currentTime = trimStart;
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    // eslint-disable-next-line react-hooks/immutability -- player control is by mutation
    if (trimEnd && currentTime >= trimEnd) { player.pause(); player.currentTime = trimStart ?? 0; }
  });
  return <VideoView player={player} style={b.video} contentFit="cover" nativeControls />;
}

// Dual-thumb range picker used to trim a staged video (seconds).
function TrimBar({ duration, start, end, onChange }: {
  duration: number; start: number; end: number; onChange: (s: number, e: number) => void;
}) {
  const [w, setW] = useState(0);
  const MIN = 0.5;
  // Fresh responders each render → closures always see current props.
  const mk = (which: 's' | 'e') => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_ev, g) => {
      const dt = (g.dx / Math.max(w, 1)) * duration;
      if (which === 's') onChange(Math.max(0, Math.min(start + dt, end - MIN)), end);
      else onChange(start, Math.min(duration, Math.max(end + dt, start + MIN)));
    },
  });
  const sPan = mk('s');
  const ePan = mk('e');
  const pct = (t: number) => `${(t / Math.max(duration, 0.001)) * 100}%`;
  return (
    <View style={{ marginTop: 8 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View style={tb.track}>
        <View style={[tb.sel, { left: pct(start) as any, width: `${((end - start) / Math.max(duration, 0.001)) * 100}%` as any }]} />
        <View {...sPan.panHandlers} style={[tb.thumb, { left: pct(start) as any }]} />
        <View {...ePan.panHandlers} style={[tb.thumb, { right: `${100 - (end / Math.max(duration, 0.001)) * 100}%` as any }]} />
      </View>
      <Text style={tb.lbl}>✂ {fmtSecs(start)} – {fmtSecs(end)} of {fmtSecs(duration)}</Text>
    </View>
  );
}

// Staged video: preview + trim range picker; reports duration up on load.
export function StageVideo({ att, onTrim }: { att: Staged; onTrim: (s: number, e: number) => void }) {
  const player = useVideoPlayer(att.uri);
  const [dur, setDur] = useState(0);
  useEventListener(player, 'statusChange', () => {
    if (!dur && player.duration > 0) { setDur(player.duration); onTrim(0, player.duration); }
  });
  return (
    <View>
      <VideoView player={player} style={b.video} contentFit="cover" />
      {dur > 0 && (
        <TrimBar duration={dur} start={att.trimStart ?? 0} end={att.trimEnd ?? dur} onChange={onTrim} />
      )}
    </View>
  );
}

// First http(s) URL in a message body, trailing punctuation stripped.
export function firstUrl(text?: string | null): string | null {
  const m = (text ?? '').match(/https?:\/\/[^\s)\]>"']+/i);
  return m ? m[0].replace(/[.,;:!?)\]}>"']+$/, '') : null;
}

type LinkMeta = { url?: string; title: string; description?: string | null; image?: string | null; site?: string | null };
const linkCache = new Map<string, LinkMeta | null>();

// WhatsApp-style link preview card: fetches OG metadata once per URL via the
// backend proxy, renders title/description/thumb, tap opens the link.
export function LinkPreview({ url, mine }: { url: string; mine: boolean }) {
  const [meta, setMeta] = useState<LinkMeta | null | undefined>(() => linkCache.get(url));
  useEffect(() => {
    if (linkCache.has(url)) return;
    let live = true;
    api.get(`/link-preview?url=${encodeURIComponent(url)}`)
      .then((d) => { linkCache.set(url, d?.title ? d : null); if (live) setMeta(d?.title ? d : null); })
      .catch(() => { linkCache.set(url, null); if (live) setMeta(null); });
    return () => { live = false; };
  }, [url]);
  if (!meta) return null;
  const fg = mine ? '#fff' : Colors.ink;
  const sub = mine ? 'rgba(255,255,255,.75)' : Colors.muted;
  return (
    <Pressable onPress={() => Linking.openURL(meta.url ?? url).catch(() => {})}
      style={[lp.card, mine ? lp.cardMine : lp.cardTheirs]}>
      {meta.image ? <Image source={{ uri: meta.image }} style={lp.img} resizeMode="cover" /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={[lp.title, { color: fg }]}>{meta.title}</Text>
        {!!meta.description && <Text numberOfLines={2} style={[lp.desc, { color: sub }]}>{meta.description}</Text>}
        <Text numberOfLines={1} style={[lp.site, { color: sub }]}>{meta.site ?? url.replace(/^https?:\/\//, '')}</Text>
      </View>
    </Pressable>
  );
}

const lp = StyleSheet.create({
  card: {
    flexDirection: 'row', gap: 8, borderRadius: 10, overflow: 'hidden',
    marginTop: 5, marginBottom: 2, borderWidth: 1,
  },
  cardMine: { backgroundColor: 'rgba(0,0,0,.18)', borderColor: 'rgba(0,0,0,.12)' },
  cardTheirs: { backgroundColor: 'rgba(26,46,44,0.05)', borderColor: 'rgba(26,46,44,0.10)' },
  img: { width: 64, height: 64, backgroundColor: 'rgba(26,46,44,0.08)' },
  title: { fontSize: 13.5, fontWeight: '700' },
  desc: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  site: { fontSize: 11, marginTop: 3, textTransform: 'lowercase' },
});

// View-once chip: tap → stream once via the gated route → show inline.
export function ViewOnceBubble({ m, opened, onOpened }: {
  m: MediaMsg; opened?: boolean; onOpened: (id: number, uri: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const label = `View once ${VO_LABEL[m.attachment_kind ?? 'image'] ?? 'media'}`;
  if (opened || m.consumed_at) return <Text style={b.onceOpened}>✓ {label} — opened</Text>;
  if (m.mine) return <Text style={b.onceMine}>🔥 {label}</Text>;
  return (
    <Pressable style={({ pressed }) => [b.onceBtn, pressed && { opacity: 0.85 }]} disabled={busy} onPress={async () => {
      setBusy(true);
      try { onOpened(m.id, await fetchViewOnce(m.id)); }
      catch (e: any) { showAlert('Could not open', e?.message ?? 'It may already be viewed'); setBusy(false); }
    }}>
      <Text style={b.onceTxt}>🔥 {label} — {busy ? 'opening…' : 'tap to open'}</Text>
    </Pressable>
  );
}

export const b = StyleSheet.create({
  audio: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2, marginBottom: 2, minWidth: 170 },
  audioBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  audioBtnMine: { backgroundColor: 'rgba(0,0,0,.25)' },
  audioBtnTheirs: { backgroundColor: Colors.teal },
  bars: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 24 },
  bar: { width: 3, borderRadius: 2 },
  dur: { fontSize: 10.5, fontVariant: ['tabular-nums'] },
  video: { width: 210, height: 158, borderRadius: 12, marginBottom: 4, backgroundColor: '#0c0f0a' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 2, maxWidth: 190 },
  fileName: { fontSize: 13.5, flex: 1 },
  onceBtn: {
    backgroundColor: Colors.gold, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 9,
    marginBottom: 3, alignSelf: 'flex-start',
  },
  onceTxt: { color: Colors.tealDeep, fontWeight: '700', fontSize: 13 },
  onceMine: { color: 'rgba(255,255,255,.85)', fontWeight: '600', fontSize: 13, marginBottom: 3 },
  onceOpened: { color: 'rgba(26,46,44,.45)', fontSize: 13, marginBottom: 3 },
});

const tb = StyleSheet.create({
  track: {
    height: 6, borderRadius: 3, backgroundColor: Colors.line, marginTop: 12,
    marginHorizontal: 10, position: 'relative',
  },
  sel: { position: 'absolute', top: 0, bottom: 0, backgroundColor: Colors.gold, borderRadius: 3 },
  thumb: {
    position: 'absolute', top: -9, width: 24, height: 24, borderRadius: 12,
    backgroundColor: '#fff', borderWidth: 2, borderColor: Colors.gold, marginLeft: -12,
  },
  lbl: { color: 'rgba(26,46,44,0.6)', fontSize: 11.5, marginTop: 10, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
