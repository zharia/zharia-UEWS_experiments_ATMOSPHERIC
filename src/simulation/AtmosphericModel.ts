import type {
  DerivedAtmosphere,
  LightningState,
  SimulationConfig,
} from '../types/atmosphere';
import { clamp, hash1, lerp, smoothstep } from './prng';
import { MORPHOLOGY_PROFILES } from './presets';
import { estimateCloudBase } from './thermodynamics';
import { deriveWindField } from './windField';
import { partitionPrecipitation } from './precipitationPhase';

/**
 * Coherent Atmospheric Model
 *
 * Separates meteorologically constrained coupling (where temperature, humidity,
 * pressure, instability, and shear govern LCL cloud base, condensation, anvil growth,
 * rain, and virga evaporation) from direct artistic manipulation.
 *
 * Also drives deterministic lightning discharge cycles and primary cloud-cell tracking.
 */
export class AtmosphericModel {
  private manualFlashRequested = false;
  private manualFlashStart = -100;
  private manualFlashSeed = 1;

  public requestManualLightning(simTime: number, seed: number): void {
    this.manualFlashRequested = true;
    this.manualFlashStart = simTime;
    this.manualFlashSeed = (seed + Math.floor(simTime * 100)) | 0;
  }

  public evaluate(
    config: SimulationConfig,
    simTime: number,
    lightningConfig: SimulationConfig = config
  ): DerivedAtmosphere {
    const { atmosphere, sculpture, simulationMode, seed } = config;
    const profile = MORPHOLOGY_PROFILES[sculpture.morphology];

    // 1. Solar Geometry from timeOfDay (0..24) + azimuth + artistic elevation offset
    // Sunrise ~ 6:00, Solar Noon ~ 12:30, Sunset ~ 18:45
    const hourAngle = ((config.timeOfDay - 12.5) / 12.0) * Math.PI;
    const maxElevRad = 1.06; // ~61 deg max seasonal elevation
    const baseElevRad = Math.asin(
      clamp(Math.cos(hourAngle) * Math.sin(maxElevRad) + 0.08 * Math.sin(maxElevRad), -0.95, 0.95)
    );
    const elevOffsetRad = (config.solarElevationOffset * Math.PI) / 180;
    const sunElevRad = clamp(baseElevRad + elevOffsetRad, -0.55, 1.48);
    const sunElevDeg = (sunElevRad * 180) / Math.PI;

    const azimRad = (config.solarAzimuth * Math.PI) / 180;
    const cosEl = Math.cos(sunElevRad);
    const sunDir: [number, number, number] = [
      Math.sin(azimRad) * cosEl,
      Math.sin(sunElevRad),
      -Math.cos(azimRad) * cosEl,
    ];

    // 2. Solar color & atmospheric tints based on elevation & humidity/turbidity
    const dayFactor = smoothstep(-4, 18, sunElevDeg);
    const goldenFactor =
      smoothstep(-3, 4, sunElevDeg) * (1 - smoothstep(8, 28, sunElevDeg));
    const twilightFactor =
      smoothstep(-12, -2, sunElevDeg) * (1 - smoothstep(0, 8, sunElevDeg));

    const sunR = lerp(0.55, lerp(1.0, 1.0, dayFactor), smoothstep(-6, 12, sunElevDeg));
    const sunG = lerp(0.58, lerp(0.42, 0.96, dayFactor), smoothstep(-4, 16, sunElevDeg));
    const sunB = lerp(0.85, lerp(0.22, 0.90, dayFactor), smoothstep(-2, 22, sunElevDeg));

    // At night, moonlight provides a cool silvery directional source
    const nightWeight = 1 - smoothstep(-8, 1, sunElevDeg);
    const sunIntensityMult =
      atmosphere.solarIntensity * lerp(0.18, 0.92, smoothstep(-6, 14, sunElevDeg));

    const sunColor: [number, number, number] = [
      lerp(sunR, 0.52, nightWeight) * sunIntensityMult,
      lerp(sunG, 0.64, nightWeight) * sunIntensityMult,
      lerp(sunB, 0.92, nightWeight) * sunIntensityMult,
    ];

    const skyZenithTint: [number, number, number] = [
      lerp(0.025, lerp(0.14, 0.11, dayFactor), smoothstep(-10, 12, sunElevDeg)) +
        goldenFactor * 0.05,
      lerp(0.04, lerp(0.19, 0.29, dayFactor), smoothstep(-10, 12, sunElevDeg)) +
        twilightFactor * 0.03,
      lerp(0.1, lerp(0.38, 0.64, dayFactor), smoothstep(-10, 12, sunElevDeg)),
    ];

    const skyHorizonTint: [number, number, number] = [
      lerp(0.05, 0.42, dayFactor) + goldenFactor * 0.32 + twilightFactor * 0.14,
      lerp(0.07, 0.52, dayFactor) + goldenFactor * 0.12 + twilightFactor * 0.05,
      lerp(0.13, 0.66, dayFactor) - goldenFactor * 0.14 + twilightFactor * 0.18,
    ];

    // 3. Lifting Condensation Level (LCL) & Meteorological Coupling
    const { lclAltitudeKm } = estimateCloudBase(
      atmosphere.temperature,
      atmosphere.humidity
    );
    const lowPressureBoost = clamp((1013 - atmosphere.pressure) / 40, -0.35, 0.85);

    const seedPhase = hash1(17, seed) * Math.PI * 2;
    const lifeFreq = 0.035 * (0.6 + atmosphere.updrafts * 0.8);
    const lifeWave =
      0.5 +
      0.35 * Math.sin(simTime * lifeFreq + seedPhase) +
      0.15 * Math.cos(simTime * lifeFreq * 1.73 + seedPhase * 1.3);
    const dLife = Math.cos(simTime * lifeFreq + seedPhase);
    // Weather phenomena share the seeded cloud lifecycle, but each responds
    // on its own timescale. Showers peak after cloud growth; fog breathes more
    // slowly so the scene changes perceptibly without flickering.
    const showerPulse = lerp(0.24, 1.0, smoothstep(0.22, 0.82, lifeWave));
    const fogWave = 0.5 + 0.5 * Math.sin(simTime * 0.012 + seedPhase * 0.71);
    const fogPulse = lerp(0.58, 1.18, fogWave);
    const stormPulse = lerp(0.62, 1.18, smoothstep(0.18, 0.88, lifeWave));

    let lifecyclePhase = 'Mature';
    if (lifeWave < 0.32) lifecyclePhase = dLife >= 0 ? 'Forming' : 'Dissipating';
    else if (lifeWave < 0.58) lifecyclePhase = dLife >= 0 ? 'Growing' : 'Decaying';
    else lifecyclePhase = 'Mature';

    const lifecycleFactor = lerp(0.86, 1.14, lifeWave);

    let effectiveBaseKm = sculpture.altitude;
    let effectiveThicknessKm = sculpture.thickness;
    let effectiveDensity = sculpture.density;
    let effectiveCoverage = sculpture.coverage;
    let effectiveErosion = sculpture.erosion;
    let effectiveWarp = sculpture.domainWarp;
    let effectiveAnvil = sculpture.anvilFactor;
    let effectiveWispy = sculpture.wispyFactor;
    let effectiveRain = atmosphere.precipitation;
    let effectiveVirga = 0;
    let effectiveFog = atmosphere.fogDensity;

    if (simulationMode === 'meteorological') {
      if (sculpture.morphology === 'cirrus') {
        effectiveBaseKm = clamp(lerp(sculpture.altitude, 7.2, 0.35), 4.8, 9.0);
      } else if (sculpture.morphology === 'altocumulus') {
        effectiveBaseKm = clamp(
          lerp(sculpture.altitude, lclAltitudeKm + 2.2, 0.35),
          2.0,
          6.2
        );
      } else {
        effectiveBaseKm = clamp(lerp(sculpture.altitude, lclAltitudeKm, 0.45), 0.55, 4.8);
      }

      const moistureFactor = smoothstep(15, 95, atmosphere.humidity);
      effectiveCoverage = clamp(
        sculpture.coverage * lerp(0.65, 1.25, moistureFactor) * lerp(0.92, 1.08, lifeWave),
        0.08,
        0.95
      );

      const convectiveDrive =
        atmosphere.instability * 0.55 + atmosphere.updrafts * 0.45 + Math.max(0, lowPressureBoost) * 0.35;
      effectiveThicknessKm = clamp(
        sculpture.thickness * lerp(0.75, 1.38, convectiveDrive) * lifecycleFactor,
        0.35,
        8.2
      );

      effectiveDensity = clamp(
        sculpture.density *
          lerp(0.75, 1.28, moistureFactor * 0.6 + convectiveDrive * 0.4) *
          lifecycleFactor,
        0.2,
        2.5
      );

      // Growing/mature phases retain more connected mass; dissipating phases
      // expose more detail through erosion. Both derive from the same cycle.
      effectiveErosion = clamp(
        sculpture.erosion *
          lerp(0.8, 1.2, atmosphere.turbulence) *
          lerp(1.08, 0.92, lifeWave),
        0.05,
        0.98
      );
      effectiveWarp = clamp(
        sculpture.domainWarp + atmosphere.turbulence * 0.3 + atmosphere.windShear * 0.2,
        0.0,
        1.6
      );

      effectiveAnvil = clamp(
        Math.max(
          sculpture.anvilFactor,
          profile.anvilFactor * (0.4 + atmosphere.instability * 0.4 + atmosphere.windShear * 0.35)
        ),
        0.0,
        1.0
      );

      effectiveWispy = clamp(
        Math.max(sculpture.wispyFactor, atmosphere.windShear * 0.45 * (sculpture.morphology === 'cirrus' ? 1.2 : 0.5)),
        0.0,
        1.0
      );

      const moistureReady = smoothstep(45, 85, atmosphere.humidity);
      effectiveRain = clamp(atmosphere.precipitation * moistureReady * showerPulse, 0, 1);
      const drySubCloud = smoothstep(75, 35, atmosphere.humidity) * smoothstep(10, 32, atmosphere.temperature);
      const stormVirgaBoost = sculpture.morphology === 'cumulonimbus' ? 0.25 : 0.0;
      effectiveVirga = clamp(
        atmosphere.precipitation * showerPulse * (0.35 + 0.65 * drySubCloud + stormVirgaBoost),
        0,
        1
      );

      const calmWind = 1 - smoothstep(8, 30, atmosphere.windSpeed);
      effectiveFog = clamp(
        atmosphere.fogDensity * fogPulse * lerp(0.65, 1.35, smoothstep(55, 98, atmosphere.humidity) * (0.6 + 0.4 * calmWind)),
        0,
        1
      );
    } else {
      effectiveDensity *= lerp(0.95, 1.05, lifeWave);
      effectiveRain = clamp(effectiveRain * showerPulse, 0, 1);
      effectiveVirga = clamp(effectiveRain * 0.6, 0, 1);
      effectiveFog = clamp(effectiveFog * fogPulse, 0, 1);
    }

    const precipitationPhase = partitionPrecipitation(effectiveRain, atmosphere.temperature, atmosphere.humidity);
    effectiveRain = precipitationPhase.rain;
    const effectiveSleet = precipitationPhase.sleet;
    const effectiveSnow = precipitationPhase.snow;

    const { windVector, shearVector } = deriveWindField(atmosphere);

    const isGlobe = config.worldFraming === 'snowglobe';
    const windLength = Math.hypot(windVector[0], windVector[2]);
    const windAxis: [number, number] = windLength > 1e-5
      ? [windVector[0] / windLength, windVector[2] / windLength]
      : [Math.sin(seedPhase), Math.cos(seedPhase)];
    const cellAlongWind = Math.sin(simTime * 0.095 + seedPhase) * 1.35;
    const cellAcrossWind = Math.cos(simTime * 0.073 + seedPhase * 1.4) * 0.85;
    const primaryCellPosition: [number, number, number] = isGlobe
      ? [
          windAxis[0] * cellAlongWind - windAxis[1] * cellAcrossWind,
          1.45 + clamp((effectiveBaseKm - 0.5) * 0.35, 0.2, 2.2) + (lifeWave - 0.5) * 0.48,
          windAxis[1] * cellAlongWind + windAxis[0] * cellAcrossWind,
        ]
      : [
          Math.sin(seedPhase) * 2.5 + windVector[0] * simTime * 16.0,
          effectiveBaseKm + effectiveThicknessKm * 0.45,
          -7.5 + Math.cos(seedPhase * 1.4) * 2.5 + windVector[2] * simTime * 16.0,
        ];

    // Lightning event timing follows the selected target state, not the
    // presentation-only preset blend. Cloud geometry remains interpolated.
    const lightning = this.computeLightning(
      lightningConfig,
      simTime,
      effectiveBaseKm,
      effectiveThicknessKm,
      primaryCellPosition,
      stormPulse
    );

    return {
      sunDirection: sunDir,
      sunColor,
      sunElevationDeg: sunElevDeg,
      skyZenithTint,
      skyHorizonTint,
      effectiveBaseKm,
      effectiveThicknessKm,
      effectiveDensity,
      effectiveCoverage,
      effectiveErosion,
      effectiveWarp,
      effectiveAnvil,
      effectiveWispy,
      effectiveRain,
      effectiveSleet,
      effectiveSnow,
      effectiveVirga,
      effectiveFog,
      lclAltitudeKm,
      lifecyclePhase,
      lifecycleFactor,
      windVector,
      shearVector,
      primaryCellPosition,
      lightning,
    };
  }

  private computeLightning(
    config: SimulationConfig,
    simTime: number,
    baseKm: number,
    thicknessKm: number,
    primaryCell: [number, number, number],
    stormPulse: number
  ): LightningState {
    const stormPotential =
      (config.sculpture.morphology === 'cumulonimbus' ? 1.0 : 0.25) *
      clamp(config.atmosphere.instability * 0.65 + config.atmosphere.precipitation * 0.55, 0, 1.2);

    const isGlobe = config.worldFraming === 'snowglobe';

    // Check manual flash first (lasts ~0.75s with multi-stroke flicker)
    if (this.manualFlashRequested) {
      const age = simTime - this.manualFlashStart;
      if (age >= 0 && age < 0.78) {
        const stroke1 = Math.exp(-age * 11.0);
        const stroke2 = age > 0.14 ? Math.exp(-(age - 0.14) * 14.0) * 0.85 : 0;
        const stroke3 = age > 0.31 ? Math.exp(-(age - 0.31) * 18.0) * 0.55 : 0;
        const intensity = clamp(stroke1 + stroke2 + stroke3, 0, 1.4) * 4.2;
        const rx = (hash1(this.manualFlashSeed, 11) - 0.5) * (isGlobe ? 4.4 : 8.0);
        const rz = (hash1(this.manualFlashSeed, 23) - 0.5) * (isGlobe ? 4.4 : 8.0);
        const fy = isGlobe
          ? 2.1 + hash1(this.manualFlashSeed, 31) * 1.8
          : baseKm + thicknessKm * (0.35 + hash1(this.manualFlashSeed, 31) * 0.4);
        return {
          active: true,
          intensity,
          position: [
            isGlobe ? rx * 0.6 : primaryCell[0] + rx * 0.4,
            fy,
            isGlobe ? rz * 0.6 : primaryCell[2] - 4.0 + rz * 0.4,
          ],
          color: [0.74, 0.84, 1.0],
          boltSeed: this.manualFlashSeed,
          age,
        };
      } else if (age >= 0.78) {
        this.manualFlashRequested = false;
      }
    }

    // Automatic deterministic storm flashes
    if (stormPotential < 0.38) {
      return {
        active: false,
        intensity: 0,
        position: [0, isGlobe ? 2.6 : baseKm + thicknessKm * 0.5, isGlobe ? 0 : -10],
        color: [0.75, 0.85, 1.0],
        boltSeed: 0,
        age: 10,
      };
    }

    const cycleDuration = lerp(7.5, 2.4, clamp((stormPotential - 0.38) / 0.8, 0, 1));
    const slot = Math.floor(simTime / cycleDuration);
    const localT = simTime - slot * cycleDuration;
    const triggerChance = hash1(slot, config.seed + 911);

    if (triggerChance > 0.35 && localT < 0.7) {
      const offset = hash1(slot, config.seed + 313) * 0.2;
      const age = localT - offset;
      if (age >= 0 && age < 0.65) {
        const s1 = Math.exp(-age * 12.0);
        const s2 = age > 0.11 ? Math.exp(-(age - 0.11) * 16.0) * 0.9 : 0;
        const intensity = clamp(s1 + s2, 0, 1.3) * 3.8
          * clamp(stormPotential, 0.5, 1.2) * stormPulse;
        const fx = (hash1(slot, config.seed + 101) - 0.5) * (isGlobe ? 4.8 : 18.0);
        const fz = (isGlobe ? 0.0 : -6.0) + (hash1(slot, config.seed + 202) - 0.5) * (isGlobe ? 4.8 : 18.0);
        const fy = isGlobe
          ? 2.0 + hash1(slot, config.seed + 303) * 1.9
          : baseKm + thicknessKm * (0.3 + hash1(slot, config.seed + 303) * 0.45);
        return {
          active: true,
          intensity,
          position: [fx, fy, fz],
          color: [0.72, 0.82, 1.0],
          boltSeed: slot * 73 + config.seed,
          age,
        };
      }
    }

    return {
      active: false,
      intensity: 0,
      position: [0, baseKm + thicknessKm * 0.5, -10],
      color: [0.75, 0.85, 1.0],
      boltSeed: 0,
      age: 10,
    };
  }
}
