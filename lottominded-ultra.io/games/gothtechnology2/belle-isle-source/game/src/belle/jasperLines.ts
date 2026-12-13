export const jasperLines={
 impact:'Jasper. Contact detected. Stabilize now.',
 obstacle:'Jasper. Obstacle ahead. Steer clear or brake.',
 terrain:'Jasper. Ground rising ahead. Increase altitude.',
 clear:'Jasper. Flight path clear.',
 stabilizing:'Jasper. Contact. Stabilizing.',
 caution:'Jasper. Caution. Obstacle ahead.',
} as const;
export type JasperLine=typeof jasperLines[keyof typeof jasperLines];
