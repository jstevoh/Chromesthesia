import type { ScanPreset } from './types';

export const SCAN_PRESETS: ScanPreset[] = [
  {
    name: "Horizontal Scan",
    formulaX: "(t * 500) % w",
    formulaY: "(i / n) * h",
    description: "Classic left-to-right linear scan."
  },
  {
    name: "Vertical Scan",
    formulaX: "(i / n) * w",
    formulaY: "(t * 500) % h",
    description: "Classic top-to-bottom linear scan."
  },
  {
    name: "Circular Orbit",
    formulaX: "w/2 + Math.cos(t + i*0.2) * (h/3)",
    formulaY: "h/2 + Math.sin(t + i*0.2) * (h/3)",
    description: "Oscillators orbit the center in a circular path."
  },
  {
    name: "Lissajous Curve",
    formulaX: "w/2 + Math.sin(t * 2 + i*0.1) * (w/2.5)",
    formulaY: "h/2 + Math.cos(t * 3 + i*0.1) * (h/2.5)",
    description: "Complex harmonic motion creating intricate patterns."
  },
  {
    name: "Expanding Spiral",
    formulaX: "w/2 + Math.cos(t * 5 + i*0.1) * ((t * 50) % (h/2))",
    formulaY: "h/2 + Math.sin(t * 5 + i*0.1) * ((t * 50) % (h/2))",
    description: "A spiral that resets as it reaches the edges."
  },
  {
    name: "Wave Interference",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 2 + i) * (h/4) + Math.cos(t * 3) * (h/8)",
    description: "Oscillators follow a complex wave interference pattern."
  },
  {
    name: "DNA Helix",
    formulaX: "w/2 + Math.sin(t * 4 + (i%2)*Math.PI + i*0.2) * (w/4)",
    formulaY: "(t * 200 + i*20) % h",
    description: "A double helix structure scanning vertically."
  },
  {
    name: "Diamond Grid",
    formulaX: "w/2 + ((i % 4) - 1.5) * (w/5) + Math.sin(t + i) * 10",
    formulaY: "h/2 + (Math.floor(i / 4) - 1.5) * (h/5) + Math.cos(t + i) * 10",
    description: "Oscillators arranged in a vibrating diamond grid."
  },
  {
    name: "Chaotic Pendulum",
    formulaX: "w/2 + Math.sin(t * 1.5 + i) * (w/3) * Math.cos(t * 0.5)",
    formulaY: "h/2 + Math.cos(t * 1.2 + i) * (h/3) * Math.sin(t * 0.7)",
    description: "Complex non-linear motion mimicking a chaotic pendulum."
  },
  {
    name: "Zig-Zag Pulse",
    formulaX: "(t * 400 + i * 20) % w",
    formulaY: "h/2 + Math.abs(((t * 600 + i * 40) % (h * 2)) - h) - h/2",
    description: "Sharp geometric zig-zag patterns across the matrix."
  },
  {
    name: "Star Constellation",
    formulaX: "w/2 + Math.cos(t + (i % 5) * (Math.PI * 2 / 5)) * (h/3) * (0.5 + 0.5 * Math.sin(t * 3))",
    formulaY: "h/2 + Math.sin(t + (i % 5) * (Math.PI * 2 / 5)) * (h/3) * (0.5 + 0.5 * Math.sin(t * 3))",
    description: "Pulsing star-shaped paths with harmonic expansion."
  },
  {
    name: "Quantum Swarm",
    formulaX: "w/2 + Math.sin(t + i) * (w/4) + Math.sin(t * 2.3 + i * 2) * (w/8)",
    formulaY: "h/2 + Math.cos(t * 0.7 + i) * (h/4) + Math.cos(t * 3.1 + i * 1.5) * (h/8)",
    description: "Fluid, organic swarming motion with quantum-like jitter."
  },
  {
    name: "Infinity Loop",
    formulaX: "w/2 + Math.sin(t * 2 + i * 0.1) * (w/3)",
    formulaY: "h/2 + Math.sin(t * 4 + i * 0.1) * (h/6)",
    description: "Classic figure-eight infinity path."
  },
  {
    name: "Vortex Ripple",
    formulaX: "w/2 + Math.cos(t * 3 + i) * (w/4) * Math.sin(t * 0.5)",
    formulaY: "h/2 + Math.sin(t * 3 + i) * (h/4) * Math.cos(t * 0.5)",
    description: "A swirling vortex that ripples through the matrix."
  },
  {
    name: "Fractal Pulse",
    formulaX: "w/2 + Math.sin(t * 10 + i) * (w/8) + Math.cos(t * 2) * (w/4)",
    formulaY: "h/2 + Math.cos(t * 10 + i) * (h/8) + Math.sin(t * 2) * (h/4)",
    description: "High-frequency fractal-like vibrations."
  },
  {
    name: "Neon Rain",
    formulaX: "(i * (w/n) + Math.sin(t) * 20) % w",
    formulaY: "(t * 800 + i * 50) % h",
    description: "Vertical streaks mimicking falling digital rain."
  },
  {
    name: "Geometric Web",
    formulaX: "w/2 + Math.cos(t + i * Math.PI/4) * (w/3)",
    formulaY: "h/2 + Math.sin(t * 1.5 + i * Math.PI/2) * (h/3)",
    description: "Angular, geometric paths forming a shifting web."
  },
  {
    name: "Solar Flare",
    description: "Explosive radial patterns with high energy.",
    formulaX: "w/2 + Math.cos(t*5 + i/16 * Math.PI * 2) * (w/4 + Math.sin(t*10) * w/10)",
    formulaY: "h/2 + Math.sin(t*5 + i/16 * Math.PI * 2) * (h/4 + Math.cos(t*10) * h/10)"
  },
  {
    name: "Tidal Wave",
    description: "Fluid, rolling wave patterns.",
    formulaX: "i/16 * w",
    formulaY: "h/2 + Math.sin(t + i/16 * Math.PI * 2) * h/4 + Math.sin(t*2 + i/16 * Math.PI * 4) * h/8"
  },
  {
    name: "Digital Rain",
    description: "Cascading vertical patterns.",
    formulaX: "(i % 10) / 10 * w",
    formulaY: "((t * 2 + i/16) % 1) * h"
  },
  {
    name: "Radial Burst",
    formulaX: "w/2 + Math.cos(i * (Math.PI * 2 / n)) * ((t * 200) % (w/2))",
    formulaY: "h/2 + Math.sin(i * (Math.PI * 2 / n)) * ((t * 200) % (h/2))",
    description: "Oscillators burst from the center in a radial pattern."
  },
  {
    name: "Double Lissajous",
    formulaX: "w/2 + Math.sin(t * 1.5 + i*0.1) * (w/4) + Math.sin(t * 3.5) * (w/8)",
    formulaY: "h/2 + Math.cos(t * 2.5 + i*0.1) * (h/4) + Math.cos(t * 4.5) * (h/8)",
    description: "Two overlapping Lissajous curves for complex motion."
  },
  {
    name: "Sine Wave Cascade",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 3 + i * 0.5) * (h/3)",
    description: "A cascading sine wave moving through the oscillators."
  },
  {
    name: "Square Wave Grid",
    formulaX: "w/2 + (Math.abs((t * 200 + i * 50) % w - w/2) - w/4) * 2",
    formulaY: "h/2 + (Math.abs((t * 150 + i * 30) % h - h/2) - h/4) * 2",
    description: "Oscillators moving in a sharp, square-like grid pattern."
  },
  {
    name: "Circular Pulse",
    formulaX: "w/2 + Math.cos(i * (Math.PI * 2 / n)) * (h/4) * (1 + 0.5 * Math.sin(t * 4))",
    formulaY: "h/2 + Math.sin(i * (Math.PI * 2 / n)) * (h/4) * (1 + 0.5 * Math.sin(t * 4))",
    description: "A ring of oscillators that pulses in and out."
  },
  {
    name: "Diagonal Scan",
    formulaX: "(t * 300 + i * 20) % w",
    formulaY: "(t * 300 + i * 20) % h",
    description: "A linear scan that moves diagonally across the image."
  },
  {
    name: "Random Walk",
    formulaX: "w/2 + Math.sin(t * 10 + i) * 50 + Math.cos(t * 3.7) * 100",
    formulaY: "h/2 + Math.cos(t * 11 + i) * 50 + Math.sin(t * 4.2) * 100",
    description: "Jittery, pseudo-random motion across the matrix."
  },
  {
    name: "Heart Shape",
    formulaX: "w/2 + 16 * Math.pow(Math.sin(t + i*0.1), 3) * 10",
    formulaY: "h/2 - (13 * Math.cos(t + i*0.1) - 5 * Math.cos(2*(t + i*0.1)) - 2 * Math.cos(3*(t + i*0.1)) - Math.cos(4*(t + i*0.1))) * 10",
    description: "Oscillators follow a mathematical heart curve."
  },
  {
    name: "Butterfly Curve",
    formulaX: "w/2 + Math.sin(t + i*0.1) * (Math.exp(Math.cos(t + i*0.1)) - 2 * Math.cos(4 * (t + i*0.1)) - Math.pow(Math.sin((t + i*0.1) / 12), 5)) * 40",
    formulaY: "h/2 - Math.cos(t + i*0.1) * (Math.exp(Math.cos(t + i*0.1)) - 2 * Math.cos(4 * (t + i*0.1)) - Math.pow(Math.sin((t + i*0.1) / 12), 5)) * 40",
    description: "Complex, organic motion following a butterfly curve."
  },
  {
    name: "Spiral Galaxy",
    formulaX: "w/2 + (i/n) * (w/2) * Math.cos(t * 2 + i * 0.5)",
    formulaY: "h/2 + (i/n) * (h/2) * Math.sin(t * 2 + i * 0.5)",
    description: "A rotating spiral galaxy pattern."
  },
  {
    name: "Star Field",
    formulaX: "(Math.sin(i * 123.45 + t * 0.1) * 0.5 + 0.5) * w",
    formulaY: "(Math.cos(i * 678.90 + t * 0.1) * 0.5 + 0.5) * h",
    description: "Oscillators scattered like stars in a field."
  },
  {
    name: "Grid Morph",
    formulaX: "((i % 4) / 3) * w * (0.8 + 0.2 * Math.sin(t))",
    formulaY: "(Math.floor(i / 4) / 3) * h * (0.8 + 0.2 * Math.cos(t))",
    description: "A grid that expands and contracts rhythmically."
  },
  {
    name: "Diamond Pulse",
    formulaX: "w/2 + (Math.abs((i % 4) - 1.5) - 0.75) * (w/2) * Math.sin(t)",
    formulaY: "h/2 + (Math.abs(Math.floor(i / 4) - 1.5) - 0.75) * (h/2) * Math.cos(t)",
    description: "A diamond-shaped arrangement that pulses."
  },
  {
    name: "Vertical Wave",
    formulaX: "(i/n) * w",
    formulaY: "h/2 + Math.sin(t * 5 + i * 0.8) * (h/2.5)",
    description: "A fast-moving vertical wave."
  },
  {
    name: "Horizontal Wave",
    formulaX: "w/2 + Math.cos(t * 5 + i * 0.8) * (w/2.5)",
    formulaY: "(i/n) * h",
    description: "A fast-moving horizontal wave."
  },
  {
    name: "Circular Ripple",
    formulaX: "w/2 + Math.cos(i * 0.4) * (h/3) * Math.sin(t + i*0.1)",
    formulaY: "h/2 + Math.sin(i * 0.4) * (h/3) * Math.sin(t + i*0.1)",
    description: "Rippling circular motion."
  },
  {
    name: "Square Spiral",
    formulaX: "w/2 + Math.max(-1, Math.min(1, Math.cos(t*2 + i*0.1))) * (t*20 % (w/2))",
    formulaY: "h/2 + Math.max(-1, Math.min(1, Math.sin(t*2 + i*0.1))) * (t*20 % (h/2))",
    description: "A spiral that moves in square steps."
  },
  {
    name: "Cross Scan",
    formulaX: "i < n/2 ? (t * 400) % w : w/2",
    formulaY: "i < n/2 ? h/2 : (t * 400) % h",
    description: "Simultaneous horizontal and vertical scans."
  },
  {
    name: "Orbital Dance",
    formulaX: "w/2 + Math.cos(t * 1.1 + i) * (w/4) + Math.cos(t * 2.2) * (w/10)",
    formulaY: "h/2 + Math.sin(t * 1.3 + i) * (h/4) + Math.sin(t * 2.5) * (h/10)",
    description: "Complex orbital paths that dance around each other."
  },
  {
    name: "Quantum Tunneling",
    formulaX: "(Math.floor(t * 5 + i) * 123.456) % w",
    formulaY: "(Math.floor(t * 5 + i) * 789.012) % h",
    description: "Rapid, discrete jumps between positions."
  }
];
