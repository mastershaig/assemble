// The manual currently on screen (null on the start page).
let current = null;

export const currentManual = () => current;
export function setCurrentManual(manual) { current = manual; }
