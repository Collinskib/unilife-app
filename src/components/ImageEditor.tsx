import React, { useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Modal, PanResponder, Pressable, StyleSheet, Text, View,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { captureRef } from 'react-native-view-shot';
import Svg, { Polyline } from 'react-native-svg';
import { Colors } from '../constants/theme';

type Pt = { x: number; y: number };
type Stroke = { pts: Pt[]; color: string };
type Rect = { x: number; y: number; w: number; h: number };

// Editor canvas is a fixed-height stage; the image is letterboxed inside it.
const STAGE_H = 380;

// Highlighter palette — semi-transparent so the photo shows through.
const HL_COLORS = [
  'rgba(255,205,60,0.5)',   // yellow
  'rgba(244,120,50,0.55)',  // orange
  'rgba(226,80,70,0.5)',    // red
  'rgba(240,110,180,0.5)',  // pink
  'rgba(80,190,120,0.5)',   // green
  'rgba(100,160,255,0.5)',  // blue
  'rgba(255,255,255,0.55)', // white
];

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

// One draggable corner of the crop frame.
function Corner({ pos, onStart, onMove }: { pos: Pt; onStart: () => void; onMove: (dx: number, dy: number) => void }) {
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: onStart,
    onPanResponderMove: (_e, g) => onMove(g.dx, g.dy),
  });
  return <View {...pan.panHandlers} style={[s.corner, { left: pos.x - 16, top: pos.y - 16 }]} />;
}

export default function ImageEditor({ uri, visible, onDone, onCancel }: {
  uri: string; visible: boolean;
  onDone: (uri: string) => void; onCancel: () => void;
}) {
  // Inner mounts only while open → state initializes fresh from props.
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      {visible && <EditorInner uri={uri} onDone={onDone} onCancel={onCancel} />}
    </Modal>
  );
}

function EditorInner({ uri, onDone, onCancel }: {
  uri: string; onDone: (uri: string) => void; onCancel: () => void;
}) {
  const [img, setImg] = useState(uri);          // current working image
  const [history, setHistory] = useState<string[]>([]);
  const [mode, setMode] = useState<'none' | 'crop' | 'draw'>('none');
  const [nat, setNat] = useState({ w: 1, h: 1 }); // natural px
  const [stageW, setStageW] = useState(360);
  const [crop, setCrop] = useState<Rect | null>(null);
  const cropStart = useRef<Rect | null>(null);
  const [imgOff, setImgOff] = useState<Pt>({ x: 0, y: 0 }); // image pan offset (stage px)
  const imgOffStart = useRef<Pt>({ x: 0, y: 0 });
  const [measured, setMeasured] = useState(false);

  React.useEffect(() => {
    if (measured) return;
    Image.getSize(uri, (w, h) => { setNat({ w, h }); setMeasured(true); }, () => setMeasured(true));
  }, [uri, measured]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [live, setLive] = useState<Pt[]>([]);
  const [color, setColor] = useState(HL_COLORS[0]);
  const [busy, setBusy] = useState(false);
  const stage = useRef<any>(null);

  // Displayed image rect inside the stage (resizeMode=contain letterbox math)
  const scale = Math.min(stageW / nat.w, STAGE_H / nat.h);
  const disp = {
    w: nat.w * scale, h: nat.h * scale, scale,
    x: (stageW - nat.w * scale) / 2, y: (STAGE_H - nat.h * scale) / 2,
  };

  const enterCrop = () => {
    setImgOff({ x: 0, y: 0 });
    setCrop({ x: disp.x + disp.w * 0.08, y: disp.y + disp.h * 0.08, w: disp.w * 0.84, h: disp.h * 0.84 });
    setMode('crop');
  };

  const moveCorner = (which: number) => (dx: number, dy: number) => {
    const st = cropStart.current; if (!st) return;
    const min = 40;
    setCrop(() => {
      let { x, y, w, h } = st;
      if (which === 0) { x += dx; y += dy; w -= dx; h -= dy; }        // top-left
      if (which === 1) { y += dy; w += dx; h -= dy; }                // top-right
      if (which === 2) { x += dx; w -= dx; h += dy; }                // bottom-left
      if (which === 3) { w += dx; h += dy; }                         // bottom-right
      if (w < min || h < min) return st;
      x = clamp(x, disp.x, disp.x + disp.w - min);
      y = clamp(y, disp.y, disp.y + disp.h - min);
      w = clamp(w, min, disp.x + disp.w - x);
      h = clamp(h, min, disp.y + disp.h - y);
      return { x, y, w, h };
    });
  };

  // Drag the whole crop frame to reposition it (fresh responder per render so
  // closures always see the latest crop rect).
  // eslint-disable-next-line react-hooks/refs -- gesture callbacks, not render
  const framePan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { cropStart.current = crop; },
    onPanResponderMove: (_e, g) => {
      const st = cropStart.current; if (!st) return;
      const nx = clamp(st.x + g.dx, disp.x, disp.x + disp.w - st.w);
      const ny = clamp(st.y + g.dy, disp.y, disp.y + disp.h - st.h);
      setCrop({ ...st, x: nx, y: ny });
    },
  });

  // Keep the panned image covering the crop frame: its displayed origin is
  // disp + off, so off is bounded so the image rect always contains the frame.
  const clampOff = (off: Pt, c: Rect): Pt => ({
    x: clamp(off.x, c.x + c.w - (disp.x + disp.w), c.x - disp.x),
    y: clamp(off.y, c.y + c.h - (disp.y + disp.h), c.y - disp.y),
  });
  const off = mode === 'crop' && crop ? clampOff(imgOff, crop) : { x: 0, y: 0 };

  // Drag the image itself under the crop frame (touches that miss the frame
  // and its corners fall through to the stage and land here).
  // eslint-disable-next-line react-hooks/refs -- gesture callbacks, not render
  const imgPan = PanResponder.create({
    onStartShouldSetPanResponder: () => mode === 'crop' && !!crop,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => { imgOffStart.current = off; },
    onPanResponderMove: (_e, g) => {
      const c = crop; if (!c) return;
      setImgOff(clampOff({ x: imgOffStart.current.x + g.dx, y: imgOffStart.current.y + g.dy }, c));
    },
  });

  const applyCrop = async () => {
    if (!crop) return;
    setBusy(true);
    try {
      const px = {
        originX: Math.max(0, (crop.x - (disp.x + off.x)) / disp.scale),
        originY: Math.max(0, (crop.y - (disp.y + off.y)) / disp.scale),
        width: Math.min(nat.w, crop.w / disp.scale),
        height: Math.min(nat.h, crop.h / disp.scale),
      };
      const r = await ImageManipulator.manipulateAsync(img, [{ crop: px }], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
      setHistory((h) => [...h, img]);
      setImg(r.uri); setMode('none'); setCrop(null); cropStart.current = null; setImgOff({ x: 0, y: 0 });
      Image.getSize(r.uri, (w, h) => setNat({ w, h }), () => {});
    } catch { /* keep original */ } finally { setBusy(false); }
  };

  const applyRotate = async (deg: number) => {
    setBusy(true);
    try {
      const r = await ImageManipulator.manipulateAsync(img, [{ rotate: deg }], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
      setHistory((h) => [...h, img]);
      setImg(r.uri); setStrokes([]); setCrop(null); cropStart.current = null; setImgOff({ x: 0, y: 0 }); setMode('none');
      Image.getSize(r.uri, (w, h) => setNat({ w, h }), () => {});
    } catch { /* keep original */ } finally { setBusy(false); }
  };

  // Freehand highlight strokes, recorded in stage coords and drawn via Svg.
  // Fresh responder per render → closures always see current state.
  const drawPan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      const { locationX, locationY } = e.nativeEvent;
      setLive([{ x: locationX, y: locationY }]);
    },
    onPanResponderMove: (e) => {
      const { locationX, locationY } = e.nativeEvent;
      setLive((p) => [...p, { x: locationX, y: locationY }]);
    },
    onPanResponderRelease: () => {
      setLive((p) => { if (p.length > 1) setStrokes((st) => [...st, { pts: p, color }]); return []; });
    },
  });

  // Bake strokes into the bitmap via a view capture.
  const bakeDraw = async () => {
    setBusy(true);
    try {
      const out = await captureRef(stage, { format: 'jpg', quality: 0.92 });
      setHistory((h) => [...h, img]);
      setImg(out); setStrokes([]); setMode('none');
      Image.getSize(out, (w, h) => setNat({ w, h }), () => {});
    } catch { /* keep original */ } finally { setBusy(false); }
  };

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setImg(prev);
      Image.getSize(prev, (w, hh) => setNat({ w, h: hh }), () => {});
      return h.slice(0, -1);
    });
    setStrokes([]); setCrop(null); cropStart.current = null; setImgOff({ x: 0, y: 0 }); setMode('none');
  };

  return (
    <View style={s.root}>
      <View style={s.bar}>
        <Pressable onPress={onCancel} hitSlop={10}><Text style={s.barTxt}>Cancel</Text></Pressable>
        <Text style={s.title}>Edit photo</Text>
        <Pressable onPress={() => onDone(img)} hitSlop={10}><Text style={[s.barTxt, { color: Colors.gold }]}>Done</Text></Pressable>
      </View>

      <View ref={stage} collapsable={false} style={s.stage}
        onLayout={(e) => setStageW(e.nativeEvent.layout.width)}
        {...(mode === 'draw' ? drawPan.panHandlers : mode === 'crop' ? imgPan.panHandlers : {})}>
        <View style={[StyleSheet.absoluteFill, { transform: [{ translateX: off.x }, { translateY: off.y }] }]}>
          <Image source={{ uri: img }} style={s.img} resizeMode="contain" />
        </View>

        {mode === 'draw' && (
          <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
            {[...strokes, live.length ? { pts: live, color } : null].filter(Boolean).map((st, i) => (
              <Polyline key={i} points={st!.pts.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none" stroke={st!.color} strokeWidth={16}
                strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </Svg>
        )}

        {mode === 'crop' && crop && (
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View style={[s.dim, { top: 0, left: 0, right: 0, height: crop.y }]} />
            <View style={[s.dim, { top: crop.y + crop.h, left: 0, right: 0, bottom: 0 }]} />
            <View style={[s.dim, { top: crop.y, left: 0, width: crop.x, height: crop.h }]} />
            <View style={[s.dim, { top: crop.y, left: crop.x + crop.w, right: 0, height: crop.h }]} />
            <View {...framePan.panHandlers} style={[s.frame, { left: crop.x, top: crop.y, width: crop.w, height: crop.h }]}>
              {[{ left: '33.333%', top: 0, bottom: 0, width: 1 }, { left: '66.666%', top: 0, bottom: 0, width: 1 },
                { top: '33.333%', left: 0, right: 0, height: 1 }, { top: '66.666%', left: 0, right: 0, height: 1 }].map((ln, i) => (
                <View key={i} style={[s.gridLine, ln as any]} />
              ))}
              {/* L-bracket corners — pro-tool framing mark instead of a full border */}
              <View style={[s.bracket, { left: -2, top: -2, borderRightWidth: 0, borderBottomWidth: 0 }]} />
              <View style={[s.bracket, { right: -2, top: -2, borderLeftWidth: 0, borderBottomWidth: 0 }]} />
              <View style={[s.bracket, { left: -2, bottom: -2, borderRightWidth: 0, borderTopWidth: 0 }]} />
              <View style={[s.bracket, { right: -2, bottom: -2, borderLeftWidth: 0, borderTopWidth: 0 }]} />
            </View>
            {[
              { x: crop.x, y: crop.y }, { x: crop.x + crop.w, y: crop.y },
              { x: crop.x, y: crop.y + crop.h }, { x: crop.x + crop.w, y: crop.y + crop.h },
            ].map((p, i) => (
              <Corner key={i} pos={p}
                onStart={() => { cropStart.current = crop; }}
                onMove={moveCorner(i)} />
            ))}
          </View>
        )}

        {busy && <View style={s.busy}><ActivityIndicator color="#fff" size="large" /></View>}
      </View>

      {mode === 'crop' ? (
        <View style={s.tools}>
          <Pressable onPress={() => { setMode('none'); setCrop(null); cropStart.current = null; setImgOff({ x: 0, y: 0 }); }} style={s.tool}><Text style={s.toolTxt}>Cancel</Text></Pressable>
          <Pressable onPress={applyCrop} style={[s.tool, s.toolGo]}><Text style={[s.toolTxt, s.toolGoTxt]}>Apply crop</Text></Pressable>
        </View>
      ) : mode === 'draw' ? (
        <>
          <View style={s.swatches}>
            {HL_COLORS.map((c) => (
              <Pressable key={c} onPress={() => setColor(c)}
                style={[s.swatch, { backgroundColor: c }, color === c && s.swatchOn]} />
            ))}
          </View>
          <View style={s.tools}>
            <Pressable onPress={() => setStrokes((st) => st.slice(0, -1))} disabled={!strokes.length} style={[s.tool, !strokes.length && { opacity: 0.4 }]}><Text style={s.toolTxt}>Undo stroke</Text></Pressable>
            <Pressable onPress={() => { setStrokes([]); setMode('none'); }} style={s.tool}><Text style={s.toolTxt}>Cancel</Text></Pressable>
            <Pressable onPress={bakeDraw} style={[s.tool, s.toolGo]}><Text style={[s.toolTxt, s.toolGoTxt]}>Apply</Text></Pressable>
          </View>
        </>
      ) : (
        <View style={s.tools}>
          <Pressable onPress={enterCrop} style={s.tool}><Text style={s.toolTxt}>✂ Crop</Text></Pressable>
          <Pressable onPress={() => applyRotate(-90)} style={s.tool}><Text style={s.toolTxt}>⟲ Rotate</Text></Pressable>
          <Pressable onPress={() => setMode('draw')} style={s.tool}><Text style={s.toolTxt}>🖍 Highlight</Text></Pressable>
          <Pressable onPress={undo} disabled={!history.length} style={[s.tool, !history.length && { opacity: 0.4 }]}>
            <Text style={s.toolTxt}>↩ Undo</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#141a16' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 54, paddingBottom: 14 },
  barTxt: { color: '#fff', fontSize: 16, fontWeight: '600' },
  title: { color: '#fff', fontSize: 16, fontFamily: 'Georgia' },
  stage: { height: STAGE_H, marginHorizontal: 8, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0d120f' },
  img: { width: '100%', height: '100%' },
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' },
  frame: { position: 'absolute' },
  bracket: { position: 'absolute', width: 22, height: 22, borderColor: Colors.gold, borderWidth: 3.5, borderRadius: 2 },
  gridLine: { position: 'absolute', backgroundColor: 'rgba(247,244,232,0.28)' },
  corner: { position: 'absolute', width: 32, height: 32, borderRadius: 16, backgroundColor: '#fff', borderWidth: 2, borderColor: Colors.gold },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,.35)' },
  swatches: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingTop: 16 },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' },
  swatchOn: { borderColor: '#fff', transform: [{ scale: 1.15 }] },
  tools: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, padding: 18 },
  tool: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.12)' },
  toolGo: { backgroundColor: Colors.gold },
  toolTxt: { color: '#fff', fontSize: 15, fontWeight: '600' },
  toolGoTxt: { color: Colors.tealDeep },
});
