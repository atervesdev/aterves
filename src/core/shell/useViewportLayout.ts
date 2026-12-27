import { useEffect, useState } from "react";

export function useViewportLayout() {
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440
  );
  const [compactSidebarExpanded, setCompactSidebarExpanded] = useState(false);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isCompactViewport = viewportWidth < 960;

  useEffect(() => {
    if (!isCompactViewport) setCompactSidebarExpanded(false);
  }, [isCompactViewport]);

  const inspectorWidth = viewportWidth < 1100 ? 248 : 296;

  return {
    viewportWidth,
    isCompactViewport,
    compactSidebarExpanded,
    setCompactSidebarExpanded,
    inspectorWidth,
  };
}
