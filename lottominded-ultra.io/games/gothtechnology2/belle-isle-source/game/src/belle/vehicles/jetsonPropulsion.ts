import * as T from 'three';

// Each motor owns one translucent material shared by its two spinning blades.
const fadeMaterials = new WeakMap<T.Mesh, T.Material>();
export function jetsonBladeFadeDraw(blade: T.Mesh) {
  const faded = fadeMaterials.get(blade);
  if (!faded) return;
  // Compile the live geometry/material pair without swapping a visible blade or advancing the motor.
  const draw = new T.Mesh(blade.geometry, faded);
  draw.name = blade.name + ' spin-up';
  return draw;
}

const TAU = Math.PI * 2;
const bounded = (v: number, min = -1, max = 1) =>
  Number.isFinite(v) ? T.MathUtils.clamp(v, min, max) : 0;

// One instanced draw for all eight exposures, one for the motor shimmer.
// Neither effect requires a scene color copy or a transmission render pass.
function effect(parent: T.Object3D, haze: boolean) {
  const geometry = haze
    ? new T.CylinderGeometry(.106, .073, .12, 24, 5, true)
    : new T.CircleGeometry(.470, 64).rotateX(-Math.PI / 2);
  const samples = new T.InstancedBufferAttribute(new Float32Array(8 * 2), 2);
  samples.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('motorSample', samples);
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    side: haze ? T.FrontSide : T.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec2 motorSample;
      varying vec2 motor;
      varying vec2 coord;
      void main() {
        motor = motorSample;
        coord = uv;
        vec3 p = position;
        ${haze ? 'p.xz *= 1.0 + 0.07 * sin(13.0 * uv.y - motor.y + 36.0 * p.x);' : ''}
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 motor;
      varying vec2 coord;
      void main() {
        ${haze ? `
          float ripple = sin(24.0*coord.y - motor.y + 1.3*sin(18.84956*coord.x + motor.y));
          float envelope = smoothstep(0.0, 0.18, coord.y) * (1.0-smoothstep(0.32, 1.0, coord.y));
          vec3 glow = mix(vec3(.98,.52,.22), vec3(.72,.88,1.0), coord.y);
          gl_FragColor = vec4(glow, motor.x * envelope * (.105 + .075*ripple));
        ` : `
          vec2 d = 2.0*coord-1.0;
          float r = length(d);
          float ring = smoothstep(.90,.96,r);
          float sweep = .5 + .5*cos(2.0*(atan(d.y,d.x + .000001) - motor.y + .13*r));
          float edge = smoothstep(.085,.14,r) * (1.0-smoothstep(.98,1.0,r));
          vec3 tint = mix(vec3(.015,.025,.033), vec3(.58,.73,.79), .78*ring*sweep);
          gl_FragColor = vec4(tint, motor.x * edge * (.092 + .132*sweep + .092*ring));
        `}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = new T.InstancedMesh(geometry, material, 8);
  mesh.name = haze ? 'Jetson_Motor_Haze' : 'Jetson_Rotor_Blur';
  if (!haze) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible = false;
  parent.add(mesh);
  return { mesh, samples, dispose() {
    mesh.removeFromParent();
    mesh.dispose();
    geometry.dispose();
    material.dispose();
  } };
}

/** Uses the authored hub positions, neutral rotor phases and blade-local +X radial axes. */
export function createJetsonPropulsion(model: T.Object3D) {
  const frame = model.getObjectByName('JETSON_ONE_ROOT')!;
  const motors = (['FL', 'FR', 'RL', 'RR'] as const).flatMap(corner =>
    ['Upper', 'Lower'].map(level => {
      const id = corner + '_' + level;
      const rotor = frame.getObjectByName('Rotor_' + id)!;
      const bell = frame.getObjectByName('Motor_Bell_' + id)!;
      const blades = ['A', 'B'].map(side => {
        const node = rotor.getObjectByName('Propeller_' + id + '_' + side) as T.Mesh<T.BufferGeometry, T.Material>;
        // Authored blade roots start at 57 mm while the hubs end at 38 mm.
        // Seat the roots in the hubs and keep sweeping tips off the nose.
        const position = node.position.clone();
        node.translateX(-.029);
        return { node, position, neutral: node.quaternion.clone(), original: node.material };
      });
      const faded = blades[0].original.clone();
      faded.transparent = true;
      faded.depthWrite = false;
      fadeMaterials.set(blades[0].node, faded);
      const front = Math.sign(rotor.position.z);
      const right = -Math.sign(rotor.position.x);
      const direction = front * right * (level === 'Upper' ? 1 : -1);
      return { rotor, bell, blades, faded, front, right, direction,
        neutral: rotor.quaternion.clone(), rpm: 0, phase: 0, exposure: 0 };
    })
  );
  const blur = effect(frame, false), haze = effect(frame, true);
  const matrix = new T.Matrix4(), tilt = new T.Quaternion(), turn = new T.Quaternion();
  const axis = new T.Vector3(), xAxis = new T.Vector3(1, 0, 0), up = new T.Vector3(0, 1, 0);
  motors.forEach(({ rotor, bell }, i) => {
    blur.mesh.setMatrixAt(i, matrix.makeTranslation(rotor.position));
    haze.mesh.setMatrixAt(i, matrix.makeTranslation(bell.position.x, bell.position.y + .04, bell.position.z));
  });
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let forward = 0, bank = 0, steering = 0, heatClock = 0;
  return {
    animated: motors.flatMap(m => [m.rotor, ...m.blades.map(b => b.node)]),
    update(power: number, pitch: number, roll: number, yaw: number, speed: number, dt: number, reduceMotion = false) {
      const delta = bounded(dt, 0, .25);
      const input = bounded(power, 0);
      const cruise = bounded(Math.abs(speed) / 35, 0);
      const spool = 1 - Math.exp(-3.5 * delta), response = 1 - Math.exp(-9 * delta);
      forward += ((input ? bounded(pitch) : 0) - forward) * response;
      bank += ((input ? bounded(roll) : 0) - bank) * response;
      steering += ((input ? bounded(yaw) : 0) - steering) * response;
      heatClock = (heatClock + delta * 7) % TAU;
      const calm = reduceMotion || !!reduced?.matches;
      let sum = 0;
      haze.mesh.visible = blur.mesh.visible = false;
      for (let i = 0; i < motors.length; i++) {
        const m = motors[i];
        // +Z forward, -X pilot right. Opposite shafts share a tilt plane.
        const balance = -.08 * (forward * m.front + bank * m.right) + .07 * steering * m.direction;
        const target = input * (2180 + 220 * cruise) * (1 + balance);
        const old = m.rpm;
        m.rpm += (target - old) * spool;
        if (target === 0 && m.rpm < 1) m.rpm = 0;
        sum += m.rpm;
        const load = m.rpm / 2400;
        // Integrate the exponential spool response, including at low frame rates.
        const radians = m.direction * TAU / 60 * (target * delta + (old - target) * spool / 3.5);
        m.phase = (m.phase + radians) % TAU;
        axis.set(forward - .28 * steering * m.right, 0, bank + .28 * steering * m.front);
        const extent = axis.length();
        // Limit diagonal commands to the same boom clearance as a single axis.
        tilt.setFromAxisAngle(axis.normalize(), Math.min(1, extent) * .067);
        m.rotor.quaternion.copy(tilt).multiply(m.neutral).multiply(turn.setFromAxisAngle(up, m.phase));
        m.rotor.userData.rpm = m.rpm;

        const mix = T.MathUtils.smoothstep(m.rpm, calm ? 15 : 200, calm ? 60 : 530);
        m.faded.opacity = 1 - mix;
        turn.setFromAxisAngle(xAxis, m.direction * Math.min(.19, .155 * load));
        for (const b of m.blades) {
          b.node.quaternion.copy(b.neutral).multiply(turn);
          b.node.visible = mix < 1;
          b.node.material = mix > 0 && mix < 1 ? m.faded : b.original;
        }
        // Animate the long exposure slowly enough to avoid apparent reversal.
        if (!calm) m.exposure = (m.exposure + m.direction * delta * (5 + load * 7)) % TAU;
        blur.samples.setXY(i, mix, m.exposure + i * .93);
        blur.mesh.setMatrixAt(i, matrix.makeRotationFromQuaternion(tilt).setPosition(m.rotor.position));
        blur.mesh.visible ||= mix > 0;
        const heat = calm ? 0 : T.MathUtils.smoothstep(load, .27, .93);
        haze.samples.setXY(i, heat, heatClock + i * 1.7);
        haze.mesh.visible ||= heat > 0;
      }
      blur.mesh.instanceMatrix.needsUpdate = true;
      blur.samples.needsUpdate = haze.samples.needsUpdate = true;
      return sum / motors.length;
    },
    dispose() {
      blur.dispose();
      haze.dispose();
      for (const m of motors) {
        m.rotor.quaternion.copy(m.neutral);
        delete m.rotor.userData.rpm;
        for (const b of m.blades) {
          b.node.position.copy(b.position);
          b.node.quaternion.copy(b.neutral);
          b.node.material = b.original;
          b.node.visible = true;
        }
        fadeMaterials.delete(m.blades[0].node);
        m.faded.dispose();
      }
    }
  };
}
