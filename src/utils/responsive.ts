export interface ResponsiveLayoutMetrics {
  width: number;
  height: number;
  isCompactPhone: boolean;
  isTablet: boolean;
  isLargeTablet: boolean;
  isLandscape: boolean;
  posGridColumns: number;
  dashboardColumns: number;
  contentMaxWidth?: number;
}

export function getResponsiveLayoutMetrics(
  width: number,
  height: number,
): ResponsiveLayoutMetrics {
  const isCompactPhone = width < 380;
  const isTablet = width >= 768;
  const isLargeTablet = width >= 1024;
  const isLandscape = width > height;
  const posGridColumns = width >= 1100 ? 3 : width >= 768 ? 2 : 1;
  const dashboardColumns = width >= 1024 ? 3 : width >= 640 ? 2 : 1;

  return {
    width,
    height,
    isCompactPhone,
    isTablet,
    isLargeTablet,
    isLandscape,
    posGridColumns,
    dashboardColumns,
    contentMaxWidth: isLargeTablet ? 1160 : undefined,
  };
}
