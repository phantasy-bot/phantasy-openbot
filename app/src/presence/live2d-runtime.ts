import type { VRMState } from "./types";

export type Live2DController = {
  setState(state: VRMState): void;
  destroy(): void;
};

declare global {
  interface Window {
    Live2DCubismCore?: unknown;
    PIXI?: {
      Application: new (options: Record<string, unknown>) => {
        view: HTMLCanvasElement;
        screen: { width: number; height: number };
        stage: { addChild: (child: unknown) => void };
        destroy: (
          removeView?: boolean,
          options?: { children: boolean },
        ) => void;
      };
      live2d?: {
        Live2DModel: { from: (url: string) => Promise<Live2DModelHandle> };
      };
    };
  }
}

type Live2DModelHandle = {
  width: number;
  height: number;
  x: number;
  y: number;
  anchor: { set: (x: number, y: number) => void };
  scale: { set: (value: number) => void };
  destroy?: () => void;
  internalModel?: {
    coreModel?: {
      setParameterValueById?: (id: string, value: number) => void;
    };
  };
};

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(el);
  });
}

/**
 * Mounts a user-supplied Live2D Cubism model using a user-supplied `live2dcubismcore.min.js`.
 * Phantasy does not bundle or redistribute the proprietary Live2D Cubism SDK Core.
 */
export async function mountLive2D(
  host: HTMLElement,
  options: { coreUrl: string; modelUrl: string },
): Promise<Live2DController> {
  await loadScript(options.coreUrl);
  if (!window.Live2DCubismCore) {
    throw new Error(
      "Live2DCubismCore was not initialized by the supplied script.",
    );
  }
  if (!window.PIXI?.live2d?.Live2DModel) {
    throw new Error(
      "PIXI.live2d runtime not found. Ensure pixi.js and pixi-live2d-display are loaded.",
    );
  }

  const app = new window.PIXI.Application({
    backgroundAlpha: 0,
    antialias: true,
    resizeTo: host,
  });
  app.view.style.width = "100%";
  app.view.style.height = "100%";
  host.replaceChildren(app.view);

  const model = await window.PIXI.live2d.Live2DModel.from(options.modelUrl);
  const scale = Math.min(
    (app.screen.width * 0.85) / Math.max(model.width, 1),
    (app.screen.height * 0.9) / Math.max(model.height, 1),
  );
  model.anchor.set(0.5, 0.5);
  model.scale.set(scale);
  model.x = app.screen.width / 2;
  model.y = app.screen.height / 2;
  app.stage.addChild(model);

  return {
    setState(next: VRMState) {
      const core = model.internalModel?.coreModel;
      if (!core?.setParameterValueById) return;
      core.setParameterValueById("ParamMouthOpenY", next.talking ? 0.8 : 0);
      core.setParameterValueById("ParamEyeLOpen", next.blink ? 0 : 1);
      core.setParameterValueById("ParamEyeROpen", next.blink ? 0 : 1);
    },
    destroy() {
      model.destroy?.();
      app.destroy(true, { children: true });
      host.replaceChildren();
    },
  };
}
