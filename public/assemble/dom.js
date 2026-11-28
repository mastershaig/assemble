// Small DOM helpers shared by the Assemble modules.
export const byId = (id) => document.getElementById(id);
export const setVisible = (id, visible) => byId(id).classList.toggle('hidden', !visible);
export const show = (id) => setVisible(id, true);
export const hide = (id) => setVisible(id, false);
export const isHidden = (id) => byId(id).classList.contains('hidden');

// The page has three screens: the start page, the progress checklist and the finished manual.
export function showScreen(screen) {
  setVisible('home', screen === 'home');
  setVisible('result', screen === 'result');
  if (screen !== 'progress') hide('steps');
}
