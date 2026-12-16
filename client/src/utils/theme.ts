export type ThemeId = "dark-gold" | "midnight-indigo" | "tokyo-night";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  preview: {
    bg: string;
    surface: string;
    accent: string;
    text: string;
  };
}

export const THEME_STORAGE_KEY = "manga_archiver_theme";

export const THEMES: ThemeDefinition[] = [
  {
    id: "dark-gold",
    name: "Класична темна",
    description: "Графітовий фон і теплий жовтий акцент",
    preview: {
      bg: "#111113",
      surface: "#1c1c20",
      accent: "#facc15",
      text: "#f4f4f5",
    },
  },
  {
    id: "midnight-indigo",
    name: "Midnight Indigo",
    description: "Глибокий нічно-фіолетовий фон і лавандовий акцент",
    preview: {
      bg: "#0f0d1a",
      surface: "#19162b",
      accent: "#a78bfa",
      text: "#f1efff",
    },
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    description: "Культова палітра Tokyo Night із сапфіровим акцентом",
    preview: {
      bg: "#1a1b26",
      surface: "#24283b",
      accent: "#7aa2f7",
      text: "#c0caf5",
    },
  },
];

export const isThemeId = (value: string | null): value is ThemeId =>
  value === "dark-gold" || value === "midnight-indigo" || value === "tokyo-night";

export const getStoredTheme = (): ThemeId => {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return isThemeId(saved) ? saved : "dark-gold";
};

export const applyTheme = (themeId: ThemeId): void => {
  document.documentElement.setAttribute("data-theme", themeId);
  localStorage.setItem(THEME_STORAGE_KEY, themeId);
};
