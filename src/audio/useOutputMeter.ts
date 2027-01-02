// Draws the master bus frequency visualizer bars onto its canvas while playing.
import type React from 'react';
import { useEffect } from 'react';
import { type MasterBus } from '../audio/masterBus';

type Props = {
  visualizerCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  masterBusRef: React.RefObject<MasterBus | null>;
  isPlaying: boolean;
  isLoaded: boolean;
};

export function useOutputMeter({
  visualizerCanvasRef,
  masterBusRef,
  isPlaying,
  isLoaded,
}: Props) {
  // Draw Visualizer
  useEffect(() => {
    const visualizerCanvas = visualizerCanvasRef.current;
    if (!visualizerCanvas || !masterBusRef.current) return;

    const ctx = visualizerCanvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = masterBusRef.current.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    let animationFrameId: number;
    const draw = () => {
      animationFrameId = requestAnimationFrame(draw);
      if (!isPlaying) {
        ctx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
        return;
      }
      masterBusRef.current!.analyser.getByteFrequencyData(dataArray);

      ctx.clearRect(0, 0, visualizerCanvas.width, visualizerCanvas.height);
      const barWidth = (visualizerCanvas.width / bufferLength) * 2.5;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * visualizerCanvas.height;
        ctx.fillStyle = `rgba(29, 29, 31, ${dataArray[i] / 255 * 0.5})`;
        ctx.fillRect(x, visualizerCanvas.height - barHeight, barWidth, barHeight);
        x += barWidth + 1;
      }
    };

    draw();
    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [isLoaded, isPlaying]);
}
