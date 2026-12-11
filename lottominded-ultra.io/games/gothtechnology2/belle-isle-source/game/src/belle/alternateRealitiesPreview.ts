/** Experimental display-only look. The original WebGL scene, materials and quality stay unchanged. */
export type AlternateStyle = 'original' | 'noir';
export const NOIR_FILTER_ID = 'belle-alternate-noir-v1';
export function normalizeAlternateStyle(value: unknown): AlternateStyle {
  return value === 'noir' ? 'noir' : 'original';
}
export function alternateDisplayFilter(style: unknown, immersive: boolean): string | null {
  return !immersive && normalizeAlternateStyle(style) === 'noir' ? `url("#${NOIR_FILTER_ID}")` : null;
}
// Preserve strongly red pixels (including their reflections) over contrast-graded grayscale.
// This is a screen-color approximation, not a material/emissive-object mask.
export const NOIR_FILTER_MARKUP = `<defs><filter id="${NOIR_FILTER_ID}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="gray"/>
  <feComponentTransfer in="gray" result="graded"><feFuncR type="linear" slope="1.15" intercept="-.075"/><feFuncG type="linear" slope="1.15" intercept="-.075"/><feFuncB type="linear" slope="1.15" intercept="-.075"/></feComponentTransfer>
  <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 -4 0 0 -.2" result="redOverGreen"/>
  <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 0 -4 0 -.2" result="redOverBlue"/>
  <feComposite in="redOverGreen" in2="redOverBlue" operator="in" result="redMask"/>
  <feComposite in="SourceGraphic" in2="redMask" operator="in" result="redAccent"/>
  <feComposite in="redAccent" in2="graded" operator="over"/>
</filter></defs>`;

export function installAlternateRealitiesPreview(canvas: HTMLCanvasElement) {
  const settings = document.getElementById('settings');
  if (!settings || document.getElementById('alternate-realities-preview')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true'); svg.style.position = 'absolute';
  svg.style.pointerEvents = 'none'; svg.innerHTML = NOIR_FILTER_MARKUP;
  document.body.append(svg);
  const field = document.createElement('fieldset');
  field.id = 'alternate-realities-preview';
  field.innerHTML = `<legend>Alternate Realities · experimental</legend>
    <label for="alternate-style">Artistic style</label>
    <select id="alternate-style" aria-describedby="alternate-style-status">
      <option value="original">Original rendering</option>
      <option value="noir">Detroit Noir · preview</option>
      <option value="anime" disabled>Modern Anime · planned</option>
      <option value="painting" disabled>Living Painting · planned</option>
    </select><p id="alternate-style-status" role="status" aria-live="polite"></p>`;
  settings.querySelector('h2')?.insertAdjacentElement('afterend', field);
  if (!field.isConnected) settings.append(field);
  const select = field.querySelector<HTMLSelectElement>('#alternate-style')!;
  const status = field.querySelector<HTMLElement>('#alternate-style-status')!;
  let style: AlternateStyle = 'original', immersive = false, disposed = false;
  let previous: {value:string; priority:string} | undefined;
  const restore = () => {
    if (!previous) return;
    if (previous.value) canvas.style.setProperty('filter', previous.value, previous.priority);
    else canvas.style.removeProperty('filter');
    previous = undefined;
  };
  const apply = () => {
    const filter = alternateDisplayFilter(style, immersive);
    if (filter) {
      previous ??= {value:canvas.style.getPropertyValue('filter'), priority:canvas.style.getPropertyPriority('filter')};
      canvas.style.setProperty('filter', filter);
    } else restore();
    select.disabled = immersive;
    status.textContent = immersive ? 'Original rendering in immersive VR.' : style === 'noir'
      ? 'Display-only Noir preview. Selective red is approximate; in-game photo and video exports remain original.'
      : 'Original rendering. Graphics quality, weather and gameplay are unchanged.';
  };
  const change = () => { style = normalizeAlternateStyle(select.value); select.value = style; apply(); };
  const onPageHide = (event: PageTransitionEvent) => { if (!event.persisted) dispose(); };
  function dispose() {
    if (disposed) return;
    disposed = true; restore(); select.removeEventListener('change', change);
    window.removeEventListener('pagehide', onPageHide); field.remove(); svg.remove();
  }
  select.addEventListener('change', change);
  window.addEventListener('pagehide', onPageHide);
  apply();
  return {setImmersive(value: boolean) { if (!disposed && immersive !== value) { immersive = value; apply(); } }, dispose};
}
