import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError } from '@/lib/api';
import { useCachedResource } from '@/lib/cache';
import { Avatar, Button, Card, Empty } from '@/components/ui';
import { haptic } from '@/components/motion';
import { Colors, Radius } from '@/constants/theme';

export default function QuestionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const res = useCachedResource<any>(`/study/questions/${id}`);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState('');

  const q = res.data?.question;
  const answers: any[] = res.data?.answers ?? [];
  const setData = res.setData;

  const patchQ = (fn: (q: any) => any) =>
    setData((d: any) => (d ? { ...d, question: fn(d.question) } : d));

  const like = async () => {
    try {
      const r = await api.post(`/study/questions/${id}/like`);
      patchQ((x: any) => ({ ...x, liked: r.liked, likes_count: r.likes_count }));
      haptic.light();
    } catch {}
  };

  const toggleClose = async () => {
    try {
      const r = await api.post(`/study/questions/${id}/close`);
      patchQ((x: any) => ({ ...x, is_closed: r.closed }));
      haptic.light();
    } catch (e) {
      if (e instanceof ApiError) setSendErr(e.firstError());
    }
  };

  const upvote = async (a: any) => {
    try {
      const r = await api.post(`/study/answers/${a.id}/upvote`);
      setData((d: any) => d && {
        ...d,
        answers: d.answers.map((x: any) => x.id === a.id
          ? { ...x, upvoted: r.upvoted, upvotes_count: r.upvotes_count } : x),
      });
      haptic.selection();
    } catch {}
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true); setSendErr('');
    try {
      const r = await api.post(`/study/questions/${id}/answers`, { body });
      setData((d: any) => d && {
        ...d,
        answers: [...d.answers, r.answer],
        question: { ...d.question, answers_count: (d.question.answers_count ?? 0) + 1 },
      });
      setDraft('');
      haptic.success();
    } catch (e) {
      setSendErr(e instanceof ApiError ? e.firstError() : 'Could not post answer.');
    } finally { setSending(false); }
  };

  const openPerson = (pid?: number) => { if (pid) router.push(`/person/${pid}`); };

  if (!q) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
          <Text style={styles.headTitle}>Question</Text>
        </View>
        <Text style={styles.loading}>{res.gone ? 'This question is no longer available.' : 'Loading…'}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Text style={styles.back}>‹</Text></Pressable>
        <Text style={styles.headTitle} numberOfLines={1}>Q&amp;A</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 10 }}>
          <View style={styles.tagRow}>
            {!!q.course && <View style={styles.tag}><Text style={styles.tagTxt}>{q.course}</Text></View>}
            {!!q.subject && <View style={[styles.tag, styles.tagDim]}><Text style={styles.tagTxt}>{q.subject}</Text></View>}
            {q.is_closed && <View style={[styles.tag, { backgroundColor: '#f3d9d4' }]}><Text style={[styles.tagTxt, { color: Colors.danger }]}>Closed</Text></View>}
          </View>
          <Text style={styles.qTitle}>{q.title}</Text>
          {!!q.body && <Text style={styles.qBody}>{q.body}</Text>}
          <View style={styles.authorRow}>
            <Pressable onPress={() => openPerson(q.author?.id)}>
              <Avatar uri={q.author?.avatar} name={q.author?.name} size={34} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Pressable onPress={() => openPerson(q.author?.id)}>
                <Text style={styles.authorName} numberOfLines={1}>{q.author?.name ?? 'Student'}</Text>
              </Pressable>
              <Text style={styles.meta} numberOfLines={1}>
                {[q.author?.university, q.time].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable onPress={like} style={styles.likeBtn} hitSlop={8}>
              <Text style={{ fontSize: 17 }}>{q.liked ? '❤️' : '🤍'}</Text>
              <Text style={[styles.likeTxt, q.liked && { color: Colors.danger }]}>{q.likes_count ?? 0}</Text>
            </Pressable>
          </View>
          {q.is_mine && (
            <Button title={q.is_closed ? 'Reopen question' : 'Close question'} kind="ghost" small onPress={toggleClose} />
          )}
        </Card>

        <Text style={styles.answersLabel}>
          {answers.length ? `${answers.length} answer${answers.length === 1 ? '' : 's'}` : 'No answers yet'}
        </Text>

        {answers.length ? answers.map((a) => (
          <Card key={a.id} style={styles.answerCard}>
            <View style={styles.answerTop}>
              <Pressable onPress={() => openPerson(a.author?.id)}>
                <Avatar uri={a.author?.avatar} name={a.author?.name} size={36} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Pressable onPress={() => openPerson(a.author?.id)}>
                  <Text style={styles.authorName} numberOfLines={1}>{a.author?.name ?? 'Student'}</Text>
                </Pressable>
                <Text style={styles.meta} numberOfLines={1}>
                  {[a.author?.university, a.time].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Pressable onPress={() => upvote(a)} style={styles.upvote} hitSlop={8}>
                <Text style={{ fontSize: 15 }}>{a.upvoted ? '▲' : '△'}</Text>
                <Text style={[styles.likeTxt, a.upvoted && { color: Colors.gold }]}>{a.upvotes_count ?? 0}</Text>
              </Pressable>
            </View>
            <Text style={styles.answerBody}>{a.body}</Text>
          </Card>
        )) : <Empty text="Be the first to answer." />}
      </ScrollView>

      {q.is_closed ? (
        <View style={styles.closedBar}>
          <Text style={styles.closedTxt}>This question is closed — answers are off.</Text>
        </View>
      ) : (
        <View style={styles.composer}>
          {!!sendErr && <Text style={styles.err}>{sendErr}</Text>}
          <View style={styles.composerRow}>
            <TextInput
              style={styles.input}
              placeholder="Write an answer…"
              placeholderTextColor="rgba(26,46,44,0.4)"
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <Pressable
              onPress={send}
              disabled={sending || !draft.trim()}
              style={[styles.sendBtn, (sending || !draft.trim()) && { opacity: 0.5 }]}
            >
              <Text style={styles.sendTxt}>{sending ? '…' : 'Send'}</Text>
            </Pressable>
          </View>
        </View>
      )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.teal },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  back: { color: Colors.gold, fontSize: 30, fontWeight: '300', marginTop: -4 },
  headTitle: { color: Colors.cream, fontSize: 18, fontWeight: '800', flex: 1 },
  loading: { color: Colors.muted, textAlign: 'center', marginTop: 40, fontWeight: '600' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  tagDim: { backgroundColor: 'rgba(26,46,44,0.1)' },
  tagTxt: { color: Colors.tealDeep, fontSize: 11.5, fontWeight: '800' },
  qTitle: { fontSize: 20, fontWeight: '800', color: Colors.ink, letterSpacing: -0.3 },
  qBody: { fontSize: 14.5, color: 'rgba(26,46,44,0.8)', lineHeight: 21 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  authorName: { fontSize: 13.5, fontWeight: '800', color: Colors.ink },
  meta: { fontSize: 11.5, color: 'rgba(26,46,44,0.55)', fontWeight: '600' },
  likeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  likeTxt: { fontSize: 12.5, fontWeight: '800', color: 'rgba(26,46,44,0.6)' },
  answersLabel: { color: 'rgba(247,244,232,0.6)', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 4 },
  answerCard: { gap: 8 },
  answerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  upvote: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  answerBody: { fontSize: 14, color: 'rgba(26,46,44,0.85)', lineHeight: 20 },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(247,244,232,0.15)',
    backgroundColor: Colors.tealDeep, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1, backgroundColor: Colors.cream, borderRadius: Radius.md, paddingHorizontal: 14,
    paddingVertical: 10, fontSize: 14, color: Colors.ink, maxHeight: 110,
  },
  sendBtn: { backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 18, paddingVertical: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.35)' },
  sendTxt: { color: Colors.tealDeep, fontWeight: '800', fontSize: 14 },
  closedBar: { padding: 14, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(247,244,232,0.15)', backgroundColor: Colors.tealDeep },
  closedTxt: { color: Colors.muted, fontSize: 13, fontWeight: '600' },
  err: { color: '#ffb4a8', fontSize: 12, fontWeight: '700', marginBottom: 6, textAlign: 'center' },
});
