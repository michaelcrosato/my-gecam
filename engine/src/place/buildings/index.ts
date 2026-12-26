import type { BuiltHouse, RoomInfo } from './assemble.ts';
import type { Door, DoorSpec } from './doors.ts';
import type { State } from './furnish.ts';
import { cabin, type CabinOptions } from './cabin.ts';
import { house, type HouseOptions } from './house.ts';
import { rowhouse, type RowhouseOptions } from './rowhouse.ts';
import { rooms, type RoomsOptions } from './rooms.ts';
import { diner, gardenCentre, office, shop, type ShopOptions, warehouse } from './shops.ts';
import { desertTown, type DesertTownOptions, street, type Street, type StreetOptions, town, type TownOptions } from './street.ts';

export const buildings = { rooms, house, rowhouse, cabin, street, town, desertTown, shop, diner, office, warehouse, gardenCentre };

declare module '../../contract.ts' {
  interface PlacePart {
    /** Rooms from a drawn plan or a list, furnished, lit, with doors that work. */
    rooms(o?: RoomsOptions): BuiltHouse;
    /** American family house about 1990 with garden, garage and its street. */
    house(o?: HouseOptions): BuiltHouse;
    /** Run-down Baltimore row house of 1996 with its street, back yard and alley. */
    rowhouse(o?: RowhouseOptions): BuiltHouse;
    /** Old house in the woods, left to rot. */
    cabin(o?: CabinOptions): BuiltHouse;
    /** Street with houses on both sides: 'main', 'rowhouses', 'suburb', 'tokyo' or 'desert'. */
    street(o?: StreetOptions): Street;
    /** Small American town: main street, diner, church, garden centre, woods at the end of the road. */
    town(o?: TownOptions): Street;
    /** Dusty town in a desert war. */
    desertTown(o?: DesertTownOptions): Street;
    /** Convenience shop about 1990. */
    shop(o?: ShopOptions): BuiltHouse;
    diner(o?: ShopOptions): BuiltHouse;
    /** Office floor of about 1990. */
    office(o?: ShopOptions): BuiltHouse;
    warehouse(o?: ShopOptions): BuiltHouse;
    /** Garden centre with glasshouse and tables of plants. */
    gardenCentre(o?: ShopOptions & { /** Two parked before it. Default true; false saves 0.9 MB in the finished page of a game that never sees its front. */ cars?: boolean; /** Counter, shelves, office and store room. Default true; false where nobody goes in: the glasshouse keeps its plants. */ inside?: boolean }): BuiltHouse;
  }
}
export type { BuiltHouse, CabinOptions, Door, DesertTownOptions, DoorSpec, HouseOptions, RoomInfo, RoomsOptions, RowhouseOptions, ShopOptions, State, Street, StreetOptions, TownOptions };
