import type { AetherActId, AetherPhysicsTelemetry } from './aetherSafetyMath';

export interface AetherExecutiveSnapshotInput {
  webglDataUrl: string | null;
  telemetry: AetherPhysicsTelemetry;
  activeAct: AetherActId;
  scopeTitle: string;
  clockLabel: string;
}

const loadImageElement = (src: string): Promise<HTMLImageElement | null> =>
  new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Composes a 1600x900 dark-void executive briefing snapshot combining WebGL orb canvas & live KPI telemetry. */
export const composeAetherExecutiveSnapshot = async (
  input: AetherExecutiveSnapshotInput,
): Promise<string | null> => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background deep aerospace void
  const grad = ctx.createRadialGradient(800, 450, 90, 800, 450, 860);
  grad.addColorStop(0, '#091528');
  grad.addColorStop(1, '#02040a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1600, 900);

  if (input.webglDataUrl) {
    const orbImg = await loadImageElement(input.webglDataUrl);
    if (orbImg) {
      ctx.drawImage(orbImg, 0, 0, 1600, 900);
    }
  }

  // Top telemetry header plate
  ctx.fillStyle = 'rgba(4, 9, 18, 0.84)';
  ctx.strokeStyle = 'rgba(56, 217, 245, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.fillRect(36, 28, 1528, 68);
  ctx.strokeRect(36, 28, 1528, 68);

  ctx.fillStyle = '#38d9f5';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('PSI // AETHER COMMAND SOVEREIGN SNAPSHOT', 60, 68);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(`${input.scopeTitle} · ${input.clockLabel}`, 640, 68, 640);

  // Safety Score & VETO pill
  ctx.fillStyle = input.telemetry.vetoTriggered ? '#be123c' : '#0f766e';
  ctx.fillRect(1300, 40, 244, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px monospace';
  const badgeText = input.telemetry.vetoTriggered
    ? `PSI ${input.telemetry.safetyIndex.toFixed(1)} · VETO`
    : `PSI ${input.telemetry.safetyIndex.toFixed(1)} · 참고`;
  ctx.fillText(badgeText, 1318, 69);

  // Bottom executive summary card
  ctx.fillStyle = 'rgba(4, 9, 18, 0.88)';
  ctx.strokeStyle = 'rgba(244, 193, 109, 0.36)';
  ctx.fillRect(36, 766, 1528, 104);
  ctx.strokeRect(36, 766, 1528, 104);

  const readout = input.telemetry.actReadouts[input.activeAct];
  ctx.fillStyle = '#f4c16d';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(readout.formulaTag, 60, 800);
  if (input.telemetry.missingWeatherCount) {
    ctx.fillText(`기상 미수신 ${input.telemetry.missingWeatherCount}곳`, 1100, 800);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText(readout.summary, 60, 834);

  const topSites = input.telemetry.rankedSites
    .slice(0, 3)
    .map(s => `${s.shortLabel} (${Math.round(s.riskScore * 100)}%)`)
    .join('   |   ');
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px sans-serif';
  ctx.fillText(`위험 순위: ${topSites}`, 60, 858);

  return canvas.toDataURL('image/png');
};

export const downloadDataUrl = (dataUrl: string, filename: string): void => {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
