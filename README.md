# HyperCode Smart Retail POS Mobile

Official offline-first mobile POS client for **HyperCode Smart Retail OS** (`WE SOLVE. WE BUILD. YOU GROW.`).

## Stack
- **Expo SDK 54** (`~54.0.36`), **React Native 0.81.5**, **Expo Router 6**, **TypeScript** (strict)
- **Persistence & Security:** `expo-sqlite` (WAL + environment-namespaced DBs), `expo-secure-store`, `expo-crypto`
- **Hardware & Connectivity:** `expo-camera`, `@react-native-community/netinfo`, `zustand`

## Setup & Quality Checks
```bash
cp .env.example .env
npm install
npm run typecheck
npm run lint
npm test -- --ci --verbose
npx expo-doctor
```

## Documentation
- [Final Cross-Platform Report (Android, iOS & iPadOS)](docs/FINAL_CROSS_PLATFORM_REPORT.md)
- [Cross-Platform Baseline](docs/CROSS_PLATFORM_BASELINE.md)
- [iOS Compatibility Audit](docs/IOS_COMPATIBILITY_AUDIT.md)
- [Apple Signing Setup Guide](docs/APPLE_SIGNING_SETUP_GUIDE.md)
- [iOS Build Guide](docs/IOS_BUILD_GUIDE.md)
- [Backend P0 Resolution Plan](docs/BACKEND_P0_RESOLUTION_PLAN.md)
- [Production Readiness Checklist](docs/PRODUCTION_READINESS_CHECKLIST.md)
