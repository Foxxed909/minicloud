import { useState, useEffect } from 'react';
import { Sun, Moon } from 'lucide-react';

export function useDriveTheme() {
  const [light, setLight] = useState(false);
  useEffect(() => {
    try {
      setLight(localStorage.getItem('minicloud-theme') === 'light');
    } catch {}
  }, []);
  const toggle = (
    <button
      type="button"
      className="themeToggle"
      aria-label={light ? 'Dark mode' : 'Light mode'}
      onClick={() => {
        setLight(!light);
        try {
          localStorage.setItem('minicloud-theme', light ? 'dark' : 'light');
        } catch {}
      }}
    >
      {light ? <Moon size={19} /> : <Sun size={19} />}
    </button>
  );
  return { light, toggle };
}
