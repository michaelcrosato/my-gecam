import { airfield, type Airfield, type AirfieldOptions } from './airfield.ts';
import { countryRoad, type CountryOptions, type CountryRoad } from './country.ts';
import { expressway, type Expressway, type ExpresswayOptions } from './expressway.ts';
import { highway, type Highway, type HighwayOptions } from './highway.ts';
import { mountainRoad, type MountainOptions, type MountainRoad } from './mountain.ts';
import { raceTrack, type RaceTrack, type TrackOptions } from './track.ts';

/** `g.place.<name>(options)` for roads, tracks and airfields. */
export const roads = { expressway, mountainRoad, highway, raceTrack, countryRoad, airfield };

declare module '../../contract.ts' {
  interface PlacePart {
    /** Tokyo's elevated expressway around 1993, a closed loop: decks between buildings, tunnels, a bay with a bridge. */
    expressway(o?: ExpresswayOptions): Expressway;
    /** A pass road with hairpins, drops, rock and forest: up one side of the mountain and down the other. */
    mountainRoad(o?: MountainOptions): MountainRoad;
    /** An American divided highway through desert or suburb, a closed loop unless you give its course. */
    highway(o?: HighwayOptions): Highway;
    /** A race track as televised around 1991: stands full of people, pits, kerbs, gravel, tyre walls. Ready layouts, or your own points. */
    raceTrack(o?: TrackOptions): RaceTrack;
    /** A two-lane road through farmland, from a list of places or from a seed. */
    countryRoad(o?: CountryOptions): CountryRoad;
    /** A small airfield: runway, taxiway, hangars, tower, wind sock, parked aircraft. */
    airfield(o?: AirfieldOptions): Airfield;
  }
}
export type { Airfield, AirfieldOptions, CountryOptions, CountryRoad, Expressway, ExpresswayOptions, Highway, HighwayOptions, MountainOptions, MountainRoad, RaceTrack, TrackOptions };
