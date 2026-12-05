import {secureRandomUuid} from './secureRandomUuid.ts';
import {REFERENCE_STYLE} from './sunsetReferencePolicy.ts';
import {referenceGate,referenceRoute} from './referenceRace.ts';
import {TrialStartPresentation} from './trialStartPresentation.ts';
import * as T from 'three';
import {trialCourses, withTrialLaps} from './trialCourses.ts';
import {SkyCircuitRace, circuitPlan, createCircuitPlan, SKY_CIRCUIT_PROTOCOL, type CircuitPlan, type CircuitFlight} from './skyCircuitNetwork.ts';
import {SkyCircuitAtmosphere} from './skyCircuitAtmosphere.ts';
import {circuitPeerObstacle} from './skyCircuitMotion.ts';
import {createSkyEnvironment, skyCircuitHazard, type SkyEnvironment} from './skyEnvironment.ts';
import type {BelleOnlineRooms} from './onlineRooms.ts';
import {TrialRun, formatTrialTime, formatTrialSplit, type TrialCourse, type TrialPose, type TrialVehicle} from './trialRules.ts';
import {TrialRecords} from './trialRecords.ts';
import {TrialAudio} from './trialAudio.ts';
import {trialDeviation} from './trialNavigation.ts';
import {TrialGhostRecorder, TrialGhostStore, createTrialPaceGhost, sampleTrialGhost, createTrialGhostPose, type TrialGhostTrack} from './trialGhost.ts';
import {TrialGhostView, TRIAL_GHOST_COLORS} from './trialGhostView.ts';
import type {ParkMap, ParkTerrain} from './terrain.ts';
import './islandTrials.css';

type Hooks = {
  ready(): boolean;
  available(): boolean;
  running(): boolean;
  reducedMotion(): boolean;
  clear(): void;
  prepare(course: TrialCourse, signal: AbortSignal, room?: {spawn: TrialPose}): Promise<boolean>;
  leave(): void;
  online?(): BelleOnlineRooms | undefined;
  flight?(): CircuitFlight;
  environment?(): SkyEnvironment | null;
  assistance?(boost: number, wind: {x: number; z: number}, teammate: TrialPose | null, cloudDensity?: number): void;
};

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
};
const button = (text: string, action: () => void, className = '') => {
  const element = node('button', className, text);
  element.type = 'button'; element.onclick = action;
  return element;
};
const seriesName = (vehicle: TrialVehicle) => vehicle === 'hoverbike' ? 'Sky Circuit' : 'One-Wheel Island Cup';
const distanceLabel = (distance: number) => distance >= 1000 ? `${(distance / 1000).toFixed(2)} km` : `${Math.round(distance)} m`;
const spawnPose = (course: TrialCourse): TrialPose => ({...course.start, vehicle: course.vehicle, onFoot: false});
const signedAngle = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians));
const GHOST_VISIBILITY_KEY = 'belle-isle-ghost-visibility-v1';
const initialGhostVisibility = () => { try { return localStorage.getItem(GHOST_VISIBILITY_KEY) !== 'off'; } catch { return true; } };

/** Solo time trials use the normal island cameras and vehicle controls. */
export class IslandTrials {
  readonly courses: TrialCourse[];
  private readonly records = new TrialRecords();
  private readonly audio: TrialAudio;
  private readonly startPresentation: TrialStartPresentation;
  private readonly ghostStore = new TrialGhostStore();
  private readonly ghostView: TrialGhostView;
  private ghostRecorder?: TrialGhostRecorder;
  private recordedGhost: TrialGhostTrack | null = null;
  private paceGhost: TrialGhostTrack | null = null;
  private ghostsEnabled = initialGhostVisibility();
  private readonly mapGhostPose = createTrialGhostPose();
  private current?: TrialCourse;
  private circuit?: SkyCircuitRace;
  private invitation?: {plan: CircuitPlan; course: TrialCourse; received: number};
  private atmosphere?: SkyCircuitAtmosphere;
  private raceEnvironment?: SkyEnvironment;
  private selectedLaps: 1 | 2 | 3 = 1;
  private lastOffer = -Infinity;
  private readonly lapSelect = node('select');
  private readonly partnerSelect = node('select');
  private readonly invitationPanel = node('section', 'trial-invitation');
  private readonly teamPanel = node('details', 'trial-team-panel');
  private readonly teamSummary = node('summary', '', 'WINGMAN · 0%');
  private readonly teamStatus = node('output', 'trial-team-status');
  private readonly hazardStatus = node('p', 'trial-hazard');
  private readonly wingmanHeld = new Set<string>();
  private teamCamera = false;
  private readonly teamView = button('Team camera: off', () => { this.teamCamera = !this.teamCamera; this.teamView.textContent = 'Team camera: ' + (this.teamCamera ? 'on' : 'off'); this.teamView.setAttribute('aria-pressed', String(this.teamCamera)); });
  private run?: TrialRun;
  private actor?: TrialPose;
  private preparing = false;
  private generation = 0;
  private preparation?: AbortController;
  private skipNext = false;
  private lastRunning = false;
  private completed = false;
  private previousNext = -1;
  private previousStatus = '';
  private bestBefore: number | null = null;
  private selected: TrialVehicle = 'hoverbike';
  private lastUi = -Infinity;
  private unavailable = '';
  private readonly board = node('dialog');
  private readonly boardTitle = node('h2');
  private readonly boardIntro = node('p', 'trial-intro');
  private readonly boardFeedback = node('p', 'trial-board-feedback');
  private readonly boardContent = node('div', 'trial-course-grid');
  private readonly boardCurrent = node('div', 'trial-current');
  private readonly soundToggle = button('Gate sounds: off', () => { void this.audio.setEnabled(!this.audio.enabled); });
  private readonly soundStatus = node('p', 'trial-note');
  private readonly ghostToggle = button('Ghost riders: shown', () => this.toggleGhosts());
  private readonly ghostStatus = node('p', 'trial-note');
  private readonly boardClose = button('Back to island', () => this.dismissBoard(), 'close');
  private readonly results = node('dialog');
  private readonly hud = node('section');
  private readonly hudSeries = node('span', 'trial-eyebrow');
  private readonly hudTitle = node('h3');
  private readonly hudTimer = node('output', 'trial-time', '0:00.00');
  private readonly hudStatus = node('span', 'trial-state');
  private readonly hudProgress = node('p', 'trial-progress');
  private readonly hudDirection = node('p', 'trial-direction');
  private readonly hudAltitude = node('p', 'trial-altitude');
  private readonly hudBest = node('p', 'trial-best');
  private readonly hudGhosts = node('p', 'trial-ghost-status');
  private readonly hudPaceGhost = node('span', 'trial-ghost-pace', '● Guide');
  private readonly hudRecordedGhost = node('span', 'trial-ghost-recorded', '● Recorded');
  private readonly hudGhostNotice = node('span');
  private readonly hudMap = node('canvas', 'trial-hud-map');
  private readonly live = node('p', 'trial-sr-only');
  private readonly notice = node('div');
  private noticeTimer = 0;
  private readonly launchers: HTMLButtonElement[] = [];
  private readonly world = new T.Group();
  private gateObjects: T.Group[] = [];
  private readonly mapBackgrounds = new Map<string, HTMLCanvasElement>();
  private hudAtlas?: {courseId: string; canvas: HTMLCanvasElement};

  constructor(private scene: T.Scene, private data: ParkMap, private terrain: ParkTerrain, private canvas: HTMLCanvasElement, private hooks: Hooks) {
    this.audio = new TrialAudio({changed: () => this.refreshSound()});
    this.ghostView = new TrialGhostView(scene);
    this.startPresentation = new TrialStartPresentation(scene, () => this.active && !this.preparing && this.run?.status === 'countdown');
    window.addEventListener('pagehide', event => { if (!event.persisted) this.startPresentation.dispose(); });
    try { this.courses = trialCourses(data, terrain); }
    catch (error) { this.courses = []; this.unavailable = error instanceof Error ? error.message : 'Courses could not load.'; }
    this.world.name = 'Island trial route';
    this.world.userData.photoQuestIgnore = true;
    this.world.visible = false; scene.add(this.world);
    this.createBoard(); this.createHud();
    this.results.id = 'trial-results'; this.results.setAttribute('aria-labelledby', 'trial-results-title');
    this.results.addEventListener('cancel', event => { event.preventDefault(); this.interrupt(); });
    this.results.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.code === 'KeyR' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) { event.preventDefault(); this.restart(); }
    });
    this.notice.id = 'trial-notice'; this.notice.hidden = true; this.notice.setAttribute('role', 'status');
    document.body.append(this.results, this.notice);
    const menuButton = button('Sky Circuit & Island Cup', () => this.open());
    menuButton.id = 'trials-open'; document.querySelector('#ride-menu nav')?.append(menuButton);
    this.launchers.push(menuButton);
    for (const vehicle of ['hoverbike', 'onewheel'] as const) {
      const launch = button(seriesName(vehicle), () => this.open(vehicle), 'trial-welcome');
      launch.disabled = true; document.querySelector('.cinema-actions')?.append(launch); this.launchers.push(launch);
    }
  }

  get active() { return !!this.current && (this.preparing || !!this.run); }
  get inputLocked() { return this.active && (this.preparing || this.skipNext || !this.lastRunning || this.run?.status !== 'running' || !!this.circuit && this.circuit.phase !== 'racing'); }
  // A fresh held control may be captured during countdown, but cannot move the vehicle yet.
  get inputCaptureLocked() { return this.active && (this.preparing || !this.run || this.run.status === 'finished' || this.run.status === 'invalid'); }
  get vehicle() { return this.current?.vehicle; }
  captureAudio() { return this.audio.capture(); }
  get roomRace() { return !!this.circuit; }
  peerObstacle(origin:{x:number;y:number;z:number},direction:{x:number;y:number;z:number},distance:number,radius:number){
    return circuitPeerObstacle(origin,direction,distance,radius,this.circuit?.phase==='racing'?this.circuit.peerPose(performance.now()):null);
  }

  private refreshSound() {
    this.soundToggle.textContent = `Gate sounds: ${this.audio.enabled ? 'on' : 'off'}`;
    this.soundToggle.setAttribute('aria-pressed', String(this.audio.enabled));
    this.soundStatus.textContent = this.audio.status;
  }

  private toggleGhosts() {
    this.ghostsEnabled = !this.ghostsEnabled;
    try { localStorage.setItem(GHOST_VISIBILITY_KEY, this.ghostsEnabled ? 'on' : 'off'); } catch { /* Visibility still works for this visit. */ }
    this.refreshGhostSettings(); this.updateGhosts(); this.refreshHud();
  }

  private refreshGhostSettings() {
    this.ghostToggle.textContent = `Ghost riders: ${this.ghostsEnabled ? 'shown' : 'hidden'}`;
    this.ghostToggle.setAttribute('aria-pressed', String(this.ghostsEnabled));
    this.ghostStatus.textContent = this.ghostsEnabled
      ? 'Cyan: course pace guide. Violet: your best recorded finish. Completed runs stay in this browser.'
      : 'Riders are hidden. Completed runs still update your local replay.';
    if (!this.ghostStore.available) this.ghostStatus.textContent += ' Replays are available for this visit while browser storage is unavailable.';
  }

  private updateGhosts() {
    const active = !!this.run && (this.run.status === 'running' || this.run.status === 'countdown');
    this.ghostView.update(this.run?.elapsed ?? 0, this.recordedGhost, this.paceGhost, this.actor ?? {x: 0, y: 0, z: 0}, this.ghostsEnabled && active);
  }

  private createBoard() {
    this.board.id = 'trial-board'; this.board.setAttribute('aria-labelledby', 'trial-board-title');
    this.boardTitle.id = 'trial-board-title';
    this.boardFeedback.hidden = true; this.boardFeedback.setAttribute('role', 'status');
    const tabs = node('nav', 'trial-tabs'); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Race series');
    for (const vehicle of ['hoverbike', 'onewheel'] as const) {
      const tab = button(seriesName(vehicle), () => { this.selected = vehicle; this.renderBoard(); });
      tab.id = `trial-tab-${vehicle}`; tab.dataset.vehicle = vehicle; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', 'trial-course-list'); tabs.append(tab);
    }
    tabs.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const choices = [...tabs.querySelectorAll<HTMLButtonElement>('button')];
      const index = choices.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + choices.length) % choices.length;
      choices[next].click(); choices[next].focus();
    });
    this.boardContent.id = 'trial-course-list'; this.boardContent.setAttribute('role', 'tabpanel');
    const sound = node('div', 'trial-sound-controls');
    this.soundToggle.id = 'trial-sound-toggle'; this.soundToggle.setAttribute('aria-describedby', 'trial-sound-status');
    this.soundStatus.id = 'trial-sound-status'; this.soundStatus.setAttribute('role', 'status');
    sound.append(this.soundToggle, this.soundStatus); this.refreshSound();
    const ghosts = node('div', 'trial-ghost-controls');
    this.ghostToggle.id = 'trial-ghost-toggle'; this.ghostToggle.setAttribute('aria-describedby', 'trial-ghost-status');
    this.ghostStatus.id = 'trial-ghost-status'; this.ghostStatus.setAttribute('role', 'status');
    ghosts.append(this.ghostToggle, this.ghostStatus); this.refreshGhostSettings();
    const raceOptions = node('div', 'trial-race-options');
    const laps = node('label', '', 'Sky Circuit laps'); this.lapSelect.setAttribute('aria-label', 'Sky Circuit laps');
    for (const count of [1, 2, 3]) this.lapSelect.add(new Option(count + (count === 1 ? ' lap' : ' laps · endurance'), String(count)));
    this.lapSelect.onchange = () => { this.selectedLaps = Number(this.lapSelect.value) as 1 | 2 | 3; this.renderBoard(); }; laps.append(this.lapSelect);
    const partner = node('label', '', 'Online wingman'); this.partnerSelect.setAttribute('aria-label', 'Online wingman'); partner.append(this.partnerSelect);
    raceOptions.append(laps, partner, button('Find a room', () => { this.dismissBoard(); this.hooks.online?.()?.openPublicBrowser(); }));
    this.invitationPanel.hidden = true; this.invitationPanel.setAttribute('aria-label', 'Sky Circuit invitation');
    this.board.append(this.boardClose, node('span', 'trial-eyebrow', 'DIGITAL STATIC / BELLE ISLE'), this.boardTitle, this.boardIntro, this.boardFeedback, this.boardCurrent, tabs, ghosts, this.boardContent,
      sound, node('p', 'trial-note', 'Pass every gate in order and return through START / FINISH to complete each lap. Online Wingman races share energy and pause for either rider; solo records stay separate.'));
    this.board.insertBefore(raceOptions, ghosts); this.board.insertBefore(this.invitationPanel, raceOptions);
    this.board.addEventListener('cancel', event => { event.preventDefault(); this.dismissBoard(); });
    this.board.addEventListener('keydown', event => event.stopPropagation());
    document.body.append(this.board);
  }

  private dismissBoard() {
    if (!this.board.open) return;
    // A queued close event can arrive after the next run has captured fresh input.
    this.hooks.clear(); this.board.close(); this.canvas.focus();
  }

  private createHud() {
    this.hud.id = 'trial-hud'; this.hud.hidden = true; this.hud.setAttribute('aria-label', 'Current time trial');
    const summary = node('div', 'trial-hud-summary');
    const timing = node('div', 'trial-timing');
    this.hudTimer.setAttribute('aria-label', 'Elapsed time'); this.hudTimer.setAttribute('aria-live', 'off');
    timing.append(this.hudTimer, this.hudStatus);
    this.hudGhosts.append(this.hudPaceGhost, this.hudRecordedGhost, this.hudGhostNotice);
    this.hudGhosts.style.setProperty('--trial-pace-color', TRIAL_GHOST_COLORS.pace);
    this.hudGhosts.style.setProperty('--trial-recorded-color', TRIAL_GHOST_COLORS.recorded);
    this.hazardStatus.setAttribute('role', 'status'); this.hazardStatus.hidden = true;
    summary.append(this.hudSeries, this.hudTitle, timing, this.hudProgress, this.hudDirection, this.hudAltitude, this.hazardStatus, this.hudBest, this.hudGhosts);
    const map = node('figure', 'trial-map-wrap');
    this.hudMap.width = 360; this.hudMap.height = 200;
    this.hudMap.setAttribute('role', 'img'); this.hudMap.setAttribute('aria-label', 'Route map. The bright gate is next; the white arrow is your rider.');
    map.append(this.hudMap, node('figcaption', '', 'LOCAL ROUTE · NEXT GATE IN GOLD'));
    const actions = node('div', 'trial-hud-actions');
    const restart = button('Restart · R', () => this.restart(), 'trial-primary'); restart.id = 'trial-restart';
    const exit = button('Leave race', () => this.interrupt()); exit.id = 'trial-exit';
    actions.append(restart, exit);
    const sharedBoost = button('Hold Wingman · T', () => {}); sharedBoost.id = 'trial-wingman-boost'; sharedBoost.setAttribute('aria-label', 'Hold shared Wingman boost (T)');
    let pointer: number | null = null;
    sharedBoost.onpointerdown = event => { if (event.button !== 0 || pointer !== null || this.circuit?.phase !== 'racing' || !this.hooks.running()) return; event.preventDefault(); pointer = event.pointerId; this.wingmanHeld.add('pointer'); sharedBoost.setPointerCapture(event.pointerId); };
    const release = (event: PointerEvent) => { if (pointer !== event.pointerId) return; pointer = null; this.wingmanHeld.delete('pointer'); };
    sharedBoost.onpointerup = sharedBoost.onpointercancel = sharedBoost.onlostpointercapture = release;
    sharedBoost.onkeydown = event => { if (['Enter', 'Space'].includes(event.code)) { event.preventDefault(); event.stopPropagation(); if (this.circuit?.phase === 'racing' && this.hooks.running()) this.wingmanHeld.add('button'); } };
    sharedBoost.onkeyup = event => { if (['Enter', 'Space'].includes(event.code)) { event.preventDefault(); event.stopPropagation(); this.wingmanHeld.delete('button'); } };
    sharedBoost.onblur = () => { this.wingmanHeld.delete('button'); this.wingmanHeld.delete('pointer'); pointer = null; };
    this.teamPanel.append(this.teamSummary, this.teamStatus, node('p', '', 'Draft 5–28 m behind your partner. Both hold Wingman together to use the shared reserve.'), sharedBoost, this.teamView); this.teamPanel.hidden = true;
    this.live.setAttribute('role', 'status'); this.live.setAttribute('aria-live', 'polite'); this.live.setAttribute('aria-atomic', 'true');
    this.hud.append(summary, map, this.teamPanel, actions, this.live); document.body.append(this.hud);
  }

  open(vehicle?: TrialVehicle) {
    if (!this.hooks.ready() || (!this.active && !this.hooks.available())) { this.toast('Return to exploration to choose a course.'); return; }
    this.hooks.clear();
    document.querySelector<HTMLDialogElement>('#ride-menu[open]')?.close();
    if (this.results.open) this.results.close();
    if (vehicle) this.selected = vehicle;
    this.renderBoard(); if (!this.board.open) this.board.showModal();
  }

  private renderBoard() {
    this.refreshGhostSettings();
    this.boardTitle.textContent = this.selected === 'hoverbike' ? 'The island. Every shoreline.' : 'One island. More ways to race.';
    this.boardIntro.textContent = this.selected === 'hoverbike'
      ? 'Fly a full circuit of Belle Isle. Choose your route and altitude profile, follow the numbered rings, and set a best time for the whole island.'
      : 'Take the long way around Belle Isle. Choose a complete road circuit, read the numbered arches, and carry a clean line from shoreline to shoreline.';
    this.boardClose.textContent = this.active ? 'Back to race' : 'Back to island';
    for (const tab of this.board.querySelectorAll<HTMLButtonElement>('[data-vehicle]')) {
      const selected = tab.dataset.vehicle === this.selected; tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
    }
    this.boardContent.setAttribute('aria-labelledby', `trial-tab-${this.selected}`);
    this.boardCurrent.hidden = !this.active;
    this.lapSelect.disabled = this.selected !== 'hoverbike';
    const online = this.hooks.online?.(), selectedPartner = this.partnerSelect.value;
    this.partnerSelect.replaceChildren();
    for (const player of online?.members ?? []) if (player.id !== online?.self && player.circuit === 1) this.partnerSelect.add(new Option(player.name, player.id));
    if ([...this.partnerSelect.options].some(option => option.value === selectedPartner)) this.partnerSelect.value = selectedPartner;
    this.partnerSelect.disabled = !online?.isHost || this.partnerSelect.options.length === 0;
    this.renderInvitation();
    if (this.current) this.boardCurrent.replaceChildren(node('span', '', `Current course: ${this.current.name}`), button('Leave race', () => { this.interrupt(); this.open(this.selected); }));
    this.boardContent.replaceChildren();
    const courses = this.courses.filter(course => course.vehicle === this.selected);
    const featured = courses.filter(course => course.category === 'island');
    const historic = courses.filter(course => course.category === 'grandprix');
    const practice = courses.filter(course => course.category === 'practice');
    const cardFor = (base: TrialCourse) => {
      const course = base.vehicle === 'hoverbike' ? withTrialLaps(base, this.selectedLaps) : base;
      const card = node('article', 'trial-course'); card.style.setProperty('--trial-course-color', course.color);
      card.dataset.category = course.category ?? 'island';
      const preview = node('canvas', 'trial-course-map'); preview.width = 640; preview.height = 240;
      preview.setAttribute('role', 'img'); preview.setAttribute('aria-label', `${course.name}: ${distanceLabel(course.distance)}, ${course.gates.length} ordered checkpoints.`);
      this.drawCourseMap(preview, course);
      const content = node('div', 'trial-course-content');
      const metrics = node('p', 'trial-course-meta', `${course.vehicle === 'hoverbike' && (course.laps ?? 1) > 1 ? 'ENDURANCE · ' + course.laps + ' LAPS' : course.category === 'practice' ? 'PRACTICE CIRCUIT' : course.category === 'grandprix' ? (course.laps === 3 ? 'GRAND PRIX · 3 LAPS' : 'GRAND PRIX · QUALIFYING') : 'FULL ISLAND · ONE LAP'} / ${distanceLabel(course.distance)} / ${course.gates.length} GATES`);
      const best = this.records.best(course);
      const record = node('p', 'trial-course-record'); record.append(node('span', '', 'PERSONAL BEST'), node('strong', '', best === null ? 'Set the first time' : formatTrialTime(best)));
      const controls = course.vehicle === 'hoverbike'
        ? 'W/S forward · A/D strafe · ←/→ turn · E/Q altitude · Shift boost · Space brake'
        : 'WASD or arrows to ride · Space to hop · R to restart';
      const start = button(this.current?.id === course.id ? 'Restart course' : 'Ride this course', () => { void this.begin(course); }, 'trial-primary');
      start.dataset.course = course.id;
      content.append(metrics, node('h3', '', course.name), node('p', 'trial-course-description', course.description));
      if (Number.isFinite(course.targetSeconds) && course.targetSeconds! > 0) content.append(node('p', 'trial-course-pace', `Pace guide · ${formatTrialTime(course.targetSeconds!)}`));
      content.append(record, node('p', 'trial-course-controls', controls), start);
      if (course.vehicle === 'hoverbike') content.append(button('Wingman race · online', () => this.inviteWingman(base, course), 'trial-online-start'));
      card.append(preview, content); return card;
    };
    for (const course of featured) this.boardContent.append(cardFor(course));
    if (historic.length) {
      const section = node('details', 'trial-heritage'); section.open = this.current?.category === 'grandprix';
      section.append(node('summary', 'trial-section-heading', 'Belle Isle Grand Prix · Heritage circuit'), node('p', 'trial-note', 'The historic 3.784 km loop follows mapped public roads. 14 marker locations are approximate, not official turn surveys.'));
      const grid = node('div', 'trial-course-grid');for(const course of historic)grid.append(cardFor(course));
      section.append(grid);this.boardContent.append(section);
    }
    if (practice.length) {
      const short = node('details', 'trial-practice'); short.id = 'trial-practice';
      short.open = this.current?.category === 'practice';
      short.append(node('summary', '', `Practice sprints · ${practice.length} short ${practice.length === 1 ? 'route' : 'routes'}`), node('p', 'trial-note', 'Short routes for learning the controls, gates and restart flow. Each keeps its own record.'));
      const grid = node('div', 'trial-course-grid');
      for (const course of practice) grid.append(cardFor(course));
      short.append(grid); this.boardContent.append(short);
    }
    if (!courses.length) this.boardContent.append(node('p', 'trial-intro', this.unavailable || 'These courses are not available yet.'));
    if (!this.records.available) this.boardContent.append(node('p', 'trial-note', 'Browser storage is unavailable. Your best times will last for this visit.'));
  }

  private networkRace(plan: CircuitPlan, course: TrialCourse) {
    const online = this.hooks.online?.(); if (!online?.online) return;
    return new SkyCircuitRace(plan, course, online.self, message => online.sendCircuit(message), (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, distance = Math.hypot(dx, dy, dz);
      return distance > 0 && this.terrain.raycastFlight({x: a.x, y: a.y + .7, z: a.z}, {x: dx / distance, y: dy / distance, z: dz / distance}, distance, .5) === null;
    });
  }

  private inviteWingman(base: TrialCourse, course: TrialCourse) {
    const online = this.hooks.online?.();
    if (!online?.online) { this.dismissBoard(); online?.open(); return; }
    if (!online.isHost) { this.toast('The room host chooses the course. Ask them to invite you as wingman.'); return; }
    const partner = online.members.find(p => p.id === this.partnerSelect.value && p.id !== online.self && p.circuit === 1), host = online.members.find(p => p.id === online.self);
    if (!partner || !host) { this.toast('Join a room with a second rider using this game version, then choose a wingman.'); return; }
    const plan = createCircuitPlan(secureRandomUuid(), online.self, base.id, course, [{id: host.id, name: host.name}, {id: partner.id, name: partner.name}]);
    const race = this.networkRace(plan, course); if (!race) return;
    online.sendCircuit(plan); this.lastOffer = performance.now(); void this.begin(course, race);
  }

  receiveCircuit(sender: string, message: unknown) {
    const online = this.hooks.online?.(); if (!online?.online) return;
    const m = message as Partial<CircuitPlan> | null;
    if (m?.kind === 'offer') {
      if (this.circuit || this.active || sender !== online.hostId || ![1, 2, 3].includes(m.laps ?? 0)) return;
      const base = this.courses.find(c => c.id === m.baseCourse && c.vehicle === 'hoverbike'); if (!base) return;
      const course = withTrialLaps(base, m.laps!), plan = circuitPlan(message, online.hostId, online.members.map(p => p.id), course);
      if (!plan || !plan.players.some(p => p.id === online.self)) return;
      if (this.invitation?.plan.id === plan.id) { this.invitation.received = performance.now(); return; }
      this.invitation = {plan, course, received: performance.now()}; this.renderInvitation();
      this.toast(plan.players[0].name + ' invited you to ' + course.name + '. Open Sky Circuit to join.');
      return;
    }
    this.circuit?.receive(sender, message, performance.now());
  }

  private renderInvitation() {
    const invite = this.invitation, online = this.hooks.online?.();
    if (!invite || !online?.online || invite.plan.host !== online.hostId || performance.now() - invite.received > 90000) { this.invitation = undefined; this.invitationPanel.hidden = true; return; }
    this.invitationPanel.hidden = false;
    this.invitationPanel.replaceChildren(node('p', '', invite.plan.players[0].name + ' invites you to ' + invite.course.name + '.'),
      button('Join Wingman race', () => { const race = this.networkRace(invite.plan, invite.course); if (!race) return; this.invitation = undefined; this.invitationPanel.hidden = true; void this.begin(invite.course, race); }, 'trial-primary'),
      button('Decline', () => { online.sendCircuit({kind: 'leave', protocol: SKY_CIRCUIT_PROTOCOL, id: invite.plan.id, seq: 0}); this.invitation = undefined; this.invitationPanel.hidden = true; }));
  }

  private async begin(course: TrialCourse, circuit?: SkyCircuitRace) {
    if (!this.hooks.ready() || (!this.active && !this.hooks.available())) { this.toast('Return to exploration before starting a course.'); return; }
    if (this.circuit && this.circuit !== circuit) this.circuit.cancel();
    this.hooks.online?.()?.stopCircuitPeers(); this.circuit = circuit;
    this.wingmanHeld.clear(); this.teamCamera = false; this.teamView.textContent = 'Team camera: off'; this.teamView.setAttribute('aria-pressed', 'false');
    this.hooks.assistance?.(0, {x: 0, z: 0}, null);
    this.audio.silence();
    if (course.vehicle === 'hoverbike') void this.audio.unlock();
    this.preparation?.abort(); this.startPresentation.release();
    clearTimeout(this.noticeTimer); this.notice.hidden = true;
    this.boardFeedback.hidden = true;
    const generation = ++this.generation, preparation = new AbortController(); this.preparation = preparation;
    this.current = course; this.run = undefined; this.preparing = true; this.completed = false; this.skipNext = true; this.lastRunning = false;
    const sourceEnvironment = this.hooks.environment?.();
    let seed = 2166136261; for (const character of course.id) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
    this.raceEnvironment = sourceEnvironment ?? createSkyEnvironment(seed >>> 0, {hour: 16.7, cycle: true, dayMinutes: 20, clouds: 'changing'});
    this.ghostRecorder = undefined; this.recordedGhost = this.paceGhost = null; this.ghostView.clear();
    this.previousNext = -1; this.previousStatus = ''; this.bestBefore = this.records.best(course);
    this.lastUi = -Infinity; this.hud.dataset.offCourse = 'false';
    this.live.textContent = `Preparing ${course.name}. The clock starts after your ride is ready.`;
    this.actor = spawnPose(course);
    if (this.board.open) this.board.close(); if (this.results.open) this.results.close();
    document.querySelector<HTMLDialogElement>('#ride-menu[open]')?.close();
    document.body.classList.add('island-trial'); document.body.dataset.trialVehicle = course.vehicle;
    this.hooks.clear(); this.buildRoute(course); this.world.visible = false;
    this.refreshHud();
    try {
      const roomSpawn = spawnPose(course);
      if (circuit) { const side = circuit.plan.players.findIndex(p => p.id === circuit.self) === 0 ? -3 : 3; roomSpawn.x += Math.cos(course.start.heading) * side; roomSpawn.z -= Math.sin(course.start.heading) * side; }
      const ready = await this.hooks.prepare(course, preparation.signal, circuit ? {spawn: roomSpawn} : undefined);
      if (preparation.signal.aborted || generation !== this.generation) return;
      if (!ready) { this.failedStart(course.vehicle); return; }
      this.run = circuit?.localRun ?? new TrialRun(course); this.run.restart(circuit ? roomSpawn : spawnPose(course));
      if (!circuit) { this.recordedGhost = this.ghostStore.best(course); this.paceGhost = createTrialPaceGhost(course); this.ghostRecorder = new TrialGhostRecorder(course); }
      this.ghostView.setCourse(course); this.updateGhosts();
      this.world.visible = true; this.syncGates(); this.refreshHud();
      // Course/vehicle/gates must have a completed real frame before countdown.
      // Retain that starting-line view during countdown so native controls and
      // the HTML clock cannot be starved by repeated GPU-heavy scene draws.
      await this.startPresentation.prepare(preparation.signal);
      if (preparation.signal.aborted || generation !== this.generation) return;
      this.preparing = false; this.skipNext = true; this.lastRunning = false;
      if (circuit) { this.hooks.online?.()?.startCircuitPeers(circuit.plan.id, circuit.plan.players.map(p => p.id)); circuit.markReady(roomSpawn, performance.now()); }
      this.refreshHud(); this.canvas.focus();
      this.live.textContent = `${course.name}. Starting-line view held during countdown. Get ready. Pass all ${course.gates.length} gates in order.`;
    } catch (error) {
      if (preparation.signal.aborted || generation !== this.generation) return;
      console.warn('Island trial preparation failed', error);
      this.failedStart(course.vehicle);
    }
  }

  private failedStart(vehicle: TrialVehicle) {
    this.interrupt(); this.open(vehicle);
    const message = 'Your ride could not get ready. Choose the course to try again.';
    if (this.board.open) { this.boardFeedback.textContent = message; this.boardFeedback.hidden = false; }
    else this.toast(message);
  }

  restart() {
    if (this.circuit) { this.interrupt(); this.open('hoverbike'); this.toast('Choose a course and invite your wingman for a fresh shared start.'); }
    else if (this.current) void this.begin(this.current);
  }

  key(event: KeyboardEvent) {
    if (!this.active || event.ctrlKey || event.altKey || event.metaKey) return false;
    if (event.code === 'KeyT' && this.circuit) { event.preventDefault(); if (this.circuit.phase === 'racing' && this.hooks.running()) this.wingmanHeld.add('key'); return true; }
    if (event.code === 'KeyR') { event.preventDefault(); if (!event.repeat) this.restart(); return true; }
    const locked = ['KeyF', 'KeyB', 'KeyG', 'KeyP', 'KeyJ'].includes(event.code) || (event.code === 'KeyE' && this.vehicle === 'onewheel');
    if (!locked) return false;
    event.preventDefault();
    if (!event.repeat) this.toast('Stay on your race vehicle. Use Restart for a fresh run or Leave race to explore.');
    return true;
  }
  keyUp(code: string) { if (code === 'KeyT') this.wingmanHeld.delete('key'); }

  /** Focus and menu changes discard one interval while movement is held. Never calls clear(). */
  suspend(actor?: TrialPose) {
    this.audio.silence();
    this.wingmanHeld.clear(); this.hooks.assistance?.(0, {x: 0, z: 0}, null);
    if (!this.active) return;
    if (actor) this.actor = {...actor};
    this.skipNext = true; this.lastRunning = false;
    if (this.run && this.actor) {
      if (this.circuit) {
        // The room coordinator owns the queued scoring anchors. Notify pause
        // immediately: a hidden page can stop receiving animation frames.
        const now=performance.now(),flight=this.hooks.flight?.();
        if(flight)this.circuit.submit(this.actor,{...flight,requestBoost:false},true,now);
        if(this.circuit.isHost)this.circuit.advance(0,now,this.hooks.online?.()?.members.map(p=>p.id)??[]);
      } else this.run.suspend(this.actor);
    }
  }

  refreshAvailability() {
    const ready = this.hooks.ready();
    this.launchers.forEach(launch => { launch.disabled = !ready; });
  }
  update(seconds: number, actor: TrialPose, now: number) {
    this.actor = {...actor};
    this.refreshAvailability();
    if (!this.active) return;
    if (this.run && !this.preparing) {
      const allowed = this.hooks.running();
      const previousGate = this.run.next;
      if (!allowed && this.lastRunning && this.run.status !== 'finished') this.audio.silence();
      if (this.circuit) {
        const online = this.hooks.online?.();
        if (!online?.online || online.hostId !== this.circuit.plan.host) this.circuit.cancel('The room connection changed. Choose a new shared race.', false);
        const flight = this.hooks.flight?.() ?? {speed: 0, airborne: true, requestBoost: false, brake: false, throttle: 0, collision: false};
        this.circuit.submit(actor, {...flight, requestBoost: this.wingmanHeld.size > 0}, !allowed, now);
        this.circuit.advance(seconds, now, online?.members.map(p => p.id) ?? []);
        if (this.circuit.isHost && this.circuit.phase === 'waiting' && now - this.lastOffer > 1000) { this.lastOffer = now; online?.sendCircuit(this.circuit.plan); }
        if (this.circuit.phase === 'cancelled') { this.run.status = 'invalid'; this.run.reason = this.circuit.reason; }
        this.skipNext = false;
      } else if (this.skipNext || !allowed || !this.lastRunning) { this.run.suspend(actor); this.skipNext = false; }
      else this.run.step(seconds, actor, true);
      this.lastRunning = allowed;
      if (!this.circuit && allowed && this.run.status === 'running') this.ghostRecorder?.record(this.run.elapsed, actor);
      if (this.run.next !== this.previousNext || this.run.status !== this.previousStatus) {
        this.syncGates(); this.previousNext = this.run.next; this.previousStatus = this.run.status;
        if (this.run.status === 'running') this.live.textContent = this.run.next === 0 ? 'Go! Ride through gate 1.' : `Checkpoint ${this.run.next} cleared. ${this.current!.gates.length - this.run.next} to go.`;
      }
      const ended = this.circuit ? this.circuit.phase === 'finished' || this.circuit.phase === 'cancelled' : this.run.status === 'finished' || this.run.status === 'invalid';
      if (!this.completed && ended) { this.completed = true; this.showResults(); }
      // Results clear input before the final chime. Opening the results must not cut it off.
      if (allowed && this.current?.vehicle === 'hoverbike' && this.run.next > previousGate) this.audio.checkpoint(this.run.status === 'finished');
      const playing = allowed && this.run.status === 'running' && (!this.circuit || this.circuit.phase === 'racing');
      const environment = this.circuit ? this.hooks.environment?.() ?? this.raceEnvironment : this.raceEnvironment;
      const hazard = skyCircuitHazard(playing && (this.circuit || (this.current!.laps ?? 1) > 1) ? this.current! : null, this.circuit?.elapsed ?? this.run.elapsed, actor, environment ?? null);
      this.hazardStatus.hidden = !hazard.warning; this.hazardStatus.textContent = hazard.warning;
      this.hud.dataset.hazard = JSON.stringify({phase: hazard.phase, strength: hazard.strength, wind: hazard.wind});
      this.hooks.assistance?.(playing ? this.circuit?.energy.boost ?? 0 : 0, playing ? hazard.wind : {x: 0, z: 0}, playing && this.teamCamera ? this.circuit?.peerPose(now) ?? null : null, playing ? hazard.cloudDensity : 0);
      const networkRacers = this.circuit?.racers(now).sort((a, b) => b.next - a.next || (a.finish ?? Infinity) - (b.finish ?? Infinity));
      const racers = networkRacers?.map((p, place) => ({...p, place: place + 1})) ?? [{id: 'local', ...actor, speed: this.hooks.flight?.().speed ?? 0, place: 1}];
      this.atmosphere?.update({clock: this.circuit?.elapsed ?? this.run.elapsed, active: playing, paused: !playing, reducedMotion: this.hooks.reducedMotion(), camera: actor, racers,
        audio: {enabled: this.audio.enabled, unlocked: this.audio.unlocked, volume: .7}});
    }
    this.updateGhosts();
    if (now - this.lastUi >= 80 || this.preparing) { this.lastUi = now; this.refreshHud(); }
  }

  interrupt(message = '') {
    const wasActive = this.active, hadDialog = this.board.open || this.results.open;
    this.audio.silence();
    this.circuit?.cancel(); this.circuit = undefined; this.hooks.online?.()?.stopCircuitPeers();
    this.wingmanHeld.clear(); this.hooks.assistance?.(0, {x: 0, z: 0}, null, 0); this.raceEnvironment = undefined;
    this.preparation?.abort(); this.startPresentation.release(); this.preparation = undefined; this.generation++;
    this.hud.dataset.startPresentation = JSON.stringify(this.startPresentation.snapshot);
    this.current = undefined; this.run = undefined; this.preparing = false; this.skipNext = false; this.lastRunning = false; this.completed = false;
    this.ghostRecorder = undefined; this.recordedGhost = this.paceGhost = null; this.ghostView.clear();
    this.hud.hidden = true; this.world.visible = false; this.clearRoute(); this.hudAtlas = undefined;
    this.hud.dataset.offCourse = 'false';
    document.body.classList.remove('island-trial'); delete document.body.dataset.trialVehicle;
    if (wasActive || hadDialog) this.hooks.clear();
    if (this.board.open) this.board.close(); if (this.results.open) this.results.close();
    if (wasActive) this.hooks.leave();
    else if (hadDialog) this.canvas.focus();
    if (message) this.toast(message);
  }

  private refreshHud() {
    const course = this.current; this.hud.hidden = !this.active;
    if (!course) return;
    const reduced=this.hooks.reducedMotion();
    this.teamView.disabled=reduced;this.teamView.title=reduced?'Team camera is available when reduced motion is off.':'';
    if(reduced&&this.teamCamera){this.teamCamera=false;this.teamView.textContent='Team camera: off';this.teamView.setAttribute('aria-pressed','false');}
    const run = this.run, paused = !this.preparing && !this.hooks.running();
    this.hud.dataset.status = this.preparing ? 'preparing' : run?.status ?? 'idle';
    this.hud.dataset.reducedMotion = String(this.hooks.reducedMotion());
    this.hud.dataset.startPresentation = JSON.stringify(this.startPresentation.snapshot);
    this.hud.dataset.atmosphere = JSON.stringify(this.atmosphere?.snapshot ?? null);
    this.teamPanel.hidden = !this.circuit;
    if (this.circuit) {
      const energy = this.circuit.energy;
      this.teamSummary.textContent = 'WINGMAN · ' + Math.round(energy.energy * 100) + '%';
      this.teamStatus.textContent = this.circuit.phase === 'waiting' ? 'Waiting for both riders to be ready' : this.circuit.phase === 'paused' ? 'Both riders paused · return to the game to resume' : energy.engaged ? 'Shared boost active' : energy.waitingForPartner ? 'Waiting for your partner’s boost' : energy.drafting ? 'Drafting · reserve charging' : 'Stay close and line up behind your partner';
      this.hud.dataset.wingman = JSON.stringify(energy); this.hud.dataset.connection = this.hooks.online?.()?.circuitConnection ?? 'relay';
      this.hud.querySelector('#trial-wingman-boost')?.setAttribute('aria-pressed', String(this.wingmanHeld.size > 0));
    } else { delete this.hud.dataset.wingman; delete this.hud.dataset.connection; }
    const displayedElapsed=run?.finish??this.circuit?.elapsed??run?.elapsed??0;
    this.hud.dataset.next = String(run?.next ?? 0); this.hud.dataset.elapsed = String(displayedElapsed); this.hud.dataset.course = course.id;
    this.hudSeries.textContent = seriesName(course.vehicle).toUpperCase(); this.hudTitle.textContent = course.name;
    this.hudTimer.textContent = formatTrialTime(displayedElapsed);
    this.hudStatus.textContent = this.preparing ? 'GETTING READY' : this.circuit?.phase === 'waiting' ? 'WAITING FOR WINGMAN' : this.circuit?.phase === 'paused' || paused && run?.status !== 'finished' && run?.status !== 'invalid' ? 'PAUSED' : run?.status === 'countdown' ? `${Math.max(1, Math.ceil(run.countdown))} · GET READY` : run?.status === 'finished' ? this.circuit?.active ? 'FINISHED · WINGMAN RACING' : 'FINISHED' : run?.status === 'invalid' ? 'RUN ENDED' : 'RACING';
    const next = run?.next ?? 0;
    this.hudProgress.textContent = course.laps && course.laps > 1 && course.gatesPerLap
      ? `Lap ${Math.min(course.laps, Math.floor(next / course.gatesPerLap) + 1)} / ${course.laps} · Gate ${run?.status === 'finished' ? course.gatesPerLap : next % course.gatesPerLap + 1} / ${course.gatesPerLap}`
      : run?.status === 'finished' ? `${course.gates.length} / ${course.gates.length} checkpoints` : `Gate ${Math.min(next + 1, course.gates.length)} / ${course.gates.length}`;
    this.hud.dataset.lap = String(course.gatesPerLap ? Math.min(course.laps ?? 1, Math.floor(next / course.gatesPerLap) + 1) : 1);
    const target = course.gates[Math.min(next, course.gates.length - 1)], actor = this.actor ?? spawnPose(course);
    const wasOffCourse = this.hud.dataset.offCourse === 'true';
    const offCourse = run?.status === 'running' && trialDeviation(course, actor, wasOffCourse).offCourse;
    this.hud.dataset.offCourse = String(!!offCourse);
    if (target) {
      const dx = target.x - actor.x, dz = target.z - actor.z, distance = Math.hypot(dx, dz);
      const bearing = signedAngle(Math.atan2(dx, dz) - actor.heading);
      const direction = Math.abs(bearing) < .35 ? '↑ Ahead' : Math.abs(bearing) > 2.3 ? '↶ Turn around' : bearing < 0 ? '↗ Right' : '↖ Left';
      const fullDirection = `${offCourse ? 'Off course · ' : ''}${direction} · ${Math.round(distance)} m to ${next === course.gates.length - 1 ? 'finish' : 'next gate'}`;
      this.hudDirection.textContent = innerWidth <= 600 ? `${offCourse ? 'Off course · ' : ''}${direction} · ${Math.round(distance)} m` : fullDirection;
      this.hudDirection.setAttribute('aria-label',fullDirection);
      if (course.vehicle === 'hoverbike') {
        const difference = target.y - actor.y;
        const fullAltitude = Math.abs(difference) < Math.min(2, target.halfHeight * .5) ? 'Altitude on line · fly through the ring' : `${difference > 0 ? '↑ Climb' : '↓ Descend'} ${Math.ceil(Math.abs(difference))} m · ${difference > 0 ? 'E / UP' : 'Q / DOWN'}`;
        this.hudAltitude.textContent = innerWidth <= 600 ? (Math.abs(difference) < Math.min(2, target.halfHeight * .5) ? 'Altitude OK' : `${difference > 0 ? '↑ Climb' : '↓ Descend'} ${Math.ceil(Math.abs(difference))} m`) : fullAltitude;
        this.hudAltitude.setAttribute('aria-label',fullAltitude);
      } else this.hudAltitude.textContent = 'Ride through the numbered arches in order';
    }
    if (offCourse !== wasOffCourse && run?.status === 'running') this.live.textContent = offCourse
      ? `Off course. Follow the route map and direction to gate ${next + 1}.`
      : `Back on course. Continue to gate ${next + 1}.`;
    if (run?.status === 'invalid') this.hudDirection.textContent = run.reason || 'Restart to begin a fresh timed run.';
    const best = this.records.best(course); this.hudBest.textContent = this.circuit ? 'ROOM RACE · SEPARATE FROM SOLO RECORDS' : best === null ? 'PERSONAL BEST —' : `PERSONAL BEST ${formatTrialTime(best)}`;
    const ghostTime = run?.elapsed ?? 0;
    const ghostRaceActive = run?.status === 'running' || run?.status === 'countdown';
    this.hudPaceGhost.hidden = !this.ghostsEnabled || !ghostRaceActive || !this.paceGhost || ghostTime > this.paceGhost.seconds;
    this.hudRecordedGhost.hidden = !this.ghostsEnabled || !ghostRaceActive || !this.recordedGhost || ghostTime > this.recordedGhost.seconds;
    this.hudGhostNotice.hidden = !this.hudPaceGhost.hidden || !this.hudRecordedGhost.hidden;
    this.hudGhostNotice.textContent = !this.ghostsEnabled ? 'GHOSTS HIDDEN' : this.preparing ? 'GHOSTS GETTING READY' : !ghostRaceActive ? 'RACE ENDED' : this.paceGhost || this.recordedGhost ? 'GHOSTS FINISHED' : 'NO GHOST AVAILABLE';
    const ghostLabels: string[] = [];
    if (!this.hudPaceGhost.hidden) ghostLabels.push('Cyan pace guide');
    if (!this.hudRecordedGhost.hidden) ghostLabels.push('Violet recorded ghost');
    this.hudGhosts.setAttribute('aria-label', ghostLabels.join(' and ') || this.hudGhostNotice.textContent || 'Ghost riders');
    this.hud.dataset.ghosts = this.ghostsEnabled ? 'on' : 'off';
    this.hud.dataset.ghostVisible = String(this.ghostView.visibleCount);
    this.hud.dataset.ghostTracks = String(Number(!!this.paceGhost) + Number(!!this.recordedGhost));
    this.hud.dataset.recordedGhost = this.recordedGhost ? 'ready' : 'none';
    this.hud.dataset.ghostState = JSON.stringify(this.ghostView.snapshot());
    this.hud.dataset.paused = String(paused); this.hud.dataset.vehicle = course.vehicle;
    this.drawCourseMap(this.hudMap, course, actor, next);
  }

  private showResults() {
    const course = this.current, run = this.run; if (!course || !run) return;
    if (this.circuit) { this.showRoomResults(); return; }
    const replayTrack = run.status === 'finished' && this.actor ? this.ghostRecorder?.finish(run, this.actor) : null;
    const ghostSaved = replayTrack ? this.ghostStore.save(replayTrack) : null;
    this.ghostRecorder = undefined;
    this.hooks.clear();
    const valid = run.status === 'finished' && run.finish !== null;
    const saved = valid ? this.records.save(course, run.finish!, run.splits) : undefined;
    const title = node('h2', '', valid ? saved?.improved ? 'Your new personal best.' : 'That’s a clean finish.' : 'Ready for another run?'); title.id = 'trial-results-title';
    const detail = valid ? `${course.name} · ${course.gates.length} checkpoints cleared.` : run.reason || 'The run ended before the finish. Restart to set a time.';
    const score = node('p', 'trial-result-time', valid ? formatTrialTime(run.finish) : 'RUN ENDED');
    const comparison = valid && this.bestBefore !== null ? `${formatTrialSplit(run.finish! - this.bestBefore)} against your previous best of ${formatTrialTime(this.bestBefore)}.` : valid ? 'First finish on this course. Your next run has a time to beat.' : 'This attempt did not change your personal best.';
    const actions = node('div', 'trial-result-actions');
    const replay = button('Race again · R', () => this.restart(), 'trial-primary'); replay.autofocus = true;
    actions.append(replay, button('Choose course', () => this.open(course.vehicle)), button('Keep exploring', () => this.interrupt()));
    this.results.replaceChildren(node('span', 'trial-eyebrow', seriesName(course.vehicle).toUpperCase()), title, score, node('p', 'trial-result-detail', detail), node('p', 'trial-result-comparison', comparison));
    if (valid && run.splits.length) {
      const details = node('details', 'trial-splits'); details.append(node('summary', '', course.laps && course.laps > 1 ? 'Lap and checkpoint splits' : 'Checkpoint splits'));
      const list = node('ol');
      run.splits.forEach((time, index) => {
        const row = node('li'); const perLap = course.gatesPerLap ?? course.gates.length;
        const label = course.laps && course.laps > 1 ? ((index + 1) % perLap === 0 ? `Lap ${(index + 1) / perLap} · ${index === course.gates.length - 1 ? 'Finish' : 'Split'}` : `Lap ${Math.floor(index / perLap) + 1} · Turn ${(index % perLap) + 1}`) : index === course.gates.length - 1 ? 'Finish' : `Gate ${index + 1}`;
        row.append(node('span', '', label), node('time', '', formatTrialTime(time))); list.append(row);
      });
      details.append(list); this.results.append(details);
    }
    if (valid && !saved?.saved) this.results.append(node('p', 'trial-note', 'Browser storage is unavailable. This best time is saved for the current visit only.'));
    if (valid) this.results.append(node('p', 'trial-note', ghostSaved
      ? `${ghostSaved.improved ? 'Your recorded ghost is ready for the next run.' : 'Your fastest recorded ghost is kept for the next run.'}${ghostSaved.saved ? '' : ' The replay is available for this visit only.'}`
      : 'A complete replay was unavailable for this run. Your finish time is still recorded.'));
    this.results.append(actions);
    this.live.textContent = valid ? `Finished in ${formatTrialTime(run.finish)}. ${saved?.improved ? 'New personal best.' : ''}` : detail;
    if (!this.results.open) this.results.showModal();
    this.updateGhosts(); this.refreshHud();
  }

  private showRoomResults() {
    const circuit = this.circuit; if (!circuit) return;
    this.hooks.clear(); this.hooks.assistance?.(0, {x: 0, z: 0}, null, 0);
    const title = node('h2', '', circuit.phase === 'finished' ? 'Wingman circuit complete.' : 'Room race ended.'); title.id = 'trial-results-title';
    const table = node('ol', 'trial-room-results');
    const order = [...circuit.plan.players].sort((a, b) => (circuit.runs.get(a.id)!.finish ?? Infinity) - (circuit.runs.get(b.id)!.finish ?? Infinity));
    for (const player of order) table.append(node('li', '', player.name + ' · ' + formatTrialTime(circuit.runs.get(player.id)!.finish)));
    this.results.replaceChildren(node('span', 'trial-eyebrow', 'SKY CIRCUIT · WINGMAN'), title, table,
      node('p', 'trial-note', circuit.reason || 'Both riders returned through the final start/finish line. Shared-boost results are kept separate from solo personal bests.'),
      button('Choose next course', () => { this.interrupt(); this.open('hoverbike'); }, 'trial-primary'), button('Return to exploring', () => this.interrupt()));
    if (!this.results.open) this.results.showModal(); this.refreshHud();
  }

  private toast(text: string) {
    clearTimeout(this.noticeTimer); this.notice.textContent = text; this.notice.hidden = false;
    this.noticeTimer = window.setTimeout(() => { this.notice.hidden = true; }, 4500);
  }

  private clearRoute() {
    this.atmosphere?.dispose(); this.atmosphere = undefined;
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>(), textures = new Set<T.Texture>();
    this.world.traverse(object => {
      if ('geometry' in object && object.geometry instanceof T.BufferGeometry) geometries.add(object.geometry);
      if ('material' in object) for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material instanceof T.Material) {
        materials.add(material); if ('map' in material && material.map instanceof T.Texture) textures.add(material.map);
      }
    });
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); textures.forEach(texture => texture.dispose());
    this.world.clear(); this.gateObjects = [];
  }

  private buildRoute(course: TrialCourse) {
    this.clearRoute();
    if (course.vehicle === 'hoverbike') this.atmosphere = new SkyCircuitAtmosphere(this.scene, course.start, {route: course.gates.slice(0, course.gatesPerLap ?? course.gates.length), onCheer: gain => this.audio.cheer(gain), measureUpdates: true});
    const oneLapCount = course.laps && course.laps > 1 ? Math.floor((course.path.length - 1) / course.laps) + 1 : course.path.length;
    const path = course.path.slice(0,oneLapCount).map(point => new T.Vector3(point.x, point.y + (course.vehicle === 'onewheel' ? .12 : 0), point.z));
    if (path.length > 1) {
      const line = new T.Line(new T.BufferGeometry().setFromPoints(path), new T.LineDashedMaterial({color: course.color, transparent: true, opacity: .45, dashSize: course.vehicle === 'hoverbike' ? 5 : 2.5, gapSize: course.vehicle === 'hoverbike' ? 5 : 2.5, depthWrite: false}));
      line.computeLineDistances(); this.world.add(line);
    }
    if(REFERENCE_STYLE)this.world.add(referenceRoute(course.path.slice(0,oneLapCount),course.vehicle==='onewheel'));
    for (const [index, gate] of course.gates.slice(0,course.gatesPerLap??course.gates.length).entries()) {
      const group = new T.Group(); group.position.set(gate.x, gate.y, gate.z); group.rotation.y = gate.heading;
      const ground = course.vehicle === 'onewheel', height = ground ? Math.max(2.8, gate.halfHeight) : gate.halfHeight;
      const ring = new T.Mesh(new T.TorusGeometry(gate.radius, ground ? .10 : .18, 6, ground ? 28 : 40, ground ? Math.PI : Math.PI * 2), new T.MeshBasicMaterial({color: index === (course.gatesPerLap??course.gates.length) - 1 ? '#f5d38d' : course.color, transparent: true, opacity: .9, depthWrite: false}));
      ring.scale.y = height / gate.radius; if (ground) ring.position.y = .10;
      if(REFERENCE_STYLE){ring.geometry.dispose();ring.material.dispose();group.add(referenceGate(gate.radius,height,ground));}else group.add(ring);
      const label = document.createElement('canvas'); label.width = 256; label.height = 120;
      const ctx = label.getContext('2d');
      if (ctx) {
        ctx.fillStyle = REFERENCE_STYLE?'#161e2bf5':'#092329e6'; ctx.fillRect(0, 0, 256, 120); ctx.strokeStyle = index === (course.gatesPerLap??course.gates.length) - 1 ? '#f5d38d' : course.color; ctx.lineWidth = 5; ctx.strokeRect(3, 3, 250, 114);
        ctx.fillStyle = '#f5eddb'; ctx.textAlign = 'center'; ctx.font = 'bold 58px system-ui'; ctx.fillText(String(index + 1).padStart(2, '0'), 128, 65);
        ctx.font = '17px system-ui'; ctx.fillText(index === (course.gatesPerLap??course.gates.length) - 1 ? (course.finishAtStart ? 'START / FINISH' : course.laps && course.laps>1?'LAP / FINISH':'FINISH') : 'CHECKPOINT', 128, 100);
        const texture = new T.CanvasTexture(label); texture.colorSpace = T.SRGBColorSpace;
        const sprite = new T.Sprite(new T.SpriteMaterial({map: texture, transparent: true, depthWrite: false}));
        const width = REFERENCE_STYLE?(ground?3.8:7):(ground?2.6:5); sprite.scale.set(width, width * 120 / 256, 1); sprite.position.y = height + (ground ? .85 : 1.5); group.add(sprite);
      }
      this.gateObjects.push(group); this.world.add(group);
    }
  }

  private syncGates() {
    const next = this.run?.next ?? 0;
    const cyclic=(this.current?.laps??1)>1,len=this.gateObjects.length;
    this.gateObjects.forEach((group,index)=>{
      const ahead=cyclic?(index-(next%len)+len)%len:index-next;
      group.visible=ahead>=0&&ahead<=2;
      group.traverse(object=>{
        if('material' in object && object.material instanceof T.Material)object.material.opacity=ahead===0?1:ahead===1?.42:.22;
      });
    });
  }

  private mapFrame(course: TrialCourse, width: number, height: number) {
    const points = [course.start, ...course.path, ...course.gates];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const point of points) { minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x); minZ = Math.min(minZ, point.z); maxZ = Math.max(maxZ, point.z); }
    if (course.category === 'island') for (const [x, z] of this.data.island) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const rangeX = Math.max(90, maxX - minX),rangeZ = Math.max(90, maxZ - minZ);
    const scale = Math.min((width - 54) / rangeX, (height - 42) / rangeZ) * .92;
    return {scale, px: (x: number) => width / 2 + (x - (minX + maxX) / 2) * scale, pz: (z: number) => height / 2 + (z - (minZ + maxZ) / 2) * scale};
  }

  private mapBackground(course: TrialCourse, width: number, height: number, cache = true) {
    const key = `${course.id}:${width}:${height}`, cached = cache && this.mapBackgrounds.get(key); if (cached) return cached;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d'); if (!context) return canvas;
    const {px, pz} = this.mapFrame(course, width, height);
    context.fillStyle = '#0b2932'; context.fillRect(0, 0, width, height);
    const polygon = (points: [number, number][], color: string) => {
      context.beginPath(); points.forEach(([x, z], index) => index ? context.lineTo(px(x), pz(z)) : context.moveTo(px(x), pz(z))); context.closePath(); context.fillStyle = color; context.fill();
    };
    polygon(this.data.mainland, '#334d43'); polygon(this.data.island, '#334d43');
    for (const island of this.data.outerIslets ?? []) polygon(island.points, '#334d43');
    for (const water of this.data.water) { polygon(water.points, '#0b2932'); for (const hole of water.holes) polygon(hole, '#334d43'); }
    context.strokeStyle = '#8faaa04f'; context.lineWidth = 1;
    for (const road of this.data.roads) {
      if (road.foot) continue;
      context.beginPath(); road.points.forEach(([x, z], index) => index ? context.lineTo(px(x), pz(z)) : context.moveTo(px(x), pz(z))); context.stroke();
    }
    context.lineJoin = 'round'; context.lineCap = 'round'; context.strokeStyle = '#061c23'; context.lineWidth = 7;
    const mapPath = course.laps && course.laps>1 ? course.path.slice(0,Math.floor((course.path.length-1)/course.laps)+1) : course.path;
    context.beginPath(); mapPath.forEach((point,index)=>index?context.lineTo(px(point.x),pz(point.z)):context.moveTo(px(point.x),pz(point.z))); context.stroke();
    context.strokeStyle = course.color; context.lineWidth = 3; context.stroke();
    for (const [index, gate] of course.gates.slice(0,course.gatesPerLap??course.gates.length).entries()) {
      context.fillStyle = '#e5e9d7'; context.beginPath(); context.arc(px(gate.x), pz(gate.z), index === (course.gatesPerLap??course.gates.length) - 1 ? 4 : 2.2, 0, Math.PI * 2); context.fill();
      if (index > 0 && index < course.gates.length - 1 && index % 3 === 0) {
        context.save(); context.translate(px(gate.x), pz(gate.z)); context.rotate(-gate.heading); context.fillStyle = course.color;
        context.beginPath(); context.moveTo(0, 6); context.lineTo(-3, -3); context.lineTo(3, -3); context.closePath(); context.fill(); context.restore();
      }
    }
    context.fillStyle = '#f5d38d'; context.fillRect(px(course.start.x) - 3, pz(course.start.z) - 3, 6, 6);
    if (cache) { context.font = 'bold 11px system-ui'; context.fillStyle = '#dce9df'; context.fillText('N ↑', 12, 19); }
    if (cache) this.mapBackgrounds.set(key, canvas); return canvas;
  }

  private drawCourseMap(canvas: HTMLCanvasElement, course: TrialCourse, actor?: TrialPose, next?: number) {
    const context = canvas.getContext('2d'); if (!context) return;
    const {width, height} = canvas;
    let {px, pz} = this.mapFrame(course, width, height);
    context.clearRect(0, 0, width, height);
    if (actor && course.category === 'island') {
      // Long island circuits need nearby bends to stay readable. One reusable
      // atlas supplies the local HUD crop; course cards retain the full loop.
      if (this.hudAtlas?.courseId !== course.id) this.hudAtlas = {courseId: course.id, canvas: this.mapBackground(course, 1536, 768, false)};
      const atlas = this.hudAtlas.canvas, source = this.mapFrame(course, atlas.width, atlas.height);
      const spanZ = course.vehicle === 'hoverbike' ? 500 : 250, spanX = spanZ * width / height;
      const centerX = actor.x + Math.sin(actor.heading) * spanZ * .12, centerZ = actor.z + Math.cos(actor.heading) * spanZ * .12;
      px = x => width / 2 + (x - centerX) * width / spanX;
      pz = z => height / 2 + (z - centerZ) * height / spanZ;
      context.fillStyle = '#0b2932'; context.fillRect(0, 0, width, height);
      context.drawImage(atlas, source.px(centerX) - spanX * source.scale / 2, source.pz(centerZ) - spanZ * source.scale / 2, spanX * source.scale, spanZ * source.scale, 0, 0, width, height);
      context.font = 'bold 11px system-ui'; context.fillStyle = '#dce9df'; context.fillText('N ↑', 12, 19);
    } else context.drawImage(this.mapBackground(course, width, height), 0, 0);
    if (next !== undefined && course.gates[next]) {
      const target = course.gates[next], x = Math.max(9, Math.min(width - 9, px(target.x))), z = Math.max(9, Math.min(height - 9, pz(target.z)));
      context.strokeStyle = '#f5d38d'; context.fillStyle = '#10252e'; context.lineWidth = 3; context.beginPath(); context.arc(x, z, 7, 0, Math.PI * 2); context.fill(); context.stroke();
    }
    if (actor && this.ghostsEnabled && this.run && (this.run.status === 'running' || this.run.status === 'countdown')) {
      for (const track of [this.paceGhost, this.recordedGhost]) {
        const ghost = sampleTrialGhost(track, this.run.elapsed, this.mapGhostPose); if (!ghost || !track) continue;
        const x = px(ghost.x), z = pz(ghost.z); if (x < 5 || z < 5 || x > width - 5 || z > height - 5) continue;
        context.fillStyle = TRIAL_GHOST_COLORS[track.kind]; context.strokeStyle = '#071d23'; context.lineWidth = 1.5;
        context.beginPath(); context.arc(x, z, 4, 0, Math.PI * 2); context.fill(); context.stroke();
      }
    }
    if (actor) {
      const x = Math.max(9, Math.min(width - 9, px(actor.x))), z = Math.max(9, Math.min(height - 9, pz(actor.z)));
      context.save(); context.translate(x, z); context.rotate(-actor.heading); context.fillStyle = '#ffffff'; context.strokeStyle = '#071d23'; context.lineWidth = 2;
      context.beginPath(); context.moveTo(0, 8); context.lineTo(-5, -5); context.lineTo(0, -3); context.lineTo(5, -5); context.closePath(); context.fill(); context.stroke(); context.restore();
    }
  }

  drawMap(context: CanvasRenderingContext2D, px: (x: number) => number, pz: (z: number) => number) {
    if (!this.active || !this.current) return;
    const course = this.current; context.save(); context.strokeStyle = course.color; context.lineWidth = 3;
    const mapPath = course.laps && course.laps>1 ? course.path.slice(0,Math.floor((course.path.length-1)/course.laps)+1) : course.path;
    context.beginPath(); mapPath.forEach((point,index)=>index?context.lineTo(px(point.x),pz(point.z)):context.moveTo(px(point.x),pz(point.z))); context.stroke();
    const target = course.gates[this.run?.next ?? 0];
    if (target) { context.strokeStyle = '#f5d38d'; context.beginPath(); context.arc(px(target.x), pz(target.z), 5, 0, Math.PI * 2); context.stroke(); }
    context.restore();
  }
}
