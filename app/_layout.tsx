import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLORS } from '@/constants/theme';
import { useConnectivityMonitor } from '@/hooks/useConnectivityMonitor';

export default function RootLayout() {
  useConnectivityMonitor();

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={COLORS.primary} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.background } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="company-select" />
        <Stack.Screen name="store-select" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="products/add" />
        <Stack.Screen name="barcode-scanner" />
        <Stack.Screen name="sales/index" />
        <Stack.Screen name="sales/[id]" />
        <Stack.Screen name="returns" />
        <Stack.Screen name="suppliers" />
        <Stack.Screen name="purchases" />
        <Stack.Screen name="expenses" />
        <Stack.Screen name="reports" />
        <Stack.Screen name="tax-compliance" />
        <Stack.Screen name="staff" />
        <Stack.Screen name="diagnostics" />
        <Stack.Screen name="printer-settings" />
        <Stack.Screen name="sync-center" />
        <Stack.Screen name="offline-recovery" />
      </Stack>
    </SafeAreaProvider>
  );
}
