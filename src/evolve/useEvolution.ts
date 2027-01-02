// Runs the optical synth, drone, visuals, and linked parameter evolution intervals.
import type React from 'react';
import { useEffect } from 'react';
import { every } from '../bounce/offlineClock';
import { BACKGROUND_FILTERS, type BackgroundFilterId } from '../lib/backgroundFilters';
import { evolveBaseFreq, evolveFreqRange } from '../lib/perceptual';
import { type DroneVoice } from '../presets';

type Props = {
  isEvolving: boolean;
  isPlaying: boolean;
  setScanSpeed: React.Dispatch<React.SetStateAction<number>>;
  mutationAmount: number;
  setBaseFreq: React.Dispatch<React.SetStateAction<number>>;
  setFreqRange: React.Dispatch<React.SetStateAction<number>>;
  setCutoffMod: React.Dispatch<React.SetStateAction<number>>;
  setScanScale: React.Dispatch<React.SetStateAction<number>>;
  isDroneEvolving: boolean;
  setDroneFilterCutoff: React.Dispatch<React.SetStateAction<number>>;
  droneEvolutionAmount: number;
  setDroneSpread: React.Dispatch<React.SetStateAction<number>>;
  setDroneLfoFreq: React.Dispatch<React.SetStateAction<number>>;
  setDroneVoices: React.Dispatch<React.SetStateAction<DroneVoice[]>>;
  isVisualsEvolving: boolean;
  visualColorMode: 'preset' | 'auto';
  setVisualPalette: React.Dispatch<React.SetStateAction<string[]>>;
  visualsEvolutionAmount: number;
  setQuantizeAmount: React.Dispatch<React.SetStateAction<number>>;
  setVisualBackgroundFilter: React.Dispatch<React.SetStateAction<BackgroundFilterId>>;
  isEvolutionLinked: boolean;
  setIsEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  setIsDroneEvolving: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSequencerGenerative: React.Dispatch<React.SetStateAction<boolean>>;
  setMutationAmount: React.Dispatch<React.SetStateAction<number>>;
  setDroneEvolutionAmount: React.Dispatch<React.SetStateAction<number>>;
  setSequencerMutationRate: React.Dispatch<React.SetStateAction<number>>;
};

export function useEvolution({
  isEvolving,
  isPlaying,
  setScanSpeed,
  mutationAmount,
  setBaseFreq,
  setFreqRange,
  setCutoffMod,
  setScanScale,
  isDroneEvolving,
  setDroneFilterCutoff,
  droneEvolutionAmount,
  setDroneSpread,
  setDroneLfoFreq,
  setDroneVoices,
  isVisualsEvolving,
  visualColorMode,
  setVisualPalette,
  visualsEvolutionAmount,
  setQuantizeAmount,
  setVisualBackgroundFilter,
  isEvolutionLinked,
  setIsEvolving,
  setIsDroneEvolving,
  setIsSequencerGenerative,
  setMutationAmount,
  setDroneEvolutionAmount,
  setSequencerMutationRate,
}: Props) {
  // Optical Synth Evolution Effect
  useEffect(() => {
    if (!isEvolving || !isPlaying) return;

    const stopEvolving = every(2500, () => {
      // Modulate optical synth parameters — round to keep values clean
      setScanSpeed(prev => {
        const delta = (Math.random() - 0.5) * 0.05 * mutationAmount;
        return Math.round(Math.max(0.01, Math.min(2, prev + delta)) * 10) / 10;
      });

      setBaseFreq(prev => evolveBaseFreq(prev, Math.random(), mutationAmount));
      setFreqRange(prev => evolveFreqRange(prev, Math.random(), mutationAmount));

      setCutoffMod(prev => {
        const delta = (Math.random() - 0.5) * 500 * mutationAmount;
        return Math.round(Math.max(0, Math.min(10000, prev + delta)));
      });

      setScanScale(prev => {
        const delta = (Math.random() - 0.5) * 0.1 * mutationAmount;
        return Math.round(Math.max(0.1, Math.min(5, prev + delta)) * 10) / 10;
      });
    });

    return stopEvolving;
  }, [isEvolving, isPlaying, mutationAmount]);

  // Drone Evolution Effect
  useEffect(() => {
    if (!isDroneEvolving || !isPlaying) return;

    const stopEvolving = every(2000, () => {
      // Modulate drone parameters slightly — round to keep values clean
      setDroneFilterCutoff(prev => {
        const delta = (Math.random() - 0.5) * 100 * droneEvolutionAmount;
        return Math.round(Math.max(100, Math.min(8000, prev + delta)));
      });

      setDroneSpread(prev => {
        const delta = (Math.random() - 0.5) * 0.1 * droneEvolutionAmount;
        return Math.round(Math.max(0, Math.min(1, prev + delta)) * 100) / 100;
      });

      setDroneLfoFreq(prev => {
        const delta = (Math.random() - 0.5) * 0.2 * droneEvolutionAmount;
        return Math.round(Math.max(0.01, Math.min(10, prev + delta)) * 10) / 10;
      });

      setDroneVoices(prev => prev.map(v => ({
        ...v,
        detune: Math.round(v.detune + (Math.random() - 0.5) * 4 * droneEvolutionAmount),
        pan: Math.round(Math.max(-1, Math.min(1, v.pan + (Math.random() - 0.5) * 0.1 * droneEvolutionAmount)) * 100) / 100
      })));
    });

    return stopEvolving;
  }, [isDroneEvolving, isPlaying, droneEvolutionAmount]);

  // Visuals Evolution Effect
  useEffect(() => {
    if (!isVisualsEvolving || !isPlaying) return;

    const stopEvolving = every(3000, () => {
      // Modulate visual parameters
      if (visualColorMode === 'preset') {
        setVisualPalette(prev => prev.map(color => {
          // Subtle color shifting
          const r = parseInt(color.slice(1, 3), 16);
          const g = parseInt(color.slice(3, 5), 16);
          const b = parseInt(color.slice(5, 7), 16);
          
          const shift = () => (Math.random() - 0.5) * 10 * visualsEvolutionAmount;
          const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
          
          const newR = clamp(r + shift());
          const newG = clamp(g + shift());
          const newB = clamp(b + shift());
          
          return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
        }));
      }

      setQuantizeAmount(prev => {
        const delta = (Math.random() - 0.5) * 0.05 * visualsEvolutionAmount;
        return Math.round(Math.max(0, Math.min(1, prev + delta)) * 100) / 100;
      });

      // Occasionally cycle background filter
      if (Math.random() < 0.1 * visualsEvolutionAmount) {
        setVisualBackgroundFilter(BACKGROUND_FILTERS[Math.floor(Math.random() * BACKGROUND_FILTERS.length)].id);
      }
    });

    return stopEvolving;
  }, [isVisualsEvolving, isPlaying, visualsEvolutionAmount, visualColorMode]);

  // Linked Evolution Logic
  useEffect(() => {
    if (!isEvolutionLinked) return;
    
    // If linked, sync all evolution states and amounts to the visuals one
    setIsEvolving(isVisualsEvolving);
    setIsDroneEvolving(isVisualsEvolving);
    setIsSequencerGenerative(isVisualsEvolving);
    
    setMutationAmount(visualsEvolutionAmount);
    setDroneEvolutionAmount(visualsEvolutionAmount);
    setSequencerMutationRate(visualsEvolutionAmount);
  }, [isEvolutionLinked, isVisualsEvolving, visualsEvolutionAmount]);
}
