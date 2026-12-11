# Performance Report — HyperCode Smart Retail POS Mobile (Day 2)

**Test Environment:** Jest (`jest-expo`) running `tests/performance-benchmark.test.ts` with deterministic in-memory `SqliteAdapter` on Windows host.  
**Note:** Native device cold-start and physical Android SQLite disk I/O timings depend on target hardware and require an Android preview/release build for on-device profiling.

---

## 1. Measured Dataset Benchmarks (100 to 10,000 Products)

Executed via `npm test -- --ci --verbose` (`tests/performance-benchmark.test.ts`):

| Dataset Size | Batch Upsert (ms) | Indexed Search (ms) | Barcode Lookup (ms) | 10-Item GST Cart Calc (ms) | Atomic Local Checkout (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| **100 products** | 5 ms | 3 ms | 2 ms | 2 ms | 6 ms |
| **500 products** | 17 ms | 2 ms | 1 ms | 1 ms | 3 ms |
| **1,000 products** | 47 ms | 3 ms | 2 ms | 1 ms | 9 ms |
| **5,000 products** | 149 ms | 11 ms | 13 ms | 1 ms | 35 ms |
| **10,000 products** | 327 ms | 29 ms | 20 ms | < 1 ms | 68 ms |

---

## 2. Optimizations Implemented in Day 2
- **FlatList Virtualization:** Replaced `ScrollView` `.map()` in `app/(tabs)/pos.tsx`, `app/(tabs)/products.tsx`, `app/(tabs)/inventory.tsx`, and `app/sales/index.tsx` with `FlatList` (`initialNumToRender`, `maxToRenderPerBatch`, `windowSize`, incremental `onEndReached` pagination).
- **Indexed SQLite Queries:** Added `idx_products_cache_sku` and `idx_products_cache_category` in `002_day2_catalogue_and_sales.ts` alongside `idx_products_cache_company_name` and `idx_products_cache_barcode`.
- **Debounced Search:** Added 150ms search debounce in POS and Product Catalogue screens.
- **Memoized Calculations:** `calculateCartTotals` and filtered product/category lists are wrapped in `useMemo`.
- **Batch Transactional Writes:** `upsertProductsCache` and `replaceCatalogueCacheAtomically` wrap all inserts in a single `withTransactionAsync` block.
