/** The light in the building: rows of lamps over the ice, the dark roof between them, and the white of the ice coming back up. */
import * as THREE from 'three';

/** What shiny and matt things see around them, baked once into a blurred map. */
export function surroundings(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const room = new THREE.Scene();
  const flat = (c: number, k = 1): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    room.add(mesh);
  };
  // Roof, stands all round, and the sheet of ice below.
  add(new THREE.BoxGeometry(60, 30, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2a3140).multiplyScalar(0.9), side: THREE.BackSide }), 0, 9, 0);
  add(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), flat(0xdfe9f2, 0.95), 0, -2.2, 0);
  add(new THREE.CylinderGeometry(24, 24, 5, 32, 1, true), flat(0x39404f, 0.8), 0, 2, 0);
  for (let x = -1; x <= 1; x++) for (let z = -3; z <= 3; z++) add(new THREE.BoxGeometry(4.2, 0.2, 1.7), flat(0xfff6e8, 17), x * 10, 17, z * 7);
  const made = new THREE.PMREMGenerator(gl);
  const out = made.fromScene(room, 0.012);
  made.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return out;
}
