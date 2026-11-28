import { latLngBounds } from 'leaflet'

// Planning envelope for the oblast overview, not an administrative boundary.
export const rostovBounds = latLngBounds([45.8, 38.1], [50.35, 44.5])
export const rostovNavigationBounds = rostovBounds.pad(0.25)

export const streetTiles = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}
