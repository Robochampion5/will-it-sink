const MAX_SIDE = 1600

/** A new, smaller JPEG in base64. Drawing it again leaves out the location and everything else hidden in the file. Null if it can't be read. */
export async function shrinkPicture(file: Blob): Promise<string | null> {
  try {
    const picture = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(picture.width * scale))
    canvas.height = Math.max(1, Math.round(picture.height * scale))
    const paper = canvas.getContext('2d')!
    paper.fillStyle = '#fff' // a see-through PNG would turn black
    paper.fillRect(0, 0, canvas.width, canvas.height)
    paper.drawImage(picture, 0, 0, canvas.width, canvas.height)
    picture.close()
    const [head, data] = canvas.toDataURL('image/jpeg', 0.85).split(',')
    return head === 'data:image/jpeg;base64' ? data : null
  } catch {
    return null
  }
}
