import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { silentSound, sound } from '../../game/sound';
import { useControlMode } from '../../game/controlMode';

export interface MiniGame3DContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  maxAniso: number;
  isSoftwareGl: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
}

export interface MiniGame3DHooks {
  onFrame: (dt: number, elapsed: number) => void;
  onPointerDown?: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => void;
  onPointerMove?: (ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera) => void;
}

interface MiniGame3DStageProps {
  ariaLabel: string;
  testId?: string;
  skyHex?: number;
  className?: string;
  timeScale?: number;
  onSetup: (ctx: MiniGame3DContext) => MiniGame3DHooks;
}

let cachedIsSoftwareGl: boolean | null = null;

function detectSoftwareWebGL(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = true;
    return true;
  }
}

export interface MiniGameDisplayOptions {
  compact: boolean;
  muteSfx: boolean;
}

export const MiniGameDisplayContext = React.createContext<MiniGameDisplayOptions>({
  compact: false,
  muteSfx: false,
});

export function useMiniGameSfx() {
  const { muteSfx } = React.useContext(MiniGameDisplayContext);
  return muteSfx ? silentSound : sound;
}

export const MiniGame3DStage: React.FC<MiniGame3DStageProps> = ({
  ariaLabel,
  testId,
  skyHex = 0xbae6fd,
  className = 'h-64 sm:h-72 w-full',
  timeScale = 1,
  onSetup,
}) => {
  const { compact } = React.useContext(MiniGameDisplayContext);
  const { isMobileMode } = useControlMode();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const setupRef = useRef(onSetup);
  setupRef.current = onSetup;
  const timeScaleRef = useRef(timeScale);
  timeScaleRef.current = timeScale;
  const isMobileRef = useRef(isMobileMode);
  isMobileRef.current = isMobileMode;
  const sceneRef = useRef<THREE.Scene | null>(null);
  const skyHexRef = useRef(skyHex);
  skyHexRef.current = skyHex;

  useEffect(() => {
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(skyHex);
    }
  }, [skyHex]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const lightweight = isSoftwareGl || compact;
    const width = container.clientWidth || (compact ? 300 : 560);
    const height = container.clientHeight || (compact ? 120 : 280);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(skyHexRef.current);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 120);
    camera.position.set(0, 4.2, 8.2);
    camera.lookAt(0, 0.8, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !lightweight,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(lightweight ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = !lightweight;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();

    // Standard 3-point Wii Party U stage lighting
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x86efac, 0.55);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5db, 1.05);
    keyLight.position.set(6, 11, 7);
    keyLight.castShadow = !lightweight;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.5);
    rimLight.position.set(-7, 6, -6);
    scene.add(rimLight);

    const tracked: { dispose: () => void }[] = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      tracked.push(item);
      return item;
    };

    const hooks = setupRef.current({
      scene,
      camera,
      renderer,
      maxAniso: renderer.capabilities.getMaxAnisotropy(),
      isSoftwareGl,
      track,
    });

    const getNdc = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        y: -((ev.clientY - rect.top) / rect.height) * 2 + 1,
      };
    };

    const handlePointerDown = (ev: PointerEvent) => {
      if (isMobileRef.current) {
        ev.preventDefault();
      }
      const { x, y } = getNdc(ev);
      if (isMobileRef.current && hooks.onPointerMove) {
        hooks.onPointerMove(x, y, camera);
      }
      if (!hooks.onPointerDown) return;
      hooks.onPointerDown(x, y, camera);
    };

    const handlePointerMove = (ev: PointerEvent) => {
      if (isMobileRef.current) {
        ev.preventDefault();
      }
      if (!hooks.onPointerMove) return;
      const { x, y } = getNdc(ev);
      hooks.onPointerMove(x, y, camera);
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    let lastW = width;
    let lastH = height;
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || (compact ? 300 : 560);
      const h = container.clientHeight || (compact ? 80 : 280);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    let lastTime = performance.now();
    let elapsed = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        polls++;
        gl.flush();
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && polls < 12) {
          frameId = requestAnimationFrame(poll);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 20);
        }
      };
      frameId = requestAnimationFrame(poll);
    }

    function loop() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;
      const ts = Math.max(0.1, Math.min(6, timeScaleRef.current));
      const subSteps = ts > 1.5 ? Math.min(4, Math.ceil(ts)) : 1;
      const subDt = (rawDt * ts) / subSteps;
      for (let s = 0; s < subSteps; s++) {
        elapsed += subDt;
        hooks.onFrame(subDt, elapsed);
      }
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(loop);
      } else {
        frameId = requestAnimationFrame(loop);
      }
    }

    hooks.onFrame(0.001, 0);
    renderer.render(scene, camera);
    renderer.domElement.dataset.rendered = '1';
    frameId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      while (tracked.length > 0) {
        tracked.pop()?.dispose();
      }
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, [compact]);

  const stageClass = compact
    ? 'h-20 w-full pointer-events-none'
    : className;

  return (
    <div
      ref={mountRef}
      data-testid={testId}
      aria-label={ariaLabel}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative overflow-hidden rounded-xl border-2 border-[#1F2421] bg-[#E0F2FE] shadow-inner select-none ${isMobileMode ? 'touch-control-surface' : ''} ${stageClass}`}
    />
  );
};
