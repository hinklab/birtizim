import type React from 'react'
import { MouseSensor, type MouseSensorOptions } from '@dnd-kit/core'

// Kartani faqat sichqonchaning CHAP tugmasi ushlaydi. dnd-kit o'zi faqat o'ng tugmani rad etadi — o'rta tugma
// (g'ildirak bosib avto-aylantirish) ham kartani ko'tarib, aylantirish bilan birga boshqa joyga olib ketardi.
// Barmoq bilan surish — alohida TouchSensor (kechikish bilan), shunda telefonda ustunni surish kartani sudramaydi.
export class LeftMouseSensor extends MouseSensor {
  static activators: typeof MouseSensor.activators = [{
    eventName: 'onMouseDown',
    handler: ({ nativeEvent: event }: React.MouseEvent, { onActivation }: MouseSensorOptions) => {
      if (event.button !== 0) return false
      onActivation?.({ event })
      return true
    },
  }]
}
