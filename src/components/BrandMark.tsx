import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { BRAND, COLORS, RADII, SPACING } from '@/constants/theme';

interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <View style={[styles.container, compact && styles.compact]}>
      <Image
        source={require('../../assets/company-logo.jpeg')}
        style={[styles.logo, compact && styles.logoCompact]}
        resizeMode="contain"
      />
      <View style={styles.textGroup}>
        <Text style={[styles.title, compact && styles.titleCompact]}>{BRAND.name}</Text>
        <Text style={styles.tagline}>{BRAND.tagline}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 88,
    height: 88,
    borderRadius: RADII.lg,
    borderWidth: 2,
    borderColor: COLORS.primarySoft,
    backgroundColor: COLORS.white,
  },
  logoCompact: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
  },
  textGroup: {
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primary,
    textAlign: 'center',
  },
  titleCompact: {
    fontSize: 16,
    textAlign: 'left',
  },
  tagline: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.accent,
    marginTop: 2,
  },
});
