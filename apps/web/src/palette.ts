/** Colours shared by the canvas board and the HTML legend, so a pickup looks the same in both places. */
export const itemColor = { radar: 0xa88cff, speed: 0x5affc7, trap: 0xffbb6f, shield: 0x83c4ff } as const
export const switchColor = 0x62dad8
export const closedDoorColor = 0xff7d6a

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`
