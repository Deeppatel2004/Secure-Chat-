// 75 seconds -> "1:15"
export function duration(seconds) {
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}


// Turns a browser's long description into something like "Edge on Windows".
export function browserName(userAgent = '') {
  const find = (list) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  // Order matters: Edge also says "Chrome", and Chrome also says "Safari".
  const browser = find([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]);
  const system = find([[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Mac OS/, 'macOS'], [/Linux/, 'Linux']]);
  if (!browser) return 'Unknown browser';
  return system ? `${browser} on ${system}` : browser;
}