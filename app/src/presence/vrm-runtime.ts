import { type VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VRMState } from "./types";

export type VRMController = {
  setState(state: VRMState): void;
  destroy(): void;
};

function setExpression(vrm: VRM, name: string, value: number): void {
  const manager = vrm.expressionManager;
  if (manager?.getExpression(name)) {
    manager.setValue(name, value);
  }
}

function applyState(vrm: VRM, state: VRMState, time: number): void {
  const targetExpression =
    state.expression === "working"
      ? "relaxed"
      : state.expression === "done"
        ? "happy"
        : "neutral";

  for (const name of ["happy", "relaxed", "neutral", "sad", "surprised"]) {
    setExpression(vrm, name, name === targetExpression ? 0.45 : 0);
  }
  setExpression(vrm, "blink", state.blink ? 1 : 0);

  if (state.talking) {
    const pulse = (Math.sin(time * 17) + 1) / 2;
    setExpression(vrm, "aa", 0.2 + pulse * 0.68);
    setExpression(vrm, "ih", 0.08 + (1 - pulse) * 0.28);
  } else {
    for (const name of ["aa", "ee", "ih", "oh", "ou"]) {
      setExpression(vrm, name, 0);
    }
  }
}

function applyBodyAnimation(vrm: VRM, state: VRMState, time: number): void {
  const intensity =
    state.expression === "working"
      ? 0.75
      : state.expression === "done"
        ? 0.9
        : 0.35;
  const head = vrm.humanoid?.getNormalizedBoneNode("head");
  if (head) {
    head.rotation.y = Math.sin(time * 0.65) * 0.03 * intensity;
    head.rotation.z = Math.sin(time * 0.48) * 0.015 * intensity;
  }
  const spine = vrm.humanoid?.getNormalizedBoneNode("spine");
  if (spine) {
    spine.rotation.x = Math.sin(time * 1.1) * 0.01 * intensity;
  }
}

/**
 * Mounts a Three.js + `@pixiv/three-vrm` WebGL stage into `host` and loads a `.vrm` model from `url`.
 */
export async function mountVRM(
  host: HTMLElement,
  url: string,
): Promise<VRMController> {
  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  host.replaceChildren(canvas);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x20202a, 1.15));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
  keyLight.position.set(1, 1.5, 2);
  scene.add(keyLight);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const loader = new GLTFLoader();
  loader.setCrossOrigin("anonymous");
  loader.register((parser) => new VRMLoaderPlugin(parser));

  const gltf = await loader.loadAsync(url);
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) {
    renderer.dispose();
    throw new Error("VRM model missing from GLTF payload");
  }

  try {
    VRMUtils.rotateVRM0(vrm);
  } catch {
    // VRM 1.0 models already face +Z / camera-ready orientation.
  }
  scene.add(vrm.scene);

  const bounds = new THREE.Box3().setFromObject(vrm.scene);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 1);
  // Full-body framing like Animates.ai (shows head to shoes with breathing room)
  camera.position.set(
    center.x,
    center.y + height * 0.04,
    center.z + height * 2.05,
  );
  camera.lookAt(center.x, center.y + height * 0.02, center.z);

  const resize = () => {
    const width = Math.max(1, host.clientWidth || 320);
    const heightPx = Math.max(1, host.clientHeight || 320);
    camera.aspect = width / heightPx;
    camera.updateProjectionMatrix();
    renderer.setSize(width, heightPx, false);
  };
  resize();

  const resizeObserver =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
  resizeObserver?.observe(host);

  let state: VRMState = { talking: false, blink: false, expression: "idle" };
  let animationFrame = 0;
  let lastTime = performance.now();
  let destroyed = false;

  const tick = (time: number) => {
    if (destroyed) return;
    animationFrame = window.requestAnimationFrame(tick);
    const delta = Math.min(0.1, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    applyState(vrm, state, time / 1000);
    applyBodyAnimation(vrm, state, time / 1000);
    vrm.update(delta);
    renderer.render(scene, camera);
  };
  animationFrame = window.requestAnimationFrame(tick);

  return {
    setState(next: VRMState) {
      state = next;
    },
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      VRMUtils.deepDispose(vrm.scene);
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
