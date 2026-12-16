export type ControlsProbe = {
  getYaw: () => number;
  getSpeed: () => number;
  setSteer?: (v: number) => void;
  setKeys?: (codes: string[]) => void;
};

declare global {
  interface Window {
    __controlsTest?: ControlsProbe;
  }
}

export const telemetry = { yaw: 0, speed: 0 };

let qaKeys: Set<string> | null = null;
let qaSteer: number | null = null;

export function qaKeySet(): Set<string> | null {
  return qaKeys;
}

export function qaSteerValue(): number | null {
  return qaSteer;
}

export function installProbe(): void {
  window.__controlsTest = {
    getYaw: () => telemetry.yaw,
    getSpeed: () => telemetry.speed,
    setSteer: (v) => {
      qaSteer = v;
    },
    setKeys: (codes) => {
      qaKeys = new Set(codes);
    },
  };
}
