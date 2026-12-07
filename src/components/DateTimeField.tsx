import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Radius } from '@/constants/theme';

// "2026-12-05 18:00" — the format the API expects.
export function toApiDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function parseApiDateTime(s?: string | null): Date | null {
  if (!s) return null;
  // Server stores wall-clock event times (app tz is UTC, web forms submit
  // naive local time) — parse the clock face, ignoring any tz suffix, so a
  // 18:00 event round-trips as 18:00 on the user's device.
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WDOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function fmtDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Pure-JS date + time picker — no native modules, so it ships over OTA.
 * Calendar grid, then hour/minute steppers, styled to the app. */
export function DateTimeField({ value, onChange, placeholder, minDate }: {
  value: Date | null;
  onChange: (d: Date) => void;
  placeholder: string;
  minDate?: Date;
}) {
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState<'date' | 'time'>('date');
  const [draft, setDraft] = useState<Date>(value ?? new Date());
  const [monthCursor, setMonthCursor] = useState<Date>(value ?? new Date());

  const openPicker = () => {
    const base = value ?? new Date();
    setDraft(base);
    setMonthCursor(base);
    setScreen('date');
    setOpen(true);
  };

  // Build the visible month grid: weeks of Mon-first day cells.
  const weeks = useMemo(() => {
    const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7; // Mon=0
    const daysInMonth = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(monthCursor.getFullYear(), monthCursor.getMonth(), d));
    while (cells.length % 7) cells.push(null);
    const rows: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [monthCursor]);

  const min = minDate ? new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate()) : null;
  const disabled = (d: Date) => !!min && d < min;
  const today = new Date();

  const shiftMonth = (dir: number) => setMonthCursor(m => new Date(m.getFullYear(), m.getMonth() + dir, 1));
  const shiftHour = (dir: number) => setDraft(d => { const n = new Date(d); n.setHours((n.getHours() + dir + 24) % 24); return n; });
  const shiftMinute = (dir: number) => setDraft(d => { const n = new Date(d); n.setMinutes((n.getMinutes() + dir * 5 + 60) % 60); return n; });

  const pickDay = (d: Date) => {
    if (disabled(d)) return;
    const n = new Date(draft);
    n.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    setDraft(n);
    setScreen('time');
  };

  const confirm = () => {
    setOpen(false);
    onChange(draft);
  };

  const p2 = (n: number) => String(n).padStart(2, '0');

  return (
    <>
      <Pressable onPress={openPicker} style={({ pressed }) => [styles.field, pressed && { opacity: 0.8 }]}>
        <Text style={value ? styles.value : styles.ph}>{value ? fmtDateTime(value) : placeholder}</Text>
        <Text style={styles.icon}>📅</Text>
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            {screen === 'date' ? (
              <>
                <View style={styles.monthRow}>
                  <Pressable onPress={() => shiftMonth(-1)} hitSlop={12} style={styles.navBtn}><Text style={styles.navText}>‹</Text></Pressable>
                  <Text style={styles.monthTitle}>{MONTHS[monthCursor.getMonth()]} {monthCursor.getFullYear()}</Text>
                  <Pressable onPress={() => shiftMonth(1)} hitSlop={12} style={styles.navBtn}><Text style={styles.navText}>›</Text></Pressable>
                </View>
                <View style={styles.wdRow}>
                  {WDOW.map((w, i) => <Text key={i} style={styles.wdCell}>{w}</Text>)}
                </View>
                {weeks.map((week, wi) => (
                  <View key={wi} style={styles.weekRow}>
                    {week.map((d, di) => {
                      if (!d) return <View key={di} style={styles.dayCell} />;
                      const sel = sameDay(d, draft);
                      const dis = disabled(d);
                      return (
                        <Pressable key={di} style={[styles.dayCell, sel && styles.dayCellOn, !sel && sameDay(d, today) && styles.dayCellToday, dis && { opacity: 0.25 }]}
                          onPress={() => pickDay(d)}>
                          <Text style={[styles.dayText, sel && styles.dayTextOn]}>{d.getDate()}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
                <View style={styles.footerRow}>
                  <Pressable onPress={() => setOpen(false)} hitSlop={8}><Text style={styles.cancel}>Cancel</Text></Pressable>
                  <Text style={styles.hint}>Tap a day to pick the time</Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.sheetTitle}>{DAYS[draft.getDay()]}, {draft.getDate()} {MONTHS[draft.getMonth()]} — set time</Text>
                <View style={styles.timeRow}>
                  <View style={styles.timeCol}>
                    <Pressable onPress={() => shiftHour(1)} hitSlop={10} style={styles.stepBtn}><Text style={styles.stepText}>▲</Text></Pressable>
                    <Text style={styles.timeNum}>{p2(draft.getHours())}</Text>
                    <Pressable onPress={() => shiftHour(-1)} hitSlop={10} style={styles.stepBtn}><Text style={styles.stepText}>▼</Text></Pressable>
                  </View>
                  <Text style={styles.timeColon}>:</Text>
                  <View style={styles.timeCol}>
                    <Pressable onPress={() => shiftMinute(1)} hitSlop={10} style={styles.stepBtn}><Text style={styles.stepText}>▲</Text></Pressable>
                    <Text style={styles.timeNum}>{p2(draft.getMinutes())}</Text>
                    <Pressable onPress={() => shiftMinute(-1)} hitSlop={10} style={styles.stepBtn}><Text style={styles.stepText}>▼</Text></Pressable>
                  </View>
                </View>
                <View style={styles.quickRow}>
                  {[['Morning', 9], ['Noon', 12], ['Afternoon', 14], ['Evening', 18], ['Night', 20]].map(([label, h]) => (
                    <Pressable key={label as string} style={styles.quickChip}
                      onPress={() => setDraft(d => { const n = new Date(d); n.setHours(h as number, 0, 0, 0); return n; })}>
                      <Text style={styles.quickText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.footerRow}>
                  <Pressable onPress={() => setScreen('date')} hitSlop={8}><Text style={styles.cancel}>‹ Date</Text></Pressable>
                  <Pressable onPress={confirm} style={styles.doneBtn}><Text style={styles.doneText}>Done</Text></Pressable>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.cream, borderRadius: Radius.md,
    paddingHorizontal: 14, paddingVertical: 13,
    borderWidth: 1, borderColor: 'rgba(26,46,44,0.15)',
  },
  value: { flex: 1, color: Colors.ink, fontSize: 14.5, fontWeight: '600' },
  ph: { flex: 1, color: 'rgba(26,46,44,0.4)', fontSize: 14.5, fontWeight: '600' },
  icon: { fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 16, gap: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  navBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(8,48,46,0.08)', alignItems: 'center', justifyContent: 'center' },
  navText: { color: Colors.tealDeep, fontSize: 22, fontWeight: '800', marginTop: -2 },
  monthTitle: { color: Colors.ink, fontSize: 16, fontWeight: '800' },
  wdRow: { flexDirection: 'row' },
  wdCell: { flex: 1, textAlign: 'center', color: 'rgba(26,46,44,0.45)', fontSize: 11, fontWeight: '800', paddingVertical: 4 },
  weekRow: { flexDirection: 'row' },
  dayCell: { flex: 1, aspectRatio: 1, margin: 1.5, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  dayCellOn: { backgroundColor: Colors.gold },
  dayCellToday: { borderWidth: 1.5, borderColor: Colors.teal },
  dayText: { color: Colors.ink, fontSize: 13.5, fontWeight: '600' },
  dayTextOn: { color: Colors.tealDeep, fontWeight: '800' },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  cancel: { color: 'rgba(26,46,44,0.6)', fontWeight: '700', fontSize: 14, paddingVertical: 6, paddingHorizontal: 4 },
  hint: { color: 'rgba(26,46,44,0.4)', fontSize: 11.5, fontWeight: '600' },
  sheetTitle: { color: Colors.ink, fontWeight: '800', fontSize: 15, textAlign: 'center', marginBottom: 4 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 8 },
  timeCol: { alignItems: 'center', gap: 6 },
  timeNum: { color: Colors.ink, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'], minWidth: 76, textAlign: 'center' },
  timeColon: { color: Colors.ink, fontSize: 38, fontWeight: '800', marginTop: -4 },
  stepBtn: { width: 56, height: 38, borderRadius: Radius.md, backgroundColor: 'rgba(8,48,46,0.08)', alignItems: 'center', justifyContent: 'center' },
  stepText: { color: Colors.tealDeep, fontSize: 15, fontWeight: '800' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingVertical: 6 },
  quickChip: { backgroundColor: 'rgba(8,48,46,0.08)', borderRadius: Radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  quickText: { color: Colors.ink, fontSize: 12, fontWeight: '700' },
  doneBtn: { backgroundColor: Colors.teal, borderRadius: Radius.pill, paddingHorizontal: 24, paddingVertical: 10 },
  doneText: { color: Colors.cream, fontWeight: '800', fontSize: 14 },
});
