# Cross-Platform Printer Compatibility Matrix

**Date:** 2026-12-11

| Printing Transport | Android Phone / Tablet | iPhone / iPad (iOS / iPadOS) | Status |
| :--- | :--- | :--- | :--- |
| **Bluetooth Classic SPP (58mm / 80mm ESC/POS)** | **Supported** (Native Kotlin `HyperCodeThermalPrinter`) | **Unsupported Hardware** (iOS requires MFi certification) | Android: Implemented (HW test pending); iOS: Explicitly blocked with clear message |
| **AirPrint / System Print (`expo-print`)** | **Supported** (Android Print Service) | **Supported** (`UIPrintInteractionController`) | Implemented — Physical AirPrint test pending |
| **PDF Export & Share Sheet (`expo-sharing`)** | **Supported** (Android Share Sheet) | **Supported** (`UIActivityViewController`) | Implemented — Physical device test pending |
| **BLE ESC/POS Thermal Printers** | **Not Yet Verified** (Explicitly guarded) | **Not Yet Verified** (Requires model-specific GATT UUIDs) | Pending physical printer model selection |
| **MFi Thermal Printers** | N/A | **Pending Manufacturer SDK & Protocol String** | Pending MFi hardware model |
