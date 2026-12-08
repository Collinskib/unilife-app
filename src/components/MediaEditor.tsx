import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { mediaFile, pickImageAssets, pickVideoAsset, PickedMedia } from '@/lib/pickImage';
import { showAlert } from '@/lib/alert';
import { Colors, Radius } from '@/constants/theme';

export type GalleryItem = {
  key: string;
  kind: 'existing' | 'new';
  uri: string;
  path?: string;
  file?: PickedMedia;
  cover: boolean;
};

export type CoverVideoValue = {
  uri: string;
  file?: PickedMedia;
  duration?: number | null;
  removed?: boolean;
} | null;

function VideoThumb({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = true; });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" />;
}

/** Shared gallery + short-video editor used by event and listing forms. */
export function MediaEditor({ items, onItems, video, onVideo, max = 5 }: {
  items: GalleryItem[];
  onItems: (items: GalleryItem[]) => void;
  video: CoverVideoValue;
  onVideo: (video: CoverVideoValue) => void;
  max?: number;
}) {
  const addPhotos = async () => {
    const remaining = max - items.length;
    if (remaining <= 0) {
      showAlert('Gallery full', `You can add up to ${max} photos.`);
      return;
    }
    try {
      const assets = await pickImageAssets(remaining);
      if (!assets.length) return;
      const next = [...items];
      assets.forEach((asset, i) => {
        const file = mediaFile(asset, `photo-${Date.now()}-${i}`);
        next.push({
          key: `new-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'new', uri: file.uri, file, cover: false,
        });
      });
      if (!next.some(x => x.cover) && next[0]) next[0].cover = true;
      onItems(next);
    } catch {
      showAlert('Could not open photos', 'Try again.');
    }
  };

  const addVideo = async () => {
    try {
      const asset = await pickVideoAsset();
      if (!asset) return;
      const ms = asset.duration ?? 0;
      if (!ms) {
        showAlert('Video length unavailable', 'Choose a video whose length your phone can read.');
        return;
      }
      if (ms > 10500) {
        showAlert('Video too long', 'Cover videos must be 10 seconds or shorter. Trim it, then try again.');
        return;
      }
      const file = mediaFile(asset, 'cover-video');
      onVideo({ uri: file.uri, file, duration: ms / 1000, removed: false });
    } catch {
      showAlert('Could not open videos', 'Try again.');
    }
  };

  const removeItem = (key: string) => {
    const next = items.filter(x => x.key !== key);
    if (!next.some(x => x.cover) && next[0]) next[0] = { ...next[0], cover: true };
    onItems(next);
  };

  const makeCover = (key: string) => onItems(items.map(x => ({ ...x, cover: x.key === key })));

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>Photos <Text style={styles.optional}>({items.length}/{max} · ★ chooses the cover)</Text></Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        <Pressable onPress={addPhotos} style={[styles.tile, styles.addTile]}>
          <Text style={styles.addIcon}>＋</Text>
          <Text style={styles.addText}>Add photos</Text>
        </Pressable>
        {items.map((item, index) => (
          <View key={item.key} style={[styles.tile, item.cover && styles.tileCover]}>
            <Image source={{ uri: item.uri }} style={styles.tileImg} />
            <Pressable onPress={() => removeItem(item.key)} hitSlop={8} style={styles.removeBtn}><Text style={styles.removeTxt}>×</Text></Pressable>
            <Pressable onPress={() => makeCover(item.key)} hitSlop={8} style={[styles.starBtn, item.cover && styles.starBtnOn]}>
              <Text style={[styles.starTxt, item.cover && styles.starTxtOn]}>★</Text>
            </Pressable>
            {item.cover && <View style={styles.coverPill}><Text style={styles.coverPillTxt}>Cover</Text></View>}
            <Text style={styles.indexTxt}>{index + 1}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={{ height: 10 }} />
      <Text style={styles.label}>Short video cover <Text style={styles.optional}>(optional · max 10s)</Text></Text>
      {video && !video.removed ? (
        <View style={styles.videoBox}>
          <VideoThumb uri={video.uri} />
          <View style={styles.videoShade} />
          <Text style={styles.videoLabel}>▶ {video.duration ? `${video.duration.toFixed(1)}s` : 'Video cover'}</Text>
          <Pressable onPress={() => onVideo(null)} hitSlop={10} style={styles.videoRemove}><Text style={styles.removeTxt}>×</Text></Pressable>
        </View>
      ) : (
        <Pressable onPress={addVideo} style={styles.videoAdd}>
          <View style={styles.playCircle}><Text style={styles.playIcon}>▶</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.videoAddTitle}>Add a video cover</Text>
            <Text style={styles.videoAddHint}>MP4/MOV · up to 10 seconds · plays muted on cards</Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 13, fontWeight: '800', color: Colors.ink },
  optional: { fontSize: 11, fontWeight: '600', color: 'rgba(26,46,44,0.48)' },
  strip: { gap: 10, paddingVertical: 2 },
  tile: { width: 78, height: 78, borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(0,97,83,0.08)' },
  tileCover: { borderWidth: 2, borderColor: Colors.gold },
  tileImg: { width: '100%', height: '100%' },
  addTile: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(0,97,83,0.28)' },
  addIcon: { fontSize: 26, color: Colors.teal, fontWeight: '800' },
  addText: { fontSize: 9, color: Colors.teal, fontWeight: '800', marginTop: 2 },
  removeBtn: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(179,38,30,0.92)', alignItems: 'center', justifyContent: 'center' },
  removeTxt: { color: '#fff', fontSize: 15, fontWeight: '900', marginTop: -2 },
  starBtn: { position: 'absolute', bottom: 4, left: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.42)', alignItems: 'center', justifyContent: 'center' },
  starBtnOn: { backgroundColor: Colors.gold },
  starTxt: { color: '#fff', fontSize: 13 },
  starTxtOn: { color: Colors.tealDeep },
  coverPill: { position: 'absolute', bottom: 5, right: 5, backgroundColor: Colors.gold, borderRadius: Radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
  coverPillTxt: { color: Colors.tealDeep, fontSize: 8, fontWeight: '900', textTransform: 'uppercase' },
  indexTxt: { position: 'absolute', top: 5, left: 7, color: '#fff', fontSize: 10, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 4 },
  videoBox: { height: 126, borderRadius: 20, overflow: 'hidden', backgroundColor: Colors.tealDeep },
  videoShade: { ...(StyleSheet.absoluteFill as object), backgroundColor: 'rgba(0,0,0,0.18)' },
  videoLabel: { position: 'absolute', left: 12, bottom: 10, color: '#fff', fontWeight: '900', fontSize: 12, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 5 },
  videoRemove: { position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(179,38,30,0.92)', alignItems: 'center', justifyContent: 'center' },
  videoAdd: { minHeight: 82, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(0,97,83,0.28)', backgroundColor: 'rgba(0,97,83,0.06)', flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  playCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.teal, alignItems: 'center', justifyContent: 'center' },
  playIcon: { color: Colors.gold, fontWeight: '900', marginLeft: 2 },
  videoAddTitle: { color: Colors.ink, fontWeight: '900', fontSize: 13 },
  videoAddHint: { color: 'rgba(26,46,44,0.52)', fontWeight: '600', fontSize: 11, marginTop: 2 },
});
