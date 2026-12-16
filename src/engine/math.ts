export function range(name: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new RangeError(`${name} must be in [${min}, ${max}]`)
  return value
}

export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const tau = Math.PI * 2
export const samples = <T>(count: number, point: (fraction: number) => T) =>
  Array.from({length: count + 1}, (_, i) => point(i / count))
