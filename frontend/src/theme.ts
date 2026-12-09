// Light / dark mode. The choice is saved on this device and applied by setting
// data-theme on <html>; index.css has the colours for each. index.html applies
// the saved theme before the page draws, so there's no flash of the wrong one.

export type Theme = 'dark' | 'light'

const THEME_KEY = 'theme'

export function getTheme(): Theme {
  return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
}

export function setTheme(theme: Theme) {
  localStorage.setItem(THEME_KEY, theme)
  document.documentElement.dataset.theme = theme
}
