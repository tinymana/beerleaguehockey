/** The camera's side of it: the picture is drawn in full light range, then exposed, graded and given a little bloom, falloff and grain. */
import * as THREE from 'three';

const QUAD_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

function quad(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: QUAD_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
}

export class Lens {
  private readonly scene = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly plane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly full: THREE.WebGLRenderTarget;
  private readonly glow: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly bright: THREE.ShaderMaterial;
  private readonly blur: THREE.ShaderMaterial;
  private readonly finish: THREE.ShaderMaterial;
  private readonly bloom: boolean;

  constructor(private readonly gl: THREE.WebGLRenderer, light: boolean) {
    this.bloom = !light;
    this.full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: light ? 2 : 4 });
    const small = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.glow = [small(), small()];
    this.bright = quad('uniform sampler2D uMap; varying vec2 vUv; void main() { vec3 c = min( texture2D( uMap, vUv ).rgb, vec3( 8.0 ) ); float l = max( c.r, max( c.g, c.b ) ); gl_FragColor = vec4( c * smoothstep( 1.05, 2.2, l ), 1.0 ); }', { uMap: { value: this.full.texture } });
    this.blur = quad(
      `uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
       void main() { vec3 c = texture2D( uMap, vUv ).rgb * 0.227;
         for ( int i = 1; i < 5; i ++ ) { float f = float( i ); float w = i == 1 ? 0.1946 : i == 2 ? 0.1216 : i == 3 ? 0.054 : 0.0162; c += ( texture2D( uMap, vUv + uStep * f * 1.4 ).rgb + texture2D( uMap, vUv - uStep * f * 1.4 ).rgb ) * w; }
         gl_FragColor = vec4( c, 1.0 ); }`,
      { uMap: { value: null }, uStep: { value: new THREE.Vector2() } },
    );
    this.finish = quad(
      /* glsl */ `
      uniform sampler2D uMap; uniform sampler2D uGlow; uniform float uBloom; uniform float uTime; uniform vec2 uTexel; varying vec2 vUv;
      #include <tonemapping_pars_fragment>
      float grain( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) + uTime ) * 43758.5453 ); }
      void main() {
        vec3 c = texture2D( uMap, vUv ).rgb;
        // The camera's own sharpening, as every broadcast has.
        vec3 near = texture2D( uMap, vUv + vec2( uTexel.x, 0.0 ) ).rgb + texture2D( uMap, vUv - vec2( uTexel.x, 0.0 ) ).rgb + texture2D( uMap, vUv + vec2( 0.0, uTexel.y ) ).rgb + texture2D( uMap, vUv - vec2( 0.0, uTexel.y ) ).rgb;
        c = max( c + ( c - near * 0.25 ) * 0.35, 0.0 );
        c += texture2D( uGlow, vUv ).rgb * uBloom;
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot( q, q ) * 0.62;
        c = ACESFilmicToneMapping( c );
        // A touch of contrast and colour, cool in the shadows and warm in the lights.
        float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
        c = mix( vec3( l ), c, 1.10 );
        c = mix( c * vec3( 0.95, 0.985, 1.06 ), c * vec3( 1.015, 1.0, 0.985 ), smoothstep( 0.05, 0.6, l ) );
        gl_FragColor = sRGBTransferOETF( vec4( clamp( c, 0.0, 1.0 ), 1.0 ) );
        gl_FragColor.rgb += ( grain( gl_FragCoord.xy ) - 0.5 ) * 0.022;
      }`,
      { uMap: { value: this.full.texture }, uGlow: { value: this.glow[0].texture }, uBloom: { value: light ? 0 : 0.55 }, uTime: { value: 0 }, uTexel: { value: new THREE.Vector2() } },
      { defines: { OPAQUE: '' } },
    );
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finish);
    this.plane.frustumCulled = false;
    this.scene.add(this.plane);
  }

  resize(width: number, height: number): void {
    this.full.setSize(width, height);
    const [w, h] = [Math.max(8, Math.round(width / 5)), Math.max(8, Math.round(height / 5))];
    for (const g of this.glow) g.setSize(w, h);
    (this.finish.uniforms.uTexel as THREE.IUniform<THREE.Vector2>).value.set(1 / width, 1 / height);
  }

  private pass(material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.plane.material = material;
    this.gl.setRenderTarget(to);
    this.gl.render(this.scene, this.eye);
  }

  /** Draw to the page, or into `out` for a still. */
  draw(scene: THREE.Scene, camera: THREE.Camera, time: number, out: THREE.WebGLRenderTarget | null = null): void {
    const gl = this.gl;
    gl.setRenderTarget(this.full);
    gl.render(scene, camera);
    if (this.bloom) {
      this.pass(this.bright, this.glow[0]);
      const step = this.blur.uniforms.uStep as THREE.IUniform<THREE.Vector2>;
      const map = this.blur.uniforms.uMap as THREE.IUniform<THREE.Texture | null>;
      for (let i = 0; i < 2; i++) {
        step.value.set((1 + i) / this.glow[0].width, 0);
        map.value = this.glow[0].texture;
        this.pass(this.blur, this.glow[1]);
        step.value.set(0, (1 + i) / this.glow[0].height);
        map.value = this.glow[1].texture;
        this.pass(this.blur, this.glow[0]);
      }
    }
    (this.finish.uniforms.uTime as THREE.IUniform<number>).value = time % 10;
    this.pass(this.finish, out);
  }

  dispose(): void {
    this.full.dispose();
    for (const g of this.glow) g.dispose();
    for (const m of [this.bright, this.blur, this.finish]) m.dispose();
    this.plane.geometry.dispose();
  }
}
