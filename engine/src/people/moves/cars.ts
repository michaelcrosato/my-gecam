import { set } from './kinds.ts';

/** In, out of and around cars. */
export const CARS = set('cars', {
  drive: { about: 'drives, hands on the wheel, looks where the car goes', also: 'drive driver driving steering wheel car behind the wheel', needs: 'car', order: true, code: "car.driver = joe; car.controls.throttle = 0.4", before: 'get_in', after: 'get_out' },
  ride_along: { about: 'sits beside the driver', also: 'passenger ride seat co-driver shotgun car', needs: 'car', order: true, code: "joe.ride(car, 'passenger')", before: 'get_in', after: 'get_out' },
  direct_traffic: { m: 'direct_traffic', loops: true, about: 'directs traffic: stop, come on', also: 'traffic cop police officer crossing junction stop go wave through', code: "joe.act('direct_traffic', { seconds: 14 })" },
});
