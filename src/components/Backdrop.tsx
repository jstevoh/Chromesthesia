/**
 * The colours that turn behind everything. Under a picture only a faint tint of them shows,
 * so there they hold still, which saves a phone's battery (roadmap 1.60); index.css also
 * holds them still for anyone whose system asks for less motion.
 */
export default function Backdrop({ still }: { still: boolean }) {
  return (
    <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-[#020617]" data-still={still || undefined}>
      <div className="backdrop-layer bg-psychedelic opacity-60" style={{ mixBlendMode: 'screen', animationName: 'slow-hue, backdrop-1', animationDuration: '45s, 90s' }} />
      <div className="backdrop-layer bg-psychedelic opacity-50" style={{ mixBlendMode: 'multiply', animationName: 'slow-hue, backdrop-2', animationDuration: '45s, 110s', animationDelay: '-30s, 0s' }} />
      <div className="backdrop-layer bg-psychedelic opacity-30" style={{ mixBlendMode: 'multiply', animationName: 'slow-hue, backdrop-3', animationDuration: '45s, 130s', animationDelay: '-60s, 0s' }} />
    </div>
  );
}
