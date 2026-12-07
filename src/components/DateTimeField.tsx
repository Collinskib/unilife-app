import React, { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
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

export function fmtDateTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Tap-to-open date + time picker styled like the app's inputs. Android uses
 * the native calendar then clock dialogs; iOS gets a spinner in a sheet. */
export function DateTimeField({ value, onChange, placeholder, minDate }: {
  value: Date | null;
  onChange: (d: Date) => void;
  placeholder: string;
  minDate?: Date;
}) {
  const [mode, setMode] = useState<'date' | 'time' | null>(null);
  const [draft, setDraft] = useState<Date>(value ?? new Date());

  const open = () => {
    setDraft(value ?? new Date());
    setMode('date');
  };

  const onAndroid = (e: DateTimePickerEvent, d?: Date) => {
    if (e.type === 'dismissed') { setMode(null); return; }
    if (!d) return;
    if (mode === 'date') {
      // Keep the picked calendar day, move on to the clock.
      setDraft(d);
      setMode('time');
    } else {
      const merged = new Date(draft);
      merged.setHours(d.getHours(), d.getMinutes(), 0, 0);
      setMode(null);
      onChange(merged);
    }
  };

  const iosConfirm = () => {
    setMode(null);
    onChange(draft);
  };

  return (
    <>
      <Pressable onPress={open} style={({ pressed }) => [styles.field, pressed && { opacity: 0.8 }]}>
        <Text style={value ? styles.value : styles.ph}>{value ? fmtDateTime(value) : placeholder}</Text>
        <Text style={styles.icon}>📅</Text>
      </Pressable>

      {mode && Platform.OS !== 'ios' && (
        <DateTimePicker
          value={draft}
          mode={mode}
          minimumDate={mode === 'date' ? minDate : undefined}
          onChange={onAndroid}
        />
      )}

      {mode && Platform.OS === 'ios' && (
        <Modal transparent animationType="fade" onRequestClose={() => setMode(null)}>
          <Pressable style={styles.backdrop} onPress={() => setMode(null)}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <Text style={styles.sheetTitle}>{mode === 'date' ? 'Pick a date' : 'Pick a time'}</Text>
              <DateTimePicker
                value={draft}
                mode={mode}
                display="spinner"
                minimumDate={mode === 'date' ? minDate : undefined}
                onChange={(_e, d) => d && setDraft(d)}
                style={{ alignSelf: 'center' }}
              />
              <View style={styles.sheetRow}>
                {mode === 'date' ? (
                  <Pressable style={[styles.sheetBtn, styles.sheetBtnOn]} onPress={() => setMode('time')}>
                    <Text style={styles.sheetBtnTextOn}>Next — time</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable style={styles.sheetBtn} onPress={() => setMode('date')}>
                      <Text style={styles.sheetBtnText}>‹ Date</Text>
                    </Pressable>
                    <Pressable style={[styles.sheetBtn, styles.sheetBtnOn]} onPress={iosConfirm}>
                      <Text style={styles.sheetBtnTextOn}>Done</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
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
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: Colors.cream, borderRadius: Radius.lg, padding: 18, gap: 10 },
  sheetTitle: { color: Colors.ink, fontWeight: '800', fontSize: 16, textAlign: 'center' },
  sheetRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  sheetBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.pill },
  sheetBtnOn: { backgroundColor: Colors.teal },
  sheetBtnText: { color: Colors.ink, fontWeight: '700' },
  sheetBtnTextOn: { color: Colors.cream, fontWeight: '800' },
});
