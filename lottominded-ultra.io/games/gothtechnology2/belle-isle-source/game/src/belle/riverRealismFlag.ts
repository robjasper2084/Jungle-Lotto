// The splash and the river renderer share the switch without importing Three
// into the opening bundle.
export const DETROIT_RIVER_REALISM_ENABLED=import.meta.env?.VITE_BELLE_RIVER_REALISM==='1';
