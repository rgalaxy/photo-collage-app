import * as THREE from 'three';

/**
 * What the glaze reflects: a quiet room with paper-screen windows. The window
 * grid shows up as crisp little highlights on every pot.
 */
export function studioLight(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const mat = (color: string, power: number): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    m.color.multiplyScalar(power);
    return m;
  };
  const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; void main(){ float y = vP.y;
      vec3 c = mix(vec3(.16,.2,.25), vec3(.42,.55,.66), smoothstep(-.6,.4,y)); c = mix(c, vec3(.95,1.05,1.1), smoothstep(.35,1.,y)); gl_FragColor = vec4(c, 1.); }`,
  }));
  room.add(shell);
  const window3 = (x: number, y: number, z: number, w: number, h: number, power: number, cols: number, rows: number): void => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const pane = mat('#fff6e6', power);
    const gap = 0.12;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w / cols - gap * w * 0.3, h / rows - gap * h * 0.3), pane);
      m.position.set((i + 0.5) * (w / cols) - w / 2, (j + 0.5) * (h / rows) - h / 2, 0);
      g.add(m);
    }
    g.lookAt(0, 0, 0);
    room.add(g);
  };
  window3(-7, 8, 9, 7, 6, 9, 3, 2);
  window3(9, 5, 7, 3, 6, 4, 2, 3);
  window3(2, 11, -4, 9, 4, 5, 3, 1);
  window3(-10, 0, -6, 3, 8, 2.5, 1, 3);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, 0.012).texture;
  pmrem.dispose();
  room.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  return env;
}
