/** Opt-in artistic presentation; original graphics quality is never overridden. */
export type AlternateStyle = 'original' | 'noir' | 'anime' | 'painting';
export type ArtisticDetail = 'standard' | 'extra-high';
export const NOIR_FILTER_ID = 'belle-alternate-noir-v1';
export const ANIME_FILTER_ID = 'belle-alternate-anime-v1';
export const PAINTING_FILTER_ID = 'belle-alternate-painting-v1';
export function normalizeAlternateStyle(value: unknown): AlternateStyle {
  return value === 'noir' || value === 'anime' || value === 'painting' ? value : 'original';
}
export function alternateDisplayFilter(style: unknown, immersive: boolean): string | null {
  const mode = normalizeAlternateStyle(style);
  if (immersive || mode === 'original') return null;
  return `url("#${mode === 'noir' ? NOIR_FILTER_ID : mode === 'anime' ? ANIME_FILTER_ID : PAINTING_FILTER_ID}")`;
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

// Display-only cel-style approximation: bounded six-step color palette and a
// single 3x3 luminance edge kernel. No scene depth, normals or material edits.
export const ANIME_FILTER_MARKUP = `<defs><filter id="${ANIME_FILTER_ID}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feColorMatrix in="SourceGraphic" type="saturate" values="1.35" result="vivid"/>
  <feComponentTransfer in="vivid" result="bands"><feFuncR type="discrete" tableValues="0 .17 .34 .56 .78 1"/><feFuncG type="discrete" tableValues="0 .17 .34 .56 .78 1"/><feFuncB type="discrete" tableValues="0 .17 .34 .56 .78 1"/></feComponentTransfer>
  <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="luma"/>
  <feConvolveMatrix in="luma" order="3" kernelMatrix="0 -1 0 -1 4 -1 0 -1 0" divisor="1" edgeMode="duplicate" preserveAlpha="true" result="edges"/>
  <feColorMatrix in="edges" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.3 0 0 0 -.08" result="ink"/>
  <feComposite in="ink" in2="bands" operator="over"/>
</filter></defs>`;

// A deterministic, directional filter; no animated turbulence or random noise.
// The display pass is screen-space, not guaranteed temporally stable in motion.
export const PAINTING_FILTER_MARKUP = `<defs><filter id="${PAINTING_FILTER_ID}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceGraphic" stdDeviation="1.6 .45" edgeMode="duplicate" result="strokes"/>
  <feComposite in="SourceGraphic" in2="strokes" operator="arithmetic" k1="0" k2=".38" k3=".62" k4="0" result="blended"/>
  <feColorMatrix in="blended" type="saturate" values="1.15" result="pigment"/>
  <feComponentTransfer in="pigment"><feFuncR type="linear" slope="1.02" intercept=".018"/><feFuncG type="linear" slope="1.01" intercept=".008"/><feFuncB type="linear" slope=".97" intercept="0"/></feComponentTransfer>
</filter></defs>`;

export function alternateSceneMode(style: unknown, detail: unknown, immersive: boolean, available: boolean): number {
  if (immersive || !available || detail !== 'extra-high') return 0;
  return style === 'anime' ? 1 : style === 'painting' ? 2 : 0;
}

export function installAlternateRealitiesPreview(canvas: HTMLCanvasElement, sceneMode?: {value: number}) {
  const settings = document.getElementById('settings');
  if (!settings || document.getElementById('alternate-realities-preview')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true'); svg.style.position = 'absolute';
  svg.style.pointerEvents = 'none'; svg.innerHTML = NOIR_FILTER_MARKUP + ANIME_FILTER_MARKUP + PAINTING_FILTER_MARKUP;
  document.body.append(svg);
  const field = document.createElement('fieldset');
  field.id = 'alternate-realities-preview';
  field.innerHTML = `<legend>Alternate Realities · experimental</legend>
    <label for="alternate-style">Artistic style</label>
    <select id="alternate-style" aria-describedby="alternate-style-status">
      <option value="original">Original rendering</option>
      <option value="noir">Detroit Noir · preview</option>
      <option value="anime">Modern Anime · preview</option>
      <option value="painting">Living Painting · preview</option>
    </select><label for="alternate-detail">Artistic detail</label>
    <select id="alternate-detail" aria-describedby="alternate-style-status">
      <option value="standard">Standard · display preview</option>
      <option value="extra-high">Extra High · material shader pilot</option>
    </select><p id="alternate-style-status" role="status" aria-live="polite"></p>`;
  settings.querySelector('h2')?.insertAdjacentElement('afterend', field);
  if (!field.isConnected) settings.append(field);
  const select = field.querySelector<HTMLSelectElement>('#alternate-style')!;
  const status = field.querySelector<HTMLElement>('#alternate-style-status')!;
  const detail = field.querySelector<HTMLSelectElement>('#alternate-detail')!;
  let artisticDetail: ArtisticDetail = 'standard';
  let style: AlternateStyle = 'original', immersive = false, disposed = false;
  let previous: {value:string; priority:string} | undefined;
  const restore = () => {
    if (!previous) return;
    if (previous.value) canvas.style.setProperty('filter', previous.value, previous.priority);
    else canvas.style.removeProperty('filter');
    previous = undefined;
  };
  const apply = () => {
    const materialMode = alternateSceneMode(style, artisticDetail, immersive, !!sceneMode);
    if (sceneMode) sceneMode.value = materialMode;
    const filter = materialMode ? null : alternateDisplayFilter(style, immersive);
    if (filter) {
      previous ??= {value:canvas.style.getPropertyValue('filter'), priority:canvas.style.getPropertyPriority('filter')};
      canvas.style.setProperty('filter', filter);
    } else restore();
    select.disabled = immersive;
    detail.disabled = immersive || !sceneMode || style === 'original' || style === 'noir';
    status.textContent = immersive ? 'Original rendering in immersive VR.' : materialMode
      ? 'Extra High experimental material shading. Some surfaces are not covered. Existing graphics quality is unchanged.' : style === 'noir'
      ? 'Display-only Noir preview. Selective red is approximate; in-game photo and video exports remain original.'
      : style === 'anime'
      ? 'Display-only Anime preview. Color bands and luminance outlines are approximate; in-game exports remain original.'
      : style === 'painting'
      ? 'Display-only Painting preview. Directional smoothing and warm pigments; moving-camera stability is unverified.'
      : 'Original rendering. Graphics quality, weather and gameplay are unchanged.';
  };
  const change = () => { style = normalizeAlternateStyle(select.value); select.value = style; apply(); };
  const changeDetail = () => { artisticDetail = detail.value === 'extra-high' ? 'extra-high' : 'standard'; detail.value = artisticDetail; apply(); };
  const onPageHide = (event: PageTransitionEvent) => { if (!event.persisted) dispose(); };
  function dispose() {
    if (disposed) return;
    disposed = true; if (sceneMode) sceneMode.value = 0; restore(); select.removeEventListener('change', change); detail.removeEventListener('change', changeDetail);
    window.removeEventListener('pagehide', onPageHide); field.remove(); svg.remove();
  }
  select.addEventListener('change', change);
  detail.addEventListener('change', changeDetail);
  window.addEventListener('pagehide', onPageHide);
  apply();
  return {setImmersive(value: boolean) { if (!disposed && immersive !== value) { immersive = value; apply(); } }, dispose};
}
