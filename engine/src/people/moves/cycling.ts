import { set } from './kinds.ts';

const bike = "const bike = g.props.add('bicycle_city', { at: [1.6, -0.4], facing: 90 }); yield joe.ride(bike);";
/** On a bicycle (people/cycling.ts): the wheels turn with the way, the pedals with the wheels and the feet with the pedals. Recorded on a real one, on rollers. */
export const CYCLING = set('going', {
  ride_bike: { order: true, m: 'going_bike_on', then: ['going_bike_free'], leaves: ['going_bike_off'], ways: [['going_bike_ride'], ['going_bike_stand']], needs: 'bike', about: 'takes a bicycle by the bar, swings his leg over, rides there with his feet on the pedals and gets off again', also: 'cycle cyclist bike cycling pedal street commute messenger tour postman', code: `${bike} yield joe.goTo([13, -5]); yield joe.ride(null)`, before: 'walk', after: 'walk' },
  ride_bike_hard: { order: true, m: 'going_bike_stand', needs: 'bike', about: 'stands up on the pedals of a bicycle and rides as fast as he can', also: 'cycle sprint race uphill flee escape chase hurry cyclist bike cycling', code: `${bike} yield joe.goTo([24, -5], { run: true })`, before: 'ride_bike', after: 'catch_breath' },
  ride_no_hands: { order: true, m: 'going_bike_free', needs: 'bike', about: 'rides a bicycle without his hands on the bar, sits up straight', also: 'cycle show off freehand cool boy cyclist bike cycling look', code: `${bike} joe.goTo([24, -5]); yield 5; joe.act('ride_no_hands', { seconds: 4 }); yield 5`, before: 'ride_bike', after: 'ride_bike' },
  wait_on_bike: { order: true, m: 'going_bike_free', needs: 'bike', about: 'sits on a bicycle that stands, one foot on the ground, both hands on the bar', also: 'cycle stop traffic light crossing rest cyclist bike cycling', code: `${bike} yield joe.goTo([8, -2]); yield 4`, before: 'ride_bike', after: 'ride_bike' },
});
