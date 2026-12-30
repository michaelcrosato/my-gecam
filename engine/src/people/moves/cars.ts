import { set } from './kinds.ts';

/** In, out of and around cars. */
export const CARS = set('cars', {
  get_in: { about: 'opens the driver\'s door, ducks under the roof, sits down behind the wheel, pulls the legs in and shuts the door', also: 'enter get into car climb in door driver seat behind the wheel leave drive off', needs: 'car', order: true, code: 'yield joe.ride(car)', before: 'walk', after: 'drive look_back' },
  get_out: { about: 'opens the car door, puts the feet on the ground, gets out and shuts it', also: 'exit leave step out of climb out car door driver arrive arrival', needs: 'car', order: true, code: "joe.ride(car, 'driver', { climbs: false }); yield 0.6; yield joe.ride(null)", before: 'drive', after: 'walk stretch' },
  get_in_back: { about: 'gets into the back of a car', also: 'enter taxi cab back seat rear door passenger limousine star', needs: 'car', order: true, code: "yield joe.ride(car, 'back_left')", before: 'hail_taxi', after: 'ride_along' },
  get_out_back: { about: 'gets out of the back of a car', also: 'exit leave taxi cab back seat rear door passenger limousine star arrives', needs: 'car', order: true, code: "joe.ride(car, 'back_left', { climbs: false }); yield 0.6; yield joe.ride(null)", after: 'wave' },
  drive: { about: 'drives, hands on the wheel, looks where the car goes', also: 'drive driver driving steering wheel car behind the wheel', needs: 'car', order: true, code: "car.driver = joe; car.controls.throttle = 0.4", before: 'get_in', after: 'get_out' },
  ride_along: { about: 'sits beside the driver', also: 'passenger ride seat co-driver shotgun car', needs: 'car', order: true, code: "joe.ride(car, 'passenger')", before: 'get_in', after: 'get_out' },
  direct_traffic: { m: 'direct_traffic', loops: true, about: 'directs traffic: stop, come on', also: 'traffic cop police officer crossing junction stop go wave through', code: "joe.act('direct_traffic', { seconds: 14 })" },
});
