// Seat eye points in cabin metres. +X is the driver's side and +Z is forward.
// Rear passengers look slightly inboard, past the front head restraints.
export const carSeats=[
 {label:'Driver',cadillac:[.43,1.23,.19],chrysler:[.39,1.23,-.34],yaw:0},
 {label:'Passenger',cadillac:[-.43,1.2,.32],chrysler:[-.39,1.23,-.34],yaw:.08},
 {label:'Rear left',cadillac:[.31,1.21,-.66],chrysler:[.32,1.23,-.97],yaw:-.25},
 {label:'Rear center',cadillac:[0,1.22,-.66],chrysler:[0,1.24,-.97],yaw:0},
 {label:'Rear right',cadillac:[-.31,1.21,-.66],chrysler:[-.32,1.23,-.97],yaw:.25},
] as const;
export type CarSeat=typeof carSeats[number]['label']|'Cabin';
