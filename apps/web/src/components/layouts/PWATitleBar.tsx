'use client';

import React, { useState, useEffect } from 'react';

// Module-level cache (executed once per session)
let cachedWCOResult: boolean | null = null;
let hasWCOChecked: boolean = false;

export const useWCODetection = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (hasWCOChecked) return cachedWCOResult ?? false;

  hasWCOChecked = true;
  cachedWCOResult = CSS.supports('env(titlebar-area-height)');
  return cachedWCOResult;
};

export const PWATitleBar: React.FC<{ appName: string }> = ({ appName }) => {
  const [wcoSupported, setWcoSupported] = useState<boolean | null>(null);

  useEffect(() => {
    setWcoSupported(useWCODetection());
  }, []);

  if (wcoSupported === null) return null;

  if (wcoSupported) {
    return (
      <div className="wco-title-bar">
        <div className="wco-title-bar-content">
          {appName.slice(0, 16)}
        </div>
      </div>
    );
  }

  return (
    <div className="wco-fallback-header">
      {/* Fallback: existing header content rendered here when WCO not supported */}
    </div>
  );
};
