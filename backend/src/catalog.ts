import { cars, release, tracks } from '../config/game'
import pkg from '../../frontend/package.json'

export const version = pkg.version
type Car = { name: string, release?: string, courses?: string[] }
type Track = {
  name: string, name_en: string, release?: string,
  sectors: number, min_time_ms: number, max_time_ms: number,
}

function released<T extends { release?: string }>(catalog: Record<string, T>) {
  return new Map(Object.entries(catalog).filter(([, entry]) =>
    !entry.release || release[entry.release as keyof typeof release] === true))
}

export const openTracks = released<Track>(tracks)
export const openCars = released<Car>(cars)
export const trackIds = [...openTracks.keys()]
export const vehiclesFor = (track: string) => [...openCars.keys()].filter(id => {
  const courses = openCars.get(id)?.courses
  return !courses || courses.includes(track)
})
export const allowed = (car: string, track: string) => openTracks.has(track) && vehiclesFor(track).includes(car)
export const cityVehicles = vehiclesFor('')
