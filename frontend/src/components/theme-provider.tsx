import { useLayoutEffect, type ReactNode } from "react";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function applySystemTheme() {
  const isDark = typeof window !== "undefined" && window.matchMedia(DARK_QUERY).matches;
  document.documentElement.classList.toggle("dark", isDark);
}

/** 深浅色默认跟随系统，同步挂载 .dark 类名供 Fluid 与自定义变量读取。 */
export function SystemThemeProvider({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    applySystemTheme();
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => applySystemTheme();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return <>{children}</>;
}
