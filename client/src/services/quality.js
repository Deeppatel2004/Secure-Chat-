// A simple label from two measurements the browser already makes:
// round-trip time (seconds) and the share of sound packets lost (0 to 1).
export function quality(rtt, loss) {
  if (rtt > 0.4 || loss > 0.08) return 'Poor';
  if (rtt > 0.2 || loss > 0.03) return 'Fair';
  return 'Good';
}

// Reads the measurements every few seconds. Call the returned function to stop.
export function watchQuality(pc, onChange) {
  let lost = 0;
  let received = 0;
  const id = setInterval(async () => {
    if (pc.connectionState !== 'connected') return;
    const stats = await pc.getStats().catch(() => null);
    if (!stats) return;
    let rtt = 0;
    let nowLost = 0;
    let nowReceived = 0;
    stats.forEach((report) => {
      if (report.type === 'candidate-pair' && report.nominated && report.currentRoundTripTime) rtt = report.currentRoundTripTime;
      if (report.type === 'inbound-rtp' && report.kind === 'audio') {
        nowLost = report.packetsLost ?? 0;
        nowReceived = report.packetsReceived ?? 0;
      }
    });
    const missing = Math.max(0, nowLost - lost);
    const total = missing + Math.max(0, nowReceived - received);
    lost = nowLost;
    received = nowReceived;
    onChange(quality(rtt, total ? missing / total : 0));
  }, 3000);
  return () => clearInterval(id);
}