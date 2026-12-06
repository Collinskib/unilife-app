import { StyleSheet } from 'react-native';

// UniLife palette — George's spec: dark teal + gold + cream
export const Colors = {
  teal: '#0B3D3A',
  tealDeep: '#08302E',
  tealLight: '#11504C',
  gold: '#F5B800',
  goldDark: '#D9A100',
  cream: '#F7F4E8',
  ink: '#1A2E2C',
  white: '#FFFFFF',
  muted: 'rgba(247,244,232,0.7)',
  line: 'rgba(26,46,44,0.12)',
  danger: '#C0392B',
};

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  pill: 999,
};

// Elevation tiers — soft, diffuse, teal-tinted (RN can't stack two shadows,
// so each tier is one wide soft shadow + a hairline border for crispness).
export const Shadows = {
  card: {
    shadowColor: '#08302E', shadowOpacity: 0.14, shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 }, elevation: 6,
  },
  cardSoft: {
    shadowColor: '#08302E', shadowOpacity: 0.08, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  glowGold: {
    shadowColor: '#F5B800', shadowOpacity: 0.35, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
};

export const Hairline = StyleSheet.hairlineWidth;
