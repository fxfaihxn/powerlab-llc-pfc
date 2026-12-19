export function range(name: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${name} must be in [${min}, ${max}]`)
  return value }
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const tau = Math.PI * 2
export const samples = <T>(count: number, point: (fraction: number) => T) => Array.from({length: count + 1}, (_, i) => point(i / count))
type Bounds<T> = Partial<Record<{[K in keyof T]:T[K] extends number?K:never}[keyof T], [number,number]>>
export function checked<T extends object>(input:T, limits:Bounds<T>){
  for(const key of Object.keys(limits) as (keyof Bounds<T>)[]){ const [min,max]=limits[key]!; range(String(key),input[key] as number,min,max) }
  return input }
// Preserve nominal sample times while capturing the turn-off peak at the first off sample.
export function capture<T>(count:number,f:number,at:(phase:number)=>T,edge=Infinity){ return samples(count,t=>({...at(t>=edge&&t-edge<1/count?edge:t),timeUs:t*1e6/f})) }
