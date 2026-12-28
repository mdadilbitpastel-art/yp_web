// Test helper: WCAG contrast ratio of two opaque colours ("#rrggbb" or "rgb()").

function luminance(color: string): number {
  const channels = color.startsWith("#")
    ? (color.slice(1).match(/../g) ?? []).map((hex) => parseInt(hex, 16))
    : (color.match(/\d+/g) ?? []).map(Number);
  if (channels.length !== 3) throw new Error(`Not an opaque colour: ${color}`);
  const [r, g, b] = channels.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
