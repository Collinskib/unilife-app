import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurTargetView, BlurView } from 'expo-blur';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useAudioRecorder, RecordingPresets, requestRecordingPermissionsAsync } from 'expo-audio';
import { useAuth } from '@/lib/auth';
import { api, apiUpload, mediaUrl, ApiError } from '@/lib/api';
import { Avatar } from '@/components/ui';
import { useChatDraft } from '@/lib/useChatDraft';
import { pickImageAsset } from '@/lib/pickImage';
import { showAlert } from '@/lib/alert';
import { AudioBubble, VideoBubble, StageVideo, ViewOnceBubble, LinkPreview, firstUrl, fmtSecs, b, type MediaMsg, type Staged } from '@/components/chatMedia';
import ImageEditor from '@/components/ImageEditor';
import AttachSheet from '@/components/AttachSheet';
import MenuSheet, { type MenuItem } from '@/components/MenuSheet';
import ForwardPicker, { type ForwardTarget } from '@/components/ForwardPicker';
import { ChatDateDivider, MessageEntrance, SendButton, useChatAutoScroll } from '@/components/chatFx';
import { haptic } from '@/components/motion';
import { Colors } from '@/constants/theme';

type PendingPayload = {
  body: string; att?: Staged | null; once: boolean; reply?: number | null;
};

type Reaction = { emoji: string; count: number; mine: boolean };
type Msg = MediaMsg & {
  id: number; sender_id: number;
  body: string; time: string; at?: string;
  status?: 'sending' | 'failed' | 'sent' | 'delivered' | 'read';
  localUri?: string;
  pending?: PendingPayload;
  edited?: boolean; deleted?: boolean; entering?: boolean;
  reactions?: Reaction[] | null;
  reply?: { id: number; mine: boolean; name: string; body: string; kind?: string | null; deleted?: boolean } | null;
};

// The poll's updates map ships reactions as the raw emoji → [userIds] map;
// full message payloads use the {emoji,count,mine} array. Normalize the map.
function rxFromMap(map: any, myId?: number): Reaction[] | null {
  if (!map || typeof map !== 'object') return null;
  const out = Object.entries(map)
    .map(([emoji, ids]) => {
      const list = Array.isArray(ids) ? ids.map(Number) : [];
      return { emoji, count: list.length, mine: myId != null && list.includes(myId) };
    })
    .filter((r) => r.count > 0);
  return out.length ? out : null;
}

const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
type Presence = { online: boolean; lastSeen?: string | null };

function presenceLabel(p?: Presence | null, typing?: boolean): { text: string; live: boolean } {
  if (typing) return { text: 'typing…', live: true };
  if (!p) return { text: '', live: false };
  if (p.online) return { text: 'online', live: true };
  if (!p.lastSeen) return { text: '', live: false };
  const t = new Date(p.lastSeen.replace(' ', 'T'));
  const now = new Date();
  const sameDay = t.toDateString() === now.toDateString();
  const yday = new Date(now.getTime() - 864e5).toDateString() === t.toDateString();
  const hm = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = sameDay ? '' : yday ? 'yesterday ' : t.toLocaleDateString([], { weekday: 'short' }) + ' ';
  return { text: `last seen ${day}${hm}`, live: false };
}

function dayLabel(at?: string): string | null {
  if (!at) return null;
  const d = new Date(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function fmtInfoTime(iso?: string | null): string {
  if (!iso) return '—';
  const t = new Date(iso);
  const now = new Date();
  const hm = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (t.toDateString() === now.toDateString()) return hm;
  if (t.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return `Yesterday, ${hm}`;
  return `${t.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${hm}`;
}

const KIND_LABEL: Record<string, string> = { image: '📷 Photo', audio: '🎤 Voice note', video: '🎬 Video', file: '📄 File' };
const replyPreview = (r: NonNullable<Msg['reply']>) =>
  r.deleted ? '🚫 deleted' : (r.body || KIND_LABEL[r.kind ?? ''] || '…');

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Msg[]>([]);
  const [other, setOther] = useState<any>(null);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [typing, setTyping] = useState(false);
  const [muted, setMuted] = useState(false);
  const [body, setBody] = useState('');
  const typingPing = useRef(0);
  const [att, setAtt] = useState<Staged | null>(null);
  const [once, setOnce] = useState(false);
  const [voUris, setVoUris] = useState<Record<number, string>>({});
  const [recSecs, setRecSecs] = useState(0);
  const [viewer, setViewer] = useState<string | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [replying, setReplying] = useState<Msg | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editorOpen, setEditorOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportFor, setReportFor] = useState<Msg | null>(null);
  const [fwdMsgs, setFwdMsgs] = useState<Msg[] | null>(null);
  const [infoFor, setInfoFor] = useState<Msg | null>(null);
  const [info, setInfo] = useState<any>(null);
  const lastId = useRef(0);
  const listBlurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const seenIds = useRef<Set<number> | null>(null);
  const [headH, setHeadH] = useState(56);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const restoreDraft = useChatDraft(String(id), body, setBody, editing);

  const load = useCallback(async () => {
    try {
      const d = await api.get(`/chat/${id}${lastId.current ? `?after=${lastId.current}` : ''}`);
      const initialSync = seenIds.current === null;
      if (d.messages?.length) {
        lastId.current = Math.max(lastId.current, d.messages[d.messages.length - 1].id);
        // An in-flight poll can re-return a message an optimistic send just
        // appended — dedupe by id or React hits duplicate keys.
        setItems((old) => {
          const seen = new Set(old.map((m) => m.id));
          const fresh = d.messages.filter((m: Msg) => !seen.has(m.id));
          if (initialSync) {
            seenIds.current = new Set([...old, ...fresh].map((m) => m.id));
          } else {
            fresh.forEach((m: Msg) => {
              if (!seenIds.current?.has(m.id)) m.entering = true;
              seenIds.current?.add(m.id);
            });
          }
          return fresh.length ? [...old, ...fresh] : old;
        });
      }
      if (initialSync && !seenIds.current) seenIds.current = new Set();
      // Upgrade ticks + reflect edits/deletes on already-rendered bubbles.
      if (d.updates) {
        setItems((old) => old.map((m) => {
          const u = d.updates[m.id];
          if (!u) return m;
          const next = { ...m };
          if (m.sender_id === user?.id && u.status && u.status !== m.status) next.status = u.status;
          if (u.deleted && !m.deleted) { next.deleted = true; next.body = ''; next.attachment = null; next.attachment_kind = null; next.reactions = null; }
          else if (u.edited !== !!m.edited || u.body !== m.body) { next.edited = !!u.edited; next.body = u.body; }
          if (u.reactions !== undefined) next.reactions = rxFromMap(u.reactions, user?.id);
          return next;
        }));
      }
      setTyping(!!d.typing); setMuted(!!d.muted);
      if (d.presence) setPresence(d.presence);
      if (d.other) setOther(d.other);
    } catch { /* blocked/offline */ }
  }, [id, user?.id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  // Fallback: pull the other party from the conversations list once.
  useEffect(() => {
    api.get('/conversations').then((d) => {
      const c = (d.conversations ?? []).find((x: any) => String(x.id) === String(id));
      if (c?.other) setOther((o: any) => o ?? c.other);
    }).catch(() => {});
  }, [id]);

  const send = async () => {
    const b = body.trim();
    if (editing) {
      const mid = editing.id; setEditing(null); setBody(''); restoreDraft();
      try {
        await api.post(`/chat/${id}`, { do: 'edit', id: mid, body: b });
        setItems((old) => old.map((m) => m.id === mid ? { ...m, body: b, edited: true } : m));
      } catch (e: any) { showAlert('Couldn’t edit', e instanceof ApiError ? e.firstError() : e?.message); setEditing(editing); setBody(b); }
      return;
    }
    if ((!b && !att)) return;
    setBody('');
    const a = att; setAtt(null); const vo = once; setOnce(false);
    const rep = replying; setReplying(null);
    /* eslint-disable react-hooks/purity -- event handler, not render */
    const temp: Msg = {
      id: -Date.now(), sender_id: user?.id ?? 0, body: b,
      time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      at: new Date().toISOString(), status: 'sending',
      attachment_kind: a?.kind ?? null, attachment_name: a?.name ?? null,
      view_once: vo, localUri: a?.uri,
      pending: { body: b, att: a, once: vo, reply: rep?.id ?? null },
    };
    /* eslint-enable react-hooks/purity */
    temp.entering = true;
    seenIds.current?.add(temp.id);
    setItems((old) => [...old, temp]);
    void deliver(temp);
  };

  const deliver = async (m: Msg) => {
    const p = m.pending;
    if (!p) return;
    const mark = (patch: Partial<Msg>) =>
      setItems((old) => old.map((x) => (x.id === m.id ? { ...x, ...patch } : x)));
    mark({ status: 'sending' });
    try {
      const fields: Record<string, any> = { body: p.body, view_once: p.once ? 1 : 0 };
      if (p.att?.kind === 'video' && p.att.trimEnd) { fields.trim_start = p.att.trimStart ?? 0; fields.trim_end = p.att.trimEnd; }
      if (p.att) fields.kind = p.att.kind;
      if (p.reply) fields.reply_to = p.reply;
      const d = p.att
        ? await apiUpload(`/chat/${id}`, { uri: p.att.uri, name: p.att.name, type: p.att.mime }, fields)
        : await api.post(`/chat/${id}`, fields);
      if (d.message) {
        haptic.success();
        lastId.current = Math.max(lastId.current, d.message.id);
        setItems((old) => {
          // Drop the temp bubble; if a poll already fetched the real message,
          // collapse to a single copy.
          const rest = old.filter((x) => x.id !== m.id && x.id !== d.message.id);
          return [...rest, { ...(d.message as Msg), entering: m.entering }];
        });
      } else {
        mark({ status: 'failed' });
      }
    } catch (e: any) {
      mark({ status: 'failed' });
      showAlert('Couldn’t send', e instanceof ApiError ? e.firstError() : e?.message);
    }
  };

  const toggleSel = (m: Msg) => setSel((old) => {
    const next = new Set(old);
    if (next.has(m.id)) next.delete(m.id); else next.add(m.id);
    return next;
  });
  const editSel = () => {
    const m = items.find((x) => sel.has(x.id));
    if (!m) return;
    setEditing(m); setBody(m.body); setSel(new Set());
  };
  const delSel = () => {
    const chosen = items.filter((m) => sel.has(m.id));
    const allMine = chosen.length > 0 && chosen.every((m) => m.sender_id === user?.id && !m.deleted);
    const n = sel.size;
    showAlert(`Delete ${n} message${n === 1 ? '' : 's'}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for me', onPress: () => delSelGo('me') },
      ...(allMine ? [{ text: 'Delete for everyone', style: 'destructive' as const, onPress: () => delSelGo('everyone') }] : []),
    ]);
  };
  const delSelGo = async (forWhom: 'me' | 'everyone') => {
    const ids = [...sel]; setSel(new Set());
    try {
      const d = await api.post(`/chat/${id}`, { do: 'delete', for: forWhom, ids: ids.join(',') });
      if (forWhom === 'me') {
        const gone = new Set<number>(d.hidden ?? ids);
        setItems((old) => old.filter((m) => !gone.has(m.id)));
      } else {
        const gone = new Set<number>(d.deleted ?? []);
        setItems((old) => old.map((m) => gone.has(m.id)
          ? { ...m, deleted: true, body: '', attachment: null, attachment_kind: null } : m));
      }
    } catch (e: any) { showAlert('Couldn’t delete', e instanceof ApiError ? e.firstError() : e?.message); }
  };
  const replySel = () => {
    const m = items.find((x) => sel.has(x.id));
    if (!m) return;
    setReplying(m); setEditing(null); setSel(new Set());
  };
  const repSel = () => {
    const m = items.find((x) => sel.has(x.id));
    if (!m) return;
    setSel(new Set());
    setReportFor(m);
  };

  const reactTo = async (m: Msg, emoji: string) => {
    haptic.light();
    setSel(new Set());
    try {
      const d = await api.post(`/chat/${id}`, { do: 'react', id: m.id, emoji });
      if (d.reactions !== undefined) {
        setItems((old) => old.map((x) => x.id === m.id ? { ...x, reactions: d.reactions?.length ? d.reactions : null } : x));
      }
    } catch (e: any) { showAlert('Couldn’t react', e instanceof ApiError ? e.firstError() : e?.message); }
  };

  const openInfo = async (m: Msg) => {
    setSel(new Set());
    setInfoFor(m);
    setInfo(null);
    try {
      const d = await api.get(`/chat/${id}/info/${m.id}`);
      setInfo(d);
    } catch (e: any) {
      setInfoFor(null);
      showAlert('Message info unavailable', e instanceof ApiError ? e.firstError() : e?.message);
    }
  };

  const report = async (reason: string) => {
    const m = reportFor; setReportFor(null);
    if (!m) return;
    try {
      await api.post('/reports', { reportable_type: 'message', reportable_id: m.id, reason });
      showAlert('Report sent', 'Thanks — we’ll review it.');
    } catch (e: any) { showAlert('Couldn’t report', e instanceof ApiError ? e.firstError() : e?.message); }
  };

  const selecting = sel.size > 0;
  const selOne = sel.size === 1 ? items.find((x) => sel.has(x.id)) : undefined;
  const canEditSel = !!selOne && selOne.sender_id === user?.id && !selOne.deleted && !!selOne.body;
  const canReplySel = !!selOne && !selOne.deleted;
  const canRepSel = !!selOne && selOne.sender_id !== user?.id;
  const canFwdSel = items.some((m) => sel.has(m.id) && !m.deleted);
  const canInfoSel = !!selOne && selOne.sender_id === user?.id && !selOne.deleted
    && selOne.status !== 'sending' && selOne.status !== 'failed';
  const canReactSel = !!selOne && !selOne.deleted
    && selOne.status !== 'sending' && selOne.status !== 'failed';

  const doForward = async (t: ForwardTarget) => {
    const msgs = fwdMsgs ?? [];
    setFwdMsgs(null); setSel(new Set());
    try {
      for (const m of msgs) {
        await api.post('/forwards', { source_type: 'message', source_id: m.id, target_type: t.type, target_id: t.id });
      }
      showAlert('Forwarded', `Sent to ${t.title}.`);
    } catch (e: any) { showAlert('Couldn’t forward', e instanceof ApiError ? e.firstError() : e?.message); }
  };

  const stage = (uri: string, name: string, mime: string, kind: Staged['kind']) =>
    setAtt({ uri, name, mime, kind });

  const pickImage = async () => {
    const a = await pickImageAsset('library');
    if (a) stage(a.uri, a.fileName ?? 'photo.jpg', a.mimeType ?? 'image/jpeg', 'image');
  };

  // System camera — has a built-in flip button for front/back.
  const pickCamera = async () => {
    const a = await pickImageAsset('camera');
    if (a) stage(a.uri, a.fileName ?? 'photo.jpg', a.mimeType ?? 'image/jpeg', 'image');
  };

  const pickVideo = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], videoMaxDuration: 120 });
    const a = r.assets?.[0];
    if (!r.canceled && a) stage(a.uri, a.fileName ?? 'video.mp4', a.mimeType ?? 'video/mp4', 'video');
  };

  const pickDoc = async () => {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    const a = r.assets?.[0];
    if (!r.canceled && a) stage(a.uri, a.name, a.mimeType ?? 'application/octet-stream', 'file');
  };

  const toggleRecord = async () => {
    if (recording) {
      setRecording(false);
      if (recTimer.current) clearInterval(recTimer.current);
      await recorder.stop();
      if (recorder.uri) stage(recorder.uri, 'voice-note.m4a', 'audio/mp4', 'audio');
      return;
    }
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) { showAlert('Microphone needed', 'Allow mic access to send voice notes.'); return; }
    try {
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true); setRecSecs(0);
      recTimer.current = setInterval(() => setRecSecs((x) => x + 1), 1000);
    } catch { showAlert('Could not record', 'Try again.'); }
  };

  const cancelRecord = async () => {
    setRecording(false);
    if (recTimer.current) clearInterval(recTimer.current);
    try { await recorder.stop(); } catch { /* nothing staged */ }
  };

  const attachOptions = [
    { icon: '📷', label: 'Camera', bg: Colors.teal, onPress: pickCamera },
    { icon: '🖼', label: 'Photo', bg: Colors.tealLight, onPress: pickImage },
    { icon: '🎬', label: 'Video', bg: Colors.gold, fg: Colors.tealDeep, onPress: pickVideo },
    { icon: '🎤', label: 'Voice note', bg: Colors.danger, onPress: toggleRecord },
    { icon: '📄', label: 'Document', bg: Colors.tealLight, onPress: pickDoc },
  ];

  const menuItems: MenuItem[] = other ? [
    {
      icon: muted ? '🔔' : '🔕', label: muted ? 'Unmute' : 'Mute',
      onPress: () => api.post(`/chat/${id}`, { do: muted ? 'unmute' : 'mute' }).then(() => setMuted(!muted)).catch(() => {}),
    },
    { icon: '👤', label: 'View profile', onPress: () => router.push(`/person/${other.id}`) },
    {
      icon: '🚫', label: 'Block', destructive: true,
      onPress: () => showAlert(`Block ${other.name}?`, 'You won’t see or message each other.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block', style: 'destructive', onPress: () => api.post(`/people/${other.id}/block`)
            .then(() => router.back()).catch((e: any) => showAlert('Couldn’t block', e?.message)),
        },
      ]),
    },
  ] : [];

  const renderAttachment = (m: Msg) => {
    const mine = m.sender_id === user?.id;
    // Optimistic bubble: preview the staged file locally until the server copy lands.
    if (m.localUri && !m.attachment) {
      if (m.attachment_kind === 'video') return <VideoBubble uri={m.localUri} trimStart={m.trim_start} trimEnd={m.trim_end} />;
      if (m.attachment_kind === 'audio') return <AudioBubble uri={m.localUri} mine={mine} seed={m.id} />;
      if (m.attachment_kind === 'image') return (
        <Pressable onPress={() => setViewer(m.localUri!)}>
          <Image source={{ uri: m.localUri }} style={s.attImg} />
        </Pressable>
      );
      return (
        <View style={b.fileRow}>
          <Text style={{ fontSize: 17 }}>📄</Text>
          <Text numberOfLines={1} style={[b.fileName, mine ? { color: '#fff' } : { color: Colors.ink }]}>
            {m.attachment_name || 'attachment'}
          </Text>
        </View>
      );
    }
    if (m.view_once && m.attachment) {
      const uri = voUris[m.id];
      const opened = !!uri || !!m.consumed_at;
      if (uri) {
        if (m.attachment_kind === 'video') return <VideoBubble uri={uri} trimStart={m.trim_start} trimEnd={m.trim_end} />;
        if (m.attachment_kind === 'audio') return <AudioBubble uri={uri} mine={mine} seed={m.id} />;
        return <Pressable onPress={() => setViewer(uri)}><Image source={{ uri }} style={s.attImg} /></Pressable>;
      }
      return <ViewOnceBubble m={{ ...m, mine }} opened={opened} onOpened={(mid, u) => {
        setVoUris((o) => ({ ...o, [mid]: u }));
        setItems((old) => old.map((x) => x.id === mid ? { ...x, consumed_at: new Date().toISOString() } : x));
      }} />;
    }
    const url = mediaUrl(m.attachment);
    if (!url) return null;
    if (m.attachment_kind === 'image') return (
      <Pressable onPress={() => setViewer(url)}>
        <Image source={{ uri: url }} style={s.attImg} />
      </Pressable>
    );
    if (m.attachment_kind === 'audio') return <AudioBubble uri={url} mine={mine} seed={m.id} />;
    if (m.attachment_kind === 'video') return <VideoBubble uri={url} trimStart={m.trim_start} trimEnd={m.trim_end} />;
    return (
      <View style={b.fileRow}>
        <Text style={{ fontSize: 17 }}>📄</Text>
        <Text numberOfLines={1} style={[b.fileName, mine ? { color: '#fff' } : { color: Colors.ink }]}>
          {m.attachment_name || 'attachment'}
        </Text>
      </View>
    );
  };

  // Day separators + sender grouping. Consecutive same-sender bubbles form a
  // compact tower: avatar closes the run and only the final bubble carries time.
  type Row = { key: string; sep: string } | { key: string; msg: Msg; first: boolean; last: boolean };
  const { flat, onContentSizeChange } = useChatAutoScroll<Row>();
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    items.forEach((m, i) => {
      const sep = dayLabel(m.at);
      const prev = items[i - 1];
      const next = items[i + 1];
      const newDay = !prev || dayLabel(prev.at) !== sep;
      if (newDay && sep) out.push({ key: `sep-${m.id}`, sep });
      const first = newDay || prev.sender_id !== m.sender_id;
      const last = !next || next.sender_id !== m.sender_id || dayLabel(next.at) !== sep;
      out.push({ key: `m-${m.id}`, msg: m, first, last });
    });
    return out;
  }, [items]);


  const sub = presenceLabel(presence, typing);
  const canSend = !!(body.trim() || att);

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={s.threadArea}>
          <BlurTargetView ref={listBlurTarget} style={s.blurTarget}>
            <FlatList
              ref={flat} data={rows}
              keyExtractor={(r) => r.key}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 12, paddingTop: headH + 10, paddingBottom: 10, flexGrow: 1 }}
              onContentSizeChange={(w, h) => onContentSizeChange(w, h, items.length > 0)}
              ListEmptyComponent={
                <View style={s.empty}>
                  <Text style={{ fontSize: 44 }}>👋</Text>
                  <Text style={s.emptyTxt}>{other ? `Say hi to ${other.name}!` : 'Say hi!'}</Text>
                </View>
              }
              renderItem={({ item: r }) => {
                if ('sep' in r) return <ChatDateDivider label={r.sep} />;
                const m = r.msg;
                const mine = m.sender_id === user?.id;
                const meta = [r.last ? m.time : '', m.edited ? 'edited' : ''].filter(Boolean).join(' · ');
                const showMeta = !!meta || (mine && (m.status === 'sending' || m.status === 'failed'));
                return (
                  <MessageEntrance
                    mine={mine}
                    animate={!!m.entering}
                    onEntered={() => { m.entering = false; }}
                    style={[s.row, { marginBottom: (r.last ? 8 : 2) + (m.reactions?.length ? 8 : 0) }, sel.has(m.id) && s.rowSel]}
                  >
                    <Pressable
                      onLongPress={() => { if (!selecting && m.status !== 'sending' && m.status !== 'failed') setSel(new Set([m.id])); }}
                      onPress={() => {
                        if (selecting) toggleSel(m);
                        else if (m.status === 'failed' && m.pending) void deliver(m);
                      }}
                      delayLongPress={350}
                      style={[s.rowPress, mine && { justifyContent: 'flex-end' }]}
                    >
                      {!mine && (r.last ? (
                        <Avatar uri={mediaUrl(other?.avatar)} name={other?.name} size={28} />
                      ) : <View style={s.avatarSpace} />)}
                      <View style={s.bubbleWrap}>
                      <View style={[
                        s.bubble,
                        mine ? s.mine : s.theirs,
                        r.last && (mine ? s.mineTail : s.theirsTail),
                        !r.last && (mine ? s.mineGrouped : s.theirsGrouped),
                        m.deleted && s.bubbleDel,
                      ]}>
                        {m.deleted ? (
                          <Text style={[s.delTxt, mine ? s.mineTxt : s.theirTxt]}>🚫 This message was deleted</Text>
                        ) : (
                          <>
                            {m.reply && (
                              <Pressable onPress={() => {
                                const idx = rows.findIndex((x) => 'msg' in x && x.msg.id === m.reply!.id);
                                if (idx >= 0) flat.current?.scrollToIndex({ index: idx, viewPosition: 0.5 });
                              }} style={[s.quote, mine ? s.quoteMine : s.quoteTheirs]}>
                                <Text style={[s.quoteName, mine ? s.quoteTxtMine : s.quoteNameTheirs]} numberOfLines={1}>
                                  {m.reply.mine ? 'You' : m.reply.name}
                                </Text>
                                <Text style={[s.quoteBody, mine ? s.quoteTxtMine : s.quoteBodyTheirs]} numberOfLines={2}>
                                  {replyPreview(m.reply)}
                                </Text>
                              </Pressable>
                            )}
                            {renderAttachment(m)}
                            {m.body ? <Text style={mine ? s.mineTxt : s.theirTxt}>{m.body}</Text> : null}
                            {(() => { const u = firstUrl(m.body); return u ? <LinkPreview url={u} mine={mine} /> : null; })()}
                          </>
                        )}
                        {showMeta && (
                          <Text style={[s.time, mine ? s.timeMine : s.timeTheirs]}>
                            {meta}
                            {mine && !m.deleted && (
                              m.status === 'sending' ? <Text style={s.tickDim}>  ⏱</Text>
                                : m.status === 'failed' ? <Text style={s.tickFail}>  ⚠ tap to retry</Text>
                                  : <Text style={m.status === 'read' ? s.tickRead : undefined}>
                                      {'  '}{m.status === 'sent' ? '✓' : '✓✓'}
                                    </Text>
                            )}
                          </Text>
                        )}
                      </View>
                      {!!m.reactions?.length && !m.deleted && (
                        <View style={[s.rxRow, mine ? s.rxRowMine : s.rxRowTheirs]}>
                          {m.reactions.map((rx) => (
                            <Pressable
                              key={rx.emoji}
                              hitSlop={4}
                              onPress={() => {
                                if (selecting) { toggleSel(m); return; }
                                if (m.status !== 'sending' && m.status !== 'failed') void reactTo(m, rx.emoji);
                              }}
                              style={({ pressed }) => [s.rxPill, rx.mine && s.rxPillMine, pressed && { opacity: 0.75 }]}
                            >
                              <Text style={s.rxTxt}>{rx.emoji}{rx.count > 1 ? ` ${rx.count}` : ''}</Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                      </View>
                    </Pressable>
                  </MessageEntrance>
                );
              }}
            />
          </BlurTargetView>
          <View style={s.floatingHead} onLayout={(e) => setHeadH(e.nativeEvent.layout.height)}>
            <BlurView
              blurTarget={listBlurTarget}
              blurMethod="dimezisBlurViewSdk31Plus"
              intensity={40}
              tint="default"
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.headScrim]} />
            <View style={s.head}>
              {selecting ? (
                <>
                  <Pressable onPress={() => setSel(new Set())} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={s.back}>✕</Text>
                  </Pressable>
                  <Text style={s.headTitle}>{sel.size} selected</Text>
                  <View style={{ flex: 1 }} />
                  {canReplySel && (
                    <Pressable onPress={replySel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                      <Text style={s.menuDots}>↩</Text>
                    </Pressable>
                  )}
                  {canRepSel && (
                    <Pressable onPress={repSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                      <Text style={s.menuDots}>⚑</Text>
                    </Pressable>
                  )}
                  {canEditSel && (
                    <Pressable onPress={editSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                      <Text style={s.menuDots}>✏️</Text>
                    </Pressable>
                  )}
                  {canFwdSel && (
                    <Pressable onPress={() => setFwdMsgs(items.filter((m) => sel.has(m.id) && !m.deleted))} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                      <Text style={s.menuDots}>➦</Text>
                    </Pressable>
                  )}
                  {canInfoSel && selOne && (
                    <Pressable onPress={() => void openInfo(selOne)} hitSlop={10} accessibilityLabel="Message info" style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                      <Text style={s.menuDots}>ℹ</Text>
                    </Pressable>
                  )}
                  <Pressable onPress={delSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={s.menuDots}>🗑</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={() => router.back()} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={s.back}>‹</Text>
                  </Pressable>
                  <Pressable style={({ pressed }) => [s.who, pressed && { opacity: 0.75 }]} onPress={() => other && router.push(`/person/${other.id}`)}>
                    <View>
                      <Avatar uri={mediaUrl(other?.avatar)} name={other?.name} size={38} />
                      {sub.live && <View style={s.onlineDot} />}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={s.headTitle}>{other?.name ?? 'Chat'}</Text>
                      {!!sub.text && (
                        <Text numberOfLines={1} style={[s.presence, sub.live && { color: Colors.gold }]}>
                          {muted ? `🔇 ${sub.text}` : sub.text}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                  <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={s.menuDots}>⋮</Text>
                  </Pressable>
                </>
              )}
            </View>

          </View>

          {/* Quick reactions — long-press a bubble and this bar docks above the composer */}
          {canReactSel && selOne && (
            <View style={s.rxBarWrap} pointerEvents="box-none">
              <View style={s.rxBar}>
                {QUICK_REACTIONS.map((emoji) => {
                  const active = !!selOne.reactions?.some((rx) => rx.emoji === emoji && rx.mine);
                  return (
                    <Pressable
                      key={emoji}
                      onPress={() => void reactTo(selOne, emoji)}
                      hitSlop={6}
                      accessibilityLabel={`React ${emoji}`}
                      style={({ pressed }) => [s.rxChoice, active && s.rxChoiceOn, pressed && { transform: [{ scale: 1.18 }] }]}
                    >
                      <Text style={s.rxChoiceTxt}>{emoji}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>

        {replying && (
          <View style={s.editBar}>
            <Text style={s.replyArrow}>↩</Text>
            <View style={{ flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: Colors.gold, paddingLeft: 8 }}>
              <Text numberOfLines={1} style={[s.editTxt, { fontWeight: '700' }]}>
                {replying.sender_id === user?.id ? 'You' : (other?.name ?? 'them')}
              </Text>
              <Text numberOfLines={1} style={s.editTxt}>
                {replying.body || KIND_LABEL[replying.attachment_kind ?? ''] || '…'}
              </Text>
            </View>
            <Pressable onPress={() => setReplying(null)} hitSlop={8}>
              <Text style={{ color: Colors.muted, fontSize: 15, fontWeight: '700' }}>✕</Text>
            </Pressable>
          </View>
        )}

        {editing && (
          <View style={s.editBar}>
            <Text style={s.editTxt}>✏️ Editing message</Text>
            <Pressable onPress={() => { setEditing(null); restoreDraft(); }} hitSlop={8}>
              <Text style={{ color: Colors.muted, fontSize: 15, fontWeight: '700' }}>✕</Text>
            </Pressable>
          </View>
        )}

        {recording ? (
          <View style={s.composer}>
            <View style={s.recPill}>
              <View style={s.recDot} />
              <Text style={s.recTime}>{fmtSecs(recSecs)}</Text>
              <Text style={s.recHint}>recording…</Text>
            </View>
            <Pressable onPress={cancelRecord} hitSlop={8} style={({ pressed }) => [s.round, s.roundGhost, pressed && { opacity: 0.7 }]}>
              <Text style={{ color: Colors.danger, fontSize: 16, fontWeight: '700' }}>✕</Text>
            </Pressable>
            <Pressable onPress={toggleRecord} hitSlop={8} style={({ pressed }) => [s.round, pressed && { opacity: 0.8 }]}>
              <Text style={{ color: '#fff', fontSize: 15 }}>⏹</Text>
            </Pressable>
          </View>
        ) : (
          <View style={s.composer}>
            <Pressable onPress={() => setAttachOpen(true)} hitSlop={8} style={({ pressed }) => [s.round, s.roundGhost, pressed && { opacity: 0.7 }]}>
              <Text style={{ color: Colors.cream, fontSize: 20, marginTop: -2 }}>＋</Text>
            </Pressable>
            <TextInput
              style={s.input} value={body} onChangeText={(t) => {
                if (!body.trim() && t.trim()) haptic.light();
                setBody(t);
                const now = Date.now();
                if (t.trim() && now - typingPing.current > 2500) {
                  typingPing.current = now;
                  api.post(`/chat/${id}`, { do: 'typing' }).catch(() => {});
                }
              }}
              placeholder="Message…" placeholderTextColor={Colors.muted} multiline
              onSubmitEditing={send} returnKeyType="send" blurOnSubmit />
            {canSend ? (
              <SendButton onPress={send} />
            ) : (
              <Pressable onPress={toggleRecord} hitSlop={8} style={({ pressed }) => [s.round, s.roundGhost, pressed && { opacity: 0.7 }]}>
                <Text style={{ fontSize: 17 }}>🎤</Text>
              </Pressable>
            )}
          </View>
        )}

        {att && (
          <View style={s.stageBar}>
            {att.kind === 'video' ? (
              <StageVideo att={att} onTrim={(ts, te) => setAtt((a) => a ? { ...a, trimStart: ts, trimEnd: te } : a)} />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {att.kind === 'image'
                  ? <Image source={{ uri: att.uri }} style={s.stageThumb} />
                  : att.kind === 'audio'
                    ? <View style={{ flex: 1 }}><AudioBubble uri={att.uri} mine seed={0} /></View>
                    : <View style={[s.stageThumb, s.stageThumbPh]}>
                        <Text style={{ fontSize: 18 }}>📄</Text>
                      </View>}
                {att.kind !== 'audio' && (
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={s.stageName}>{att.name}</Text>
                  </View>
                )}
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: att.kind === 'video' ? 4 : 8 }}>
              {att.kind === 'image' && (
                <Pressable onPress={() => setEditorOpen(true)} hitSlop={6} style={({ pressed }) => [s.onceChip, pressed && { opacity: 0.8 }]}>
                  <Text style={s.onceChipTxt}>✂ edit photo</Text>
                </Pressable>
              )}
              {att.kind !== 'file' && (
                <Pressable onPress={() => setOnce(!once)} hitSlop={6} style={({ pressed }) => [s.onceChip, once && s.onceChipOn, pressed && { opacity: 0.8 }]}>
                  <Text style={[s.onceChipTxt, once && { color: '#fff' }]}>🔥 view once</Text>
                </Pressable>
              )}
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => { setAtt(null); setOnce(false); }} hitSlop={8} style={({ pressed }) => [s.stageX, pressed && { opacity: 0.6 }]}>
                <Text style={{ color: Colors.muted, fontSize: 15, fontWeight: '700' }}>✕</Text>
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Full-screen media viewer — taps anywhere to dismiss */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={s.viewerBg} onPress={() => setViewer(null)}>
          {viewer && <Image source={{ uri: viewer }} style={s.viewerImg} resizeMode="contain" />}
          <Text style={s.viewerX}>✕</Text>
        </Pressable>
      </Modal>

      {att?.kind === 'image' && (
        <ImageEditor uri={att.uri} visible={editorOpen}
          onDone={(u) => { setAtt((a) => a ? { ...a, uri: u, name: 'edited.jpg', mime: 'image/jpeg' } : a); setEditorOpen(false); }}
          onCancel={() => setEditorOpen(false)} />
      )}

      <AttachSheet visible={attachOpen} onClose={() => setAttachOpen(false)} options={attachOptions} />

      <MenuSheet
        visible={menuOpen} onClose={() => setMenuOpen(false)}
        title={other?.name ?? 'Chat'} items={menuItems}
      />
      <MenuSheet
        visible={!!reportFor} onClose={() => setReportFor(null)}
        title="Report message?" subtitle="Tell us briefly what’s wrong."
        items={['Spam', 'Harassment', 'Unsafe or harmful'].map((reason) => ({
          label: reason, onPress: () => report(reason),
        }))}
      />

      <ForwardPicker
        visible={!!fwdMsgs} onClose={() => setFwdMsgs(null)} onPick={doForward}
        excludeConversationId={Number(id)}
      />

      {/* Message info — WhatsApp-style delivery/read breakdown for own messages */}
      <Modal visible={!!infoFor} transparent animationType="slide" onRequestClose={() => setInfoFor(null)}>
        <Pressable style={s.infoBackdrop} onPress={() => setInfoFor(null)}>
          <Pressable style={s.infoSheet} onPress={() => {}}>
            <View style={s.infoHandle} />
            <Text style={s.infoTitle}>Message info</Text>
            {!!infoFor?.body && (
              <View style={s.infoQuote}>
                <Text numberOfLines={2} style={s.infoQuoteTxt}>{infoFor.body}</Text>
              </View>
            )}
            {!info ? (
              <Text style={s.infoLoading}>Loading…</Text>
            ) : (
              <>
                {([
                  { label: 'Sent', at: info.sent_at, icon: '✓', gold: false },
                  { label: 'Delivered', at: info.delivered_at, icon: '✓✓', gold: false },
                  { label: 'Read', at: info.read_at, icon: '✓✓', gold: true },
                ] as const).map((row) => (
                  <View key={row.label} style={s.infoRow}>
                    <Text style={[s.infoTick, row.gold && info.read_at ? { color: Colors.gold } : null]}>{row.icon}</Text>
                    <Text style={s.infoLabel}>{row.label}</Text>
                    <Text style={s.infoTime}>{row.at ? fmtInfoTime(row.at) : '—'}</Text>
                  </View>
                ))}
                {!!info.is_group && !!info.readers?.length && (
                  <>
                    <Text style={s.infoSection}>Read by</Text>
                    {info.readers.map((r: any) => (
                      <View key={r.id} style={s.infoRow}>
                        <Avatar uri={mediaUrl(r.avatar)} name={r.name} size={30} />
                        <Text style={[s.infoLabel, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
                        <Text style={s.infoTime}>{r.read ? fmtInfoTime(r.read_at) : '—'}</Text>
                      </View>
                    ))}
                  </>
                )}
              </>
            )}
            <Pressable onPress={() => setInfoFor(null)} hitSlop={8} style={({ pressed }) => [s.infoClose, pressed && { opacity: 0.8 }]}>
              <Text style={s.infoCloseTxt}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  threadArea: { flex: 1, position: 'relative' },
  blurTarget: { flex: 1 },
  floatingHead: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, overflow: 'hidden',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(247,244,232,0.14)',
  },
  headScrim: { backgroundColor: 'rgba(11,61,58,0.55)' },
  head: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8,
    paddingVertical: 8, backgroundColor: 'transparent',
  },
  iconBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  back: { fontSize: 30, color: Colors.gold, marginTop: -5 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  headTitle: { fontWeight: '700', color: Colors.cream, fontSize: 16 },
  presence: { color: Colors.muted, fontSize: 12, marginTop: 1 },
  onlineDot: {
    position: 'absolute', right: 0, bottom: 0, width: 11, height: 11, borderRadius: 6,
    backgroundColor: '#2e9e62', borderWidth: 2, borderColor: Colors.teal,
  },
  menuDots: { fontSize: 22, color: Colors.gold, fontWeight: '700' },
  dayWrap: { alignItems: 'center', marginVertical: 10 },
  day: {
    backgroundColor: 'rgba(247,244,232,0.14)', color: Colors.muted, fontSize: 11.5, fontWeight: '600',
    borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, overflow: 'hidden',
  },
  row: { flexDirection: 'row' },
  rowPress: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  avatarSpace: { width: 28, height: 28 },
  rowSel: { backgroundColor: 'rgba(245,184,0,0.12)', borderRadius: 14 },
  bubbleWrap: { maxWidth: '80%' },
  bubble: { borderRadius: 18, paddingHorizontal: 11, paddingTop: 8, paddingBottom: 6 },

  // reaction pills — overlap the bubble's bottom edge like WhatsApp
  rxRow: {
    flexDirection: 'row', gap: 4, marginTop: -8, paddingHorizontal: 8, zIndex: 2,
  },
  rxRowMine: { justifyContent: 'flex-end' },
  rxRowTheirs: { justifyContent: 'flex-start' },
  rxPill: {
    backgroundColor: Colors.cream, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 1, borderColor: 'rgba(26,46,44,0.12)',
    shadowColor: '#08302E', shadowOpacity: 0.18, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  rxPillMine: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  rxTxt: { fontSize: 12, color: Colors.ink, fontWeight: '600' },

  // quick-reaction bar docked above the composer while a message is selected
  rxBarWrap: {
    position: 'absolute', bottom: 6, left: 0, right: 0, alignItems: 'center', zIndex: 20,
  },
  rxBar: {
    flexDirection: 'row', gap: 2, backgroundColor: 'rgba(8,48,46,0.92)',
    borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5,
    borderWidth: 1, borderColor: 'rgba(247,244,232,0.18)',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  rxChoice: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rxChoiceOn: { backgroundColor: 'rgba(245,184,0,0.25)' },
  rxChoiceTxt: { fontSize: 22 },

  // message-info sheet
  infoBackdrop: { flex: 1, backgroundColor: 'rgba(4,20,18,0.6)', justifyContent: 'flex-end' },
  infoSheet: {
    backgroundColor: Colors.tealDeep, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 26,
    borderTopWidth: 1, borderColor: 'rgba(247,244,232,0.14)',
  },
  infoHandle: {
    alignSelf: 'center', width: 38, height: 4, borderRadius: 2,
    backgroundColor: 'rgba(247,244,232,0.25)', marginBottom: 12,
  },
  infoTitle: { color: Colors.cream, fontSize: 17, fontWeight: '800', marginBottom: 10 },
  infoQuote: {
    borderLeftWidth: 3, borderLeftColor: Colors.gold, backgroundColor: 'rgba(247,244,232,0.08)',
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 12,
  },
  infoQuoteTxt: { color: Colors.muted, fontSize: 13.5, lineHeight: 18 },
  infoLoading: { color: Colors.muted, fontSize: 14, paddingVertical: 18, textAlign: 'center' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  infoTick: { color: Colors.muted, fontSize: 13, fontWeight: '700', width: 26 },
  infoLabel: { color: Colors.cream, fontSize: 14.5, fontWeight: '600', flex: 1 },
  infoTime: { color: Colors.muted, fontSize: 12.5, fontWeight: '600' },
  infoSection: {
    color: Colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 0.6,
    textTransform: 'uppercase', marginTop: 12, marginBottom: 2,
  },
  infoClose: {
    marginTop: 14, alignSelf: 'center', backgroundColor: 'rgba(247,244,232,0.1)',
    borderRadius: 999, paddingHorizontal: 22, paddingVertical: 9,
    borderWidth: 1, borderColor: 'rgba(247,244,232,0.2)',
  },
  infoCloseTxt: { color: Colors.cream, fontSize: 13.5, fontWeight: '700' },
  mine: { backgroundColor: Colors.gold, alignSelf: 'flex-end' },
  theirs: {
    backgroundColor: Colors.cream, borderWidth: 1, borderColor: 'rgba(26,46,44,0.08)',
    shadowColor: '#08302E', shadowOpacity: 0.14, shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  mineTail: { borderBottomRightRadius: 5 },
  theirsTail: { borderBottomLeftRadius: 5 },
  mineGrouped: { borderBottomRightRadius: 10 },
  theirsGrouped: { borderBottomLeftRadius: 10 },
  mineTxt: { color: Colors.tealDeep, fontSize: 15.5, lineHeight: 21 },
  theirTxt: { color: Colors.ink, fontSize: 15.5, lineHeight: 21 },
  time: { fontSize: 10, marginTop: 2, alignSelf: 'flex-end', marginLeft: 30 },
  timeMine: { color: 'rgba(8,48,46,0.55)' },
  tickRead: { color: '#0f7bb8' },
  tickDim: { color: 'rgba(8,48,46,0.55)' },
  tickFail: { color: '#c03221', fontWeight: '700' },
  timeTheirs: { color: 'rgba(26,46,44,0.45)' },
  attImg: { width: 210, height: 210, borderRadius: 12, marginBottom: 4, backgroundColor: 'rgba(26,46,44,0.08)' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 60 },
  emptyTxt: { color: Colors.muted, fontSize: 15 },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10,
    paddingVertical: 8, paddingRight: 14, backgroundColor: 'transparent',
  },
  round: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  roundGhost: { backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.20)' },
  input: {
    flex: 1, minHeight: 48, backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.2)',
    borderRadius: 24, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12,
    color: Colors.cream, fontSize: 15.5, maxHeight: 110,
  },
  recPill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 42,
    backgroundColor: 'rgba(247,244,232,0.10)', borderWidth: 1, borderColor: 'rgba(247,244,232,0.2)', borderRadius: 21, paddingHorizontal: 15,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#c03221' },
  recTime: { color: Colors.cream, fontWeight: '700', fontSize: 14, fontVariant: ['tabular-nums'] },
  recHint: { color: Colors.muted, fontSize: 13, flex: 1 },
  stageBar: {
    marginHorizontal: 10, marginBottom: 8,
    backgroundColor: Colors.cream, borderWidth: 1, borderColor: Colors.line, borderRadius: 14, padding: 8,
  },
  stageThumb: { width: 44, height: 44, borderRadius: 10, backgroundColor: Colors.line },
  stageThumbPh: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,46,44,0.06)' },
  stageName: { color: Colors.ink, fontSize: 13.5, fontWeight: '600' },
  editBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: 10, marginBottom: 6, paddingHorizontal: 12, paddingVertical: 7,
    backgroundColor: 'rgba(247,244,232,0.14)', borderRadius: 12,
  },
  editTxt: { color: Colors.cream, fontSize: 13, fontWeight: '600' },
  replyArrow: { color: Colors.gold, fontSize: 18, fontWeight: '700', marginRight: 8 },
  quote: {
    alignSelf: 'stretch', borderLeftWidth: 4, borderRadius: 8, padding: 8, marginBottom: 5,
  },
  quoteMine: { borderLeftColor: Colors.gold, backgroundColor: 'rgba(8,48,46,0.15)' },
  quoteTheirs: { borderLeftColor: Colors.gold, backgroundColor: 'rgba(245,184,0,0.14)' },
  quoteName: { fontSize: 12.5, fontWeight: '700' },
  quoteNameTheirs: { color: '#B8860B' },
  quoteTxtMine: { color: 'rgba(8,48,46,0.82)' },
  quoteBody: { fontSize: 13, lineHeight: 17 },
  quoteBodyTheirs: { color: Colors.ink },
  bubbleDel: { opacity: 0.75 },
  delTxt: { fontStyle: 'italic', fontSize: 14.5 },
  viewerBg: { flex: 1, backgroundColor: 'rgba(10,14,12,0.94)', justifyContent: 'center' },
  viewerImg: { width: '100%', height: '82%' },
  viewerX: { position: 'absolute', top: 54, right: 22, color: '#fff', fontSize: 26, fontWeight: '700' },
  onceChip: {
    alignSelf: 'flex-start', marginTop: 5, borderWidth: 1, borderColor: Colors.line,
    borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3,
  },
  onceChipOn: { backgroundColor: Colors.gold, borderColor: Colors.gold },
  onceChipTxt: { fontSize: 11.5, color: Colors.ink, fontWeight: '600' },
  stageX: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,46,44,0.07)' },
});
