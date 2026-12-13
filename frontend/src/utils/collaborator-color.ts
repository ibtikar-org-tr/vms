export function colorForMembershipNumber(membershipNumber: string) {
  let hash = 0
  for (let index = 0; index < membershipNumber.length; index += 1) {
    hash = membershipNumber.charCodeAt(index) + ((hash << 5) - hash)
  }

  const hue = Math.abs(hash) % 360
  // Collaboration caret requires a six-digit hexadecimal color.
  const lightness = 0.45, amplitude = 0.7 * lightness
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return Math.round(255 * (lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}
