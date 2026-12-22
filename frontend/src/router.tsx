import { lazy, Suspense, useMemo } from "react";
import { RootLayout } from "@/components/layout/root-layout";
import { Navigate, RouteProvider, useLocation } from "@/lib/spa-router";
import { Skeleton } from "@/components/ui/skeleton";

const SelectPage = lazy(() => import("@/pages/select").then((module) => ({ default: module.Component })));
const StockDetailPage = lazy(() => import("@/pages/stock-detail").then((module) => ({ default: module.Component })));

function PageFallback() {
  return (
    <div className="flex flex-1 flex-col" aria-label="页面加载中" role="status">
      <div className="h-12 border-b border-border" />
      <div className="mx-auto w-full max-w-[640px] space-y-3 px-4 pt-4">
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
        <Skeleton className="h-14 w-full rounded-lg" />
      </div>
    </div>
  );
}

export function AppRouter() {
  const location = useLocation();
  const route = useMemo(() => {
    const stockMatch = location.pathname.match(/^\/stock\/([^/]+)\/?$/);
    if (stockMatch) return { element: <StockDetailPage />, params: { code: decodeURIComponent(stockMatch[1]) } };
    if (location.pathname === "/select") return { element: <SelectPage />, params: {} };
    return { element: <Navigate to="/select" replace />, params: {} };
  }, [location.pathname]);

  return (
    <RouteProvider
      params={route.params}
      outlet={<Suspense fallback={<PageFallback />}>{route.element}</Suspense>}
    >
      <RootLayout />
    </RouteProvider>
  );
}
