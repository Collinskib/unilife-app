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
import { AudioBubble, VideoBubble, StageVideo, LinkPreview, firstUrl, fmtSecs, b, type MediaMsg, type Staged } from '@/components/chatMedia';
import ImageEditor from '@/components/ImageEditor';
import AttachSheet from '@/components/AttachSheet';
import MenuSheet from '@/components/MenuSheet';
import ForwardPicker, { type ForwardTarget } from '@/components/ForwardPicker';
import { ChatDateDivider, MessageEntrance, SendButton, useChatAutoScroll } from '@/components/chatFx';
import { haptic } from '@/components/motion';
import { Colors } from '@/constants/theme';

type PendingPayload = {
  body: string; att?: Staged | null; reply?: number | null;
};

type Reaction = { emoji: string; count: number; mine: boolean };
type Msg = MediaMsg & {
  id: number; sender_id: number; sender_name?: string; sender_photo?: string | null;
  body: string; time: string; at?: string;
  status?: 'sending' | 'failed';
  localUri?: string;
  pending?: PendingPayload;
  pinned?: boolean; host?: boolean; edited?: boolean; deleted?: boolean; entering?: boolean;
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

const KIND_LABEL: Record<string, string> = { image: '📷 Photo', audio: '🎤 Voice note', video: '🎬 Video', file: '📄 File' };
const replyPreview = (r: NonNullable<Msg['reply']>) =>
  r.deleted ? '🚫 deleted' : (r.body || KIND_LABEL[r.kind ?? ''] || '…');

function dayLabel(at?: string): string | null {
  if (!at) return null;
  const d = new Date(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === new Date(now.getTime() - 864e5).toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

export default function EventChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Msg[]>([]);
  const [title, setTitle] = useState('Event chat');
  const [pinned, setPinned] = useState<{ id: number; body: string; sender_name?: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [denied, setDenied] = useState(false);
  const [body, setBody] = useState('');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editorOpen, setEditorOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [reportFor, setReportFor] = useState<Msg | null>(null);
  const [fwdMsgs, setFwdMsgs] = useState<Msg[] | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [replying, setReplying] = useState<Msg | null>(null);
  const [att, setAtt] = useState<Staged | null>(null);
  const [recSecs, setRecSecs] = useState(0);
  const [recording, setRecording] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const lastId = useRef(0);
  const listBlurTarget = useRef<ComponentRef<typeof View> | null>(null);
  const seenIds = useRef<Set<number> | null>(null);
  const [headH, setHeadH] = useState(56);
  const recTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const restoreDraft = useChatDraft(`event:${id}`, body, setBody, editing);

  const load = useCallback(async () => {
    try {
      const d = await api.get(`/events/${id}/chat${lastId.current ? `?after=${lastId.current}` : ''}`);
      const initialSync = seenIds.current === null;
      if (d.messages?.length) {
        lastId.current = Math.max(lastId.current, d.messages[d.messages.length - 1].id);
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
      if (d.updates) {
        setItems((old) => old.map((m) => {
          const u = d.updates[m.id];
          if (!u) return m;
          const next = { ...m };
          if (u.deleted && !m.deleted) { next.deleted = true; next.body = ''; next.attachment = null; next.attachment_kind = null; next.reactions = null; }
          else if (u.edited !== !!m.edited || u.body !== m.body) { next.edited = !!u.edited; next.body = u.body; }
          if (u.pinned !== undefined) next.pinned = !!u.pinned;
          if (u.reactions !== undefined) next.reactions = rxFromMap(u.reactions, user?.id);
          return next;
        }));
      }
      if (d.pinned !== undefined) setPinned(d.pinned);
      if (d.host !== undefined) setIsHost(!!d.host);
      if (d.muted !== undefined) setMuted(!!d.muted);
      setDenied(false);
    } catch (e: any) {
      if (e?.status === 403) setDenied(true);
    }
  }, [id, user?.id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => { api.get(`/events/${id}`).then((e) => setTitle(e.title)).catch(() => {}); }, [id]);

  const send = async () => {
    const b = body.trim();
    if (editing) {
      const mid = editing.id; setEditing(null); setBody(''); restoreDraft();
      try {
        await api.post(`/events/${id}/chat`, { do: 'edit', mid, body: b });
        setItems((old) => old.map((m) => m.id === mid ? { ...m, body: b, edited: true } : m));
      } catch (e: any) { showAlert('Couldn’t edit', e instanceof ApiError ? e.firstError() : e?.message); setEditing(editing); setBody(b); }
      return;
    }
    if ((!b && !att) || denied) return;
    setBody('');
    const a = att; setAtt(null);
    const rep = replying; setReplying(null);
    /* eslint-disable react-hooks/purity -- event handler, not render */
    const temp: Msg = {
      id: -Date.now(), sender_id: user?.id ?? 0, body: b,
      time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      at: new Date().toISOString(), status: 'sending',
      attachment_kind: a?.kind ?? null, attachment_name: a?.name ?? null,
      localUri: a?.uri,
      pending: { body: b, att: a, reply: rep?.id ?? null },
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
      const fields: Record<string, any> = { body: p.body };
      if (p.att?.kind === 'video' && p.att.trimEnd) { fields.trim_start = p.att.trimStart ?? 0; fields.trim_end = p.att.trimEnd; }
      if (p.att) fields.kind = p.att.kind;
      if (p.reply) fields.reply_to = p.reply;
      const d = p.att
        ? await apiUpload(`/events/${id}/chat`, { uri: p.att.uri, name: p.att.name, type: p.att.mime }, fields)
        : await api.post(`/events/${id}/chat`, fields);
      if (d.message) {
        haptic.success();
        lastId.current = Math.max(lastId.current, d.message.id);
        setItems((old) => {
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
    const allDeletable = chosen.length > 0 && chosen.every((m) => (m.sender_id === user?.id || isHost) && !m.deleted);
    showAlert(`Delete ${sel.size} message${sel.size === 1 ? '' : 's'}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete for me', onPress: () => delSelGo('me') },
      ...(allDeletable ? [{ text: 'Delete for everyone', style: 'destructive' as const, onPress: () => delSelGo('everyone') }] : []),
    ]);
  };
  const delSelGo = async (forWhom: 'me' | 'everyone') => {
    const ids = [...sel]; setSel(new Set());
    try {
      const d = await api.post(`/events/${id}/chat`, { do: 'delete', for: forWhom, ids: ids.join(',') });
      if (forWhom === 'me') {
        const gone = new Set<number>(d.hidden ?? ids);
        setItems((old) => old.filter((m) => !gone.has(m.id)));
      } else {
        const gone = new Set<number>(d.deleted ?? []);
        setItems((old) => old.map((m) => gone.has(m.id)
          ? { ...m, deleted: true, body: '', attachment: null, attachment_kind: null, pinned: false } : m));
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

  const report = async (reason: string) => {
    const m = reportFor; setReportFor(null);
    if (!m) return;
    try {
      await api.post('/reports', { reportable_type: 'event_message', reportable_id: m.id, reason });
      showAlert('Report sent', 'Thanks — we’ll review it.');
    } catch (e: any) { showAlert('Couldn’t report', e instanceof ApiError ? e.firstError() : e?.message); }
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

  const renderAttachment = (m: Msg) => {
    const mine = m.sender_id === user?.id;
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
    const url = mediaUrl(m.attachment);
    if (!url) return null;
    if (m.attachment_kind === 'image') return (
      <Pressable onPress={() => setViewer(url)}>
        <Image source={{ uri: url }} style={s.attImg} />
      </Pressable>
    );
    if (m.attachment_kind === 'audio') return <AudioBubble uri={url} mine={m.sender_id === user?.id} seed={m.id} />;
    if (m.attachment_kind === 'video') return <VideoBubble uri={url} trimStart={m.trim_start} trimEnd={m.trim_end} />;
    return (
      <View style={b.fileRow}>
        <Text style={{ fontSize: 17 }}>📄</Text>
        <Text numberOfLines={1} style={[b.fileName, m.sender_id === user?.id ? { color: '#fff' } : { color: Colors.ink }]}>
          {m.attachment_name || 'attachment'}
        </Text>
      </View>
    );
  };

  const pinMsg = (mid: number, on: boolean) =>
    api.post(`/events/${id}/chat`, { do: on ? 'pin' : 'unpin', mid }).then(load).catch(() => {});
  const toggleMute = () =>
    api.post(`/events/${id}/chat`, { do: muted ? 'unmute' : 'mute' }).then(() => setMuted(!muted)).catch(() => {});

  const reactTo = async (m: Msg, emoji: string) => {
    haptic.light();
    setSel(new Set());
    try {
      const d = await api.post(`/events/${id}/chat`, { do: 'react', mid: m.id, emoji });
      if (d.reactions !== undefined) {
        setItems((old) => old.map((x) => x.id === m.id ? { ...x, reactions: d.reactions?.length ? d.reactions : null } : x));
      }
    } catch (e: any) { showAlert('Couldn’t react', e instanceof ApiError ? e.firstError() : e?.message); }
  };

  const selecting = sel.size > 0;
  const selOne = sel.size === 1 ? items.find((x) => sel.has(x.id)) : undefined;
  const canEditSel = !!selOne && selOne.sender_id === user?.id && !selOne.deleted && !!selOne.body;
  const canPinSel = isHost && !!selOne && !selOne.deleted;
  const canReplySel = !!selOne && !selOne.deleted;
  const canRepSel = !!selOne && selOne.sender_id !== user?.id;
  const canReactSel = !!selOne && !selOne.deleted
    && selOne.status !== 'sending' && selOne.status !== 'failed';
  const canFwdSel = items.some((m) => sel.has(m.id) && !m.deleted);

  const doForward = async (t: ForwardTarget) => {
    const msgs = fwdMsgs ?? [];
    setFwdMsgs(null); setSel(new Set());
    try {
      for (const m of msgs) {
        await api.post('/forwards', { source_type: 'event_message', source_id: m.id, target_type: t.type, target_id: t.id });
      }
      showAlert('Forwarded', `Sent to ${t.title}.`);
    } catch (e: any) { showAlert('Couldn’t forward', e instanceof ApiError ? e.firstError() : e?.message); }
  };

  const canSend = !!(body.trim() || att);

  // Day separators + WhatsApp-style sender grouping. The speaker label opens a
  // run, the avatar closes it, and timestamps live only on the final bubble.
  type Row = { key: string; sep: string } | { key: string; msg: Msg; first: boolean; last: boolean };
  const { flat, onContentSizeChange } = useChatAutoScroll<Row>();
  const rows = useMemo<Row[]>(() => {
    const final: Row[] = [];
    items.forEach((m, i) => {
      const sep = dayLabel(m.at);
      const prev = items[i - 1];
      const next = items[i + 1];
      const newDay = !prev || dayLabel(prev.at) !== sep;
      if (sep && newDay) final.push({ key: `sep-${m.id}`, sep });
      const first = newDay || prev.sender_id !== m.sender_id;
      const last = !next || next.sender_id !== m.sender_id || dayLabel(next.at) !== sep;
      final.push({ key: `m-${m.id}`, msg: m, first, last });
    });
    return final;
  }, [items]);


  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={s.threadArea}>
          <BlurTargetView ref={listBlurTarget} style={s.blurTarget}>
            <FlatList
              ref={flat}
              data={rows}
              keyExtractor={(r) => r.key}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 12, paddingTop: headH + 10, paddingBottom: 10, flexGrow: 1 }}
              onContentSizeChange={(w, h) => onContentSizeChange(w, h, items.length > 0)}
              onScrollToIndexFailed={({ averageItemLength, index }) => {
                flat.current?.scrollToOffset({ offset: (averageItemLength || 60) * index });
                setTimeout(() => flat.current?.scrollToIndex({ index, viewPosition: 0.5 }), 100);
              }}
              ListEmptyComponent={
                <Text style={s.empty}>{denied ? 'Only the host and people going can read this chat — join the event first.' : 'No messages yet — say hi!'}</Text>
              }
              renderItem={({ item: r }) => {
                if ('sep' in r) return <ChatDateDivider label={r.sep} />;
                const m = r.msg;
                const mine = m.sender_id === user?.id;
                const meta = [r.last ? m.time : '', m.edited ? 'edited' : '', m.pinned ? '📌' : ''].filter(Boolean).join(' · ');
                const showMeta = !!meta || (mine && (m.status === 'sending' || m.status === 'failed'));
                return (
                  <MessageEntrance
                    mine={mine}
                    animate={!!m.entering}
                    onEntered={() => { m.entering = false; }}
                    style={[s.row, { marginBottom: (r.last ? 9 : 2) + (m.reactions?.length ? 8 : 0) }, sel.has(m.id) && s.rowSel]}
                  >
                    <Pressable
                      onLongPress={() => { if (!selecting && m.status !== 'sending' && m.status !== 'failed') setSel(new Set([m.id])); }}
                      onPress={() => {
                        if (selecting) toggleSel(m);
                        else if (m.status === 'failed' && m.pending) void deliver(m);
                      }}
                      delayLongPress={350}
                      style={[s.rowPress, mine && { justifyContent: 'flex-end' }]}>
                      {!mine && (r.last ? (
                        <Pressable onPress={() => m.sender_id && router.push(`/person/${m.sender_id}`)} hitSlop={6}>
                          <Avatar uri={mediaUrl(m.sender_photo)} name={m.sender_name} size={28} />
                        </Pressable>
                      ) : <View style={s.avatarSpace} />)}
                      <View style={s.bubbleWrap}>
                      <View style={[
                        s.bubble,
                        mine ? s.mine : s.theirs,
                        r.last && (mine ? s.mineTail : s.theirsTail),
                        !r.last && (mine ? s.mineGrouped : s.theirsGrouped),
                        m.deleted && s.bubbleDel,
                      ]}>
                        {!mine && r.first && !m.deleted && (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={s.sender}>{m.sender_name}</Text>
                            {!!m.host && <Text style={s.hostTag}>host</Text>}
                          </View>
                        )}
                        {m.deleted
                          ? <Text style={[s.delTxt, mine ? s.mineTxt : s.theirTxt]}>🚫 This message was deleted</Text>
                          : (
                            <>
                              {m.reply && (
                                <Pressable onPress={() => {
                                  const idx = rows.findIndex((x) => 'msg' in x && x.msg.id === m.reply!.id);
                                  if (idx >= 0) flat.current?.scrollToIndex({ index: idx, viewPosition: 0.5 });
                                }} style={[s.quote, mine ? s.quoteMine : s.quoteTheirs]}>
                                  <Text numberOfLines={1} style={[s.quoteName, mine ? s.quoteTxtMine : s.quoteNameTheirs]}>
                                    {m.reply.mine ? 'You' : m.reply.name}
                                  </Text>
                                  <Text numberOfLines={2} style={[s.quoteBody, mine ? s.quoteTxtMine : s.quoteBodyTheirs]}>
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
                            {mine && m.status === 'sending' ? '  ⏱' : mine && m.status === 'failed' ? '  ⚠ tap to retry' : ''}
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
                  {canReplySel && <Pressable onPress={replySel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>↩</Text></Pressable>}
                  {canRepSel && <Pressable onPress={repSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>⚑</Text></Pressable>}
                  {canPinSel && <Pressable onPress={() => { if (selOne) { pinMsg(selOne.id, !selOne.pinned); setSel(new Set()); } }} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>📌</Text></Pressable>}
                  {canEditSel && <Pressable onPress={editSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>✏️</Text></Pressable>}
                  {canFwdSel && <Pressable onPress={() => setFwdMsgs(items.filter((m) => sel.has(m.id) && !m.deleted))} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>➦</Text></Pressable>}
                  <Pressable onPress={delSel} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}><Text style={s.menuDots}>🗑</Text></Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={() => router.back()} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={s.back}>‹</Text>
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.headTitle} numberOfLines={1}>{title}</Text>
                    <Text style={s.headSub}>{isHost ? 'You’re hosting' : 'Event group chat'}</Text>
                  </View>
                  <Pressable onPress={() => router.push(`/event/${id}`)} hitSlop={8}>
                    <Text style={s.headLink}>Event ›</Text>
                  </Pressable>
                  <Pressable onPress={toggleMute} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.6 }]}>
                    <Text style={{ fontSize: 17 }}>{muted ? '🔕' : '🔔'}</Text>
                  </Pressable>
                </>
              )}
            </View>
            {!!pinned && (
              <Pressable style={s.pinBar} onLongPress={() => isHost && pinned && pinMsg(pinned.id, false)}>
                <Text numberOfLines={1} style={s.pinText}>📌 {pinned.body || 'Pinned message'}</Text>
              </Pressable>
            )}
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
                {replying.sender_id === user?.id ? 'You' : (replying.sender_name ?? 'them')}
              </Text>
              <Text numberOfLines={1} style={s.editTxt}>{replying.body || KIND_LABEL[replying.attachment_kind ?? ''] || '…'}</Text>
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
            <Pressable onPress={() => setAttachOpen(true)} disabled={denied} hitSlop={8} style={({ pressed }) => [s.round, s.roundGhost, pressed && { opacity: 0.7 }, denied && { opacity: 0.4 }]}>
              <Text style={{ color: Colors.cream, fontSize: 20, marginTop: -2 }}>＋</Text>
            </Pressable>
            <TextInput
              style={s.input} value={body} onChangeText={(t) => {
                if (!body.trim() && t.trim()) haptic.light();
                setBody(t);
              }}
              placeholder={denied ? 'Join the event to chat' : 'Message the group…'} placeholderTextColor={Colors.muted} multiline
              editable={!denied}
              onSubmitEditing={send} returnKeyType="send" blurOnSubmit />
            {canSend && !denied ? (
              <SendButton onPress={send} />
            ) : (
              <Pressable onPress={toggleRecord} disabled={denied} hitSlop={8} style={({ pressed }) => [s.round, s.roundGhost, pressed && { opacity: 0.7 }, denied && { opacity: 0.4 }]}>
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
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => setAtt(null)} hitSlop={8} style={({ pressed }) => [s.stageX, pressed && { opacity: 0.6 }]}>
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
        visible={!!reportFor} onClose={() => setReportFor(null)}
        title="Report message?" subtitle="Tell us briefly what’s wrong."
        items={['Spam', 'Harassment', 'Unsafe or harmful'].map((reason) => ({
          label: reason, onPress: () => report(reason),
        }))}
      />

      <ForwardPicker
        visible={!!fwdMsgs} onClose={() => setFwdMsgs(null)} onPick={doForward}
        excludeEventId={Number(id)}
      />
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
  headTitle: { fontWeight: '700', color: Colors.cream, fontSize: 16 },
  headSub: { color: Colors.muted, fontSize: 11.5, marginTop: 1 },
  headLink: { color: Colors.gold, fontWeight: '700', fontSize: 13 },
  menuDots: { fontSize: 20, color: Colors.gold, fontWeight: '700' },
  dayWrap: { alignItems: 'center', marginVertical: 10 },
  day: {
    backgroundColor: 'rgba(247,244,232,0.14)', color: Colors.muted, fontSize: 11.5, fontWeight: '600',
    borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, overflow: 'hidden',
  },
  pinBar: {
    backgroundColor: 'rgba(245,184,0,0.15)', paddingHorizontal: 14, paddingVertical: 7,
    borderBottomWidth: 1, borderBottomColor: 'rgba(245,184,0,0.3)',
  },
  pinText: { color: Colors.gold, fontSize: 12.5, fontWeight: '600' },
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
  sender: { fontSize: 12.5, fontWeight: '700', color: '#8a6410' },
  hostTag: { fontSize: 10.5, fontWeight: '800', color: Colors.goldDark, backgroundColor: 'rgba(245,184,0,0.2)', borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden' },
  time: { fontSize: 10, marginTop: 2, alignSelf: 'flex-end', marginLeft: 30 },
  timeMine: { color: 'rgba(8,48,46,0.58)' },
  timeTheirs: { color: 'rgba(26,46,44,0.45)' },
  attImg: { width: 210, height: 210, borderRadius: 12, marginBottom: 4, backgroundColor: 'rgba(26,46,44,0.08)' },
  empty: { color: Colors.muted, textAlign: 'center', marginTop: 60, fontSize: 13.5, paddingHorizontal: 30 },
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
  onceChip: {
    alignSelf: 'flex-start', borderWidth: 1, borderColor: Colors.line,
    borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3,
  },
  onceChipTxt: { fontSize: 11.5, color: Colors.ink, fontWeight: '600' },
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
  stageX: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,46,44,0.07)' },
});
